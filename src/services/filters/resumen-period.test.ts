import { describe, expect, it } from 'vitest'
import type { Transaction } from '../../models'
import type { OverviewMonth } from '../charts/spend-overview'
import {
  fromUrlPeriod,
  inResumenPeriod,
  resolveResumenPeriod,
  resumenPeriodFromSearch,
  resumenPeriodLabel,
  resumenPeriodToSearch,
  stepResumenPeriod,
  toUrlPeriod,
  withResumenScale,
} from './resumen-period'

function month(
  key: string,
  options: { complete?: boolean; spend?: number; income?: number } = {}
): OverviewMonth {
  const spend = options.spend ?? 0
  return {
    month: key,
    inData: true,
    spend: {
      hogar: 0,
      personal: spend,
      total: spend,
      personalUncategorized: 0,
    },
    income: options.income ?? 0,
    incomeUncategorized: 0,
    net: (options.income ?? 0) - spend,
    complete: options.complete ?? false,
    inProgress: false,
    missing: [],
    absent: [],
  }
}

// 2024-11 .. 2025-03, with 2025-01 a gap month (no rows), and a trailing
// month with only a transfer (no counted row).
const OVERVIEW = {
  months: [
    month('2024-11', { complete: true, spend: 10 }),
    month('2024-12', { complete: true, spend: 20 }),
    month('2025-01'),
    month('2025-02', { spend: 5 }),
    month('2025-03', { complete: true, spend: 30 }),
    month('2025-04'),
  ],
  years: ['2024', '2025'],
  newestComplete: '2025-03',
  newestCounted: '2025-03',
}

describe('resumen period', () => {
  it('reads ?periodo=2025 as a year and ?periodo=2025-11 as a month', () => {
    expect(resumenPeriodFromSearch('?periodo=2025')).toEqual({
      scale: 'year',
      year: '2025',
    })
    expect(resumenPeriodFromSearch('?periodo=2025-11')).toEqual({
      scale: 'month',
      month: '2025-11',
    })
  })

  it('refuses anything else', () => {
    for (const bad of [
      '2025-13',
      '2025-00',
      '2025-3',
      '25',
      '20255',
      '2025-11-01',
      'todo',
      'ultimos-3',
      '%202025',
      '2025%20',
      '',
    ]) {
      expect(resumenPeriodFromSearch(`?periodo=${bad}`)).toBeUndefined()
    }
    expect(resumenPeriodFromSearch('')).toBeUndefined()
    expect(resumenPeriodFromSearch('?periodo= 2025')).toBeUndefined()
  })

  it('ignores other parameters', () => {
    expect(resumenPeriodFromSearch('?hogar=si')).toBeUndefined()
    expect(resumenPeriodFromSearch('?hogar=si&periodo=2025')).toEqual({
      scale: 'year',
      year: '2025',
    })
  })

  it('writes the period', () => {
    expect(resumenPeriodToSearch({ scale: 'year', year: '2025' })).toBe(
      '?periodo=2025'
    )
    expect(resumenPeriodToSearch({ scale: 'month', month: '2025-11' })).toBe(
      '?periodo=2025-11'
    )
    for (const search of ['?periodo=2025', '?periodo=2025-11']) {
      expect(resumenPeriodToSearch(resumenPeriodFromSearch(search)!)).toBe(
        search
      )
    }
  })

  it("converts to Transacciones' period, months 0-based", () => {
    expect(toUrlPeriod({ scale: 'month', month: '2025-11' })).toEqual({
      mode: 'month',
      y: 2025,
      m: 10,
    })
    expect(toUrlPeriod({ scale: 'year', year: '2025' })).toEqual({
      mode: 'range',
      from: '2025-01-01',
      to: '2025-12-31',
    })
  })

  it('knows which rows are in a period', () => {
    const at = (iso: string) =>
      ({ date: new Date(`${iso}T00:00:00.000Z`) }) as Transaction
    const year = { scale: 'year', year: '2025' } as const
    const nov = { scale: 'month', month: '2025-11' } as const
    expect(inResumenPeriod(at('2025-12-31'), year)).toBe(true)
    expect(inResumenPeriod(at('2026-01-01'), year)).toBe(false)
    expect(inResumenPeriod(at('2025-11-30'), nov)).toBe(true)
    expect(inResumenPeriod(at('2025-12-01'), nov)).toBe(false)
  })

  it('defaults to the year of the newest complete month, else of the newest counted one', () => {
    expect(resolveResumenPeriod(undefined, OVERVIEW)).toEqual({
      scale: 'year',
      year: '2025',
    })
    expect(
      resolveResumenPeriod(undefined, {
        ...OVERVIEW,
        newestComplete: '2024-12',
      })
    ).toEqual({ scale: 'year', year: '2024' })
    expect(
      resolveResumenPeriod(undefined, {
        ...OVERVIEW,
        newestComplete: null,
        newestCounted: '2024-11',
      })
    ).toEqual({ scale: 'year', year: '2024' })
    expect(
      resolveResumenPeriod(undefined, {
        months: [],
        years: [],
        newestComplete: null,
        newestCounted: null,
      })
    ).toBeNull()
  })

  it('keeps a requested period inside the data', () => {
    const nov = { scale: 'month', month: '2024-11' } as const
    expect(resolveResumenPeriod(nov, OVERVIEW)).toEqual(nov)
    const y24 = { scale: 'year', year: '2024' } as const
    expect(resolveResumenPeriod(y24, OVERVIEW)).toEqual(y24)
  })

  it('falls back to the default for a year or month outside the data', () => {
    const fallback = { scale: 'year', year: '2025' }
    expect(
      resolveResumenPeriod({ scale: 'year', year: '1999' }, OVERVIEW)
    ).toEqual(fallback)
    expect(
      resolveResumenPeriod({ scale: 'month', month: '2024-05' }, OVERVIEW)
    ).toEqual(fallback)
  })

  it('steps a year over the years with data, and a month over every month from the first to the last with data', () => {
    expect(
      stepResumenPeriod({ scale: 'year', year: '2024' }, 1, OVERVIEW)
    ).toEqual({ scale: 'year', year: '2025' })
    expect(
      stepResumenPeriod({ scale: 'year', year: '2024' }, -1, OVERVIEW)
    ).toBeNull()
    expect(
      stepResumenPeriod({ scale: 'year', year: '2025' }, 1, OVERVIEW)
    ).toBeNull()

    // The gap month 2025-01 is a step like any other.
    expect(
      stepResumenPeriod({ scale: 'month', month: '2024-12' }, 1, OVERVIEW)
    ).toEqual({ scale: 'month', month: '2025-01' })
    expect(
      stepResumenPeriod({ scale: 'month', month: '2025-02' }, -1, OVERVIEW)
    ).toEqual({ scale: 'month', month: '2025-01' })
    expect(
      stepResumenPeriod({ scale: 'month', month: '2024-11' }, -1, OVERVIEW)
    ).toBeNull()
    expect(
      stepResumenPeriod({ scale: 'month', month: '2025-04' }, 1, OVERVIEW)
    ).toBeNull()
  })

  it("switching to Mes picks the year's newest complete month, else its newest counted month, else its last month with data", () => {
    const year25 = { scale: 'year', year: '2025' } as const
    expect(withResumenScale(year25, 'month', OVERVIEW)).toEqual({
      scale: 'month',
      month: '2025-03',
    })
    // No complete month in 2025: the newest counted one, not the trailing
    // month that only holds a transfer.
    const noComplete = {
      ...OVERVIEW,
      months: OVERVIEW.months.map((m) => ({ ...m, complete: false })),
    }
    expect(withResumenScale(year25, 'month', noComplete)).toEqual({
      scale: 'month',
      month: '2025-03',
    })
    // Nothing counted in the year: its last month with data.
    const nothing = {
      ...noComplete,
      months: noComplete.months.map((m) => ({
        ...m,
        spend: { ...m.spend, total: 0, personal: 0 },
        income: 0,
      })),
    }
    expect(withResumenScale(year25, 'month', nothing)).toEqual({
      scale: 'month',
      month: '2025-04',
    })
  })

  it("switching to Año takes the month's year", () => {
    expect(
      withResumenScale({ scale: 'month', month: '2024-12' }, 'year', OVERVIEW)
    ).toEqual({ scale: 'year', year: '2024' })
  })

  it('leaves a period alone when it already has that scale', () => {
    const year = { scale: 'year', year: '2025' } as const
    expect(withResumenScale(year, 'year', OVERVIEW)).toBe(year)
  })

  it('labels a year and a month', () => {
    expect(resumenPeriodLabel({ scale: 'year', year: '2025' })).toBe('2025')
    // Not September: ICU says "setiembre" or "septiembre" by Node build.
    expect(resumenPeriodLabel({ scale: 'month', month: '2025-03' })).toBe(
      'marzo de 2025'
    )
  })
})

describe('fromUrlPeriod', () => {
  it('reads a month (0-based in, YYYY-MM out)', () => {
    expect(fromUrlPeriod({ mode: 'month', y: 2025, m: 10 })).toEqual({
      scale: 'month',
      month: '2025-11',
    })
    expect(fromUrlPeriod({ mode: 'month', y: 2025, m: 0 })).toEqual({
      scale: 'month',
      month: '2025-01',
    })
  })

  it('reads a range of exactly one calendar year as that year', () => {
    expect(
      fromUrlPeriod({ mode: 'range', from: '2025-01-01', to: '2025-12-31' })
    ).toEqual({ scale: 'year', year: '2025' })
  })

  it('round-trips with toUrlPeriod', () => {
    const year = { scale: 'year', year: '2024' } as const
    const month = { scale: 'month', month: '2024-02' } as const
    expect(fromUrlPeriod(toUrlPeriod(year))).toEqual(year)
    expect(fromUrlPeriod(toUrlPeriod(month))).toEqual(month)
  })

  it('has no Resumen period for anything else', () => {
    expect(fromUrlPeriod({ mode: 'all' })).toBeUndefined()
    expect(fromUrlPeriod({ mode: 'recent', n: 3 })).toBeUndefined()
    expect(
      fromUrlPeriod({ mode: 'range', from: '2025-02-01', to: '2025-12-31' })
    ).toBeUndefined()
    expect(
      fromUrlPeriod({ mode: 'range', from: '2024-01-01', to: '2025-12-31' })
    ).toBeUndefined()
    expect(
      fromUrlPeriod({ mode: 'range', from: '2025-01-01', to: '' })
    ).toBeUndefined()
    expect(fromUrlPeriod(undefined)).toBeUndefined()
  })
})
