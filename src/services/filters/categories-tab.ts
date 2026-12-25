// The tab of Categorías (`/categorias`, `?ver=reglas`, `?ver=hogar`): the
// token lives here and nowhere else. Anything unreadable is the first tab.
export type CategoriesTab = 'categorias' | 'reglas' | 'hogar'

const TAB_PARAM = 'ver'
const TAB_VALUES: Record<Exclude<CategoriesTab, 'categorias'>, string> = {
  reglas: 'reglas',
  hogar: 'hogar',
}

export function categoriesTabFromSearch(search: string): CategoriesTab {
  const value = new URLSearchParams(search).get(TAB_PARAM)
  if (value === TAB_VALUES.reglas) return 'reglas'
  if (value === TAB_VALUES.hogar) return 'hogar'
  return 'categorias'
}

export function categoriesTabToSearch(tab: CategoriesTab): string {
  return tab === 'categorias' ? '' : `?${TAB_PARAM}=${TAB_VALUES[tab]}`
}
