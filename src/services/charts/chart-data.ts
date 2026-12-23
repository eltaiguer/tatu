import { Category } from '../../models'
import type { Currency, Transaction } from '../../models'
import {
  countsTowardTotals,
  isCountedExpense,
  isCountedIncome,
  sumCountedTotals,
} from '../spending/spending-rules'
import { groupByMerchant } from '../merchants/merchant-key'
import { normalizeCategoryId } from '../categories/category-aliases'
import { convert } from '../currency/convert'
import { toMonthKey } from '../../utils/date-utils'

export interface CategorySpendingDatum {
  category: string
  total: number
  // Number of expense rows summed into `total` (same filter).
  count: number
}

export interface MonthlyTrendDatum {
  month: string
  income: number
  expense: number
  net: number
}

// --- Multicurrency converting selectors ---
// All functions below accept (transactions, homeCurrency, fxRate) and
// convert every amount to homeCurrency before aggregating.

export function buildCategorySpendingConverted(
  transactions: Transaction[],
  homeCurrency: Currency,
  fxRate: number
): CategorySpendingDatum[] {
  const grouped = new Map<string, { total: number; count: number }>()

  transactions.forEach((tx) => {
    if (!isCountedExpense(tx)) return
    // Same id Categorías and the Transacciones filter use, so a category row
    // links to exactly the rows it sums.
    const category = normalizeCategoryId(tx.category)
    const converted = convert(tx.amount, tx.currency, homeCurrency, fxRate)
    const entry = grouped.get(category) ?? { total: 0, count: 0 }
    entry.total += converted
    entry.count += 1
    grouped.set(category, entry)
  })

  return Array.from(grouped.entries())
    .map(([category, { total, count }]) => ({ category, total, count }))
    .sort((a, b) => b.total - a.total)
}

// The middle value; an even count takes the mean of the two middle ones.
export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid]
}

export function buildMonthlyTrendsConverted(
  transactions: Transaction[],
  homeCurrency: Currency,
  fxRate: number
): MonthlyTrendDatum[] {
  const byMonth = new Map<string, Transaction[]>()
  for (const tx of transactions) {
    if (!countsTowardTotals(tx)) continue
    const month = toMonthKey(tx.date)
    const rows = byMonth.get(month)
    if (rows) rows.push(tx)
    else byMonth.set(month, [tx])
  }

  return Array.from(byMonth, ([month, rows]) => ({
    month,
    ...sumCountedTotals(rows, homeCurrency, fxRate),
  })).sort((a, b) => a.month.localeCompare(b.month))
}

export function uncategorizedIncome(
  transactions: Transaction[],
  homeCurrency: Currency,
  fxRate: number
): { total: number; count: number } {
  let total = 0
  let count = 0
  for (const tx of transactions) {
    // The same predicates as the Transacciones list the nudge opens
    // (isCountedIncome + the normalized id), so the count equals its rows.
    if (!isCountedIncome(tx)) continue
    if (normalizeCategoryId(tx.category) !== Category.Uncategorized) continue
    total += convert(tx.amount, tx.currency, homeCurrency, fxRate)
    count += 1
  }
  return { total, count }
}

export interface SavingsSummary {
  // Median monthly net — the "typical month", robust to one-off inflows.
  typicalNet: number
  meanNet: number
  positiveMonths: number
  totalMonths: number
  // Month whose net pulls the mean to the opposite sign of the median, so the
  // card can explain why the average looks different from the typical month.
  outlier: { month: string; net: number } | null
}

export function summarizeSavings(
  months: { month: string; net: number }[]
): SavingsSummary {
  const totalMonths = months.length
  if (totalMonths === 0) {
    return {
      typicalNet: 0,
      meanNet: 0,
      positiveMonths: 0,
      totalMonths: 0,
      outlier: null,
    }
  }

  const nets = months.map((m) => m.net).sort((a, b) => a - b)
  const mid = Math.floor(totalMonths / 2)
  const typicalNet =
    totalMonths % 2 === 0 ? (nets[mid - 1] + nets[mid]) / 2 : nets[mid]
  const meanNet = nets.reduce((s, n) => s + n, 0) / totalMonths
  const positiveMonths = months.filter((m) => m.net >= 0).length

  // The month that pulled the mean across zero must lie in the mean's
  // direction: the largest net when the mean is positive, the smallest when
  // negative.
  const outlier =
    meanNet >= 0 !== typicalNet >= 0
      ? months.reduce((pick, m) =>
          meanNet >= 0
            ? m.net > pick.net
              ? m
              : pick
            : m.net < pick.net
              ? m
              : pick
        )
      : null

  return {
    typicalNet,
    meanNet,
    positiveMonths,
    totalMonths,
    outlier: outlier ? { month: outlier.month, net: outlier.net } : null,
  }
}

export interface MerchantSpendDatum {
  key: string
  label: string
  total: number
  count: number
  categoryId: string
}

// Spend per merchant over counted expenses, in the home currency, grouped by
// THE merchant key (services/merchants/merchant-key.ts) — the same key the
// Transacciones merchant filter matches on, so a row opens exactly what it
// sums. Sorted by total, largest first; ties by key, so the order (which
// feeds InsightInput and its hash) never depends on the input order.
export function buildMerchantSpendingConverted(
  transactions: Transaction[],
  homeCurrency: Currency,
  fxRate: number
): MerchantSpendDatum[] {
  return groupByMerchant(transactions.filter(isCountedExpense))
    .map(({ key, label, transactions: rows }) => {
      let total = 0
      let latest = rows[0]
      for (const tx of rows) {
        total += convert(tx.amount, tx.currency, homeCurrency, fxRate)
        if (tx.date > latest.date) latest = tx
      }
      return {
        key,
        label,
        total,
        count: rows.length,
        categoryId: latest.category ?? 'uncategorized',
      }
    })
    .sort((a, b) => b.total - a.total || a.key.localeCompare(b.key))
}

// Round, evenly spaced axis ticks (steps of 1/2/2.5/5 × 10^n) that always
// include zero, so abbreviated labels like "US$ 10k" never look uneven.
export function niceTicks(min: number, max: number, count = 5): number[] {
  const lo = Math.min(min, 0)
  const hi = Math.max(max, 0)
  if (lo === hi) return [0]

  const rough = (hi - lo) / Math.max(count - 1, 1)
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const residual = rough / magnitude
  const step =
    magnitude *
    (residual <= 1
      ? 1
      : residual <= 2
        ? 2
        : residual <= 2.5
          ? 2.5
          : residual <= 5
            ? 5
            : 10)

  const first = Math.floor(lo / step)
  const last = Math.ceil(hi / step)
  const ticks: number[] = []
  for (let i = first; i <= last; i++) ticks.push(i * step)
  return ticks
}
