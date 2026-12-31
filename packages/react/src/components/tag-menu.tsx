import type { TagSearchHandler } from './types.ts'
import { AutocompleteMenu, useAutocomplete } from './wordgard-autocomplete.tsx'

export function TagMenu({ onTagSearch }: { onTagSearch: TagSearchHandler }) {
  const menu = useAutocomplete('tag', onTagSearch)
  const rows = menu.items.map((item) => ({
    id: item.tag,
    label: item.label ?? '#' + item.tag,
    text: '#' + item.tag + ' ',
    detail: item.detail,
    onSelect: item.onSelect,
  }))
  return (
    <AutocompleteMenu
      key={menu.match?.query}
      {...menu}
      rows={rows}
      empty={menu.loading ? 'Loading...' : 'No tags found'}
    />
  )
}
