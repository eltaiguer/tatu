import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { OverviewMonth } from '../../services/charts/spend-overview'
import { MonthBars } from './MonthBars'

function month(key: string, over: Partial<OverviewMonth> = {}): OverviewMonth {
  return {
    month: key,
    inData: true,
    spend: { hogar: 0, personal: 0, total: 0, personalUncategorized: 0 },
    income: 0,
    incomeUncategorized: 0,
    net: 0,
    complete: true,
    inProgress: false,
    missing: [],
    absent: [],
    ...over,
  }
}
const spend = (hogar: number, personal: number) => ({
  hogar,
  personal,
  total: hogar + personal,
  personalUncategorized: 0,
})

// A 2025 with data from March to June: March complete, the rest not.
function year(): OverviewMonth[] {
  return Array.from({ length: 12 }, (_, i) => {
    const key = `2025-${String(i + 1).padStart(2, '0')}`
    if (i < 2) return month(key, { inData: false, complete: false })
    if (i === 2) return month(key, { spend: spend(700, 300) })
    if (i === 3) return month(key, { spend: spend(100, 50), complete: false })
    return month(key, { inData: false, complete: false })
  })
}

function setup(over: Partial<Parameters<typeof MonthBars>[0]> = {}) {
  const onPick = vi.fn()
  const result = render(
    <MonthBars
      months={year()}
      reference={500}
      referenceLabel="mes típico"
      currency="USD"
      onPick={onPick}
      {...over}
    />
  )
  return { onPick, ...result }
}

describe('MonthBars', () => {
  it('has one button per month with data, named with both parts', () => {
    setup()
    const group = screen.getByRole('group', { name: 'Mes a mes 2025' })
    const buttons = within(group).getAllByRole('button')
    expect(buttons).toHaveLength(2)
    expect(
      screen.getByRole('button', {
        name: 'Ver marzo 2025: US$ 1.000,00 · Hogar US$ 700,00 · Personal US$ 300,00',
      })
    ).toBeInTheDocument()
  })

  it('says a partial month is incomplete in its name and draws "parcial"', () => {
    setup()
    expect(
      screen.getByRole('button', {
        name: 'Ver abril 2025: US$ 150,00 · Hogar US$ 100,00 · Personal US$ 50,00 · mes incompleto',
      })
    ).toBeInTheDocument()
    expect(screen.getAllByText('parcial')).toHaveLength(1)
  })

  it('opens a month on click and on Enter', async () => {
    const { onPick } = setup()
    const march = screen.getByRole('button', { name: /^Ver marzo 2025/ })
    fireEvent.click(march)
    expect(onPick).toHaveBeenLastCalledWith('2025-03')
    march.focus()
    await userEvent.keyboard('{Enter}')
    expect(onPick).toHaveBeenCalledTimes(2)
  })

  it('presses only the selected month', () => {
    setup({ selected: '2025-03' })
    expect(screen.getByRole('button', { name: /^Ver marzo/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(screen.getByRole('button', { name: /^Ver abril/ })).toHaveAttribute(
      'aria-pressed',
      'false'
    )
  })

  it('draws the mes típico line only when there is one', () => {
    const { container, rerender } = setup()
    expect(
      container.querySelector('[data-reference-legend]')
    ).toHaveTextContent('mes típico US$ 500')
    expect(container.querySelector('[data-reference-line]')).not.toBeNull()
    rerender(
      <MonthBars
        months={year()}
        reference={null}
        referenceLabel="mes típico"
        currency="USD"
        onPick={() => {}}
      />
    )
    expect(container.querySelector('[data-reference-line]')).toBeNull()
    expect(container.querySelector('[data-reference-legend]')).toBeNull()
  })

  it('names the mes típico in a legend above the bars, never over them', () => {
    const { container } = setup()
    const legend = container.querySelector('[data-reference-legend]')!
    const bars = container.querySelector('[data-bar-art]')!
    // The label is not inside the area the bars are drawn in.
    expect(legend.compareDocumentPosition(bars)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    )
    expect(container.querySelector('[data-reference-line]')!.textContent).toBe(
      ''
    )
  })

  it('keeps the decoration (reference line, bars, hatch) out of the accessibility tree', () => {
    const { container } = setup()
    expect(container.querySelector('[data-reference-line]')).toHaveAttribute(
      'aria-hidden',
      'true'
    )
    for (const art of container.querySelectorAll('[data-bar-art]')) {
      expect(art).toHaveAttribute('aria-hidden', 'true')
    }
    expect(container.querySelectorAll('[data-bar-art]').length).toBe(2)
  })

  it('draws no NaN with all-zero months', () => {
    const zeros = year().map((m) => ({ ...m, spend: spend(0, 0) }))
    const { container } = setup({ months: zeros, reference: null })
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/)
  })
})
