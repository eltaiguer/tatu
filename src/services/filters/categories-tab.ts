// The tab of Categorías (`/categorias`, `?ver=reglas`, `?ver=hogar`): the
// token lives here and nowhere else. Anything unreadable is the first tab.
export type CategoriesTab = 'categorias' | 'reglas' | 'hogar'

const TAB_PARAM = 'ver'
// The tabs that carry a token; the first tab is the absence of one.
const TABS = ['reglas', 'hogar'] as const

export function categoriesTabFromSearch(search: string): CategoriesTab {
  const value = new URLSearchParams(search).get(TAB_PARAM)
  return TABS.find((tab) => tab === value) ?? 'categorias'
}

export function categoriesTabToSearch(tab: CategoriesTab): string {
  return tab === 'categorias' ? '' : `?${TAB_PARAM}=${tab}`
}
