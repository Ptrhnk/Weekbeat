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
  open: (editing: Editing) => void
  close: () => void
}

export const useUi = create<UiState>((set) => ({
  editing: { kind: 'none' },
  open: (editing) => set({ editing }),
  close: () => set({ editing: { kind: 'none' } }),
}))
