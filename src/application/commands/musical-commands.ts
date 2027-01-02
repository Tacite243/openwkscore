import {
    createEmptyMeasure,
    transposePitchSemitones,
    type Duration,
    type EntityId,
    type KeySignature,
    type Measure,
    type MusicItem,
    type Pitch,
    type Score,
} from "@/domain";
import {
    getVoiceAt,
    updateMeasureAtIndex,
    updateVoiceInMeasure,
} from "./score-helpers";
import type { CommandTarget, ScoreCommand } from "./types";

export interface VoiceLocation {
    readonly partId: EntityId;
    readonly staffId: EntityId;
    readonly measureIndex: number;
    readonly voiceNumber: number;
}

// --- 1. Inserer un item musical (Note, Rest ou Chord) ---
export class InsertItemCommand implements ScoreCommand {
    readonly type = "INSERT_ITEM";
    readonly label = "Ajouter un élément";
    readonly affected: readonly CommandTarget[];

    constructor(
        private readonly location: VoiceLocation,
        private readonly itemIndex: number,
        private readonly item: MusicItem,
    ) {
        this.affected = [location];
    }

    execute(score: Score): Score {
        const { partId, staffId, measureIndex, voiceNumber } = this.location;
        return updateVoiceInMeasure(
            score,
            partId,
            staffId,
            measureIndex,
            voiceNumber,
            (voice) => {
                if (this.itemIndex < 0 || this.itemIndex > voice.items.length) {
                    throw new RangeError(`Insert index ${this.itemIndex} out of bounds`);
                }
                const nextItems = [...voice.items];
                nextItems.splice(this.itemIndex, 0, this.item);
                return { ...voice, items: nextItems };
            },
        );
    }

    undo(score: Score): Score {
        const { partId, staffId, measureIndex, voiceNumber } = this.location;
        return updateVoiceInMeasure(
            score,
            partId,
            staffId,
            measureIndex,
            voiceNumber,
            (voice) => {
                const nextItems = [...voice.items];
                nextItems.splice(this.itemIndex, 1);
                return { ...voice, items: nextItems };
            },
        );
    }
}

// --- 2. Supprimer un item musical (cache l'item supprime pour undo O(1)) ---
export class DeleteItemCommand implements ScoreCommand {
    readonly type = "DELETE_ITEM";
    readonly label = "Supprimer un élément";
    readonly affected: readonly CommandTarget[];
    private deletedItem: MusicItem | null = null;

    constructor(
        private readonly location: VoiceLocation,
        private readonly itemIndex: number,
    ) {
        this.affected = [location];
    }

    execute(score: Score): Score {
        const { partId, staffId, measureIndex, voiceNumber } = this.location;
        const voice = getVoiceAt(score, partId, staffId, measureIndex, voiceNumber);
        const target = voice.items[this.itemIndex];
        if (!target) {
            throw new RangeError(`Delete index ${this.itemIndex} out of bounds`);
        }
        this.deletedItem = target;

        return updateVoiceInMeasure(
            score,
            partId,
            staffId,
            measureIndex,
            voiceNumber,
            (current) => {
                const nextItems = [...current.items];
                nextItems.splice(this.itemIndex, 1);
                return { ...current, items: nextItems };
            },
        );
    }

    undo(score: Score): Score {
        if (!this.deletedItem) {
            throw new Error("Cannot undo DeleteItemCommand before execute()");
        }
        const restored = this.deletedItem;
        const { partId, staffId, measureIndex, voiceNumber } = this.location;

        return updateVoiceInMeasure(
            score,
            partId,
            staffId,
            measureIndex,
            voiceNumber,
            (current) => {
                const nextItems = [...current.items];
                nextItems.splice(this.itemIndex, 0, restored);
                return { ...current, items: nextItems };
            },
        );
    }
}

// --- 3. Modifier la hauteur d'une Note (supporte la fusion consecutive) ---
export class ChangePitchCommand implements ScoreCommand {
    readonly type = "CHANGE_PITCH";
    readonly label = "Modifier la hauteur";
    readonly affected: readonly CommandTarget[];
    private previousPitch: Pitch | null = null;

    constructor(
        private readonly location: VoiceLocation,
        private readonly itemId: EntityId,
        private readonly nextPitch: Pitch,
        private readonly createdAtMs = Date.now(),
    ) {
        this.affected = [location];
    }

    execute(score: Score): Score {
        const { partId, staffId, measureIndex, voiceNumber } = this.location;
        return updateVoiceInMeasure(
            score,
            partId,
            staffId,
            measureIndex,
            voiceNumber,
            (voice) => {
                const idx = voice.items.findIndex((item) => item.id === this.itemId);
                const item = voice.items[idx];
                if (idx === -1 || !item || item.kind !== "note") {
                    throw new Error(`Note item not found: ${this.itemId}`);
                }
                this.previousPitch ??= item.pitch;
                const nextItems = [...voice.items];
                nextItems[idx] = { ...item, pitch: this.nextPitch };
                return { ...voice, items: nextItems };
            },
        );
    }

    undo(score: Score): Score {
        if (!this.previousPitch) {
            throw new Error("Cannot undo ChangePitchCommand before execute()");
        }
        const restorePitch = this.previousPitch;
        const { partId, staffId, measureIndex, voiceNumber } = this.location;

        return updateVoiceInMeasure(
            score,
            partId,
            staffId,
            measureIndex,
            voiceNumber,
            (voice) => {
                const idx = voice.items.findIndex((item) => item.id === this.itemId);
                const item = voice.items[idx];
                if (idx === -1 || !item || item.kind !== "note") {
                    throw new Error(`Note item not found: ${this.itemId}`);
                }
                const nextItems = [...voice.items];
                nextItems[idx] = { ...item, pitch: restorePitch };
                return { ...voice, items: nextItems };
            },
        );
    }

    canMergeWith(next: ScoreCommand): boolean {
        if (!(next instanceof ChangePitchCommand)) return false;
        return (
            next.itemId === this.itemId &&
            next.location.measureIndex === this.location.measureIndex &&
            next.createdAtMs - this.createdAtMs <= 800
        );
    }

    mergeWith(next: ScoreCommand): ScoreCommand {
        if (!(next instanceof ChangePitchCommand)) {
            throw new Error("Incompatible command merge");
        }
        const merged = new ChangePitchCommand(
            this.location,
            this.itemId,
            next.nextPitch,
            next.createdAtMs,
        );
        // On conserve le pitch original d'avant la serie de changements
        merged.previousPitch = this.previousPitch;
        return merged;
    }
}

// --- 4. Modifier la duree d'un element (Note, Rest ou Chord) ---
export class ChangeDurationCommand implements ScoreCommand {
    readonly type = "CHANGE_DURATION";
    readonly label = "Modifier la durée";
    readonly affected: readonly CommandTarget[];
    private previousDuration: Duration | null = null;

    constructor(
        private readonly location: VoiceLocation,
        private readonly itemId: EntityId,
        private readonly nextDuration: Duration,
    ) {
        this.affected = [location];
    }

    execute(score: Score): Score {
        const { partId, staffId, measureIndex, voiceNumber } = this.location;
        return updateVoiceInMeasure(
            score,
            partId,
            staffId,
            measureIndex,
            voiceNumber,
            (voice) => {
                const idx = voice.items.findIndex((item) => item.id === this.itemId);
                const item = voice.items[idx];
                if (idx === -1 || !item) {
                    throw new Error(`MusicItem not found: ${this.itemId}`);
                }
                this.previousDuration ??= item.duration;
                const nextItems = [...voice.items];
                nextItems[idx] = { ...item, duration: this.nextDuration };
                return { ...voice, items: nextItems };
            },
        );
    }

    undo(score: Score): Score {
        if (!this.previousDuration) {
            throw new Error("Cannot undo ChangeDurationCommand before execute()");
        }
        const restoreDuration = this.previousDuration;
        const { partId, staffId, measureIndex, voiceNumber } = this.location;

        return updateVoiceInMeasure(
            score,
            partId,
            staffId,
            measureIndex,
            voiceNumber,
            (voice) => {
                const idx = voice.items.findIndex((item) => item.id === this.itemId);
                const item = voice.items[idx];
                if (idx === -1 || !item) {
                    throw new Error(`MusicItem not found: ${this.itemId}`);
                }
                const nextItems = [...voice.items];
                nextItems[idx] = { ...item, duration: restoreDuration };
                return { ...voice, items: nextItems };
            },
        );
    }
}

// --- 5. Ajouter une mesure synchronisee sur toutes les portees (SATB / Piano) ---
export class AddMeasureCommand implements ScoreCommand {
    readonly type = "ADD_MEASURE";
    readonly label = "Ajouter une mesure";
    readonly affected: readonly CommandTarget[] = [{ fullScore: true }];
    private insertedAtIndex: number | null = null;
    private generatedMeasureIds: Map<EntityId, EntityId> = new Map();

    constructor(private readonly insertIndex?: number) { }

    execute(score: Score): Score {
        const firstStaff = score.parts[0]?.staves[0];
        if (!firstStaff) throw new Error("Score has no staves");

        const targetIndex = this.insertIndex ?? firstStaff.measures.length;
        if (targetIndex < 0 || targetIndex > firstStaff.measures.length) {
            throw new RangeError(`Measure insert index ${targetIndex} out of bounds`);
        }
        this.insertedAtIndex = targetIndex;

        const nextParts = score.parts.map((part) => ({
            ...part,
            staves: part.staves.map((staff) => {
                const created = createEmptyMeasure(targetIndex + 1, false);
                // Garde un ID deterministe si la commande est rejouee via Redo
                const reusedId = this.generatedMeasureIds.get(staff.id);
                const measureToInsert: Measure = reusedId
                    ? { ...created, id: reusedId }
                    : created;
                this.generatedMeasureIds.set(staff.id, measureToInsert.id);

                const nextMeasures = [...staff.measures];
                nextMeasures.splice(targetIndex, 0, measureToInsert);

                // Renumerote proprement et maintient la barre finale sur la derniere mesure
                const normalized = nextMeasures.map((m, idx) => ({
                    ...m,
                    number: idx + 1,
                    barline:
                        idx === nextMeasures.length - 1
                            ? ("final" as const)
                            : m.barline === "final"
                                ? ("regular" as const)
                                : m.barline,
                }));

                return { ...staff, measures: normalized };
            }),
        }));

        return { ...score, parts: nextParts, updatedAt: new Date().toISOString() };
    }

    undo(score: Score): Score {
        if (this.insertedAtIndex === null) {
            throw new Error("Cannot undo AddMeasureCommand before execute()");
        }
        const targetIndex = this.insertedAtIndex;

        const nextParts = score.parts.map((part) => ({
            ...part,
            staves: part.staves.map((staff) => {
                if (staff.measures.length <= 1) {
                    throw new Error("Cannot remove the last remaining measure");
                }
                const nextMeasures = [...staff.measures];
                nextMeasures.splice(targetIndex, 1);

                const normalized = nextMeasures.map((m, idx) => ({
                    ...m,
                    number: idx + 1,
                    barline:
                        idx === nextMeasures.length - 1
                            ? ("final" as const)
                            : m.barline,
                }));

                return { ...staff, measures: normalized };
            }),
        }));

        return { ...score, parts: nextParts, updatedAt: new Date().toISOString() };
    }
}

// --- 6. Modifier le tempo global ---
export class ChangeTempoCommand implements ScoreCommand {
    readonly type = "CHANGE_TEMPO";
    readonly label = "Modifier le tempo";
    readonly affected: readonly CommandTarget[] = [{ fullScore: true }];
    private previousTempo: number | null = null;

    constructor(private readonly nextTempo: number) {
        if (nextTempo < 20 || nextTempo > 300) {
            throw new RangeError(`Tempo ${nextTempo} out of bounds (20..300)`);
        }
    }

    execute(score: Score): Score {
        this.previousTempo ??= score.tempo;
        return {
            ...score,
            tempo: this.nextTempo,
            updatedAt: new Date().toISOString(),
        };
    }

    undo(score: Score): Score {
        if (this.previousTempo === null) {
            throw new Error("Cannot undo ChangeTempoCommand before execute()");
        }
        return {
            ...score,
            tempo: this.previousTempo,
            updatedAt: new Date().toISOString(),
        };
    }
}

// --- 7. Modifier l'armure sur une mesure (ex: mesure 0 pour l'armure globale) ---
export class ChangeMeasureKeySignatureCommand implements ScoreCommand {
    readonly type = "CHANGE_KEY_SIGNATURE";
    readonly label = "Modifier la tonalité";
    readonly affected: readonly CommandTarget[];
    private previousKey: KeySignature | undefined;

    constructor(
        private readonly partId: EntityId,
        private readonly staffId: EntityId,
        private readonly measureIndex: number,
        private readonly nextKey: KeySignature,
    ) {
        this.affected = [{ partId, staffId, measureIndex }];
    }

    execute(score: Score): Score {
        return updateMeasureAtIndex(
            score,
            this.partId,
            this.staffId,
            this.measureIndex,
            (measure) => {
                this.previousKey ??= measure.keySignature;
                return { ...measure, keySignature: this.nextKey };
            },
        );
    }

    undo(score: Score): Score {
        return updateMeasureAtIndex(
            score,
            this.partId,
            this.staffId,
            this.measureIndex,
            (measure) => ({ ...measure, keySignature: this.previousKey }),
        );
    }
}

// --- 8. Transposer toute la partition (Undo 100% lossless via snapshot des pitches modifies) ---
export class TransposeScoreCommand implements ScoreCommand {
    readonly type = "TRANSPOSE_SCORE";
    readonly label = "Transposer la partition";
    readonly affected: readonly CommandTarget[] = [{ fullScore: true }];
    private previousPitchesByItemId: Map<EntityId, Pitch | Pitch[]> = new Map();

    constructor(
        private readonly semitones: number,
        private readonly preferFlats = false,
    ) { }

    execute(score: Score): Score {
        if (this.semitones === 0) return score;
        const saved = new Map<EntityId, Pitch | Pitch[]>();

        const nextParts = score.parts.map((part) => ({
            ...part,
            staves: part.staves.map((staff) => ({
                ...staff,
                measures: staff.measures.map((measure) => ({
                    ...measure,
                    voices: measure.voices.map((voice) => ({
                        ...voice,
                        items: voice.items.map((item) => {
                            if (item.kind === "note") {
                                saved.set(item.id, item.pitch);
                                return {
                                    ...item,
                                    pitch: transposePitchSemitones(
                                        item.pitch,
                                        this.semitones,
                                        this.preferFlats,
                                    ),
                                };
                            }
                            if (item.kind === "chord") {
                                saved.set(item.id, item.pitches);
                                return {
                                    ...item,
                                    pitches: item.pitches.map((p) =>
                                        transposePitchSemitones(p, this.semitones, this.preferFlats),
                                    ),
                                };
                            }
                            return item;
                        }),
                    })),
                })),
            })),
        }));

        this.previousPitchesByItemId = saved;
        return { ...score, parts: nextParts, updatedAt: new Date().toISOString() };
    }

    undo(score: Score): Score {
        if (this.semitones === 0) return score;

        const nextParts = score.parts.map((part) => ({
            ...part,
            staves: part.staves.map((staff) => ({
                ...staff,
                measures: staff.measures.map((measure) => ({
                    ...measure,
                    voices: measure.voices.map((voice) => ({
                        ...voice,
                        items: voice.items.map((item) => {
                            const prev = this.previousPitchesByItemId.get(item.id);
                            if (!prev) return item;
                            if (item.kind === "note" && !Array.isArray(prev)) {
                                return { ...item, pitch: prev };
                            }
                            if (item.kind === "chord" && Array.isArray(prev)) {
                                return { ...item, pitches: prev };
                            }
                            return item;
                        }),
                    })),
                })),
            })),
        }));

        return { ...score, parts: nextParts, updatedAt: new Date().toISOString() };
    }
}