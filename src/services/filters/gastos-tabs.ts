import type { UrlPeriod } from '../../models'
import { pathForView } from '../../routes'
import {
  fromUrlPeriod,
  resumenPeriodToSearch,
  toUrlPeriod,
  type ResumenPeriod,
} from './resumen-period'
import { DEFAULT_URL_FILTERS, serializeFilterParams } from './url-filters'

// The two tab links of the Gastos page (ADR-0009). Each carries the period
// being shown on the page you are leaving, and nothing else: no filter of
// Movimientos means anything on Resumen.
export function gastosTabs(
  // The page you are on and the period it shows (Resumen's default included).
  source:
    | { from: 'resumen'; period?: ResumenPeriod }
    | { from: 'movimientos'; period?: UrlPeriod }
): { resumen: string; movimientos: string } {
  const resumen =
    source.from === 'movimientos' ? fromUrlPeriod(source.period) : undefined
  const query =
    source.from === 'resumen' && source.period
      ? serializeFilterParams({
          ...DEFAULT_URL_FILTERS,
          period: toUrlPeriod(source.period),
        })
      : ''
  return {
    resumen: `${pathForView('overview')}${resumen ? resumenPeriodToSearch(resumen) : ''}`,
    movimientos: `${pathForView('transactions')}${query ? `?${query}` : ''}`,
  }
}
