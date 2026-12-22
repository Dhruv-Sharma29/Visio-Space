import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { Viewport } from '../../types/board';

export interface Box { left: number; top: number; right: number; bottom: number }

const GAP = 16;
const MARGIN = 12;
/** Below this width the editor becomes a bottom sheet instead of a popover. */
const SHEET_BELOW = 520;

/**
 * Where an editor panel goes next to an element on screen: to its right, else
 * its left, else below, else above; always inside `bounds` (the screen minus
 * header and toolbar). Coordinates are screen pixels.
 */
export function placePanel(anchor: Box, panel: { width: number; height: number }, bounds: Box): { left: number; top: number } {
  const fitsX = (left: number) => left >= bounds.left && left + panel.width <= bounds.right;
  const fitsY = (top: number) => top >= bounds.top && top + panel.height <= bounds.bottom;
  const clampX = (left: number) => Math.max(bounds.left, Math.min(left, bounds.right - panel.width));
  const clampY = (top: number) => Math.max(bounds.top, Math.min(top, bounds.bottom - panel.height));

  const besideTop = clampY(anchor.top);
  const right = anchor.right + GAP;
  if (fitsX(right)) return { left: right, top: besideTop };
  const left = anchor.left - GAP - panel.width;
  if (fitsX(left)) return { left, top: besideTop };

  const alignedLeft = clampX(anchor.left);
  const below = anchor.bottom + GAP;
  if (fitsY(below)) return { left: alignedLeft, top: below };
  const above = anchor.top - GAP - panel.height;
  if (fitsY(above)) return { left: alignedLeft, top: above };

  // No free side: overlap the element rather than leave the screen.
  return { left: clampX(right), top: besideTop };
}

/** The screen minus the board header and the docked toolbar. */
function freeArea(): Box {
  const box: Box = { left: MARGIN, top: MARGIN, right: window.innerWidth - MARGIN, bottom: window.innerHeight - MARGIN };
  const header = document.querySelector('.canvas-top-bar')?.getBoundingClientRect();
  if (header) box.top = Math.max(box.top, header.bottom + MARGIN);
  const toolbar = document.querySelector('.canvas-toolbar');
  const t = toolbar?.getBoundingClientRect();
  if (toolbar && t) {
    if (toolbar.classList.contains('canvas-toolbar--left')) box.left = Math.max(box.left, t.right + MARGIN);
    else if (toolbar.classList.contains('canvas-toolbar--right')) box.right = Math.min(box.right, t.left - MARGIN);
    else if (toolbar.classList.contains('canvas-toolbar--bottom')) box.bottom = Math.min(box.bottom, t.top - MARGIN);
    else if (toolbar.classList.contains('canvas-toolbar--top')) box.top = Math.max(box.top, t.bottom + MARGIN);
  }
  return box;
}

/**
 * Positions an editor panel next to a canvas element (canvas coordinates),
 * re-placing it when the element, the view or the window changes. On phones it
 * returns the `is-sheet` class instead: a bottom sheet is easier to reach and
 * leaves room for the keyboard.
 */
export function useAnchoredPanel(
  rect: { x: number; y: number; width: number; height: number } | null,
  viewport: Viewport,
) {
  const ref = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<{ style: CSSProperties; sheet: boolean } | null>(null);
  const key = rect ? [rect.x, rect.y, rect.width, rect.height, viewport.x, viewport.y, viewport.scale].join(',') : '';

  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel || !rect) return;
    const place = () => {
      if (window.innerWidth < SHEET_BELOW) {
        setPlacement({ style: {}, sheet: true });
        return;
      }
      const s = viewport.scale;
      const anchor = {
        left: rect.x * s + viewport.x,
        top: rect.y * s + viewport.y,
        right: (rect.x + rect.width) * s + viewport.x,
        bottom: (rect.y + rect.height) * s + viewport.y,
      };
      const bounds = freeArea();
      const { left, top } = placePanel(anchor, { width: panel.offsetWidth, height: panel.offsetHeight }, bounds);
      // A panel taller than the free area scrolls instead of leaving the screen.
      setPlacement({ style: { left, top, maxHeight: bounds.bottom - top, overflowY: 'auto' }, sheet: false });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
    // `key` captures every input to the placement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Before the first measurement, lay the panel out invisibly so it can be measured.
  const style: CSSProperties = placement?.style ?? { left: 0, top: 0, visibility: 'hidden' };
  return { ref, style, sheetClass: placement?.sheet ? ' is-sheet' : '' };
}
