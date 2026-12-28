import { z } from "zod";

export const StepSchema = z.enum(["C", "D", "E", "F", "G", "A", "B"]);
export type Step = z.infer<typeof StepSchema>;

export const AlterSchema = z.union([
    z.literal(-2),
    z.literal(-1),
    z.literal(0),
    z.literal(1),
    z.literal(2),
]);
export type Alter = z.infer<typeof AlterSchema>;

export const AccidentalSchema = z.enum([
    "natural",
    "sharp",
    "flat",
    "double-sharp",
    "double-flat",
]);
export type Accidental = z.infer<typeof AccidentalSchema>;

export const PitchSchema = z.object({
    step: StepSchema,
    alter: AlterSchema,
    octave: z.number().int().min(-1).max(9),
    accidental: AccidentalSchema.optional(),
});
export type Pitch = z.infer<typeof PitchSchema>;

const STEP_TO_SEMITONE: Record<Step, number> = {
    C: 0,
    D: 2,
    E: 4,
    F: 5,
    G: 7,
    A: 9,
    B: 11,
};

const SHARP_PITCH_CLASS_MAP: readonly { step: Step; alter: Alter }[] = [
    { step: "C", alter: 0 },
    { step: "C", alter: 1 },
    { step: "D", alter: 0 },
    { step: "D", alter: 1 },
    { step: "E", alter: 0 },
    { step: "F", alter: 0 },
    { step: "F", alter: 1 },
    { step: "G", alter: 0 },
    { step: "G", alter: 1 },
    { step: "A", alter: 0 },
    { step: "A", alter: 1 },
    { step: "B", alter: 0 },
];

const FLAT_PITCH_CLASS_MAP: readonly { step: Step; alter: Alter }[] = [
    { step: "C", alter: 0 },
    { step: "D", alter: -1 },
    { step: "D", alter: 0 },
    { step: "E", alter: -1 },
    { step: "E", alter: 0 },
    { step: "F", alter: 0 },
    { step: "G", alter: -1 },
    { step: "G", alter: 0 },
    { step: "A", alter: -1 },
    { step: "A", alter: 0 },
    { step: "B", alter: -1 },
    { step: "B", alter: 0 },
];

export function createPitch(
    step: Step,
    octave: number,
    alter: Alter = 0,
    accidental?: Accidental,
): Pitch {
    return PitchSchema.parse({
        step,
        alter,
        octave,
        accidental,
    });
}

export function pitchToMidi(pitch: Pitch): number {
    const midi = (pitch.octave + 1) * 12 + STEP_TO_SEMITONE[pitch.step] + pitch.alter;
    if (midi < 0 || midi > 127) {
        throw new RangeError(`Pitch ${formatPitch(pitch)} is outside MIDI range 0..127`);
    }
    return midi;
}

export function midiToPitch(midi: number, preferFlats = false): Pitch {
    if (!Number.isInteger(midi) || midi < 0 || midi > 127) {
        throw new RangeError(`MIDI note must be an integer between 0 and 127 (got ${midi})`);
    }

    const octave = Math.floor(midi / 12) - 1;
    if (octave < -1 || octave > 9) {
        throw new RangeError(`Octave ${octave} for MIDI ${midi} is outside supported range -1..9`);
    }

    const pitchClass = midi % 12;
    const table = preferFlats ? FLAT_PITCH_CLASS_MAP : SHARP_PITCH_CLASS_MAP;
    const entry = table[pitchClass];
    if (!entry) {
        throw new Error(`Invalid pitch class index: ${pitchClass}`);
    }

    return {
        step: entry.step,
        alter: entry.alter,
        octave,
    };
}

export function transposePitchSemitones(
    pitch: Pitch,
    semitones: number,
    preferFlats = false,
): Pitch {
    const targetMidi = pitchToMidi(pitch) + semitones;
    return midiToPitch(targetMidi, preferFlats);
}

export function formatPitch(pitch: Pitch): string {
    const alterSymbol =
        pitch.alter === 2
            ? "##"
            : pitch.alter === 1
                ? "#"
                : pitch.alter === -1
                    ? "b"
                    : pitch.alter === -2
                        ? "bb"
                        : "";
    return `${pitch.step}${alterSymbol}${pitch.octave}`;
}

export function comparePitches(a: Pitch, b: Pitch): number {
    const midiDiff = pitchToMidi(a) - pitchToMidi(b);
    if (midiDiff !== 0) {
        return midiDiff;
    }
    return STEP_TO_SEMITONE[a.step] - STEP_TO_SEMITONE[b.step];
}