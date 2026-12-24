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
export function gastosTabs({
  resumen,
  movimientos,
}: {
  // The Resumen period shown (the default included).
  resumen?: ResumenPeriod
  // The Movimientos period shown.
  movimientos?: UrlPeriod
}): { resumen: string; movimientos: string } {
  const carried = fromUrlPeriod(movimientos)
  const query = resumen
    ? serializeFilterParams({
        ...DEFAULT_URL_FILTERS,
        period: toUrlPeriod(resumen),
      })
    : ''
  return {
    resumen: `${pathForView('overview')}${carried ? resumenPeriodToSearch(carried) : ''}`,
    movimientos: `${pathForView('transactions')}${query ? `?${query}` : ''}`,
  }
}
