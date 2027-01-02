import type {
    ScoreListFilter,
    ScoreRepository,
    ScoreSummary,
} from "@/application";
import {
    deserializeScore,
    serializeScore,
    type EntityId,
    type Score,
} from "@/domain";

const INDEX_KEY = "openwkscore:v1:index";
const SCORE_PREFIX = "openwkscore:v1:score:";
const AUTOSAVE_PREFIX = "openwkscore:v1:autosave:";

function toSummary(score: Score, previous?: ScoreSummary): ScoreSummary {
    return {
        id: score.id,
        title: score.title,
        composer: score.composer,
        partCount: score.parts.length,
        measureCount: score.parts[0]?.staves[0]?.measures.length ?? 1,
        isFavorite: previous?.isFavorite ?? false,
        tags: previous?.tags ?? [],
        updatedAt: score.updatedAt,
    };
}

export class LocalScoreRepository implements ScoreRepository {
    private readIndex(): ScoreSummary[] {
        const raw = globalThis.localStorage?.getItem(INDEX_KEY);
        if (!raw) return [];
        try {
            const parsed: unknown = JSON.parse(raw);
            return Array.isArray(parsed) ? (parsed as ScoreSummary[]) : [];
        } catch {
            return [];
        }
    }

    private writeIndex(items: ScoreSummary[]): void {
        globalThis.localStorage?.setItem(INDEX_KEY, JSON.stringify(items));
    }

    async listScores(filter: ScoreListFilter = {}): Promise<ScoreSummary[]> {
        const search = filter.search?.trim().toLowerCase() ?? "";
        const tag = filter.tag?.trim().toLowerCase();

        return this.readIndex()
            .filter((item) => {
                if (filter.favoritesOnly && !item.isFavorite) return false;
                if (tag && !item.tags.some((t) => t.toLowerCase() === tag)) return false;
                if (search) {
                    const matchTitle = item.title.toLowerCase().includes(search);
                    const matchComposer = item.composer.toLowerCase().includes(search);
                    if (!matchTitle && !matchComposer) return false;
                }
                return true;
            })
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }

    async getScoreById(id: EntityId): Promise<Score | null> {
        const raw = globalThis.localStorage?.getItem(`${SCORE_PREFIX}${id}`);
        if (!raw) return null;
        return deserializeScore(raw);
    }

    async saveScore(score: Score): Promise<ScoreSummary> {
        const serialized = serializeScore(score);
        globalThis.localStorage?.setItem(`${SCORE_PREFIX}${score.id}`, serialized);

        const index = this.readIndex();
        const existingIdx = index.findIndex((s) => s.id === score.id);
        const existing = existingIdx >= 0 ? index[existingIdx] : undefined;
        const summary = toSummary(score, existing);

        if (existingIdx >= 0) {
            index[existingIdx] = summary;
        } else {
            index.push(summary);
        }
        this.writeIndex(index);
        return summary;
    }

    async deleteScore(id: EntityId): Promise<void> {
        globalThis.localStorage?.removeItem(`${SCORE_PREFIX}${id}`);
        globalThis.localStorage?.removeItem(`${AUTOSAVE_PREFIX}${id}`);
        this.writeIndex(this.readIndex().filter((s) => s.id !== id));
    }

    async toggleFavorite(id: EntityId): Promise<boolean> {
        const index = this.readIndex();
        const targetIdx = index.findIndex((s) => s.id === id);
        const target = targetIdx >= 0 ? index[targetIdx] : undefined;
        if (!target) return false;

        const nextFav = !target.isFavorite;
        index[targetIdx] = { ...target, isFavorite: nextFav };
        this.writeIndex(index);
        return nextFav;
    }

    async saveAutosaveSnapshot(scoreId: EntityId, score: Score): Promise<void> {
        globalThis.localStorage?.setItem(
            `${AUTOSAVE_PREFIX}${scoreId}`,
            serializeScore(score),
        );
    }

    async getLatestAutosave(scoreId: EntityId): Promise<Score | null> {
        const raw = globalThis.localStorage?.getItem(`${AUTOSAVE_PREFIX}${scoreId}`);
        if (!raw) return null;
        return deserializeScore(raw);
    }

    async clearAutosave(scoreId: EntityId): Promise<void> {
        globalThis.localStorage?.removeItem(`${AUTOSAVE_PREFIX}${scoreId}`);
    }
}

export const scoreRepository: ScoreRepository = new LocalScoreRepository();