import { useDraggable } from '@dnd-kit/core'
import { BookOpen, NotebookText } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import * as repo from '@/data/repo'
import { record } from '@/data/history'
import { SLOT, add, format } from '@/domain/time'
import type { Instance, Min, Template } from '@/domain/types'
import { encodeDrag } from '@/ui/dnd/ids'
import { Icon } from '@/ui/icons/icons'
import type { Bounds } from './geometry'
import { canAnimate } from '@/ui/motion/gate'
import { EASE, MS } from '@/ui/motion/spring'
import { freeResize, heightFor, topFor } from './geometry'

type Preview = { startMin: number; durationMin: number }

export type BlockProps = {
  instance: Instance
  template: Template
  bounds: Bounds
  lane: number
  lanes: number
  /** The activity has practice log entries; marked with an icon like a note. */
  hasLog?: boolean
  editing?: boolean
  pulsing?: boolean
  selected?: boolean
  /**
   * Off on the phone, where a touch drag fights the page scroll and the resize
   * handles are smaller than a fingertip: the block is then tap-to-select only,
   * and moving/resizing is done from the instance sheet's steppers.
   */
  draggable?: boolean
  /** Being dragged: it follows the pointer by the grid's CSS offset. */
  dragging?: boolean
  /** While dragging, the start it would drop on; the time line shows it. */
  landingStart?: Min
  /** An Option-drag's copy in flight: a picture, never pressed or read out. */
  standIn?: boolean
  onSelect?: (instanceId: string) => void
  onAdditiveSelect?: (instanceId: string) => void
  onRangeSelect?: (instanceId: string) => void
}

export function InstanceBlock({
  instance, template, bounds, lane, lanes, hasLog,
  editing, pulsing, selected, draggable: canDrag = true, dragging, landingStart, standIn,
  onSelect, onAdditiveSelect, onRangeSelect,
}: BlockProps) {
  const width = 100 / lanes
  const draggable = canDrag && !standIn

  const { attributes, listeners, setNodeRef } = useDraggable({
    id: encodeDrag({ kind: 'instance', instanceId: instance.id }),
    disabled: !draggable,
    // The overlay renders the block at its real size from this, so a dragged
    // instance keeps its shape instead of collapsing to a label pill.
    data: {
      label: `${template.icon} ${template.name}`,
      kind: 'instance',
      color: template.color,
      heightPx: heightFor(instance.durationMin),
      icon: template.icon,
      name: template.name,
      // Where this block starts, so a drag can work out its delta without
      // going back to the database mid-gesture.
      weekday: instance.weekday,
      startMin: instance.startMin,
    },
  })

  const [preview, setPreview] = useState<Preview | null>(null)
  /** The block's box while an edge is held: it follows the pointer, unsnapped. */
  const [live, setLive] = useState<{ top: number; height: number } | null>(null)
  const resizeStart = useRef<{ y: number; startMin: number; durationMin: number } | null>(null)
  const element = useRef<HTMLDivElement | null>(null)
  const setRefs = (el: HTMLDivElement | null) => { element.current = el; setNodeRef(el) }

  // A finished or interrupted resize must never outlive the value it previewed.
  // Once the persisted start or duration changes — a reset, a nudge, template
  // propagation — drop the preview so the block shows the stored geometry
  // instead of freezing at a stale preview.
  useEffect(() => {
    setPreview(null)
  }, [instance.startMin, instance.durationMin])

  function beginResize(event: React.PointerEvent) {
    event.stopPropagation()   // never let a resize handle start a move drag
    event.preventDefault()
    resizeStart.current = { y: event.clientY, startMin: instance.startMin, durationMin: instance.durationMin }
    setPreview({ startMin: instance.startMin, durationMin: instance.durationMin })
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  // The held edge follows the pointer to the pixel; the preview (the time line,
  // and what is written) snaps to whole slots. The top edge holds the end.
  const onEdgeMove = (edge: 'top' | 'bottom') => (event: React.PointerEvent) => {
    const start = resizeStart.current
    if (!start) return
    const next = freeResize(edge, start, event.clientY - start.y, bounds)
    setLive({ top: next.top, height: next.height })
    setPreview(next.preview)
  }

  /** Glides the box from where the pointer left it into its slot. */
  function settle(from: { top: number; height: number } | null, to: Preview) {
    const el = element.current
    if (!from || !el || !canAnimate()) return
    el.animate([
      { top: `${from.top}px`, height: `${from.height}px` },
      { top: `${topFor(bounds, to.startMin as Min)}px`, height: `${heightFor(to.durationMin)}px` },
    ], { duration: MS.settle, easing: EASE })
  }

  // Set for as long as a resize write is in flight. Releasing the pointer
  // capture fires lostpointercapture right after pointerup, and that used to
  // wipe the preview while the write was still on its way to Dexie — the block
  // repainted its old size for a frame or two before the live query delivered
  // the new one, which read as a blink back to the previous duration.
  //
  // The ref is what the handlers read; the state only publishes `data-saving`,
  // since the preview now decouples what is painted from what is stored and
  // nothing else would say which of the two you are looking at.
  const committing = useRef(false)
  const [saving, setSaving] = useState(false)

  function cancelResize() {
    resizeStart.current = null
    setLive(null)
    if (committing.current) return
    setPreview(null)
  }

  async function commitResize(persist: (p: Preview) => Promise<void>) {
    const next = preview
    const from = live
    resizeStart.current = null
    setLive(null)
    if (!next || (next.startMin === instance.startMin && next.durationMin === instance.durationMin)) {
      settle(from, instance)
      setPreview(null)
      return
    }
    settle(from, next)
    // The preview stays on screen until the stored geometry catches up with it;
    // the effect above drops it when that lands.
    committing.current = true
    setSaving(true)
    try {
      await persist(next)
    } catch {
      // Rejected by the day's bounds: back to what is stored. The board's
      // glide (useBoardGlide) carries it there from where it was drawn.
      setPreview(null)
    } finally {
      committing.current = false
      setSaving(false)
    }
  }

  const shownStart = (preview?.startMin ?? instance.startMin) as Min
  const shownDuration = preview?.durationMin ?? instance.durationMin
  // A dragged block stays at its stored place (the pointer moves it), but its
  // time line already reads where it would land.
  const timeStart = (dragging && landingStart != null ? landingStart : shownStart) as Min

  // Type scales with the space there is to read it in. A half-hour block can
  // only carry a name; a three-hour one was wearing the same 13px label as its
  // neighbour and reading as no more important than it.
  const weight = shownDuration <= SLOT ? 'sm' : shownDuration >= 120 ? 'lg' : 'md'

  const className = [
    'instance-block',
    `instance-block--${weight}`,
    lanes > 1 ? 'instance-block--overlapping' : '',
    editing ? 'instance-block--editing' : '',
    pulsing ? 'instance-block--pulsing' : '',
    selected ? 'instance-block--selected' : '',
  ].filter(Boolean).join(' ')


  return (
    <div
      ref={setRefs}
      className={className}
      data-instance-id={instance.id}
      // The row this block claims. Positioning is done in pixels, so without
      // this nothing in the DOM says which time it is supposed to sit on.
      data-instance-start={shownStart}
      data-editable="instance"
      data-testid={`instance-${instance.id}`}
      data-saving={saving || undefined}
      data-dragging={dragging || undefined}
      data-resizing={live ? '' : undefined}
      inert={standIn || undefined}
      aria-hidden={standIn || undefined}
      style={{
        top: `${live ? live.top : topFor(bounds, shownStart)}px`,
        height: `${live ? live.height : heightFor(shownDuration)}px`,
        left: `${lane * width}%`,
        width: `${width}%`,
        // The tinted fill and left rail are derived from this in CSS.
        ['--c' as string]: template.color,
      } as CSSProperties}
      onClick={(event) => {
        // Shift = range-select between the anchor and here; Cmd/Ctrl = add to the
        // group; a plain click opens the editor.
        if (event.shiftKey) onRangeSelect?.(instance.id)
        else if (event.metaKey || event.ctrlKey) onAdditiveSelect?.(instance.id)
        else onSelect?.(instance.id)
      }}
      {...(draggable ? listeners : {})}
      {...(draggable ? attributes : {})}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') onSelect?.(instance.id)
      }}
    >
      {/* Icon in its own column beside the name and time, so the text lines up
          under itself. It grows with the block, as the type does. */}
      <div className="instance-block__head">
        <span className="instance-block__icon">
          <Icon name={template.icon} size={weight === 'sm' ? 14 : weight === 'md' ? 18 : 22} />
        </span>
        <div className="instance-block__text">
          <div className="instance-block__title">
            <span className="instance-block__name">{template.name}</span>
            {instance.note && (
              <span className="instance-block__note" aria-label="has note"><Icon name="notebook-pen" size={12} /></span>
            )}
            {template.playbook && (
              <span className="instance-block__note" aria-label="has playbook"><BookOpen size={12} /></span>
            )}
            {hasLog && (
              <span className="instance-block__note" aria-label="has practice log"><NotebookText size={12} /></span>
            )}
          </div>
          {shownDuration > SLOT && (
            <div className="instance-block__time">
              {format(timeStart)}–{format(add(timeStart, shownDuration))}
            </div>
          )}
        </div>
      </div>
      {draggable && (
        <>
          <div
            className="instance-block__resize instance-block__resize--top"
            data-testid={`resize-top-${instance.id}`}
            aria-label="resize top"
            onPointerDown={beginResize}
            onPointerMove={onEdgeMove('top')}
            onPointerUp={() => commitResize((p) => record('Resize', () => repo.reshapeInstance(instance.id, p.startMin as Min, p.durationMin)))}
            onPointerCancel={cancelResize}
            onLostPointerCapture={cancelResize}
          />
          <div
            className="instance-block__resize instance-block__resize--bottom"
            data-testid={`resize-${instance.id}`}
            aria-label="resize"
            onPointerDown={beginResize}
            onPointerMove={onEdgeMove('bottom')}
            onPointerUp={() => commitResize((p) => record('Resize', () => repo.resizeInstance(instance.id, p.durationMin)))}
            onPointerCancel={cancelResize}
            onLostPointerCapture={cancelResize}
          />
        </>
      )}
    </div>
  )
}
