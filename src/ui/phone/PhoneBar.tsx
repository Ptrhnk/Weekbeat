import { ChevronDown, Settings } from 'lucide-react'
import type { SyncState } from '@/app/useSync'
import type { Routine } from '@/domain/types'
import { SyncControl } from '@/ui/sync/SyncControl'
import './phone.css'

export type PhoneBarProps = {
  routine: Routine
  sync: SyncState
  /** Opens the tile overview, which is how a routine is switched. */
  onOpenRoutines: () => void
  onOpenSettings: () => void
  onOpenAbout: () => void
}

/**
 * The phone had no chrome at all: no way in to an account, and no way to reach
 * a second routine — the week you landed on was the week you had. One row, and
 * everything on it goes somewhere that already exists on the desktop.
 */
export function PhoneBar({ routine, sync, onOpenRoutines, onOpenSettings, onOpenAbout }: PhoneBarProps) {
  return (
    <div className="phone-bar">
      <button type="button" className="phone-bar__logo" aria-label="About Weekbeat" onClick={onOpenAbout}>
        <img src="/logo.svg" alt="" width={22} height={22} />
      </button>

      <button
        type="button"
        className="phone-bar__routine"
        aria-label={`Routine: ${routine.name}`}
        onClick={onOpenRoutines}
      >
        <span className="phone-bar__name">{routine.name}</span>
        <ChevronDown size={14} aria-hidden />
      </button>

      {/* Same control the desktop bar carries; the address is hidden by CSS at
          this width, leaving the avatar to say who is signed in. */}
      <SyncControl state={sync} />

      <button
        type="button"
        className="phone-bar__settings"
        aria-label="Routine settings"
        onClick={onOpenSettings}
      >
        <Settings size={17} />
      </button>
    </div>
  )
}
