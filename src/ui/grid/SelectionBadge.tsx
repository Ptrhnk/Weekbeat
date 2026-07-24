export type SelectionBadgeProps = {
  count: number
  onClear: () => void
}

/** Floating hint that a group of instances is selected, with a way to clear it. */
export function SelectionBadge({ count, onClear }: SelectionBadgeProps) {
  if (count === 0) return null
  return (
    <div className="selection-badge" role="status">
      <span>{count} selected</span>
      <button type="button" onClick={onClear}>Clear</button>
    </div>
  )
}
