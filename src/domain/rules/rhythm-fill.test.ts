import { describe, expect, it } from "vitest";
import { createDuration } from "../model/duration";
import { createEntityId } from "../model/ids";
import { createPitch } from "../model/pitch";
import type { MusicItem } from "../model/score";
import {
    decomposeTicksToRests,
    replaceItemWithRhythmicSplit,
} from "./rhythm-fill";

describe("rhythm-fill engine", () => {
    it("decomposes remaining ticks into ascending standard rests", () => {
        // 2880 ticks restants en 4/4 -> soupir (960) puis demi-pause (1920)
        const rests = decomposeTicksToRests(2880);
        expect(rests.map((r) => r.duration.value)).toEqual(["quarter", "half"]);
    });

    it("splits an empty 4/4 measure cleanly when inserting a quarter note", () => {
        const fullRest: MusicItem = {
            kind: "rest",
            id: createEntityId("r"),
            duration: createDuration("whole"),
            fullMeasure: true,
        };
        const c4: MusicItem = {
            kind: "note",
            id: createEntityId("n"),
            pitch: createPitch("C", 4),
            duration: createDuration("quarter"),
        };

        const res = replaceItemWithRhythmicSplit([fullRest], 0, c4, {
            beats: 4,
            beatType: 4,
        });
        expect(res.items.map((i) => `${i.kind}:${i.duration.value}`)).toEqual([
            "note:quarter",
            "rest:quarter",
            "rest:half",
        ]);
        expect(res.nextCursorIndex).toBe(1);
    });

    it("absorbs consecutive trailing rests when inserting a longer note", () => {
        const items: MusicItem[] = [
            {
                kind: "note",
                id: createEntityId("n1"),
                pitch: createPitch("C", 4),
                duration: createDuration("quarter"),
            },
            {
                kind: "rest",
                id: createEntityId("r1"),
                duration: createDuration("quarter"),
            },
            {
                kind: "rest",
                id: createEntityId("r2"),
                duration: createDuration("half"),
            },
        ];
        const halfNote: MusicItem = {
            kind: "note",
            id: createEntityId("n2"),
            pitch: createPitch("E", 4),
            duration: createDuration("half"),
        };

        const res = replaceItemWithRhythmicSplit(items, 1, halfNote, {
            beats: 4,
            beatType: 4,
        });
        expect(res.items.map((i) => `${i.kind}:${i.duration.value}`)).toEqual([
            "note:quarter",
            "note:half",
            "rest:quarter",
        ]);
    });
});