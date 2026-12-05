import type { ReactNode } from 'react'

/**
 * The small slice of markdown Claude's replies use: headings, bold, italics,
 * inline code, bullet, numbered and task lists, pipe tables, paragraphs and links. Everything
 * else shows as typed. React escapes all text, and only http(s) targets become
 * links, so a pasted reply can never inject markup or a script URL.
 */

/** A markdown link "[label](https://…)" or a bare web address. */
const LINK_RE = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>]+)/g
/** Sentence punctuation right after a bare URL belongs to the sentence. */
const TRAILING_RE = /[.,;:!?)\]]+$/
const STYLE_RE = /\*\*([^*\n]+)\*\*|__([^_\n]+)__|`([^`\n]+)`|\*([^*\n]+)\*|(?<![\p{L}\p{N}])_([^_\n]+)_(?![\p{L}\p{N}])/gu

/** Bold, italics and code inside a run of text that holds no links. */
function styled(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = []
  let at = 0
  for (const m of text.matchAll(STYLE_RE)) {
    out.push(text.slice(at, m.index))
    const k = `${key}-${m.index}`
    if (m[1] ?? m[2]) out.push(<strong key={k}>{m[1] ?? m[2]}</strong>)
    else if (m[3]) out.push(<code key={k}>{m[3]}</code>)
    else out.push(<em key={k}>{m[4] ?? m[5]}</em>)
    at = m.index + m[0].length
  }
  out.push(text.slice(at))
  return out
}

/** One line of text with its links and inline styles. */
export function inline(line: string, key = 'i'): ReactNode[] {
  const out: ReactNode[] = []
  let at = 0
  for (const m of line.matchAll(LINK_RE)) {
    out.push(...styled(line.slice(at, m.index), `${key}-${at}`))
    const k = `${key}-a${m.index}`
    if (m[1] !== undefined) {
      out.push(<a key={k} href={m[2]} target="_blank" rel="noreferrer">{m[1]}</a>)
    } else {
      const tail = TRAILING_RE.exec(m[3]!)?.[0] ?? ''
      const url = m[3]!.slice(0, m[3]!.length - tail.length)
      out.push(<a key={k} href={url} target="_blank" rel="noreferrer">{url}</a>, tail)
    }
    at = m.index + m[0].length
  }
  out.push(...styled(line.slice(at), `${key}-${at}`))
  return out
}

const HEADING_RE = /^(#{1,6})\s+(.*)$/
const BULLET_RE = /^\s*[-*•+]\s+(.*)$/
const NUMBERED_RE = /^\s*\d+[.)]\s+(.*)$/
/** A task item's box, "[ ]" or "[x]", at the start of a list item's text. */
const TASK_RE = /^\[([ xX])\]\s+(.*)$/
/** The same box on a whole source line, for flipping it in place. */
const TASK_LINE_RE = /^(\s*(?:[-*•+]|\d+[.)])\s+\[)([ xX])(\])/

/** The text with the task box on line `line` (0-based) ticked or unticked.
 *  Any other line, or a line that is not a task item, comes back unchanged. */
export function toggleTask(text: string, line: number): string {
  const lines = text.split(/\r?\n/)
  const source = lines[line]
  if (source === undefined) return text
  lines[line] = source.replace(TASK_LINE_RE, (_, open, mark, close) => `${open}${mark === ' ' ? 'x' : ' '}${close}`)
  return lines.join('\n')
}

/** A table's divider row, "| --- | :---: | ---: |", which is what makes the line above a header. */
const DIVIDER_RE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/

type Align = 'left' | 'center' | 'right' | undefined

/** A list item, and where it came from so a tick can be written back. */
type Item = { text: string; line: number; task?: 'open' | 'done' }

function item(text: string, line: number): Item {
  const task = TASK_RE.exec(text)
  if (!task) return { text, line }
  return { text: task[2]!, line, task: task[1] === ' ' ? 'open' : 'done' }
}

type Block =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'ul' | 'ol'; items: Item[] }
  | { kind: 'p'; lines: string[] }
  | { kind: 'table'; head: string[]; align: Align[]; rows: string[][] }

/** The cells of "| a | b \| c |": outer pipes dropped, "\|" kept as a literal pipe. */
function cells(line: string): string[] {
  const inner = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '')
  return inner.split(/(?<!\\)\|/).map((cell) => cell.replace(/\\\|/g, '|').trim())
}

function alignOf(cell: string): Align {
  const left = cell.startsWith(':')
  const right = cell.endsWith(':')
  return left && right ? 'center' : right ? 'right' : left ? 'left' : undefined
}

function blocks(text: string): Block[] {
  const out: Block[] = []
  const lines = text.split(/\r?\n/)
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n]!
    const last = out[out.length - 1]
    if (line.trim() === '') { out.push({ kind: 'p', lines: [] }); continue }
    // A pipe line followed by a divider starts a table; its body runs until a
    // line without a pipe. Rows are padded or cut to the header's width.
    if (line.includes('|') && DIVIDER_RE.test(lines[n + 1] ?? '')) {
      const head = cells(line)
      const align = cells(lines[n + 1]!).map(alignOf)
      const rows: string[][] = []
      n += 2
      for (; n < lines.length && lines[n]!.includes('|') && lines[n]!.trim() !== ''; n++) {
        const row = cells(lines[n]!)
        rows.push(head.map((_, c) => row[c] ?? ''))
      }
      n--
      out.push({ kind: 'table', head, align, rows })
      continue
    }
    const heading = HEADING_RE.exec(line)
    if (heading) { out.push({ kind: 'heading', level: heading[1]!.length, text: heading[2]! }); continue }
    const bullet = BULLET_RE.exec(line)
    const numbered = bullet ? null : NUMBERED_RE.exec(line)
    const match = bullet ?? numbered
    if (match) {
      const kind = bullet ? 'ul' : 'ol'
      const entry = item(match[1]!, n)
      if (last?.kind === kind) last.items.push(entry)
      else out.push({ kind, items: [entry] })
      continue
    }
    if (last?.kind === 'p') last.lines.push(line)
    else out.push({ kind: 'p', lines: [line] })
  }
  return out.filter((b) => b.kind !== 'p' || b.lines.length > 0)
}

type RichTextProps = {
  text: string
  className?: string
  /** Makes task boxes tickable: called with the source line (0-based) of the
   *  box pressed. Pair with toggleTask to get the new text. Left out, the
   *  boxes show their state but cannot be changed. */
  onToggleTask?: (line: number) => void
}

export function RichText({ text, className, onToggleTask }: RichTextProps) {
  return (
    <div className={className ?? 'rich'}>
      {blocks(text).map((b, i) => {
        if (b.kind === 'heading') {
          // The tag sits two levels down, because "#" is still a section
          // inside a panel that has its own headings. The size follows the
          // markdown level (rich__h1 to rich__h6), so it reads like markdown.
          const Tag = (`h${Math.min(6, b.level + 2)}`) as 'h3'
          return <Tag key={i} className={`rich__h${Math.min(6, b.level)}`}>{inline(b.text, `h${i}`)}</Tag>
        }
        if (b.kind === 'table') {
          // Wrapped so a wide table scrolls sideways instead of squeezing the panel.
          return (
            <div key={i} className="rich__table">
              <table>
                <thead>
                  <tr>{b.head.map((cell, c) => <th key={c} style={{ textAlign: b.align[c] }}>{inline(cell, `t${i}-h${c}`)}</th>)}</tr>
                </thead>
                <tbody>
                  {b.rows.map((row, r) => (
                    <tr key={r}>{row.map((cell, c) => <td key={c} style={{ textAlign: b.align[c] }}>{inline(cell, `t${i}-${r}-${c}`)}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
        if (b.kind === 'p') {
          return (
            <p key={i}>
              {b.lines.flatMap((line, j) => (j === 0 ? inline(line, `p${i}-${j}`) : [<br key={`br${j}`} />, ...inline(line, `p${i}-${j}`)]))}
            </p>
          )
        }
        const List = b.kind
        return (
          <List key={i}>
            {b.items.map((it, j) => {
              const content = inline(it.text, `l${i}-${j}`)
              if (!it.task) return <li key={j}>{content}</li>
              // A label, so the whole line is the target, not only the box.
              return (
                <li key={j} className={`rich__task${it.task === 'done' ? ' rich__task--done' : ''}`}>
                  <label>
                    <input
                      type="checkbox"
                      checked={it.task === 'done'}
                      disabled={!onToggleTask}
                      onChange={() => onToggleTask?.(it.line)}
                    />
                    <span>{content}</span>
                  </label>
                </li>
              )
            })}
          </List>
        )
      })}
    </div>
  )
}
