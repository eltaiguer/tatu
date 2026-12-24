import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'
import { render } from '../test/render-with-router'
import { Dashboard } from './Dashboard'
import type { Transaction } from '../models'
import { Category } from '../models'
import * as descriptionOverrides from '../services/descriptions/description-overrides'
import {
  replaceCustomCategories,
  upsertBuiltinOverride,
} from '../services/categories/category-store'

// Resumen: one period (Año or Mes), Hogar | Personal, the mes típico. Today is
// 2026-06-15 for every test (the clock decides which months are complete).

function makeTransaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'tx-1',
    date: new Date('2026-01-10T00:00:00.000Z'),
    description: 'sample',
    amount: 100,
    currency: 'UYU',
    type: 'debit',
    source: 'bank_account',
    rawData: {},
    ...overrides,
  }
}

function usd(
  id: string,
  isoDay: string,
  category: string,
  amount: number,
  overrides: Partial<Transaction> = {}
): Transaction {
  return makeTransaction({
    id,
    date: new Date(`${isoDay}T00:00:00.000Z`),
    description: `${category} ${id}`,
    currency: 'USD',
    category,
    amount,
    ...overrides,
  })
}

// Rows that prove one account has data on the 1st and the 28th of a month
// (ignored: they add no spend).
const edges = (
  months: string[],
  overrides: Partial<Transaction> = {},
  category: string = Category.InternalTransfer
) =>
  months.flatMap((m) => [
    usd(`e1-${m}-${overrides.source}`, `${m}-01`, category, 1, overrides),
    usd(`e28-${m}-${overrides.source}`, `${m}-28`, category, 1, overrides),
  ])

// One USD account. Jan–Mar are complete; April stops on the 5th. Groceries is
// Hogar by default, restaurants is Personal.
//   Jan 100 + 50 · Feb 200 + 50 · Mar 300 + 50 · Apr 40 (Hogar)
//   year: Hogar 640, Personal 150, total 790; mes típico (Jan–Mar): 250,
//   Hogar 200, Personal 50.
function yearRows(): Transaction[] {
  return [
    ...edges(['2026-01', '2026-02', '2026-03']),
    usd('g1', '2026-01-10', Category.Groceries, 100),
    usd('r1', '2026-01-11', Category.Restaurants, 50),
    usd('in1', '2026-01-12', Category.Income, 1000, { type: 'credit' }),
    usd('g2', '2026-02-10', Category.Groceries, 200),
    usd('r2', '2026-02-11', Category.Restaurants, 50),
    usd('g3', '2026-03-10', Category.Groceries, 300),
    usd('r3', '2026-03-11', Category.Restaurants, 50),
    usd('g4', '2026-04-05', Category.Groceries, 40),
  ]
}

const WHOLE_2026 = {
  mode: 'range' as const,
  from: '2026-01-01',
  to: '2026-12-31',
}

function show(
  transactions: Transaction[],
  props: Partial<Parameters<typeof Dashboard>[0]> = {}
) {
  return render(
    <Dashboard
      transactions={transactions}
      homeCurrency="USD"
      fxRate={40}
      onNavigateToTransactions={vi.fn()}
      {...props}
    />
  )
}

beforeEach(() => {
  replaceCustomCategories([])
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-15T12:00:00.000Z'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Dashboard — the period', () => {
  it('opens on the year of the newest complete month, without writing the URL', () => {
    const onPeriodChange = vi.fn()
    show(yearRows(), { onPeriodChange })

    expect(
      screen.getByRole('region', { name: 'Resumen de 2026' })
    ).toBeInTheDocument()
    expect(screen.getByText('Mediana de 3 meses completos')).toBeInTheDocument()
    expect(onPeriodChange).not.toHaveBeenCalled()
  })

  it('says the mes típico, its months, and the year total that opens the year', () => {
    const go = vi.fn()
    show(yearRows(), { onNavigateToTransactions: go })

    expect(screen.getByText('US$ 250,00')).toBeInTheDocument()
    expect(screen.getByText('Mediana de 3 meses completos')).toBeInTheDocument()
    const total = screen.getByRole('button', {
      name: 'Ver todos los gastos de 2026',
    })
    expect(total).toHaveTextContent('US$ 790,00')
    fireEvent.click(total)
    expect(go).toHaveBeenCalledWith({ type: 'debit', period: WHOLE_2026 })
  })

  it('shows totals only, no mes típico, before any complete month', () => {
    show([usd('mid', '2026-03-15', Category.Groceries, 120)])

    expect(
      screen.getByRole('region', { name: 'Resumen de 2026' })
    ).toBeInTheDocument()
    expect(
      screen.getByText('Todavía no hay meses completos en 2026: sin mes típico')
    ).toBeInTheDocument()
    expect(screen.queryByText(/Mediana de/)).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Ver todos los gastos de 2026' })
    ).toHaveTextContent('US$ 120,00')
  })

  it('names the singular: Mediana de 1 mes completo', () => {
    show([
      ...edges(['2026-01']),
      usd('a', '2026-01-10', Category.Groceries, 80),
      usd('b', '2026-02-05', Category.Groceries, 10),
    ])
    expect(screen.getByText('Mediana de 1 mes completo')).toBeInTheDocument()
  })

  it("opens on the statement's year, not today's, when data is old", () => {
    show([usd('old', '2024-03-15', Category.Groceries, 70)])
    expect(
      screen.getByRole('region', { name: 'Resumen de 2024' })
    ).toBeInTheDocument()
  })

  it('picks the newest counted month, not a trailing transfer, when switching to Mes', () => {
    show([
      usd('spend', '2026-03-10', Category.Groceries, 70),
      usd('move', '2026-04-20', Category.InternalTransfer, 900),
    ])
    fireEvent.click(screen.getByRole('radio', { name: 'Mes' }))
    expect(
      screen.getByRole('region', { name: 'Resumen de marzo de 2026' })
    ).toBeInTheDocument()
  })

  it('asks the caller for the new period when the scale or the step changes', () => {
    const onPeriodChange = vi.fn()
    show(yearRows(), { onPeriodChange })

    fireEvent.click(screen.getByRole('radio', { name: 'Mes' }))
    expect(onPeriodChange).toHaveBeenLastCalledWith({
      scale: 'month',
      month: '2026-03',
    })
  })

  it('steps over the months and stops at the ends', () => {
    show(yearRows())
    const label = () =>
      document.querySelector('[aria-live="polite"]')!.textContent
    const back = () => screen.getByRole('button', { name: 'Mes anterior' })
    fireEvent.click(screen.getByRole('radio', { name: 'Mes' }))
    expect(label()).toBe('marzo de 2026')
    fireEvent.click(back())
    expect(label()).toBe('febrero de 2026')
    fireEvent.click(back())
    expect(label()).toBe('enero de 2026')
    // January is the first month with data.
    expect(back()).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(back())
    expect(label()).toBe('enero de 2026')
  })

  it('a bar opens its month in Mes', () => {
    const onPeriodChange = vi.fn()
    const { unmount } = show(yearRows(), { onPeriodChange })
    fireEvent.click(screen.getByRole('button', { name: /^Ver marzo 2026/ }))
    expect(onPeriodChange).toHaveBeenCalledWith({
      scale: 'month',
      month: '2026-03',
    })
    unmount()

    // With nothing to write the URL, the page switches by itself.
    show(yearRows())
    fireEvent.click(screen.getByRole('button', { name: /^Ver marzo 2026/ }))
    expect(
      screen.getByRole('region', { name: 'Resumen de marzo de 2026' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /^Ver marzo 2026/ })
    ).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('Dashboard — the money', () => {
  it('converts and combines USD and UYU into the home currency', () => {
    show([
      makeTransaction({ id: 'uyu', amount: 1000, currency: 'UYU' }),
      makeTransaction({ id: 'usd', amount: 50, currency: 'USD' }),
      makeTransaction({
        id: 'in',
        amount: 200,
        currency: 'USD',
        type: 'credit',
        category: Category.Income,
      }),
    ])

    // 50 + 1000 / 40
    expect(
      screen.getByRole('button', { name: 'Ver todos los gastos de 2026' })
    ).toHaveTextContent('US$ 75,00')
    expect(screen.getAllByText('US$ 200,00').length).toBeGreaterThan(0)
  })

  it('counts no transfer, no pre-rename transfer id and no ignored category', () => {
    replaceCustomCategories([
      {
        id: 'salary',
        label: 'Sueldo ignorado',
        color: '#000',
        isIgnored: true,
      },
    ])
    show([
      usd('real', '2026-02-10', Category.Transport, 100, {
        description: 'ESTACION',
      }),
      usd('move', '2026-02-11', Category.InternalTransfer, 5000),
      usd('legacy', '2026-02-12', 'transfer', 4000),
      usd('ign', '2026-02-13', 'salary', 9000, {
        description: 'EMPLOYER DEPOSIT',
      }),
    ])

    expect(
      screen.getByRole('button', { name: 'Ver todos los gastos de 2026' })
    ).toHaveTextContent('US$ 100,00')
    expect(screen.queryByText('EMPLOYER DEPOSIT')).toBeNull()
    expect(screen.queryByText(/Sueldo ignorado/)).toBeNull()
  })

  it('never double-counts a split parent', () => {
    show([
      usd('parent', '2026-02-10', Category.Groceries, 90, {
        isSplitParent: true,
        description: 'SUPER PARENT',
      }),
      usd('p1', '2026-02-10', Category.Groceries, 60, {
        splitParentId: 'parent',
        description: 'SUPER PARTE UNO',
      }),
      usd('p2', '2026-02-10', Category.Restaurants, 30, {
        splitParentId: 'parent',
        description: 'SUPER PARTE DOS',
      }),
    ])

    expect(
      screen.getByRole('button', { name: 'Ver todos los gastos de 2026' })
    ).toHaveTextContent('US$ 90,00')
    expect(screen.queryByText('SUPER PARENT')).toBeNull()
    expect(screen.getAllByText('SUPER PARTE UNO').length).toBeGreaterThan(0)
  })

  it('shows no NaN or Infinity with credit-only rows', () => {
    show([
      makeTransaction({
        id: 'credit-only',
        type: 'credit',
        amount: 300,
        category: Category.Income,
      }),
    ])
    expect(document.body.textContent).not.toMatch(/NaN|Infinity/)
  })

  it('relabels a category when custom categories load after the first render', () => {
    const rows = [usd('cafe-1', '2026-02-10', 'cafe', 100)]
    const { rerender } = show(rows)
    expect(screen.getAllByText('Cafe').length).toBeGreaterThan(0)

    replaceCustomCategories([
      { id: 'cafe', label: 'Café y bares', color: '#123456', icon: '☕' },
    ])
    rerender(<Dashboard transactions={rows} homeCurrency="USD" fxRate={40} />)

    expect(screen.queryAllByText('Cafe')).toHaveLength(0)
    expect(screen.getAllByText('Café y bares').length).toBeGreaterThan(0)
  })
})

describe('Dashboard — Hogar | Personal', () => {
  it('shows both parts side by side with their shares of the total', () => {
    show(yearRows(), { onNavigateToTransactions: vi.fn() })

    expect(
      screen.getByRole('button', { name: 'Ver los gastos del hogar de 2026' })
    ).toHaveTextContent('US$ 640,00 en 2026')
    expect(
      screen.getByRole('button', { name: 'Ver los gastos personales de 2026' })
    ).toHaveTextContent('US$ 150,00 en 2026')
    expect(screen.getByText('81% del gasto')).toBeInTheDocument()
    expect(screen.getByText('19% del gasto')).toBeInTheDocument()
    // Each part has its own mes típico (200 and 50).
    expect(screen.getAllByText('US$ 200,00').length).toBeGreaterThan(0)
    expect(screen.getAllByText('US$ 50,00').length).toBeGreaterThan(0)
  })

  it('keeps uncategorized rows out of the household total, and in Personal', () => {
    show(
      [
        ...yearRows(),
        usd('u1', '2026-03-12', Category.Uncategorized, 30),
        usd('u2', '2026-03-13', '', 10),
      ],
      { onNavigateToTransactions: vi.fn() }
    )

    expect(
      screen.getByRole('button', { name: 'Ver los gastos del hogar de 2026' })
    ).toHaveTextContent('US$ 640,00')
    expect(
      screen.getByRole('button', {
        name: 'Ver los gastos personales sin categoría de 2026',
      })
    ).toHaveTextContent('incluye US$ 40,00 sin categoría')
    expect(
      screen.getByRole('button', { name: 'Ver los gastos personales de 2026' })
    ).toHaveTextContent('US$ 190,00')
  })

  it('changes the Hogar part when a category default changes, without a remount', () => {
    const rows = yearRows()
    const { rerender } = show(rows, { onNavigateToTransactions: vi.fn() })
    expect(
      screen.getByRole('button', { name: 'Ver los gastos del hogar de 2026' })
    ).toHaveTextContent('US$ 640,00')

    act(() => {
      upsertBuiltinOverride(Category.Restaurants, { isHousehold: true })
    })
    rerender(
      <Dashboard
        transactions={rows}
        homeCurrency="USD"
        fxRate={40}
        onNavigateToTransactions={vi.fn()}
      />
    )
    expect(
      screen.getByRole('button', { name: 'Ver los gastos del hogar de 2026' })
    ).toHaveTextContent('US$ 790,00')
    act(() => {
      upsertBuiltinOverride(Category.Restaurants, { isHousehold: false })
    })
  })

  it("changes the Hogar part when a row's own choice changes", () => {
    const rows = yearRows()
    const { rerender } = show(rows, { onNavigateToTransactions: vi.fn() })
    const flipped = rows.map((t) =>
      t.id === 'g1' ? { ...t, household: false } : t
    )
    rerender(
      <Dashboard
        transactions={flipped}
        homeCurrency="USD"
        fxRate={40}
        onNavigateToTransactions={vi.fn()}
      />
    )
    expect(
      screen.getByRole('button', { name: 'Ver los gastos del hogar de 2026' })
    ).toHaveTextContent('US$ 540,00')
  })

  it('points to Categorías when nothing is household yet', () => {
    const onNavigateToCategories = vi.fn()
    show([usd('r', '2026-02-10', Category.Restaurants, 20)], {
      onNavigateToCategories,
      onNavigateToTransactions: vi.fn(),
    })
    expect(
      screen.getByText('Elegí en Categorías cuáles son del hogar')
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Ver los gastos del hogar de 2026' })
    ).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ir a Categorías' }))
    expect(onNavigateToCategories).toHaveBeenCalled()
  })
})

describe('Dashboard — every summed figure opens exactly its rows', () => {
  function setup(props: Partial<Parameters<typeof Dashboard>[0]> = {}) {
    const go = vi.fn()
    show([...yearRows(), usd('u1', '2026-03-12', Category.Uncategorized, 30)], {
      onNavigateToTransactions: go,
      ...props,
    })
    return go
  }
  const click = (name: string | RegExp) =>
    fireEvent.click(screen.getByRole('button', { name }))

  it('the year total, the Hogar part and the Personal part', () => {
    const go = setup()
    click('Ver todos los gastos de 2026')
    expect(go).toHaveBeenLastCalledWith({ type: 'debit', period: WHOLE_2026 })
    click('Ver los gastos del hogar de 2026')
    expect(go).toHaveBeenLastCalledWith({
      type: 'debit',
      household: 'household',
      period: WHOLE_2026,
    })
    click('Ver los gastos personales de 2026')
    expect(go).toHaveBeenLastCalledWith({
      type: 'debit',
      household: 'not_household',
      period: WHOLE_2026,
    })
    click('Ver los gastos personales sin categoría de 2026')
    expect(go).toHaveBeenLastCalledWith({
      categories: ['uncategorized'],
      type: 'debit',
      household: 'not_household',
      period: WHOLE_2026,
    })
  })

  it('has exactly one button named "Ver todos los gastos de 2026"', () => {
    setup()
    expect(
      screen.getAllByRole('button', { name: 'Ver todos los gastos de 2026' })
    ).toHaveLength(1)
  })

  it("a category's total, Hogar and Personal cells", () => {
    const go = setup()
    click('Ver los gastos en Alimentación de 2026')
    expect(go).toHaveBeenLastCalledWith({
      category: 'groceries',
      type: 'debit',
      period: WHOLE_2026,
    })
    click('Ver los gastos del hogar en Alimentación de 2026')
    expect(go).toHaveBeenLastCalledWith({
      category: 'groceries',
      type: 'debit',
      household: 'household',
      period: WHOLE_2026,
    })
    click('Ver los gastos personales en Restaurantes de 2026')
    expect(go).toHaveBeenLastCalledWith({
      category: 'restaurants',
      type: 'debit',
      household: 'not_household',
      period: WHOLE_2026,
    })
  })

  it('a merchant, with the period', () => {
    const go = setup()
    const merchants = screen
      .getByRole('heading', { name: 'Mayores comercios' })
      .closest('section') as HTMLElement
    fireEvent.click(within(merchants).getAllByRole('button')[0])
    expect(go).toHaveBeenLastCalledWith({
      merchant: expect.any(String),
      type: 'debit',
      period: WHOLE_2026,
    })
  })

  it('Ingresos, as credit rows of the period', () => {
    const go = setup()
    click(/^Ver los ingresos de 2026/)
    expect(go).toHaveBeenLastCalledWith({
      type: 'credit',
      period: WHOLE_2026,
    })
  })

  it('in Mes, the month total with a 0-based month', () => {
    const go = setup()
    fireEvent.click(screen.getByRole('radio', { name: 'Mes' }))
    click('Ver todos los gastos de marzo de 2026')
    expect(go).toHaveBeenLastCalledWith({
      type: 'debit',
      period: { mode: 'month', y: 2026, m: 2 },
    })
  })

  it('a figure at $0 has no button', () => {
    show([usd('r', '2026-02-10', Category.Restaurants, 20)], {
      onNavigateToTransactions: vi.fn(),
    })
    expect(
      screen.queryByRole('button', { name: 'Ver los gastos del hogar de 2026' })
    ).toBeNull()
    expect(
      screen.queryByRole('button', { name: /Ver los ingresos de 2026/ })
    ).toBeNull()
  })
})

describe('Dashboard — Mes', () => {
  // Jan 100, Feb 100, Mar 105 (groceries): March is within the US$ 10 floor.
  const steady = () => [
    ...edges(['2026-01', '2026-02', '2026-03']),
    usd('a', '2026-01-10', Category.Groceries, 100),
    usd('b', '2026-02-10', Category.Groceries, 100),
    usd('c', '2026-03-10', Category.Groceries, 105),
    usd('d', '2026-04-05', Category.Groceries, 1),
  ]

  it('compares a complete month with its mes típico', () => {
    show(yearRows(), { period: { scale: 'month', month: '2026-03' } })

    // March 350 vs the median of Jan and Feb (150, 250) = 200.
    expect(
      screen.getByRole('region', { name: 'Resumen de marzo de 2026' })
    ).toBeInTheDocument()
    expect(screen.getAllByText(/▲ 75%/).length).toBeGreaterThan(0)
    expect(
      screen.getByText(
        'Mes típico: US$ 200,00 (mediana de 2 meses completos anteriores)'
      )
    ).toBeInTheDocument()
  })

  it('says "≈ como siempre" inside the noise floor', () => {
    show(steady(), { period: { scale: 'month', month: '2026-03' } })
    expect(screen.getAllByText('≈ como siempre').length).toBeGreaterThan(0)
  })

  it('never compares an incomplete month', () => {
    show(yearRows(), { period: { scale: 'month', month: '2026-04' } })

    expect(screen.getByText(/incompleto/)).toBeInTheDocument()
    expect(screen.queryByText(/▲|▼|como siempre/)).toBeNull()
    expect(screen.getByText(/Mes típico: US\$ 250,00/)).toBeInTheDocument()
  })

  it('calls the running month "hasta ahora" and asks for no statement', () => {
    show(
      [
        ...yearRows(),
        usd('jun', '2026-06-05', Category.Groceries, 20, {
          source: 'credit_card',
        }),
      ],
      {
        period: { scale: 'month', month: '2026-06' },
        onNavigateToImport: vi.fn(),
      }
    )

    expect(screen.getByText(/hasta ahora/)).toBeInTheDocument()
    expect(
      screen.getByText(
        'Junio todavía no terminó · no se compara hasta que termine'
      )
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Importar extracto/ })
    ).toBeNull()
  })

  it('lists a category that stopped, at 0', () => {
    show(
      [
        ...edges(['2026-01', '2026-02', '2026-03']),
        usd('t1', '2026-01-10', Category.Transport, 40),
        usd('t2', '2026-02-10', Category.Transport, 40),
        usd('g', '2026-03-10', Category.Groceries, 30),
        usd('late', '2026-04-05', Category.Groceries, 1),
      ],
      {
        period: { scale: 'month', month: '2026-03' },
        onNavigateToTransactions: vi.fn(),
      }
    )

    const row = screen.getByRole('rowheader', {
      name: /Transporte/,
    }).parentElement!
    expect(within(row).queryByRole('button')).toBeNull()
    expect(within(row).getByText(/▼ 100%/)).toBeInTheDocument()
  })

  it('has no Savings card in Mes, and a year-long one in Año', () => {
    const { unmount } = show(yearRows())
    expect(screen.getByText('¿Estás ahorrando?')).toBeInTheDocument()
    unmount()
    show(yearRows(), { period: { scale: 'month', month: '2026-03' } })
    expect(screen.queryByText('¿Estás ahorrando?')).toBeNull()
  })
})

describe('Dashboard — notices', () => {
  // Card covers Jun–Sep; the USD account only Sep.
  const card = { source: 'credit_card' } as const
  const bank = { source: 'bank_account' } as const
  // Counted (Comisiones) edge rows, so no month reads as all-ignored.
  const missing = (bankMonths: string[]) => [
    ...edges(['2026-06', '2026-07', '2026-08', '2026-09'], card, Category.Fees),
    ...edges(bankMonths, bank, Category.Fees),
  ]

  beforeEach(() => {
    vi.setSystemTime(new Date('2026-10-03T12:00:00.000Z'))
  })

  it('names the incomplete months once, with Importar extracto', () => {
    const onImport = vi.fn()
    show(missing(['2026-09']), { onNavigateToImport: onImport })

    expect(
      screen.getByText(
        '3 meses incompletos: jun. 2026, jul. 2026 y ago. 2026 · no entran en el mes típico'
      )
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Importar extracto/ }))
    expect(onImport).toHaveBeenCalledTimes(1)
  })

  it('names an account whose statement was skipped mid-history (#293)', () => {
    show(missing(['2026-07', '2026-09']))
    expect(
      screen.getByText(
        '2 meses incompletos: jun. 2026 y ago. 2026 · no entran en el mes típico'
      )
    ).toBeInTheDocument()
  })

  it('has no import button without a handler', () => {
    show(missing(['2026-09']))
    expect(screen.getByText(/meses incompletos/)).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Importar extracto/ })
    ).toBeNull()
  })

  it('names the missing accounts of a month in Mes', () => {
    show(missing(['2026-09']), {
      period: { scale: 'month', month: '2026-08' },
      onNavigateToImport: vi.fn(),
    })
    expect(
      screen.getByText(
        'A ago. 2026 le faltan datos de Cuenta USD · no se compara hasta que esté completo'
      )
    ).toBeInTheDocument()
  })
})

describe('Dashboard — uncategorized (#278)', () => {
  const uncategorizedRows = [
    makeTransaction({ id: 'd1', amount: 10, currency: 'USD' }),
    makeTransaction({ id: 'd2', amount: 20, currency: 'USD' }),
    makeTransaction({ id: 'c1', amount: 12, currency: 'USD', type: 'credit' }),
  ]

  it('shows no nudge when everything has a category', () => {
    show([makeTransaction({ id: 'a', category: Category.Groceries })], {
      onNavigateToTransactions: vi.fn(),
    })
    expect(
      screen.queryByRole('button', {
        name: /Ver los movimientos sin categoría/,
      })
    ).toBeNull()
    expect(screen.queryByText('Sin categoría')).toBeNull()
  })

  it('counts expenses and income in the nudge and opens both, without household or period', () => {
    const go = vi.fn()
    show(uncategorizedRows, { onNavigateToTransactions: go })

    const nudge = screen.getByRole('button', {
      name: /Ver los movimientos sin categoría/,
    })
    expect(nudge).toHaveAccessibleName(
      'Ver los movimientos sin categoría: 2 gastos (US$ 30,00) y 1 ingreso'
    )
    expect(nudge).toHaveTextContent(
      '2 gastos (US$ 30,00) y 1 ingreso · todo el historial'
    )
    fireEvent.click(nudge)
    expect(go).toHaveBeenLastCalledWith({
      categories: [Category.Uncategorized],
      reviewMode: true,
    })
  })

  it('uses plural income and a singular expense', () => {
    show(
      [
        uncategorizedRows[0],
        makeTransaction({ id: 'c2', type: 'credit', currency: 'USD' }),
        makeTransaction({ id: 'c3', type: 'credit', currency: 'USD' }),
      ],
      { onNavigateToTransactions: vi.fn() }
    )
    expect(
      screen.getByRole('button', { name: /Ver los movimientos sin categoría/ })
    ).toHaveTextContent('1 gasto (US$ 10,00) y 2 ingresos · todo el historial')
  })

  it('shows the nudge for credits alone, without a zero amount', () => {
    show(
      ['c1', 'c2', 'c3'].map((id) =>
        makeTransaction({ id, type: 'credit', currency: 'USD' })
      ),
      { onNavigateToTransactions: vi.fn() }
    )
    const nudge = screen.getByRole('button', {
      name: /Ver los movimientos sin categoría/,
    })
    expect(nudge).toHaveTextContent('3 ingresos · todo el historial')
    expect(nudge).not.toHaveTextContent('US$ 0,00')
  })

  it('keeps the nudge on all history while the page shows one year', () => {
    show(
      [
        usd('old', '2025-03-10', Category.Uncategorized, 15),
        usd('now', '2026-03-10', Category.Groceries, 10),
      ],
      { onNavigateToTransactions: vi.fn() }
    )
    expect(
      screen.getByRole('button', { name: /Ver los movimientos sin categoría/ })
    ).toHaveTextContent('1 gasto (US$ 15,00)')
  })

  it('says how much of the income is uncategorized, under Ingresos', () => {
    show(uncategorizedRows, { onNavigateToTransactions: vi.fn() })
    const income = screen.getByRole('button', {
      name: 'Ver los ingresos de 2026, incluye US$ 12,00 sin categoría',
    })
    expect(income).toHaveTextContent('incluye US$ 12,00 sin categoría')
  })

  it('leaves the caption out when the amount rounds to zero cents', () => {
    show(
      [
        makeTransaction({
          id: 'c1',
          type: 'credit',
          currency: 'USD',
          amount: 0.004,
        }),
        makeTransaction({
          id: 'c2',
          type: 'credit',
          currency: 'USD',
          amount: 100,
          category: Category.Income,
        }),
      ],
      { onNavigateToTransactions: vi.fn() }
    )
    const income = screen.getByRole('button', {
      name: /Ver los ingresos de 2026/,
    })
    expect(income).not.toHaveTextContent('incluye')
    expect(income).toHaveAccessibleName('Ver los ingresos de 2026')
  })

  it('leaves the caption out when no income is uncategorized', () => {
    show(
      [
        makeTransaction({
          id: 'c1',
          type: 'credit',
          currency: 'USD',
          category: Category.Income,
        }),
      ],
      { onNavigateToTransactions: vi.fn() }
    )
    expect(
      screen.getByRole('button', { name: 'Ver los ingresos de 2026' })
    ).not.toHaveTextContent('sin categoría')
  })

  it('says nothing of Sin definir', () => {
    show(yearRows())
    expect(screen.queryByText(/Sin definir/)).toBeNull()
  })
})

describe('Dashboard — ¿Estás ahorrando?', () => {
  const tx = (
    id: string,
    day: string,
    type: 'debit' | 'credit',
    amount: number
  ) =>
    makeTransaction({
      id,
      date: new Date(`2026-${day}T00:00:00.000Z`),
      currency: 'USD',
      type,
      amount,
      category: type === 'credit' ? Category.Income : Category.Groceries,
    })

  it('leaves a partially imported month out of the verdict, and says so', () => {
    show([
      tx('jan-in', '01-01', 'credit', 1500),
      tx('jan', '01-10', 'debit', 1000),
      tx('feb-in', '02-01', 'credit', 1800),
      tx('feb', '02-10', 'debit', 1500),
      // March stops on the 5th: one bill, no salary yet.
      tx('mar', '03-05', 'debit', 800),
    ])

    // Median of +500 and +300; with March's −800 it would be +300.
    expect(
      screen.getByText(/Mes típico \(mediana/).nextElementSibling
    ).toHaveTextContent('+US$ 400,00')
    expect(
      screen.getByText('2 de 2 meses completos en positivo')
    ).toBeInTheDocument()
    expect(
      screen.getByText(/No cuenta mar. 2026: le faltan datos de alguna cuenta/)
    ).toBeInTheDocument()
  })

  it('names every partial month it leaves out', () => {
    show(
      ['01-20', '02-15', '03-05'].map((d, i) =>
        makeTransaction({
          id: `p${i}`,
          date: new Date(`2026-${d}T00:00:00.000Z`),
          currency: 'USD',
          category: Category.Groceries,
        })
      )
    )
    expect(
      screen.getByText(
        'No cuentan ene. 2026 y mar. 2026: les faltan datos de alguna cuenta.'
      )
    ).toBeInTheDocument()
  })

  it('gives no savings verdict before any month is complete', () => {
    show([usd('mid', '2026-03-15', Category.Groceries, 10)])
    expect(screen.getByText('¿Estás ahorrando?')).toBeInTheDocument()
    expect(
      screen.getByText(/Todavía no tenés ningún mes importado entero/)
    ).toBeInTheDocument()
    expect(screen.queryByText(/Mes típico \(mediana/)).toBeNull()
  })

  it('does not call a mostly-losing year "saving" because of one large inflow', () => {
    show([
      tx('jan', '01-01', 'debit', 1000),
      tx('feb', '02-10', 'debit', 1200),
      tx('mar-in', '03-10', 'credit', 35000),
      tx('apr', '04-30', 'debit', 900),
    ])
    expect(
      screen.queryByText(/Te queda dinero la mayoría de los meses/)
    ).toBeNull()
    expect(
      screen.getByText(/Gastás más de lo que ingresás la mayoría de los meses/)
    ).toBeInTheDocument()
    expect(screen.getByText(/está inflado por/)).toBeInTheDocument()
    expect(
      screen.getByText('1 de 4 meses completos en positivo')
    ).toBeInTheDocument()
  })

  it('month buttons (the keyboard equivalent of the bars) open that month', () => {
    const go = vi.fn()
    show(yearRows(), { onNavigateToTransactions: go })
    fireEvent.click(
      screen.getByRole('button', { name: /Ver movimientos de mar/ })
    )
    expect(go).toHaveBeenCalledWith({
      period: { mode: 'month', y: 2026, m: 2 },
    })
  })
})

describe('Dashboard — Mayores comercios', () => {
  it('includes normal merchants and leaves out an ignored category', () => {
    replaceCustomCategories([
      { id: 'salary', label: 'Salary', color: '#000', isIgnored: true },
    ])
    show([
      usd('n', '2026-02-10', Category.Transport, 10, {
        description: 'NORMAL MERCHANT',
      }),
      usd('s', '2026-02-11', 'salary', 5000, {
        description: 'EMPLOYER DEPOSIT',
      }),
    ])
    expect(screen.getByText('Mayores comercios')).toBeInTheDocument()
    expect(screen.getAllByText('NORMAL MERCHANT').length).toBeGreaterThan(0)
    expect(screen.queryByText('EMPLOYER DEPOSIT')).toBeNull()
  })

  it('names bank rows by payee with the debit-card suffix (#274)', () => {
    show([
      makeTransaction({
        id: 'bank-1',
        description:
          'COMPRA CON TARJETA DEBITO PANADERIA MARACANA, MONTEVIDEO TARJ: ############9172',
        amount: 500,
      }),
    ])
    expect(
      screen.getAllByText('Panaderia Maracana · Tarjeta de débito').length
    ).toBeGreaterThan(0)
    expect(screen.queryByText(/COMPRA CON TARJETA DEBITO/)).toBeNull()
  })

  it('uses description-overrides service when displayDescription is absent', () => {
    vi.spyOn(descriptionOverrides, 'getDescriptionOverride').mockImplementation(
      (desc) =>
        desc === 'SUPERMERCADO DEVOTO SA 0032'
          ? { friendlyDescription: 'Devoto', updatedAt: '2026-01-01' }
          : null
    )
    show([
      makeTransaction({
        id: 'tx-override',
        description: 'SUPERMERCADO DEVOTO SA 0032',
        amount: 500,
      }),
    ])
    expect(screen.getAllByText('Devoto').length).toBeGreaterThan(0)
    expect(screen.queryByText('SUPERMERCADO DEVOTO SA 0032')).toBeNull()
  })

  it("lists only the period's merchants", () => {
    const rows = [
      usd('a', '2025-05-10', Category.Transport, 10, {
        description: 'MERCHANT DEL 2025',
      }),
      usd('b', '2026-05-10', Category.Transport, 10, {
        description: 'MERCHANT DEL 2026',
      }),
    ]
    const { unmount } = show(rows)
    expect(screen.getAllByText('MERCHANT DEL 2026').length).toBeGreaterThan(0)
    expect(screen.queryByText('MERCHANT DEL 2025')).toBeNull()
    unmount()
    show(rows, { period: { scale: 'year', year: '2025' } })
    expect(screen.getAllByText('MERCHANT DEL 2025').length).toBeGreaterThan(0)
    expect(screen.queryByText('MERCHANT DEL 2026')).toBeNull()
  })
})

describe('Dashboard — the page', () => {
  it('reads page h1, then one level-2 panel per section', () => {
    show(yearRows())
    const h2s = screen
      .getAllByRole('heading', { level: 2 })
      .map((h) => h.textContent)
    expect(h2s).toEqual([
      // The strip's own (visually hidden) heading names the period it sums.
      'Resumen de 2026',
      'Mes a mes',
      'Categorías',
      'Mayores comercios',
      '¿Estás ahorrando?',
    ])
    for (const name of [
      'Mes a mes',
      'Categorías',
      'Mayores comercios',
      '¿Estás ahorrando?',
    ]) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument()
    }
  })

  it('puts the Categorías view toggle in that panel and nowhere else', () => {
    show(yearRows())
    const toggles = screen.getAllByRole('radiogroup', {
      name: 'Categorías: ver',
    })
    expect(toggles).toHaveLength(1)
    expect(
      within(screen.getByRole('region', { name: 'Categorías' })).getByRole(
        'radiogroup',
        { name: 'Categorías: ver' }
      )
    ).toBe(toggles[0])
  })

  it('shows Mes a mes with its year beside the title', () => {
    show(yearRows())
    const bars = screen.getByRole('region', { name: 'Mes a mes' })
    expect(within(bars).getByText('2026')).toBeInTheDocument()
  })

  it('lets Mayores comercios take the row alone in Mes, where there is no savings panel', () => {
    show(yearRows(), { period: { scale: 'month', month: '2026-03' } })
    expect(
      screen.queryByRole('region', { name: '¿Estás ahorrando?' })
    ).toBeNull()
    expect(
      screen.getByRole('region', { name: 'Mayores comercios' })
    ).toHaveClass('lg:col-span-2')
  })

  it('has Mayores comercios and ¿Estás ahorrando? side by side, and the savings panel takes the row without merchants', () => {
    const { unmount } = show(yearRows())
    expect(
      screen.getByRole('region', { name: '¿Estás ahorrando?' })
    ).not.toHaveClass('lg:col-span-2')
    expect(
      screen.getByRole('region', { name: 'Mayores comercios' })
    ).not.toHaveClass('lg:col-span-2')
    unmount()

    show([usd('in', '2026-01-12', Category.Income, 1000, { type: 'credit' })])
    expect(
      screen.queryByRole('region', { name: 'Mayores comercios' })
    ).toBeNull()
    expect(
      screen.getByRole('region', { name: '¿Estás ahorrando?' })
    ).toHaveClass('lg:col-span-2')
  })

  it('shows empty state with import CTA when there are no transactions', () => {
    render(<Dashboard transactions={[]} />)
    expect(screen.queryByText(/NaN|Infinity/)).toBeNull()
    expect(
      screen.getByText('Empezá importando tu extracto')
    ).toBeInTheDocument()
    expect(screen.queryByRole('radiogroup', { name: 'Escala' })).toBeNull()
  })

  it('explains the zeros when every transaction is ignored', () => {
    show([
      makeTransaction({
        id: 'only-transfer',
        description: 'TRASPASO',
        category: Category.InternalTransfer,
        amount: 5000,
        currency: 'USD',
      }),
    ])
    expect(
      screen.getByText('Todas tus transacciones están ignoradas')
    ).toBeInTheDocument()
    expect(screen.queryByText('Mayores comercios')).toBeNull()
    expect(screen.queryByText('Empezá importando tu extracto')).toBeNull()
    expect(screen.queryByRole('radiogroup', { name: 'Escala' })).toBeNull()
  })

  it('has Importar in the header, which opens the import dialog', () => {
    const onNavigateToImport = vi.fn()
    show(yearRows(), { onNavigateToImport })

    const header = screen.getByRole('heading', { level: 1 }).closest('header')!
    fireEvent.click(within(header).getByRole('button', { name: 'Importar' }))
    expect(onNavigateToImport).toHaveBeenCalledTimes(1)
    expect(
      within(header).getByRole('button', { name: 'Importar' })
    ).toHaveClass('text-primary-foreground')
  })

  it('is titled Gastos, without a greeting or subtitle', () => {
    show(yearRows())
    expect(
      screen.getByRole('heading', { level: 1, name: 'Gastos' })
    ).toBeInTheDocument()
    expect(screen.queryByText(/Hola/)).toBeNull()
    expect(screen.queryByText(/Tus gastos, en/)).toBeNull()
  })

  it('has the Gastos tabs in the band, Resumen current', () => {
    show(yearRows())
    const header = screen.getByRole('heading', { level: 1 }).closest('header')!
    const tabs = within(header).getByRole('navigation', { name: 'Gastos' })
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((a) => a.textContent)
    ).toEqual(['Resumen', 'Movimientos'])
    expect(within(tabs).getByRole('link', { name: 'Resumen' })).toHaveAttribute(
      'aria-current',
      'page'
    )
    expect(
      within(tabs).getByRole('link', { name: 'Movimientos' })
    ).not.toHaveAttribute('aria-current')
  })

  it('carries the period it shows to the Movimientos tab, default included', () => {
    show(yearRows())
    const href = screen
      .getByRole('link', { name: 'Movimientos' })
      .getAttribute('href')!
    const [path, query] = href.split('?')
    expect(path).toBe('/transacciones')
    const params = new URLSearchParams(query)
    expect(params.get('desde')).toBe('2026-01-01')
    expect(params.get('hasta')).toBe('2026-12-31')
  })

  it('carries a month shown to the Movimientos tab as that month', () => {
    show(yearRows(), { period: { scale: 'month', month: '2026-02' } })
    expect(screen.getByRole('link', { name: 'Movimientos' })).toHaveAttribute(
      'href',
      '/transacciones?periodo=2026-02'
    )
  })
})

describe('the rate and home currency under the title (#276)', () => {
  const RATE = '1 US$ = $U 40,50 (manual) · cambiar'

  function renderWithSetters() {
    const onSetFxRate = vi.fn()
    const onSetHomeCurrency = vi.fn()
    render(
      <Dashboard
        transactions={[makeTransaction()]}
        homeCurrency="USD"
        fxRate={40.5}
        onSetFxRate={onSetFxRate}
        onSetHomeCurrency={onSetHomeCurrency}
      />
    )
    return { onSetFxRate, onSetHomeCurrency }
  }

  it('the header holds the period controls', () => {
    renderWithSetters()
    const header = screen.getByRole('heading', { level: 1 }).closest('header')!
    expect(
      within(header).getByRole('radiogroup', { name: 'Escala' })
    ).toBeInTheDocument()
    expect(
      within(header).getByRole('button', { name: 'Año anterior' })
    ).toBeInTheDocument()
  })

  it('the rate line is the first line of the page, under the header band', () => {
    renderWithSetters()
    const title = screen.getByRole('heading', { level: 1 })
    const header = title.closest('header')!
    const rate = screen.getByRole('button', { name: RATE })
    const currency = screen.getByRole('radiogroup', {
      name: 'Moneda principal',
    })
    for (const el of [rate, currency]) {
      expect(
        title.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
      expect(header.contains(el)).toBe(false)
    }
    expect(screen.getByText('Tipo de cambio:')).toBeInTheDocument()
  })

  it('cambiar edits the rate', () => {
    const { onSetFxRate } = renderWithSetters()
    fireEvent.click(screen.getByRole('button', { name: RATE }))
    const input = screen.getByRole('textbox', { name: 'Tipo de cambio' })
    fireEvent.change(input, { target: { value: '41,5' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSetFxRate).toHaveBeenCalledWith(41.5)
  })

  it('the currency switch sets the home currency', () => {
    const { onSetHomeCurrency } = renderWithSetters()
    fireEvent.click(
      within(
        screen.getByRole('radiogroup', { name: 'Moneda principal' })
      ).getByRole('radio', { name: '$U' })
    )
    expect(onSetHomeCurrency).toHaveBeenCalledWith('UYU')
  })

  it('drops the old "Combina…" sentence', () => {
    renderWithSetters()
    expect(screen.queryByText(/Combina tus movimientos/)).toBeNull()
  })

  it('is read-only without setters', () => {
    show([makeTransaction()], { fxRate: 40.5 })
    expect(
      screen.getByText(
        (_, el) => el?.textContent === '1 US$ = $U 40,50 (manual)',
        { selector: 'span' }
      )
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /cambiar/ })).toBeNull()
    expect(screen.queryByRole('radiogroup', { name: 'Moneda principal' })).toBe(
      null
    )
  })
})
