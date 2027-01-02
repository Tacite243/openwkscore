import { useState } from "react";
import {
    FileMusic,
    FolderOpen,
    Menu,
    Moon,
    Music,
    Settings,
    Sliders,
    Sun,
    X,
} from "lucide-react";
import { NavLink, Outlet } from "react-router";
import { Button } from "@/components/ui/button";
import { useScoreStore } from "@/presentation/stores/score-store";
import {
    resolveEffectiveTheme,
    useWorkspaceStore,
} from "@/presentation/stores/workspace-store";

const NAV_ITEMS = [
    { to: "/", label: "Bibliothèque", icon: FolderOpen, end: true },
    { to: "/editor", label: "Éditeur", icon: FileMusic, end: false },
    { to: "/mixer", label: "Mixage", icon: Sliders, end: false },
    { to: "/settings", label: "Paramètres", icon: Settings, end: false },
] as const;

export function AppShell() {
    const [mobileNavOpen, setMobileNavOpen] = useState(false);

    const scoreTitle = useScoreStore((s) => s.score.title);
    const isDirty = useScoreStore((s) => s.isDirty);

    const theme = useWorkspaceStore((s) => s.theme);
    const workspaceMode = useWorkspaceStore((s) => s.workspaceMode);
    const toggleLightDark = useWorkspaceStore((s) => s.toggleLightDark);
    const setWorkspaceMode = useWorkspaceStore((s) => s.setWorkspaceMode);

    const isDark = resolveEffectiveTheme(theme) === "dark";

    const navContent = (
        <nav className="flex flex-col gap-1 p-2">
            {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                    <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.end}
                        onClick={() => setMobileNavOpen(false)}
                        className={({ isActive }) =>
                            [
                                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                                isActive
                                    ? "bg-sidebar-primary text-sidebar-primary-foreground"
                                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                            ].join(" ")
                        }
                    >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                    </NavLink>
                );
            })}
        </nav>
    );

    return (
        <div className="flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground">
            {/* Barre superieure globale */}
            <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3 sm:px-4">
                <div className="flex min-w-0 items-center gap-2.5">
                    <Button
                        variant="ghost"
                        size="sm"
                        className="md:hidden"
                        onClick={() => setMobileNavOpen((v) => !v)}
                        aria-label="Menu de navigation"
                    >
                        {mobileNavOpen ? (
                            <X className="h-4 w-4" />
                        ) : (
                            <Menu className="h-4 w-4" />
                        )}
                    </Button>

                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
                        <Music className="h-4 w-4" />
                    </div>

                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold tracking-tight">
                                OPENWKSCORE
                            </span>
                            <span className="hidden text-muted-foreground sm:inline">/</span>
                            <span className="hidden max-w-[220px] truncate text-xs text-muted-foreground sm:inline md:max-w-[320px]">
                                {scoreTitle}
                                {isDirty ? " •" : ""}
                            </span>
                        </div>
                    </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                    {/* Switch Mode Simple / Avance */}
                    <div className="flex items-center rounded-md border border-border bg-muted/60 p-0.5 text-xs">
                        <button
                            type="button"
                            onClick={() => setWorkspaceMode("simple")}
                            className={[
                                "rounded-sm px-2 py-1 font-medium transition-colors",
                                workspaceMode === "simple"
                                    ? "bg-background text-foreground shadow-xs"
                                    : "text-muted-foreground hover:text-foreground",
                            ].join(" ")}
                        >
                            Simple
                        </button>
                        <button
                            type="button"
                            onClick={() => setWorkspaceMode("advanced")}
                            className={[
                                "rounded-sm px-2 py-1 font-medium transition-colors",
                                workspaceMode === "advanced"
                                    ? "bg-background text-foreground shadow-xs"
                                    : "text-muted-foreground hover:text-foreground",
                            ].join(" ")}
                        >
                            Avancé
                        </button>
                    </div>

                    {/* Bouton Theme Clair / Sombre */}
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={toggleLightDark}
                        title={isDark ? "Passer en mode clair" : "Passer en mode sombre"}
                        aria-label="Changer le thème"
                    >
                        {isDark ? (
                            <Sun className="h-4 w-4" />
                        ) : (
                            <Moon className="h-4 w-4" />
                        )}
                    </Button>
                </div>
            </header>

            <div className="relative flex min-h-0 flex-1 overflow-hidden">
                {/* Rail lateral desktop */}
                <aside className="hidden w-52 shrink-0 flex-col justify-between border-r border-sidebar-border bg-sidebar md:flex">
                    {navContent}
                    <div className="border-t border-sidebar-border p-3 text-[11px] text-muted-foreground">
                        Mode hors ligne • 100% local
                    </div>
                </aside>

                {/* Tiroir mobile / petite fenetre */}
                {mobileNavOpen && (
                    <div className="absolute inset-0 z-40 flex md:hidden">
                        <aside className="w-56 border-r border-sidebar-border bg-sidebar shadow-lg">
                            {navContent}
                        </aside>
                        <div
                            className="flex-1 bg-black/40"
                            onClick={() => setMobileNavOpen(false)}
                        />
                    </div>
                )}

                {/* Contenu principal fluide */}
                <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
                    <Outlet />
                </main>
            </div>
        </div>
    );
}