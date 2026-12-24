import type { UrlPeriod } from './url-filters'

const MONTHS_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]

// Transaction dates are calendar days at UTC midnight (#58): months and the
// newest row are read in UTC, the same calendar months Resumen sums — so a
// drill-through holds exactly the rows of the number clicked. The period's
// day bounds live with the filter (periodDateRange in transaction-filter).
export function getPeriodLabel(period: UrlPeriod): string {
  if (period.mode === 'month') return `${MONTHS_ES[period.m]} ${period.y}`
  if (period.mode === 'recent') return `Últimos ${period.n} meses`
  if (period.mode === 'all') return 'Todo el período'
  if (period.mode === 'range') {
    // Exactly one calendar year (what Resumen's Año carries over): its year.
    const year = period.from.match(/^(\d{4})-01-01$/)?.[1]
    if (year && period.to === `${year}-12-31`) return year
    const f = period.from
      ? period.from.slice(8) + '/' + period.from.slice(5, 7)
      : '…'
    const t = period.to ? period.to.slice(8) + '/' + period.to.slice(5, 7) : '…'
    return `${f} → ${t}`
  }
  return 'Período'
}

// A 'YYYY-MM' month named mid-sentence: "nov. 2025" (lowercase, CONTEXT.md).
export function shortMonthLabel(key: string): string {
  return new Intl.DateTimeFormat('es-UY', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
    .format(new Date(`${key}-01T00:00:00.000Z`))
    .toLowerCase()
}

const monthFormat = (month: 'long' | 'short', year = false) =>
  new Intl.DateTimeFormat('es-UY', {
    month,
    ...(year && { year: 'numeric' as const }),
    timeZone: 'UTC',
  })
const LONG_MONTH = monthFormat('long')
const SHORT_MONTH = monthFormat('short')
const LONG_MONTH_YEAR = monthFormat('long', true)
const monthStart = (key: string) => new Date(`${key}-01T00:00:00.000Z`)

// A 'YYYY-MM' month's name, lowercase: "marzo".
export function longMonthName(key: string): string {
  return LONG_MONTH.format(monthStart(key)).toLowerCase()
}

// Its short name without the dot: "mar".
export function shortMonthName(key: string): string {
  return SHORT_MONTH.format(monthStart(key)).replace('.', '').toLowerCase()
}

// Its name and year: "marzo de 2026".
export function longMonthLabel(key: string): string {
  return LONG_MONTH_YEAR.format(monthStart(key)).toLowerCase()
}

// A file's span, "mar. 2025 – dic. 2025" (en dash); one month → "nov. 2025".
export function monthSpanLabel(from: string, to: string): string {
  const start = shortMonthLabel(from.slice(0, 7))
  const end = shortMonthLabel(to.slice(0, 7))
  return start === end ? start : `${start} – ${end}`
}
