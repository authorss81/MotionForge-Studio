# Security Summary

During the Phases 4–8 implementation and full-codebase security review of **MotionForge Studio**, we inspected all client-side project parsing, browser storage adapters, file-picker ingestion, canvas compositing, and Rust desktop file persistence (`src-tauri/src/`). All identified security weaknesses and reliability bugs were resolved and covered by automated unit and end-to-end tests.

### Safeguards Implemented & Bugs Resolved

1. **Strict PNG-only validation for embedded cel artwork and project thumbnails (TypeScript & Rust):**
   - **Risk found:** Phases 4 and 8 introduce embedded image data URLs for raster animation cels and recent-project thumbnails. Accepting arbitrary `data:` URLs (such as `data:image/svg+xml`, `data:text/html`, or `javascript:` payloads) from an untrusted `.mfproj` file could allow embedded script execution or spoofed image rendering.
   - **Fix applied:** Added strict `isValidPngDataUrl` (`src/utils/projectValidation.ts`) and `is_valid_png_data_url` (`src-tauri/src/project/validation.rs`) validators that exclusively accept `data:image/png;base64,[A-Za-z0-9+/=]+` strings within hard size caps (12 MB per cel, 512 KB per thumbnail). Enforced across document validation, cel updates, thumbnail decoding, and recent-project recording.

2. **Prototype-chain isolation on local saved-project and recovery dictionaries (`src/services/browserStorage.ts`):**
   - **Risk found:** Storing and looking up project paths and recovery IDs in plain JavaScript object literals (`{}`) allowed reserved property keys such as `__proto__`, `constructor`, or `toString` to collide with inherited object properties or bypass existence checks.
   - **Fix applied:** Replaced dictionary reads/writes with null-prototype maps (`Object.create(null)`), strict `Object.prototype.hasOwnProperty.call` checks, and `isSafeId` guards on recovery lookup and deletion.

3. **Pre-read file extension and size gating in browser file picker (`src/App.tsx`):**
   - **Risk found:** The Batch 1 browser file-open handler called `await file.text()` before checking the file extension or byte size, allowing an oversized or non-`.mfproj` file to exhaust browser memory prior to validation.
   - **Fix applied:** Added `.mfproj` extension verification and a 50 MB size check (`MAX_PROJECT_FILE_BYTES`) before reading any bytes from the selected `File` object.

4. **Atomic unique-temp-file preference writes in Rust (`src-tauri/src/preferences.rs`):**
   - **Risk found:** Preferences were written to a fixed `preferences.json.tmp` path before renaming, creating a potential race condition if two preference saves overlapped.
   - **Fix applied:** Routed preference saves through `crate::project::storage::atomic_write_bytes`, which writes to a unique per-operation temporary file, syncs to disk, and performs an atomic rename.

5. **Reliable periodic autosave, hex color editing, and shortcut input isolation (Batch 1 bug fixes):**
   - Fixed the periodic autosave timer in `src/App.tsx` using refs (`projectRef`, `projectPathRef`) so active continuous drawing never resets the autosave countdown.
   - Fixed `src/components/RightInspectorPanel.tsx` so editing the canvas background hex color and project name uses validated local draft state instead of blocking partial typing or committing blank invalid names.
   - Guarded single-key tool/timeline shortcuts (`B`, `P`, `E`, `H`, `[`, `]`, `,`, `.`, `F5`, `F7`) while typing in text inputs or when modal dialogs are open.
   - Removed unused dead code (`ProjectSummary` struct and `summarize_project` IPC command) from the Rust backend.

---

## PoC Verification

Each security safeguard was verified directly against adversarial inputs using automated Node test suites (`npm test`) and headless Chromium verification:

- **Unsafe SVG/HTML Data URL Rejection (Cel & Thumbnail):**
  - *Test:* Passed `data:image/svg+xml;base64,...` and `data:text/html,...` into `validateProjectDocument`, `updateCelImage`, and `recordRecentProject` (`src/utils/projectValidation.test.ts`, `src/utils/frameOps.test.ts`, `src/services/browserStorage.test.ts`).
  - *Observed Result:* Document validation rejected the `.mfproj` payload with a clear error; `updateCelImage` threw a refusal error; `recordRecentProject` stripped the unsafe thumbnail to `null`. Matching Rust unit tests (`validates_embedded_png_data_urls_strictly`, `tracks_renames_and_sanitizes_recent_projects`) are added in `src-tauri/src/project/{validation.rs,recent.rs}` for Windows CI execution.
- **Prototype-Pollution Key Blocking (`__proto__`, `constructor`, `toString`):**
  - *Test:* Invoked `openProjectByPath('toString')`, `openProjectByPath('__proto__')`, `restoreRecovery('constructor')`, and `restoreRecovery('__proto__')` in `src/services/browserStorage.test.ts`.
  - *Observed Result:* All four calls were rejected cleanly without returning inherited properties or throwing unhandled runtime errors.
- **Dependency & Static Audit:**
  - *Test:* Ran `npm audit --audit-level=moderate` and static grep across `src/` and `src-tauri/src/`.
  - *Observed Result:* `found 0 vulnerabilities`; zero `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `unsafe` Rust blocks (`#![forbid(unsafe_code)]`).
