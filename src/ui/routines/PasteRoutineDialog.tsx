import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useUi } from '@/app/store'
import * as repo from '@/data/repo'
import { record } from '@/data/history'
import type { RoutineImport } from '@/data/repo'
import { parseRoutineText, type TextImportStyle } from '@/data/routineText'
import type { Template } from '@/domain/types'
import { defaultIcon, isIconName, suggestIcon } from '@/ui/icons/icons'
import { SWATCHES } from '@/ui/palette/TemplateEditor'
import './routines.css'

export type PasteRoutineDialogProps = {
  templates: Template[]
  onClose: () => void
  /** Runs after the routine exists. */
  onCreated: (result: RoutineImport) => void
}

/** New activities get the icon the New Activity dialog would suggest for their name. */
const STYLE: TextImportStyle = {
  iconFor: (name) => suggestIcon(name, { wholeWords: true }) ?? defaultIcon(),
  colors: SWATCHES,
  isIcon: isIconName,
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/**
 * Turns a pasted Claude reply into a new routine. The summary re-reads the text
 * on every change, so what Create will make is visible before it is made —
 * including the lines that will be left out.
 */
export function PasteRoutineDialog({ templates, onClose, onCreated }: PasteRoutineDialogProps) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const showToast = useUi((s) => s.showToast)
  const live = useMemo(() => templates.filter((t) => t.deletedAt === null), [templates])
  const result = useMemo(() => parseRoutineText(text, live, STYLE), [text, live])
  const { file, newActivities, dropped, overlaps } = result
  const blocks = file.placements.length
  const days = new Set(file.placements.map((p) => p.weekday)).size

  async function create() {
    if (blocks === 0 || busy) return
    setBusy(true)
    try {
      const imported = await record('Import routine', () => repo.importRoutineFile(file))
      showToast(`Created ${imported.routine.name} — ${plural(imported.placements, 'session', 'sessions')}`)
      onCreated(imported)
    } catch {
      showToast('That routine could not be created.')
      setBusy(false)
    }
  }

  // Portalled to <body>: the overview's backdrop-filter would otherwise make
  // this fixed overlay scroll with the overview. React still bubbles pointer
  // events to the overview panel, whose stopPropagation keeps it open.
  return createPortal(
    <div className="modal-overlay paste-routine__overlay" onPointerDown={onClose}>
      <div
        className="popover popover--modal paste-routine"
        role="dialog"
        aria-label="Paste from Claude"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <label className="editor__field">
          <span>Paste Claude's reply</span>
          <textarea
            aria-label="Claude's reply"
            className="paste-routine__text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={10}
            autoFocus
          />
        </label>

        <div className="paste-routine__summary" role="status">
          {blocks > 0 && (
            <p>
              {file.routine.name} · {plural(days, 'day', 'days')} · {plural(blocks, 'session', 'sessions')}
              {' · '}{plural(newActivities.length, 'new activity', 'new activities')}
            </p>
          )}
          {overlaps > 0 && (
            <p className="paste-routine__warn">{plural(overlaps, 'overlapping pair', 'overlapping pairs')} of blocks</p>
          )}
          {dropped.length > 0 && (
            <div className="paste-routine__warn">
              Skipped:
              <ul>{dropped.map((line, i) => <li key={i}>{line}</li>)}</ul>
            </div>
          )}
        </div>

        <div className="popover__actions">
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="button" disabled={blocks === 0 || busy} onClick={() => void create()}>
            Create routine
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
