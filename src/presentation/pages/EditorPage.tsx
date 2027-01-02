import { useCallback, useEffect, useMemo, useState } from "react";
import {
    ArrowDown,
    ArrowUp,
    ChevronLeft,
    ChevronRight,
    Maximize2,
    PanelRight,
    Plus,
    Redo2,
    Save,
    Undo2,
    ZoomIn,
    ZoomOut,
} from "lucide-react";
import {
    AddMeasureCommand,
    ChangePitchCommand,
    DeleteNoteToRestCommand,
    SetAccidentalCommand,
    SetLyricCommand,
    SetNoteEntryCommand,
    TransposeScoreCommand,
} from "@/application";
import { Button } from "@/components/ui/button";
import {
    createDuration,
    createEntityId,
    createPitch,
    formatPitch,
    transposePitchSemitones,
    type Accidental,
    type Alter,
    type LyricSyllable,
    type NoteValue,
    type Step,
} from "@/domain";
import { scoreRepository } from "@/infrastructure/persistence";
import { NoteEntryPalette } from "@/presentation/components/NoteEntryPalette";
import { ScoreCanvas } from "@/presentation/components/ScoreCanvas";
import { TransportBar } from "@/presentation/components/TransportBar";
import { findItemAtCursor } from "@/presentation/helpers/score-helpers";
import { computeScoreLayout } from "@/presentation/layout/layout-engine";
import { useAudioStore } from "@/presentation/stores/audio-store";
import { useScoreStore } from "@/presentation/stores/score-store";
import { useWorkspaceStore } from "@/presentation/stores/workspace-store";

const KEY_TO_STEP: Record<string, Step> = {
    c: "C",
    d: "D",
    e: "E",
    f: "F",
    g: "G",
    a: "A",
    b: "B",
};

const DIGIT_TO_DURATION: Record<string, NoteValue> = {
    "1": "whole",
    "2": "half",
    "3": "quarter",
    "4": "eighth",
    "5": "16th",
    "6": "32nd",
};

export function EditorPage() {
    const score = useScoreStore((s) => s.score);
    const canUndo = useScoreStore((s) => s.canUndo);
    const canRedo = useScoreStore((s) => s.canRedo);
    const isDirty = useScoreStore((s) => s.isDirty);
    const undoLabel = useScoreStore((s) => s.undoLabel);
    const redoLabel = useScoreStore((s) => s.redoLabel);
    const cursor = useScoreStore((s) => s.cursor);
    const activeNoteValue = useScoreStore((s) => s.activeNoteValue);
    const activeDots = useScoreStore((s) => s.activeDots);
    const activeOctave = useScoreStore((s) => s.activeOctave);
    const pendingRecoveryScore = useScoreStore((s) => s.pendingRecoveryScore);

    const executeCommand = useScoreStore((s) => s.executeCommand);
    const undo = useScoreStore((s) => s.undo);
    const redo = useScoreStore((s) => s.redo);
    const selectFromHit = useScoreStore((s) => s.selectFromHit);
    const moveCursor = useScoreStore((s) => s.moveCursor);
    const setActiveNoteValue = useScoreStore((s) => s.setActiveNoteValue);
    const toggleActiveDot = useScoreStore((s) => s.toggleActiveDot);
    const setActiveOctave = useScoreStore((s) => s.setActiveOctave);
    const acceptRecovery = useScoreStore((s) => s.acceptRecovery);
    const dismissRecovery = useScoreStore((s) => s.dismissRecovery);
    const markSaved = useScoreStore((s) => s.markSaved);

    const workspaceMode = useWorkspaceStore((s) => s.workspaceMode);
    const zoomMode = useWorkspaceStore((s) => s.zoomMode);
    const customZoom = useWorkspaceStore((s) => s.customZoom);
    const inspectorOpen = useWorkspaceStore((s) => s.inspectorOpen);
    const setZoomMode = useWorkspaceStore((s) => s.setZoomMode);
    const setCustomZoom = useWorkspaceStore((s) => s.setCustomZoom);
    const setInspectorOpen = useWorkspaceStore((s) => s.setInspectorOpen);

    const activeNoteIds = useAudioStore((s) => s.activeNoteIds);
    const audioStatus = useAudioStore((s) => s.status);
    const playScore = useAudioStore((s) => s.playScore);
    const pauseAudio = useAudioStore((s) => s.pause);

    const [saveMessage, setSaveMessage] = useState<string | null>(null);
    const [autosaveTime, setAutosaveTime] = useState<string | null>(null);
    const [entryError, setEntryError] = useState<string | null>(null);

    const [lyricText, setLyricText] = useState("");
    const [lyricSyllabic, setLyricSyllabic] =
        useState<LyricSyllable["syllabic"]>("single");

    const layout = useMemo(() => computeScoreLayout(score), [score]);
    const selectedItem = useMemo(
        () => findItemAtCursor(score, cursor),
        [score, cursor],
    );
    const selectedNote = selectedItem?.kind === "note" ? selectedItem : null;

    // Synchroniser le champ paroles quand on change de note selectionnee
    useEffect(() => {
        const first =
            selectedItem && selectedItem.kind !== "rest"
                ? selectedItem.lyrics?.[0]
                : undefined;
        const timer = setTimeout(() => {
            setLyricText(first?.text ?? "");
            setLyricSyllabic(first?.syllabic ?? "single");
        }, 0);
        return () => clearTimeout(timer);
    }, [selectedItem]);

    // Auto-save silencieux vers SQLite 2.5s apres la derniere modification
    useEffect(() => {
        if (!isDirty) return;
        const timer = setTimeout(() => {
            void scoreRepository
                .saveAutosaveSnapshot(score.id, score)
                .then(() => {
                    setAutosaveTime(
                        new Date().toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                        }),
                    );
                })
                .catch((err: unknown) => {
                    console.error("Autosave failed:", err);
                });
        }, 2500);
        return () => clearTimeout(timer);
    }, [isDirty, score]);

    const handleSave = useCallback(async () => {
        await scoreRepository.saveScore(score);
        markSaved();
        setAutosaveTime(null);
        setSaveMessage("Enregistré");
        setTimeout(() => setSaveMessage(null), 1800);
    }, [score, markSaved]);

    const enterNoteAtCursor = useCallback(
        (step: Step) => {
            if (!cursor) return;
            try {
                setEntryError(null);
                const cmd = new SetNoteEntryCommand(cursor, cursor.itemIndex, {
                    kind: "note",
                    id: createEntityId("note"),
                    pitch: createPitch(step, activeOctave),
                    duration: createDuration(activeNoteValue, activeDots),
                });
                executeCommand(cmd);
                moveCursor(1, cmd.nextCursorIndex);
            } catch (err) {
                setEntryError(
                    err instanceof Error ? err.message : "Impossible d'insérer ici",
                );
            }
        },
        [cursor, activeOctave, activeNoteValue, activeDots, executeCommand, moveCursor],
    );

    const enterRestAtCursor = useCallback(() => {
        if (!cursor) return;
        try {
            setEntryError(null);
            const cmd = new SetNoteEntryCommand(cursor, cursor.itemIndex, {
                kind: "rest",
                id: createEntityId("rest"),
                duration: createDuration(activeNoteValue, activeDots),
            });
            executeCommand(cmd);
            moveCursor(1, cmd.nextCursorIndex);
        } catch (err) {
            setEntryError(
                err instanceof Error ? err.message : "Impossible d'insérer le silence",
            );
        }
    }, [cursor, activeNoteValue, activeDots, executeCommand, moveCursor]);

    const nudgeSelectedNote = useCallback(
        (semitones: number) => {
            if (!cursor || !selectedNote) return;
            const nextPitch = transposePitchSemitones(selectedNote.pitch, semitones);
            executeCommand(
                new ChangePitchCommand(cursor, selectedNote.id, nextPitch),
                { allowMerge: true },
            );
        },
        [cursor, selectedNote, executeCommand],
    );

    const handleDeleteToRest = useCallback(() => {
        if (!cursor || !selectedNote) return;
        executeCommand(new DeleteNoteToRestCommand(cursor, cursor.itemIndex));
    }, [cursor, selectedNote, executeCommand]);

    const handleSetAccidental = useCallback(
        (alter: Alter, accidental: Accidental) => {
            if (!cursor || !selectedNote) return;
            executeCommand(
                new SetAccidentalCommand(cursor, selectedNote.id, alter, accidental),
            );
        },
        [cursor, selectedNote, executeCommand],
    );

    // Raccourcis clavier pro (desactives si focus dans un input/select)
    useEffect(() => {
        function onKeyDown(e: KeyboardEvent) {
            const target = e.target;
            if (
                target instanceof HTMLInputElement ||
                target instanceof HTMLTextAreaElement ||
                target instanceof HTMLSelectElement
            ) {
                return;
            }

            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
                e.preventDefault();
                if (e.shiftKey) {
                    redo();
                } else {
                    undo();
                }
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
                e.preventDefault();
                redo();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
                e.preventDefault();
                void handleSave();
                return;
            }

            if (e.ctrlKey || e.metaKey || e.altKey) return;

            if (e.code === "Space") {
                e.preventDefault();
                if (audioStatus === "playing") {
                    void pauseAudio();
                } else {
                    void playScore(score);
                }
                return;
            }

            const lower = e.key.toLowerCase();
            const mappedStep = KEY_TO_STEP[lower];
            if (mappedStep) {
                e.preventDefault();
                enterNoteAtCursor(mappedStep);
                return;
            }

            const mappedDur = DIGIT_TO_DURATION[e.key];
            if (mappedDur) {
                e.preventDefault();
                setActiveNoteValue(mappedDur);
                return;
            }

            if (e.key === "0") {
                e.preventDefault();
                enterRestAtCursor();
            } else if (e.key === ".") {
                e.preventDefault();
                toggleActiveDot();
            } else if (e.key === "ArrowUp") {
                e.preventDefault();
                nudgeSelectedNote(1);
            } else if (e.key === "ArrowDown") {
                e.preventDefault();
                nudgeSelectedNote(-1);
            } else if (e.key === "ArrowRight") {
                e.preventDefault();
                moveCursor(1);
            } else if (e.key === "ArrowLeft") {
                e.preventDefault();
                moveCursor(-1);
            } else if (e.key === "Delete" || e.key === "Backspace") {
                e.preventDefault();
                handleDeleteToRest();
            }
        }

        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [
        audioStatus,
        enterNoteAtCursor,
        enterRestAtCursor,
        handleDeleteToRest,
        handleSave,
        moveCursor,
        nudgeSelectedNote,
        pauseAudio,
        playScore,
        redo,
        score,
        setActiveNoteValue,
        toggleActiveDot,
        undo,
    ]);

    function handleApplyLyric(e: React.FormEvent) {
        e.preventDefault();
        if (!cursor || !selectedNote) return;
        const trimmed = lyricText.trim();
        executeCommand(
            new SetLyricCommand(
                cursor,
                selectedNote.id,
                trimmed ? { verse: 1, text: trimmed, syllabic: lyricSyllabic } : null,
            ),
        );
    }

    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card/70 px-3 py-2">
                <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                        variant="outline"
                        size="sm"
                        disabled={!canUndo}
                        onClick={undo}
                        title={undoLabel ? `Annuler : ${undoLabel} (Ctrl+Z)` : "Annuler"}
                    >
                        <Undo2 className="h-4 w-4" />
                    </Button>
                    <Button
                        variant="outline"
                        size="sm"
                        disabled={!canRedo}
                        onClick={redo}
                        title={redoLabel ? `Rétablir : ${redoLabel} (Ctrl+Y)` : "Rétablir"}
                    >
                        <Redo2 className="h-4 w-4" />
                    </Button>

                    <Button
                        variant={isDirty ? "default" : "outline"}
                        size="sm"
                        onClick={() => void handleSave()}
                    >
                        <Save className="mr-1.5 h-4 w-4" />
                        {saveMessage ?? (isDirty ? "Enregistrer*" : "Enregistré")}
                    </Button>

                    <div className="mx-1 hidden h-5 w-px bg-border sm:block" />

                    <Button
                        variant="outline"
                        size="sm"
                        disabled={!cursor}
                        onClick={() => moveCursor(-1)}
                        title="Élément précédent (←)"
                    >
                        <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button
                        variant="outline"
                        size="sm"
                        disabled={!cursor}
                        onClick={() => moveCursor(1)}
                        title="Élément suivant (→)"
                    >
                        <ChevronRight className="h-4 w-4" />
                    </Button>

                    <Button
                        variant="outline"
                        size="sm"
                        disabled={!selectedNote}
                        onClick={() => nudgeSelectedNote(1)}
                    >
                        <ArrowUp className="mr-1 h-4 w-4" />
                        +1/2
                    </Button>
                    <Button
                        variant="outline"
                        size="sm"
                        disabled={!selectedNote}
                        onClick={() => nudgeSelectedNote(-1)}
                    >
                        <ArrowDown className="mr-1 h-4 w-4" />
                        -1/2
                    </Button>

                    {workspaceMode === "advanced" && (
                        <>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => executeCommand(new AddMeasureCommand())}
                            >
                                <Plus className="mr-1 h-4 w-4" />
                                Mesure
                            </Button>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => executeCommand(new TransposeScoreCommand(1))}
                            >
                                Transposer +1
                            </Button>
                        </>
                    )}
                </div>

                <div className="flex items-center gap-1.5">
                    <Button
                        variant={zoomMode === "fit-width" ? "secondary" : "outline"}
                        size="sm"
                        onClick={() =>
                            setZoomMode(zoomMode === "fit-width" ? "custom" : "fit-width")
                        }
                        title="Ajuster à la largeur"
                    >
                        <Maximize2 className="mr-1 h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Ajuster</span>
                    </Button>
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setCustomZoom(customZoom - 0.1)}
                    >
                        <ZoomOut className="h-4 w-4" />
                    </Button>
                    <span className="w-11 text-center text-xs font-medium">
                        {zoomMode === "fit-width"
                            ? "Auto"
                            : `${Math.round(customZoom * 100)}%`}
                    </span>
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setCustomZoom(customZoom + 0.1)}
                    >
                        <ZoomIn className="h-4 w-4" />
                    </Button>

                    <Button
                        variant={inspectorOpen ? "secondary" : "outline"}
                        size="sm"
                        onClick={() => setInspectorOpen(!inspectorOpen)}
                        title="Afficher / masquer l'inspecteur"
                    >
                        <PanelRight className="h-4 w-4" />
                    </Button>
                </div>
            </div>

            <NoteEntryPalette
                activeNoteValue={activeNoteValue}
                activeDots={activeDots}
                activeOctave={activeOctave}
                hasCursor={cursor !== null}
                canModifyNote={selectedNote !== null}
                onSelectNoteValue={setActiveNoteValue}
                onToggleDot={toggleActiveDot}
                onChangeOctave={setActiveOctave}
                onEnterNote={enterNoteAtCursor}
                onEnterRest={enterRestAtCursor}
                onSetAccidental={handleSetAccidental}
                onDeleteToRest={handleDeleteToRest}
            />

            {pendingRecoveryScore && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs">
                    <span>
                        Une sauvegarde automatique plus récente a été détectée suite à une
                        fermeture imprévue.
                    </span>
                    <div className="flex items-center gap-2">
                        <Button size="sm" variant="default" onClick={acceptRecovery}>
                            Restaurer le brouillon
                        </Button>
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                                dismissRecovery();
                                void scoreRepository.clearAutosave(score.id);
                            }}
                        >
                            Ignorer
                        </Button>
                    </div>
                </div>
            )}

            {entryError && (
                <div className="flex items-center justify-between border-b border-destructive/30 bg-destructive/10 px-4 py-1.5 text-xs text-destructive">
                    <span>{entryError}</span>
                    <button
                        type="button"
                        onClick={() => setEntryError(null)}
                        className="font-medium underline"
                    >
                        Fermer
                    </button>
                </div>
            )}

            {autosaveTime && isDirty && !entryError && (
                <div className="border-b border-border bg-muted/40 px-4 py-1 text-[11px] text-muted-foreground">
                    Brouillon récupérable enregistré à {autosaveTime}
                </div>
            )}

            <div className="flex min-h-0 flex-1 overflow-hidden">
                <div className="min-w-0 flex-1 overflow-auto bg-muted/40 p-3 sm:p-6">
                    <div className="mx-auto flex max-w-4xl flex-col gap-6">
                        {layout.pages.map((page) => (
                            <ScoreCanvas
                                key={page.pageIndex}
                                score={score}
                                page={page}
                                zoomMode={zoomMode}
                                customZoom={customZoom}
                                selectedItemId={selectedItem?.id ?? cursor?.itemId}
                                playingItemIds={activeNoteIds}
                                onHitSelect={selectFromHit}
                            />
                        ))}
                    </div>
                </div>

                {inspectorOpen && (
                    <aside className="hidden w-64 shrink-0 overflow-auto border-l border-border bg-card p-4 lg:block xl:w-72">
                        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Inspecteur
                        </h2>

                        <div className="mt-4 space-y-4 text-sm">
                            <div className="rounded-lg border border-border bg-muted/30 p-3">
                                <p className="text-xs font-medium text-muted-foreground">
                                    Partition
                                </p>
                                <p className="mt-1 font-semibold">{score.title}</p>
                                <p className="text-xs text-muted-foreground">
                                    ♩ = {score.tempo} • {score.timeSignature.beats}/
                                    {score.timeSignature.beatType}
                                </p>
                            </div>

                            {selectedItem ? (
                                <div className="space-y-3 rounded-lg border border-border p-3">
                                    <div>
                                        <p className="text-xs font-medium text-muted-foreground">
                                            {selectedNote ? "Note sélectionnée" : "Silence sélectionné"}
                                        </p>
                                        <p className="text-lg font-bold">
                                            {selectedNote ? formatPitch(selectedNote.pitch) : "Silence"}
                                        </p>
                                        <p className="text-xs text-muted-foreground">
                                            Durée : {selectedItem.duration.value}
                                            {selectedItem.duration.dots > 0 ? " (pointée)" : ""}
                                        </p>
                                        {cursor && (
                                            <p className="text-xs text-muted-foreground">
                                                Mesure {cursor.measureIndex + 1} • Voix{" "}
                                                {cursor.voiceNumber}
                                            </p>
                                        )}
                                    </div>

                                    {selectedNote && (
                                        <form
                                            onSubmit={handleApplyLyric}
                                            className="space-y-2 border-t border-border pt-3"
                                        >
                                            <p className="text-xs font-medium text-muted-foreground">
                                                Paroles (couplet 1)
                                            </p>
                                            <input
                                                value={lyricText}
                                                onChange={(e) => setLyricText(e.currentTarget.value)}
                                                placeholder="Syllabe (ex: Nza)"
                                                className="w-full rounded-md border border-input bg-background px-2.5 py-1 text-xs outline-none focus:ring-2 focus:ring-ring"
                                            />
                                            <div className="flex gap-1.5">
                                                <select
                                                    value={lyricSyllabic}
                                                    onChange={(e) =>
                                                        setLyricSyllabic(
                                                            e.currentTarget.value as LyricSyllable["syllabic"],
                                                        )
                                                    }
                                                    className="flex-1 rounded-md border border-input bg-background px-2 py-1 text-xs outline-none focus:ring-2 focus:ring-ring"
                                                >
                                                    <option value="single">Mot entier</option>
                                                    <option value="begin">Début (-)</option>
                                                    <option value="middle">Milieu (-)</option>
                                                    <option value="end">Fin</option>
                                                </select>
                                                <Button type="submit" size="sm" className="h-7 text-xs">
                                                    OK
                                                </Button>
                                            </div>
                                        </form>
                                    )}
                                </div>
                            ) : (
                                <p className="text-xs text-muted-foreground">
                                    Cliquez sur une mesure ou une note pour éditer.
                                </p>
                            )}

                            {workspaceMode === "advanced" && (
                                <div className="rounded-lg border border-border bg-muted/20 p-3 text-[11px] text-muted-foreground">
                                    <p className="font-semibold text-foreground">
                                        Raccourcis clavier
                                    </p>
                                    <p className="mt-1">Espace : Lire / Pause</p>
                                    <p>C D E F G A B : saisir note</p>
                                    <p>1..6 : durée • . : point • 0 : silence</p>
                                    <p>←/→ : curseur • ↑/↓ : demi-ton • Suppr</p>
                                </div>
                            )}
                        </div>
                    </aside>
                )}
            </div>

            <TransportBar
                score={score}
                currentMeasureIndex={cursor?.measureIndex ?? null}
            />
        </div>
    );
}