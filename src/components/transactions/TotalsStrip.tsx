import { Fragment, useMemo } from 'react'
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
import { householdExpenses } from '../../services/household/household'
import { fitMonoFontSize, formatCurrency } from '../../utils/formatting'
import {
  isCountedExpense,
  sumCountedExpenseByCurrency,
  sumCountedTotals,
} from '../../services/spending/spending-rules'
import { StatStrip, StatTile } from '../ui/stat-strip'
import { HOGAR_COLOR, PERSONAL_COLOR } from '../dashboard/part-colors'

const FIGURE_MAX_PX = 26

// A figure that shrinks to its tile instead of wrapping: the wrapper is the
// size container, `fit` one size for the whole strip (from its longest text).
function Figure({
  text,
  fit,
  color,
}: {
  text: string
  fit: string
  color?: string
}) {
  return (
    <div style={{ containerType: 'inline-size' }}>
      <div className="py-0.5">
        <span
          data-amount
          className="font-mono font-semibold whitespace-nowrap tabular-nums"
          style={
            {
              '--amt': fit,
              fontSize: 'var(--amt)',
              ...(color && { color }),
            } as React.CSSProperties
          }
        >
          {text}
        </span>
      </div>
    </div>
  )
}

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
  // A part is an amount, with an optional lead that may wrap off it.
  const parts: { lead?: string; amount: string }[] = []
  if (byCurrency.USD > 0 && byCurrency.UYU > 0) {
    parts.push(
      { amount: formatCurrency(byCurrency.USD, 'USD') },
      { amount: formatCurrency(byCurrency.UYU, 'UYU') }
    )
  }
  if (homeCurrency !== 'USD' && combinedUsd > 0) {
    parts.push({
      lead: 'total ≈ ',
      amount: formatCurrency(combinedUsd, 'USD'),
    })
  }
  if (parts.length === 0) return null
  // Each amount stays on one line; the line may break between them and
  // after a lead.
  return (
    <span data-testid="gastos-por-moneda" className="font-mono tabular-nums">
      <span className="sr-only">Gastos por moneda: </span>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {i > 0 && ' · '}
          {part.lead}
          <span className="whitespace-nowrap">{part.amount}</span>
        </Fragment>
      ))}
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
  homeCurrency: string
  fxRate: number
  // The rules the Hogar filter used (`useHouseholdRules`).
  householdRules: HouseholdRules
  // Under the Hogar filter the strip is one total: the rows are counted
  // expenses already, so there is no income or balance to show.
  household?: HouseholdFilter
}) {
  const cur = homeCurrency as Currency
  const totals = useMemo(
    () => sumCountedTotals(rows, cur, fxRate),
    [rows, cur, fxRate]
  )
  // Hogar and Personal are summed apart, as Resumen sums them (a difference
  // would drift a cent from its figures on a half-cent).
  const parts = useMemo(() => {
    const inHogar = new Set(householdExpenses(rows, householdRules))
    const sum = (part: Transaction[]) =>
      sumCountedTotals(part, cur, fxRate).expense
    return {
      hogar: sum(rows.filter((tx) => inHogar.has(tx))),
      personal: sum(
        rows.filter((tx) => !inHogar.has(tx) && isCountedExpense(tx))
      ),
    }
  }, [rows, householdRules, cur, fxRate])

  if (household !== 'all') {
    // Under the Hogar filter every row is a counted expense.
    const count = rows.length
    const value = formatCurrency(totals.expense, cur)
    const personal = household === 'not_household'
    return (
      <StatStrip label="Totales del período">
        <StatTile
          className="col-span-full"
          label={personal ? PERSONAL_EXPENSES_LABEL : HOGAR_EXPENSES_LABEL}
          swatch={personal ? PERSONAL_COLOR : HOGAR_COLOR}
          figure={
            <Figure text={value} fit={fitMonoFontSize(value, FIGURE_MAX_PX)} />
          }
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
  const net = totals.net
  const texts = {
    expense: money(totals.expense),
    hogar: money(parts.hogar),
    personal: money(parts.personal),
    income: money(totals.income),
    net: `${net >= 0 ? '+' : '−'}${money(Math.abs(net))}`,
  }
  const fit = fitMonoFontSize(
    Object.values(texts).reduce((a, b) => (b.length > a.length ? b : a)),
    FIGURE_MAX_PX
  )

  return (
    <StatStrip label="Totales del período">
      <StatTile
        label="Gastos"
        figure={<Figure text={texts.expense} fit={fit} />}
        sub={
          <ExpenseByCurrency rows={rows} homeCurrency={cur} fxRate={fxRate} />
        }
      />
      <StatTile
        label={HOGAR_LABEL}
        swatch={HOGAR_COLOR}
        figure={<Figure text={texts.hogar} fit={fit} />}
      />
      <StatTile
        label={PERSONAL_LABEL}
        swatch={PERSONAL_COLOR}
        figure={<Figure text={texts.personal} fit={fit} />}
      />
      <StatTile
        label="Ingresos"
        figure={<Figure text={texts.income} fit={fit} color="var(--pos)" />}
      />
      <StatTile
        label="Balance"
        figure={
          <Figure
            text={texts.net}
            fit={fit}
            color={net >= 0 ? 'var(--pos)' : 'var(--neg)'}
          />
        }
      />
    </StatStrip>
  )
}
