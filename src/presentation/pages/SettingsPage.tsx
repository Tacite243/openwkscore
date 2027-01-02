import { useEffect, useState } from "react";
import { CheckCircle2, Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getAppHealth, type AppHealth } from "@/infrastructure/tauri/health";
import {
    useWorkspaceStore,
    type ThemePreference,
} from "@/presentation/stores/workspace-store";

const THEME_CHOICES: readonly {
    readonly value: ThemePreference;
    readonly label: string;
    readonly icon: typeof Sun;
}[] = [
        { value: "light", label: "Clair", icon: Sun },
        { value: "dark", label: "Sombre", icon: Moon },
        { value: "system", label: "Système", icon: Monitor },
    ];

export function SettingsPage() {
    const theme = useWorkspaceStore((s) => s.theme);
    const workspaceMode = useWorkspaceStore((s) => s.workspaceMode);
    const zoomMode = useWorkspaceStore((s) => s.zoomMode);
    const setTheme = useWorkspaceStore((s) => s.setTheme);
    const setWorkspaceMode = useWorkspaceStore((s) => s.setWorkspaceMode);
    const setZoomMode = useWorkspaceStore((s) => s.setZoomMode);

    const [health, setHealth] = useState<AppHealth | null>(null);

    useEffect(() => {
        let cancelled = false;
        getAppHealth()
            .then((data) => {
                if (!cancelled) setHealth(data);
            })
            .catch(() => {
                // Hors runtime Tauri (ex: test navigateur pur)
            });
        return () => {
            cancelled = true;
        };
    }, []);

    return (
        <div className="flex-1 overflow-auto p-4 sm:p-6">
            <div className="mx-auto max-w-3xl space-y-6">
                <div>
                    <h1 className="text-xl font-semibold tracking-tight">Paramètres</h1>
                    <p className="text-sm text-muted-foreground">
                        Apparence, espace de travail et diagnostic système local.
                    </p>
                </div>

                <section className="space-y-3 rounded-xl border border-border bg-card p-4">
                    <h2 className="text-sm font-semibold">Thème de l&apos;interface</h2>
                    <div className="flex flex-wrap gap-2">
                        {THEME_CHOICES.map((choice) => {
                            const Icon = choice.icon;
                            return (
                                <Button
                                    key={choice.value}
                                    variant={theme === choice.value ? "default" : "outline"}
                                    size="sm"
                                    onClick={() => setTheme(choice.value)}
                                >
                                    <Icon className="mr-1.5 h-4 w-4" />
                                    {choice.label}
                                </Button>
                            );
                        })}
                    </div>
                </section>

                <section className="space-y-3 rounded-xl border border-border bg-card p-4">
                    <h2 className="text-sm font-semibold">Mode de l&apos;éditeur</h2>
                    <div className="flex flex-wrap gap-2">
                        <Button
                            variant={workspaceMode === "simple" ? "default" : "outline"}
                            size="sm"
                            onClick={() => setWorkspaceMode("simple")}
                        >
                            Mode Simple (débutants & choristes)
                        </Button>
                        <Button
                            variant={workspaceMode === "advanced" ? "default" : "outline"}
                            size="sm"
                            onClick={() => setWorkspaceMode("advanced")}
                        >
                            Mode Avancé (composition & arrangement)
                        </Button>
                    </div>
                </section>

                <section className="space-y-3 rounded-xl border border-border bg-card p-4">
                    <h2 className="text-sm font-semibold">Affichage des partitions</h2>
                    <div className="flex flex-wrap gap-2">
                        <Button
                            variant={zoomMode === "fit-width" ? "default" : "outline"}
                            size="sm"
                            onClick={() => setZoomMode("fit-width")}
                        >
                            Ajuster automatiquement à la largeur
                        </Button>
                        <Button
                            variant={zoomMode === "custom" ? "default" : "outline"}
                            size="sm"
                            onClick={() => setZoomMode("custom")}
                        >
                            Zoom manuel fixe
                        </Button>
                    </div>
                </section>

                <section className="space-y-2 rounded-xl border border-border bg-card p-4">
                    <h2 className="text-sm font-semibold">Noyau natif</h2>
                    {health ? (
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                            <span>
                                {health.name} v{health.version} • OS : {health.os}
                            </span>
                        </div>
                    ) : (
                        <p className="text-xs text-muted-foreground">
                            Mode navigateur web (commandes Rust Tauri inactives).
                        </p>
                    )}
                </section>
            </div>
        </div>
    );
}