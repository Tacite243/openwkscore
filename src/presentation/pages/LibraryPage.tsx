import { useEffect, useState } from "react";
import {
    FilePlus2,
    Music2,
    Search,
    Sparkles,
    Star,
    Trash2,
} from "lucide-react";
import { useNavigate } from "react-router";
import type { ScoreSummary } from "@/application";
import { Button } from "@/components/ui/button";
import {
    createScoreFromTemplate,
    type ScoreTemplate,
} from "@/domain";
import { scoreRepository } from "@/infrastructure/persistence/local-score-repository";
import { createSatbStarterExample } from "../helpers/score-helpers";
import { useScoreStore } from "@/presentation/stores/score-store";


const TEMPLATE_OPTIONS: readonly {
    readonly value: ScoreTemplate;
    readonly label: string;
    readonly hint: string;
}[] = [
        { value: "satb", label: "Chorale SATB", hint: "4 voix (S, A, T 8vb, B)" },
        { value: "piano", label: "Piano solo", hint: "2 portées (Sol + Fa)" },
        { value: "vocal-piano", label: "Chant + Piano", hint: "Voix + 2 portées" },
        { value: "solo-vocal", label: "Solo vocal", hint: "1 portée clé de Sol" },
        { value: "lead-sheet", label: "Lead sheet", hint: "Mélodie & grille" },
    ];

export function LibraryPage() {
    const navigate = useNavigate();
    const loadScore = useScoreStore((s) => s.loadScore);

    const [scores, setScores] = useState<ScoreSummary[]>([]);
    const [search, setSearch] = useState("");
    const [favoritesOnly, setFavoritesOnly] = useState(false);
    const [creating, setCreating] = useState(false);

    // Formulaire creation F05
    const [newTitle, setNewTitle] = useState("");
    const [newComposer, setNewComposer] = useState("");
    const [newTemplate, setNewTemplate] = useState<ScoreTemplate>("satb");
    const [newMeasures, setNewMeasures] = useState(8);
    const [newTempo, setNewTempo] = useState(96);

    useEffect(() => {
        let cancelled = false;
        scoreRepository
            .listScores({ search, favoritesOnly })
            .then((items) => {
                if (!cancelled) setScores(items);
            })
            .catch((err: unknown) => {
                console.error("Failed to list scores:", err);
            });
        return () => {
            cancelled = true;
        };
    }, [search, favoritesOnly]);

    async function refreshList() {
        const items = await scoreRepository.listScores({ search, favoritesOnly });
        setScores(items);
    }

    async function handleCreateScore(e: React.FormEvent) {
        e.preventDefault();
        const score = createScoreFromTemplate(newTemplate, {
            title: newTitle.trim() || "Nouvelle partition",
            composer: newComposer.trim(),
            measureCount: newMeasures,
            tempo: newTempo,
        });
        await scoreRepository.saveScore(score);
        loadScore(score);
        setCreating(false);
        setNewTitle("");
        navigate("/editor");
    }

    async function handleCreateSatbDemo() {
        const demo = createSatbStarterExample();
        await scoreRepository.saveScore(demo);
        loadScore(demo);
        navigate("/editor");
    }

    async function handleOpenScore(id: string) {
        const loaded = await scoreRepository.getScoreById(id);
        if (!loaded) return;

        const autosave = await scoreRepository.getLatestAutosave(id);
        const recoveryCandidate =
            autosave && autosave.updatedAt > loaded.updatedAt ? autosave : null;

        loadScore(loaded, recoveryCandidate);
        navigate("/editor");
    }

    async function handleToggleFavorite(id: string) {
        await scoreRepository.toggleFavorite(id);
        await refreshList();
    }

    async function handleDelete(id: string) {
        await scoreRepository.deleteScore(id);
        await refreshList();
    }

    return (
        <div className="flex-1 overflow-auto p-4 sm:p-6">
            <div className="mx-auto max-w-6xl space-y-6">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                        <h1 className="text-xl font-semibold tracking-tight">
                            Bibliothèque de partitions
                        </h1>
                        <p className="text-sm text-muted-foreground">
                            Créez, organisez et ouvrez vos partitions hors ligne.
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void handleCreateSatbDemo()}
                        >
                            <Sparkles className="mr-1.5 h-4 w-4" />
                            Exemple SATB
                        </Button>
                        <Button size="sm" onClick={() => setCreating((v) => !v)}>
                            <FilePlus2 className="mr-1.5 h-4 w-4" />
                            Nouvelle partition
                        </Button>
                    </div>
                </div>

                {/* Formulaire creation F05 */}
                {creating && (
                    <form
                        onSubmit={(e) => void handleCreateScore(e)}
                        className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-xs"
                    >
                        <h2 className="text-sm font-semibold">Nouvelle partition (F05)</h2>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <label className="space-y-1 text-xs">
                                <span className="font-medium text-muted-foreground">Titre</span>
                                <input
                                    value={newTitle}
                                    onChange={(e) => setNewTitle(e.currentTarget.value)}
                                    placeholder="Ex: Chant de louange"
                                    className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-ring"
                                />
                            </label>

                            <label className="space-y-1 text-xs">
                                <span className="font-medium text-muted-foreground">
                                    Compositeur
                                </span>
                                <input
                                    value={newComposer}
                                    onChange={(e) => setNewComposer(e.currentTarget.value)}
                                    placeholder="Nom du compositeur"
                                    className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-ring"
                                />
                            </label>

                            <label className="space-y-1 text-xs">
                                <span className="font-medium text-muted-foreground">
                                    Modèle
                                </span>
                                <select
                                    value={newTemplate}
                                    onChange={(e) =>
                                        setNewTemplate(e.currentTarget.value as ScoreTemplate)
                                    }
                                    className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-ring"
                                >
                                    {TEMPLATE_OPTIONS.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                            {opt.label} — {opt.hint}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <div className="grid grid-cols-2 gap-2">
                                <label className="space-y-1 text-xs">
                                    <span className="font-medium text-muted-foreground">
                                        Mesures
                                    </span>
                                    <input
                                        type="number"
                                        min={1}
                                        max={128}
                                        value={newMeasures}
                                        onChange={(e) =>
                                            setNewMeasures(Number(e.currentTarget.value) || 8)
                                        }
                                        className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm outline-none focus:ring-2 focus:ring-ring"
                                    />
                                </label>
                                <label className="space-y-1 text-xs">
                                    <span className="font-medium text-muted-foreground">
                                        Tempo
                                    </span>
                                    <input
                                        type="number"
                                        min={20}
                                        max={300}
                                        value={newTempo}
                                        onChange={(e) =>
                                            setNewTempo(Number(e.currentTarget.value) || 96)
                                        }
                                        className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm outline-none focus:ring-2 focus:ring-ring"
                                    />
                                </label>
                            </div>
                        </div>

                        <div className="flex justify-end gap-2">
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setCreating(false)}
                            >
                                Annuler
                            </Button>
                            <Button type="submit" size="sm">
                                Créer et ouvrir
                            </Button>
                        </div>
                    </form>
                )}

                {/* Barre de recherche & filtres */}
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="relative flex-1">
                        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                        <input
                            value={search}
                            onChange={(e) => setSearch(e.currentTarget.value)}
                            placeholder="Rechercher par titre ou compositeur..."
                            className="w-full rounded-md border border-input bg-card py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                        />
                    </div>
                    <Button
                        variant={favoritesOnly ? "default" : "outline"}
                        size="sm"
                        onClick={() => setFavoritesOnly((v) => !v)}
                    >
                        <Star className="mr-1.5 h-4 w-4" />
                        Favoris
                    </Button>
                </div>

                {/* Liste responsive */}
                {scores.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/50 p-10 text-center">
                        <Music2 className="mb-3 h-10 w-10 text-muted-foreground/60" />
                        <p className="text-sm font-medium">
                            Aucune partition dans la bibliothèque
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                            Créez une nouvelle partition ou chargez l&apos;exemple SATB pour
                            démarrer.
                        </p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                        {scores.map((item) => (
                            <div
                                key={item.id}
                                className="flex flex-col justify-between rounded-xl border border-border bg-card p-4 transition-shadow hover:shadow-sm"
                            >
                                <div
                                    className="cursor-pointer space-y-1"
                                    onClick={() => void handleOpenScore(item.id)}
                                >
                                    <h3 className="truncate font-semibold">{item.title}</h3>
                                    <p className="truncate text-xs text-muted-foreground">
                                        {item.composer || "Compositeur non renseigné"}
                                    </p>
                                    <p className="pt-2 text-xs text-muted-foreground">
                                        {item.partCount} partie(s) • {item.measureCount} mesures
                                    </p>
                                </div>

                                <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
                                    <Button
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => void handleOpenScore(item.id)}
                                    >
                                        Ouvrir
                                    </Button>
                                    <div className="flex items-center gap-1">
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => void handleToggleFavorite(item.id)}
                                            aria-label="Favori"
                                        >
                                            <Star
                                                className={[
                                                    "h-4 w-4",
                                                    item.isFavorite
                                                        ? "fill-amber-400 text-amber-400"
                                                        : "text-muted-foreground",
                                                ].join(" ")}
                                            />
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => void handleDelete(item.id)}
                                            aria-label="Supprimer"
                                        >
                                            <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}