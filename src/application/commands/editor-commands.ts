import {
    createEntityId,
    getEffectiveTimeSignature,
    normalizeMeasureRests,
    replaceItemWithRhythmicSplit,
    type Accidental,
    type Alter,
    type EntityId,
    type LyricSyllable,
    type MixerChannel,
    type MusicItem,
    type Score,
} from "@/domain";
import { getItemTicks } from "@/domain";
import { measureCapacityTicks } from "@/domain";
import type { VoiceLocation } from "./musical-commands";
import { getVoiceAt, updatePartById, updateVoiceInMeasure } from "./score-helpers";
import type { CommandTarget, ScoreCommand } from "./types";

// --- 1. Saisie rythmique intelligente d'une note ou d'un silence ---
export class SetNoteEntryCommand implements ScoreCommand {
    readonly type = "SET_NOTE_ENTRY";
    readonly label: string;
    readonly affected: readonly CommandTarget[];

    private previousItems: readonly MusicItem[] | null = null;
    private nextItems: readonly MusicItem[] | null = null;
    public nextCursorIndex = 0;

    constructor(
        private readonly location: VoiceLocation,
        private readonly itemIndex: number,
        private readonly newItem: MusicItem,
    ) {
        this.affected = [location];
        this.label = newItem.kind === "rest" ? "Saisir un silence" : "Saisir une note";
    }

    execute(score: Score): Score {
        const { partId, staffId, measureIndex, voiceNumber } = this.location;
        const part = score.parts.find((p) => p.id === partId);
        const staff = part?.staves.find((s) => s.id === staffId);
        if (!part || !staff) {
            throw new Error(`Target staff not found: ${staffId}`);
        }

        const timeSig = getEffectiveTimeSignature(score, staff, measureIndex);
        const voice = getVoiceAt(score, partId, staffId, measureIndex, voiceNumber);

        this.previousItems ??= voice.items;

        if (!this.nextItems) {
            const split = replaceItemWithRhythmicSplit(
                voice.items,
                this.itemIndex,
                this.newItem,
                timeSig,
            );
            this.nextItems = split.items;
            this.nextCursorIndex = split.nextCursorIndex;
        }

        const targetItems = [...this.nextItems];
        return updateVoiceInMeasure(
            score,
            partId,
            staffId,
            measureIndex,
            voiceNumber,
            (v) => ({ ...v, items: targetItems }),
        );
    }

    undo(score: Score): Score {
        if (!this.previousItems) {
            throw new Error("Cannot undo SetNoteEntryCommand before execute()");
        }
        const restored = [...this.previousItems];
        const { partId, staffId, measureIndex, voiceNumber } = this.location;

        return updateVoiceInMeasure(
            score,
            partId,
            staffId,
            measureIndex,
            voiceNumber,
            (v) => ({ ...v, items: restored }),
        );
    }
}

// --- 2. Supprimer une note/accord en la convertissant en silence de meme duree ---
export class DeleteNoteToRestCommand implements ScoreCommand {
    readonly type = "DELETE_TO_REST";
    readonly label = "Supprimer la note";
    readonly affected: readonly CommandTarget[];

    private previousItems: readonly MusicItem[] | null = null;
    private nextItems: readonly MusicItem[] | null = null;

    constructor(
        private readonly location: VoiceLocation,
        private readonly itemIndex: number,
    ) {
        this.affected = [location];
    }

    execute(score: Score): Score {
        const { partId, staffId, measureIndex, voiceNumber } = this.location;
        const part = score.parts.find((p) => p.id === partId);
        const staff = part?.staves.find((s) => s.id === staffId);
        if (!part || !staff) {
            throw new Error(`Target staff not found: ${staffId}`);
        }

        const timeSig = getEffectiveTimeSignature(score, staff, measureIndex);
        const expectedTicks = measureCapacityTicks(timeSig.beats, timeSig.beatType);
        const voice = getVoiceAt(score, partId, staffId, measureIndex, voiceNumber);
        const target = voice.items[this.itemIndex];
        if (!target) {
            throw new RangeError(`Item index ${this.itemIndex} out of bounds`);
        }

        this.previousItems ??= voice.items;

        if (!this.nextItems) {
            const restReplacement: MusicItem = {
                kind: "rest",
                id: createEntityId("rest"),
                duration: target.duration,
                fullMeasure:
                    getItemTicks(target, expectedTicks) === expectedTicks ? true : undefined,
            };
            const replaced = [...voice.items];
            replaced[this.itemIndex] = restReplacement;
            this.nextItems = normalizeMeasureRests(replaced, timeSig);
        }

        const targetItems = [...this.nextItems];
        return updateVoiceInMeasure(
            score,
            partId,
            staffId,
            measureIndex,
            voiceNumber,
            (v) => ({ ...v, items: targetItems }),
        );
    }

    undo(score: Score): Score {
        if (!this.previousItems) {
            throw new Error("Cannot undo DeleteNoteToRestCommand before execute()");
        }
        const restored = [...this.previousItems];
        const { partId, staffId, measureIndex, voiceNumber } = this.location;

        return updateVoiceInMeasure(
            score,
            partId,
            staffId,
            measureIndex,
            voiceNumber,
            (v) => ({ ...v, items: restored }),
        );
    }
}

// --- 3. Appliquer une alteration (#, b, becarre) sur une note ---
export class SetAccidentalCommand implements ScoreCommand {
    readonly type = "SET_ACCIDENTAL";
    readonly label = "Modifier l'altération";
    readonly affected: readonly CommandTarget[];

    private previousState: { alter: Alter; accidental?: Accidental } | null = null;

    constructor(
        private readonly location: VoiceLocation,
        private readonly itemId: EntityId,
        private readonly nextAlter: Alter,
        private readonly nextAccidental?: Accidental,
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
                const idx = voice.items.findIndex((it) => it.id === this.itemId);
                const item = voice.items[idx];
                if (idx === -1 || !item || item.kind !== "note") {
                    throw new Error(`Note item not found: ${this.itemId}`);
                }
                this.previousState ??= {
                    alter: item.pitch.alter,
                    accidental: item.pitch.accidental,
                };
                const nextItems = [...voice.items];
                nextItems[idx] = {
                    ...item,
                    pitch: {
                        ...item.pitch,
                        alter: this.nextAlter,
                        accidental: this.nextAccidental,
                    },
                };
                return { ...voice, items: nextItems };
            },
        );
    }

    undo(score: Score): Score {
        if (!this.previousState) {
            throw new Error("Cannot undo SetAccidentalCommand before execute()");
        }
        const prev = this.previousState;
        const { partId, staffId, measureIndex, voiceNumber } = this.location;

        return updateVoiceInMeasure(
            score,
            partId,
            staffId,
            measureIndex,
            voiceNumber,
            (voice) => {
                const idx = voice.items.findIndex((it) => it.id === this.itemId);
                const item = voice.items[idx];
                if (idx === -1 || !item || item.kind !== "note") {
                    throw new Error(`Note item not found: ${this.itemId}`);
                }
                const nextItems = [...voice.items];
                nextItems[idx] = {
                    ...item,
                    pitch: {
                        ...item.pitch,
                        alter: prev.alter,
                        accidental: prev.accidental,
                    },
                };
                return { ...voice, items: nextItems };
            },
        );
    }
}

// --- 4. Editer les paroles (couplet N) d'une note ou d'un accord ---
export class SetLyricCommand implements ScoreCommand {
    readonly type = "SET_LYRIC";
    readonly label = "Modifier les paroles";
    readonly affected: readonly CommandTarget[];

    private previousLyrics: readonly LyricSyllable[] | undefined;

    constructor(
        private readonly location: VoiceLocation,
        private readonly itemId: EntityId,
        private readonly syllable: LyricSyllable | null,
        private readonly verse = 1,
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
                const idx = voice.items.findIndex((it) => it.id === this.itemId);
                const item = voice.items[idx];
                if (idx === -1 || !item || item.kind === "rest") {
                    throw new Error(`Pitched item not found: ${this.itemId}`);
                }

                if (this.previousLyrics === undefined) {
                    this.previousLyrics = item.lyrics ?? [];
                }

                const filtered = (item.lyrics ?? []).filter(
                    (l) => l.verse !== this.verse,
                );
                const nextLyrics =
                    this.syllable && this.syllable.text.trim().length > 0
                        ? [...filtered, this.syllable].sort((a, b) => a.verse - b.verse)
                        : filtered;

                const nextItems = [...voice.items];
                nextItems[idx] = {
                    ...item,
                    lyrics: nextLyrics.length > 0 ? nextLyrics : undefined,
                };
                return { ...voice, items: nextItems };
            },
        );
    }

    undo(score: Score): Score {
        const { partId, staffId, measureIndex, voiceNumber } = this.location;
        const restored = this.previousLyrics ?? [];

        return updateVoiceInMeasure(
            score,
            partId,
            staffId,
            measureIndex,
            voiceNumber,
            (voice) => {
                const idx = voice.items.findIndex((it) => it.id === this.itemId);
                const item = voice.items[idx];
                if (idx === -1 || !item || item.kind === "rest") {
                    throw new Error(`Pitched item not found: ${this.itemId}`);
                }
                const nextItems = [...voice.items];
                nextItems[idx] = {
                    ...item,
                    lyrics: restored.length > 0 ? [...restored] : undefined,
                };
                return { ...voice, items: nextItems };
            },
        );
    }
}

// --- 5. Mettre a jour le mixeur d'une piste (Volume / Mute / Solo) ---
export class UpdatePartMixerCommand implements ScoreCommand {
    readonly type = "UPDATE_PART_MIXER";
    readonly label = "Modifier le mixage";
    readonly affected: readonly CommandTarget[];

    private previousMixer: MixerChannel | null = null;

    constructor(
        private readonly partId: EntityId,
        private readonly patch: Partial<MixerChannel>,
    ) {
        this.affected = [{ partId }];
    }

    execute(score: Score): Score {
        return updatePartById(score, this.partId, (part) => {
            this.previousMixer ??= part.mixer;
            return {
                ...part,
                mixer: {
                    ...part.mixer,
                    ...this.patch,
                },
            };
        });
    }

    undo(score: Score): Score {
        if (!this.previousMixer) {
            throw new Error("Cannot undo UpdatePartMixerCommand before execute()");
        }
        const restored = this.previousMixer;
        return updatePartById(score, this.partId, (part) => ({
            ...part,
            mixer: restored,
        }));
    }
}