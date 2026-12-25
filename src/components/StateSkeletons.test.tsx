import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { ViewSkeleton } from './StateSkeletons'
import type { View } from './AppSidebar'

const VIEWS: View[] = [
  'overview',
  'transactions',
  'insights',
  'categories',
  'settings',
]

// #203: the skeletons were silent to screen readers during a slow sync.
describe('ViewSkeleton', () => {
  it.each(VIEWS)('announces the %s loading state as busy', (view) => {
    render(<ViewSkeleton view={view} />)

    const status = screen.getByRole('status')
    expect(status).toHaveAttribute('aria-busy', 'true')
    expect(status).toHaveTextContent('Cargando…')
  })
})

// The two Gastos views keep their band's tabs while loading, so the band does
// not change height when the real header replaces the skeleton.
describe('ViewSkeleton tabs placeholders', () => {
  it.each(['overview', 'transactions', 'insights'] as const)(
    'holds two tab bars in the %s band',
    (view) => {
      render(<ViewSkeleton view={view} />)
      expect(screen.getAllByTestId('tab-skeleton')).toHaveLength(2)
    }
  )

  it('holds three tab bars in the categories band', () => {
    render(<ViewSkeleton view="categories" />)
    expect(screen.getAllByTestId('tab-skeleton')).toHaveLength(3)
  })

  it.each([
    ['categorias', 1],
    ['reglas', 1],
    ['hogar', 0],
  ] as const)(
    'draws the action of the %s tab of Categorías (%i)',
    (categoriesTab, count) => {
      render(<ViewSkeleton view="categories" categoriesTab={categoriesTab} />)
      expect(screen.queryAllByTestId('action-skeleton')).toHaveLength(count)
    }
  )

  it('has none in the settings band', () => {
    render(<ViewSkeleton view="settings" />)
    expect(screen.queryAllByTestId('tab-skeleton')).toHaveLength(0)
  })

  it('draws the plain band, without tabs, for the review mode', () => {
    render(<ViewSkeleton view="transactions" reviewMode />)
    expect(screen.queryAllByTestId('tab-skeleton')).toHaveLength(0)
  })

  it('keeps the table body outside the review mode', () => {
    render(<ViewSkeleton view="transactions" />)
    expect(screen.getByTestId('table-skeleton')).toBeInTheDocument()
    expect(screen.queryByTestId('review-card-skeleton')).toBeNull()
  })

  it('shapes the review mode body as its one centred card, not the table', () => {
    render(<ViewSkeleton view="transactions" reviewMode />)
    expect(screen.getByTestId('review-card-skeleton')).toBeInTheDocument()
    expect(screen.queryByTestId('table-skeleton')).toBeNull()
  })
})

// Categorías loads as what it becomes: the band with its tabs, the tab's first
// line, then one table panel of rows.
describe('Categorías skeleton', () => {
  it('draws the first line, then one table panel of rows', () => {
    render(<ViewSkeleton view="categories" />)

    expect(screen.getByTestId('categories-line-skeleton')).toBeInTheDocument()
    expect(screen.getByTestId('categories-table-skeleton')).toBeInTheDocument()
    expect(screen.getAllByTestId('categories-row-skeleton')).toHaveLength(8)
  })
})

// Resumen loads as the panels it becomes: the strip, Mes a mes, Categorías.
describe('ViewSkeleton overview body', () => {
  it('is a stat strip panel, then the bars panel and the table panel', () => {
    render(<ViewSkeleton view="overview" />)
    const shapes = screen
      .getAllByTestId(/^(stat-strip|bars|categories)-skeleton$/)
      .map((el) => el.dataset.testid)
    expect(shapes).toEqual([
      'stat-strip-skeleton',
      'bars-skeleton',
      'categories-skeleton',
    ])
  })

  it('draws a tile per figure: six in Año, five in Mes', () => {
    const tiles = () => screen.getAllByTestId('stat-tile-skeleton').length
    const { unmount } = render(<ViewSkeleton view="overview" />)
    expect(tiles()).toBe(6)
    unmount()
    render(<ViewSkeleton view="overview" resumenScale="month" />)
    expect(tiles()).toBe(5)
  })

  it('lays its tiles out in as many columns as it draws, like the loaded strip', () => {
    // An empty column would show as a grey cell, then jump on load.
    const columns = () => {
      const tile = screen.getAllByTestId('stat-tile-skeleton')[0]
      return Number(
        tile.parentElement!.style.getPropertyValue('--stat-columns')
      )
    }
    const { unmount } = render(<ViewSkeleton view="overview" />)
    expect(columns()).toBe(screen.getAllByTestId('stat-tile-skeleton').length)
    unmount()
    render(<ViewSkeleton view="overview" resumenScale="month" />)
    expect(columns()).toBe(5)
  })
})

// Insights loads as the panels it becomes: first line, 3-tile strip, panels.
describe('ViewSkeleton insights body', () => {
  it('is the first line, a three-tile strip, then two panels of three rows', () => {
    render(<ViewSkeleton view="insights" />)
    const shapes = screen
      .getAllByTestId(/^(insights-line|stat-strip|insights-panel)-skeleton$/)
      .map((el) => el.dataset.testid)
    expect(shapes).toEqual([
      'insights-line-skeleton',
      'stat-strip-skeleton',
      'insights-panel-skeleton',
      'insights-panel-skeleton',
    ])
    expect(screen.getAllByTestId('stat-tile-skeleton')).toHaveLength(3)
    expect(screen.getAllByTestId('insights-row-skeleton')).toHaveLength(6)
  })

  it('draws Configuración as its five panels, with 1, 2, 3, 2 and 4 rows', () => {
    render(<ViewSkeleton view="settings" />)
    const panels = screen.getAllByTestId('settings-panel-skeleton')
    expect(panels).toHaveLength(5)
    expect(
      panels.map(
        (panel) => within(panel).getAllByTestId('settings-row-skeleton').length
      )
    ).toEqual([1, 2, 3, 2, 4])
    expect(screen.queryByTestId('stat-strip-skeleton')).toBeNull()
  })
})

// Movimientos loads as the panels it becomes: the strip, then the table.
describe('ViewSkeleton transactions body', () => {
  const tiles = () => screen.getAllByTestId('stat-tile-skeleton').length

  it('draws the strip before the table, five tiles', () => {
    render(<ViewSkeleton view="transactions" />)
    const shapes = screen
      .getAllByTestId(/^(stat-strip|table)-skeleton$/)
      .map((el) => el.dataset.testid)
    expect(shapes).toEqual(['stat-strip-skeleton', 'table-skeleton'])
    expect(tiles()).toBe(5)
  })

  it('draws one tile, spanning the strip, under the Hogar filter', () => {
    render(<ViewSkeleton view="transactions" householdFilter />)
    expect(tiles()).toBe(1)
    const tile = screen.getByTestId('stat-tile-skeleton')
    expect(tile.parentElement!.style.getPropertyValue('--stat-columns')).toBe(
      '1'
    )
    expect(tile.className).toMatch(/col-span-full/)
  })

  it('gives only the first tile lines under its figure, as the loaded strip does', () => {
    render(<ViewSkeleton view="transactions" />)
    const subs = screen
      .getAllByTestId('stat-tile-skeleton')
      .map((tile) => tile.querySelector('[data-testid=stat-sub-skeleton]'))
    expect(subs.map((sub) => sub?.children.length ?? 0)).toEqual([
      4, 0, 0, 0, 0,
    ])
  })

  it('gives the one Hogar tile three', () => {
    render(<ViewSkeleton view="transactions" householdFilter />)
    expect(screen.getByTestId('stat-sub-skeleton').children.length).toBe(3)
  })

  it('has no strip in the review mode', () => {
    render(<ViewSkeleton view="transactions" reviewMode />)
    expect(screen.queryByTestId('stat-strip-skeleton')).toBeNull()
  })
})
