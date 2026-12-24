import type { Transaction } from '../../models'
import { toMonthKey } from '../../utils/date-utils'
import type { SpendOverview } from '../charts/spend-overview'
import { longMonthLabel } from './period-label'
import type { UrlPeriod } from './url-filters'

// What Resumen covers (ADR-0008): a year (Año, the default) or a month (Mes),
// kept in the URL as `?periodo=2025` / `?periodo=2025-11` on `/`. Month keys
// are 'YYYY-MM' strings, 1-based like toMonthKey; Transacciones' UrlPeriod is
// 0-based: convert ONLY in toUrlPeriod.

export type ResumenScale = 'year' | 'month'
export type ResumenPeriod =
  | { scale: 'year'; year: string } // 'YYYY'
  | { scale: 'month'; month: string } // 'YYYY-MM'

type OverviewShape = Pick<
  SpendOverview,
  'months' | 'years' | 'newestComplete' | 'newestCounted'
>

const PARAM = 'periodo'
const YEAR = /^(\d{4})$/
const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/

export function resumenPeriodFromSearch(
  search: string
): ResumenPeriod | undefined {
  const value = new URLSearchParams(search).get(PARAM)
  if (value === null) return undefined
  if (YEAR.test(value)) return { scale: 'year', year: value }
  if (MONTH.test(value)) return { scale: 'month', month: value }
  return undefined
}

export function resumenPeriodToSearch(period: ResumenPeriod): string {
  return `?${PARAM}=${period.scale === 'year' ? period.year : period.month}`
}

export function toUrlPeriod(period: ResumenPeriod): UrlPeriod {
  if (period.scale === 'year') {
    return {
      mode: 'range',
      from: `${period.year}-01-01`,
      to: `${period.year}-12-31`,
    }
  }
  return {
    mode: 'month',
    y: Number(period.month.slice(0, 4)),
    m: Number(period.month.slice(5, 7)) - 1,
  }
}

// The other way, for the Gastos tab link from Movimientos: only a month or
// exactly one calendar year has a Resumen equivalent; anything else (all
// time, last N months, other ranges, no period) leaves Resumen on its default.
export function fromUrlPeriod(
  period: UrlPeriod | undefined
): ResumenPeriod | undefined {
  if (period?.mode === 'month') {
    return {
      scale: 'month',
      month: `${period.y}-${String(period.m + 1).padStart(2, '0')}`,
    }
  }
  if (period?.mode === 'range') {
    const year = period.from.match(/^(\d{4})-01-01$/)?.[1]
    if (year && period.to === `${year}-12-31`) return { scale: 'year', year }
  }
  return undefined
}

export function inResumenPeriod(
  tx: Pick<Transaction, 'date'>,
  period: ResumenPeriod
): boolean {
  const key = toMonthKey(tx.date)
  return period.scale === 'year'
    ? key.startsWith(`${period.year}-`)
    : key === period.month
}

export function resumenPeriodLabel(period: ResumenPeriod): string {
  if (period.scale === 'year') return period.year
  return longMonthLabel(period.month)
}

// The period shown: the requested one when it lies in the data, else the year
// of the newest complete month (else of the newest month with a counted row).
// null = no data at all.
export function resolveResumenPeriod(
  requested: ResumenPeriod | undefined,
  overview: OverviewShape
): ResumenPeriod | null {
  if (requested?.scale === 'year' && overview.years.includes(requested.year)) {
    return requested
  }
  if (
    requested?.scale === 'month' &&
    overview.months.some((m) => m.month === requested.month)
  ) {
    return requested
  }
  const base = overview.newestComplete ?? overview.newestCounted
  return base ? { scale: 'year', year: base.slice(0, 4) } : null
}

// One step over the years with data, or over every month from the first to
// the last with data (gap months included). null = no further.
export function stepResumenPeriod(
  period: ResumenPeriod,
  dir: -1 | 1,
  overview: OverviewShape
): ResumenPeriod | null {
  if (period.scale === 'year') {
    const next = overview.years[overview.years.indexOf(period.year) + dir]
    return overview.years.includes(period.year) && next !== undefined
      ? { scale: 'year', year: next }
      : null
  }
  const at = overview.months.findIndex((m) => m.month === period.month)
  const next = at === -1 ? undefined : overview.months[at + dir]
  return next ? { scale: 'month', month: next.month } : null
}

// Año → Mes: the year's newest complete month, else its newest month with a
// counted row, else its last month with data. Mes → Año: the month's year.
export function withResumenScale(
  period: ResumenPeriod,
  scale: ResumenScale,
  overview: OverviewShape
): ResumenPeriod {
  if (period.scale === scale) return period
  if (period.scale === 'month') {
    return { scale: 'year', year: period.month.slice(0, 4) }
  }
  const inYear = overview.months.filter((m) =>
    m.month.startsWith(`${period.year}-`)
  )
  const pick =
    [...inYear].reverse().find((m) => m.complete) ??
    [...inYear].reverse().find((m) => m.spend.total > 0 || m.income !== 0) ??
    inYear[inYear.length - 1] ??
    overview.months[overview.months.length - 1]
  return pick
    ? { scale: 'month', month: pick.month }
    : // No data at all: the caller shows an empty state, never this.
      { scale: 'month', month: `${period.year}-01` }
}
