import { describe, expect, it } from 'vitest'
import type { Transaction } from '../../models'
import { getCategoryTransactionCount } from './category-counts'

const tx = (id: string, overrides: Partial<Transaction> = {}): Transaction => ({
  id,
  date: new Date('2026-03-10T00:00:00.000Z'),
  description: id,
  amount: 100,
  currency: 'UYU',
  type: 'debit',
  source: 'bank_account',
  category: 'groceries',
  rawData: {},
  ...overrides,
})

describe('getCategoryTransactionCount', () => {
  it('counts the rows its list opens: split parts in, parents and rows left out of the totals out', () => {
    const rows = [
      tx('a'),
      tx('b', { isSplitParent: true }),
      tx('c', { splitParentId: 'b' }),
      tx('d', { excludedFromTotals: true }),
      tx('e', { category: 'restaurants' }),
    ]

    expect(getCategoryTransactionCount(rows, 'groceries')).toBe(2)
  })
})
