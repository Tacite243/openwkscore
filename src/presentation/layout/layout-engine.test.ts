import { describe, expect, it } from "vitest";
import { createScoreFromTemplate } from "@/domain";
import type { RenderedHitBox } from "@/presentation/renderer/contracts";
import { computeScoreLayout, hitTestRenderedBoxes } from "./layout-engine";

describe("LayoutEngine", () => {
    it("lays out an SATB score into systems and pages", () => {
        const score = createScoreFromTemplate("satb", {
            title: "Chant Test",
            measureCount: 24,
        });

        const layout = computeScoreLayout(score);
        expect(layout.totalMeasures).toBe(24);
        expect(layout.pages.length).toBeGreaterThanOrEqual(2);

        const firstPage = layout.pages[0];
        expect(firstPage?.systems.length).toBeGreaterThanOrEqual(2);
        // SATB possede 4 portees par systeme
        expect(firstPage?.systems[0]?.staffOffsetsY).toHaveLength(4);
    });

    it("prioritizes item hitboxes over surrounding measure hitboxes", () => {
        const boxes: RenderedHitBox[] = [
            {
                kind: "measure",
                partId: "part_1",
                staffId: "staff_1",
                measureIndex: 0,
                box: { x: 40, y: 80, width: 200, height: 80 },
            },
            {
                kind: "item",
                partId: "part_1",
                staffId: "staff_1",
                measureIndex: 0,
                voiceNumber: 1,
                itemId: "note_1",
                itemIndex: 0,
                box: { x: 100, y: 100, width: 20, height: 30 },
            },
        ];

        expect(hitTestRenderedBoxes(boxes, 110, 115)?.itemId).toBe("note_1");
        expect(hitTestRenderedBoxes(boxes, 50, 90)?.kind).toBe("measure");
        expect(hitTestRenderedBoxes(boxes, 10, 10)).toBeNull();
    });
});