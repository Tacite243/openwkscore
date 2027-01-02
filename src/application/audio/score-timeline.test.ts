import { describe, expect, it } from "vitest";
import {
    createDuration,
    createEntityId,
    createPitch,
    createScoreFromTemplate,
    TICKS_PER_QUARTER,
} from "@/domain";
import { compileScoreToAudioTimeline, ticksToSeconds } from "./score-timeline";

describe("compileScoreToAudioTimeline (F09)", () => {
    it("assigns distinct melodic channels (skipping GM drum channel 9) and computes measure spans", () => {
        const score = createScoreFromTemplate("satb", {
            title: "Choral Timeline",
            tempo: 120,
            measureCount: 2,
        });

        const timeline = compileScoreToAudioTimeline(score);
        expect(timeline.tracks).toHaveLength(4);
        expect(timeline.tracks.map((t) => t.channel)).toEqual([0, 1, 2, 3]);
        expect(timeline.totalTicks).toBe(TICKS_PER_QUARTER * 8);
        expect(ticksToSeconds(TICKS_PER_QUARTER * 2, 120)).toBe(1);
    });

    it("merges tied notes into a single continuous audio event and applies transposition", () => {
        const score = createScoreFromTemplate("solo-vocal", {
            title: "Tie Test",
            measureCount: 2,
        });
        const part = score.parts[0];
        if (!part) throw new Error("missing part");
        part.instrument.transposeSemitones = -2; // Sib -> sonne un ton en dessous

        const v0 = part.staves[0]?.measures[0]?.voices[0];
        const v1 = part.staves[0]?.measures[1]?.voices[0];
        if (!v0 || !v1) throw new Error("missing voices");

        v0.items = [
            {
                kind: "note",
                id: createEntityId("n1"),
                pitch: createPitch("D", 4),
                duration: createDuration("whole"),
                tie: { start: true },
            },
        ];
        v1.items = [
            {
                kind: "note",
                id: createEntityId("n2"),
                pitch: createPitch("D", 4),
                duration: createDuration("half"),
                tie: { stop: true },
            },
        ];

        const timeline = compileScoreToAudioTimeline(score);
        expect(timeline.notes).toHaveLength(1);
        expect(timeline.notes[0]?.midiNote).toBe(60); // D4 (62) - 2 = C4 (60)
        expect(timeline.notes[0]?.startTick).toBe(0);
        expect(timeline.notes[0]?.endTick).toBe(TICKS_PER_QUARTER * 6);
    });
});