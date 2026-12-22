# Board chrome stays clear of the header and inside the screen

Written against: dce6904 (branch product-v3, uncommitted work in progress)

## Design language
- Audited surface: board screen chrome (`src/App.tsx` top bar `.canvas-top-bar`, `src/components/Canvas/CanvasToolbar.tsx` dock, `.app-hint-bar`), desktop 1024×768 and phone 375×812, guest/local board.
- Design sources: `src/styles/variables.css` (token comments: chrome = dark "wood", paper = light surfaces, brand red = primary CTA on paper, gold = chrome primary). No DESIGN.md.
- Documented decisions: dark chrome tokens for toolbar/header; responsive rules in `src/App.css` `@media (max-width: 768px)` wrap the top bar and its right cluster; horizontal toolbar docks use `max-width: calc(100vw - 24px); overflow-x: auto` (`CanvasToolbar.css:33-34`).
- Governing owners and consumers: `src/App.css` (top bar, hint bar), `src/components/Canvas/CanvasToolbar.css` + `clampToolbarPosition` in `CanvasToolbar.tsx`.
- Explicit exceptions: None documented.

## Findings
| # | Problem | Evidence | Proposed change | Scope | Confidence |
| --- | --- | --- | --- | --- | --- |
| 1 | The left/right-docked toolbar covers the "All Boards" button | Rendered at 1024×768 and 375×812: `document.elementFromPoint` on `.canvas-back-btn` returns `.toolbar-drag-handle`; label renders as "ll Boards". `clampToolbarPosition` lets a vertical toolbar start 12 px from the viewport top, while `.canvas-top-bar` is fixed at `top: 14px` (z-index 100) under the toolbar (z-index 200). | For vertical docks, clamp against the measured bottom of `.canvas-top-bar` + 12 px (and the viewport bottom − 12 px), and cap `.canvas-toolbar--left/--right` height to that space. | `CanvasToolbar.tsx`, `CanvasToolbar.css` | High |
| 2 | On phones the header's right cluster runs off-screen (Share clipped, guest badge and Sign in invisible) | Rendered 375×812. `App.css` ≤768px sets `.canvas-top-right { flex-wrap: wrap }`, but the base rule `flex-shrink: 0` keeps the cluster at content width, so the wrap never applies. | At ≤768px add `flex-shrink: 1; min-width: 0; max-width: 100%` to `.canvas-top-right` so its existing wrap rule takes effect. | `src/App.css` | High |
| 3 | On phones the keyboard hint bar overflows both screen edges | Rendered 375×812: text clipped left and right. `.app-hint-bar` has no width limit; the horizontal toolbar docks already solve the same problem with `max-width: calc(100vw - 24px); overflow-x: auto`. | Give `.app-hint-bar` `max-width: calc(100vw - 24px); overflow-x: auto; white-space: nowrap` (same pattern as `.canvas-toolbar--bottom`). | `src/App.css` | Medium |

## Improve first
Finding 1: it hides the only way back to the dashboard on every screen size, and the fix is one clamp in one function.

---

## Plan

### Evidence chain
- Surface: board screen, any board, toolbar docked left (default on screens taller than 700 px).
- Problem: see Findings 1–3.
- Owner: `src/components/Canvas/CanvasToolbar.tsx` (`clampToolbarPosition`), `src/components/Canvas/CanvasToolbar.css`, `src/App.css`.
- Uncertainty: the top bar wraps to two rows below 768 px, so its height must be measured, not hard-coded.

### Design decision
Chrome never overlaps chrome: the vertical toolbar lives below the header, and every fixed bar fits inside the viewport using the pattern the horizontal toolbar already uses.

### Reuse
- Exemplar: `.canvas-toolbar--top/--bottom` (`max-width: calc(100vw - 24px); overflow-x: auto`).
- Existing ≤768px wrap rule for `.canvas-top-right`.

### Changes
1. `CanvasToolbar.tsx` `clampToolbarPosition`
   - Change: for vertical docks, `minStart = (document.querySelector('.canvas-top-bar')?.getBoundingClientRect().bottom ?? 0) + 12`; clamp the toolbar's top edge to ≥ `minStart` and bottom edge to ≤ `innerHeight − 12`; when it can't fit, centre it in that range. Re-run on resize (already wired).
   - Preserve: drag-to-dock behaviour and saved offsets.
   - Verify: at 1024×768 and 375×812, `elementFromPoint` on `.canvas-back-btn` returns the button.
2. `CanvasToolbar.css`
   - Change: `.canvas-toolbar--left, .canvas-toolbar--right { max-height: calc(100vh - 84px) }` (header + margins) so it scrolls instead of overlapping.
3. `App.css` ≤768px: `.canvas-top-right { flex-shrink: 1; min-width: 0; max-width: 100%; }`
   - Verify: at 375 px, Share, the guest badge and Sign in are all visible.
4. `App.css` `.app-hint-bar`: `max-width: calc(100vw - 24px); overflow-x: auto; white-space: nowrap;`

### Scope
- Inherit: every board, every theme.
- Verify: toolbar docked top/bottom (unchanged), right dock, comments popover, minimap.
- Exclude: dashboard and modals (being changed by other work).

### Validation
- Product: open a board on a phone, tap All Boards, Share and Sign in.
- Interface: 1280×800, 1024×768, 768×1024, 375×812; toolbar on each dock.
- Repository: `npx tsc -b && npm run lint` → clean.

### Stop conditions
- Stop if the top bar moves into the toolbar's own container, or if docking behaviour changes elsewhere.

### Design documentation
- None.
