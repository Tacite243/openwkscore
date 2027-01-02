import { z } from "zod";
import { create } from "zustand";

export const ThemePreferenceSchema = z.enum(["light", "dark", "system"]);
export type ThemePreference = z.infer<typeof ThemePreferenceSchema>;

export const WorkspaceModeSchema = z.enum(["simple", "advanced"]);
export type WorkspaceMode = z.infer<typeof WorkspaceModeSchema>;

export const ZoomModeSchema = z.enum(["fit-width", "custom"]);
export type ZoomMode = z.infer<typeof ZoomModeSchema>;

const PersistedWorkspaceSchema = z.object({
    theme: ThemePreferenceSchema,
    workspaceMode: WorkspaceModeSchema,
    zoomMode: ZoomModeSchema,
    customZoom: z.number().min(0.45).max(2.0),
});

const STORAGE_KEY = "openwkscore:v1:workspace";

function loadPersistedWorkspace() {
    const defaults = {
        theme: "system" as ThemePreference,
        workspaceMode: "simple" as WorkspaceMode,
        zoomMode: "fit-width" as ZoomMode,
        customZoom: 1.0,
    };

    try {
        const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
        if (!raw) return defaults;
        return PersistedWorkspaceSchema.parse(JSON.parse(raw));
    } catch {
        return defaults;
    }
}

function persistWorkspace(
    state: z.infer<typeof PersistedWorkspaceSchema>,
): void {
    try {
        globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
        // Ignore storage quota errors cleanly
    }
}

export function resolveEffectiveTheme(
    preference: ThemePreference,
): "light" | "dark" {
    if (preference !== "system") return preference;
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
        return window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light";
    }
    return "light";
}

export function applyThemeToDocument(preference: ThemePreference): void {
    if (typeof document === "undefined") return;
    const effective = resolveEffectiveTheme(preference);
    document.documentElement.classList.toggle("dark", effective === "dark");
}

interface WorkspaceState {
    readonly theme: ThemePreference;
    readonly workspaceMode: WorkspaceMode;
    readonly zoomMode: ZoomMode;
    readonly customZoom: number;
    readonly inspectorOpen: boolean;

    setTheme: (theme: ThemePreference) => void;
    toggleLightDark: () => void;
    setWorkspaceMode: (mode: WorkspaceMode) => void;
    setZoomMode: (mode: ZoomMode) => void;
    setCustomZoom: (zoom: number) => void;
    setInspectorOpen: (open: boolean) => void;
}

const initial = loadPersistedWorkspace();
applyThemeToDocument(initial.theme);

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
    ...initial,
    inspectorOpen: true,

    setTheme: (theme) => {
        applyThemeToDocument(theme);
        const { workspaceMode, zoomMode, customZoom } = get();
        persistWorkspace({ theme, workspaceMode, zoomMode, customZoom });
        set({ theme });
    },

    toggleLightDark: () => {
        const currentEffective = resolveEffectiveTheme(get().theme);
        get().setTheme(currentEffective === "dark" ? "light" : "dark");
    },

    setWorkspaceMode: (workspaceMode) => {
        const { theme, zoomMode, customZoom } = get();
        persistWorkspace({ theme, workspaceMode, zoomMode, customZoom });
        set({ workspaceMode });
    },

    setZoomMode: (zoomMode) => {
        const { theme, workspaceMode, customZoom } = get();
        persistWorkspace({ theme, workspaceMode, zoomMode, customZoom });
        set({ zoomMode });
    },

    setCustomZoom: (zoom) => {
        const clamped = Math.max(0.45, Math.min(2.0, Number(zoom.toFixed(2))));
        const { theme, workspaceMode } = get();
        persistWorkspace({
            theme,
            workspaceMode,
            zoomMode: "custom",
            customZoom: clamped,
        });
        set({ zoomMode: "custom", customZoom: clamped });
    },

    setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
}));