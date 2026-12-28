import { z } from "zod";
import { EntityIdSchema } from "./ids";

export const ClefSchema = z.enum([
    "treble",
    "bass",
    "alto",
    "tenor",
    "treble-8vb",
    "percussion",
]);
export type Clef = z.infer<typeof ClefSchema>;

export const KeyModeSchema = z.enum(["major", "minor"]);
export type KeyMode = z.infer<typeof KeyModeSchema>;

export const KeySignatureSchema = z.object({
    fifths: z.number().int().min(-7).max(7),
    mode: KeyModeSchema,
});
export type KeySignature = z.infer<typeof KeySignatureSchema>;

export const BeatTypeSchema = z.union([
    z.literal(1),
    z.literal(2),
    z.literal(4),
    z.literal(8),
    z.literal(16),
    z.literal(32),
]);

export const TimeSignatureSchema = z.object({
    beats: z.number().int().min(1).max(32),
    beatType: BeatTypeSchema,
    symbol: z.enum(["normal", "common", "cut"]).optional(),
});
export type TimeSignature = z.infer<typeof TimeSignatureSchema>;

export const DynamicMarkSchema = z.enum([
    "ppp",
    "pp",
    "p",
    "mp",
    "mf",
    "f",
    "ff",
    "fff",
    "fp",
    "sfz",
]);
export type DynamicMark = z.infer<typeof DynamicMarkSchema>;

export const ArticulationSchema = z.enum([
    "staccato",
    "accent",
    "tenuto",
    "marcato",
    "fermata",
]);
export type Articulation = z.infer<typeof ArticulationSchema>;

export const LyricSyllableSchema = z.object({
    verse: z.number().int().min(1).max(8),
    text: z.string().max(128),
    syllabic: z.enum(["single", "begin", "middle", "end"]),
    melisma: z.boolean().optional(),
});
export type LyricSyllable = z.infer<typeof LyricSyllableSchema>;

export const TieSchema = z.object({
    start: z.boolean().optional(),
    stop: z.boolean().optional(),
});
export type Tie = z.infer<typeof TieSchema>;

export const SlurEdgeSchema = z.object({
    slurId: EntityIdSchema,
    type: z.enum(["start", "stop"]),
});
export type SlurEdge = z.infer<typeof SlurEdgeSchema>;

export const BarlineSchema = z.enum([
    "regular",
    "double",
    "final",
    "repeat-start",
    "repeat-end",
]);
export type Barline = z.infer<typeof BarlineSchema>;