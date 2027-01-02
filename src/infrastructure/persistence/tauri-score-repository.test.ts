import { beforeEach, describe, expect, it, vi } from "vitest";
import { createScoreFromTemplate } from "@/domain";
import { TauriScoreRepository } from "./tauri-score-repository";

const invokeMock = vi.fn();
const isTauriMock = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
    invoke: (...args: unknown[]) => invokeMock(...args),
    isTauri: () => isTauriMock(),
}));

describe("TauriScoreRepository", () => {
    beforeEach(() => {
        invokeMock.mockReset();
        isTauriMock.mockReset();
    });

    it("invokes Rust db_save_score with validated payload and clears autosave", async () => {
        isTauriMock.mockReturnValue(true);
        const score = createScoreFromTemplate("satb", { title: "Test SQLite" });

        invokeMock.mockImplementation(async (cmd: string) => {
            if (cmd === "db_save_score") {
                return {
                    id: score.id,
                    title: score.title,
                    composer: score.composer,
                    partCount: 4,
                    measureCount: 8,
                    isFavorite: false,
                    tags: [],
                    updatedAt: score.updatedAt,
                };
            }
            return undefined;
        });

        const repo = new TauriScoreRepository();
        const summary = await repo.saveScore(score);

        expect(summary.title).toBe("Test SQLite");
        expect(invokeMock).toHaveBeenCalledWith(
            "db_save_score",
            expect.objectContaining({
                payload: expect.objectContaining({
                    id: score.id,
                    partCount: 4,
                    measureCount: 8,
                }),
            }),
        );
        expect(invokeMock).toHaveBeenCalledWith("db_clear_autosave", {
            scoreId: score.id,
        });
    });

    it("rejects malformed summary returned by native layer via Zod", async () => {
        isTauriMock.mockReturnValue(true);
        invokeMock.mockResolvedValue([{ id: "", title: 123 }]);

        const repo = new TauriScoreRepository();
        await expect(repo.listScores()).rejects.toThrow();
    });

    it("falls back cleanly to LocalScoreRepository outside Tauri", async () => {
        isTauriMock.mockReturnValue(false);
        const repo = new TauriScoreRepository();
        const score = createScoreFromTemplate("piano", { title: "Browser Fallback" });

        await repo.saveScore(score);
        const loaded = await repo.getScoreById(score.id);
        expect(loaded?.title).toBe("Browser Fallback");
        expect(invokeMock).not.toHaveBeenCalled();
    });
});