import { describe, expect, it } from 'vitest'
import type { Currency, Transaction } from '../../models'
import { categoryRules } from '../../test/household-rules'
import { buildSpendOverview } from './spend-overview'

let seq = 0
type Account = 'usd' | 'uyu'

function row(
  account: Account,
  isoDay: string,
  category: string | undefined,
  amount: number,
  overrides: Partial<Transaction> = {}
): Transaction {
  seq += 1
  return {
    id: `t${seq}`,
    date: new Date(`${isoDay}T00:00:00.000Z`),
    description: `${category ?? 'none'} ${seq}`,
    amount,
    currency: account === 'usd' ? 'USD' : 'UYU',
    type: 'debit',
    source: 'bank_account',
    category,
    rawData: {},
    ...overrides,
  }
}

// Ignored rows that prove an account has data on the 1st and the 28th.
function anchors(account: Account, months: string[]): Transaction[] {
  return months.flatMap((m) => [
    row(account, `${m}-01`, 'internal_transfer', 1),
    row(account, `${m}-28`, 'internal_transfer', 1),
  ])
}

const RULES = categoryRules([])
const CURRENT = '2026-06'

// Home USD, rate 40. Two accounts anchored Jan–May; the UYU account has no
// rows in March, so March is the one incomplete month.
function fixtureRows(): Transaction[] {
  return [
    ...anchors('usd', ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05']),
    ...anchors('uyu', ['2026-01', '2026-02', '2026-04', '2026-05']),
    row('usd', '2026-01-10', 'groceries', 100),
    row('uyu', '2026-01-11', 'restaurants', 4000),
    row('usd', '2026-01-12', 'income', 1000, { type: 'credit' }),
    row('usd', '2026-02-10', 'groceries', 200),
    row('uyu', '2026-02-11', 'restaurants', 2000),
    row('usd', '2026-03-10', 'groceries', 300),
    row('usd', '2026-04-10', 'groceries', 50),
    row('uyu', '2026-04-11', 'restaurants', 8000),
    row('usd', '2026-04-12', undefined, 30),
    row('usd', '2026-04-13', 'restaurants', 10, { type: 'credit' }),
    row('uyu', '2026-05-11', 'restaurants', 4000),
    row('usd', '2026-05-12', 'personal', 20),
  ]
}

function overview(
  rows: Transaction[] = fixtureRows(),
  options: {
    home?: Currency
    current?: string
    rules?: ReturnType<typeof categoryRules>
  } = {}
) {
  return buildSpendOverview(
    rows,
    options.rules ?? RULES,
    options.home ?? 'USD',
    40,
    options.current ?? CURRENT
  )
}

const spendOf = (o: ReturnType<typeof overview>, month: string) =>
  o.months.find((m) => m.month === month)!

describe('buildSpendOverview: the months', () => {
  it("splits each month's counted expenses into Hogar and Personal, in the home currency", () => {
    const o = overview()

    expect(o.months.map((m) => m.month)).toEqual([
      '2026-01',
      '2026-02',
      '2026-03',
      '2026-04',
      '2026-05',
    ])
    const split = (m: string) => {
      const { hogar, personal, total, personalUncategorized } = spendOf(
        o,
        m
      ).spend
      return [hogar, personal, total, personalUncategorized]
    }
    expect(split('2026-01')).toEqual([100, 100, 200, 0])
    expect(split('2026-02')).toEqual([200, 50, 250, 0])
    expect(split('2026-03')).toEqual([300, 0, 300, 0])
    expect(split('2026-04')).toEqual([50, 230, 280, 30])
    expect(split('2026-05')).toEqual([0, 120, 120, 0])
  })

  it('converts into a UYU home', () => {
    const o = overview(fixtureRows(), { home: 'UYU' })

    expect(spendOf(o, '2026-01').spend).toMatchObject({
      hogar: 4000,
      personal: 4000,
      total: 8000,
    })
  })

  it('leaves out credits, ignored rows and split parents, and counts split parts with their own Hogar', () => {
    const rows = [
      ...fixtureRows(),
      row('usd', '2026-02-15', 'groceries', 90, { isSplitParent: true }),
      row('usd', '2026-02-15', 'groceries', 60, { splitParentId: 'p' }),
      row('usd', '2026-02-15', 'restaurants', 30, { splitParentId: 'p' }),
      row('usd', '2026-02-16', 'internal_transfer', 500),
    ]
    const o = overview(rows)

    expect(spendOf(o, '2026-02').spend).toMatchObject({
      hogar: 260,
      personal: 80,
      total: 340,
    })
  })

  it('puts Sin categoría in Personal, and a Sin categoría row marked Hogar in Hogar', () => {
    const rows = [
      ...fixtureRows(),
      row('usd', '2026-04-14', undefined, 5, { household: true }),
      row('usd', '2026-04-15', '', 1),
      row('usd', '2026-04-16', 'other', 2),
    ]
    const o = overview(rows)

    expect(spendOf(o, '2026-04').spend).toMatchObject({
      hogar: 55,
      personal: 233,
      total: 288,
      personalUncategorized: 33,
    })
  })

  it('sums income and net per month; a refund is income, never less spend', () => {
    const o = overview()

    expect(spendOf(o, '2026-04').spend.total).toBe(280)
    expect(spendOf(o, '2026-04').income).toBe(10)
    expect(spendOf(o, '2026-04').net).toBe(-270)
    expect(spendOf(o, '2026-01').income).toBe(1000)
    expect(spendOf(o, '2026-01').net).toBe(800)
  })

  it('counts income still in Sin categoría apart', () => {
    const rows = [
      ...fixtureRows(),
      row('usd', '2026-02-20', undefined, 40, { type: 'credit' }),
    ]
    const o = overview(rows)

    expect(spendOf(o, '2026-02').income).toBe(40)
    expect(spendOf(o, '2026-02').incomeUncategorized).toBe(40)
    expect(spendOf(o, '2026-01').incomeUncategorized).toBe(0)
  })

  it("takes completeness from every row's coverage", () => {
    const o = overview()

    expect(spendOf(o, '2026-03')).toMatchObject({
      complete: false,
      missing: ['bank_account_uyu'],
      absent: ['bank_account_uyu'],
    })
    for (const m of ['2026-01', '2026-02', '2026-04', '2026-05']) {
      expect(spendOf(o, m)).toMatchObject({ complete: true, missing: [] })
    }
    expect(o.newestComplete).toBe('2026-05')
  })

  it('never calls the month in progress complete', () => {
    const o = overview(fixtureRows(), { current: '2026-05' })

    expect(spendOf(o, '2026-05')).toMatchObject({
      inProgress: true,
      complete: false,
    })
    expect(spendOf(o, '2026-04').inProgress).toBe(false)
    expect(o.newestComplete).toBe('2026-04')
  })

  it('names the newest month with a counted row, not a trailing transfer', () => {
    const rows = [
      ...fixtureRows(),
      row('usd', '2026-07-02', 'internal_transfer', 80),
    ]
    const o = overview(rows, { current: '2026-09' })

    expect(o.months[o.months.length - 1].month).toBe('2026-07')
    expect(o.newestCounted).toBe('2026-05')
  })

  it('lists the years of the data span', () => {
    const rows = [
      row('usd', '2025-12-10', 'groceries', 10),
      row('usd', '2026-01-10', 'groceries', 10),
    ]
    const o = overview(rows)

    expect(o.years).toEqual(['2025', '2026'])

    const empty = overview([])
    expect(empty.months).toEqual([])
    expect(empty.years).toEqual([])
    expect(empty.newestComplete).toBeNull()
    expect(empty.newestCounted).toBeNull()
  })
})
