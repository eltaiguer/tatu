import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { PartsRow } from './PartsRow'

type Props = Parameters<typeof PartsRow>[0]
const base: Props = {
  spend: { hogar: 750, personal: 250, total: 1000, personalUncategorized: 40 },
  typical: { hogar: 70, personal: 20 },
  change: null,
  scale: 'year',
  periodLabel: '2025',
  currency: 'USD',
  noHouseholdEver: false,
}
const show = (over: Partial<Props> = {}) =>
  render(<PartsRow {...base} {...over} />)

describe('PartsRow', () => {
  it('shows each share of the period total, in words', () => {
    show()
    expect(screen.getByText('75% del gasto de 2025')).toBeInTheDocument()
    expect(screen.getByText('25% del gasto de 2025')).toBeInTheDocument()
  })

  it('never claims 0% or 100% for a sliver, and the two shares add up to 100', () => {
    show({
      spend: { hogar: 1, personal: 999, total: 1000, personalUncategorized: 0 },
    })
    expect(screen.getByText('<1% del gasto de 2025')).toBeInTheDocument()
    expect(screen.getByText('99% del gasto de 2025')).toBeInTheDocument()
  })

  it('rounds the pair so it sums to 100 (12.5% → 13% and 87%)', () => {
    show({
      spend: { hogar: 1, personal: 7, total: 8, personalUncategorized: 0 },
    })
    expect(screen.getByText('13% del gasto de 2025')).toBeInTheDocument()
    expect(screen.getByText('87% del gasto de 2025')).toBeInTheDocument()
  })

  it('hides the shares at $0', () => {
    show({
      spend: { hogar: 0, personal: 0, total: 0, personalUncategorized: 0 },
      typical: null,
    })
    expect(screen.queryByText(/del gasto de/)).toBeNull()
  })

  it('names Personal as everything that is not Hogar', () => {
    show()
    expect(screen.getByText(/todo lo que no es Hogar/)).toBeInTheDocument()
  })

  it('in Año shows the medians as text and the year figures as buttons', () => {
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

  it('without a mes típico the period figure is the big one', () => {
    show({ typical: null, onOpen: () => {} })
    expect(
      screen.getByRole('button', { name: 'Ver los gastos del hogar de 2025' })
    ).toHaveTextContent('US$ 750,00')
    expect(screen.queryByText('mes típico')).toBeNull()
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

  it('in Mes shows the period figure, its mes típico and the change', () => {
    show({
      scale: 'month',
      periodLabel: 'noviembre de 2025',
      change: {
        hogar: { delta: 30, pct: 0.4, steady: false },
        personal: { delta: 1, pct: 0.05, steady: true },
      },
      onOpen: () => {},
    })
    expect(
      screen.getByRole('button', {
        name: 'Ver los gastos del hogar de noviembre de 2025',
      })
    ).toHaveTextContent('US$ 750,00')
    const typicalText = (text: string) => (_: string, el: Element | null) =>
      el?.tagName === 'SPAN' && el.textContent === text
    expect(
      screen.getByText(typicalText('mes típico US$ 70,00'))
    ).toBeInTheDocument()
    expect(
      screen.getByText(typicalText('mes típico US$ 20,00'))
    ).toBeInTheDocument()
    expect(screen.getByText(/▲ 40%/)).toBeInTheDocument()
    expect(screen.getByText('≈ como siempre')).toBeInTheDocument()
    expect(screen.queryByText(/no se suman/)).toBeNull()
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

  it('keeps the proportion bar out of the accessibility tree', () => {
    const { container } = show()
    expect(container.querySelector('[data-proportion-bar]')).toHaveAttribute(
      'aria-hidden',
      'true'
    )
  })
})
