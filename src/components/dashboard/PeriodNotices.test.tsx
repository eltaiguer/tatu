import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { OverviewMonth } from '../../services/charts/spend-overview'
import { PeriodNotices } from './PeriodNotices'

function month(key: string, over: Partial<OverviewMonth> = {}): OverviewMonth {
  return {
    month: key,
    inData: true,
    spend: { hogar: 0, personal: 0, total: 0, personalUncategorized: 0 },
    income: 0,
    incomeUncategorized: 0,
    net: 0,
    complete: false,
    inProgress: false,
    missing: [],
    absent: [],
    ...over,
  }
}

describe('PeriodNotices (Año)', () => {
  it('names several incomplete months in one line', () => {
    render(
      <PeriodNotices
        scale="year"
        currentMonth="2026-06"
        incomplete={[month('2025-03'), month('2025-04'), month('2025-05')]}
      />
    )
    expect(
      screen.getByText(
        '3 meses incompletos: mar. 2025, abr. 2025 y may. 2025 · no entran en el mes típico'
      )
    ).toBeInTheDocument()
  })

  it('says it in the singular for one month', () => {
    render(
      <PeriodNotices
        scale="year"
        currentMonth="2026-06"
        incomplete={[month('2025-03')]}
      />
    )
    expect(
      screen.getByText(
        '1 mes incompleto: mar. 2025 · no entran en el mes típico'
      )
    ).toBeInTheDocument()
  })

  it('shows nothing when there is no incomplete month', () => {
    const { container } = render(
      <PeriodNotices scale="year" currentMonth="2026-06" incomplete={[]} />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('offers Importar extracto only with an absent account and a handler', () => {
    const onImport = vi.fn()
    const { rerender } = render(
      <PeriodNotices
        scale="year"
        currentMonth="2026-06"
        incomplete={[
          month('2025-03', {
            missing: ['credit_card'],
            absent: ['credit_card'],
          }),
        ]}
        onImport={onImport}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Importar extracto/ }))
    expect(onImport).toHaveBeenCalledTimes(1)

    // Missing but not absent (the account has rows around it): no button.
    rerender(
      <PeriodNotices
        scale="year"
        currentMonth="2026-06"
        incomplete={[month('2025-03', { missing: ['credit_card'] })]}
        onImport={onImport}
      />
    )
    expect(
      screen.queryByRole('button', { name: /Importar extracto/ })
    ).toBeNull()

    // Absent but no handler.
    rerender(
      <PeriodNotices
        scale="year"
        currentMonth="2026-06"
        incomplete={[
          month('2025-03', {
            missing: ['credit_card'],
            absent: ['credit_card'],
          }),
        ]}
      />
    )
    expect(
      screen.queryByRole('button', { name: /Importar extracto/ })
    ).toBeNull()
  })

  it('never lists the running month, and never asks for its statement', () => {
    render(
      <PeriodNotices
        scale="year"
        currentMonth="2026-06"
        incomplete={[
          month('2026-06', {
            inProgress: true,
            absent: ['credit_card'],
            missing: ['credit_card'],
          }),
        ]}
        onImport={() => {}}
      />
    )
    expect(screen.queryByText(/incompleto/)).toBeNull()
    expect(
      screen.queryByRole('button', { name: /Importar extracto/ })
    ).toBeNull()
  })
})

describe('PeriodNotices (Mes)', () => {
  it('names the missing accounts and offers the import', () => {
    const onImport = vi.fn()
    render(
      <PeriodNotices
        scale="month"
        currentMonth="2026-06"
        incomplete={[
          month('2025-11', {
            missing: ['credit_card', 'bank_account_uyu'],
            absent: ['credit_card'],
          }),
        ]}
        onImport={onImport}
      />
    )
    expect(
      screen.getByText(
        'A nov. 2025 le faltan datos de Tarjeta de crédito y Cuenta $U · no se compara hasta que esté completo'
      )
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Importar extracto/ }))
    expect(onImport).toHaveBeenCalled()
  })

  it('says the running month has not ended, with no import button', () => {
    render(
      <PeriodNotices
        scale="month"
        currentMonth="2026-06"
        incomplete={[
          month('2026-06', {
            inProgress: true,
            missing: ['credit_card'],
            absent: ['credit_card'],
          }),
        ]}
        onImport={() => {}}
      />
    )
    expect(
      screen.getByText(
        'Junio todavía no terminó · no se compara hasta que termine'
      )
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Importar extracto/ })
    ).toBeNull()
  })
})
