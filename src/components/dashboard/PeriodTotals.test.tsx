import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { fitMonoFontSize } from '../../utils/formatting'
import { PeriodTotals } from './PeriodTotals'

type Props = Parameters<typeof PeriodTotals>[0]
const base: Props = {
  income: 2000,
  incomeUncategorized: 0,
  spend: 1500,
  net: 500,
  periodLabel: '2025',
  currency: 'USD',
}
const show = (over: Partial<Props> = {}) =>
  render(<PeriodTotals {...base} {...over} />)

describe('PeriodTotals', () => {
  it('shows Ingresos, Gastos and Balance of the period', () => {
    show()
    expect(
      screen.getByRole('heading', { name: 'Ingresos y ahorro' })
    ).toBeInTheDocument()
    expect(screen.getByText('US$ 2.000,00')).toBeInTheDocument()
    expect(screen.getByText('US$ 1.500,00')).toBeInTheDocument()
    expect(screen.getByText('+US$ 500,00')).toBeInTheDocument()
  })

  it('signs a negative balance', () => {
    show({ net: -250 })
    expect(screen.getByText('−US$ 250,00')).toBeInTheDocument()
  })

  it('makes only Ingresos a button', () => {
    const onOpenIncome = vi.fn()
    show({ onOpenIncome })
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(1)
    expect(buttons[0]).toHaveAccessibleName('Ver los ingresos de 2025')
    fireEvent.click(buttons[0])
    expect(onOpenIncome).toHaveBeenCalled()
  })

  it('says how much of the income is still Sin categoría', () => {
    show({ incomeUncategorized: 12, onOpenIncome: () => {} })
    const income = screen.getByRole('button', {
      name: 'Ver los ingresos de 2025, incluye US$ 12,00 sin categoría',
    })
    expect(income).toHaveTextContent('incluye US$ 12,00 sin categoría')
  })

  it('leaves the caption out when the amount rounds to zero cents', () => {
    show({ incomeUncategorized: 0.004 })
    expect(screen.queryByText(/sin categoría/)).toBeNull()
  })

  it('shrinks a long amount to fit its column instead of overflowing', () => {
    const { container } = render(
      <PeriodTotals
        income={1234567.89}
        incomeUncategorized={0}
        spend={1234567.89}
        net={-1234567.89}
        periodLabel="2025"
        currency="UYU"
      />
    )
    const amounts = [
      ...container.querySelectorAll<HTMLElement>('[data-amount]'),
    ]
    expect(amounts).toHaveLength(3)
    for (const el of amounts) {
      // One size for the row, from its longest text (as TotalsStrip does).
      const longest = amounts
        .map((a) => a.textContent!)
        .reduce((a, b) => (b.length > a.length ? b : a))
      expect(el.style.getPropertyValue('--amt')).toBe(
        fitMonoFontSize(longest, 18)
      )
      expect(el.parentElement!.style.containerType).toBe('inline-size')
    }
  })
})
