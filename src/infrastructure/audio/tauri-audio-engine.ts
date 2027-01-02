import { invoke, isTauri } from "@tauri-apps/api/core";
import { z } from "zod";
import {
  compileScoreToAudioTimeline,
  type AudioEngine,
  type AudioEngineState,
  type AudioLoopRange,
  type AudioTrackMix,
} from "@/application";
import type { EntityId, Score } from "@/domain";

const AudioEngineStateSchema = z.object({
  status: z.enum(["stopped", "playing", "paused"]),
  currentTick: z.number().nonnegative(),
  totalTicks: z.number().nonnegative(),
  tempo: z.number().positive(),
  masterVolume: z.number().min(0),
  metronomeEnabled: z.boolean(),
  soundFontName: z.string().nullable(),
  loopRange: z
    .object({
      startTick: z.number().nonnegative(),
      endTick: z.number().nonnegative(),
    })
    .nullable(),
});

const INITIAL_FALLBACK_STATE: AudioEngineState = {
  status: "stopped",
  currentTick: 0,
  totalTicks: 0,
  tempo: 100,
  masterVolume: 0.85,
  metronomeEnabled: false,
  soundFontName: null,
  loopRange: null,
};

export class TauriAudioEngine implements AudioEngine {
  private fallbackState: AudioEngineState = INITIAL_FALLBACK_STATE;

  async initialize(): Promise<void> {
    if (!isTauri()) return;
    await invoke<string | null>("audio_initialize");
  }

  async loadSoundFont(filePath: string): Promise<string> {
    if (!isTauri()) {
      this.fallbackState = { ...this.fallbackState, soundFontName: filePath };
      return filePath;
    }
    const raw = await invoke<unknown>("audio_load_soundfont", { filePath });
    return z.string().parse(raw);
  }

  async unloadSoundFont(): Promise<void> {
    if (!isTauri()) {
      this.fallbackState = { ...this.fallbackState, soundFontName: null };
      return;
    }
    await invoke<void>("audio_unload_soundfont");
  }

  async loadScore(score: Score): Promise<void> {
    const timeline = compileScoreToAudioTimeline(score);
    if (!isTauri()) {
      this.fallbackState = {
        ...this.fallbackState,
        totalTicks: timeline.totalTicks,
        tempo: timeline.tempo,
      };
      return;
    }
    await invoke<void>("audio_load_timeline", { timeline });
  }

  async play(fromTick?: number): Promise<void> {
    if (!isTauri()) {
      this.fallbackState = {
        ...this.fallbackState,
        status: "playing",
        currentTick: fromTick ?? this.fallbackState.currentTick,
      };
      return;
    }
    await invoke<void>("audio_play", { fromTick: fromTick ?? null });
  }

  async pause(): Promise<void> {
    if (!isTauri()) {
      this.fallbackState = { ...this.fallbackState, status: "paused" };
      return;
    }
    await invoke<void>("audio_pause");
  }

  async stop(): Promise<void> {
    if (!isTauri()) {
      this.fallbackState = {
        ...this.fallbackState,
        status: "stopped",
        currentTick: 0,
      };
      return;
    }
    await invoke<void>("audio_stop");
  }

  async seek(tick: number): Promise<void> {
    if (!isTauri()) {
      this.fallbackState = { ...this.fallbackState, currentTick: tick };
      return;
    }
    await invoke<void>("audio_seek", { tick: Math.max(0, Math.round(tick)) });
  }

  async setTempo(bpm: number): Promise<void> {
    if (!isTauri()) {
      this.fallbackState = { ...this.fallbackState, tempo: bpm };
      return;
    }
    await invoke<void>("audio_set_tempo", { bpm });
  }

  async setMasterVolume(volume: number): Promise<void> {
    if (!isTauri()) {
      this.fallbackState = { ...this.fallbackState, masterVolume: volume };
      return;
    }
    await invoke<void>("audio_set_master_volume", { volume });
  }

  async setTrackMix(partId: EntityId, mix: AudioTrackMix): Promise<void> {
    if (!isTauri()) return;
    await invoke<void>("audio_set_track_mix", { partId, mix });
  }

  async setLoopRange(range: AudioLoopRange | null): Promise<void> {
    if (!isTauri()) {
      this.fallbackState = { ...this.fallbackState, loopRange: range };
      return;
    }
    await invoke<void>("audio_set_loop_range", { range });
  }

  async setMetronome(enabled: boolean): Promise<void> {
    if (!isTauri()) {
      this.fallbackState = { ...this.fallbackState, metronomeEnabled: enabled };
      return;
    }
    await invoke<void>("audio_set_metronome", { enabled });
  }

  async exportWav(score: Score, outputPath: string): Promise<void> {
    if (!isTauri()) return;
    const timeline = compileScoreToAudioTimeline(score);
    await invoke<void>("audio_export_wav", { timeline, outputPath });
  }

  async getState(): Promise<AudioEngineState> {
    if (!isTauri()) {
      return this.fallbackState;
    }
    const raw = await invoke<unknown>("audio_get_state");
    return AudioEngineStateSchema.parse(raw);
  }

  async dispose(): Promise<void> {
    await this.stop();
  }
}

export const audioEngine: AudioEngine = new TauriAudioEngine();