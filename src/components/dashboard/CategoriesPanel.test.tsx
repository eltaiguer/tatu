import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { YearCategoryLine } from '../../services/charts/spend-overview'
import { CategoriesPanel } from './CategoriesPanel'

const lines: YearCategoryLine[] = [
  { category: 'groceries', hogar: 600, personal: 0, total: 600, typical: 200 },
  {
    category: 'restaurants',
    hogar: 30,
    personal: 270,
    total: 300,
    typical: 100,
  },
]

function setup() {
  render(
    <CategoriesPanel
      lines={lines}
      scale="year"
      comparable={false}
      periodLabel="2025"
      currency="USD"
      onOpen={vi.fn()}
    />
  )
  return screen.getByRole('region', { name: 'Categorías' })
}

describe('CategoriesPanel', () => {
  it('is a panel titled Categorías with the period beside it, holding the table', () => {
    const region = setup()
    expect(
      within(region).getByRole('heading', { level: 2, name: 'Categorías' })
    ).toBeInTheDocument()
    expect(within(region).getByText('2025')).toBeInTheDocument()
    expect(
      within(region).getByRole('table', { name: 'Categorías de 2025' })
    ).toBeInTheDocument()
  })

  it('keeps the view toggle in the panel header, and it filters the table', () => {
    const region = setup()
    const group = within(region).getByRole('radiogroup', {
      name: 'Categorías: ver',
    })
    // In the header, not in the table below it.
    expect(
      within(within(region).getByRole('table')).queryByRole('radiogroup')
    ).toBeNull()
    const rows = () => within(region).getAllByRole('row').slice(1)

    expect(rows()).toHaveLength(2)
    fireEvent.click(within(group).getByRole('radio', { name: 'Solo Personal' }))
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toHaveTextContent(/Restaurantes/)
    fireEvent.click(within(group).getByRole('radio', { name: 'Solo Hogar' }))
    expect(rows()[0]).toHaveTextContent(/Alimentación/)
  })
})
