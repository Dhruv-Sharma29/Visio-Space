import test from 'node:test';
import assert from 'node:assert/strict';
import { placePanel } from '../src/components/Canvas/anchoredPanel.ts';

// A 1280×800 screen with a 76px header and a 76px left toolbar.
const free = { left: 76, top: 88, right: 1268, bottom: 788 };
const panel = { width: 320, height: 360 };
const inside = (p: { left: number; top: number }) =>
  p.left >= free.left && p.left + panel.width <= free.right && p.top >= free.top && p.top + panel.height <= free.bottom;

test('opens to the right of the element, top-aligned with it', () => {
  const p = placePanel({ left: 300, top: 300, right: 500, bottom: 340 }, panel, free);
  assert.deepEqual(p, { left: 516, top: 300 });
});

test('flips to the left near the right edge', () => {
  const p = placePanel({ left: 1000, top: 300, right: 1200, bottom: 340 }, panel, free);
  assert.deepEqual(p, { left: 664, top: 300 });
});

test('goes below a wide element that leaves no room at the sides', () => {
  const p = placePanel({ left: 200, top: 120, right: 1150, bottom: 200 }, panel, free);
  assert.deepEqual(p, { left: 200, top: 216 });
});

test('goes above a wide element at the bottom of the screen', () => {
  const p = placePanel({ left: 200, top: 700, right: 1150, bottom: 760 }, panel, free);
  assert.deepEqual(p, { left: 200, top: 324 });
});

test('never covers the header or toolbar, even for an element under them', () => {
  for (const anchor of [
    { left: 0, top: 0, right: 40, bottom: 20 },          // under the toolbar and header
    { left: 1240, top: 780, right: 1280, bottom: 800 },  // bottom-right corner
    { left: 300, top: 40, right: 500, bottom: 60 },      // under the header
  ]) {
    assert.ok(inside(placePanel(anchor, panel, free)), JSON.stringify(anchor));
  }
});
