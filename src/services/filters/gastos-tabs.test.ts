import { describe, expect, it } from 'vitest'
import { parseFilterParams } from './url-filters'
import { gastosTabs } from './gastos-tabs'

function split(to: string) {
  const [pathname, search = ''] = to.split('?')
  return { pathname, params: new URLSearchParams(search) }
}

describe('gastosTabs', () => {
  it('sends the Resumen year to Movimientos as its range', () => {
    const { pathname, params } = split(
      gastosTabs({ from: 'resumen', period: { scale: 'year', year: '2025' } })
        .movimientos
    )
    expect(pathname).toBe('/transacciones')
    expect(params.get('desde')).toBe('2025-01-01')
    expect(params.get('hasta')).toBe('2025-12-31')
    expect([...params.keys()].sort()).toEqual(['desde', 'hasta'])
  })

  it('sends the Resumen month to Movimientos as its month', () => {
    const { pathname, params } = split(
      gastosTabs({
        from: 'resumen',
        period: { scale: 'month', month: '2025-11' },
      }).movimientos
    )
    expect(pathname).toBe('/transacciones')
    expect(params.get('periodo')).toBe('2025-11')
    expect([...params.keys()]).toEqual(['periodo'])
  })

  it("carries Movimientos' month to Resumen", () => {
    const { pathname, params } = split(
      gastosTabs({
        from: 'movimientos',
        period: { mode: 'month', y: 2025, m: 2 },
      }).resumen
    )
    expect(pathname).toBe('/')
    expect(params.get('periodo')).toBe('2025-03')
  })

  it('carries a full-year range to Resumen as the year', () => {
    const { params } = split(
      gastosTabs({
        from: 'movimientos',
        period: { mode: 'range', from: '2025-01-01', to: '2025-12-31' },
      }).resumen
    )
    expect(params.get('periodo')).toBe('2025')
  })

  it('leaves Resumen on its default for any other Movimientos period', () => {
    for (const period of [
      { mode: 'recent', n: 3 },
      { mode: 'all' },
      undefined,
    ] as const) {
      expect(gastosTabs({ from: 'movimientos', period }).resumen).toBe('/')
    }
  })

  it('opens Movimientos with no period when Resumen has none to carry', () => {
    expect(gastosTabs({ from: 'resumen' }).movimientos).toBe('/transacciones')
  })

  it('produces a link Movimientos reads back as the same period', () => {
    const { params } = split(
      gastosTabs({
        from: 'resumen',
        period: { scale: 'month', month: '2024-02' },
      }).movimientos
    )
    expect(parseFilterParams(`?${params}`).period).toEqual({
      mode: 'month',
      y: 2024,
      m: 1,
    })
  })
})
