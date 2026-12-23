import type {
  Currency,
  FileType,
  HouseholdRules,
  Transaction,
} from '../../models'
import { normalizeCategoryId } from '../categories/category-aliases'
import { convert } from '../currency/convert'
import { householdExpenses } from '../household/household'
import {
  countsTowardTotals,
  isCountedExpense,
  isCountedIncome,
} from '../spending/spending-rules'
import { toMonthKey } from '../../utils/date-utils'
import { NOISE_FLOOR_USD } from './category-changes'
import { median } from './chart-data'
import { monthCoverage } from './complete-months'

// The numbers of the new Resumen (#315), from one place: per month, the spend
// split into Hogar and Personal (Sin categoría included in Personal), the
// income and whether the month is complete; per year and per month, the mes
// típico. Pure: no clock (`currentMonth` is an argument, like
// `monthCoverage`), no labels (category ids only — labels resolve at render,
// because custom categories can load after the first render).
//
// The mes típico is a median over complete months only: a year's own complete
// months, or the up to MAX_TYPICAL_MONTHS complete months before a month
// (older ones dropped, incomplete ones skipped, later ones never used). A
// complete month with no spend in a part counts as the real 0 it is. With no
// complete month there is no typical value (null), never a provisional
// average. Medians do not add up: Hogar's median plus Personal's is not the
// total's, and the categories' medians sum to nothing. Shares and bars come
// from totals, never from medians.
//
// How it relates to the medians the app already shows:
//
// | Number           | Today                                         | Here                                              | Same when                                    |
// | ---------------- | --------------------------------------------- | ------------------------------------------------- | -------------------------------------------- |
// | Hogar typical    | typicalMonth(...).median: complete months of  | year(y).typical.hogar / month(m).typical.hogar    | the windows hold the same complete months    |
// |                  | the last 12 months with data                  | (≤ 12 complete months before m)                   | (pinned in spend-overview.test.ts)           |
// | Category baseline| categoryChanges: median of up to 3 contiguous | month(m).categories[i].typical: median of ≤ 12    | m is the newest complete month with exactly  |
// |                  | complete months before the newest complete    | complete months before m                          | 3 contiguous complete months before it       |
// | Noise floor      | NOISE_FLOOR_USD in category-changes.ts        | the same constant                                 | always                                       |

export const MAX_TYPICAL_MONTHS = 12

export interface PartSpend {
  hogar: number
  personal: number
  total: number // hogar + personal
  personalUncategorized: number // the Sin categoría part of `personal`
}

export interface OverviewMonth {
  month: string // 'YYYY-MM'
  inData: boolean // listed by monthCoverage (first..last month with data)
  spend: PartSpend
  income: number
  incomeUncategorized: number
  net: number // income - spend.total
  complete: boolean
  inProgress: boolean // month >= currentMonth
  missing: FileType[]
  absent: FileType[]
}

export interface TypicalSpend {
  months: string[] // the complete months used, oldest first
  hogar: number
  personal: number
  total: number
  net: number
}

export interface Change {
  delta: number
  pct: number | null
  steady: boolean
}

export interface YearCategoryLine {
  category: string // normalizeCategoryId
  hogar: number
  personal: number
  total: number
  typical: number | null // null when the year has no complete month
}

export interface YearOverview {
  year: string
  months: OverviewMonth[] // 12, Jan..Dec
  total: PartSpend
  income: number
  incomeUncategorized: number
  net: number
  typical: TypicalSpend | null
  incomplete: OverviewMonth[] // inData && !complete, oldest first
  categories: YearCategoryLine[] // total > 0, by total desc then id
}

export interface MonthCategoryLine {
  category: string
  hogar: number
  personal: number
  total: number
  typical: number | null
  change: Change | null // only when the month is comparable
}

export interface MonthOverview extends OverviewMonth {
  typical: TypicalSpend | null
  comparable: boolean
  change: { hogar: Change; personal: Change; total: Change } | null
  categories: MonthCategoryLine[] // total desc, then typical desc, then id
}

export interface SpendOverview {
  months: OverviewMonth[] // every month monthCoverage lists, oldest first
  years: string[] // years those months fall in, oldest first
  newestComplete: string | null
  newestCounted: string | null // newest month with a countsTowardTotals row
  year(year: string): YearOverview
  month(month: string): MonthOverview
}

// The change rule `category-changes.ts` uses: a relative change only when the
// typical value is itself above the noise floor; a move under the floor is
// steady.
export function changeAgainst(
  value: number,
  typical: number,
  floor: number
): Change {
  const delta = value - typical
  return {
    delta,
    pct: typical >= floor ? delta / typical : null,
    steady: Math.abs(delta) < floor,
  }
}

const UNCATEGORIZED = 'uncategorized'

interface Cut {
  hogar: number
  personal: number
}

function emptySpend(): PartSpend {
  return { hogar: 0, personal: 0, total: 0, personalUncategorized: 0 }
}

function addSpend(into: PartSpend, from: PartSpend) {
  into.hogar += from.hogar
  into.personal += from.personal
  into.personalUncategorized += from.personalUncategorized
  into.total = into.hogar + into.personal
}

export function buildSpendOverview(
  transactions: Transaction[],
  householdRules: HouseholdRules,
  homeCurrency: Currency,
  fxRate: number,
  currentMonth: string
): SpendOverview {
  const coverage = monthCoverage(transactions, currentMonth)
  const household = new Set(
    householdExpenses(transactions, householdRules).map((tx) => tx.id)
  )
  const floor = convert(NOISE_FLOOR_USD, 'USD', homeCurrency, fxRate)

  // month -> category id -> the Hogar / Personal spend, in the home currency.
  const byCategory = new Map<string, Map<string, Cut>>()
  const income = new Map<string, { total: number; uncategorized: number }>()
  let newestCounted: string | null = null
  for (const tx of transactions) {
    if (!countsTowardTotals(tx)) continue
    const month = toMonthKey(tx.date)
    if (newestCounted === null || month > newestCounted) newestCounted = month
    const value = convert(tx.amount, tx.currency, homeCurrency, fxRate)
    const category = normalizeCategoryId(tx.category)
    if (isCountedExpense(tx)) {
      const cats = byCategory.get(month) ?? new Map<string, Cut>()
      const cut = cats.get(category) ?? { hogar: 0, personal: 0 }
      if (household.has(tx.id)) cut.hogar += value
      else cut.personal += value
      cats.set(category, cut)
      byCategory.set(month, cats)
    } else if (isCountedIncome(tx)) {
      const part = income.get(month) ?? { total: 0, uncategorized: 0 }
      part.total += value
      if (category === UNCATEGORIZED) part.uncategorized += value
      income.set(month, part)
    }
  }

  const spendOf = (month: string): PartSpend => {
    const spend = emptySpend()
    for (const [category, cut] of byCategory.get(month) ?? []) {
      spend.hogar += cut.hogar
      spend.personal += cut.personal
      if (category === UNCATEGORIZED)
        spend.personalUncategorized += cut.personal
    }
    spend.total = spend.hogar + spend.personal
    return spend
  }

  const overviewMonth = (month: string): OverviewMonth => {
    const c = coverage.find((m) => m.month === month)
    const spend = spendOf(month)
    const earned = income.get(month) ?? { total: 0, uncategorized: 0 }
    return {
      month,
      inData: c !== undefined,
      spend,
      income: earned.total,
      incomeUncategorized: earned.uncategorized,
      net: earned.total - spend.total,
      complete: c?.complete ?? false,
      inProgress: month >= currentMonth,
      missing: c?.missing ?? [],
      absent: c?.absent ?? [],
    }
  }

  const months = coverage.map((c) => overviewMonth(c.month))
  const completeMonths = months.filter((m) => m.complete)

  const typicalOf = (used: OverviewMonth[]): TypicalSpend | null =>
    used.length === 0
      ? null
      : {
          months: used.map((m) => m.month),
          hogar: median(used.map((m) => m.spend.hogar)),
          personal: median(used.map((m) => m.spend.personal)),
          total: median(used.map((m) => m.spend.total)),
          net: median(used.map((m) => m.net)),
        }

  // One category's own median over the given months (a month without it is 0).
  const categoryMedian = (category: string, used: OverviewMonth[]): number =>
    median(
      used.map((m) => {
        const cut = byCategory.get(m.month)?.get(category)
        return cut ? cut.hogar + cut.personal : 0
      })
    )

  return {
    months,
    years: Array.from(new Set(months.map((m) => m.month.slice(0, 4)))),
    newestComplete: completeMonths.length
      ? completeMonths[completeMonths.length - 1].month
      : null,
    newestCounted,

    year(year) {
      const yearMonths = Array.from({ length: 12 }, (_, i) =>
        overviewMonth(`${year}-${String(i + 1).padStart(2, '0')}`)
      )
      const total = emptySpend()
      let earned = 0
      let earnedUncategorized = 0
      const lines = new Map<string, Cut>()
      for (const m of yearMonths) {
        addSpend(total, m.spend)
        earned += m.income
        earnedUncategorized += m.incomeUncategorized
        for (const [category, cut] of byCategory.get(m.month) ?? []) {
          const line = lines.get(category) ?? { hogar: 0, personal: 0 }
          line.hogar += cut.hogar
          line.personal += cut.personal
          lines.set(category, line)
        }
      }
      const used = yearMonths.filter((m) => m.complete)
      const categories: YearCategoryLine[] = Array.from(
        lines,
        ([category, cut]) => ({
          category,
          hogar: cut.hogar,
          personal: cut.personal,
          total: cut.hogar + cut.personal,
          typical: used.length ? categoryMedian(category, used) : null,
        })
      )
        .filter((c) => c.total > 0)
        .sort(
          (a, b) => b.total - a.total || a.category.localeCompare(b.category)
        )
      return {
        year,
        months: yearMonths,
        total,
        income: earned,
        incomeUncategorized: earnedUncategorized,
        net: earned - total.total,
        typical: typicalOf(used),
        incomplete: yearMonths.filter((m) => m.inData && !m.complete),
        categories,
      }
    },

    month(month) {
      const base = overviewMonth(month)
      const used = completeMonths
        .filter((m) => m.month < month)
        .slice(-MAX_TYPICAL_MONTHS)
      const typical = typicalOf(used)
      const comparable = base.complete && typical !== null

      const ids = new Set<string>(byCategory.get(month)?.keys() ?? [])
      for (const m of used) {
        for (const category of byCategory.get(m.month)?.keys() ?? []) {
          ids.add(category)
        }
      }
      const categories: MonthCategoryLine[] = []
      for (const category of ids) {
        const cut = byCategory.get(month)?.get(category) ?? {
          hogar: 0,
          personal: 0,
        }
        const lineTotal = cut.hogar + cut.personal
        const lineTypical = used.length ? categoryMedian(category, used) : null
        if (!(lineTotal > 0) && !((lineTypical ?? 0) > 0)) continue
        categories.push({
          category,
          hogar: cut.hogar,
          personal: cut.personal,
          total: lineTotal,
          typical: lineTypical,
          change:
            comparable && lineTypical !== null
              ? changeAgainst(lineTotal, lineTypical, floor)
              : null,
        })
      }
      categories.sort(
        (a, b) =>
          b.total - a.total ||
          (b.typical ?? 0) - (a.typical ?? 0) ||
          a.category.localeCompare(b.category)
      )

      return {
        ...base,
        typical,
        comparable,
        change:
          comparable && typical
            ? {
                hogar: changeAgainst(base.spend.hogar, typical.hogar, floor),
                personal: changeAgainst(
                  base.spend.personal,
                  typical.personal,
                  floor
                ),
                total: changeAgainst(base.spend.total, typical.total, floor),
              }
            : null,
        categories,
      }
    },
  }
}
