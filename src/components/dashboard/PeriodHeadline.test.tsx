import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { PeriodHeadline } from './PeriodHeadline'

type Props = Parameters<typeof PeriodHeadline>[0]
const base: Props = {
  scale: 'year',
  periodLabel: '2025',
  total: 3600,
  typical: 300,
  typicalMonths: 3,
  change: null,
  monthState: null,
  currency: 'USD',
}
const show = (over: Partial<Props> = {}) =>
  render(<PeriodHeadline {...base} {...over} />)

describe('PeriodHeadline — Año', () => {
  it('leads with the mes típico, its months, and the year total that opens the rows', () => {
    const onOpenTotal = vi.fn()
    show({ onOpenTotal })
    expect(
      screen.getByRole('heading', { level: 2, name: 'Tu mes típico en 2025' })
    ).toBeInTheDocument()
    expect(screen.getByText('US$ 300,00')).toBeInTheDocument()
    expect(screen.getByText('Mediana de 3 meses completos')).toBeInTheDocument()
    const total = screen.getByRole('button', {
      name: 'Ver todos los gastos de 2025',
    })
    expect(total).toHaveTextContent('US$ 3.600,00 en 2025')
    fireEvent.click(total)
    expect(onOpenTotal).toHaveBeenCalledTimes(1)
  })

  it('never makes the median a button', () => {
    show({ onOpenTotal: () => {} })
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })

  it('says the singular: Mediana de 1 mes completo', () => {
    show({ typicalMonths: 1 })
    expect(screen.getByText('Mediana de 1 mes completo')).toBeInTheDocument()
  })

  it('shows the year total only before any complete month', () => {
    show({ typical: null, typicalMonths: 0, onOpenTotal: () => {} })
    expect(
      screen.getByRole('heading', { level: 2, name: 'Tus gastos en 2025' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Ver todos los gastos de 2025' })
    ).toHaveTextContent('US$ 3.600,00')
    expect(
      screen.getByText('Todavía no hay meses completos en 2025: sin mes típico')
    ).toBeInTheDocument()
  })

  it('has no button at $0', () => {
    show({ total: 0, typical: null, onOpenTotal: () => {} })
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('PeriodHeadline — Mes', () => {
  const mes: Partial<Props> = {
    scale: 'month',
    periodLabel: 'noviembre de 2025',
    total: 340,
    typical: 300,
    typicalMonths: 3,
    monthState: 'complete',
  }

  it('compares a complete month with its mes típico', () => {
    show({
      ...mes,
      change: { delta: 40, pct: 40 / 300, steady: false },
      onOpenTotal: () => {},
    })
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Tus gastos en noviembre de 2025',
      })
    ).toBeInTheDocument()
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
  })

  it('says the singular of the previous months', () => {
    show({ ...mes, typicalMonths: 1 })
    expect(
      screen.getByText(
        'Mes típico: US$ 300,00 (mediana de 1 mes completo anterior)'
      )
    ).toBeInTheDocument()
  })

  it('says there is nothing to compare with before a complete month', () => {
    show({ ...mes, typical: null, typicalMonths: 0 })
    expect(
      screen.getByText(
        'Todavía no hay meses completos antes de noviembre de 2025 para comparar'
      )
    ).toBeInTheDocument()
    expect(screen.queryByText(/▲|▼|como siempre/)).toBeNull()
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
    show({ ...mes, change: { delta: 2, pct: 0.01, steady: true } })
    expect(screen.getByText('≈ como siempre')).toBeInTheDocument()
  })
})
