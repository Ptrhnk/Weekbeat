import { ActivitySuggester, type ActivitySuggesterProps } from './ActivitySuggester'

export type SlotSheetProps = Omit<ActivitySuggesterProps, 'className'>

/** The phone shell: the same suggester, as a bottom sheet. */
export function SlotSheet(props: SlotSheetProps) {
  return <ActivitySuggester {...props} className="sheet" />
}
