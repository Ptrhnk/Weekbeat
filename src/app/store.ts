import { create } from 'zustand'

export type Editing =
  | { kind: 'none' }
  | { kind: 'template'; templateId: string }
  /**
   * `at` targets an empty grid slot: on create, the activity is also placed
   * there. `name` seeds the field, carrying over what was typed into the
   * suggester before it turned out to name nothing yet.
   */
  | { kind: 'new-template'; at?: { weekday: number; startMin: number }; name?: string }
  | { kind: 'instance'; instanceId: string }
  | { kind: 'batch' }
  /** The activity suggester, aimed at an empty slot the user clicked. */
  | { kind: 'slot'; weekday: number; startMin: number }
  | { kind: 'routine-settings' }
  | { kind: 'new-routine' }
  | { kind: 'routine-overview' }
  | { kind: 'about'; tab?: 'about' | 'shortcuts' }

/** The empty-slot target while the New Activity modal is open, so the grid can
 *  outline it and grow the outline as the modal's duration changes. */
export type PendingPlacement = { weekday: number; startMin: number; durationMin: number }

/** One thing a toast can offer to do — undoing what it is reporting. */
export type ToastAction = {
  label: string
  run: () => void | Promise<void>
  /** The history step it undoes. The toast closes once that step is no longer the latest. */
  stepId?: number
}

/** Where a dropped instance is expected to land, so the draw can retire itself. */
export type DragTargets = Record<string, { weekday: number; startMin: number }>

/**
 * Which instances a drag is carrying, and how far — in whole days and minutes.
 *
 * Set from the moment a block is picked up, at 0/0 too: without `settling` it
 * means "being dragged". The blocks then stay where they are stored and follow
 * the pointer by a CSS offset (`--drag-x`, `--drag-y` on the grid); the shift
 * only says where they would land, for their time lines and for the drop.
 *
 * `copy` is set while Option (Alt) is held, and follows the key mid-drag: the
 * originals stay put and stand-ins travel in their place.
 *
 * `settling` holds the window between letting go and the stored rows catching
 * up. The shift stays drawn through it: dropping it the moment the write
 * resolved put the block back where it started for the frame or two before the
 * live query delivered its new home, which read as a blink backwards.
 *
 * It carries the positions it is waiting for rather than a flag, because the
 * live query can emit either side of the write's own promise. Waiting for "the
 * next update" therefore misses as often as it hits, and a missed one leaves
 * the shift drawn on top of rows that already moved — the same offset applied
 * twice.
 */
export type DragShift = {
  ids: string[]
  dWeekday: number
  dStart: number
  copy?: boolean
  settling?: DragTargets
  /** A released copy: the blocks on the board at the drop, so the new copies can be told apart. */
  known?: string[]
}

/**
 * Runs a change of what is being edited, given the before and after. The
 * motion code registers one that morphs a panel out of its block and back;
 * the store stays free of the DOM, and without one the change applies at once.
 * The handler may apply later (inside a View Transition), so a caller must not
 * read `editing` back straight after `open` or `close`.
 */
export type EditingTransition = (from: Editing, to: Editing, apply: () => void) => void

let editingTransition: EditingTransition | null = null

export function setEditingTransition(fn: EditingTransition | null): void {
  editingTransition = fn
}

/** `id` rises on every call so re-showing the same message restarts its timer. */
export type Toast = { id: number; message: string; action?: ToastAction }

type UiState = {
  editing: Editing
  pendingPlacement: PendingPlacement | null
  selection: string[]
  /** The last individually-clicked instance, the anchor for a shift range-select. */
  anchorId: string | null
  /** Selected palette activities, and the anchor for their shift range. */
  templateSelection: string[]
  templateAnchorId: string | null
  /**
   * The move a drag is currently proposing, as a delta. The grid draws its
   * blocks shifted by it, so a drag moves the real block exactly as the arrow
   * keys do rather than floating a copy over a landing outline.
   */
  dragShift: DragShift | null
  /** Where the user has dragged the floating panel; shared so it survives close/open. */
  panelOffset: { x: number; y: number }
  /**
   * A block's panel is in its full-screen look (larger view or activity
   * settings). The week is hidden behind it, so the keys that move, copy and
   * delete blocks are off, and work on the panel's text instead.
   */
  panelModal: boolean
  setPanelModal: (modal: boolean) => void
  toast: Toast | null
  /**
   * `anchor` sets the shift-click anchor in the same update as the open: a
   * panel's open can land a frame later (in its view transition), and an anchor
   * set separately straight after would be wiped by it.
   */
  open: (editing: Editing, opts?: { anchor?: string }) => void
  close: () => void
  setPendingPlacement: (placement: PendingPlacement | null) => void
  setSelection: (ids: string[]) => void
  setAnchor: (id: string | null) => void
  clearSelection: () => void
  setTemplateSelection: (ids: string[]) => void
  setTemplateAnchor: (id: string | null) => void
  clearTemplateSelection: () => void
  setDragShift: (shift: DragShift | null) => void
  /** Keep the shift drawn until the stored rows reach these positions. */
  settleDragShift: (targets: DragTargets, known?: string[]) => void
  setPanelOffset: (offset: { x: number; y: number }) => void
  showToast: (message: string, action?: ToastAction) => void
  dismissToast: () => void
  /** Reloads into a deployed version that is waiting; null while there is none. */
  updateReady: (() => void) | null
  setUpdateReady: (reload: (() => void) | null) => void
}

export const useUi = create<UiState>((set, get) => {
  // A change handed to a transition may apply a frame later. A second change
  // asked for in the meantime lands the waiting one first, so changes apply in
  // the order they were asked for and each sees the one before it. The waiting
  // one runs at most once; the transition's own late call is then spent.
  let waiting: (() => void) | null = null
  const transition = (to: Editing, apply: () => void) => {
    waiting?.()
    if (!editingTransition) {
      apply()
      return
    }
    let done = false
    const once = () => {
      if (done) return
      done = true
      if (waiting === once) waiting = null
      apply()
    }
    waiting = once
    editingTransition(get().editing, to, once)
  }
  return {
  editing: { kind: 'none' },
  pendingPlacement: null,
  selection: [],
  anchorId: null,
  templateSelection: [],
  templateAnchorId: null,
  dragShift: null,
  panelOffset: { x: 0, y: 0 },
  panelModal: false,
  setPanelModal: (panelModal) => set({ panelModal }),
  toast: null,
  // Opening an editor is a single-item interaction, so it drops any group
  // selection — except the batch panel, which edits that very selection.
  open: (editing, opts) => transition(editing, () => set((s) => ({
    editing,
    selection: editing.kind === 'batch' ? s.selection : [],
    anchorId: opts?.anchor ?? (editing.kind === 'batch' ? s.anchorId : null),
    pendingPlacement: null,
  }))),
  close: () => transition({ kind: 'none' }, () => set({ editing: { kind: 'none' }, pendingPlacement: null })),
  setPendingPlacement: (pendingPlacement) => set({ pendingPlacement }),
  setSelection: (ids) => set({ selection: ids }),
  setAnchor: (id) => set({ anchorId: id }),
  setTemplateSelection: (ids) => set({ templateSelection: ids }),
  setTemplateAnchor: (id) => set({ templateAnchorId: id }),
  clearTemplateSelection: () => set({ templateSelection: [], templateAnchorId: null }),
  // Clearing the selection also closes the batch panel, which has nothing left to edit.
  clearSelection: () => set((s) => ({
    selection: [], anchorId: null,
    editing: s.editing.kind === 'batch' ? { kind: 'none' } : s.editing,
  })),
  setDragShift: (dragShift) => set({ dragShift }),
  settleDragShift: (targets, known) => set((s) => ({
    dragShift: s.dragShift ? { ...s.dragShift, settling: targets, ...(known ? { known } : {}) } : null,
  })),
  setPanelOffset: (offset) => set({ panelOffset: offset }),
  showToast: (message, action) => set((s) => ({ toast: { id: (s.toast?.id ?? 0) + 1, message, action } })),
  dismissToast: () => set({ toast: null }),
  updateReady: null,
  setUpdateReady: (reload) => set({ updateReady: reload }),
  }
})
