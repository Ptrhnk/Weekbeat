import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { RichText, toggleTask } from './RichText'

describe('RichText', () => {
  it('sizes headings by their markdown level', () => {
    render(<RichText text={'# One\n\n## Two\n\n### Three\n\n###### Six'} />)
    expect(screen.getByRole('heading', { name: 'One' })).toHaveClass('rich__h1')
    expect(screen.getByRole('heading', { name: 'Two' })).toHaveClass('rich__h2')
    expect(screen.getByRole('heading', { name: 'Three' })).toHaveClass('rich__h3')
    expect(screen.getByRole('heading', { name: 'Six' })).toHaveClass('rich__h6')
  })

  it('renders headings, bold, italics and code', () => {
    render(<RichText text={'## Level 1\nWatch **muted** and *pause*, use `2x`'} />)
    expect(screen.getByRole('heading', { name: 'Level 1' })).toBeInTheDocument()
    expect(screen.getByText('muted').tagName).toBe('STRONG')
    expect(screen.getByText('pause').tagName).toBe('EM')
    expect(screen.getByText('2x').tagName).toBe('CODE')
  })

  it('renders bullet and numbered lists', () => {
    const { container } = render(<RichText text={'- Hot Ones\n- Shark Tank\n\n1. Watch\n2. Write\n3. Replay'} />)
    expect(container.querySelectorAll('ul > li')).toHaveLength(2)
    expect(container.querySelectorAll('ol > li')).toHaveLength(3)
  })

  it('splits paragraphs on blank lines and keeps single line breaks', () => {
    const { container } = render(<RichText text={'one\ntwo\n\nthree'} />)
    const ps = container.querySelectorAll('p')
    expect(ps).toHaveLength(2)
    expect(ps[0]!.querySelector('br')).not.toBeNull()
  })

  it('links markdown and bare web links, and nothing else', () => {
    render(<RichText text={'[Playbook](https://claude.ai/x) and https://ex.com/a. [bad](javascript:alert(1))'} />)
    expect(screen.getByRole('link', { name: 'Playbook' })).toHaveAttribute('href', 'https://claude.ai/x')
    expect(screen.getByRole('link', { name: 'https://ex.com/a' })).toHaveAttribute('target', '_blank')
    expect(screen.getAllByRole('link')).toHaveLength(2)
  })

  it('shows raw HTML as text', () => {
    const { container } = render(<RichText text={'<b>hi</b>'} />)
    expect(container.querySelector('b')).toBeNull()
    expect(container.textContent).toContain('<b>hi</b>')
  })

  it('renders a pipe table with its header, rows and empty cells', () => {
    const text = [
      '**Levels**',
      '| Level | Shows | What to watch |',
      '| --- | :---: | ---: |',
      '| 1. Clear emotions | Hot Ones; **Shark Tank** | Comfort |',
      '| 2. Group | The Graham Norton Show | Who leans in |',
      '',
      '| Date | Clip |',
      '|---|---|',
      '| | |',
    ].join('\n')
    const { container } = render(<RichText text={text} />)
    const tables = container.querySelectorAll('table')
    expect(tables).toHaveLength(2)
    expect([...tables[0]!.querySelectorAll('th')].map((th) => th.textContent)).toEqual(['Level', 'Shows', 'What to watch'])
    expect(tables[0]!.querySelectorAll('tbody tr')).toHaveLength(2)
    expect(screen.getByText('Shark Tank').tagName).toBe('STRONG')
    expect(tables[0]!.querySelectorAll('th')[1]).toHaveStyle({ textAlign: 'center' })
    expect(tables[0]!.querySelectorAll('td')[2]).toHaveStyle({ textAlign: 'right' })
    // The bold line above the table stays its own paragraph.
    expect(screen.getByText('Levels').closest('p')).not.toBeNull()
    expect(tables[1]!.querySelectorAll('tbody td')).toHaveLength(2)
  })

  it('keeps an escaped pipe inside its cell', () => {
    const { container } = render(<RichText text={'| a | b |\n|---|---|\n| x \\| y | z |'} />)
    expect([...container.querySelectorAll('td')].map((td) => td.textContent)).toEqual(['x | y', 'z'])
  })

  it('leaves pipe lines without a divider row as text', () => {
    const { container } = render(<RichText text={'| not | a table |'} />)
    expect(container.querySelector('table')).toBeNull()
    expect(container.textContent).toContain('| not | a table |')
  })

  it('renders a task list as checkboxes, read-only without a handler', () => {
    render(<RichText text={'- [ ] Scales\n- [x] Arpeggios'} />)
    const [open, done] = screen.getAllByRole('checkbox') as HTMLInputElement[]
    expect(open).not.toBeChecked()
    expect(done).toBeChecked()
    expect(open).toBeDisabled()
    expect(screen.getByText('Scales')).toBeInTheDocument()
  })

  it('reports the source line of the box pressed', async () => {
    const onToggleTask = vi.fn()
    render(<RichText text={'## Topics\n\n- [ ] Scales\n- [x] Arpeggios'} onToggleTask={onToggleTask} />)
    await userEvent.click(screen.getByText('Arpeggios'))
    expect(onToggleTask).toHaveBeenCalledWith(3)
  })
})

describe('toggleTask', () => {
  it('ticks and unticks only the line named', () => {
    const text = '- [ ] Scales\n- [x] Arpeggios\n1. [ ] Etude'
    expect(toggleTask(text, 0)).toBe('- [x] Scales\n- [x] Arpeggios\n1. [ ] Etude')
    expect(toggleTask(text, 1)).toBe('- [ ] Scales\n- [ ] Arpeggios\n1. [ ] Etude')
    expect(toggleTask(text, 2)).toBe('- [ ] Scales\n- [x] Arpeggios\n1. [x] Etude')
  })

  it('leaves a line that is not a task item alone', () => {
    expect(toggleTask('Read [ ] later', 0)).toBe('Read [ ] later')
    expect(toggleTask('- [ ] Scales', 5)).toBe('- [ ] Scales')
  })
})
