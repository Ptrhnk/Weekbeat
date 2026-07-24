import { create } from 'zustand'

type Editing =
  | { kind: 'none' }
  | { kind: 'template'; templateId: string }
  | { kind: 'new-template' }
  | { kind: 'instance'; instanceId: string }
  | { kind: 'slot'; weekday: number; startMin: number }
  | { kind: 'routine-settings' }

type UiState = {
  editing: Editing
  selection: string[]
  /** The instance currently being dragged, so the grid can dim the rest of a moving group. */
  draggingId: string | null
  open: (editing: Editing) => void
  close: () => void
  toggleSelect: (id: string) => void
  clearSelection: () => void
  setDraggingId: (id: string | null) => void
}

export const useUi = create<UiState>((set) => ({
  editing: { kind: 'none' },
  selection: [],
  draggingId: null,
  // Opening an editor is a single-item interaction; drop any group selection.
  open: (editing) => set({ editing, selection: [] }),
  close: () => set({ editing: { kind: 'none' } }),
  toggleSelect: (id) =>
    set((s) => ({
      selection: s.selection.includes(id)
        ? s.selection.filter((x) => x !== id)
        : [...s.selection, id],
    })),
  clearSelection: () => set({ selection: [] }),
  setDraggingId: (id) => set({ draggingId: id }),
}))
