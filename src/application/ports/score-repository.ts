import { z } from "zod";
import { EntityIdSchema, type EntityId, type Score } from "@/domain";

export const ScoreSummarySchema = z.object({
    id: EntityIdSchema,
    title: z.string(),
    composer: z.string(),
    partCount: z.number().int().min(1),
    measureCount: z.number().int().min(1),
    isFavorite: z.boolean(),
    tags: z.array(z.string()),
    updatedAt: z.string(),
});

export type ScoreSummary = z.infer<typeof ScoreSummarySchema>;

export interface ScoreListFilter {
    readonly search?: string;
    readonly favoritesOnly?: boolean;
    readonly tag?: string;
}

export interface ScoreRepository {
    listScores(filter?: ScoreListFilter): Promise<ScoreSummary[]>;
    getScoreById(id: EntityId): Promise<Score | null>;
    saveScore(score: Score): Promise<ScoreSummary>;
    deleteScore(id: EntityId): Promise<void>;
    toggleFavorite(id: EntityId): Promise<boolean>;
    saveAutosaveSnapshot(scoreId: EntityId, score: Score): Promise<void>;
    getLatestAutosave(scoreId: EntityId): Promise<Score | null>;
    clearAutosave(scoreId: EntityId): Promise<void>;
}