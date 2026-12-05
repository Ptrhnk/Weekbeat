import { useLiveQuery } from 'dexie-react-hooks'
import { ClipboardCopy, FileAudio, Mic, NotebookText, Pencil, Plus, Square, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { useUi } from '@/app/store'
import { db } from '@/data/db'
import * as log from '@/data/practiceLog'
import { buildPracticeCopy, shortDate } from '@/data/practiceCopy'
import type { LogEntry, Template } from '@/domain/types'
import { RichText, toggleTask } from '@/ui/common/RichText'
import { audioMime, fileDate, isAudioFile, readDurationSec, todayDate } from './audioFiles'
import { formatClock } from '@/data/practiceCopy'
import { useRecorder } from './useRecorder'
import { LevelMeter } from './LevelMeter'
import { RecordingPlayer } from './RecordingPlayer'
import './practice.css'

type Props = {
  template: Template
  /** Phone sheet: read and listen only. */
  readOnly?: boolean
}

const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')

/**
 * An activity's practice log in a block's panel: dated sessions with notes,
 * recordings, or both, newest first. Belongs to the activity, so every block
 * of it shows the same log.
 */
export function PracticeLog({ template, readOnly }: Props) {
  const entries = useLiveQuery(() => log.liveEntries(template.id), [template.id])
  const showToast = useUi((s) => s.showToast)
  const [drafting, setDrafting] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  // A take goes into the entry open for editing, else into a new one dated
  // today. Read through a ref: a take can end after the panel has closed.
  const editingRef = useRef(editingId)
  editingRef.current = editingId
  const recorder = useRecorder((blob, mime) => {
    const now = new Date()
    const name = `Recording ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    const entryId = editingRef.current
    void readDurationSec(blob).then(async (durationSec) => {
      const meta = { name, mime, durationSec }
      try {
        // The entry may be gone by the time the take ends (emptied and saved,
        // or removed): the take then becomes an entry of its own, never lost.
        const target = entryId ? await db.logEntries.get(entryId) : undefined
        if (target && target.deletedAt === null) await log.addRecording(target.id, blob, meta)
        else await log.addRecordingAsEntry(template.id, todayDate(), blob, meta)
      } catch (e) {
        showToast(e instanceof log.RecordingTooLarge ? e.message : 'That recording could not be saved.')
      }
    })
  })
  useEffect(() => { if (recorder.error) showToast(recorder.error) }, [recorder.error, showToast])

  if (!entries) return null
  if (readOnly && entries.length === 0) return null

  /** Each file becomes a recording: in `entryId`, or in a new entry dated by
   *  the file, so a memo recorded on Tuesday lands under Tuesday. */
  async function addFiles(files: File[], entryId?: string) {
    for (const file of files) {
      if (!isAudioFile(file)) { showToast("That isn't an audio file."); continue }
      const meta = { name: file.name, mime: audioMime(file), durationSec: await readDurationSec(file) }
      try {
        if (entryId) await log.addRecording(entryId, file, meta)
        else await log.addRecordingAsEntry(template.id, fileDate(file), file, meta)
      } catch (e) {
        showToast(e instanceof log.RecordingTooLarge ? e.message : 'That recording could not be added.')
      }
    }
  }

  const dropProps = (key: string, entryId?: string) => readOnly ? {} : {
    onDragOver: (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      e.stopPropagation()
      setOver(key)
    },
    onDragLeave: (e: DragEvent) => {
      if (!(e.currentTarget as Element).contains(e.relatedTarget as Node | null)) setOver((k) => (k === key ? null : k))
    },
    onDrop: (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      e.stopPropagation()
      setOver(null)
      void addFiles(Array.from(e.dataTransfer.files), entryId)
    },
  }

  async function copyForClaude() {
    try {
      await navigator.clipboard.writeText(buildPracticeCopy({ name: template.name, playbook: template.playbook, entries: entries ?? [] }))
      showToast(`Copied the ${template.name} log — paste it into Claude`)
    } catch {
      showToast("Couldn't copy to the clipboard")
    }
  }

  // While recording the heading stays, so the stop control never disappears.
  const empty = entries.length === 0 && !drafting && !recorder.recording

  return (
    <section
      className={`practice${over === 'log' ? ' practice--over' : ''}`}
      aria-label="Practice log"
      data-no-drag
      {...dropProps('log')}
    >
      {empty ? (
        <button type="button" className="practice__start" onClick={() => setDrafting(true)}>
          <NotebookText size={15} /> Start a practice log for every {template.name} session
        </button>
      ) : (
        <h2 className="practice__label">
          <NotebookText size={15} />Practice log
          {!readOnly && (
            <span className="practice__actions">
              <button type="button" className="practice__icon" aria-label="Copy for Claude" data-tip="Copy for Claude" onClick={() => void copyForClaude()}>
                <ClipboardCopy size={15} />
              </button>
              {recorder.supported && (recorder.recording ? (
                <button type="button" className="practice__icon practice__icon--rec" aria-label="Stop recording" data-tip="Stop recording" aria-pressed onClick={recorder.stop}>
                  <Square size={13} fill="currentColor" /><span className="practice__clock">{formatClock(recorder.elapsedSec)}</span>
                  {recorder.stream && <LevelMeter stream={recorder.stream} />}
                </button>
              ) : (
                <button type="button" className="practice__icon" aria-label="Record" data-tip="Record" onClick={() => void recorder.start()}>
                  <Mic size={15} />
                </button>
              ))}
              <button type="button" className="practice__icon" aria-label="Add a recording file" data-tip="Add a recording file" onClick={() => fileInput.current?.click()}>
                <FileAudio size={15} />
              </button>
              <button type="button" className="practice__icon" aria-label="Add entry" data-tip="Add entry" onClick={() => setDrafting(true)}>
                <Plus size={16} />
              </button>
            </span>
          )}
        </h2>
      )}
      {!readOnly && (
        <input
          ref={fileInput} type="file" accept="audio/*,.m4a" multiple hidden
          onChange={(e) => { void addFiles(Array.from(e.target.files ?? [])); e.target.value = '' }}
        />
      )}

      {drafting && (
        <EntryEditor
          date={todayDate()}
          text=""
          onSave={async (date, text) => { if (text.trim()) await log.addLogEntry(template.id, date, text); setDrafting(false) }}
          onCancel={() => setDrafting(false)}
        />
      )}

      {entries.map((entry) => (
        <EntryCard
          key={entry.id}
          entry={entry}
          readOnly={readOnly}
          editing={editingId === entry.id}
          onEdit={() => setEditingId(entry.id)}
          onDone={() => setEditingId(null)}
          over={over === entry.id}
          dropProps={dropProps(entry.id, entry.id)}
        />
      ))}

      {!readOnly && !empty && (
        <p className="practice__hint">{over === 'log' ? 'Drop to add' : 'Drop a recording here to add an entry'}</p>
      )}
    </section>
  )
}

function EntryCard({ entry, readOnly, editing, onEdit, onDone, over, dropProps }: {
  entry: LogEntry
  readOnly?: boolean
  editing: boolean
  onEdit: () => void
  onDone: () => void
  over: boolean
  dropProps: object
}) {
  const [confirm, setConfirm] = useState<{ recordingId?: string } | null>(null)

  if (editing) {
    return (
      <EntryEditor
        date={entry.date}
        text={entry.text ?? ''}
        onSave={async (date, text) => { await log.updateLogEntry(entry.id, { date, text }); onDone() }}
        onCancel={onDone}
      />
    )
  }

  return (
    <article className={`practice__entry${over ? ' practice__entry--over' : ''}`} data-entry={entry.id} {...dropProps}>
      <header className="practice__entry-head">
        <span className="practice__date">{shortDate(entry.date)}</span>
        {!readOnly && (
          <span className="practice__actions">
            <button type="button" className="practice__icon" aria-label="Edit entry" data-tip="Edit entry" onClick={onEdit}>
              <Pencil size={14} />
            </button>
            <button type="button" className="practice__icon" aria-label="Remove entry" data-tip="Remove entry" onClick={() => setConfirm({})}>
              <Trash2 size={14} />
            </button>
          </span>
        )}
      </header>
      {confirm && (
        <div className="practice__confirm" role="group" aria-label="Confirm removal">
          <span>{confirm.recordingId ? 'Remove this recording?' : "Remove this entry? It can't be undone."}</span>
          <button type="button" className="note__edit" onClick={() => setConfirm(null)}>Keep</button>
          <button
            type="button" className="note__edit practice__danger"
            onClick={() => {
              void (confirm.recordingId ? log.removeRecording(entry.id, confirm.recordingId) : log.deleteLogEntry(entry.id))
              setConfirm(null)
            }}
          >Remove</button>
        </div>
      )}
      {entry.recordings.map((r) => (
        <div className="practice__recording" key={r.id}>
          <RecordingPlayer recording={r} />
          {!readOnly && (
            <button
              type="button" className="practice__icon" aria-label={`Remove recording ${r.name}`} data-tip="Remove recording"
              onClick={() => setConfirm({ recordingId: r.id })}
            >
              <X size={14} />
            </button>
          )}
        </div>
      ))}
      {/* Ticking works even read-only (the phone): a box is a mark, not an
          edit, as in the playbook. Outside undo, like the rest of the log. */}
      {entry.text && (
        <RichText
          text={entry.text}
          className="rich practice__text"
          onToggleTask={(line) => void log.updateLogEntry(entry.id, { text: toggleTask(entry.text!, line) })}
        />
      )}
    </article>
  )
}

/** Date and notes, for a new entry or an existing one. Closing the panel
 *  mid-edit saves, as the block note does. */
function EntryEditor({ date, text, onSave, onCancel }: {
  date: string
  text: string
  onSave: (date: string, text: string) => Promise<void>
  onCancel: () => void
}) {
  const [draftDate, setDraftDate] = useState(date)
  const [draftText, setDraftText] = useState(text)
  const pending = useRef<{ date: string; text: string } | null>(null)
  const save = useRef(onSave)
  save.current = onSave
  useEffect(() => () => { if (pending.current) void save.current(pending.current.date, pending.current.text) }, [])
  const change = (next: { date?: string; text?: string }) => {
    const d = next.date ?? draftDate
    const t = next.text ?? draftText
    setDraftDate(d)
    setDraftText(t)
    pending.current = { date: d, text: t }
  }

  return (
    <div className="practice__editor">
      <input
        type="date" className="practice__date-input" aria-label="Session date" value={draftDate}
        onChange={(e) => { if (e.target.value) change({ date: e.target.value }) }}
      />
      <textarea
        className="note__input practice__input" aria-label="Session notes" rows={4} autoFocus
        placeholder="What went well, what to improve"
        value={draftText}
        onChange={(e) => change({ text: e.target.value })}
      />
      <div className="note__buttons">
        <button type="button" className="note__edit" aria-label="Discard entry changes" onClick={() => { pending.current = null; onCancel() }}>Discard</button>
        <button
          type="button" className="note__edit" aria-label="Save entry"
          onClick={() => { pending.current = null; void onSave(draftDate, draftText) }}
        >Save</button>
      </div>
    </div>
  )
}
