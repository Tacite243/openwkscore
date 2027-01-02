import { create } from "zustand";
import { CommandHistory, type ScoreCommand } from "@/application";
import {
    createScoreFromTemplate,
    type Dots,
    type NoteValue,
    type Score,
} from "@/domain";
import {
    getDefaultOctaveForClef,
    getStaffClefAtCursor,
    resolveCursorFromHit,
    stepCursor,
    type CursorTarget,
} from "@/presentation/helpers/score-helpers";
import type { RenderedHitBox } from "@/presentation/renderer/contracts";

export interface ScoreEditorState {
    readonly history: CommandHistory;
    readonly score: Score;
    readonly canUndo: boolean;
    readonly canRedo: boolean;
    readonly isDirty: boolean;
    readonly undoLabel: string | null;
    readonly redoLabel: string | null;
    readonly cursor: CursorTarget | null;
    readonly activeNoteValue: NoteValue;
    readonly activeDots: Dots;
    readonly activeOctave: number;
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
    selectFromHit: (hit: RenderedHitBox | null) => void;
    setCursor: (cursor: CursorTarget | null) => void;
    moveCursor: (delta: 1 | -1, preferredNextIndex?: number) => void;
    setActiveNoteValue: (value: NoteValue) => void;
    toggleActiveDot: () => void;
    setActiveOctave: (octave: number) => void;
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

function defaultCursorForScore(score: Score): CursorTarget | null {
    const part = score.parts[0];
    const staff = part?.staves[0];
    const voice = staff?.measures[0]?.voices[0];
    if (!part || !staff || !voice) return null;
    return {
        partId: part.id,
        staffId: staff.id,
        measureIndex: 0,
        voiceNumber: voice.number,
        itemIndex: 0,
        itemId: voice.items[0]?.id,
    };
}

const initialScore = createScoreFromTemplate("satb", {
    title: "Nouvelle partition",
});
const initialHistory = new CommandHistory(initialScore);

export const useScoreStore = create<ScoreEditorState>((set, get) => ({
    history: initialHistory,
    ...snapshotHistoryMeta(initialHistory),
    cursor: defaultCursorForScore(initialScore),
    activeNoteValue: "quarter",
    activeDots: 0,
    activeOctave: 4,
    pendingRecoveryScore: null,
    zoom: 0.95,

    loadScore: (score, recoveryCandidate = null) => {
        const history = new CommandHistory(score);
        const cursor = defaultCursorForScore(score);
        const clef = getStaffClefAtCursor(score, cursor);
        set({
            history,
            ...snapshotHistoryMeta(history),
            cursor,
            activeOctave: getDefaultOctaveForClef(clef),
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
            cursor: defaultCursorForScore(candidate),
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

    selectFromHit: (hit) => {
        const { score } = get();
        const nextCursor = resolveCursorFromHit(score, hit);
        if (!nextCursor) {
            set({ cursor: null });
            return;
        }
        const clef = getStaffClefAtCursor(score, nextCursor);
        set({
            cursor: nextCursor,
            activeOctave: getDefaultOctaveForClef(clef),
        });
    },

    setCursor: (cursor) => set({ cursor }),

    moveCursor: (delta, preferredNextIndex) => {
        const { score, cursor } = get();
        if (!cursor) return;
        const next = stepCursor(score, cursor, delta, preferredNextIndex);
        set({ cursor: next });
    },

    setActiveNoteValue: (activeNoteValue) => set({ activeNoteValue }),

    toggleActiveDot: () =>
        set((state) => ({ activeDots: state.activeDots === 0 ? 1 : 0 })),

    setActiveOctave: (octave) =>
        set({ activeOctave: Math.max(1, Math.min(7, octave)) }),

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