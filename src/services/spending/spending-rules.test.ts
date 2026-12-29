import { afterEach, describe, expect, it } from 'vitest'
import type { Transaction } from '../../models'
import { replaceCustomCategories } from '../categories/category-store'
import {
  countsTowardTotals,
  isCountedExpense,
  isCountedIncome,
  countsAsRow,
  sumCountedTotals,
  sumCountedExpenseByCurrency,
} from './spending-rules'

function tx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'tx',
    date: new Date('2026-01-10T00:00:00.000Z'),
    description: 'row',
    amount: 100,
    currency: 'UYU',
    type: 'debit',
    source: 'bank_account',
    category: 'groceries',
    rawData: {},
    ...overrides,
  }
}

afterEach(() => {
  replaceCustomCategories([])
})

describe('spending rules', () => {
  // [name, row, counts as row, counts toward totals, expense, income]
  const table: [string, Transaction, boolean, boolean, boolean, boolean][] = [
    ['plain debit', tx(), true, true, true, false],
    ['plain credit', tx({ type: 'credit' }), true, true, false, true],
    [
      'uncategorized debit',
      tx({ category: undefined }),
      true,
      true,
      true,
      false,
    ],
    ['split parent', tx({ isSplitParent: true }), false, false, false, false],
    ['split part', tx({ splitParentId: 'parent' }), true, true, true, false],
    [
      'internal transfer (ignored by default)',
      tx({ category: 'internal_transfer' }),
      true,
      false,
      false,
      false,
    ],
    [
      'external transfer credit (ignored by default)',
      tx({ category: 'external_transfer', type: 'credit' }),
      true,
      false,
      false,
      false,
    ],
    [
      'legacy ignored id',
      tx({ category: 'ignored' }),
      true,
      false,
      false,
      false,
    ],
    [
      'debit the user left out of the totals',
      tx({ excludedFromTotals: true }),
      true,
      false,
      false,
      false,
    ],
    [
      'credit the user left out of the totals',
      tx({ type: 'credit', excludedFromTotals: true }),
      true,
      false,
      false,
      false,
    ],
    [
      'split part the user left out of the totals',
      tx({ splitParentId: 'parent', excludedFromTotals: true }),
      true,
      false,
      false,
      false,
    ],
    [
      'split part in an ignored category',
      tx({ splitParentId: 'parent', category: 'internal_transfer' }),
      true,
      false,
      false,
      false,
    ],
  ]

  it.each(table)('%s', (_name, row, movement, counted, expense, income) => {
    expect(countsAsRow(row)).toBe(movement)
    expect(countsTowardTotals(row)).toBe(counted)
    expect(isCountedExpense(row)).toBe(expense)
    expect(isCountedIncome(row)).toBe(income)
  })

  it('follows the user ignoring or un-ignoring a category', () => {
    replaceCustomCategories([
      { id: 'groceries', label: 'Súper', color: '#000', isIgnored: true },
      {
        id: 'internal_transfer',
        label: 'Transferencias',
        color: '#000',
        isIgnored: false,
      },
    ])

    expect(countsTowardTotals(tx({ category: 'groceries' }))).toBe(false)
    expect(countsAsRow(tx({ category: 'groceries' }))).toBe(true)
    expect(countsTowardTotals(tx({ category: 'internal_transfer' }))).toBe(true)
  })

  it('sums counted income and expense in the home currency', () => {
    const rows = [
      tx({ amount: 1000, isSplitParent: true }),
      tx({ amount: 600, splitParentId: 'p' }),
      tx({ amount: 400, splitParentId: 'p' }),
      tx({ amount: 81, type: 'credit' }),
      tx({ amount: 10, currency: 'USD' }),
      tx({ amount: 500, category: 'internal_transfer' }),
      tx({ amount: 700, type: 'credit', category: 'internal_transfer' }),
      tx({ amount: 3000, excludedFromTotals: true }),
      tx({ amount: 20, currency: 'USD', excludedFromTotals: true }),
      tx({ amount: 900, type: 'credit', excludedFromTotals: true }),
    ]

    // 600 + 400 + 10 × 40.5 = 1405; the excluded rows add nothing.
    expect(sumCountedTotals(rows, 'UYU', 40.5)).toEqual({
      income: 81,
      expense: 1405,
      net: 81 - 1405,
    })
    // 1000 / 40.5 + 10, same rows in the opposite home currency.
    const usd = sumCountedTotals(rows, 'USD', 40.5)
    expect(usd.income).toBeCloseTo(2, 10)
    expect(usd.expense).toBeCloseTo(1000 / 40.5 + 10, 10)
  })

  it('sums counted expense per native currency, unconverted', () => {
    const rows = [
      tx({ amount: 1000, isSplitParent: true }),
      tx({ amount: 600, splitParentId: 'p' }),
      tx({ amount: 400, splitParentId: 'p' }),
      tx({ amount: 81, type: 'credit' }),
      tx({ amount: 10, currency: 'USD' }),
      tx({ amount: 2.5, currency: 'USD' }),
      tx({ amount: 50, currency: 'USD', type: 'credit' }),
      tx({ amount: 500, category: 'internal_transfer' }),
      tx({ amount: 9, currency: 'USD', category: 'internal_transfer' }),
      tx({ amount: 7, currency: 'USD', excludedFromTotals: true }),
    ]

    expect(sumCountedExpenseByCurrency(rows)).toEqual({ USD: 12.5, UYU: 1000 })
  })
})
