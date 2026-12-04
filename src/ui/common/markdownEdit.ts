export type MarkdownAction = 'heading' | 'bold' | 'italic' | 'bullet' | 'numbered' | 'table' | 'link'

/** The text after an edit, and what to select in it. */
export type MarkdownEdit = { value: string; start: number; end: number }

function wrap(value: string, start: number, end: number, mark: string, placeholder: string): MarkdownEdit {
  const inner = value.slice(start, end) || placeholder
  const next = value.slice(0, start) + mark + inner + mark + value.slice(end)
  return { value: next, start: start + mark.length, end: start + mark.length + inner.length }
}

/** Prefix every line the selection touches; `prefix` gets the line's 0-based index. */
function prefixLines(value: string, start: number, end: number, prefix: (i: number) => string): MarkdownEdit {
  const from = value.lastIndexOf('\n', start - 1) + 1
  // A selection ending right after a newline does not reach into the next line.
  const stop = end > start && value[end - 1] === '\n' ? end - 1 : end
  const toNl = value.indexOf('\n', stop)
  const to = toNl === -1 ? value.length : toNl
  const lines = value.slice(from, to).split('\n').map((line, i) => prefix(i) + line)
  const block = lines.join('\n')
  return { value: value.slice(0, from) + block + value.slice(to), start: from, end: from + block.length }
}

/**
 * One formatting-toolbar press on a textarea's text. Pure, so the toolbar only
 * has to write the result back and restore the selection.
 */
export function applyMarkdown(value: string, start: number, end: number, action: MarkdownAction): MarkdownEdit {
  switch (action) {
    case 'bold': return wrap(value, start, end, '**', 'text')
    case 'italic': return wrap(value, start, end, '*', 'text')
    case 'heading': {
      const r = prefixLines(value, start, end, () => '## ')
      return { ...r, start: r.end, end: r.end }
    }
    case 'bullet': return prefixLines(value, start, end, () => '- ')
    case 'numbered': return prefixLines(value, start, end, (i) => `${i + 1}. `)
    case 'link': {
      const label = value.slice(start, end) || 'link'
      const head = `${value.slice(0, start)}[${label}](`
      const url = 'https://'
      return { value: head + url + ')' + value.slice(end), start: head.length, end: head.length + url.length }
    }
    case 'table': {
      // A table only parses at the start of a line with a blank line above it.
      const before = value.slice(0, start)
      const lead = before === '' ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n'
      const table = '| Column | Column |\n| --- | --- |\n|  |  |\n'
      const at = before.length + lead.length + 2
      return { value: before + lead + table + value.slice(end), start: at, end: at + 'Column'.length }
    }
  }
}
