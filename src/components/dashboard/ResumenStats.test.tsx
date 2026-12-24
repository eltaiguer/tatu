import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { fitMonoFontSize } from '../../utils/formatting'
import { ResumenStats, type ResumenStatsProps } from './ResumenStats'

type Props = ResumenStatsProps
const base: Props = {
  scale: 'year',
  periodLabel: '2025',
  currency: 'USD',
  spend: { hogar: 750, personal: 250, total: 1000, personalUncategorized: 40 },
  typical: {
    months: ['2025-01', '2025-02', '2025-03'],
    hogar: 70,
    personal: 20,
    total: 90,
    net: 0,
  },
  change: null,
  monthState: null,
  summary: { income: 2000, incomeUncategorized: 0, net: 1000 },
  noHouseholdEver: false,
}
const show = (over: Partial<Props> = {}) =>
  render(<ResumenStats {...base} {...over} />)

const mes: Partial<Props> = {
  scale: 'month',
  periodLabel: 'noviembre de 2025',
  spend: { hogar: 250, personal: 90, total: 340, personalUncategorized: 0 },
  typical: {
    months: ['2025-08', '2025-09', '2025-10'],
    hogar: 200,
    personal: 100,
    total: 300,
    net: 0,
  },
  monthState: 'complete',
}

const strip = () => screen.getByRole('region', { name: /^Resumen de / })
const tile = (label: string | RegExp) => {
  const el = within(strip()).getByText(label)
  return el.closest('div')!.parentElement as HTMLElement
}

describe('ResumenStats — the strip', () => {
  it('is a region named for the period, with a tile per figure (Año: six)', () => {
    show()
    expect(
      screen.getByRole('region', { name: 'Resumen de 2025' })
    ).toBeInTheDocument()
    const labels = ['Gasto de 2025', 'Mes típico', 'Hogar', 'Personal']
    for (const label of labels) {
      expect(within(strip()).getByText(label)).toBeInTheDocument()
    }
    expect(within(strip()).getByText('Ingresos')).toBeInTheDocument()
    expect(within(strip()).getByText('Balance')).toBeInTheDocument()
  })

  it('has five tiles in Mes, with no separate Mes típico tile', () => {
    show(mes)
    expect(
      within(strip()).getByText('Gasto de noviembre de 2025')
    ).toBeInTheDocument()
    expect(within(strip()).queryByText('Mes típico')).toBeNull()
  })
})

describe('ResumenStats — Año', () => {
  it('leads with the mes típico as text, its months, and the year total that opens the rows', () => {
    const onOpen = vi.fn()
    show({ onOpen })
    expect(within(tile('Mes típico')).getByText('US$ 90,00')).toBeVisible()
    expect(screen.getByText('Mediana de 3 meses completos')).toBeInTheDocument()
    const total = screen.getByRole('button', {
      name: 'Ver todos los gastos de 2025',
    })
    expect(total).toHaveTextContent('US$ 1.000,00')
    fireEvent.click(total)
    expect(onOpen).toHaveBeenCalledWith({ type: 'debit' })
  })

  it('says the singular: Mediana de 1 mes completo', () => {
    show({ typical: { ...base.typical!, months: ['2025-01'] } })
    expect(screen.getByText('Mediana de 1 mes completo')).toBeInTheDocument()
  })

  it('shows the year total only before any complete month', () => {
    show({ typical: null, onOpen: () => {} })
    expect(
      screen.getByRole('button', { name: 'Ver todos los gastos de 2025' })
    ).toHaveTextContent('US$ 1.000,00')
    expect(
      screen.getByText('Todavía no hay meses completos en 2025: sin mes típico')
    ).toBeInTheDocument()
    expect(screen.queryByText(/Mediana de/)).toBeNull()
  })

  it('has no total button at $0', () => {
    show({
      spend: { hogar: 0, personal: 0, total: 0, personalUncategorized: 0 },
      typical: null,
      summary: { income: 0, incomeUncategorized: 0, net: 0 },
      onOpen: () => {},
    })
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('shows the medians of Hogar and Personal as text and the year figures as buttons', () => {
    const onOpen = vi.fn()
    show({ onOpen })
    expect(screen.getAllByText('mes típico')).toHaveLength(2)
    expect(screen.getByText('US$ 70,00')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /US\$ 70,00/ })).toBeNull()
    const hogar = screen.getByRole('button', {
      name: 'Ver los gastos del hogar de 2025',
    })
    expect(hogar).toHaveTextContent('US$ 750,00 en 2025')
    fireEvent.click(hogar)
    expect(onOpen).toHaveBeenLastCalledWith({
      type: 'debit',
      household: 'household',
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Ver los gastos personales de 2025' })
    )
    expect(onOpen).toHaveBeenLastCalledWith({
      type: 'debit',
      household: 'not_household',
    })
  })

  it('never makes a median a button', () => {
    show({ onOpen: () => {} })
    const names = screen
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label'))
    expect(names).toEqual([
      'Ver todos los gastos de 2025',
      'Ver los gastos del hogar de 2025',
      'Ver los gastos personales de 2025',
      'Ver los gastos personales sin categoría de 2025',
      'Ver los ingresos de 2025',
    ])
  })

  it('without a mes típico the period figure of each part is the big one', () => {
    show({ typical: null, onOpen: () => {} })
    expect(
      screen.getByRole('button', { name: 'Ver los gastos del hogar de 2025' })
    ).toHaveTextContent('US$ 750,00')
    expect(screen.queryByText('mes típico')).toBeNull()
  })

  it('says the medians do not add up, only when there is a mes típico', () => {
    const { unmount } = show()
    expect(
      screen.getByText(
        'Cada mes típico es la mediana de sus propios meses: no se suman.'
      )
    ).toBeInTheDocument()
    unmount()
    show({ typical: null })
    expect(screen.queryByText(/no se suman/)).toBeNull()
  })
})

describe('ResumenStats — Mes', () => {
  it('compares a complete month with its mes típico', () => {
    show({
      ...mes,
      change: {
        total: { delta: 40, pct: 40 / 300, steady: false },
        hogar: { delta: 50, pct: 0.25, steady: false },
        personal: { delta: -10, pct: -0.1, steady: false },
      },
      onOpen: () => {},
    })
    expect(
      screen.getByRole('button', {
        name: 'Ver todos los gastos de noviembre de 2025',
      })
    ).toHaveTextContent('US$ 340,00')
    expect(screen.getByText(/▲ 13%/)).toBeInTheDocument()
    expect(
      screen.getByText(
        'Mes típico: US$ 300,00 (mediana de 3 meses completos anteriores)'
      )
    ).toBeInTheDocument()
    expect(screen.getByText(/▲ 25%/)).toBeInTheDocument()
    expect(screen.getByText(/▼ 10%/)).toBeInTheDocument()
  })

  it('says the singular of the previous months', () => {
    show({ ...mes, typical: { ...mes.typical!, months: ['2025-10'] } })
    expect(
      screen.getByText(
        'Mes típico: US$ 300,00 (mediana de 1 mes completo anterior)'
      )
    ).toBeInTheDocument()
  })

  it('says there is nothing to compare with before a complete month', () => {
    show({ ...mes, typical: null })
    expect(
      screen.getByText(
        'Todavía no hay meses completos antes de noviembre de 2025 para comparar'
      )
    ).toBeInTheDocument()
    expect(screen.queryByText(/▲|▼|como siempre|mes típico/)).toBeNull()
  })

  it('calls the running month "hasta ahora"', () => {
    show({ ...mes, monthState: 'inProgress' })
    expect(screen.getByText(/hasta ahora/)).toBeInTheDocument()
  })

  it('calls an incomplete month incompleto, with the typical but no change', () => {
    show({ ...mes, monthState: 'incomplete', change: null })
    expect(screen.getByText(/incompleto/)).toBeInTheDocument()
    expect(screen.queryByText(/▲|▼|como siempre/)).toBeNull()
    expect(screen.getByText(/Mes típico: US\$ 300,00/)).toBeInTheDocument()
  })

  it('says ≈ como siempre for a steady change', () => {
    show({
      ...mes,
      change: {
        total: { delta: 2, pct: 0.01, steady: true },
        hogar: { delta: 30, pct: 0.15, steady: false },
        personal: { delta: 30, pct: 0.3, steady: false },
      },
    })
    expect(screen.getByText('≈ como siempre')).toBeInTheDocument()
  })

  it("shows each part's figure as the button, with its mes típico and change", () => {
    show({
      ...mes,
      change: {
        total: { delta: 40, pct: 0.13, steady: false },
        hogar: { delta: 30, pct: 0.4, steady: false },
        personal: { delta: 1, pct: 0.05, steady: true },
      },
      onOpen: () => {},
    })
    expect(
      screen.getByRole('button', {
        name: 'Ver los gastos del hogar de noviembre de 2025',
      })
    ).toHaveTextContent('US$ 250,00')
    const typicalText = (text: string) => (_: string, el: Element | null) =>
      el?.tagName === 'SPAN' && el.textContent === text
    expect(
      screen.getByText(typicalText('mes típico US$ 200,00'))
    ).toBeInTheDocument()
    expect(
      screen.getByText(typicalText('mes típico US$ 100,00'))
    ).toBeInTheDocument()
    expect(screen.getByText(/▲ 40%/)).toBeInTheDocument()
    expect(screen.getByText('≈ como siempre')).toBeInTheDocument()
    expect(screen.queryByText(/no se suman/)).toBeNull()
  })
})

describe('ResumenStats — Hogar | Personal', () => {
  it('shows each share of the period total, in words', () => {
    show()
    expect(screen.getByText('75% del gasto')).toBeInTheDocument()
    expect(screen.getByText('25% del gasto')).toBeInTheDocument()
  })

  it('never claims 0% or 100% for a sliver, and the two shares add up to 100', () => {
    show({
      spend: { hogar: 1, personal: 999, total: 1000, personalUncategorized: 0 },
    })
    expect(screen.getByText('<1% del gasto')).toBeInTheDocument()
    expect(screen.getByText('99% del gasto')).toBeInTheDocument()
  })

  it('rounds the pair so it sums to 100 (12.5% → 13% and 87%)', () => {
    show({
      spend: { hogar: 1, personal: 7, total: 8, personalUncategorized: 0 },
    })
    expect(screen.getByText('13% del gasto')).toBeInTheDocument()
    expect(screen.getByText('87% del gasto')).toBeInTheDocument()
  })

  it('hides the shares at $0', () => {
    show({
      spend: { hogar: 0, personal: 0, total: 0, personalUncategorized: 0 },
      typical: null,
    })
    expect(screen.queryByText(/del gasto/)).toBeNull()
  })

  it('names Personal as everything that is not Hogar, after its mes típico', () => {
    show()
    const definition = screen.getByText(/todo lo que no es Hogar/)
    expect(definition).toBeInTheDocument()
    const personal = definition.closest('div')!.parentElement!
    const typical = within(personal).getByText('mes típico')
    expect(
      typical.compareDocumentPosition(definition) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('opens the Sin categoría part of Personal', () => {
    const onOpen = vi.fn()
    show({ onOpen })
    const button = screen.getByRole('button', {
      name: 'Ver los gastos personales sin categoría de 2025',
    })
    expect(button).toHaveTextContent('incluye US$ 40,00 sin categoría')
    fireEvent.click(button)
    expect(onOpen).toHaveBeenCalledWith({
      categories: ['uncategorized'],
      type: 'debit',
      household: 'not_household',
    })
  })

  it('has no drill for a figure under half a cent', () => {
    show({
      spend: { hogar: 0, personal: 250, total: 250, personalUncategorized: 0 },
      onOpen: () => {},
    })
    expect(
      screen.queryByRole('button', { name: /gastos del hogar/ })
    ).toBeNull()
    expect(screen.queryByRole('button', { name: /sin categoría/ })).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Ver los gastos personales de 2025' })
    ).toBeInTheDocument()
  })

  it('without any household spend ever, points to Categorías', () => {
    const onNavigateToCategories = vi.fn()
    show({
      spend: { hogar: 0, personal: 100, total: 100, personalUncategorized: 0 },
      noHouseholdEver: true,
      onNavigateToCategories,
    })
    expect(
      screen.getByText('Elegí en Categorías cuáles son del hogar')
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ir a Categorías' }))
    expect(onNavigateToCategories).toHaveBeenCalled()
  })

  it('draws the share bar inside the strip, out of the accessibility tree', () => {
    const { container } = show()
    const bar = container.querySelector('[data-proportion-bar]')
    expect(bar).toHaveAttribute('aria-hidden', 'true')
    expect(strip().contains(bar)).toBe(true)
  })

  it('draws no bar when the total is not money', () => {
    const { container } = show({
      spend: { hogar: 0, personal: 0, total: 0, personalUncategorized: 0 },
      typical: null,
    })
    expect(container.querySelector('[data-proportion-bar]')).toBeNull()
  })
})

describe('ResumenStats — Ingresos y Balance', () => {
  it('shows Ingresos and the signed Balance of the period', () => {
    show()
    expect(screen.getByText('US$ 2.000,00')).toBeInTheDocument()
    expect(screen.getByText('+US$ 1.000,00')).toBeInTheDocument()
  })

  it('signs a negative balance', () => {
    show({ summary: { income: 2000, incomeUncategorized: 0, net: -250 } })
    expect(screen.getByText('−US$ 250,00')).toBeInTheDocument()
  })

  it('makes only Ingresos a button of the two', () => {
    const onOpen = vi.fn()
    show({ onOpen })
    const income = screen.getByRole('button', {
      name: 'Ver los ingresos de 2025',
    })
    fireEvent.click(income)
    expect(onOpen).toHaveBeenCalledWith({ type: 'credit' })
    expect(screen.queryByRole('button', { name: /balance/i })).toBeNull()
  })

  it('says how much of the income is still Sin categoría', () => {
    show({
      summary: { income: 2000, incomeUncategorized: 12, net: 1000 },
      onOpen: () => {},
    })
    const income = screen.getByRole('button', {
      name: 'Ver los ingresos de 2025, incluye US$ 12,00 sin categoría',
    })
    expect(income).toHaveTextContent('incluye US$ 12,00 sin categoría')
  })

  it('leaves the caption out when the amount rounds to zero cents', () => {
    show({ summary: { income: 2000, incomeUncategorized: 0.004, net: 1000 } })
    expect(screen.queryByText(/incluye US\$ 0,00/)).toBeNull()
  })

  it('shrinks the figures to their tile with one size, from the longest', () => {
    const { container } = show({
      currency: 'UYU',
      summary: { income: 1234567.89, incomeUncategorized: 0, net: -1234567.89 },
      spend: {
        hogar: 1,
        personal: 1234566.89,
        total: 1234567.89,
        personalUncategorized: 0,
      },
    })
    const amounts = [
      ...container.querySelectorAll<HTMLElement>('[data-amount]'),
    ]
    expect(amounts.length).toBeGreaterThanOrEqual(6)
    const longest = amounts
      .map((a) => a.textContent!)
      .reduce((a, b) => (b.length > a.length ? b : a))
    for (const el of amounts) {
      expect(el.style.getPropertyValue('--amt')).toBe(
        fitMonoFontSize(longest, 26)
      )
      expect(
        el.closest<HTMLElement>('[style*="container-type"]')
      ).not.toBeNull()
    }
  })
})
