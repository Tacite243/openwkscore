import { describe, expect, it } from "vitest";
import { createDuration, createPitch } from "@/domain";
import {
    toVexAccidental,
    toVexClef,
    toVexDuration,
    toVexKeySignature,
    toVexPitchKey,
} from "./vexflow-mapper";

describe("VexFlow mappers", () => {
    it("maps all clefs including choral treble-8vb", () => {
        expect(toVexClef("treble")).toEqual({ type: "treble" });
        expect(toVexClef("treble-8vb")).toEqual({
            type: "treble",
            annotation: "8vb",
        });
        expect(toVexClef("bass")).toEqual({ type: "bass" });
    });

    it("maps major and minor key signatures", () => {
        expect(toVexKeySignature({ fifths: 0, mode: "major" })).toBe("C");
        expect(toVexKeySignature({ fifths: -2, mode: "major" })).toBe("Bb");
        expect(toVexKeySignature({ fifths: 3, mode: "minor" })).toBe("F#m");
    });

    it("maps durations, dots, rests and pitches", () => {
        expect(toVexDuration(createDuration("quarter", 1), false)).toBe("qd");
        expect(toVexDuration(createDuration("whole", 0), true)).toBe("wr");
        expect(toVexPitchKey(createPitch("F", 4, 1))).toBe("f#/4");
        expect(toVexPitchKey(createPitch("B", 3, -1))).toBe("bb/3");
        expect(toVexAccidental(1)).toBe("#");
        expect(toVexAccidental(0, "natural")).toBe("n");
        expect(toVexAccidental(0)).toBeNull();
    });
});