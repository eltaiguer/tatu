import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { TotalsStrip } from './TotalsStrip'
import { fitMonoFontSize } from '../../utils/formatting'
import type { Transaction } from '../../models'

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

// The amount element of a tile, found by its label.
function amount(label: string): HTMLElement {
  const group = screen.getByRole('group', { name: 'Totales del período' })
  const tile = within(group).getByText(label).closest('.\\@container')
  return tile!.querySelector(':scope > .font-mono') as HTMLElement
}

describe('TotalsStrip phone sizes (#284)', () => {
  it('sizes Gastos to its own figure, not to the longest of the three', () => {
    render(
      <TotalsStrip
        rows={[tx('a', 'debit', 50), tx('b', 'credit', 12345678.9)]}
        homeCurrency="UYU"
        fxRate={40}
      />
    )

    const gastos = amount('Gastos')
    expect(gastos.textContent).toBe('$U 50,00')
    expect(gastos.style.getPropertyValue('--amt-sm')).toBe(
      fitMonoFontSize('$U 50,00', 22)
    )
    // From sm the three share one size.
    const long = ['Ingresos', 'Gastos', 'Balance']
      .map((l) => amount(l).textContent!)
      .reduce((a, b) => (b.length > a.length ? b : a))
    expect(gastos.style.getPropertyValue('--amt-lg')).toBe(
      fitMonoFontSize(long, 22)
    )
  })

  it('sizes Ingresos and Balance together, at most 16px', () => {
    render(
      <TotalsStrip
        rows={[tx('a', 'debit', 50), tx('b', 'credit', 12345678.9)]}
        homeCurrency="UYU"
        fxRate={40}
      />
    )
    const income = amount('Ingresos')
    const balance = amount('Balance')
    const longer =
      income.textContent!.length > balance.textContent!.length
        ? income.textContent!
        : balance.textContent!
    expect(income.style.getPropertyValue('--amt-sm')).toBe(
      fitMonoFontSize(longer, 16)
    )
    expect(balance.style.getPropertyValue('--amt-sm')).toBe(
      fitMonoFontSize(longer, 16)
    )
  })

  it('keeps the one-tile Hogar strip as it was', () => {
    render(
      <TotalsStrip
        rows={[tx('a', 'debit', 50)]}
        homeCurrency="UYU"
        fxRate={40}
        household="household"
      />
    )
    const tile = screen
      .getByText('Gastos del hogar')
      .closest('.\\@container') as HTMLElement
    expect(tile.className).toMatch(/(^| )py-2( |$)/)
    expect(tile.className).not.toMatch(/py-1\.5/)
  })
})

describe('TotalsStrip Personal', () => {
  it('names the Personal strip Gastos personales', () => {
    render(
      <TotalsStrip
        rows={[tx('a', 'debit', 50)]}
        homeCurrency="UYU"
        fxRate={40}
        household="not_household"
      />
    )
    expect(screen.getByText('Gastos personales')).toBeInTheDocument()
    expect(screen.queryByText('Gastos del hogar')).toBeNull()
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
    const tile = screen.getByText(tileLabel).closest('.\\@container')!
    return within(tile as HTMLElement).getByTestId('gastos-por-moneda')
      .textContent!
  }

  it('shows each currency native and the combined total in US$', () => {
    render(<TotalsStrip rows={rows} homeCurrency="UYU" fxRate={40} />)

    expect(amount('Gastos').textContent).toBe('$U 1.400,00')
    expect(split('Gastos')).toBe(
      'Gastos por moneda: US$ 10,00 · $U 1.000,00 · total ≈ US$ 35,00'
    )
  })

  it('leaves the combined out when the big figure is already in US$', () => {
    render(<TotalsStrip rows={rows} homeCurrency="USD" fxRate={40} />)

    expect(amount('Gastos').textContent).toBe('US$ 35,00')
    expect(split('Gastos')).toBe('Gastos por moneda: US$ 10,00 · $U 1.000,00')
  })

  it('splits the Hogar total too', () => {
    render(
      <TotalsStrip
        rows={rows.slice(0, 2)}
        homeCurrency="UYU"
        fxRate={40}
        household="household"
      />
    )

    expect(split('Gastos del hogar')).toBe(
      'Gastos por moneda: US$ 10,00 · $U 1.000,00 · total ≈ US$ 35,00'
    )
  })

  it('shows only the US$ total when one currency has all the expense', () => {
    render(
      <TotalsStrip
        rows={[tx('uyu', 'debit', 1000)]}
        homeCurrency="UYU"
        fxRate={40}
      />
    )

    expect(split('Gastos')).toBe('Gastos por moneda: total ≈ US$ 25,00')
  })

  it('has no line when it would only repeat the US$ figure or there is no expense', () => {
    const { unmount } = render(
      <TotalsStrip rows={rows.slice(1, 3)} homeCurrency="USD" fxRate={40} />
    )
    expect(screen.queryByTestId('gastos-por-moneda')).toBeNull()
    unmount()

    render(<TotalsStrip rows={[]} homeCurrency="UYU" fxRate={40} />)
    expect(screen.queryByTestId('gastos-por-moneda')).toBeNull()
  })

  it('keeps the Gastos amount beside its label on phones', () => {
    render(<TotalsStrip rows={rows} homeCurrency="UYU" fxRate={40} />)
    const label = screen.getByText('Gastos').parentElement!
    expect(label.className).toMatch(/max-sm:basis-0/)
    expect(label.className).toMatch(/max-sm:flex-1/)
  })
})
