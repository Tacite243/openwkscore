import { useEffect } from "react";
import { HashRouter, Route, Routes } from "react-router";
import { AppShell } from "@/presentation/layout/AppShell";
import { EditorPage } from "@/presentation/pages/EditorPage";
import { LibraryPage } from "@/presentation/pages/LibraryPage";
import { MixerPage } from "@/presentation/pages/MixerPage";
import { SettingsPage } from "@/presentation/pages/SettingsPage";
import {
  applyThemeToDocument,
  useWorkspaceStore,
} from "@/presentation/stores/workspace-store";

function App() {
  const theme = useWorkspaceStore((s) => s.theme);

  useEffect(() => {
    applyThemeToDocument(theme);
    if (theme !== "system" || typeof window.matchMedia !== "function") return;

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => applyThemeToDocument("system");
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, [theme]);

  return (
    <HashRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<LibraryPage />} />
          <Route path="/editor" element={<EditorPage />} />
          <Route path="/mixer" element={<MixerPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}

export default App;