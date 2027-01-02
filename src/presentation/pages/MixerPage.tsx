import { Volume2, VolumeX } from "lucide-react";
import { UpdatePartMixerCommand } from "@/application";
import { Button } from "@/components/ui/button";
import { useScoreStore } from "@/presentation/stores/score-store";

export function MixerPage() {
    const score = useScoreStore((s) => s.score);
    const executeCommand = useScoreStore((s) => s.executeCommand);

    return (
        <div className="flex-1 overflow-auto p-4 sm:p-6">
            <div className="mx-auto max-w-4xl space-y-6">
                <div>
                    <h1 className="text-xl font-semibold tracking-tight">
                        Mixage & Voix — {score.title}
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        Réglez le volume, le mode Mute et le mode Solo de chaque voix (prêt
                        pour le moteur audio rustysynth).
                    </p>
                </div>

                <div className="space-y-3">
                    {score.parts.map((part) => (
                        <div
                            key={part.id}
                            className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center"
                        >
                            <div className="min-w-0">
                                <p className="font-semibold">{part.instrument.name}</p>
                                <p className="text-xs text-muted-foreground">
                                    Programme GM #{part.instrument.midiProgram} •{" "}
                                    {part.staves.length} portée(s)
                                </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-3">
                                <div className="flex items-center gap-2">
                                    {part.mixer.muted ? (
                                        <VolumeX className="h-4 w-4 text-muted-foreground" />
                                    ) : (
                                        <Volume2 className="h-4 w-4 text-muted-foreground" />
                                    )}
                                    <input
                                        type="range"
                                        min={0}
                                        max={100}
                                        value={Math.round(part.mixer.volume * 100)}
                                        onChange={(e) =>
                                            executeCommand(
                                                new UpdatePartMixerCommand(part.id, {
                                                    volume: Number(e.currentTarget.value) / 100,
                                                }),
                                            )
                                        }
                                        className="w-28 accent-primary"
                                        aria-label={`Volume ${part.instrument.name}`}
                                    />
                                    <span className="w-10 text-right text-xs font-medium">
                                        {Math.round(part.mixer.volume * 100)}%
                                    </span>
                                </div>

                                <Button
                                    variant={part.mixer.muted ? "destructive" : "outline"}
                                    size="sm"
                                    onClick={() =>
                                        executeCommand(
                                            new UpdatePartMixerCommand(part.id, {
                                                muted: !part.mixer.muted,
                                            }),
                                        )
                                    }
                                >
                                    Mute
                                </Button>
                                <Button
                                    variant={part.mixer.solo ? "default" : "outline"}
                                    size="sm"
                                    onClick={() =>
                                        executeCommand(
                                            new UpdatePartMixerCommand(part.id, {
                                                solo: !part.mixer.solo,
                                            }),
                                        )
                                    }
                                >
                                    Solo
                                </Button>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}