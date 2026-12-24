import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { TotalsStrip } from './TotalsStrip'
import { buildSpendOverview } from '../../services/charts/spend-overview'
import { fitMonoFontSize, formatCurrency } from '../../utils/formatting'
import { categoryRules } from '../../test/household-rules'
import type { Currency, HouseholdRules, Transaction } from '../../models'

function tx(id: string, type: 'debit' | 'credit', amount: number) {
  return {
    id,
    date: new Date(Date.UTC(2026, 0, 5)),
    description: id,
    amount,
    currency: 'UYU',
    type,
    source: 'bank_account',
    rawData: {},
  } as Transaction
}

// Nothing household by default; a test that needs a Hogar row passes its own.
const NO_RULES: HouseholdRules = categoryRules([['groceries', true]])

function strip(
  props: Partial<React.ComponentProps<typeof TotalsStrip>> & {
    rows: Transaction[]
  }
) {
  return render(
    <TotalsStrip
      homeCurrency="UYU"
      fxRate={40}
      householdRules={NO_RULES}
      {...props}
    />
  )
}

const region = () => screen.getByRole('region', { name: 'Totales del período' })

// The tile of a label (the label's parent is the tile).
function tile(label: string): HTMLElement {
  return within(region()).getByText(label).parentElement as HTMLElement
}

const figureOf = (label: string) =>
  tile(label).querySelector('[data-amount]') as HTMLElement

const labels = () =>
  within(region())
    .getAllByText(
      /^(Gastos|Hogar|Personal|Ingresos|Balance|Gastos del hogar|Gastos personales)$/
    )
    .map((el) => el.textContent)

describe('TotalsStrip tiles', () => {
  const rows = [
    { ...tx('super', 'debit', 4000), category: 'groceries' },
    { ...tx('cena', 'debit', 2000), category: 'restaurants' },
    { ...tx('sueldo', 'credit', 8000), category: 'income' },
  ]

  it('lists Gastos, Hogar, Personal, Ingresos, Balance, in that order', () => {
    strip({ rows })
    expect(labels()).toEqual([
      'Gastos',
      'Hogar',
      'Personal',
      'Ingresos',
      'Balance',
    ])
  })

  it('splits the counted expense into Hogar and Personal', () => {
    strip({ rows })
    expect(figureOf('Gastos').textContent).toBe('$U 6.000,00')
    expect(figureOf('Hogar').textContent).toBe('$U 4.000,00')
    expect(figureOf('Personal').textContent).toBe('$U 2.000,00')
    expect(figureOf('Ingresos').textContent).toBe('$U 8.000,00')
    expect(figureOf('Balance').textContent).toBe('+$U 2.000,00')
  })

  it('signs a negative Balance', () => {
    strip({ rows: [tx('a', 'debit', 50)] })
    expect(figureOf('Balance').textContent).toBe('−$U 50,00')
  })

  it('sizes every figure alike, from the longest', () => {
    strip({ rows: [tx('a', 'debit', 50), tx('b', 'credit', 12345678.9)] })
    const sizes = ['Gastos', 'Hogar', 'Personal', 'Ingresos', 'Balance'].map(
      (l) => figureOf(l).style.getPropertyValue('--amt')
    )
    expect(new Set(sizes).size).toBe(1)
    expect(sizes[0]).toBe(fitMonoFontSize('+$U 12.345.628,90', 26))
  })

  it('has the same figures as Resumen for the same rows', () => {
    const month = [
      { ...tx('super', 'debit', 4000), category: 'groceries' },
      {
        ...tx('farmacia', 'debit', 50),
        category: 'restaurants',
        currency: 'USD',
        household: true,
      },
      { ...tx('cena', 'debit', 999), category: 'restaurants' },
      { ...tx('movido', 'debit', 777), category: 'internal_transfer' },
      { ...tx('sueldo', 'credit', 5000), category: 'income', currency: 'USD' },
    ] as Transaction[]
    const home: Currency = 'USD'
    strip({ rows: month, homeCurrency: home })

    const overview = buildSpendOverview(
      month,
      NO_RULES,
      home,
      40,
      '2026-02'
    ).month('2026-01')
    const money = (v: number) => formatCurrency(v, home)
    expect(figureOf('Gastos').textContent).toBe(money(overview.spend.total))
    expect(figureOf('Hogar').textContent).toBe(money(overview.spend.hogar))
    expect(figureOf('Personal').textContent).toBe(
      money(overview.spend.personal)
    )
    expect(figureOf('Ingresos').textContent).toBe(money(overview.income))
    // Hogar + Personal = Gastos.
    expect(overview.spend.hogar + overview.spend.personal).toBeCloseTo(
      overview.spend.total
    )
  })

  it('keeps the strip named for its region', () => {
    strip({ rows })
    expect(region()).toBeInTheDocument()
  })
})

describe.each([
  ['household', 'Gastos del hogar'],
  ['not_household', 'Gastos personales'],
] as const)('TotalsStrip under the %s filter', (household, label) => {
  it('is one tile with the count, no Ingresos or Balance', () => {
    strip({ rows: [tx('a', 'debit', 50), tx('b', 'debit', 10)], household })
    expect(labels()).toEqual([label])
    expect(within(region()).getByText('2 gastos')).toBeInTheDocument()
    expect(figureOf(label).textContent).toBe('$U 60,00')
  })

  it('says "1 gasto" for one row', () => {
    strip({ rows: [tx('a', 'debit', 50)], household })
    expect(within(region()).getByText('1 gasto')).toBeInTheDocument()
  })

  it('spans the whole strip at every width', () => {
    strip({ rows: [tx('a', 'debit', 50)], household })
    expect(tile(label).className).toMatch(/col-span-full/)
  })
})

describe('TotalsStrip Gastos by currency', () => {
  const rows = [
    tx('uyu', 'debit', 1000),
    { ...tx('usd', 'debit', 10), currency: 'USD' } as Transaction,
    { ...tx('usd-in', 'credit', 50), currency: 'USD' } as Transaction,
    { ...tx('moved', 'debit', 500), category: 'internal_transfer' },
  ]

  function split(tileLabel: string): string {
    return within(tile(tileLabel)).getByTestId('gastos-por-moneda').textContent!
  }

  it('shows each currency native and the combined total in US$', () => {
    strip({ rows })

    expect(figureOf('Gastos').textContent).toBe('$U 1.400,00')
    expect(split('Gastos')).toBe(
      'Gastos por moneda: US$ 10,00 · $U 1.000,00 · total ≈ US$ 35,00'
    )
  })

  it('lets the line wrap before the combined amount, never inside it', () => {
    strip({ rows })
    // The amount is one unbreakable unit; its "total ≈" lead is outside it.
    const amount = within(tile('Gastos')).getByText('US$ 35,00', {
      selector: '.whitespace-nowrap',
    })
    expect(amount).toBeInTheDocument()
  })

  it('leaves the combined out when the big figure is already in US$', () => {
    strip({ rows, homeCurrency: 'USD' })

    expect(figureOf('Gastos').textContent).toBe('US$ 35,00')
    expect(split('Gastos')).toBe('Gastos por moneda: US$ 10,00 · $U 1.000,00')
  })

  it('splits the Hogar total too', () => {
    strip({ rows: rows.slice(0, 2), household: 'household' })

    expect(split('Gastos del hogar')).toBe(
      'Gastos por moneda: US$ 10,00 · $U 1.000,00 · total ≈ US$ 35,00'
    )
  })

  it('shows only the US$ total when one currency has all the expense', () => {
    strip({ rows: [tx('uyu', 'debit', 1000)] })

    expect(split('Gastos')).toBe('Gastos por moneda: total ≈ US$ 25,00')
  })

  it('has no line when it would only repeat the US$ figure or there is no expense', () => {
    const { unmount } = strip({ rows: rows.slice(1, 3), homeCurrency: 'USD' })
    expect(screen.queryByTestId('gastos-por-moneda')).toBeNull()
    unmount()

    strip({ rows: [] })
    expect(screen.queryByTestId('gastos-por-moneda')).toBeNull()
  })
})
