import { invoke, isTauri } from "@tauri-apps/api/core";
import { z } from "zod";
import {
    ScoreSummarySchema,
    type ScoreListFilter,
    type ScoreRepository,
    type ScoreSummary,
} from "@/application";
import {
    deserializeScore,
    serializeScore,
    type EntityId,
    type Score,
} from "@/domain";
import { LocalScoreRepository } from "./local-score-repository";

const ScoreSummaryListSchema = z.array(ScoreSummarySchema);

export class TauriScoreRepository implements ScoreRepository {
    private readonly browserFallback = new LocalScoreRepository();

    private useNativeBackend(): boolean {
        return isTauri();
    }

    async listScores(filter: ScoreListFilter = {}): Promise<ScoreSummary[]> {
        if (!this.useNativeBackend()) {
            return this.browserFallback.listScores(filter);
        }

        const raw = await invoke<unknown>("db_list_scores", {
            filter: {
                search: filter.search ?? null,
                favoritesOnly: filter.favoritesOnly ?? false,
                tag: filter.tag ?? null,
            },
        });
        return ScoreSummaryListSchema.parse(raw);
    }

    async getScoreById(id: EntityId): Promise<Score | null> {
        if (!this.useNativeBackend()) {
            return this.browserFallback.getScoreById(id);
        }

        const raw = await invoke<unknown>("db_get_score", { id });
        if (raw === null || raw === undefined) {
            return null;
        }
        const json = z.string().parse(raw);
        return deserializeScore(json);
    }

    async saveScore(score: Score): Promise<ScoreSummary> {
        if (!this.useNativeBackend()) {
            return this.browserFallback.saveScore(score);
        }

        const rawJson = serializeScore(score);
        const measureCount = score.parts[0]?.staves[0]?.measures.length ?? 1;

        const rawSummary = await invoke<unknown>("db_save_score", {
            payload: {
                id: score.id,
                title: score.title,
                composer: score.composer,
                partCount: score.parts.length,
                measureCount,
                updatedAt: score.updatedAt,
                rawJson,
            },
        });

        // Nettoie l'eventuel brouillon autosave apres une sauvegarde explicite reussie
        await this.clearAutosave(score.id);
        return ScoreSummarySchema.parse(rawSummary);
    }

    async deleteScore(id: EntityId): Promise<void> {
        if (!this.useNativeBackend()) {
            return this.browserFallback.deleteScore(id);
        }

        await invoke<void>("db_delete_score", { id });
    }

    async toggleFavorite(id: EntityId): Promise<boolean> {
        if (!this.useNativeBackend()) {
            return this.browserFallback.toggleFavorite(id);
        }

        const raw = await invoke<unknown>("db_toggle_favorite", { id });
        return z.boolean().parse(raw);
    }

    async saveAutosaveSnapshot(scoreId: EntityId, score: Score): Promise<void> {
        if (!this.useNativeBackend()) {
            return this.browserFallback.saveAutosaveSnapshot(scoreId, score);
        }

        const rawJson = serializeScore(score);
        await invoke<void>("db_save_autosave", { scoreId, rawJson });
    }

    async getLatestAutosave(scoreId: EntityId): Promise<Score | null> {
        if (!this.useNativeBackend()) {
            return this.browserFallback.getLatestAutosave(scoreId);
        }

        const raw = await invoke<unknown>("db_get_autosave", { scoreId });
        if (raw === null || raw === undefined) {
            return null;
        }
        const json = z.string().parse(raw);
        return deserializeScore(json);
    }

    async clearAutosave(scoreId: EntityId): Promise<void> {
        if (!this.useNativeBackend()) {
            return this.browserFallback.clearAutosave(scoreId);
        }

        await invoke<void>("db_clear_autosave", { scoreId });
    }
}