import { useEffect, useMemo, useState } from "react";
import {
    ArrowDown,
    ArrowUp,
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
    TransposeScoreCommand,
} from "@/application";
import { Button } from "@/components/ui/button";
import { formatPitch, transposePitchSemitones } from "@/domain";
import { scoreRepository } from "@/infrastructure/persistence/local-score-repository";
import { ScoreCanvas } from "@/presentation/components/ScoreCanvas";
import { findNoteAtHit } from "../helpers/score-store";
import { computeScoreLayout } from "@/presentation/layout/layout-engine";
import { useScoreStore } from "@/presentation/stores/score-store";
import { useWorkspaceStore } from "@/presentation/stores/workspace-store";


export function EditorPage() {
    const score = useScoreStore((s) => s.score);
    const canUndo = useScoreStore((s) => s.canUndo);
    const canRedo = useScoreStore((s) => s.canRedo);
    const isDirty = useScoreStore((s) => s.isDirty);
    const undoLabel = useScoreStore((s) => s.undoLabel);
    const redoLabel = useScoreStore((s) => s.redoLabel);
    const selectedHit = useScoreStore((s) => s.selectedHit);

    const pendingRecoveryScore = useScoreStore((s) => s.pendingRecoveryScore);
    const acceptRecovery = useScoreStore((s) => s.acceptRecovery);
    const dismissRecovery = useScoreStore((s) => s.dismissRecovery);
    const [autosaveTime, setAutosaveTime] = useState<string | null>(null);

    const executeCommand = useScoreStore((s) => s.executeCommand);
    const undo = useScoreStore((s) => s.undo);
    const redo = useScoreStore((s) => s.redo);
    const selectHit = useScoreStore((s) => s.selectHit);
    const markSaved = useScoreStore((s) => s.markSaved);

    const workspaceMode = useWorkspaceStore((s) => s.workspaceMode);
    const zoomMode = useWorkspaceStore((s) => s.zoomMode);
    const customZoom = useWorkspaceStore((s) => s.customZoom);
    const inspectorOpen = useWorkspaceStore((s) => s.inspectorOpen);
    const setZoomMode = useWorkspaceStore((s) => s.setZoomMode);
    const setCustomZoom = useWorkspaceStore((s) => s.setCustomZoom);
    const setInspectorOpen = useWorkspaceStore((s) => s.setInspectorOpen);

    const [saveMessage, setSaveMessage] = useState<string | null>(null);

    const layout = useMemo(() => computeScoreLayout(score), [score]);
    const selectedNote = useMemo(
        () => (selectedHit ? findNoteAtHit(score, selectedHit) : null),
        [score, selectedHit],
    );

    function nudgeSelectedNote(semitones: number) {
        if (!selectedHit || !selectedNote || selectedHit.voiceNumber === undefined) {
            return;
        }

        const nextPitch = transposePitchSemitones(selectedNote.pitch, semitones);
        executeCommand(
            new ChangePitchCommand(
                {
                    partId: selectedHit.partId,
                    staffId: selectedHit.staffId,
                    measureIndex: selectedHit.measureIndex,
                    voiceNumber: selectedHit.voiceNumber,
                },
                selectedNote.id,
                nextPitch,
            ),
            { allowMerge: true },
        );
    }

    async function handleSave() {
        await scoreRepository.saveScore(score);
        markSaved();
        setSaveMessage("Enregistré");
        setTimeout(() => setSaveMessage(null), 1800);
    }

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

    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {/* Toolbar editeur fluide (wrap automatique sur petite fenetre) */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card/70 px-3 py-2">
                <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                        variant="outline"
                        size="sm"
                        disabled={!canUndo}
                        onClick={undo}
                        title={undoLabel ? `Annuler : ${undoLabel}` : "Annuler"}
                    >
                        <Undo2 className="h-4 w-4" />
                    </Button>
                    <Button
                        variant="outline"
                        size="sm"
                        disabled={!canRedo}
                        onClick={redo}
                        title={redoLabel ? `Rétablir : ${redoLabel}` : "Rétablir"}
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

            {/* Zone de travail : partition + inspecteur escamotable */}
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
                                selectedItemId={selectedHit?.itemId}
                                onHitSelect={selectHit}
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

                            {selectedNote ? (
                                <div className="space-y-2 rounded-lg border border-border p-3">
                                    <p className="text-xs font-medium text-muted-foreground">
                                        Note sélectionnée
                                    </p>
                                    <p className="text-lg font-bold">
                                        {formatPitch(selectedNote.pitch)}
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                        Durée : {selectedNote.duration.value}
                                        {selectedNote.duration.dots > 0
                                            ? ` (${selectedNote.duration.dots} pt)`
                                            : ""}
                                    </p>
                                    {workspaceMode === "advanced" && selectedHit && (
                                        <p className="text-xs text-muted-foreground">
                                            Mesure {selectedHit.measureIndex + 1} • Voix{" "}
                                            {selectedHit.voiceNumber ?? 1}
                                        </p>
                                    )}
                                </div>
                            ) : (
                                <p className="text-xs text-muted-foreground">
                                    Cliquez sur une note dans la partition pour afficher et
                                    modifier ses propriétés.
                                </p>
                            )}
                        </div>
                    </aside>
                )}
            </div>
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
            {autosaveTime && isDirty && (
                <div className="border-b border-border bg-muted/40 px-4 py-1 text-[11px] text-muted-foreground">
                    Brouillon récupérable enregistré à {autosaveTime}
                </div>
            )}
        </div>
    );
}