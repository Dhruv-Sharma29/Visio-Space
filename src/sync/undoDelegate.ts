// While a board is open, undo/redo go to its per-user Yjs UndoManager instead of
// the store's whole-board history, so Undo never reverts a collaborator's edit.
export const undoDelegate: { undo?: () => boolean; redo?: () => boolean } = {};
