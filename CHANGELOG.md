# Changelog

No published releases yet. Package version 0.1.0 is a development version.

## Unreleased

### Release preparation

- Standardize the SDK package name as `calamus`; add the MIT license and author Kyrie Lin.
- Add `pnpm verify:v1` as the shared local and CI acceptance command, requiring the license in the packed artifact.
- Freeze the 0.1.0 scope and document remaining acceptance gates in `docs/V1_RELEASE.md`.

### Web

- Group drawing and shape controls into compact icon toolbars; add consistent hover/focus tooltips, selection action icons and larger mobile targets.

- Preview validated backup counts before restoring, cancel without writes, retry failures and clear the search after successful restoration.

- Wait for IndexedDB transaction abort before reporting failed writes or closing the connection, retaining synchronous write errors through rollback.

- Validate exported backup metadata and canvas dimensions with the same rules used during restore, preventing incompatible backup files.

- Export a versioned JSON library backup including deleted drawings and the latest current canvas; invalid entries abort the export with a named error. Restore backups as new copies through one storage transaction, preserving deleted status without replacing existing drawings. Backups are limited to 50 MB and 1000 drawings.

- Add a Constrain shapes toggle for drawing squares, circles and snapped lines without a keyboard; each gesture snapshots the toggle state.

- Hold Shift to draw squares, circles or lines snapped to 45° increments; modifier changes refresh the preview without pointer movement.

- Shape gestures snapshot their starting settings and document revision, rejecting stale or repeated completion and clearing active state before generation errors.

- Add line, rectangle and ellipse drawing tools with geometry previews, one-stroke commits, undo support and interruption cleanup.

- Retained selections are tied to the exact committed document revision, preventing stale indices from carrying into later edits.

- Duplicate selected strokes as an offset group and select the new copies for further editing.

- Delete selected strokes through the selection toolbar or Delete/Backspace while the selection surface is focused; group deletion is undoable.

- Successful pointer moves retain the selected stroke group for further adjustments; undo still clears the selection.

- Drag empty paper to select strokes fully enclosed by a rectangle. Shift or multiple-selection mode adds enclosed strokes to the existing selection.

- Add Select all, Clear selection and a modifier-free multiple-selection toggle outside the paper, plus Ctrl/Cmd+A when the selection surface is focused.

- Shift-click toggles multiple strokes; dragging a selected stroke or nudging with arrow keys moves the group as one undoable edit.

- Selection arrow keys no longer scroll during pointer dragging; losing selection focus cancels the uncommitted drag preview while preserving normal Tab navigation.

- Selection announcements now follow the live selection state, clearing stale selected-stroke messages after undo or deselection.

- Focused stroke selection supports Enter/Shift+Enter to cycle strokes and arrow keys to move by one logical unit (ten with Shift), preserving selection after nudges and ignoring key repeat.

- Stroke dragging ignores cancellation from unrelated pointers, discards invalid coordinate mappings, and clears busy state when pointer capture fails.

- Add single-stroke selection and drag previews, committing movement as one undoable edit on release. Escape or interrupted pointer gestures discard the preview.

- Export buttons have explicit accessible labels identifying PNG, SVG and JSON formats.

- PNG progress and result messages identify the original export filename, retaining task identity when the active drawing changes or another export is attempted.

- PNG export shows progress state and lets users cancel the pending download. Encoding finishes in the background before another PNG export can start.

- PNG exports reject overlapping requests and ignore late results after unmount; all export formats release download object URLs even when triggering the download fails.

- Viewport gesture state clears on global pointer release/cancellation, visibility loss, replay startup and document changes, releasing pan capture and restoring tool availability.

- Replay disables drawing tool selection and treats canvas clicks as focus actions instead of ignored drawing gestures; stopping restores the tools while hand navigation remains available.

- During replay, Space pauses/resumes and Escape stops when the canvas viewport has focus; other controls retain their native keyboard behavior.

- Active replay controls remain beside the canvas, with pause/resume and stop actions, compact settings controls and focus restoration when playback ends.

- Drawing sort preference is saved locally with safe defaults for older settings and a session-only warning when storage fails.

- Drawing cards place the current-document badge below the name to improve long-name wrapping on narrow screens.

- Drawing library defaults to recently modified order and offers natural name sorting alongside search, without changing the active document.

- Drawing library search supports normalized name matching, result counts, empty states and clearing without changing the active drawing.

- Held shortcuts suppress browser defaults without repeating exports or drawing commands.

- Ctrl/Cmd+S exports a named JSON backup from the drawing workspace; shortcut handling respects consumed events, composition, editable controls and dialogs.

- PNG, SVG and JSON downloads use the current drawing name with portable filename sanitization, Unicode support and a bounded UTF-8 length. PNG captures the name before asynchronous rendering.

### SDK

- Add `createShapeStroke` for line, rectangle and polygon-approximated ellipse outlines compatible with existing stroke documents and exports.

- Reject stroke duplication that exceeds document budgets before copying point data, avoiding unnecessary allocations on failed requests.

- Add `Calamus.duplicateStrokes(indices, dx, dy)` for validated, undoable group duplication in document order.

- Add `Calamus.removeStrokes(indices)` with atomic index validation and a single undo entry for grouped deletion.

- Add `Calamus.moveStrokes(indices, dx, dy)` for atomic, undoable translation of committed strokes with validated coordinates and preserved pressure/timing.

- PNG encoding rejects after a 30-second wait, ignores late callbacks and clears temporary canvas dimensions on success or failure. The timeout does not interrupt synchronous rendering or browser-internal encoding.

- Document edits prevent idle callbacks from restarting an obsolete replay and yield to disposal or a newer edit performed by the callback.

- Restarting playback respects disposal or a newer play request made inside the idle callback, avoiding stale frame scheduling and overwritten playback settings.

- Playback reuses completed-stroke geometry within a session-wide 100,000-vertex budget; partial and oversized strokes retain the existing renderer.

- Indexed replay compares sample boundaries on the cumulative timeline to prevent subtractive floating-point rounding from omitting fractional-time samples at their boundary.

- Playback sessions index stroke end times to locate completed and active strokes without rescanning completed timestamps on each frame.

- Replay computes total duration once per playback session instead of scanning every stroke on each animation frame.

- Replay uses binary search to locate visible samples in partial strokes, avoiding full scans of unrevealed samples while retaining timestamp boundary behavior.

- Active translucent strokes reuse a bounded incremental Path2D while retaining one nonzero fill per frame; unsupported environments and oversized geometry fall back to the existing renderer. Browser pixel/performance acceptance remains pending.

- TypeScript Canvas 2D engine with adaptive smoothing, radius following, pressure and velocity width.
- Whole-stroke erasing, undo/redo, replay, and PNG/SVG/JSON export.
- Versioned JSON validation and content-cropped image export.
- Incremental sample processing, bounded geometry caches, streaming fallback and opaque raster-prefix rendering.
- ESM declarations, standalone UMD (`CalamusSDK`) and isolated tarball consumer checks; no runtime dependencies.

### Fixed

- The vanilla and classic-script examples preserve explicitly destroyed instances across back/forward cache restores; only instances active before navigation resume automatically.

- Corrected the Calamus wordmark and centered Stroke lab in the viewport, with a persistent icon close button, scrollable content, and reduced-motion-aware enter/exit transitions.

- Live drawing now enforces document stroke/point capacity and reports rejected gestures via `onInputLimit`. Existing drawings and history survive overflow; erasing remains available and retains only its latest sweep endpoint. Playground and vanilla example show capacity feedback.

- Invalid pointer samples and zero-sized canvas bounds no longer enter committed strokes. Invalid in-progress input cancels the gesture (including provisional erasures); regressing event timestamps are normalized to preserve document ordering.

- Engine destruction now completes resource cleanup before notifying host replay callbacks, so a callback exception cannot interrupt teardown. Repeated/reentrant destruction is inert and committed raster backing storage is released.

### Changed

- Live brush configuration now uses the same validation as imported documents: hexadecimal colors only, width 0.01–4096, follow radius 0–4096 and boolean velocity width. Previously accepted out-of-contract settings now throw without replacing the brush. Logical canvas dimensions are restricted to 1–32768.
- Updating a brush after destroying its engine now throws.

### Playground and examples

- Tailwind-based studio interface with a compact icon toolbar, document header, export menu, brush preview, collapsible controls and coordinated light/dark styling. Browser visual acceptance remains pending.

- Local drawing library, recoverable deletion, zoom/pan, themes and brush presets.
- Stroke parameter lab and reproducible performance reports.
- Plain JavaScript example with export and engine lifecycle controls.

### Developer experience

- pnpm workspace, build/test CI, package-size reports and actual package consumer verification.
- Bilingual overview, API/data-format/architecture documentation and contribution templates.
- Packed-file allowlist checks reject unexpected archive contents before consumer installation.

### Known gaps

- Browser regression for recent rendering changes, real touch/stylus and cross-browser acceptance remain incomplete.
- Transparent dense paths may still be expensive.
- Worker flood fill is not implemented; UMD browser rendering acceptance remains pending.
- Package identity, license, publishing and public deployment remain pending.
