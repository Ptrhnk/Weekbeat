import { describe, expect, it } from 'vitest'
import { applyMarkdown } from './markdownEdit'

describe('applyMarkdown', () => {
  it('wraps the selection in bold and keeps it selected', () => {
    const r = applyMarkdown('watch the pause', 10, 15, 'bold')
    expect(r.value).toBe('watch the **pause**')
    expect(r.value.slice(r.start, r.end)).toBe('pause')
  })

  it('inserts a placeholder to type over when nothing is selected', () => {
    const r = applyMarkdown('a ', 2, 2, 'italic')
    expect(r.value).toBe('a *text*')
    expect(r.value.slice(r.start, r.end)).toBe('text')
  })

  it('makes the current line a heading', () => {
    const r = applyMarkdown('one\ntwo', 5, 5, 'heading')
    expect(r.value).toBe('one\n## two')
  })

  it('turns every selected line into a list item', () => {
    expect(applyMarkdown('a\nb\nc', 0, 3, 'bullet').value).toBe('- a\n- b\nc')
    expect(applyMarkdown('a\nb', 0, 3, 'numbered').value).toBe('1. a\n2. b')
  })

  it('puts a table on its own lines', () => {
    const r = applyMarkdown('Notes', 5, 5, 'table')
    expect(r.value).toBe('Notes\n\n| Column | Column |\n| --- | --- |\n|  |  |\n')
    expect(r.value.slice(r.start, r.end)).toBe('Column')
  })

  it('links the selection, with the address selected to paste over', () => {
    const r = applyMarkdown('see docs', 4, 8, 'link')
    expect(r.value).toBe('see [docs](https://)')
    expect(r.value.slice(r.start, r.end)).toBe('https://')
  })
})
