import type { ScoreRepository } from "@/application";
import { TauriScoreRepository } from "./tauri-score-repository";

export * from "./local-score-repository";
export * from "./tauri-score-repository";

export const scoreRepository: ScoreRepository = new TauriScoreRepository();