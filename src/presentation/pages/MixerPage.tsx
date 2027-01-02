import { Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useScoreStore } from "@/presentation/stores/score-store";

export function MixerPage() {
    const score = useScoreStore((s) => s.score);

    return (
        <div className="flex-1 overflow-auto p-4 sm:p-6">
            <div className="mx-auto max-w-4xl space-y-6">
                <div>
                    <h1 className="text-xl font-semibold tracking-tight">
                        Mixage & Voix — {score.title}
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        Préparation des pistes par voix/instrument (le moteur audio
                        rustysynth sera branché en Phase 2).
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
                                    <span className="w-10 text-right text-xs font-medium">
                                        {Math.round(part.mixer.volume * 100)}%
                                    </span>
                                </div>

                                <Button
                                    variant={part.mixer.muted ? "destructive" : "outline"}
                                    size="sm"
                                    disabled
                                >
                                    Mute
                                </Button>
                                <Button
                                    variant={part.mixer.solo ? "default" : "outline"}
                                    size="sm"
                                    disabled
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