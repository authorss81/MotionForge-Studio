# Security Summary

During the Batch 2 (Phases 4–8) and Batch 3 (Windows CI Lockfile Fix + Phases 9–13) implementations and full-codebase security reviews of **MotionForge Studio**, we audited all client-side project parsing, browser persistence, file-picker ingestion, canvas pixel manipulation, persisted colour palettes, persisted custom brush presets, playback timing, Windows CI build configuration, and Rust desktop file persistence (`src-tauri/src/`). All identified security weaknesses and reliability defects were resolved and covered by automated unit and end-to-end tests.

### Safeguards Implemented & Bugs Resolved

1. **Validated Persistence for Custom Colour Palettes and Brush Presets (`src/utils/colorSystem.ts`, `src/utils/drawingEngine.ts`):**
   - **Risk found:** Phases 12 and 13 persist user-created palettes (`motionforge_color_studio_v1`) and custom brush presets (`motionforge_custom_brush_presets_v1`) in local storage. Reading unvalidated JSON directly could allow tampered storage entries with oversized arrays, invalid hex strings, unsafe identifiers, or out-of-range numeric brush parameters to crash rendering or exhaust memory.
   - **Fix applied:** Added strict schema validation, safe identifier matching (`/^[a-zA-Z0-9_-]{3,64}$/`), payload byte limits, maximum preset/palette/color count caps, hex color normalization, numeric bounds clamping, and clean default fallbacks whenever stored data is malformed.

2. **Onion-Skin Tint Validation & Playback Frame-Delta Clamping (`src/utils/onionSkin.ts`, `src/utils/playback.ts`):**
   - **Risk found:** Passing malformed tint strings to the offscreen onion-skin canvas could silently corrupt compositing, and resuming `requestAnimationFrame` after a long tab suspension without clamping the frame delta could trigger runaway frame skipping or UI freezes.
   - **Fix applied:** Enforced strict 6-digit hex validation with safe fallback tints in `clampOnionSkinSettings` and capped playback tick deltas at `MAX_PLAYBACK_DELTA_MS = 250` ms in `advancePlaybackClock`.

3. **Windows CI Cross-Platform Lockfile Integrity Guard (`package-lock.json`, `.github/workflows/windows-build.yml`):**
   - **Risk found:** Generating `package-lock.json` on Linux with an existing Linux `node_modules/` omitted optional Windows x64 native binaries (`@typescript/typescript-win32-x64`, `@rolldown/binding-win32-x64-msvc`, `@tailwindcss/oxide-win32-x64-msvc`, `lightningcss-win32-x64-msvc`), causing `tsc --noEmit` to fail on GitHub Actions `windows-latest`.
   - **Fix applied:** Regenerated `package-lock.json` cleanly in an isolated directory so all 5 Windows x64 optional packages are pinned with integrity hashes, and added a pre-install PowerShell gate in `.github/workflows/windows-build.yml` that verifies all 5 Windows native packages are present before running `npm ci`.

4. **Strict PNG-Only Validation for Embedded Cel Artwork & Thumbnails (TypeScript & Rust):**
   - **Risk found:** Embedded image data URLs in `.mfproj` files could carry `data:image/svg+xml`, `data:text/html`, or `javascript:` payloads if accepted without strict filtering.
   - **Fix applied:** Enforced `isValidPngDataUrl` (`src/utils/projectValidation.ts`) and `is_valid_png_data_url` (`src-tauri/src/project/validation.rs`) accepting exclusively `data:image/png;base64,[A-Za-z0-9+/=]+` within hard size caps (12 MB per cel, 512 KB per thumbnail).

5. **Prototype-Chain Isolation, Pre-Read File Gating, and Atomic Rust Writes:**
   - Replaced plain object dictionaries in `src/services/browserStorage.ts` with null-prototype maps (`Object.create(null)`), `hasOwn` checks, and `isSafeId` guards.
   - Added pre-read `.mfproj` extension and 50 MB size checks in `src/App.tsx` before calling `file.text()`.
   - Switched Rust preference saves (`src-tauri/src/preferences.rs`) to unique-temp-file atomic writes via `crate::project::storage::atomic_write_bytes`.
   - Fixed continuous-drawing autosave timer resets, text-input shortcut isolation (including `Space`, `M`, `L`, `I`, `X`, `D`, `O`, `Delete`), and cleaned up all unused source files (`Unused source files: NONE`).

---

## PoC Verification

Each security safeguard was verified directly against adversarial inputs using automated Node test suites (`npm test`, 47/47 passing) and static/dependency audits:

- **Tampered Local Storage Payloads (Palettes & Custom Brush Presets):**
  - *Test:* Passed invalid JSON, oversized/malicious hex colors, out-of-range brush sizes (`-50`, `9999`), invalid pressure curves, and unsafe IDs into `loadColorStudioState` (`src/utils/colorSystem.test.ts`) and `loadCustomBrushPresets` (`src/utils/drawingEngine.test.ts`).
  - *Observed Result:* Invalid entries were rejected or safely clamped to valid ranges; corrupt storage payloads cleanly fell back to defaults without throwing.
- **Invalid Onion-Skin Tints & Extreme Playback Delta Spikes:**
  - *Test:* Passed malformed tint strings (`"javascript:alert(1)"`, `"red"`) into `clampOnionSkinSettings` (`src/utils/onionSkin.test.ts`) and a 60-second stalled frame delta (`60000 ms`) into `advancePlaybackClock` (`src/utils/playback.test.ts`).
  - *Observed Result:* Invalid tints were replaced with safe default hex colors; the 60-second delta was clamped to `250 ms`, advancing strictly within safe frame bounds without freezing.
- **Unsafe SVG/HTML Data URL Rejection & Prototype-Pollution Key Blocking:**
  - *Test:* Passed `data:image/svg+xml;base64,...`, `data:text/html,...`, `__proto__`, `constructor`, and `toString` into `validateProjectDocument`, `updateCelImage`, `recordRecentProject`, `openProjectByPath`, and `restoreRecovery` (`src/utils/projectValidation.test.ts`, `src/utils/frameOps.test.ts`, `src/services/browserStorage.test.ts`).
  - *Observed Result:* All unsafe data URLs and reserved prototype keys were cleanly blocked.
- **Windows Lockfile Binary Presence, Dependency Audit & Static Scan:**
  - *Test:* Verified all 5 `win32-x64` packages in `package-lock.json`, ran `npm ci --dry-run --no-audit --no-fund`, `npm audit --audit-level=moderate`, and static grep across `src/` and `src-tauri/src/`.
  - *Observed Result:* All 5 Windows native packages present; `found 0 vulnerabilities`; zero `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `window.open`, external network `fetch`, or `unsafe` Rust blocks (`#![forbid(unsafe_code)]`).
