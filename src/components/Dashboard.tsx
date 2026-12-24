// Dashboard — Resumen view: one period at a time (Año or Mes, ADR-0008), with
// Hogar and Personal side by side. This file owns the data memos (one
// `buildSpendOverview`); the parts live in ./dashboard/.

import { useCallback, useMemo, useState } from 'react'
import { PageHeader } from './ui/page-header'
import { GastosTabs } from './GastosTabs'
import { ImportButton } from './ImportButton'
import type { Currency, Transaction, TransactionsFilter } from '../models'
import { Category } from '../models'
import {
  buildCategorySpendingConverted,
  buildMerchantSpendingConverted,
  uncategorizedIncome,
} from '../services/charts/chart-data'
import { buildSpendOverview } from '../services/charts/spend-overview'
import {
  inResumenPeriod,
  resolveResumenPeriod,
  resumenPeriodLabel,
  stepResumenPeriod,
  toUrlPeriod,
  withResumenScale,
  type ResumenPeriod,
  type ResumenScale,
} from '../services/filters/resumen-period'
import { shortMonthLabel } from '../services/filters/period-label'
import { countsTowardTotals } from '../services/spending/spending-rules'
import { householdExpenses } from '../services/household/household'
import { useHouseholdRules } from '../hooks/useHouseholdRules'
import { AllIgnoredState, NoTransactionsState } from './dashboard/EmptyStates'
import { CategoryTable } from './dashboard/CategoryTable'
import { FxLine } from './dashboard/FxLine'
import { MonthBars } from './dashboard/MonthBars'
import { PartsRow } from './dashboard/PartsRow'
import { PeriodHeadline } from './dashboard/PeriodHeadline'
import { PeriodNav } from './dashboard/PeriodNav'
import { PeriodNotices } from './dashboard/PeriodNotices'
import { PeriodTotals } from './dashboard/PeriodTotals'
import { ResumenSection } from './dashboard/ResumenSection'
import { SavingsCard, type SavingsMonth } from './dashboard/SavingsCard'
import { SpendNudge } from './dashboard/SpendNudge'
import { TopMerchantsCard } from './dashboard/TopMerchantsCard'
import { todayAsUtcDate, toMonthKey } from '../utils/date-utils'

interface DashboardProps {
  transactions: Transaction[]
  onNavigateToImport?: () => void
  onNavigateToCategories?: () => void
  onNavigateToTransactions?: (filter: TransactionsFilter) => void
  homeCurrency?: Currency
  fxRate?: number
  onSetHomeCurrency?: (c: Currency) => void
  onSetFxRate?: (r: number) => void
  // The period the URL asks for (`/?periodo=2025`); anything outside the data
  // reads as the default. The caller writes it back through `onPeriodChange`;
  // without one the page keeps the period itself.
  period?: ResumenPeriod
  onPeriodChange?: (period: ResumenPeriod) => void
}

export function Dashboard({
  transactions,
  onNavigateToImport,
  onNavigateToCategories,
  onNavigateToTransactions,
  homeCurrency = 'USD',
  fxRate = 40.5,
  onSetHomeCurrency,
  onSetFxRate,
  period,
  onPeriodChange,
}: DashboardProps) {
  const hasTransactions = transactions.length > 0
  const allIgnored =
    hasTransactions && !transactions.some((tx) => countsTowardTotals(tx))

  const householdRules = useHouseholdRules()
  // Today's month (a string, so memos hold): it is never complete.
  const currentMonth = toMonthKey(todayAsUtcDate())
  const overview = useMemo(
    () =>
      buildSpendOverview(
        transactions,
        householdRules,
        homeCurrency,
        fxRate,
        currentMonth
      ),
    [transactions, householdRules, homeCurrency, fxRate, currentMonth]
  )

  const [localPeriod, setLocalPeriod] = useState<ResumenPeriod>()
  const shown = resolveResumenPeriod(period ?? localPeriod, overview)
  const changePeriod = onPeriodChange ?? setLocalPeriod

  const periodLabel = shown ? resumenPeriodLabel(shown) : ''
  const urlPeriod = shown ? toUrlPeriod(shown) : undefined

  // Every drill-through but the nudge carries the period it was summed over.
  const drill = useMemo(
    () =>
      onNavigateToTransactions && urlPeriod
        ? (patch: TransactionsFilter) =>
            onNavigateToTransactions({ ...patch, period: urlPeriod })
        : undefined,
    [onNavigateToTransactions, urlPeriod]
  )

  // Mayores comercios of the period, by the merchant key the Transacciones
  // filter matches on.
  const topMerchants = useMemo(
    () =>
      shown
        ? buildMerchantSpendingConverted(
            transactions.filter((tx) => inResumenPeriod(tx, shown)),
            homeCurrency,
            fxRate
          ).slice(0, 6)
        : [],
    [transactions, shown, homeCurrency, fxRate]
  )

  // The nudge reads all history and every row, whatever the period: it is the
  // to-do, not a figure of the page. The counts (expenses + credits) are the
  // rows it opens; the amount is the expense part of them.
  const uncategorizedSpend = useMemo(
    () =>
      buildCategorySpendingConverted(transactions, homeCurrency, fxRate).find(
        (row) => row.category === Category.Uncategorized
      ),
    [transactions, homeCurrency, fxRate]
  )
  const uncategorizedCreditCount = useMemo(
    () => uncategorizedIncome(transactions, homeCurrency, fxRate).count,
    [transactions, homeCurrency, fxRate]
  )
  const noHouseholdEver = useMemo(
    () => householdExpenses(transactions, householdRules).length === 0,
    [transactions, householdRules]
  )

  const year = useMemo(
    () => (shown?.scale === 'year' ? overview.year(shown.year) : null),
    [overview, shown]
  )
  const month = useMemo(
    () => (shown?.scale === 'month' ? overview.month(shown.month) : null),
    [overview, shown]
  )
  // The bars always draw the shown period's year.
  const barsYear = useMemo(
    () =>
      shown
        ? overview.year(
            shown.scale === 'year' ? shown.year : shown.month.slice(0, 4)
          )
        : null,
    [overview, shown]
  )

  const savingsMonths = useMemo<SavingsMonth[]>(
    () =>
      (year?.months ?? [])
        .filter((m) => m.inData)
        .map((m) => ({
          key: m.month,
          month: shortMonthLabel(m.month),
          ingresos: m.income,
          gastos: m.spend.total,
          neto: m.net,
          complete: m.complete,
        })),
    [year]
  )

  const openMonth = onNavigateToTransactions
    ? (key: string, type?: 'credit' | 'debit') =>
        onNavigateToTransactions({
          period: toUrlPeriod({ scale: 'month', month: key }),
          ...(type && { type }),
        })
    : undefined

  const setScale = useCallback(
    (scale: ResumenScale) => {
      if (shown) changePeriod(withResumenScale(shown, scale, overview))
    },
    [shown, overview, changePeriod]
  )
  const step = useCallback(
    (dir: -1 | 1) => {
      const next = shown && stepResumenPeriod(shown, dir, overview)
      if (next) changePeriod(next)
    },
    [shown, overview, changePeriod]
  )

  const uncategorizedExpenseCount = uncategorizedSpend?.count ?? 0
  const nudge = uncategorizedExpenseCount + uncategorizedCreditCount > 0 && (
    <SpendNudge
      title="Sin categoría"
      total={uncategorizedSpend?.total ?? 0}
      count={uncategorizedExpenseCount}
      incomeCount={uncategorizedCreditCount}
      homeCurrency={homeCurrency}
      filter={{ categories: [Category.Uncategorized], reviewMode: true }}
      label="Ver los movimientos sin categoría"
      cta="Categorizalos →"
      onNavigateToTransactions={onNavigateToTransactions}
    />
  )

  const showData = hasTransactions && !allIgnored && shown !== null
  const spend = year?.total ?? month?.spend
  const typical = year?.typical ?? month?.typical ?? null

  return (
    <div className="space-y-10">
      <PageHeader
        title="Gastos"
        tabs={<GastosTabs current="resumen" period={shown ?? undefined} />}
        actions={
          <>
            {showData && (
              <PeriodNav
                period={shown}
                label={periodLabel}
                onScale={setScale}
                onStep={step}
                canStep={{
                  back: stepResumenPeriod(shown, -1, overview) !== null,
                  forward: stepResumenPeriod(shown, 1, overview) !== null,
                }}
              />
            )}
            {onNavigateToImport && (
              <ImportButton onClick={onNavigateToImport} />
            )}
          </>
        }
      />

      {showData && (
        <div className="mb-[24px]">
          <FxLine
            fxRate={fxRate}
            homeCurrency={homeCurrency}
            onSetFxRate={onSetFxRate}
            onSetHomeCurrency={onSetHomeCurrency}
          />
        </div>
      )}

      {!hasTransactions && (
        <NoTransactionsState onNavigateToImport={onNavigateToImport} />
      )}

      {allIgnored && (
        <AllIgnoredState
          transactionCount={transactions.length}
          onNavigateToCategories={onNavigateToCategories}
        />
      )}

      {showData && spend && barsYear && (
        <>
          <div className="space-y-3">
            <PeriodNotices
              scale={shown.scale}
              currentMonth={currentMonth}
              incomplete={
                year ? year.incomplete : month && !month.complete ? [month] : []
              }
              onImport={onNavigateToImport}
            />
            {nudge}
          </div>

          <PeriodHeadline
            scale={shown.scale}
            periodLabel={periodLabel}
            total={spend.total}
            typical={typical?.total ?? null}
            typicalMonths={typical?.months.length ?? 0}
            change={month?.change?.total ?? null}
            monthState={
              month
                ? month.inProgress
                  ? 'inProgress'
                  : month.complete
                    ? 'complete'
                    : 'incomplete'
                : null
            }
            currency={homeCurrency}
            onOpenTotal={drill && (() => drill({ type: 'debit' }))}
          />

          <PartsRow
            spend={spend}
            typical={typical}
            change={
              month?.change
                ? { hogar: month.change.hogar, personal: month.change.personal }
                : null
            }
            scale={shown.scale}
            periodLabel={periodLabel}
            currency={homeCurrency}
            onOpen={drill}
            noHouseholdEver={noHouseholdEver}
            onNavigateToCategories={onNavigateToCategories}
          />

          <ResumenSection title="Mes a mes" period={barsYear.year}>
            <MonthBars
              months={barsYear.months}
              reference={typical?.total ?? null}
              referenceLabel="mes típico"
              selected={month?.month}
              currency={homeCurrency}
              onPick={(key) => changePeriod({ scale: 'month', month: key })}
            />
          </ResumenSection>

          <ResumenSection title="Categorías" period={periodLabel}>
            <CategoryTable
              lines={year ? year.categories : (month?.categories ?? [])}
              scale={shown.scale}
              comparable={month?.comparable ?? false}
              periodLabel={periodLabel}
              currency={homeCurrency}
              onOpen={drill}
            />
          </ResumenSection>

          <ResumenSection title="Comercios e ingresos" period={periodLabel}>
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
              {topMerchants.length > 0 && (
                <TopMerchantsCard
                  topMerchants={topMerchants}
                  homeCurrency={homeCurrency}
                  period={urlPeriod}
                  onNavigateToTransactions={onNavigateToTransactions}
                />
              )}
              <PeriodTotals
                income={year?.income ?? month?.income ?? 0}
                incomeUncategorized={
                  year?.incomeUncategorized ?? month?.incomeUncategorized ?? 0
                }
                spend={spend.total}
                net={year?.net ?? month?.net ?? 0}
                periodLabel={periodLabel}
                currency={homeCurrency}
                onOpenIncome={drill && (() => drill({ type: 'credit' }))}
              />
            </div>
          </ResumenSection>

          {year && savingsMonths.length > 0 && (
            <SavingsCard
              monthlyTrend={savingsMonths}
              homeCurrency={homeCurrency}
              openMonth={openMonth}
            />
          )}
        </>
      )}
    </div>
  )
}
