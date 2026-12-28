import { z } from "zod";
import { DurationSchema } from "./duration";
import { EntityIdSchema } from "./ids";
import {
    ArticulationSchema,
    BarlineSchema,
    ClefSchema,
    DynamicMarkSchema,
    KeySignatureSchema,
    LyricSyllableSchema,
    SlurEdgeSchema,
    TieSchema,
    TimeSignatureSchema,
} from "./notation";
import { PitchSchema } from "./pitch";

export const OPENWKSCORE_SCHEMA_VERSION = 1 as const;

export const NoteEventSchema = z.object({
    kind: z.literal("note"),
    id: EntityIdSchema,
    pitch: PitchSchema,
    duration: DurationSchema,
    tie: TieSchema.optional(),
    slurs: z.array(SlurEdgeSchema).optional(),
    lyrics: z.array(LyricSyllableSchema).optional(),
    dynamics: DynamicMarkSchema.optional(),
    articulations: z.array(ArticulationSchema).optional(),
});
export type NoteEvent = z.infer<typeof NoteEventSchema>;

export const RestEventSchema = z.object({
    kind: z.literal("rest"),
    id: EntityIdSchema,
    duration: DurationSchema,
    fullMeasure: z.boolean().optional(),
});
export type RestEvent = z.infer<typeof RestEventSchema>;

export const ChordEventSchema = z.object({
    kind: z.literal("chord"),
    id: EntityIdSchema,
    pitches: z.array(PitchSchema).min(2),
    duration: DurationSchema,
    ties: z.array(TieSchema).optional(),
    slurs: z.array(SlurEdgeSchema).optional(),
    lyrics: z.array(LyricSyllableSchema).optional(),
    dynamics: DynamicMarkSchema.optional(),
    articulations: z.array(ArticulationSchema).optional(),
});
export type ChordEvent = z.infer<typeof ChordEventSchema>;

export const MusicItemSchema = z.discriminatedUnion("kind", [
    NoteEventSchema,
    RestEventSchema,
    ChordEventSchema,
]);
export type MusicItem = z.infer<typeof MusicItemSchema>;

export const VoiceNumberSchema = z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
]);
export type VoiceNumber = z.infer<typeof VoiceNumberSchema>;

export const VoiceSchema = z.object({
    id: EntityIdSchema,
    number: VoiceNumberSchema,
    items: z.array(MusicItemSchema),
});
export type Voice = z.infer<typeof VoiceSchema>;

export const MeasureSchema = z.object({
    id: EntityIdSchema,
    number: z.number().int().min(1),
    clef: ClefSchema.optional(),
    keySignature: KeySignatureSchema.optional(),
    timeSignature: TimeSignatureSchema.optional(),
    tempo: z.number().min(20).max(300).optional(),
    barline: BarlineSchema.optional(),
    voices: z.array(VoiceSchema).min(1),
});
export type Measure = z.infer<typeof MeasureSchema>;

export const StaffSchema = z.object({
    id: EntityIdSchema,
    clef: ClefSchema,
    measures: z.array(MeasureSchema).min(1),
});
export type Staff = z.infer<typeof StaffSchema>;

export const VocalRangeSchema = z.object({
    minMidi: z.number().int().min(0).max(127),
    maxMidi: z.number().int().min(0).max(127),
});
export type VocalRange = z.infer<typeof VocalRangeSchema>;

export const InstrumentSchema = z.object({
    id: EntityIdSchema,
    name: z.string().min(1).max(80),
    shortName: z.string().min(1).max(16),
    midiProgram: z.number().int().min(0).max(127),
    transposeSemitones: z.number().int().min(-24).max(24),
    vocalRange: VocalRangeSchema.optional(),
});
export type Instrument = z.infer<typeof InstrumentSchema>;

export const MixerChannelSchema = z.object({
    volume: z.number().min(0).max(1),
    pan: z.number().min(-1).max(1),
    muted: z.boolean(),
    solo: z.boolean(),
});
export type MixerChannel = z.infer<typeof MixerChannelSchema>;

export const PartSchema = z.object({
    id: EntityIdSchema,
    instrument: InstrumentSchema,
    staves: z.array(StaffSchema).min(1),
    mixer: MixerChannelSchema,
});
export type Part = z.infer<typeof PartSchema>;

export const ScoreSchema = z.object({
    schemaVersion: z.literal(OPENWKSCORE_SCHEMA_VERSION),
    id: EntityIdSchema,
    title: z.string().min(1).max(160),
    subtitle: z.string().max(160).optional(),
    composer: z.string().max(120),
    lyricist: z.string().max(120).optional(),
    tempo: z.number().min(20).max(300),
    keySignature: KeySignatureSchema,
    timeSignature: TimeSignatureSchema,
    parts: z.array(PartSchema).min(1),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
});
export type Score = z.infer<typeof ScoreSchema>;

// Serialise et valide le score en une passe (fail-fast avant ecriture disque ou SQLite)
export function serializeScore(score: Score): string {
    const validated = ScoreSchema.parse(score);
    return JSON.stringify(validated);
}

// Parse le JSON brut puis valide le schema versionne en preservant l'erreur source
export function deserializeScore(rawJson: string): Score {
    let parsed: unknown;
    try {
        parsed = JSON.parse(rawJson);
    } catch (err) {
        throw new Error(
            `Invalid score JSON: ${err instanceof Error ? err.message : "parse error"}`,
            { cause: err },
        );
    }
    return ScoreSchema.parse(parsed);
}