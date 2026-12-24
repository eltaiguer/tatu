import type { View } from './components/AppSidebar'

const VIEW_PATHS: Record<View, string> = {
  overview: '/',
  transactions: '/transacciones',
  insights: '/insights',
  categories: '/categorias',
  settings: '/configuracion',
}

const VIEW_TITLES: Record<View, string> = {
  overview: 'Gastos',
  transactions: 'Movimientos · Gastos',
  insights: 'Insights',
  categories: 'Categorías',
  settings: 'Configuración',
}

export function pathForView(view: View): string {
  return VIEW_PATHS[view]
}

// Re-selecting the current view keeps its query only where the query holds
// the user's filters (Movimientos); Resumen's is a period and Insights' a
// mode, so they go back to their defaults. The sidebar never reselects
// Movimientos (its Gastos entry opens Resumen), but a link with no filters
// (`go('transactions', '')`) from Movimientos itself still must not clear them.
export function keepsQueryOnReselect(view: View): boolean {
  return view === 'transactions'
}

export function titleForView(view: View): string {
  return `${VIEW_TITLES[view]} · Tatú`
}

// Case- and trailing-slash-insensitive, so links mangled by chat/email
// clients still land. Unknown paths fall back to Resumen without a redirect
// (a redirect could strip a password-recovery hash before Supabase reads it).
export function viewFromPath(pathname: string): View {
  const normalized = pathname.toLowerCase().replace(/\/+$/, '') || '/'
  const match = (Object.keys(VIEW_PATHS) as View[]).find(
    (view) => VIEW_PATHS[view] === normalized
  )
  return match ?? 'overview'
}
