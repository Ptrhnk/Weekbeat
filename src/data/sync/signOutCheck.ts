import { db } from '@/data/db'

/**
 * Why signing out must wait, or null when it can go ahead. Runs after the row
 * sync and the audio upload: signing out empties the device, so anything not
 * yet on the server here would be lost for good.
 *
 * A log entry still dirty after a successful sync means the server has no log
 * table (migration 0002 not run): retrying won't help, so the message says
 * what will. A recording still pending is usually a connection problem.
 */
export async function signOutBlocker(): Promise<string | null> {
  const unsyncedEntries = await db.logEntries.filter((e) => e.dirty).count()
  if (unsyncedEntries > 0) {
    return "Your practice log isn't backed up yet. Run the practice log setup in Supabase, then sign out."
  }
  const pendingAudio = await db.audio.filter((a) => !a.removed && !a.uploaded && a.blob !== null).count()
  if (pendingAudio > 0) return 'Some recordings are not backed up yet. Check your connection and try again.'
  return null
}
