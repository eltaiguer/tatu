import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { replaceCustomCategories } from '../../services/categories/category-store'
import type {
  MonthCategoryLine,
  YearCategoryLine,
} from '../../services/charts/spend-overview'
import { CategoryTable } from './CategoryTable'

afterEach(() => replaceCustomCategories([]))

const year: YearCategoryLine[] = [
  { category: 'groceries', hogar: 600, personal: 0, total: 600, typical: 200 },
  {
    category: 'restaurants',
    hogar: 30,
    personal: 270,
    total: 300,
    typical: 100,
  },
  { category: 'personal', hogar: 0, personal: 90, total: 90, typical: null },
]
const monthLines: MonthCategoryLine[] = [
  {
    category: 'groceries',
    hogar: 250,
    personal: 0,
    total: 250,
    typical: 200,
    change: { delta: 50, pct: 0.25, steady: false },
  },
  {
    category: 'transport',
    hogar: 0,
    personal: 0,
    total: 0,
    typical: 40,
    change: { delta: -40, pct: -1, steady: false },
  },
]

type Props = Parameters<typeof CategoryTable>[0]
function setup(over: Partial<Props> = {}) {
  const onOpen = vi.fn()
  const props: Props = {
    lines: year,
    scale: 'year',
    comparable: false,
    periodLabel: '2025',
    currency: 'USD',
    view: 'all',
    onOpen,
    ...over,
  }
  const { rerender } = render(<CategoryTable {...props} />)
  return {
    onOpen,
    rerender: (next: Partial<Props>) =>
      rerender(<CategoryTable {...props} {...next} />),
  }
}
const typicalOf = (row: HTMLElement) =>
  row.querySelector('[data-typical-cell]')!.textContent
const names = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getByRole('rowheader').textContent)

describe('CategoryTable', () => {
  it('lists categories with labels from the registry', () => {
    setup()
    expect(names().join('|')).toMatch(
      /Alimentación.*Restaurantes.*Cuidado personal/
    )
  })

  it('relabels a custom category', () => {
    replaceCustomCategories([
      { id: 'viajes', label: 'Viajes', color: '#123456', icon: '' },
    ])
    setup({
      lines: [
        { category: 'viajes', hogar: 0, personal: 50, total: 50, typical: 10 },
      ],
    })
    expect(screen.getByRole('rowheader')).toHaveTextContent('Viajes')
  })

  it('opens exactly the cell clicked, with the right patch', () => {
    const { onOpen } = setup()
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Ver los gastos en Alimentación de 2025',
      })
    )
    expect(onOpen).toHaveBeenLastCalledWith({
      category: 'groceries',
      type: 'debit',
    })
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Ver los gastos del hogar en Alimentación de 2025',
      })
    )
    expect(onOpen).toHaveBeenLastCalledWith({
      category: 'groceries',
      type: 'debit',
      household: 'household',
    })
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Ver los gastos personales en Restaurantes de 2025',
      })
    )
    expect(onOpen).toHaveBeenLastCalledWith({
      category: 'restaurants',
      type: 'debit',
      household: 'not_household',
    })
  })

  it('writes every summed cell exactly as formatCurrency does', () => {
    setup()
    const total = screen.getByRole('button', {
      name: 'Ver los gastos en Alimentación de 2025',
    })
    expect(total.textContent).toBe('US$ 600,00')
  })

  it('has no drill for a cell under half a cent', () => {
    setup()
    expect(
      screen.queryByRole('button', {
        name: 'Ver los gastos personales en Alimentación de 2025',
      })
    ).toBeNull()
    expect(
      screen.queryByRole('button', {
        name: 'Ver los gastos del hogar en Cuidado personal de 2025',
      })
    ).toBeNull()
  })

  it('filters and sorts by the view it is given', () => {
    const { rerender } = setup({ view: 'hogar' })
    expect(names()).toHaveLength(2)
    expect(names()[0]).toMatch(/Alimentación/)
    rerender({ view: 'personal' })
    expect(names()).toHaveLength(2)
    expect(names()[0]).toMatch(/Restaurantes/)
    expect(names()[1]).toMatch(/Cuidado personal/)
  })

  it('shows the mes típico as text in Año, and — when there is none', () => {
    setup()
    expect(screen.getByText('US$ 200,00')).toBeInTheDocument()
    const row = screen.getByRole('rowheader', {
      name: /Cuidado personal/,
    }).parentElement!
    expect(within(row).getByText('—')).toBeInTheDocument()
    expect(typicalOf(row)).toBe('—')
  })

  it('in Mes shows the change and the typical, and lists a stopped category at 0', () => {
    setup({
      lines: monthLines,
      scale: 'month',
      comparable: true,
      periodLabel: 'noviembre de 2025',
    })
    expect(names()).toHaveLength(2)
    const groceries = screen.getByRole('rowheader', {
      name: /Alimentación/,
    }).parentElement!
    expect(within(groceries).getByText(/▲ 25%/)).toBeInTheDocument()
    expect(typicalOf(groceries)).toMatch(/típico US\$ 200,00/)
    const transport = screen.getByRole('rowheader', {
      name: /Transporte/,
    }).parentElement!
    expect(within(transport).queryByRole('button')).toBeNull()
    expect(within(transport).getByText(/▼ 100%/)).toBeInTheDocument()
  })

  it('in Mes not comparable hides the lines at zero and the deltas', () => {
    setup({
      lines: monthLines.map((l) => ({ ...l, change: null })),
      scale: 'month',
      comparable: false,
      periodLabel: 'noviembre de 2025',
    })
    expect(names()).toHaveLength(1)
    expect(screen.queryByText(/▲|▼/)).toBeNull()
    expect(
      typicalOf(
        screen.getByRole('rowheader', { name: /Alimentación/ }).parentElement!
      )
    ).toBe('típico US$ 200,00')
  })

  it('shows — for the mes típico when a Mes line has none', () => {
    setup({
      lines: [
        {
          category: 'groceries',
          hogar: 10,
          personal: 0,
          total: 10,
          typical: null,
          change: null,
        },
      ],
      scale: 'month',
      comparable: false,
      periodLabel: 'noviembre de 2025',
    })
    const row = screen.getByRole('rowheader').parentElement!
    expect(typicalOf(row)).toBe('—')
  })

  it('keeps the parts line in the accessibility tree, without buttons', () => {
    // Between `sm` and `xl` the Hogar / Personal cells are not shown, so this
    // line is what a screen reader hears of them; from `xl` it is display:none.
    setup()
    const row = screen.getByRole('rowheader', {
      name: /Restaurantes/,
    }).parentElement!
    const summary = row.querySelector('[data-mobile-summary]')!
    expect(summary.closest('[aria-hidden="true"]')).toBeNull()
    expect(summary.textContent).toBe(
      'Hogar US$ 30,00 · Personal US$ 270,00 · típico US$ 100,00'
    )
    expect(summary.querySelector('button')).toBeNull()
  })

  it('names each row by its category alone, not by the parts line', () => {
    // Table navigation announces the row header on every cell of the row.
    setup()
    expect(
      screen.getByRole('rowheader', { name: 'Restaurantes' })
    ).toBeInTheDocument()
    expect(screen.getByText(/^Hogar US\$ 30,00 · Personal/)).toBeVisible()
  })

  it('names the típico on that line apart, so it can go where its column shows', () => {
    setup()
    const row = screen.getByRole('rowheader', {
      name: /Restaurantes/,
    }).parentElement!
    const typical = row.querySelector(
      '[data-mobile-summary] [data-summary-typical]'
    )!
    expect(typical.textContent).toBe(' · típico US$ 100,00')
  })

  describe('on a phone, Solo Hogar / Solo Personal show that part', () => {
    // jsdom ignores breakpoints: the cell a phone shows is the one without
    // `hidden` (below `sm`), the others read `hidden sm:block`.
    const cellOf = (row: HTMLElement, name: RegExp | string) =>
      within(row)
        .getByRole('button', { name })
        .closest('[role=cell]') as HTMLElement
    const restaurants = () =>
      screen.getByRole('rowheader', { name: /Restaurantes/ })
        .parentElement as HTMLElement

    it('in Todo the total is the visible cell', () => {
      setup()
      const row = restaurants()
      expect(
        cellOf(row, 'Ver los gastos en Restaurantes de 2025')
      ).not.toHaveClass('hidden')
      expect(cellOf(row, /del hogar en Restaurantes/)).toHaveClass('hidden')
    })

    it('in Solo Hogar the visible amount is the Hogar part, opening the Hogar rows', () => {
      const { onOpen } = setup({ view: 'hogar' })
      const row = restaurants()

      expect(cellOf(row, 'Ver los gastos en Restaurantes de 2025')).toHaveClass(
        'hidden'
      )
      const part = within(row).getByRole('button', {
        name: 'Ver los gastos del hogar en Restaurantes de 2025',
      })
      expect(part.closest('[role=cell]')).not.toHaveClass('hidden')
      expect(part).toHaveTextContent('US$ 30,00')
      fireEvent.click(part)
      expect(onOpen).toHaveBeenCalledWith({
        category: 'restaurants',
        type: 'debit',
        household: 'household',
      })
    })

    it('in Solo Personal the visible amount is the Personal part', () => {
      const { onOpen } = setup({ view: 'personal' })
      const row = restaurants()

      const part = within(row).getByRole('button', {
        name: 'Ver los gastos personales en Restaurantes de 2025',
      })
      expect(part.closest('[role=cell]')).not.toHaveClass('hidden')
      expect(part).toHaveTextContent('US$ 270,00')
      expect(cellOf(row, 'Ver los gastos en Restaurantes de 2025')).toHaveClass(
        'hidden'
      )
      fireEvent.click(part)
      expect(onOpen).toHaveBeenCalledWith({
        category: 'restaurants',
        type: 'debit',
        household: 'not_household',
      })
    })
  })
})
