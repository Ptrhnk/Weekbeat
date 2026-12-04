import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { SyncState } from '@/app/useSync'
import { SignInDialog } from './SignInDialog'
import { SyncControl } from './SyncControl'

function state(over: Partial<SyncState> = {}): SyncState {
  return {
    session: null,
    configured: true,
    signIn: vi.fn().mockResolvedValue({ error: null }),
    signInWithGithub: vi.fn().mockResolvedValue({ error: null }),
    signOut: vi.fn().mockResolvedValue(undefined),
    syncNow: vi.fn().mockResolvedValue(undefined),
    ...over,
  } as SyncState
}

describe('SignInDialog', () => {
  it('offers a provider and the magic link', () => {
    render(<SignInDialog state={state()} onClose={vi.fn()} />)
    expect(screen.getByRole('button', { name: /continue with github/i })).toBeInTheDocument()
    expect(screen.getByLabelText('email')).toBeInTheDocument()
  })

  it('starts the provider redirect', async () => {
    const s = state()
    render(<SignInDialog state={s} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /continue with github/i }))
    expect(s.signInWithGithub).toHaveBeenCalled()
  })

  it('sends a magic link and says so', async () => {
    const s = state()
    render(<SignInDialog state={s} onClose={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('email'), 'me@example.com')
    await userEvent.click(screen.getByRole('button', { name: /email me a link/i }))

    expect(s.signIn).toHaveBeenCalledWith('me@example.com')
    expect(await screen.findByRole('status')).toHaveTextContent(/check your email/i)
  })

  it('surfaces a provider that is not enabled, rather than failing silently', async () => {
    const s = state({
      signInWithGithub: vi.fn().mockResolvedValue({ error: 'Unsupported provider' }),
    })
    render(<SignInDialog state={s} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /continue with github/i }))
    expect(await screen.findByRole('status')).toHaveTextContent('Unsupported provider')
  })

  it('closes on Escape, on the backdrop, and on its ×', async () => {
    const onClose = vi.fn()
    const { container } = render(<SignInDialog state={state()} onClose={onClose} />)

    await userEvent.click(screen.getByRole('dialog', { name: 'Sign in to sync' }))
    expect(onClose).not.toHaveBeenCalled()

    await userEvent.keyboard('{Escape}')
    await userEvent.click(container.querySelector('.modal-overlay')!)
    await userEvent.click(screen.getByRole('button', { name: 'close' }))
    expect(onClose).toHaveBeenCalledTimes(3)
  })
})

describe('SyncControl', () => {
  it('keeps the form out of the bar until asked', async () => {
    render(<SyncControl state={state()} />)
    expect(screen.queryByLabelText('email')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /sign in to sync/i }))
    expect(screen.getByRole('dialog', { name: 'Sign in to sync' })).toBeInTheDocument()
  })

  it('names the signed-in account on the photo only, with no dialog', () => {
    render(<SyncControl state={state({
      session: { user: { email: 'me@example.com' } } as never,
    })} />)
    expect(screen.queryByText('me@example.com')).not.toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Synced as me@example.com' })).toHaveAttribute('data-tip', 'Synced as me@example.com')
    expect(screen.getByRole('button', { name: /sign out/i })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('renders nothing at all in a build without sync', () => {
    const { container } = render(<SyncControl state={state({ configured: false })} />)
    expect(container).toBeEmptyDOMElement()
  })
})
