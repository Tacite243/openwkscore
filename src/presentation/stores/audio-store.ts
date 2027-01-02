import { create } from "zustand";
import {
    compileScoreToAudioTimeline,
    type AudioEngineState,
    type AudioLoopRange,
    type CompiledAudioTimeline,
} from "@/application";
import type { EntityId, Score } from "@/domain";
import { audioEngine } from "@/infrastructure/audio/tauri-audio-engine";

interface AudioStoreState extends AudioEngineState {
    readonly timeline: CompiledAudioTimeline | null;
    readonly activeNoteIds: readonly EntityId[];
    readonly activeMeasureIndex: number | null;
    readonly audioError: string | null;

    syncFromBackend: () => Promise<void>;
    playScore: (score: Score, fromTick?: number) => Promise<void>;
    pause: () => Promise<void>;
    stop: () => Promise<void>;
    seekToMeasure: (measureIndex: number) => Promise<void>;
    setTempo: (bpm: number) => Promise<void>;
    setMasterVolume: (volume: number) => Promise<void>;
    setMetronome: (enabled: boolean) => Promise<void>;
    setLoopMeasure: (score: Score, measureIndex: number | null) => Promise<void>;
    loadSoundFont: (filePath: string) => Promise<void>;
    unloadSoundFont: () => Promise<void>;
    exportWav: (score: Score, outputPath: string) => Promise<void>;
    clearError: () => void;
}

let pollingHandle: ReturnType<typeof setInterval> | null = null;

function stopPolling(): void {
    if (pollingHandle !== null) {
        clearInterval(pollingHandle);
        pollingHandle = null;
    }
}

function computeActiveNotes(
    timeline: CompiledAudioTimeline | null,
    currentTick: number,
    isPlaying: boolean,
): { activeNoteIds: EntityId[]; activeMeasureIndex: number | null } {
    if (!timeline || !isPlaying) {
        return { activeNoteIds: [], activeMeasureIndex: null };
    }

    const activeNoteIds: EntityId[] = [];
    for (const n of timeline.notes) {
        if (n.startTick > currentTick) break;
        if (n.endTick > currentTick) {
            activeNoteIds.push(n.itemId);
        }
    }

    const measureSpan = timeline.measures.find(
        (m) => currentTick >= m.startTick && currentTick < m.endTick,
    );

    return {
        activeNoteIds,
        activeMeasureIndex: measureSpan?.measureIndex ?? null,
    };
}

export const useAudioStore = create<AudioStoreState>((set, get) => ({
    status: "stopped",
    currentTick: 0,
    totalTicks: 0,
    tempo: 100,
    masterVolume: 0.85,
    metronomeEnabled: false,
    soundFontName: null,
    loopRange: null,
    timeline: null,
    activeNoteIds: [],
    activeMeasureIndex: null,
    audioError: null,

    syncFromBackend: async () => {
        try {
            const state = await audioEngine.getState();
            const { timeline } = get();
            const active = computeActiveNotes(
                timeline,
                state.currentTick,
                state.status === "playing",
            );
            set({
                ...state,
                activeNoteIds: active.activeNoteIds,
                activeMeasureIndex: active.activeMeasureIndex,
            });

            if (state.status !== "playing") {
                stopPolling();
            }
        } catch (err) {
            stopPolling();
            set({
                audioError: err instanceof Error ? err.message : "Erreur audio",
            });
        }
    },

    playScore: async (score, fromTick) => {
        try {
            set({ audioError: null });
            const timeline = compileScoreToAudioTimeline(score);
            await audioEngine.initialize();
            await audioEngine.loadScore(score);
            await audioEngine.play(fromTick);

            set({ timeline });
            await get().syncFromBackend();

            stopPolling();
            pollingHandle = setInterval(() => {
                void get().syncFromBackend();
            }, 65);
        } catch (err) {
            stopPolling();
            set({
                audioError: err instanceof Error ? err.message : "Lecture impossible",
            });
        }
    },

    pause: async () => {
        stopPolling();
        await audioEngine.pause();
        await get().syncFromBackend();
    },

    stop: async () => {
        stopPolling();
        await audioEngine.stop();
        await get().syncFromBackend();
    },

    seekToMeasure: async (measureIndex) => {
        const span = get().timeline?.measures[measureIndex];
        if (!span) return;
        await audioEngine.seek(span.startTick);
        await get().syncFromBackend();
    },

    setTempo: async (bpm) => {
        await audioEngine.setTempo(bpm);
        await get().syncFromBackend();
    },

    setMasterVolume: async (volume) => {
        await audioEngine.setMasterVolume(volume);
        await get().syncFromBackend();
    },

    setMetronome: async (enabled) => {
        await audioEngine.setMetronome(enabled);
        await get().syncFromBackend();
    },

    setLoopMeasure: async (score, measureIndex) => {
        if (measureIndex === null) {
            await audioEngine.setLoopRange(null);
            await get().syncFromBackend();
            return;
        }
        const timeline = get().timeline ?? compileScoreToAudioTimeline(score);
        const span = timeline.measures[measureIndex];
        const range: AudioLoopRange | null = span
            ? { startTick: span.startTick, endTick: span.endTick }
            : null;
        await audioEngine.setLoopRange(range);
        await get().syncFromBackend();
    },

    loadSoundFont: async (filePath) => {
        try {
            set({ audioError: null });
            await audioEngine.loadSoundFont(filePath);
            await get().syncFromBackend();
        } catch (err) {
            set({
                audioError:
                    err instanceof Error ? err.message : "SoundFont .sf2 invalide",
            });
        }
    },

    unloadSoundFont: async () => {
        await audioEngine.unloadSoundFont();
        await get().syncFromBackend();
    },

    exportWav: async (score, outputPath) => {
        try {
            set({ audioError: null });
            await audioEngine.exportWav(score, outputPath);
        } catch (err) {
            set({
                audioError: err instanceof Error ? err.message : "Export WAV échoué",
            });
        }
    },

    clearError: () => set({ audioError: null }),
}));