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
import { monthCoverage } from './complete-months'

// The numbers of the new Resumen (#315), from one place: per month, the spend
// split into Hogar and Personal (Sin categoría included in Personal), the
// income, and whether the month is complete. Pure: no clock (`currentMonth` is
// an argument, like `monthCoverage`), no labels (category ids only — labels
// resolve at render, because custom categories can load after the first
// render).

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

export interface SpendOverview {
  months: OverviewMonth[] // every month monthCoverage lists, oldest first
  years: string[] // years those months fall in, oldest first
  newestComplete: string | null
  newestCounted: string | null // newest month with a countsTowardTotals row
}

const UNCATEGORIZED = 'uncategorized'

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

  const spend = new Map<string, PartSpend>()
  const income = new Map<string, { total: number; uncategorized: number }>()
  let newestCounted: string | null = null
  for (const tx of transactions) {
    if (!countsTowardTotals(tx)) continue
    const month = toMonthKey(tx.date)
    if (newestCounted === null || month > newestCounted) newestCounted = month
    const value = convert(tx.amount, tx.currency, homeCurrency, fxRate)
    if (isCountedExpense(tx)) {
      const part = spend.get(month) ?? emptySpend()
      if (household.has(tx.id)) part.hogar += value
      else {
        part.personal += value
        if (normalizeCategoryId(tx.category) === UNCATEGORIZED) {
          part.personalUncategorized += value
        }
      }
      part.total += value
      spend.set(month, part)
    } else if (isCountedIncome(tx)) {
      const part = income.get(month) ?? { total: 0, uncategorized: 0 }
      part.total += value
      if (normalizeCategoryId(tx.category) === UNCATEGORIZED) {
        part.uncategorized += value
      }
      income.set(month, part)
    }
  }

  const months: OverviewMonth[] = coverage.map((c) => {
    const monthSpend = spend.get(c.month) ?? emptySpend()
    const monthIncome = income.get(c.month) ?? { total: 0, uncategorized: 0 }
    return {
      month: c.month,
      inData: true,
      spend: monthSpend,
      income: monthIncome.total,
      incomeUncategorized: monthIncome.uncategorized,
      net: monthIncome.total - monthSpend.total,
      complete: c.complete,
      inProgress: c.month >= currentMonth,
      missing: c.missing,
      absent: c.absent,
    }
  })

  const years = Array.from(new Set(months.map((m) => m.month.slice(0, 4))))
  const complete = months.filter((m) => m.complete)

  return {
    months,
    years,
    newestComplete: complete.length
      ? complete[complete.length - 1].month
      : null,
    newestCounted,
  }
}

function emptySpend(): PartSpend {
  return { hogar: 0, personal: 0, total: 0, personalUncategorized: 0 }
}
