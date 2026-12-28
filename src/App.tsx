import { useEffect, useState } from "react";
import { CheckCircle2, Music } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getAppHealth, type AppHealth } from "@/infrastructure/tauri/health";

function App() {
  const [health, setHealth] = useState<AppHealth | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    getAppHealth()
      .then((data) => {
        if (!cancelled) {
          setHealth(data);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Erreur inconnue");
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  async function refreshHealth() {
    try {
      setError(null);
      const data = await getAppHealth();
      setHealth(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue");
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background p-6 text-foreground">
      <div className="w-full max-w-md space-y-6 rounded-xl border border-border bg-card p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Music className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">OPENWKSCORE</h1>
            <p className="text-xs text-muted-foreground">
              Socle F00 — Tauri 2 + React + TS + Rust
            </p>
          </div>
        </div>

        {health && (
          <div className="flex items-center gap-2 rounded-md border border-border bg-muted/50 px-3 py-2 text-sm">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span>
              {health.name} v{health.version} ({health.os})
            </span>
          </div>
        )}

        {error && (
          <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}

        <Button
          type="button"
          className="w-full"
          onClick={() => void refreshHealth()}
        >
          Vérifier le noyau natif
        </Button>
      </div>
    </main>
  );
}

export default App;