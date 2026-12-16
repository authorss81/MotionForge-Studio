# MotionForge Studio — 40-Phase World-Class Development Roadmap

**Product:** MotionForge Studio — Professional 2D Animation Software for Windows  
**Fixed Stack:** Tauri v2 · React 19 · TypeScript (Strict) · Vite · Rust · HTML Canvas 2D · SVG · CSS  
**Status Legend:** `Not started` | `In progress` | `Implemented` | `Verified` | `Blocked`

---

## Batch Execution Schedule

| Batch | Phases | Status |
|---|---|---|
| Initial (Batch 1) | Phases 1–3 | Verified (AI Studio + Windows CI `.exe`/NSIS/MSI verified) |
| Batch 2 (Authorized 5-Phase Batch) | Phases 4–8 | Verified (AI Studio + Windows CI verified) |
| Batch 3 (Windows CI Fix + Phases 9–13) | Phases 9–13 | Verified (AI Studio + Windows CI verified) |
| **World-Class Craft Upgrade Pass** | **Phases 1–13 Deep Elevation** | **Verified (Studio UI, StudioSlider, Canvas Rotate/Flip/Safe Zones, Pulled-String & Taper Ink, Visual Brush Cards, Loop Onion Skin, Cel K/B/I Markers & Drag Exposure, Blend Modes/Alpha Lock/Solo)** |
| Batch 4 (Phases 14–18) | Phases 14–18 | Verified (Smart Fill/Ref Layer/Shapes, Property Keyframes, Cubic-Bezier Easing Curves, Vector Engine, Node/Intersect Eraser/Safe SVG I/O) |
| Next Batch (Pending Approval — 22 phases remaining) | Phases 19–23 | Not started |
| Batch 6 | Phases 24–25 | Not started |
| Batch 7 | Phases 26–27 | Not started |
| Batch 8 | Phases 28–29 | Not started |
| Batch 9 | Phases 30–31 | Not started |
| Batch 10 | Phases 32–33 | Not started |
| Batch 11 | Phases 34–35 | Not started |
| Batch 12 | Phases 36–37 | Not started |
| Batch 13 (World-Class Studio Extensions) | Phases 38–40 | Not started |

---

## PHASE 1 — Architecture, Project Foundation and Development Environment
- **Status:** Implemented (Frontend build, strict TypeScript, and unit tests verified in AI Studio; Rust/Tauri checks pending GitHub Actions Windows runner)
- **Dependencies:** None
- **Purpose:** Establish the genuine Tauri v2, React, TypeScript, Vite, and Rust foundation with strict typechecking, linting, testing, IPC bridge, and lockfile hygiene.
- **Tasks:**
  - Inspect workspace and preserve useful existing files.
  - Establish Tauri v2 configuration (`src-tauri/tauri.conf.json`, `capabilities/default.json`, `Cargo.toml`, `build.rs`).
  - Configure strict TypeScript (`tsconfig.json`), Vite (`vite.config.ts`), and clean `package.json` scripts.
  - Establish Rust backend modules (`main.rs`, `lib.rs`, `error.rs`, `preferences.rs`, `project/*`).
  - Configure application identity, version, scripts, and error reporting.
  - Establish typed frontend/backend IPC layer (`src/services/storageBridge.ts`).
  - Establish automated frontend and Rust unit test suites.
- **Deliverables:** Coherent multi-target workspace, frontend source, Rust backend source, working scripts, automated tests.
- **Acceptance Criteria:** Dependencies install; frontend build succeeds; strict TypeScript checks pass; Rust checks configured and ready for GitHub Actions Windows CI; zero placeholder implementations.

## PHASE 2 — Desktop Shell, Interface System and Workspace Layout
- **Status:** Verified (Frontend desktop shell, 4-theme system, panel resizing/toggles, preferences persistence, and shortcuts verified in AI Studio; native Windows window testing pending user run)
- **Dependencies:** Phase 1
- **Purpose:** Build the professional desktop interface shell with menus, toolbar, resizable collapsible panels, timeline framework, stage workspace, status bar, multi-theme system, preferences, and keyboard shortcuts.
- **Tasks:**
  - Main application desktop shell layout adapting to window resizing.
  - Interactive application menu bar (File, Edit, View, Help) and main toolbar.
  - Resizable and collapsible left workspace panel, right inspector panel, and bottom timeline panel framework.
  - Central Canvas 2D workspace stage displaying real project dimensions, boundary, guides, rulers, and background.
  - Status bar showing real document state, dimensions, FPS, save status, autosave state, and active theme.
  - Reusable UI components (buttons, menus, dialogs, confirmation dialogs, resize handles).
  - Multi-theme system: System (default), Studio Dark, Paper Light, and Neutral Mid-Gray with zero-color-cast ergonomic grays and calibrated accent.
  - Preferences dialog, keyboard shortcut infrastructure, and persisted window/panel layout state.
- **Deliverables:** Complete desktop UI shell, theme engine, shortcut registry, persisted layout preferences.
- **Acceptance Criteria:** Tauri desktop shell configured; layout resizes smoothly; panels resize/toggle reliably; preferences persist; no fake/unimplemented controls shown as active.

## PHASE 3 — Project Documents, Native Project Format and Persistence
- **Status:** Implemented (Frontend schema, validation, save/reopen, undo/redo, and crash recovery verified in AI Studio; Rust `cargo test` pending GitHub Actions Windows runner)
- **Dependencies:** Phase 1, Phase 2
- **Purpose:** Build the versioned native `.mfproj` project document schema, validation, creation, opening, saving, Save As, autosave, and crash recovery foundation.
- **Tasks:**
  - Define versioned `.mfproj` v1 document schema (metadata, canvas settings, timeline settings, scenes, layers, frames, cels, asset manifest, animation tracks).
  - Implement strict project validation (schema version, dimension/FPS bounds, safe IDs, path-traversal prevention on asset refs, file size limits).
  - Implement Project Create, Open, Save, Save As, and Close workflows with unsaved-changes confirmation.
  - Implement safe atomic saving in Rust (write temp file, fsync, atomic rename, backup preservation) and browser local adapter for preview environments.
  - Implement periodic autosave and startup crash recovery inspection, restore, and discard flows.
  - Implement document-level Undo/Redo for project metadata and settings edits.
  - Handle malformed, truncated, or unsupported-version `.mfproj` files safely without corrupting active work.
- **Deliverables:** Native `.mfproj` schema and validator (TS + Rust), atomic persistence engine, autosave/recovery manager, automated persistence & recovery tests.
- **Acceptance Criteria:** Projects can be created, saved, and reopened cleanly; invalid files fail safely with clear messages; format supports future phases; automated tests verify save, validation, and recovery.

## PHASE 4 — Project Manager and Project Library
- **Status:** Implemented (Frontend Project Library, presets, real rendered thumbnails, inline rename, remove, missing-file detection, and browser/unit tests verified in AI Studio; Rust `recent.rs` unit tests pending GitHub Actions Windows runner)
- **Dependencies:** Phase 3
- **Purpose:** Manage recent projects, creation presets, renaming, project locations, thumbnails, and missing-file detection.
- **Tasks:** Recent projects registry, create-project launcher screen, open-project browser, project info inspector, real thumbnails, rename/remove from recents, missing-file detection, pre-open validation.
- **Deliverables:** Project manager view (`src/components/ProjectManagerView.tsx`), recent-projects Rust backend (`src-tauri/src/project/recent.rs`), and browser storage index (`src/services/browserStorage.ts`).
- **Acceptance Criteria:** All project library actions operate on real files; missing files handled gracefully; no fabricated sample projects presented as user files.

## PHASE 5 — Canvas Engine and Viewport Controls
- **Status:** Verified (Viewport zoom/pan/fit/100%/center, wheel zoom-around-cursor, DPR scaling, zoom-adaptive rulers, pixel grid at >=600%, exact screen-to-canvas transforms, live cursor coordinates, backdrop modes, and unit/E2E tests verified in AI Studio)
- **Dependencies:** Phase 2, Phase 3
- **Purpose:** Deliver accurate 2D viewport navigation (zoom, pan, fit, 100% actual size, centering, high-DPI rendering, and screen-to-canvas coordinate transforms).
- **Tasks:** Viewport state machine, zoom/pan controls, fit-to-view, 1:1 view, centering, pointer coordinate conversion, canvas background modes, boundary frame, DPR scaling, resource cleanup.
- **Deliverables:** Canvas viewport engine (`src/utils/viewport.ts`), stage renderer (`src/components/CanvasStage.tsx`), and coordinate transform math unit tests (`src/utils/viewport.test.ts`).
- **Acceptance Criteria:** Smooth zoom/pan navigation; exact pointer coordinate mapping across zoom/pan levels; resizing never corrupts document state.

## PHASE 6 — Core Brush and Drawing Tools
- **Status:** Verified (Brush, Pencil, Eraser, Hand tools; size, opacity, color, 8 ink swatches, stabilizer smoothing, PointerEvent pressure sensitivity, dab interpolation, Escape stroke cancellation, locked/hidden layer protection, stroke Undo/Redo, and unit/E2E tests verified in AI Studio)
- **Dependencies:** Phase 5
- **Purpose:** Implement responsive Canvas 2D raster drawing with pencil, basic brush, eraser, pressure input, smoothing, and stroke undo/redo.
- **Tasks:** Pencil, brush, eraser engines; size, opacity, color controls; PointerEvent pressure support; stroke interpolation/smoothing; tool selection & active indicator; stroke cancellation; undo/redo integration.
- **Deliverables:** Core raster drawing engine (`src/utils/drawingEngine.ts`), tool rail (`src/components/ToolRail.tsx`), Tool Inspector tab (`src/components/RightInspectorPanel.tsx`), and unit tests (`src/utils/drawingEngine.test.ts`).
- **Acceptance Criteria:** Real strokes render accurately; controls change output; drawing stays responsive; undo/redo cleanly restores canvas pixels.

## PHASE 7 — Raster Layers and Layer Management
- **Status:** Verified (Multi-layer raster CRUD: add, delete with >=1 guard, rename, duplicate, Z-order reorder up/down, visibility toggle, lock toggle, opacity slider, live miniature cel thumbnails, Z-order Canvas 2D compositor, `.mfproj` persistence, Undo/Redo, and unit/E2E tests verified in AI Studio)
- **Dependencies:** Phase 6
- **Purpose:** Multi-layer raster compositing with add, delete, rename, reorder, visibility, lock, opacity, thumbnails, persistence, and undo/redo.
- **Tasks:** Layer stack model, add/delete/rename/select/reorder, visibility & lock enforcement, layer opacity, live thumbnails, layer persistence in `.mfproj`, undo/redo.
- **Deliverables:** Layer operations module (`src/utils/layerOps.ts`), Layer Manager panel (`src/components/LeftWorkspacePanel.tsx`), Z-order Canvas 2D compositor (`src/components/CanvasStage.tsx`, `src/utils/compositor.ts`), and unit tests (`src/utils/layerOps.test.ts`).
- **Acceptance Criteria:** Layers composite in exact Z-order; locked/hidden layers prevent edits; layer stacks persist across reload.

## PHASE 8 — Frame-by-Frame Animation Engine
- **Status:** Verified (Per-frame independent cels, create blank cel with clean hold splitting, duplicate cel without clobbering, delete cel, cel hold/exposure timing +1/-1 with automatic non-overlapping shift, clear cel artwork, frame transport, `.mfproj` persistence, Undo/Redo, and unit/E2E tests verified in AI Studio)
- **Dependencies:** Phase 7
- **Purpose:** Frame and cel data model allowing independent drawings per frame and cel timing.
- **Tasks:** Frame/cel model, create/delete/duplicate/select frames, blank frames, per-frame raster storage, cel hold/exposure timing, frame navigation, persistence, undo/redo.
- **Deliverables:** Frame/cel engine (`src/utils/frameOps.ts`), interactive cel controls in `src/components/TimelineFrameworkPanel.tsx`, and unit tests (`src/utils/frameOps.test.ts`).
- **Acceptance Criteria:** Distinct frames maintain independent artwork; editing one frame never clobbers unrelated frames; frames persist cleanly.

## PHASE 9 — Professional Timeline Interface
- **Status:** Verified (Drag-to-scrub playhead on frame ruler, Shift-click frame range selection with range badge, smart flip-up right-click cel context menu including range clear/delete, synchronized layer/grid vertical scroll, timeline zoom, and timeline shortcuts `Home`/`End`/`Shift+F5` verified in AI Studio)
- **Dependencies:** Phase 8
- **Purpose:** Full interactive animation timeline synchronized with layers, frames, and cels.
- **Tasks:** Frame numbering ruler, layer tracks, cel cells, playhead scrub, horizontal/vertical scrolling, zoom, single/range frame selection, insert/delete/duplicate frames, context menus, timeline shortcuts.
- **Deliverables:** Range frame operations (`src/utils/frameOps.ts`), interactive timeline panel (`src/components/TimelineFrameworkPanel.tsx`), shortcut bindings (`src/utils/shortcuts.ts`), and unit tests (`src/utils/frameOps.test.ts`).
- **Acceptance Criteria:** Timeline mirrors and mutates real document animation data; selection stays synced with canvas.

## PHASE 10 — Onion Skinning and Playback
- **Status:** Verified (Configurable tinted previous/next onion skinning 0–3 frames with deterministic opacity falloff, active-layer-only toggle, `O` shortcut + popover; `requestAnimationFrame` delta-accumulator FPS playback engine with Play/Pause `Space`, Stop, Loop, range-bounded loop, and unit/E2E tests verified in AI Studio)
- **Dependencies:** Phase 9
- **Purpose:** Real neighbouring-frame onion skinning and accurate FPS playback engine.
- **Tasks:** Previous/next onion skin tints, opacity falloff, configurable frame range, toggle controls, play/pause/stop/loop, accurate FPS scheduler, frame stepping.
- **Deliverables:** Onion skin engine (`src/utils/onionSkin.ts`), playback clock engine (`src/utils/playback.ts`), Canvas 2D onion compositor (`src/components/CanvasStage.tsx`), Playback menu & transport controls (`src/components/TimelineFrameworkPanel.tsx`, `src/components/MenuBar.tsx`), and unit tests (`src/utils/onionSkin.test.ts`, `src/utils/playback.test.ts`).
- **Acceptance Criteria:** Onion skin renders actual adjacent frames; playback obeys project FPS without freezing UI.

## PHASE 11 — Selection and Transform Tools
- **Status:** Verified (Rectangular Marquee `M`, Freehand Lasso `L`, animated marching-ants boundary, interactive floating Transform mode `Ctrl+T` with Move, 8 Scale handles, Rotate handle, Flip H/V, Commit `Enter` / Cancel `Esc`, Delete Selected Pixels `Delete`, Select All `Ctrl+A`, Deselect `Ctrl+D`, full Undo/Redo, and unit/E2E tests verified in AI Studio)
- **Dependencies:** Phase 6, Phase 7
- **Purpose:** Pixel selection and geometric transformation (move, scale, rotate, flip) with handles and undo support.
- **Tasks:** Rectangular and freehand lasso selection, marching ants boundary, move/scale/rotate/flip transforms, transform handles, commit/cancel, undo/redo.
- **Deliverables:** Selection & transform math/pixel engine (`src/utils/selectionOps.ts`), interactive Canvas 2D selection overlay & transform gizmo (`src/components/CanvasStage.tsx`), Tool Inspector transform actions (`src/components/RightInspectorPanel.tsx`), and unit tests (`src/utils/selectionOps.test.ts`).
- **Acceptance Criteria:** Transforms alter real pixel buffers cleanly and reverse cleanly on undo.

## PHASE 12 — Colour System and Palettes
- **Status:** Verified (Interactive 2D HSV Saturation/Value picker canvas, Hue spectrum bar, synced HEX/RGB/HSV inputs, Foreground/Background dual swatches with Swap `X` & Reset `D`, Recent Colours history, validated persisted Custom Palettes CRUD, pixel-accurate Canvas Eyedropper `I`, and unit/E2E tests verified in AI Studio)
- **Dependencies:** Phase 6
- **Purpose:** Complete artist color management with HSV/RGB/Hex picker, swatches, persisted palettes, recent colors, and canvas eyedropper.
- **Tasks:** FG/BG color slots, Hex/RGB/HSV inputs, custom palette CRUD, palette persistence, recent color history, pixel-accurate eyedropper, alpha handling.
- **Deliverables:** Color space & palette persistence engine (`src/utils/colorSystem.ts`), Color Studio tab (`src/components/ColorStudioTab.tsx`), FG/BG dual swatches in `src/components/ToolRail.tsx`, pixel-accurate Eyedropper in `src/components/CanvasStage.tsx`, and unit tests (`src/utils/colorSystem.test.ts`).
- **Acceptance Criteria:** Colors synchronize across tools; palettes persist; eyedropper samples actual rendered canvas pixels.

## PHASE 13 — Advanced Brush Engine
- **Status:** Verified ($C^1$-continuous midpoint quadratic Bézier curve rendering, true-color radial Hardness/feathering `0–100%`, Dab Spacing `5–100%`, Stabilizer Smoothing, Pressure Curves `Soft`/`Linear`/`Firm`, Size & Opacity dynamics, 6 built-in + persisted custom Brush Presets, live Smooth Curve Stroke Preview canvas, and unit/E2E/visual curve tests verified in AI Studio)
- **Dependencies:** Phase 6, Phase 12
- **Purpose:** Customizable brush presets with hardness, spacing, smoothing, and pressure/velocity dynamics.
- **Tasks:** Hardness/feathering, dab spacing, stabilizer smoothing, size/opacity dynamics, pressure curves, preset manager, live stroke preview, preset persistence.
- **Deliverables:** Advanced quadratic Bézier brush engine & preset store (`src/utils/drawingEngine.ts`), live stroke preview & preset manager in `src/components/RightInspectorPanel.tsx`, smooth curve accumulator in `src/components/CanvasStage.tsx`, and unit tests (`src/utils/drawingEngine.test.ts`).
- **Acceptance Criteria:** Parameters visibly govern brush output; presets persist; non-stylus mice work gracefully.

## PHASE 14 — Smart Gap-Closing Fill, Reference Layer & Geometric Shape Tools
- **Status:** Verified (Contiguous scanline flood fill with tolerance 0–128, Gap Closing 0–24 px, Expand/Contract -3..+4 px, Reference Layer coloring, drag-to-fill, and Rect/Ellipse/Line/Polygon tools verified across raster & vector layers in AI Studio)
- **Dependencies:** Phase 7, Phase 12
- **Purpose:** Contiguous scanline flood fill with auto-gap closing, reference-layer coloring, anti-halo expand/contract, and raster geometric primitives.
- **Tasks:** Scanline flood fill with tolerance, configurable Gap Closing (0–24px), Reference Layer fill (paint Color layer using Line Art layer above), Fill Expand/Contract (±px) to prevent white edge halos, drag-to-fill multiple enclosed zones, rectangle/ellipse/line/polygon tools with live interactive preview.
- **Deliverables:** Pro flood-fill engine and geometric shape tools.
- **Acceptance Criteria:** Gap-closing and reference-layer fills color clean-up linework cleanly without locking the UI on large canvases.

## PHASE 15 — Keyframe Animation System
- **Status:** Verified (6 animatable layer transform & opacity tracks, expandable `◆ Transform Keys` timeline row with clickable diamond markers, `Motion` inspector tab, live Canvas stage + thumbnail evaluation, `.mfproj` v1 persistence, and unit/E2E tests verified in AI Studio)
- **Dependencies:** Phase 9
- **Purpose:** Property keyframe animation for position, scale, rotation, and opacity tracks.
- **Tasks:** Keyframe model, transform & opacity tracks, keyframe add/select/move/delete/duplicate, timeline diamond markers, persistence.
- **Deliverables:** Keyframe store and timeline property tracks.
- **Acceptance Criteria:** Keyframes evaluate real transform/opacity values during scrubbing and playback and persist in `.mfproj`.

## PHASE 16 — Interpolation and Easing Curves
- **Status:** Verified (`linear`, `hold`, `ease-in`, `ease-out`, `ease-in-out`, and custom `cubic-bezier(x1,y1,x2,y2)` Newton-Raphson + bisection solver, interactive SVG `EasingCurveEditor` with draggable handles, presets, live preview, and strict TS + Rust bounds validation verified in AI Studio)
- **Dependencies:** Phase 15
- **Purpose:** Smooth interpolation modes and interactive cubic-bezier easing curve editor.
- **Tasks:** Linear, hold, ease-in, ease-out, ease-in-out, custom cubic-bezier editor, easing presets, live preview, validation.
- **Deliverables:** Interpolation math engine and curve editor panel.
- **Acceptance Criteria:** Deterministic mathematical interpolation drives playback; custom curves persist.

## PHASE 17 — Vector Drawing Engine
- **Status:** Verified (Dedicated `vector` layer type, `VectorShape[]` cel model, Vector Pen (`V`) & Geometric Shape vector creation, Line Art / Color Art sub-layers, resolution-independent Canvas 2D rendering through pan/zoom/rotate/mirror + layer keyframe transforms + vector onion skinning, and `.mfproj` persistence verified in AI Studio)
- **Dependencies:** Phase 5, Phase 7
- **Purpose:** Dedicated SVG-based vector layers with editable paths, nodes, strokes, and fills.
- **Tasks:** SVG vector layer type, pen/path creation, anchor/handle node foundation, stroke/fill styling, vector selection & transforms, `.mfproj` persistence.
- **Deliverables:** SVG vector layer engine integrated over Canvas 2D stage.
- **Acceptance Criteria:** Vector objects remain resolution-independent and editable after reopening.

## PHASE 18 — Vector Editing, Intersect Eraser & SVG Asset Support
- **Status:** Verified (Bezier anchor & handle node editor (`A`), Clip Studio–style Vector Intersect Eraser (`K`) trimming overhanging strokes to exact intersection points, Z-ordering & grouping, strictly sanitized SVG import blocking XXE/DTD/scripts/event handlers, and standards-compliant SVG export verified via unit & live browser tests in AI Studio)
- **Dependencies:** Phase 17
- **Purpose:** Full vector node editing, Clip Studio–style vector intersect eraser, Line/Color Art sub-layer separation, grouping, ordering, and safe SVG import/export.
- **Tasks:** Node selection/movement, Bezier path editing, Vector Intersect Eraser (erase stroke up to intersection), Line Art / Color Art sub-layers per cel, grouping, Z-ordering, strict sanitized SVG import, standards-compliant SVG export.
- **Deliverables:** Vector editor toolset and sanitized SVG serializer/parser.
- **Acceptance Criteria:** Valid SVGs import cleanly; intersect eraser trims overhang cleanly; unsafe SVG scripts/entities are stripped/rejected.

## PHASE 19 — Scene and Composition Management
- **Status:** Not started
- **Dependencies:** Phase 9, Phase 15
- **Purpose:** Multi-scene project organization with independent durations, layer stacks, and transitions foundation.
- **Tasks:** Scene CRUD, duplicate/reorder scenes, per-scene settings & duration, scene switcher, transitions metadata, scene persistence.
- **Deliverables:** Scene manager panel and multi-scene document routing.
- **Acceptance Criteria:** Switching scenes preserves independent timelines and layers accurately.

## PHASE 20 — Multiplane 2.5D Camera and Motion Controls
- **Status:** Not started
- **Dependencies:** Phase 16, Phase 19
- **Purpose:** Animatable 2.5D multiplane camera framing (position, zoom, rotation, per-layer Z-depth parallax) synchronized with preview and export.
- **Tasks:** Camera object, pan/zoom/rotation keyframes, per-layer Z-depth parallax calculation, broadcast safe-zone camera framing overlay, camera preview mode, shake/damping presets, reset camera, animation evaluation.
- **Deliverables:** Multiplane 2.5D camera controller and viewport framing renderer.
- **Acceptance Criteria:** Camera transforms and Z-depth parallax drive actual composition rendering and match export framing.

## PHASE 21 — Masks and Clipping
- **Status:** Not started
- **Dependencies:** Phase 7, Phase 17
- **Purpose:** Non-destructive layer masks and clipping relationships with undo/redo and persistence.
- **Tasks:** Layer masks, mask editing mode, visibility toggle, clipping groups, mask transforms, accurate Canvas/SVG compositing, persistence, undo/redo.
- **Deliverables:** Masking compositor and layer mask controls.
- **Acceptance Criteria:** Masks cleanly clip rendered pixels/vectors, undo reliably, and persist.

## PHASE 22 — Blend Modes and Compositing
- **Status:** Not started
- **Dependencies:** Phase 7, Phase 21
- **Purpose:** Standard blend modes and hierarchical group compositing consistent between preview and export.
- **Tasks:** Multiply, Screen, Overlay, Darken, Lighten, Color Dodge/Burn, Difference, etc.; group isolation compositing; alpha accuracy; render pipeline tests.
- **Deliverables:** Unified compositor supporting layer and group blend modes.
- **Acceptance Criteria:** Blend modes alter real composited frames consistently across viewport and export.

## PHASE 23 — Character Components and Reusable Assets
- **Status:** Not started
- **Dependencies:** Phase 18, Phase 19
- **Purpose:** Modular character part assembly and reusable nested component library.
- **Tasks:** Character hierarchy structure, reusable component definitions & instances, pivot points, component transforms, asset library integration, persistence.
- **Deliverables:** Character component manager and instancing engine.
- **Acceptance Criteria:** Reusable components retain editable properties and survive reload.

## PHASE 24 — Character Rigging, Smart Bones & Drawing Substitutions
- **Status:** Not started
- **Dependencies:** Phase 23
- **Purpose:** Hierarchical 2D skeletal bone system with parent-child kinematics, Smart Bone pose dials, and frame-by-frame drawing substitutions (mouths/hands/eyes).
- **Tasks:** Bone data model, parent-child hierarchy, bone creation/editing/selection, bone overlay visualization, binding parts to bones, Smart Bone action dials, Drawing Substitution picker, rig persistence.
- **Deliverables:** 2D bone rigging engine, substitution picker, and skeleton overlay.
- **Acceptance Criteria:** Moving parent bones propagates transforms cleanly to bound children; substitutions swap cleanly per frame; rigs persist.

## PHASE 25 — Inverse Kinematics, Mesh & Curver Deformation
- **Status:** Not started
- **Dependencies:** Phase 24
- **Purpose:** 2D IK solver with joint constraints and interactive mesh/cage/curver deformation.
- **Tasks:** 2-bone/FABRIK IK solver, angular joint constraints, IK target handles, deformation cage/mesh and spline curver representation, keyframe integration, live preview.
- **Deliverables:** IK solver module and mesh/curver deformation renderer.
- **Acceptance Criteria:** IK targets pose limbs within joint limits predictably; mesh/curver warps persist in project files.

## PHASE 26 — Advanced Animation Editing and Motion Paths
- **Status:** Not started
- **Dependencies:** Phase 16, Phase 25
- **Purpose:** Editable motion paths, animation curve editing, clipboard copy/paste, and reusable animation presets.
- **Tasks:** Spatial motion paths, path handle editing, path-following transforms, graph editor refinements, range selection, copy/paste keyframes, animation presets.
- **Deliverables:** Spatial motion path editor and animation clipboard/presets.
- **Acceptance Criteria:** Objects follow edited motion paths accurately; all edits support undo/redo.

## PHASE 27 — Audio Import and Timeline Integration
- **Status:** Not started
- **Dependencies:** Phase 9, Phase 19
- **Purpose:** Validated local audio file import and audio track placement on the timeline.
- **Tasks:** Audio import (WAV/MP3/OGG validation), audio track model, clip placement & trimming foundation, timeline audio strip, playback mute/solo, persistence.
- **Deliverables:** Audio track engine and validated Rust/Web audio importer.
- **Acceptance Criteria:** Valid audio imports cleanly; unsupported/corrupt files return clear errors; tracks persist.

## PHASE 28 — Audio Synchronization, Scrubbing & Lip-Sync Phoneme Chart
- **Status:** Not started
- **Dependencies:** Phase 27, Phase 10
- **Purpose:** Real waveform visualization, frame-accurate audio scrubbing, and traditional Preston Blair 9-phoneme lip-sync mouth charting.
- **Tasks:** PCM waveform extraction & rendering, playback clock sync, frame-by-frame audio scrubbing, Lip-Sync phoneme chart & mouth substitution mapping, multi-clip mixing, volume/gain controls, export audio mixdown foundation.
- **Deliverables:** Waveform renderer, synchronized audio playback engine, and lip-sync chart.
- **Acceptance Criteria:** Waveforms match real audio data; seeking, audio scrubbing, and mouth charts stay frame-synchronized.

## PHASE 29 — Asset Library and Resource Management
- **Status:** Not started
- **Dependencies:** Phase 3, Phase 23, Phase 27
- **Purpose:** Unified project asset browser with previews, reference tracking, replacement, deduplication, and missing-asset recovery.
- **Tasks:** Asset browser UI, folders/organization, renaming, thumbnails, reference graph, relink/replace, hash deduplication, missing-asset warnings, unused asset cleanup.
- **Deliverables:** Asset library panel and Rust resource integrity manager.
- **Acceptance Criteria:** Assets organize and relink safely without corrupting project references.

## PHASE 30 — Import and Interchange Formats
- **Status:** Not started
- **Dependencies:** Phase 18, Phase 29
- **Purpose:** Safe import of raster images (PNG/JPEG/WebP), SVGs, and layered interchange assets.
- **Tasks:** Raster image decoder & bounds/format validation, SVG import pipeline, direct layer/stage placement, error handling for invalid/oversized files.
- **Deliverables:** Unified validated import pipeline.
- **Acceptance Criteria:** Supported formats import accurately into the document; malformed inputs fail safely.

## PHASE 31 — Sprite Sheets and Image-Sequence Export
- **Status:** Not started
- **Dependencies:** Phase 22, Phase 30
- **Purpose:** Production export of PNG frame sequences and configurable sprite sheets with progress and cancellation.
- **Tasks:** PNG sequence writer, sprite-sheet packing layout (grid/strip), frame range, padding, transparency, destination selection, progress events, cancellation.
- **Deliverables:** Rust/Canvas frame renderer and sprite-sheet exporter.
- **Acceptance Criteria:** Exported sequences and sprite sheets match frame order, resolution, and transparency accurately.

## PHASE 32 — GIF, APNG and Video Export
- **Status:** Not started
- **Dependencies:** Phase 28, Phase 31
- **Purpose:** Validated GIF, APNG, and video encoding with licensed encoders, resolution/FPS configuration, and audio muxing.
- **Tasks:** GIF encoder, APNG encoder, license-verified video encoding pipeline, FPS/resolution controls, transparency support, audio muxing, progress/cancellation, error isolation.
- **Deliverables:** Multi-format animation export dialog and Rust encoder pipeline.
- **Acceptance Criteria:** Every advertised format produces verified, playable output files with accurate timing; failures never damage project files.

## PHASE 33 — Background Processing and Performance Optimization
- **Status:** Not started
- **Dependencies:** Phase 32
- **Purpose:** Non-blocking background workers, render optimization, memory discipline, and profiled large-project responsiveness.
- **Tasks:** Rust async worker tasks for export/IO, dirty-region canvas redraws, React memoization audit, zero-copy buffer reduction, lazy asset caching, cancellation, real measured benchmarks.
- **Deliverables:** Optimized rendering/export pipelines and documented real benchmark measurements.
- **Acceptance Criteria:** Heavy operations do not block UI; resources release cleanly; all performance claims cite real measurements.

## PHASE 34 — Autosave, Crash Recovery and Project Reliability
- **Status:** Not started
- **Dependencies:** Phase 3, Phase 33
- **Purpose:** Hardened incremental autosave, rotating backups, corrupted-asset recovery, and safe shutdown.
- **Tasks:** Incremental autosave engine, backup rotation, interrupted-save recovery, schema/asset integrity scanner, graceful close guard, recovery UI, stress tests.
- **Deliverables:** Hardened recovery subsystem and fault-injection test suite.
- **Acceptance Criteria:** Simulated save failures never destroy prior valid saves; recovery restores valid work reliably.

## PHASE 35 — Professional Interface Refinement and Accessibility
- **Status:** Not started
- **Dependencies:** Phase 34
- **Purpose:** End-to-end UX polish, keyboard operability, accessible labeling, focus management, and theme contrast refinement.
- **Tasks:** Menu/toolbar/panel consistency audit, full keyboard navigation, ARIA/accessible names, focus trapping, theme WCAG AA contrast audit, preference polish.
- **Deliverables:** Accessibility-verified desktop interface across all themes.
- **Acceptance Criteria:** Core workflows operate smoothly via keyboard; all controls communicate clear states; zero misleading or unfinished controls remain.

## PHASE 36 — Comprehensive Regression Testing and Final Security Hardening
- **Status:** Not started
- **Dependencies:** Phase 35
- **Purpose:** Full frontend & Rust regression suite, security hardening audit, resource-limit testing, and dead-code cleanup.
- **Tasks:** Full frontend & Rust regression tests, persistence/drawing/timeline/animation/export/recovery tests, resource exhaustion tests, dependency/CVE audit, Tauri capabilities audit, filesystem security audit, dead-code removal.
- **Deliverables:** Passing regression suite and documented security hardening report.
- **Acceptance Criteria:** All available checks pass with real evidence; critical defects and security issues resolved or explicitly documented.

## PHASE 37 — Windows Release, Installer and Delivery
- **Status:** Not started
- **Dependencies:** Phase 36
- **Purpose:** Final Windows packaging, icons, NSIS/MSI installer configuration, GitHub Actions release build, and complete delivery documentation.
- **Tasks:** Final Windows metadata & icons, NSIS/MSI installer config, GitHub Actions release workflow, artifact generation & upload, final README, roadmap, verification report, and release notes.
- **Deliverables:** Windows executable + installer artifacts via GitHub Actions and complete release documentation.
- **Acceptance Criteria:** GitHub Actions Windows build completes cleanly; executable, installer, and reports uploaded as artifacts; manual Windows verification status reported separately.

## PHASE 38 — Traditional X-Sheet, Timing Charts & Out-of-Pegs Light Table
- **Status:** Not started
- **Dependencies:** Phase 10, Phase 15
- **Purpose:** Provide traditional vertical Exposure Sheet (X-Sheet) editing synchronized with the Dope Sheet, plus TVPaint/Toon Boom–style Out-of-Pegs ("Shift & Trace") Light Table transformations and timing chart stamps.
- **Tasks:** Dual X-Sheet / Dope Sheet switchable panel, cel exposure columns with dialogue/camera notes, Out-of-Pegs temporary onion-skin ghost translate/rotate/scale with instant peg reset, Halves/Thirds/Slow-In/Slow-Out visual timing chart annotations on Key cels.
- **Deliverables:** Synchronized X-Sheet panel, Out-of-Pegs transform controller, and timing chart overlay.
- **Acceptance Criteria:** Out-of-Pegs shifts onion reference cels cleanly without modifying stored frame pixels; X-Sheet edits sync bidirectionally with the Timeline.

## PHASE 39 — Linked Live Style Palettes & Textured Paper/Bristle Brush Engine
- **Status:** Not started
- **Dependencies:** Phase 12, Phase 13, Phase 14
- **Purpose:** Enable global non-destructive recoloring via OpenToonz/Harmony–style Linked Studio Palettes and organic TVPaint/Krita–style paper grain and dual-bristle textured brushes.
- **Tasks:** Indexed style-palette cel layer mode (changing a swatch recolors every frame automatically + Day/Night/Sunset palette swaps), procedural & tileable paper grain textures, dual-tip bristle stamps, tilt azimuth response, wet-edge smudge blending.
- **Deliverables:** Linked Style Palette engine and textured brush pipeline.
- **Acceptance Criteria:** Updating a linked swatch updates all referencing frames deterministically; paper grain and bristle brushes remain smooth at interactive framerates.

## PHASE 40 — Radial Quick Pie Menu, Workspace Presets & Pen Express Studio
- **Status:** Not started
- **Dependencies:** Phase 35
- **Purpose:** Deliver ultra-fast pen-first ergonomics with an on-canvas Radial Quick Pie Menu, task-specific workspace presets, a floating Reference Sheet window, and stylus tilt/barrel button customization.
- **Tasks:** Hold-key/right-click cursor-centered Radial Pie Menu (presets, color wheel, mirror flip, rotation reset, cel insert), switchable workspace layouts (`Rough Animation`, `Clean-Up & Ink`, `Color & Compositing`, `Storyboard`), detachable PureRef-style floating reference image viewer, Windows Ink / Wintab pressure curve calibration per tool.
- **Deliverables:** Radial Pie Menu, workspace layout preset manager, floating reference window, and stylus calibration dialog.
- **Acceptance Criteria:** Core drawing and flipping actions execute rapidly without moving the pen to panel edges; custom workspace presets persist across restarts.
