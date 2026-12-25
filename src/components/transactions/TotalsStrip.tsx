import { useMemo } from 'react'
import type {
  Currency,
  HouseholdFilter,
  HouseholdRules,
  Transaction,
} from '../../models'
import {
  HOGAR_EXPENSES_LABEL,
  HOGAR_LABEL,
  PERSONAL_EXPENSES_LABEL,
  PERSONAL_LABEL,
} from '../../services/household/household-copy'
import { sumHouseholdParts } from '../../services/household/household'
import { formatCurrency } from '../../utils/formatting'
import {
  sumCountedExpenseByCurrency,
  sumCountedTotals,
} from '../../services/spending/spending-rules'
import {
  StatFigure,
  StatStrip,
  StatTile,
  fitStatFigures,
} from '../ui/stat-strip'
import { HOGAR_COLOR, PERSONAL_COLOR } from '../dashboard/part-colors'

// Under Gastos: the counted expense in each currency when both have some,
// and the two combined in US$ when the tile's own figure isn't in US$. No
// line when it would only repeat the tile's figure.
function ExpenseByCurrency({
  rows,
  homeCurrency,
  fxRate,
}: {
  rows: Transaction[]
  homeCurrency: Currency
  fxRate: number
}) {
  const { byCurrency, combinedUsd } = useMemo(
    () => ({
      byCurrency: sumCountedExpenseByCurrency(rows),
      combinedUsd: sumCountedTotals(rows, 'USD', fxRate).expense,
    }),
    [rows, fxRate]
  )
  const both = byCurrency.USD > 0 && byCurrency.UYU > 0
  const showTotal = homeCurrency !== 'USD' && combinedUsd > 0
  if (!both && !showTotal) return null
  // Two lines at most: the native amounts ("·" stays with the first), then the
  // combined total. Each amount is unbreakable; the first line may break only
  // between the two currencies, and "total ≈" may wrap above its amount.
  return (
    <span data-testid="gastos-por-moneda" className="font-mono tabular-nums">
      <span className="sr-only">Gastos por moneda: </span>
      {both && (
        <span className="block">
          <span className="whitespace-nowrap">
            {formatCurrency(byCurrency.USD, 'USD')} ·
          </span>{' '}
          <span className="whitespace-nowrap">
            {formatCurrency(byCurrency.UYU, 'UYU')}
          </span>
        </span>
      )}
      {both && showTotal && <span className="sr-only">; </span>}
      {showTotal && (
        <span className="block">
          total ≈{' '}
          <span className="whitespace-nowrap">
            {formatCurrency(combinedUsd, 'USD')}
          </span>
        </span>
      )}
    </span>
  )
}

// The period's money as one stat strip, the same figures and order as
// Resumen's Mes strip (Gastos, Hogar, Personal, Ingresos, Balance), computed
// the same way over the rows the filters leave. The ignored-row count lives in
// the Filtros panel's toggle and the table toolbar's hint.
export function TotalsStrip({
  rows,
  homeCurrency,
  fxRate,
  householdRules,
  household = 'all',
}: {
  rows: Transaction[]
  homeCurrency: Currency
  fxRate: number
  // The rules the Hogar filter used (`useHouseholdRules`).
  householdRules: HouseholdRules
  // Under the Hogar filter the strip is one total: the rows are counted
  // expenses already, so there is no income or balance to show.
  household?: HouseholdFilter
}) {
  const cur = homeCurrency
  const totals = useMemo(
    () => sumCountedTotals(rows, cur, fxRate),
    [rows, cur, fxRate]
  )
  // Hogar and Personal: Resumen's partition of the counted expense. The strip's
  // Gastos is their sum (Resumen's `spend.total`), so the three always agree
  // on screen. The order of summing is the rows', not Resumen's grouping:
  // a half-cent total can round a cent apart from Resumen (see
  // `sumHouseholdParts`; follow-up: sum money in cents).
  const parts = useMemo(
    () => sumHouseholdParts(rows, householdRules, cur, fxRate),
    [rows, householdRules, cur, fxRate]
  )

  if (household !== 'all') {
    // Under the Hogar filter every row is a counted expense.
    const count = rows.length
    const value = formatCurrency(totals.expense, cur)
    const personal = household === 'not_household'
    return (
      <StatStrip label="Totales del período">
        <StatTile
          single
          label={personal ? PERSONAL_EXPENSES_LABEL : HOGAR_EXPENSES_LABEL}
          swatch={personal ? PERSONAL_COLOR : HOGAR_COLOR}
          figure={<StatFigure text={value} fit={fitStatFigures([value])} />}
          sub={
            <>
              <div>{`${count} ${count === 1 ? 'gasto' : 'gastos'}`}</div>
              <ExpenseByCurrency
                rows={rows}
                homeCurrency={cur}
                fxRate={fxRate}
              />
            </>
          }
        />
      </StatStrip>
    )
  }

  const money = (value: number) => formatCurrency(value, cur)
  const spend = parts.hogar + parts.personal
  const net = totals.income - spend
  const texts = {
    expense: money(spend),
    hogar: money(parts.hogar),
    personal: money(parts.personal),
    income: money(totals.income),
    net: `${net >= 0 ? '+' : '−'}${money(Math.abs(net))}`,
  }
  const fit = fitStatFigures(Object.values(texts))

  return (
    <StatStrip label="Totales del período">
      <StatTile
        label="Gastos"
        figure={<StatFigure text={texts.expense} fit={fit} />}
        sub={
          <ExpenseByCurrency rows={rows} homeCurrency={cur} fxRate={fxRate} />
        }
      />
      <StatTile
        label={HOGAR_LABEL}
        swatch={HOGAR_COLOR}
        figure={<StatFigure text={texts.hogar} fit={fit} />}
      />
      <StatTile
        label={PERSONAL_LABEL}
        swatch={PERSONAL_COLOR}
        figure={<StatFigure text={texts.personal} fit={fit} />}
      />
      <StatTile
        label="Ingresos"
        figure={<StatFigure text={texts.income} fit={fit} color="var(--pos)" />}
      />
      <StatTile
        label="Balance"
        figure={
          <StatFigure
            text={texts.net}
            fit={fit}
            color={net >= 0 ? 'var(--pos)' : 'var(--neg)'}
          />
        }
      />
    </StatStrip>
  )
}
