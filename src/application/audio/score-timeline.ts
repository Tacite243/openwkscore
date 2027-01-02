import {
    durationToTicks,
    getEffectiveTimeSignature,
    measureCapacityTicks,
    pitchToMidi,
    TICKS_PER_QUARTER,
    type EntityId,
    type Pitch,
    type Score,
} from "@/domain";

// Reserve le canal 9 pour les percussions GM (metronome)
const MELODIC_CHANNELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15] as const;

export interface AudioTimelineTrack {
    readonly partId: EntityId;
    readonly channel: number;
    readonly midiProgram: number;
    readonly volume: number;
    readonly pan: number;
    readonly muted: boolean;
    readonly solo: boolean;
}

export interface AudioNoteEvent {
    readonly channel: number;
    readonly midiNote: number;
    readonly velocity: number;
    readonly startTick: number;
    readonly endTick: number;
    readonly partId: EntityId;
    readonly itemId: EntityId;
    readonly measureIndex: number;
}

export interface MeasureTickSpan {
    readonly measureIndex: number;
    readonly startTick: number;
    readonly endTick: number;
    readonly beats: number;
    readonly beatType: number;
}

export interface CompiledAudioTimeline {
    readonly tempo: number;
    readonly totalTicks: number;
    readonly tracks: readonly AudioTimelineTrack[];
    readonly notes: readonly AudioNoteEvent[];
    readonly measures: readonly MeasureTickSpan[];
}

function resolveSoundingMidi(pitch: Pitch, transposeSemitones: number): number {
    const raw = pitchToMidi(pitch) + transposeSemitones;
    return Math.max(0, Math.min(127, raw));
}

export function compileScoreToAudioTimeline(
    score: Score,
): CompiledAudioTimeline {
    const firstStaff = score.parts[0]?.staves[0];
    const measureCount = firstStaff?.measures.length ?? 0;

    // 1. Precalculer le debut et la fin en ticks de chaque mesure
    const measures: MeasureTickSpan[] = [];
    let cursorTick = 0;
    for (let m = 0; m < measureCount; m += 1) {
        const timeSig = firstStaff
            ? getEffectiveTimeSignature(score, firstStaff, m)
            : score.timeSignature;
        const cap = measureCapacityTicks(timeSig.beats, timeSig.beatType);
        measures.push({
            measureIndex: m,
            startTick: cursorTick,
            endTick: cursorTick + cap,
            beats: timeSig.beats,
            beatType: timeSig.beatType,
        });
        cursorTick += cap;
    }
    const totalTicks = cursorTick;

    // 2. Construire les pistes et compiler les notes (avec gestion des liaisons Tie)
    const tracks: AudioTimelineTrack[] = [];
    const notes: AudioNoteEvent[] = [];

    score.parts.forEach((part, partIdx) => {
        const channel = MELODIC_CHANNELS[partIdx % MELODIC_CHANNELS.length] ?? 0;
        tracks.push({
            partId: part.id,
            channel,
            midiProgram: part.instrument.midiProgram,
            volume: part.mixer.volume,
            pan: part.mixer.pan,
            muted: part.mixer.muted,
            solo: part.mixer.solo,
        });

        for (const staff of part.staves) {
            // Cle unique par (voiceNumber, midiNote) pour prolonger les notes liees
            const openTies = new Map<string, AudioNoteEvent>();

            for (let m = 0; m < staff.measures.length; m += 1) {
                const measure = staff.measures[m];
                const span = measures[m];
                if (!measure || !span) continue;

                const timeSig = getEffectiveTimeSignature(score, staff, m);
                const expectedTicks = measureCapacityTicks(
                    timeSig.beats,
                    timeSig.beatType,
                );

                for (const voice of measure.voices) {
                    let tickInMeasure = span.startTick;

                    for (const item of voice.items) {
                        const itemTicks =
                            item.kind === "rest" && item.fullMeasure
                                ? expectedTicks
                                : durationToTicks(item.duration);

                        const noteStart = tickInMeasure;
                        const noteEnd = tickInMeasure + itemTicks;
                        tickInMeasure = noteEnd;

                        if (item.kind === "note") {
                            const midiNote = resolveSoundingMidi(
                                item.pitch,
                                part.instrument.transposeSemitones,
                            );
                            const tieKey = `${voice.number}:${midiNote}`;
                            const existingTied = item.tie?.stop
                                ? openTies.get(tieKey)
                                : undefined;

                            if (existingTied) {
                                const extended: AudioNoteEvent = {
                                    ...existingTied,
                                    endTick: noteEnd,
                                };
                                openTies.set(tieKey, extended);
                                if (!item.tie?.start) {
                                    notes.push(extended);
                                    openTies.delete(tieKey);
                                }
                            } else {
                                const event: AudioNoteEvent = {
                                    channel,
                                    midiNote,
                                    velocity: 92,
                                    startTick: noteStart,
                                    endTick: noteEnd,
                                    partId: part.id,
                                    itemId: item.id,
                                    measureIndex: m,
                                };
                                if (item.tie?.start) {
                                    openTies.set(tieKey, event);
                                } else {
                                    notes.push(event);
                                }
                            }
                        } else if (item.kind === "chord") {
                            for (const pitch of item.pitches) {
                                const midiNote = resolveSoundingMidi(
                                    pitch,
                                    part.instrument.transposeSemitones,
                                );
                                notes.push({
                                    channel,
                                    midiNote,
                                    velocity: 88,
                                    startTick: noteStart,
                                    endTick: noteEnd,
                                    partId: part.id,
                                    itemId: item.id,
                                    measureIndex: m,
                                });
                            }
                        }
                    }
                }
            }

            // Cloture les eventuelles liaisons ouvertes en fin de partition
            for (const dangling of openTies.values()) {
                notes.push(dangling);
            }
        }
    });

    notes.sort((a, b) => a.startTick - b.startTick || a.channel - b.channel);

    return {
        tempo: score.tempo,
        totalTicks,
        tracks,
        notes,
        measures,
    };
}

export function ticksToSeconds(ticks: number, tempoBpm: number): number {
    return (ticks / TICKS_PER_QUARTER) * (60 / Math.max(1, tempoBpm));
}