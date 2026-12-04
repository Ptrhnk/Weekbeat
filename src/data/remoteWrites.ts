/**
 * Tells listeners that a sync pull has just written rows. Undo history uses it
 * to treat those rows as the new starting point rather than as an edit: undoing
 * a pull would push deletions of another device's work back to the server.
 */
type Listener = () => void
const listeners = new Set<Listener>()

export function onRemoteWrite(listener: Listener): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function notifyRemoteWrite(): void {
  for (const listener of listeners) listener()
}
