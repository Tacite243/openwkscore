import { z } from "zod";

export const TICKS_PER_QUARTER = 960 as const;

export const NoteValueSchema = z.enum([
    "whole",
    "half",
    "quarter",
    "eighth",
    "16th",
    "32nd",
    "64th",
]);
export type NoteValue = z.infer<typeof NoteValueSchema>;

export const DotsSchema = z.union([z.literal(0), z.literal(1), z.literal(2)]);
export type Dots = z.infer<typeof DotsSchema>;

export const TupletRatioSchema = z.object({
    actual: z.number().int().min(2).max(16),
    normal: z.number().int().min(2).max(16),
});
export type TupletRatio = z.infer<typeof TupletRatioSchema>;

export const DurationSchema = z.object({
    value: NoteValueSchema,
    dots: DotsSchema,
    tuplet: TupletRatioSchema.optional(),
});
export type Duration = z.infer<typeof DurationSchema>;

const BASE_TICKS: Record<NoteValue, number> = {
    whole: TICKS_PER_QUARTER * 4,
    half: TICKS_PER_QUARTER * 2,
    quarter: TICKS_PER_QUARTER,
    eighth: TICKS_PER_QUARTER / 2,
    "16th": TICKS_PER_QUARTER / 4,
    "32nd": TICKS_PER_QUARTER / 8,
    "64th": TICKS_PER_QUARTER / 16,
};

export function createDuration(
    value: NoteValue,
    dots: Dots = 0,
    tuplet?: TupletRatio,
): Duration {
    return DurationSchema.parse({ value, dots, tuplet });
}

export function durationToTicks(duration: Duration): number {
    const base = BASE_TICKS[duration.value];
    const dottedTicks =
        duration.dots === 0
            ? base
            : duration.dots === 1
                ? (base * 3) / 2
                : (base * 7) / 4;

    if (!duration.tuplet) {
        return dottedTicks;
    }

    return Math.round((dottedTicks * duration.tuplet.normal) / duration.tuplet.actual);
}

export type BeatType = 1 | 2 | 4 | 8 | 16 | 32;

export function measureCapacityTicks(beats: number, beatType: BeatType): number {
    if (!Number.isInteger(beats) || beats < 1 || beats > 32) {
        throw new RangeError(`Invalid time signature numerator: ${beats}`);
    }
    return (beats * TICKS_PER_QUARTER * 4) / beatType;
}