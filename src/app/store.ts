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
  /** The last individually-clicked instance, the anchor for a shift range-select. */
  anchorId: string | null
  /** The instance currently being dragged, so the grid can dim the rest of a moving group. */
  draggingId: string | null
  /** Where the user has dragged the floating panel; shared so it survives close/open. */
  panelOffset: { x: number; y: number }
  open: (editing: Editing) => void
  close: () => void
  setSelection: (ids: string[]) => void
  setAnchor: (id: string | null) => void
  clearSelection: () => void
  setDraggingId: (id: string | null) => void
  setPanelOffset: (offset: { x: number; y: number }) => void
}

export const useUi = create<UiState>((set) => ({
  editing: { kind: 'none' },
  selection: [],
  anchorId: null,
  draggingId: null,
  panelOffset: { x: 0, y: 0 },
  // Opening an editor is a single-item interaction; drop any group selection.
  open: (editing) => set({ editing, selection: [], anchorId: null }),
  close: () => set({ editing: { kind: 'none' } }),
  setSelection: (ids) => set({ selection: ids }),
  setAnchor: (id) => set({ anchorId: id }),
  clearSelection: () => set({ selection: [], anchorId: null }),
  setDraggingId: (id) => set({ draggingId: id }),
  setPanelOffset: (offset) => set({ panelOffset: offset }),
}))
