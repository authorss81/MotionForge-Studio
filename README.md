# MotionForge Studio

**MotionForge Studio** is a professional, offline-first 2D animation and illustration desktop application for Windows built with **Tauri v2**, **React**, **TypeScript**, **Rust**, **HTML Canvas 2D**, **SVG**, and **CSS**.

## Current Release Scope — Batch 1 (Phases 1–3)

- **Phase 1 — Foundation:** Tauri v2 desktop architecture, strict TypeScript frontend, ESLint flat config, Rust native backend (`#![forbid(unsafe_code)]`), typed IPC bridge, and automated unit test suites.
- **Phase 2 — Desktop Shell & Workspace:** Native-style menu bar, main toolbar, resizable & collapsible panels (Document/Recovery, HTML Canvas 2D Stage, Document Inspector, Timeline Framework, Status Bar), keyboard shortcut dispatcher, preferences persistence, and 4 zero-color-cast studio themes (**System [Default]**, **Studio Dark**, **Paper Light**, **Neutral Mid-Gray**).
- **Phase 3 — Native Project Format & Persistence:** Versioned `.mfproj` v1 document schema supporting scenes, layers, cels, keyframes, and asset manifests; strict validation and asset path-traversal protection; atomic saving with `.bak` backup preservation in Rust; periodic autosave and crash recovery restore/discard workflows; and document-level Undo/Redo.

See `roadmap.md` for the full 37-phase roadmap and `verification-report.md` for audited build, test, and security results.

## Native Project Format (`.mfproj` v1)

Projects are stored locally as validated UTF-8 JSON documents with the `.mfproj` extension (`format: "motionforge-project"`, `schemaVersion: 1`). Documents include:
- `metadata`: project name, author, notes, ISO timestamps, tags
- `settings`: canvas width/height (`16–8192 px`), FPS (`1–240`), background color/transparency, color space, total frame count
- `scenes`: scene list with camera state, duration, and typed layers (`raster`, `vector`, `group`, `audio`), cels, and keyframe tracks
- `timeline`: active frame, timeline zoom, and active layer reference
- `assets`: validated relative-path asset manifests (`rasterAssets`, `vectorAssets`, `audioAssets`)

## Privacy & Offline-First Posture

- Zero network requests required at runtime.
- No telemetry, no analytics, no online accounts, and no AI cloud services.
- All project files, preferences, and recovery snapshots remain strictly on the user's local machine.

## Development & Testing Commands

```bash
npm install          # Install frontend dependencies
npm run typecheck    # Run strict TypeScript check (tsc --noEmit)
npm run lint         # Run TypeScript + ESLint checks
npm test             # Run automated frontend unit & persistence tests
npm run build        # Build production frontend bundle
npm run dev          # Start local Vite dev server on port 3000
```

Rust backend checks (run on Windows/local Rust toolchain or via GitHub Actions):

```bash
cd src-tauri
cargo fmt --all -- --check
cargo clippy --all-targets -- -D warnings
cargo test --verbose
```

## Windows Build & Installer Packaging

Push approved batches to GitHub to run `.github/workflows/windows-build.yml` on `windows-latest`. The workflow executes all frontend and Rust checks, builds the Tauri v2 Windows release binary (`motionforge-studio.exe`) and NSIS/MSI installers, and uploads them along with test and build reports as workflow artifacts.
