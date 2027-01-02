import type { EntityId, Score } from "@/domain";

export type AudioPlaybackStatus = "stopped" | "playing" | "paused";

export interface AudioLoopRange {
    readonly startTick: number;
    readonly endTick: number;
}

export interface AudioTrackMix {
    readonly volume: number; // 0..1
    readonly pan: number; // -1..1
    readonly muted: boolean;
    readonly solo: boolean;
}

export interface AudioEngineState {
    readonly status: AudioPlaybackStatus;
    readonly currentTick: number;
    readonly totalTicks: number;
    readonly tempo: number;
    readonly masterVolume: number;
    readonly metronomeEnabled: boolean;
    readonly soundFontName: string | null;
    readonly loopRange: AudioLoopRange | null;
}

export interface AudioEngine {
    initialize(): Promise<void>;
    loadSoundFont(filePath: string): Promise<string>;
    unloadSoundFont(): Promise<void>;
    loadScore(score: Score): Promise<void>;
    play(fromTick?: number): Promise<void>;
    pause(): Promise<void>;
    stop(): Promise<void>;
    seek(tick: number): Promise<void>;
    setTempo(bpm: number): Promise<void>;
    setMasterVolume(volume: number): Promise<void>;
    setTrackMix(partId: EntityId, mix: AudioTrackMix): Promise<void>;
    setLoopRange(range: AudioLoopRange | null): Promise<void>;
    setMetronome(enabled: boolean): Promise<void>;
    exportWav(score: Score, outputPath: string): Promise<void>;
    getState(): Promise<AudioEngineState>;
    dispose(): Promise<void>;
}