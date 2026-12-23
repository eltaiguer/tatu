// PROTOTYPE (throwaway) — the numbers of the new Resumen. One question per
// block, asked of the user's own rules: what counts (isCountedExpense), what
// is Hogar (householdExpenses: row → merchant rule → category default), which
// months are fully imported (monthCoverage). Averages use complete months
// only, so a half-imported month never drags them down.
// Personal = everything that isn't Hogar, Sin categoría included (`uncat`
// says how much of it is unreviewed).

import type { Currency, Transaction, UrlPeriod } from '../../../models'
import type { HouseholdRules } from '../../../models/household'
import { resolveCategory } from '../../../services/categories/category-registry'
import { monthCoverage } from '../../../services/charts/complete-months'
import { convert } from '../../../services/currency/convert'
import { householdExpenses } from '../../../services/household/household'
import { countReviewRows } from '../../../services/import/import-review'
import { isCountedExpense } from '../../../services/spending/spending-rules'
import { ACCOUNT_LABELS } from '../../../utils/account-display'
import { toMonthKey, todayAsUtcDate } from '../../../utils/date-utils'

export type Part = 'hogar' | 'personal'

export interface Split {
  hogar: number
  personal: number
  total: number
  uncat: number // the part of `personal` that is Sin categoría
}

const zero = (): Split => ({ hogar: 0, personal: 0, total: 0, uncat: 0 })
const addTo = (s: Split, part: Part, v: number, uncat: boolean) => {
  s[part] += v
  s.total += v
  if (uncat) s.uncat += v
}
const sum = (splits: Split[]): Split => {
  const s = zero()
  for (const x of splits) {
    s.hogar += x.hogar
    s.personal += x.personal
    s.total += x.total
    s.uncat += x.uncat
  }
  return s
}
const scale = (s: Split, k: number): Split => ({
  hogar: s.hogar * k,
  personal: s.personal * k,
  total: s.total * k,
  uncat: s.uncat * k,
})

// UrlPeriod months are 0-based.
export const monthPeriod = (key: string): UrlPeriod => ({
  mode: 'month',
  y: Number(key.slice(0, 4)),
  m: Number(key.slice(5, 7)) - 1,
})
export const yearPeriod = (year: string): UrlPeriod => ({
  mode: 'range',
  from: `${year}-01-01`,
  to: `${year}-12-31`,
})

export interface MonthInfo {
  month: string // YYYY-MM
  spend: Split
  complete: boolean
  missing: string[] // account labels whose statement is missing / partial
}

export interface CategoryLine {
  id: string
  label: string
  icon: string
  color: string
  value: Split // year: monthly average; month: that month
  total: number // year: year total; month: same as value.total
  baseline: number | null // month: average over the baseline months
}

export interface Average {
  split: Split
  n: number // complete months used; 0 = none complete, months with data
}

export function buildOverview(
  transactions: Transaction[],
  rules: HouseholdRules,
  home: Currency,
  fx: number
) {
  const hogarIds = new Set(
    householdExpenses(transactions, rules).map((tx) => tx.id)
  )
  const coverage = monthCoverage(transactions, toMonthKey(todayAsUtcDate()))
  const coverageOf = new Map(coverage.map((c) => [c.month, c]))
  const expenses = transactions.filter(isCountedExpense).map((tx) => {
    const category = resolveCategory(tx.category).id
    return {
      month: toMonthKey(tx.date),
      part: (hogarIds.has(tx.id) ? 'hogar' : 'personal') as Part,
      category,
      uncat: category === 'uncategorized',
      value: convert(tx.amount, tx.currency, home, fx),
    }
  })

  const byMonth = new Map<string, Split>()
  for (const e of expenses) {
    const s = byMonth.get(e.month) ?? zero()
    addTo(s, e.part, e.value, e.uncat)
    byMonth.set(e.month, s)
  }
  const info = (month: string): MonthInfo => {
    const c = coverageOf.get(month)
    return {
      month,
      spend: byMonth.get(month) ?? zero(),
      complete: c?.complete ?? false,
      missing: (c?.missing ?? []).map((a) => ACCOUNT_LABELS[a]),
    }
  }
  const months: MonthInfo[] = [...byMonth.keys()].sort().map(info)
  const isComplete = (m: string) => coverageOf.get(m)?.complete ?? false
  const years = [...new Set(months.map((m) => m.month.slice(0, 4)))]
  const newestComplete =
    [...months].reverse().find((m) => m.complete)?.month ?? null

  const average = (keys: string[]): Average | null => {
    const done = keys.filter(isComplete)
    if (done.length === 0) return null
    return {
      split: scale(sum(done.map((k) => info(k).spend)), 1 / done.length),
      n: done.length,
    }
  }

  // Lines for every category with spend in the listed months OR in the
  // baseline: a category that stopped shows up at 0 (▼100%).
  const categoryLines = (
    listed: string[],
    averagedOver: string[],
    baselineMonths: string[]
  ): CategoryLine[] => {
    const value = new Map<string, Split>()
    const total = new Map<string, number>()
    const base = new Map<string, number>()
    for (const e of expenses) {
      if (averagedOver.includes(e.month)) {
        const s = value.get(e.category) ?? zero()
        addTo(s, e.part, e.value, e.uncat)
        value.set(e.category, s)
      }
      if (listed.includes(e.month))
        total.set(e.category, (total.get(e.category) ?? 0) + e.value)
      if (baselineMonths.includes(e.month))
        base.set(e.category, (base.get(e.category) ?? 0) + e.value)
    }
    const ids = new Set([...value.keys(), ...total.keys(), ...base.keys()])
    const divisor = Math.max(averagedOver.length, 1)
    return [...ids]
      .map((id) => {
        const def = resolveCategory(id)
        return {
          id,
          label: def.label,
          icon: def.icon,
          color: def.color,
          value: scale(value.get(id) ?? zero(), 1 / divisor),
          total: total.get(id) ?? 0,
          baseline: baselineMonths.length
            ? (base.get(id) ?? 0) / baselineMonths.length
            : null,
        }
      })
      .sort((a, b) => b.value.total - a.value.total || b.total - a.total)
  }

  return {
    months,
    years,
    newestComplete,

    year(year: string) {
      const keys = months
        .filter((m) => m.month.startsWith(year))
        .map((m) => m.month)
      const done = keys.filter(isComplete)
      const total = sum(keys.map((k) => info(k).spend))
      // No complete month yet: average over the months with data (n = 0).
      const average_: Average | null =
        average(keys) ??
        (keys.length ? { split: scale(total, 1 / keys.length), n: 0 } : null)
      return {
        months: Array.from({ length: 12 }, (_, i) =>
          info(`${year}-${String(i + 1).padStart(2, '0')}`)
        ),
        total,
        average: average_,
        incomplete: keys.filter((k) => !isComplete(k)).map(info),
        categories: categoryLines(keys, done.length ? done : keys, []),
        reviewCount: countReviewRows(transactions, {
          review: true,
          period: yearPeriod(year),
        }),
      }
    },

    month(month: string) {
      // Baseline: the (up to) 12 complete months before this one.
      const before = months
        .filter((m) => m.month < month && m.complete)
        .slice(-12)
        .map((m) => m.month)
      return {
        ...info(month),
        baseline: average(before),
        categories: categoryLines([month], [month], before),
        reviewCount: countReviewRows(transactions, {
          review: true,
          period: monthPeriod(month),
        }),
      }
    },
  }
}

export type OverviewModel = ReturnType<typeof buildOverview>
