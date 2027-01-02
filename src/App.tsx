import { useEffect, useMemo } from "react";
import {
  ArrowDown,
  ArrowUp,
  Music,
  Redo2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { ChangePitchCommand } from "@/application";
import { Button } from "@/components/ui/button";
import {
  createDuration,
  createEntityId,
  createPitch,
  createScoreFromTemplate,
  formatPitch,
  transposePitchSemitones,
  type NoteEvent,
  type Score,
} from "@/domain";
import { ScoreCanvas } from "@/presentation/components/ScoreCanvas";
import { computeScoreLayout } from "@/presentation/layout/layout-engine";
import type { RenderedHitBox } from "@/presentation/renderer/contracts";
import { useScoreStore } from "@/presentation/stores/score-store";

function buildDemoSatbScore(): Score {
  const score = createScoreFromTemplate("satb", {
    title: "Nzambe Malamu (Démo SATB)",
    composer: "Chorale OPENWKSCORE",
    tempo: 96,
    keySignature: { fifths: 1, mode: "major" },
    timeSignature: { beats: 4, beatType: 4 },
    measureCount: 4,
  });

  const lyricsM1 = [
    { text: "Nza", syllabic: "begin" as const },
    { text: "mbe", syllabic: "single" as const },
    { text: "ma", syllabic: "begin" as const },
    { text: "la", syllabic: "middle" as const },
  ];

  // Mesure 1 : quatre noires en harmonie Sol majeur
  const measure1Patterns = [
    [
      createPitch("G", 4),
      createPitch("B", 4),
      createPitch("D", 5),
      createPitch("B", 4),
    ],
    [
      createPitch("D", 4),
      createPitch("G", 4),
      createPitch("G", 4),
      createPitch("G", 4),
    ],
    [
      createPitch("B", 3),
      createPitch("D", 4),
      createPitch("B", 3),
      createPitch("D", 4),
    ],
    [
      createPitch("G", 2),
      createPitch("G", 2),
      createPitch("B", 2),
      createPitch("G", 2),
    ],
  ];

  // Mesure 2 : blanche de resolution + demi-pause
  const measure2Resolution = [
    createPitch("G", 4),
    createPitch("D", 4),
    createPitch("B", 3),
    createPitch("G", 2),
  ];

  score.parts.forEach((part, partIdx) => {
    const voice1 = part.staves[0]?.measures[0]?.voices[0];
    const pitches1 = measure1Patterns[partIdx];
    if (voice1 && pitches1) {
      voice1.items = pitches1.map((pitch, idx) => ({
        kind: "note",
        id: createEntityId("note"),
        pitch,
        duration: createDuration("quarter"),
        lyrics:
          partIdx === 0 && lyricsM1[idx]
            ? [
              {
                verse: 1,
                text: lyricsM1[idx].text,
                syllabic: lyricsM1[idx].syllabic,
              },
            ]
            : undefined,
      }));
    }

    const voice2 = part.staves[0]?.measures[1]?.voices[0];
    const resPitch = measure2Resolution[partIdx];
    if (voice2 && resPitch) {
      voice2.items = [
        {
          kind: "note",
          id: createEntityId("note"),
          pitch: resPitch,
          duration: createDuration("half"),
          lyrics:
            partIdx === 0
              ? [{ verse: 1, text: "mu.", syllabic: "end" }]
              : undefined,
        },
        {
          kind: "rest",
          id: createEntityId("rest"),
          duration: createDuration("half"),
        },
      ];
    }
  });

  return score;
}

function findNoteAtHit(score: Score, hit: RenderedHitBox): NoteEvent | null {
  if (hit.kind !== "item" || !hit.itemId) return null;
  const part = score.parts.find((p) => p.id === hit.partId);
  const staff = part?.staves.find((s) => s.id === hit.staffId);
  const measure = staff?.measures[hit.measureIndex];
  const voice = measure?.voices.find((v) => v.number === hit.voiceNumber);
  const item = voice?.items.find((it) => it.id === hit.itemId);
  return item?.kind === "note" ? item : null;
}

function App() {
  const score = useScoreStore((s) => s.score);
  const canUndo = useScoreStore((s) => s.canUndo);
  const canRedo = useScoreStore((s) => s.canRedo);
  const undoLabel = useScoreStore((s) => s.undoLabel);
  const redoLabel = useScoreStore((s) => s.redoLabel);
  const selectedHit = useScoreStore((s) => s.selectedHit);
  const zoom = useScoreStore((s) => s.zoom);

  const loadScore = useScoreStore((s) => s.loadScore);
  const executeCommand = useScoreStore((s) => s.executeCommand);
  const undo = useScoreStore((s) => s.undo);
  const redo = useScoreStore((s) => s.redo);
  const selectHit = useScoreStore((s) => s.selectHit);
  const setZoom = useScoreStore((s) => s.setZoom);

  useEffect(() => {
    loadScore(buildDemoSatbScore());
  }, [loadScore]);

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
    );
  }

  return (
    <div className="flex h-screen flex-col bg-muted/40 text-foreground">
      <header className="flex items-center justify-between border-b border-border bg-card px-4 py-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Music className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-sm font-semibold leading-none">OPENWKSCORE</h1>
            <p className="text-xs text-muted-foreground">
              {selectedNote
                ? `Note sélectionnée : ${formatPitch(selectedNote.pitch)}`
                : "Cliquez sur une note de la partition SATB"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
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

          <div className="mx-1 h-5 w-px bg-border" />

          <Button
            variant="outline"
            size="sm"
            disabled={!selectedNote}
            onClick={() => nudgeSelectedNote(1)}
          >
            <ArrowUp className="mr-1 h-4 w-4" />
            +1/2 ton
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!selectedNote}
            onClick={() => nudgeSelectedNote(-1)}
          >
            <ArrowDown className="mr-1 h-4 w-4" />
            -1/2 ton
          </Button>

          <div className="mx-1 h-5 w-px bg-border" />

          <Button
            variant="outline"
            size="sm"
            onClick={() => setZoom(zoom - 0.1)}
          >
            <ZoomOut className="h-4 w-4" />
          </Button>
          <span className="w-12 text-center text-xs font-medium">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setZoom(zoom + 0.1)}
          >
            <ZoomIn className="h-4 w-4" />
          </Button>
        </div>
      </header>

      <main className="flex-1 overflow-auto p-6">
        <div className="flex flex-col gap-6">
          {layout.pages.map((page) => (
            <ScoreCanvas
              key={page.pageIndex}
              score={score}
              page={page}
              zoom={zoom}
              selectedItemId={selectedHit?.itemId}
              onHitSelect={selectHit}
            />
          ))}
        </div>
      </main>
    </div>
  );
}

export default App;