import type { WikilinkSearchHandler } from './types.ts'
import { AutocompleteMenu, useAutocomplete } from './wordgard-autocomplete.tsx'

export function WikilinkMenu({ onWikilinkSearch }: { onWikilinkSearch: WikilinkSearchHandler }) {
  const menu = useAutocomplete('wikilink', onWikilinkSearch)
  const rows = menu.items.map((item) => ({
    id: item.target,
    label: item.label ?? item.target,
    text: '[[' + item.target + ']]',
    detail: item.detail,
    onSelect: item.onSelect,
  }))
  return (
    <AutocompleteMenu
      key={menu.match?.query}
      {...menu}
      rows={rows}
      empty={menu.loading ? 'Loading...' : 'No notes found'}
    />
  )
}
