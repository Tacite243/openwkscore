import { create } from "zustand";
import { CommandHistory, type ScoreCommand } from "@/application";
import { createScoreFromTemplate, type Score } from "@/domain";
import type { RenderedHitBox } from "@/presentation/renderer/contracts";

export interface ScoreEditorState {
    readonly history: CommandHistory;
    readonly score: Score;
    readonly canUndo: boolean;
    readonly canRedo: boolean;
    readonly isDirty: boolean;
    readonly undoLabel: string | null;
    readonly redoLabel: string | null;
    readonly selectedHit: RenderedHitBox | null;
    readonly pendingRecoveryScore: Score | null;
    readonly zoom: number;

    loadScore: (score: Score, recoveryCandidate?: Score | null) => void;
    acceptRecovery: () => void;
    dismissRecovery: () => void;
    executeCommand: (
        command: ScoreCommand,
        options?: { allowMerge?: boolean },
    ) => void;
    undo: () => void;
    redo: () => void;
    selectHit: (hit: RenderedHitBox | null) => void;
    markSaved: () => void;
    setZoom: (zoom: number) => void;
}

function snapshotHistoryMeta(history: CommandHistory) {
    return {
        score: history.getScore(),
        canUndo: history.canUndo(),
        canRedo: history.canRedo(),
        isDirty: history.isDirty(),
        undoLabel: history.getUndoLabel(),
        redoLabel: history.getRedoLabel(),
    };
}

const initialHistory = new CommandHistory(
    createScoreFromTemplate("satb", { title: "Nouvelle partition" }),
);

export const useScoreStore = create<ScoreEditorState>((set, get) => ({
    history: initialHistory,
    ...snapshotHistoryMeta(initialHistory),
    selectedHit: null,
    pendingRecoveryScore: null,
    zoom: 0.95,

    loadScore: (score, recoveryCandidate = null) => {
        const history = new CommandHistory(score);
        set({
            history,
            ...snapshotHistoryMeta(history),
            selectedHit: null,
            pendingRecoveryScore: recoveryCandidate,
        });
    },

    acceptRecovery: () => {
        const candidate = get().pendingRecoveryScore;
        if (!candidate) return;
        const history = new CommandHistory(candidate);
        set({
            history,
            ...snapshotHistoryMeta(history),
            isDirty: true,
            selectedHit: null,
            pendingRecoveryScore: null,
        });
    },

    dismissRecovery: () => set({ pendingRecoveryScore: null }),

    executeCommand: (command, options) => {
        const { history } = get();
        history.execute(command, options);
        set(snapshotHistoryMeta(history));
    },

    undo: () => {
        const { history } = get();
        const update = history.undo();
        if (!update) return;
        set(snapshotHistoryMeta(history));
    },

    redo: () => {
        const { history } = get();
        const update = history.redo();
        if (!update) return;
        set(snapshotHistoryMeta(history));
    },

    selectHit: (hit) => set({ selectedHit: hit }),

    markSaved: () => {
        const { history } = get();
        history.markSaved();
        set(snapshotHistoryMeta(history));
    },

    setZoom: (zoom) => {
        const clamped = Math.max(0.5, Math.min(2.0, Number(zoom.toFixed(2))));
        set({ zoom: clamped });
    },
}));