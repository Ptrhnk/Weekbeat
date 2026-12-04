import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { RichText } from './RichText'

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
})
