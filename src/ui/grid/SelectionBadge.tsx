import { Icon } from '@/ui/icons/icons'

export type SelectionBadgeProps = {
  count: number
  onClear: () => void
  onEdit: () => void
  onDelete: () => void
}

/** Floating hint that a group of instances is selected, with batch edit/remove. */
export function SelectionBadge({ count, onClear, onEdit, onDelete }: SelectionBadgeProps) {
  if (count === 0) return null
  return (
    <div className="selection-badge" role="status">
      <span>{count} selected</span>
      <button type="button" className="selection-badge__icon" aria-label="edit selected" data-tip="Edit selected" onClick={onEdit}>
        <Icon name="pencil" size={16} />
      </button>
      <button type="button" className="selection-badge__icon selection-badge__icon--danger" aria-label="remove selected" data-tip="Remove selected" onClick={onDelete}>
        <Icon name="trash-2" size={16} />
      </button>
      <button type="button" onClick={onClear}>Clear</button>
    </div>
  )
}
