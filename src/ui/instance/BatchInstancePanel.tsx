import { useState, useRef } from 'react'
import * as repo from '@/data/repo'
import { record } from '@/data/history'
import { enterConfirms } from '@/ui/common/keys'
import { useContainWheel } from '@/ui/common/useContainWheel'
import { usePanelDrag } from '@/ui/common/usePanelDrag'
import { DurationPicker } from '@/ui/palette/TemplateEditor'
import './instance.css'

export type BatchInstancePanelProps = {
  instanceIds: string[]
  /** Close the panel but keep the selection. */
  onClose: () => void
  /** Drop the whole selection (used after removing them all). */
  onClear: () => void
}

/** Bulk-edit the selected instances: set one duration for all, or remove them all. */
export function BatchInstancePanel({ instanceIds, onClose, onClear }: BatchInstancePanelProps) {
  const [duration, setDuration] = useState(60)
  const panelDrag = usePanelDrag()
  const panelRef = useRef<HTMLDivElement>(null)
  useContainWheel(panelRef)

  function applyDuration(min: number) {
    setDuration(min)
    // Best-effort: a day whose bounds can't hold the new duration keeps its own.
    void record('Resize', () => Promise.all(instanceIds.map((id) => repo.resizeInstance(id, min).catch(() => {}))))
  }

  return (
    <div
      className="popover popover--fit"
      role="dialog"
      aria-label="Edit sessions"
      ref={panelRef}
      onPointerDown={panelDrag.onPointerDown}
      onKeyDown={(e) => { if (enterConfirms(e)) { e.preventDefault(); onClose() } }}
      style={panelDrag.style}
      data-editable="panel"
    >
      <button type="button" className="popover__close" aria-label="close" data-tip="Close" onClick={onClose}>×</button>

      <p className="popover__title">{instanceIds.length} instances</p>
      <p className="popover__meta">Set the duration for all of them.</p>

      <DurationPicker value={duration} onChange={applyDuration} />

      <div className="popover__actions">
        <button
          type="button"
          className="popover__danger"
          onClick={async () => {
            await record('Delete', () => Promise.all(instanceIds.map((id) => repo.deleteInstance(id))))
            onClear()
          }}
        >
          Remove all
        </button>
      </div>
    </div>
  )
}
