import { describe, expect, it } from "vitest";
import { createDuration } from "../model/duration";
import { createScoreFromTemplate } from "../model/factories";
import { createEntityId } from "../model/ids";
import { createPitch } from "../model/pitch";
import {
    checkVocalRange,
    getEffectiveKeySignature,
    getEffectiveTimeSignature,
    validateVoiceMeasureDuration,
} from "./validation";

describe("musical validation rules", () => {
    it("validates exact, underfull and overfull measures", () => {
        const fourFour = { beats: 4, beatType: 4 as const };

        const exact = validateVoiceMeasureDuration(
            {
                id: createEntityId("v"),
                number: 1,
                items: [
                    {
                        kind: "note",
                        id: createEntityId("n"),
                        pitch: createPitch("C", 4),
                        duration: createDuration("half"),
                    },
                    {
                        kind: "rest",
                        id: createEntityId("r"),
                        duration: createDuration("half"),
                    },
                ],
            },
            fourFour,
        );
        expect(exact.status).toBe("exact");
        expect(exact.diffTicks).toBe(0);

        const underfull = validateVoiceMeasureDuration(
            {
                id: createEntityId("v"),
                number: 1,
                items: [
                    {
                        kind: "note",
                        id: createEntityId("n"),
                        pitch: createPitch("C", 4),
                        duration: createDuration("quarter"),
                    },
                ],
            },
            fourFour,
        );
        expect(underfull.status).toBe("underfull");
        expect(underfull.diffTicks).toBe(-2880);

        const overfull = validateVoiceMeasureDuration(
            {
                id: createEntityId("v"),
                number: 1,
                items: [
                    {
                        kind: "note",
                        id: createEntityId("n"),
                        pitch: createPitch("C", 4),
                        duration: createDuration("whole"),
                    },
                    {
                        kind: "note",
                        id: createEntityId("n"),
                        pitch: createPitch("D", 4),
                        duration: createDuration("quarter"),
                    },
                ],
            },
            fourFour,
        );
        expect(overfull.status).toBe("overfull");
        expect(overfull.diffTicks).toBe(960);
    });

    it("treats fullMeasure rests as matching any time signature", () => {
        const score = createScoreFromTemplate("solo-vocal", {
            title: "6/8 Test",
            timeSignature: { beats: 6, beatType: 8 },
        });
        const staff = score.parts[0]?.staves[0];
        const firstVoice = staff?.measures[0]?.voices[0];
        expect(firstVoice).toBeDefined();
        if (firstVoice) {
            const check = validateVoiceMeasureDuration(firstVoice, score.timeSignature);
            expect(check.status).toBe("exact");
            expect(check.totalTicks).toBe(2880);
        }
    });

    it("resolves mid-score time and key signature overrides", () => {
        const score = createScoreFromTemplate("solo-vocal", {
            title: "Modulation",
            measureCount: 4,
        });
        const staff = score.parts[0]?.staves[0];
        expect(staff).toBeDefined();
        if (staff && staff.measures[2]) {
            staff.measures[2].timeSignature = { beats: 3, beatType: 4 };
            staff.measures[2].keySignature = { fifths: 2, mode: "major" };

            expect(getEffectiveTimeSignature(score, staff, 1)).toEqual({
                beats: 4,
                beatType: 4,
            });
            expect(getEffectiveTimeSignature(score, staff, 3)).toEqual({
                beats: 3,
                beatType: 4,
            });
            expect(getEffectiveKeySignature(score, staff, 3)).toEqual({
                fifths: 2,
                mode: "major",
            });
        }
    });

    it("detects out-of-range notes for SATB voices", () => {
        const bassRange = { minMidi: 40, maxMidi: 64 }; // E2 - E4
        expect(checkVocalRange(createPitch("C", 3), bassRange)).toBe("in-range");
        expect(checkVocalRange(createPitch("C", 2), bassRange)).toBe("too-low");
        expect(checkVocalRange(createPitch("C", 5), bassRange)).toBe("too-high");
    });
});