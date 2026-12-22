# Direction C: bold & playful

Chosen by the owner on 2026-12-22 from three references. Reference image: `design-plans/refs/C-bold-playful.jpg` (source: `design-plans/refs/mockup.html#c`).

## Principles
- **Ink outlines + hard shadows.** Surfaces that float (cards, panels, toolbar, header, buttons, dialogs, inputs) get a 2px ink border and a hard offset shadow with no blur (`--pg-shadow-sm/md/lg`). Nothing uses soft blurred shadows, glows or gradients.
- **Bright, flat colour.** Sticky notes use the six `--pg-sticky-*` colours. The canvas is warm off-white with a dot grid. One accent (`--pg-accent`, orange) for primary actions; `--pg-highlight` (yellow) marks the active tool, selection and current state.
- **Rounded and friendly.** Radii: buttons 12, cards 14, panels 18, dialogs 22, pills 999. Font: `--font-ui` (Nunito Variable, bundled). Headings 800, labels 700, body 500–600.
- **Light chrome.** Header, toolbar, hint bar, menus and dialogs are white (`--pg-surface`) with ink text. The old dark-wood chrome and cork texture go away.
- **Motion.** Only `transform` and `box-shadow`, 120 ms ease-out. Buttons: hover lifts by `translate(-1px,-1px)` and grows the shadow one step; active presses down `translate(1px,1px)` with `--pg-shadow-sm`. Wrap motion in `@media (prefers-reduced-motion: no-preference)`.
- **Focus.** `:focus-visible { outline: 3px solid var(--pg-highlight); outline-offset: 2px; }` plus the ink border, so focus is visible on every surface.

## Tokens
Defined once in `src/styles/variables.css` under "Direction C". Use the variables; don't hard-code hex values in component CSS.

| Token | Value | Use |
|---|---|---|
| `--pg-ink` | #1d1a2f | text, borders, shadows |
| `--pg-muted` | #6a6488 | secondary text |
| `--pg-canvas` / `--pg-grid-dot` | #fff8ef / #f0dcc4 | board and dashboard background, 26px dot grid |
| `--pg-surface` / `--pg-surface-alt` | #fff / #fff3e3 | panels, dialogs / inset areas |
| `--pg-lavender` | #f3eefe | groups (clusters), segmented controls |
| `--pg-accent` (+hover, on-accent) | #ff5c39 | primary buttons, links |
| `--pg-highlight` | #ffd84d | active tool, selection, badges |
| `--pg-danger` / `--pg-success` | #e5383b / #1f9d6b | status |
| `--pg-sticky-yellow/pink/blue/green/purple/cream` | #ffe680 #ffc4d6 #bfe3ff #c9f2df #e3d4ff #fff1d6 | card colours |

## Canvas (Konva) values
Konva can't read CSS variables, so canvas code uses these literal values from the table above:
- Card: fill by colour key (cream→#fff1d6, yellow→#ffe680, pink→#ffc4d6, green→#c9f2df, blue→#bfe3ff, purple→#e3d4ff), corner radius 14, stroke #1d1a2f width 2, shadow colour #1d1a2f, offset (3,3), blur 0, opacity 1. No pins. Text font family `'Nunito Variable', Nunito, system-ui, sans-serif`, title 700 at the existing size, source tag (eyebrow) 800 uppercase, ink at 70%.
- Selected element: stroke #1d1a2f width 3 plus a #ffd84d halo (outer stroke or second rect).
- Group (cluster): fill #f3eefe, stroke #1d1a2f width 2, radius 22; label as a dark pill (#1d1a2f fill, white 800 text); vote count badge #1d1a2f with #ffd84d text.
- Vote dot: fill #ff5c39, stroke #1d1a2f width 2.
- Connector: #1d1a2f, width 2; dashed style keeps its dash.
- Canvas background: #fff8ef with #f0dcc4 dots every 26px.
