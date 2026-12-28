import { describe, expect, it } from "vitest";
import {
    PitchSchema,
    comparePitches,
    createPitch,
    formatPitch,
    midiToPitch,
    pitchToMidi,
    transposePitchSemitones,
} from "./pitch";

describe("pitch model", () => {
    it("converts standard pitches to MIDI numbers", () => {
        expect(pitchToMidi(createPitch("C", 4))).toBe(60);
        expect(pitchToMidi(createPitch("A", 4))).toBe(69);
        expect(pitchToMidi(createPitch("F", 4, 1))).toBe(66);
        expect(pitchToMidi(createPitch("B", 3, -1))).toBe(58);
    });

    it("converts MIDI numbers back to Pitch with sharp or flat preference", () => {
        expect(midiToPitch(66)).toEqual({ step: "F", alter: 1, octave: 4 });
        expect(midiToPitch(66, true)).toEqual({ step: "G", alter: -1, octave: 4 });
    });

    it("transposes pitches by semitones", () => {
        const c4 = createPitch("C", 4);
        expect(formatPitch(transposePitchSemitones(c4, 7))).toBe("G4");
        expect(formatPitch(transposePitchSemitones(c4, -2, true))).toBe("Bb3");
    });

    it("compares enharmonic and distinct pitches consistently", () => {
        const fSharp = createPitch("F", 4, 1);
        const gFlat = createPitch("G", 4, -1);
        expect(comparePitches(fSharp, gFlat)).toBeLessThan(0);
        expect(comparePitches(createPitch("C", 4), createPitch("D", 4))).toBeLessThan(0);
    });

    it("supports full MIDI range 0..127 and rejects out-of-range bounds", () => {
        for (let midi = 0; midi <= 127; midi += 1) {
            expect(pitchToMidi(midiToPitch(midi))).toBe(midi);
        }

        expect(() => PitchSchema.parse({ step: "C", alter: 0, octave: 10 })).toThrow();
        expect(() => midiToPitch(128)).toThrow(RangeError);
        expect(() => pitchToMidi(createPitch("C", -1, -2))).toThrow(RangeError);
        expect(() => pitchToMidi(createPitch("G", 9, 1))).toThrow(RangeError);
    });
});