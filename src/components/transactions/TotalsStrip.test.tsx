import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { TotalsStrip } from './TotalsStrip'
import { buildSpendOverview } from '../../services/charts/spend-overview'
import { fitMonoFontSize, formatCurrency } from '../../utils/formatting'
import { categoryRules, householdRulesOf } from '../../test/household-rules'
import { merchantRuleKey } from '../../services/household/household'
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
    const day = new Date(Date.UTC(2026, 0, 12))
    const row = (over: Partial<Transaction>) =>
      ({ ...tx('x', 'debit', 0), date: day, ...over }) as Transaction
    const month: Transaction[] = [
      // Hogar by a merchant rule, by a category default, by the row itself.
      row({ id: 'merchant', description: 'KIOSCO NORTE', amount: 1234.56 }),
      row({ id: 'category', category: 'groceries', amount: 4000.7 }),
      row({ id: 'own', currency: 'USD', amount: 50.25, household: true }),
      // Personal, one of them uncategorized.
      row({ id: 'cena', category: 'restaurants', amount: 999.99 }),
      row({ id: 'sin', category: 'uncategorized', amount: 333.33 }),
      // An ignored row and an Ingreso.
      row({ id: 'movido', category: 'internal_transfer', amount: 777 }),
      row({
        id: 'sueldo',
        type: 'credit',
        category: 'income',
        currency: 'USD',
        amount: 5000.1,
      }),
      // A split parent (inert) with its parts, one in a Hogar category.
      row({
        id: 'parent',
        category: 'groceries',
        amount: 900,
        isSplitParent: true,
      }),
      row({
        id: 'p1',
        category: 'groceries',
        amount: 600,
        splitParentId: 'parent',
      }),
      row({
        id: 'p2',
        category: 'restaurants',
        amount: 300,
        splitParentId: 'parent',
      }),
    ]
    const rules = householdRulesOf({
      categories: [['groceries', true]],
      merchants: [[merchantRuleKey({ description: 'KIOSCO NORTE' })!, true]],
    })
    const home: Currency = 'USD'
    strip({ rows: month, homeCurrency: home, householdRules: rules })

    const overview = buildSpendOverview(
      month,
      rules,
      home,
      40,
      '2026-02'
    ).month('2026-01')
    const money = (v: number) => formatCurrency(v, home)
    expect(figureOf('Hogar').textContent).toBe(money(overview.spend.hogar))
    expect(figureOf('Personal').textContent).toBe(
      money(overview.spend.personal)
    )
    expect(figureOf('Ingresos').textContent).toBe(money(overview.income))
    expect(figureOf('Balance').textContent).toBe(`+${money(overview.net)}`)
    // Gastos: Resumen's `total` is the same sum added in another order, so a
    // half-cent total may round a cent apart (a logged follow-up: sum money in
    // cents). Within one cent, and always Hogar + Personal as displayed.
    const gastos = parseFloat(
      figureOf('Gastos')
        .textContent!.replace(/[^\d,-]/g, '')
        .replace(',', '.')
    )
    expect(Math.abs(gastos - overview.spend.total)).toBeLessThanOrEqual(
      0.0100001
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
      'Gastos por moneda: US$ 10,00 · $U 1.000,00; total ≈ US$ 35,00'
    )
  })

  it('keeps each piece on one line: the currencies, then the total', () => {
    strip({ rows })
    const line = within(tile('Gastos')).getByTestId('gastos-por-moneda')
    const pieces = [...line.querySelectorAll('.whitespace-nowrap')].map(
      (el) => el.textContent
    )
    // The "·" goes with the first currency; "total ≈" may wrap away from its amount, never split it.
    expect(pieces).toEqual(['US$ 10,00 ·', '$U 1.000,00', 'US$ 35,00'])
  })

  it('leaves the combined out when the big figure is already in US$', () => {
    strip({ rows, homeCurrency: 'USD' })

    expect(figureOf('Gastos').textContent).toBe('US$ 35,00')
    expect(split('Gastos')).toBe('Gastos por moneda: US$ 10,00 · $U 1.000,00')
  })

  it('splits the Hogar total too', () => {
    strip({ rows: rows.slice(0, 2), household: 'household' })

    expect(split('Gastos del hogar')).toBe(
      'Gastos por moneda: US$ 10,00 · $U 1.000,00; total ≈ US$ 35,00'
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
