import { useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import {
    Download,
    FileAudio,
    Pause,
    Play,
    Repeat,
    Square,
    Timer,
    Volume2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Score } from "@/domain";
import { useAudioStore } from "@/presentation/stores/audio-store";

interface TransportBarProps {
    readonly score: Score;
    readonly currentMeasureIndex?: number | null;
}

export function TransportBar({
    score,
    currentMeasureIndex = null,
}: TransportBarProps) {
    const status = useAudioStore((s) => s.status);
    const currentTick = useAudioStore((s) => s.currentTick);
    const totalTicks = useAudioStore((s) => s.totalTicks);
    const tempo = useAudioStore((s) => s.tempo);
    const masterVolume = useAudioStore((s) => s.masterVolume);
    const metronomeEnabled = useAudioStore((s) => s.metronomeEnabled);
    const soundFontName = useAudioStore((s) => s.soundFontName);
    const loopRange = useAudioStore((s) => s.loopRange);
    const activeMeasureIndex = useAudioStore((s) => s.activeMeasureIndex);
    const audioError = useAudioStore((s) => s.audioError);

    const playScore = useAudioStore((s) => s.playScore);
    const pause = useAudioStore((s) => s.pause);
    const stop = useAudioStore((s) => s.stop);
    const setTempo = useAudioStore((s) => s.setTempo);
    const setMasterVolume = useAudioStore((s) => s.setMasterVolume);
    const setMetronome = useAudioStore((s) => s.setMetronome);
    const setLoopMeasure = useAudioStore((s) => s.setLoopMeasure);
    const loadSoundFont = useAudioStore((s) => s.loadSoundFont);
    const exportWav = useAudioStore((s) => s.exportWav);
    const clearError = useAudioStore((s) => s.clearError);

    const [exportMessage, setExportMessage] = useState<string | null>(null);
    const [isExporting, setIsExporting] = useState(false);

    const progressPct =
        totalTicks > 0
            ? Math.min(100, Math.round((currentTick / totalTicks) * 100))
            : 0;

    async function handlePickSoundFont() {
        if (!isTauri()) return;
        const selected = await open({
            multiple: false,
            title: "Charger un SoundFont (.sf2)",
            filters: [{ name: "SoundFont SF2", extensions: ["sf2"] }],
        });
        if (typeof selected === "string") {
            await loadSoundFont(selected);
        }
    }

    async function handleExportWav() {
        if (!isTauri() || isExporting) return;
        const safeName = score.title.trim().replace(/[^\w\s-]/g, "") || "partition";
        const output = await save({
            title: "Exporter en audio WAV",
            defaultPath: `${safeName}.wav`,
            filters: [{ name: "Audio WAV", extensions: ["wav"] }],
        });
        if (typeof output === "string") {
            setIsExporting(true);
            try {
                await exportWav(score, output);
                setExportMessage("WAV exporté");
                setTimeout(() => setExportMessage(null), 2200);
            } finally {
                setIsExporting(false);
            }
        }
    }

    return (
        <div className="border-t border-border bg-card px-3 py-2 text-xs">
            {audioError && (
                <div className="mb-2 flex items-center justify-between rounded-md bg-destructive/10 px-2.5 py-1 text-destructive">
                    <span>{audioError}</span>
                    <button type="button" onClick={clearError} className="underline">
                        Fermer
                    </button>
                </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                    {status === "playing" ? (
                        <Button
                            size="sm"
                            variant="default"
                            onClick={() => void pause()}
                            title="Pause (Espace)"
                        >
                            <Pause className="mr-1 h-3.5 w-3.5" />
                            Pause
                        </Button>
                    ) : (
                        <Button
                            size="sm"
                            variant="default"
                            onClick={() => void playScore(score)}
                            title="Lire la partition (Espace)"
                        >
                            <Play className="mr-1 h-3.5 w-3.5" />
                            Lire
                        </Button>
                    )}

                    <Button
                        size="sm"
                        variant="outline"
                        disabled={status === "stopped"}
                        onClick={() => void stop()}
                        title="Arrêter"
                    >
                        <Square className="h-3.5 w-3.5" />
                    </Button>

                    <Button
                        size="sm"
                        variant={metronomeEnabled ? "secondary" : "outline"}
                        onClick={() => void setMetronome(!metronomeEnabled)}
                        title="Métronome"
                    >
                        <Timer className="mr-1 h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Métronome</span>
                    </Button>

                    <Button
                        size="sm"
                        variant={loopRange ? "secondary" : "outline"}
                        disabled={!loopRange && currentMeasureIndex === null}
                        onClick={() =>
                            void setLoopMeasure(
                                score,
                                loopRange ? null : currentMeasureIndex,
                            )
                        }
                        title="Boucler la mesure sélectionnée (répétition)"
                    >
                        <Repeat className="mr-1 h-3.5 w-3.5" />
                        <span className="hidden sm:inline">
                            {loopRange ? "Boucle active" : "Boucler mesure"}
                        </span>
                    </Button>
                </div>

                <div className="flex min-w-[140px] flex-1 items-center gap-2 px-1 sm:max-w-xs">
                    <span className="w-16 shrink-0 text-[11px] text-muted-foreground">
                        {activeMeasureIndex !== null
                            ? `Mes. ${activeMeasureIndex + 1}`
                            : "Prêt"}
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                        <div
                            className="h-full bg-primary transition-[width] duration-75"
                            style={{ width: `${progressPct}%` }}
                        />
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <label
                        className="flex items-center gap-1 text-muted-foreground"
                        title="Tempo de répétition (BPM)"
                    >
                        <span>♩=</span>
                        <input
                            type="number"
                            min={30}
                            max={260}
                            value={Math.round(tempo)}
                            onChange={(e) => {
                                const val = Number(e.currentTarget.value);
                                if (val >= 30 && val <= 260) {
                                    void setTempo(val);
                                }
                            }}
                            className="h-7 w-14 rounded-md border border-input bg-background px-1.5 text-xs text-foreground outline-none focus:ring-2 focus:ring-ring"
                        />
                    </label>

                    <div className="hidden items-center gap-1.5 sm:flex">
                        <Volume2 className="h-3.5 w-3.5 text-muted-foreground" />
                        <input
                            type="range"
                            min={0}
                            max={100}
                            value={Math.round(masterVolume * 100)}
                            onChange={(e) =>
                                void setMasterVolume(Number(e.currentTarget.value) / 100)
                            }
                            className="w-20 accent-primary"
                            aria-label="Volume général"
                        />
                    </div>

                    <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handlePickSoundFont()}
                        title="Charger un fichier SoundFont (.sf2)"
                    >
                        <FileAudio className="mr-1 h-3.5 w-3.5" />
                        <span className="max-w-[110px] truncate">
                            {soundFontName ?? "Synthé intégré"}
                        </span>
                    </Button>

                    <Button
                        size="sm"
                        variant="outline"
                        disabled={isExporting}
                        onClick={() => void handleExportWav()}
                        title="Exporter la partition en audio WAV"
                    >
                        <Download className="mr-1 h-3.5 w-3.5" />
                        <span>
                            {isExporting ? "Export..." : (exportMessage ?? "WAV")}
                        </span>
                    </Button>
                </div>
            </div>
        </div>
    );
}