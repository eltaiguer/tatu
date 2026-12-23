import { describe, it, expect } from 'vitest'
import {
  buildCategorySpendingConverted,
  buildMonthlyTrendsConverted,
  summarizeSavings,
  niceTicks,
  buildMerchantSpendingConverted,
  uncategorizedIncome,
} from './chart-data'
import type { Transaction } from '../../models'
import { Category } from '../../models'
import { parseSantanderDate } from '../parsers/utils'
import { toMonthKey } from '../../utils/date-utils'
import { replaceCustomCategories } from '../categories/category-store'

function makeTransaction(
  id: string,
  overrides: Partial<Transaction> = {}
): Transaction {
  return {
    id,
    date: new Date('2025-01-01T00:00:00.000Z'),
    description: `Transaction ${id}`,
    amount: 10,
    currency: 'USD',
    type: 'debit',
    source: 'bank_account',
    rawData: {},
    ...overrides,
  }
}

describe('chart-data multicurrency converting selectors', () => {
  const RATE = 40

  function makeTx(
    id: string,
    overrides: Partial<Transaction> = {}
  ): Transaction {
    return {
      id,
      date: new Date('2025-01-15T00:00:00.000Z'),
      description: `tx-${id}`,
      amount: 10,
      currency: 'USD',
      type: 'debit',
      source: 'bank_account',
      rawData: {},
      ...overrides,
    }
  }

  describe('buildCategorySpendingConverted', () => {
    it('converts USD expenses to UYU when home is UYU', () => {
      const txs = [
        makeTx('1', {
          amount: 10,
          currency: 'USD',
          type: 'debit',
          category: Category.Groceries,
        }),
        makeTx('2', {
          amount: 400,
          currency: 'UYU',
          type: 'debit',
          category: Category.Groceries,
        }),
      ]
      const result = buildCategorySpendingConverted(txs, 'UYU', RATE)
      expect(result).toHaveLength(1)
      expect(result[0].category).toBe(Category.Groceries)
      expect(result[0].total).toBeCloseTo(800) // 10*40 + 400
    })

    it('counts missing, blank and legacy category ids under the one they mean', () => {
      const txs = [
        makeTx('1', {
          amount: 1,
          currency: 'UYU',
          type: 'debit',
          category: undefined,
        }),
        makeTx('2', {
          amount: 2,
          currency: 'UYU',
          type: 'debit',
          category: '',
        }),
        makeTx('3', {
          amount: 4,
          currency: 'UYU',
          type: 'debit',
          category: 'other',
        }),
        makeTx('4', {
          amount: 8,
          currency: 'UYU',
          type: 'debit',
          category: 'food',
        }),
        makeTx('5', {
          amount: 16,
          currency: 'UYU',
          type: 'debit',
          category: Category.Groceries,
        }),
      ]
      const result = buildCategorySpendingConverted(txs, 'UYU', RATE)
      expect(result).toEqual([
        { category: Category.Groceries, total: 24, count: 2 },
        { category: Category.Uncategorized, total: 7, count: 3 },
      ])
    })

    it('excludes credits and transfers', () => {
      const txs = [
        makeTx('1', { type: 'credit', category: Category.Groceries }),
        makeTx('2', { type: 'debit', category: Category.InternalTransfer }),
        makeTx('3', {
          type: 'debit',
          category: Category.Groceries,
          amount: 20,
        }),
      ]
      const result = buildCategorySpendingConverted(txs, 'USD', RATE)
      expect(result).toHaveLength(1)
      expect(result[0].total).toBe(20)
    })
  })

  describe('buildMonthlyTrendsConverted', () => {
    it('combines USD and UYU amounts for same month into home currency', () => {
      const txs = [
        makeTx('1', {
          amount: 10,
          currency: 'USD',
          type: 'credit',
          category: Category.Income,
          date: new Date('2025-01-10T00:00:00.000Z'),
        }),
        makeTx('2', {
          amount: 200,
          currency: 'UYU',
          type: 'debit',
          date: new Date('2025-01-20T00:00:00.000Z'),
        }),
      ]
      const result = buildMonthlyTrendsConverted(txs, 'UYU', RATE)
      expect(result).toHaveLength(1)
      expect(result[0].month).toBe('2025-01')
      expect(result[0].income).toBeCloseTo(400) // 10 USD * 40
      expect(result[0].expense).toBeCloseTo(200) // 200 UYU
      expect(result[0].net).toBeCloseTo(200)
    })

    it('counts all non-ignored credits as income', () => {
      const txs = [
        makeTx('income', {
          amount: 50,
          currency: 'USD',
          type: 'credit',
          category: Category.Income,
        }),
        makeTx('refund', {
          amount: 10,
          currency: 'USD',
          type: 'credit',
          category: Category.Groceries,
        }),
        makeTx('unknown', { amount: 5, currency: 'USD', type: 'credit' }),
      ]
      const result = buildMonthlyTrendsConverted(txs, 'USD', RATE)
      expect(result[0].income).toBe(65)
      expect(result[0].expense).toBe(0)
    })
  })

  describe('uncategorizedIncome', () => {
    const rows = [
      makeTx('usd', { type: 'credit', amount: 10, currency: 'USD' }),
      makeTx('uyu', { type: 'credit', amount: 405, currency: 'UYU' }),
      makeTx('empty', {
        type: 'credit',
        amount: 5,
        currency: 'USD',
        category: '',
      }),
      makeTx('debit', {
        type: 'debit',
        amount: 99,
        category: Category.Uncategorized,
      }),
      makeTx('groceries', {
        type: 'credit',
        amount: 77,
        category: Category.Groceries,
      }),
      makeTx('parent', { type: 'credit', amount: 66, isSplitParent: true }),
    ]

    it('sums and counts uncategorized credits in a USD home', () => {
      expect(uncategorizedIncome(rows, 'USD', 40.5)).toEqual({
        total: 25,
        count: 3,
      })
    })

    it('converts into a UYU home', () => {
      expect(uncategorizedIncome(rows, 'UYU', 40.5)).toEqual({
        total: 1012.5,
        count: 3,
      })
    })

    it('skips credits when Sin categoría is flagged ignored in totals', () => {
      replaceCustomCategories([
        {
          id: Category.Uncategorized,
          label: 'Sin categoría',
          color: '#999999',
          isIgnored: true,
        },
      ])
      try {
        expect(uncategorizedIncome(rows, 'USD', 40.5)).toEqual({
          total: 0,
          count: 0,
        })
      } finally {
        replaceCustomCategories([])
      }
    })

    it('is empty when there are no uncategorized credits', () => {
      expect(uncategorizedIncome([rows[3], rows[4]], 'USD', 40.5)).toEqual({
        total: 0,
        count: 0,
      })
    })
  })

  describe('ignored categories are never counted', () => {
    it('keeps legacy transfer ids out of category spending', () => {
      const transactions = [
        makeTransaction('tx-1', {
          amount: 30,
          category: Category.Groceries,
        }),
        makeTransaction('tx-2', { amount: 900, category: 'transfer' }),
        makeTransaction('tx-3', { amount: 700, category: 'transfers' }),
      ]

      const result = buildCategorySpendingConverted(transactions, 'USD', 40)

      expect(result).toEqual([
        { category: Category.Groceries, total: 30, count: 1 },
      ])
    })

    it('keeps legacy transfer ids out of monthly trends', () => {
      const transactions = [
        makeTransaction('tx-1', {
          date: new Date('2025-03-10T00:00:00.000Z'),
          amount: 30,
          category: Category.Groceries,
        }),
        makeTransaction('tx-2', {
          date: new Date('2025-03-12T00:00:00.000Z'),
          amount: 900,
          category: 'transfer',
        }),
      ]

      const result = buildMonthlyTrendsConverted(transactions, 'USD', 40)

      expect(result).toEqual([
        { month: '2025-03', income: 0, expense: 30, net: -30 },
      ])
    })
  })
})

describe('summarizeSavings', () => {
  const month = (m: string, net: number) => ({ month: m, net })

  it('uses the median so one large inflow does not make a losing year look positive', () => {
    // Shape of a real account: 6 losing months, 3 positive, one of them a
    // ~US$ 35k one-off that drags the mean far above zero.
    const summary = summarizeSavings([
      month('ene', -3000),
      month('feb', -2600),
      month('mar', 35000),
      month('abr', -200),
      month('may', -1500),
      month('jun', 800),
      month('jul', 100),
      month('ago', -300),
      month('sep', -1468),
    ])

    expect(summary.meanNet).toBeGreaterThan(0)
    expect(summary.typicalNet).toBe(-300)
    expect(summary.positiveMonths).toBe(3)
    expect(summary.totalMonths).toBe(9)
    expect(summary.outlier).toEqual({ month: 'mar', net: 35000 })
  })

  it('names a month in the direction the mean was pulled, not the largest by magnitude', () => {
    // Median −10, mean +156: the −1000 month is the biggest by magnitude but
    // it pulls the mean down, so it cannot be what "inflated" it.
    const summary = summarizeSavings([
      month('ene', -1000),
      month('feb', -10),
      month('mar', -10),
      month('abr', 900),
      month('may', 910),
    ])

    expect(summary.meanNet).toBeGreaterThan(0)
    expect(summary.outlier).toEqual({ month: 'may', net: 910 })
  })

  it('picks the most negative month when a loss drags a positive year below zero', () => {
    const summary = summarizeSavings([
      month('ene', 100),
      month('feb', 120),
      month('mar', 110),
      month('abr', -2000),
      month('may', 1500),
    ])

    expect(summary.typicalNet).toBe(110)
    expect(summary.meanNet).toBeLessThan(0)
    expect(summary.outlier).toEqual({ month: 'abr', net: -2000 })
  })

  it('reports no outlier when mean and median agree', () => {
    const summary = summarizeSavings([
      month('ene', 100),
      month('feb', 300),
      month('mar', 200),
    ])

    expect(summary.typicalNet).toBe(200)
    expect(summary.outlier).toBeNull()
  })

  it('averages the two middle months for an even count', () => {
    expect(
      summarizeSavings([month('a', -100), month('b', 300)]).typicalNet
    ).toBe(100)
  })

  it('handles no data', () => {
    expect(summarizeSavings([])).toEqual({
      typicalNet: 0,
      meanNet: 0,
      positiveMonths: 0,
      totalMonths: 0,
      outlier: null,
    })
  })
})

describe('niceTicks', () => {
  it('produces round, evenly spaced ticks that include zero', () => {
    // Real savings range: a -2.6k month and a +35k month.
    expect(niceTicks(-2600, 35000)).toEqual([
      -10000, 0, 10000, 20000, 30000, 40000,
    ])
  })

  it('includes zero for all-positive data', () => {
    expect(niceTicks(1200, 4800)).toEqual([0, 2000, 4000, 6000])
  })

  it('handles all-negative data', () => {
    expect(niceTicks(-900, -100)).toEqual([-1000, -750, -500, -250, 0])
  })

  it('returns just zero when there is no range', () => {
    expect(niceTicks(0, 0)).toEqual([0])
  })
})

describe('buildMerchantSpendingConverted', () => {
  function tx(id: string, overrides: Partial<Transaction> = {}): Transaction {
    return {
      id,
      date: new Date('2025-01-15T00:00:00.000Z'),
      description: `tx-${id}`,
      amount: 10,
      currency: 'USD',
      type: 'debit',
      source: 'credit_card',
      category: Category.Entertainment,
      rawData: {},
      ...overrides,
    }
  }

  it('merges the noisy variants of one merchant and sums them in the home currency', () => {
    const result = buildMerchantSpendingConverted(
      [
        tx('1', { description: 'NETFLIX.COM 1234TT56', amount: 10 }),
        tx('2', {
          description: 'NETFLIX.COM 7890TT12',
          amount: 400,
          currency: 'UYU',
        }),
        tx('3', {
          description: 'NETFLIX.COM, MONTEVIDEO',
          amount: 10,
          date: new Date('2025-03-15T00:00:00.000Z'),
          category: Category.Shopping,
        }),
        tx('4', { description: 'SPOTIFY P3D110F721', amount: 5 }),
      ],
      'USD',
      40
    )

    expect(result).toEqual([
      {
        key: 'netflix.com',
        label: 'NETFLIX.COM, MONTEVIDEO',
        total: 30,
        count: 3,
        // The most recent row's category.
        categoryId: Category.Shopping,
      },
      {
        key: 'spotify',
        label: 'SPOTIFY P3D110F721',
        total: 5,
        count: 1,
        categoryId: Category.Entertainment,
      },
    ])
  })

  it('counts only expenses that count toward totals', () => {
    const result = buildMerchantSpendingConverted(
      [
        tx('1', { description: 'SHOP', amount: 10 }),
        tx('2', { description: 'SHOP', amount: 99, type: 'credit' }),
        tx('3', { description: 'SHOP', amount: 99, category: 'transfer' }),
        tx('4', { description: 'SHOP', amount: 99, isSplitParent: true }),
      ],
      'USD',
      40
    )

    expect(result).toEqual([
      expect.objectContaining({ key: 'shop', total: 10, count: 1 }),
    ])
  })

  it('orders equal totals the same whatever the input order', () => {
    const a = tx('1', { description: 'ZETA' })
    const b = tx('2', { description: 'ALFA' })
    const keys = (rows: Transaction[]) =>
      buildMerchantSpendingConverted(rows, 'USD', 40).map((m) => m.key)

    expect(keys([a, b])).toEqual(['alfa', 'zeta'])
    expect(keys([b, a])).toEqual(['alfa', 'zeta'])
  })

  it('groups renamed rows under the rename', () => {
    const result = buildMerchantSpendingConverted(
      [
        tx('1', { description: 'UBER *TRIP 1', displayDescription: 'Uber' }),
        tx('2', { description: 'UBER BV 2', displayDescription: 'Uber' }),
      ],
      'USD',
      40
    )

    expect(result).toEqual([
      expect.objectContaining({ key: 'uber', label: 'Uber', count: 2 }),
    ])
  })
})

// #58: Resumen buckets by calendar month. A row dated the 1st in the CSV is in
// that month in any browser zone, and so is a row stored before #58 by a
// UTC-3 browser (03:00Z on its own day).
describe('calendar-month bucketing of imported rows', () => {
  const RATE = 40
  function row(id: string, date: Date): Transaction {
    return {
      id,
      date,
      description: id,
      amount: 10,
      currency: 'USD',
      type: 'debit',
      source: 'bank_account',
      rawData: {},
    }
  }

  it('puts a Mar 1 CSV row in March', () => {
    const mar1 = row('mar1', parseSantanderDate('01/03/2026'))
    const feb28 = row('feb28', parseSantanderDate('28/02/2026'))

    expect(toMonthKey(mar1.date)).toBe('2026-03')
    expect(
      buildMonthlyTrendsConverted([feb28, mar1], 'USD', RATE).map((m) => [
        m.month,
        m.expense,
      ])
    ).toEqual([
      ['2026-02', 10],
      ['2026-03', 10],
    ])
  })

  it('keeps pre-#58 rows (03:00Z) in their own month', () => {
    const mar1 = row('mar1', new Date('2026-03-01T03:00:00.000Z'))
    const feb28 = row('feb28', new Date('2026-02-28T03:00:00.000Z'))
    expect(
      buildMonthlyTrendsConverted([feb28, mar1], 'USD', RATE).map((m) => [
        m.month,
        m.expense,
      ])
    ).toEqual([
      ['2026-02', 10],
      ['2026-03', 10],
    ])
  })
})
