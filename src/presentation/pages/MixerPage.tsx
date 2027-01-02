import { Volume2, VolumeX } from "lucide-react";
import { UpdatePartMixerCommand } from "@/application";
import { Button } from "@/components/ui/button";
import type { MixerChannel } from "@/domain";
import { audioEngine } from "@/infrastructure/audio/tauri-audio-engine";
import { TransportBar } from "@/presentation/components/TransportBar";
import { useScoreStore } from "@/presentation/stores/score-store";

export function MixerPage() {
    const score = useScoreStore((s) => s.score);
    const executeCommand = useScoreStore((s) => s.executeCommand);

    function updateMix(
        partId: string,
        currentMixer: MixerChannel,
        patch: Partial<MixerChannel>,
    ) {
        const nextMixer = { ...currentMixer, ...patch };
        executeCommand(new UpdatePartMixerCommand(partId, patch));
        void audioEngine.setTrackMix(partId, {
            volume: nextMixer.volume,
            pan: nextMixer.pan,
            muted: nextMixer.muted,
            solo: nextMixer.solo,
        });
    }

    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex-1 overflow-auto p-4 sm:p-6">
                <div className="mx-auto max-w-4xl space-y-6">
                    <div>
                        <h1 className="text-xl font-semibold tracking-tight">
                            Mixage & Répétition — {score.title}
                        </h1>
                        <p className="text-sm text-muted-foreground">
                            Isolez une voix (Solo), coupez-en une autre (Mute) ou dosez les
                            volumes en temps réel pendant la lecture.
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
                                                updateMix(part.id, part.mixer, {
                                                    volume: Number(e.currentTarget.value) / 100,
                                                })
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
                                            updateMix(part.id, part.mixer, {
                                                muted: !part.mixer.muted,
                                            })
                                        }
                                    >
                                        Mute
                                    </Button>
                                    <Button
                                        variant={part.mixer.solo ? "default" : "outline"}
                                        size="sm"
                                        onClick={() =>
                                            updateMix(part.id, part.mixer, {
                                                solo: !part.mixer.solo,
                                            })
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

            <TransportBar score={score} />
        </div>
    );
}