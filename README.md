```markdown
# OPENWKSCORE

**OPENWKSCORE** — *Create music. Write it. Hear it. Share it.*

Logiciel desktop léger, modulaire et **100 % hors ligne** de notation musicale, d'arrangement choral (SATB), de composition et de répétition, conçu pour rester fluide même sur des ordinateurs modestes (Core i3, 4 Go de RAM).

## Stack technique

- **Desktop & Natif :** Tauri 2, Rust (`rusqlite` WAL, `rustysynth` + `cpal`)
- **Frontend :** React 19, TypeScript (strict), Vite, React Router
- **UI & Design :** Tailwind CSS v4, shadcn/ui, Lucide Icons (thème clair & sombre)
- **État & Validation :** Zustand, Zod
- **Gravure musicale :** VexFlow 5 (isolé derrière `NotationRenderer` + `LayoutEngine` maison)
- **Qualité & Tests :** Vitest, Testing Library, ESLint, Cargo Clippy (`-D warnings`)

## Architecture (5 couches)

```text
src/
├── domain/          # Modèle musical pur, durées en ticks (960/noire), règles & validation
├── application/     # Commandes Undo/Redo (structural sharing), ports, timeline audio
├── infrastructure/  # Adaptateurs Tauri (SQLite WAL, fichiers atomiques, moteur audio)
├── presentation/    # LayoutEngine A4, VexFlowRenderer, stores Zustand, pages React
src-tauri/
└── src/
    ├── audio/       # Séquenceur temps réel cpal + rustysynth + export WAV
    ├── db/          # SQLite rusqlite (WAL) + écriture atomique sur disque
    ├── commands/    # Commandes IPC Tauri
    └── error/       # Erreurs typées (thiserror, zéro unwrap/expect)
```

## Prérequis de développement (Ubuntu 24.04)

```bash
sudo apt update && sudo apt install -y \
  libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev \
  libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf \
  pkg-config libasound2-dev
```

- Node.js 22+ & `pnpm`
- Toolchain Rust via `rustup` (avec `clippy` et `rustfmt`)

## Commandes locales

```bash
# Installer les dépendances JS
pnpm install

# Lancer l'application desktop en développement
pnpm tauri dev

# Vérifications complètes (TypeScript, ESLint, Vitest, Rust fmt/clippy/test)
pnpm typecheck && pnpm lint && pnpm test && pnpm rust:check
```

## Builds multi-plateformes

Les vérifications et builds natifs **Windows** et **Linux** sont automatisés via GitHub Actions (`.github/workflows/ci.yml`).
```

---