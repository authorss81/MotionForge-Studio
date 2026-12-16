# Security Summary

**Reviewed Files**: 22  
**Issues Resolved**: 4

During the Batch 4 (Phases 14–18) implementation and full-codebase security review of **MotionForge Studio**, we audited the smart flood-fill & geometric shape engine, layer keyframe & cubic-bezier easing pipeline, resolution-independent vector engine, SVG import parser / SVG export serializer, TypeScript & Rust `.mfproj` schema validators, and Windows CI workflow configuration. All identified weaknesses and edge-case bugs were fixed and verified with automated tests.

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Vector & Easing Schema Validation | `src/utils/projectValidation.ts` / `src-tauri/src/project/validation.rs` | 151 / 23 | Easing strings like `cubic-bezier(...)` only checked format or length, and imported/saved `vectorShapes` could contain invalid `kind`/`subLayer` values or malformed colors. | Medium | Fixed | Enforced `cubic-bezier(x1,y1,x2,y2)` coordinate bounds (`x1,x2 ∈ [0,1]`, `y1,y2 ∈ [-2,3]`), finite coordinates, and strict vector `kind`, `subLayer`, hex color, stroke width, and opacity bounds in both TypeScript and Rust. |
| Untrusted SVG File Ingestion | `src/utils/vectorEngine.ts` / `src/App.tsx` | 290 / 795 | Importing external `.svg` files requires parsing arbitrary XML markup, which can carry scripts, event attributes, DTD entity declarations, `<foreignObject>`, or oversized payloads. | High | Fixed | Enforced a 2 MB byte cap, rejected `<!DOCTYPE` / `<!ENTITY` declarations, parsed via sandboxed `DOMParser` (`image/svg+xml`), allowed only safe geometry tags (`path`, `rect`, `circle`, `ellipse`, `line`, `polygon`, `polyline`, `g`), and stripped all script/event/external-reference elements. |
| Tool-Specific Layer Routing | `src/utils/layerOps.ts` | 17 | Geometric Shape (`shape`) was initially gated out of vector layers, preventing clean shape primitives directly inside vector animation layers. | Low | Fixed | Allowed Geometric Shape creation on both raster and vector layers (`canDrawOnLayer`), committing true editable `VectorShape` primitives on vector layers and antialiased primitives on raster layers. |
| Flood-Fill Parameter & Preview Cancellation | `src/components/CanvasStage.tsx` | 612 / 1464 | Drag-to-fill option packing needed consistent parameter alignment and `Escape` needed to cancel in-progress shape or vector pen previews cleanly; vector onion-skin frames also skipped ghost rendering. | Low | Fixed | Aligned `floodFillRgbaBuffer` options across click and drag handlers, wired `Escape` to cancel active shape/pen previews, and extended onion-skin rendering to support vector cels and layer keyframe transforms. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Validated Storage & Presets | `src/utils/colorSystem.ts`, `src/utils/drawingEngine.ts` | Strict JSON schema validation, `/^[a-zA-Z0-9_-]{3,64}$/` ID filtering, payload size limits, color normalization, and safe default fallbacks. |
| Onion-Skin & Playback Safety | `src/utils/onionSkin.ts`, `src/utils/playback.ts` | Strict 6-digit hex tint validation and 250 ms frame-delta clamping prevent runaway loops after tab suspension. |
| Windows CI Lockfile Integrity | `package-lock.json`, `.github/scripts/verify-win-deps.mjs` | All 5 Windows x64 optional native binaries are pinned with integrity hashes and verified pre-install in `.github/workflows/windows-build.yml`. |
| PNG-Only Cel & Thumbnail Data | `src/utils/projectValidation.ts`, `src-tauri/src/project/validation.rs` | Accepts exclusively `data:image/png;base64,[A-Za-z0-9+/=]+` within size caps (12 MB per cel, 512 KB per thumbnail). |
| Prototype Isolation & Atomic Writes | `src/services/browserStorage.ts`, `src-tauri/src/project/storage.rs` | Null-prototype dictionaries block `__proto__` / `constructor` keys; Rust writes to unique temp files, fsyncs, and atomically renames. |
| Safe DOM & Export Rendering | `src/`, `src/utils/vectorEngine.ts` | Zero `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `new Function`; SVG export escapes all attribute values cleanly. |

---

## PoC Verification

### Untrusted SVG Payload Rejection & Sanitization
#### Summary
| Field | Value |
|---|---|
| Issue Type | Malicious / Script-Bearing SVG Import |
| Impact | High |
| Affected File | `src/utils/vectorEngine.ts:290` |
| Test Scenario | Imported `<svg><script>alert(1)</script><rect x="0" y="0" width="10" height="10" onclick="alert(2)"/></svg>` and `<!DOCTYPE svg [<!ENTITY xxe ...>]><svg/>` |

#### How It Was Fixed
`importSafeSvgToShapes` verifies size (`<= 2 MB`), rejects DTD/entity declarations before parsing, parses XML in an isolated `DOMParser` context, rejects/ignores disallowed elements (`<script>`, `<foreignObject>`, `<iframe>`, `<use>`), and extracts strictly numeric geometric coordinates and normalized `#RRGGBB` colors without ever attaching imported DOM nodes to the live document.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | SVG text arrives via file input (`src/App.tsx`) or directly into `importSafeSvgToShapes` (`src/utils/vectorEngine.ts`). | Input enters SVG import gate |
| 2 | Byte size (`<= 2 MB`), DTD/entity regex, and active tag blocklist (`<script>`, `<foreignObject>`, `on*=`, `javascript:`) execute before geometry extraction (`src/utils/vectorEngine.ts:298-330`). | Unsafe payload rejected cleanly |
| 3 | Final result | **Handled Safely** — Error surfaced via `ErrorDialog`; zero script execution |

#### Conclusion
**Fix Verified** — Both automated unit tests (`src/utils/vectorEngine.test.ts`) and live browser import verification confirm unsafe SVGs are blocked cleanly without executing scripts or modifying canvas state.

### Out-of-Bounds Cubic-Bezier & Vector Shape Validation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Malformed Project Schema Values |
| Impact | Medium |
| Affected File | `src/utils/projectValidation.ts:151` & `src-tauri/src/project/validation.rs:23` |
| Test Scenario | Submitted `cubic-bezier(1.5, 0.1, 0.25, 1.0)`, `easing: "javascript:alert(1)"`, and vector shapes with invalid `strokeColor` into TypeScript and Rust validators |

#### How It Was Fixed
Both validators parse `cubic-bezier(...)` parameters as finite numbers with `x1, x2 ∈ [0, 1]` and `y1, y2 ∈ [-2, 3]` and validate `vectorShapes` enum variants, finite node/handle coordinates, hex colors, and bounds before saving or loading `.mfproj` documents.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Project document is passed to `validateProjectDocument` / `validate_project`. | Validation begins |
| 2 | `isValidEasing` / `is_valid_easing` and vector shape checks inspect all keyframe tracks and cel vector arrays. | Out-of-range `x1 = 1.5` and malformed color rejected |
| 3 | Final result | **Handled Safely** — Document rejected with structured validation error |

#### Conclusion
**Fix Verified** — Both TypeScript (`src/utils/projectValidation.test.ts`) and Rust (`src-tauri/src/project/validation.rs`) unit tests reject malformed easing curves and vector shapes consistently.

### Automated Suite, Lockfile & Dependency Audit Summary
- **`npm test`:** 65/65 unit tests passed across 12 test suites (`fillAndShapeEngine.test.ts`, `keyframeEngine.test.ts`, `vectorEngine.test.ts`, `projectValidation.test.ts`, `drawingEngine.test.ts`, `frameOps.test.ts`, `layerOps.test.ts`, `selectionOps.test.ts`, `colorSystem.test.ts`, `onionSkin.test.ts`, `playback.test.ts`, `browserStorage.test.ts`).
- **`npm run typecheck` & `npx tsc --noEmit --noUnusedLocals --noUnusedParameters`:** 0 errors.
- **`npm audit --audit-level=high`:** `found 0 vulnerabilities`.
- **`node .github/scripts/verify-win-deps.mjs --mode=lockfile`:** All 5 Windows x64 native packages verified present.
