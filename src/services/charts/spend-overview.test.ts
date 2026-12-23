import { describe, expect, it, vi } from 'vitest'
import type { Currency, Transaction } from '../../models'
import { categoryRules } from '../../test/household-rules'
import { convert } from '../currency/convert'
import {
  DEFAULT_URL_FILTERS,
  type UrlFilterState,
} from '../filters/url-filters'
import { filterTransactions } from '../filters/transaction-filter'
import { householdExpenses } from '../household/household'
import { categoryChanges } from './category-changes'
import { summarizeSavings } from './chart-data'
import { buildMonthlyTrendRows } from './dashboard-rows'
import { typicalMonth } from './typical-month'
import { buildSpendOverview, changeAgainst } from './spend-overview'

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
      row('usd', '2026-02-15', 'groceries', 90, {
        id: 'p',
        isSplitParent: true,
      }),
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

const YEAR_MONTHS = ['2026-01', '2026-02', '2026-04', '2026-05']

describe('buildSpendOverview: a year', () => {
  it('has the twelve months, zeros outside the data', () => {
    const y = overview().year('2026')

    expect(y.months.map((m) => m.month)).toEqual(
      Array.from(
        { length: 12 },
        (_, i) => `2026-${String(i + 1).padStart(2, '0')}`
      )
    )
    for (const m of y.months.slice(5)) {
      expect(m.inData).toBe(false)
      expect(m.spend.total).toBe(0)
      expect(m.complete).toBe(false)
    }
    expect(y.months[0].inData).toBe(true)
  })

  it('sums the year per part, with income and net', () => {
    const y = overview().year('2026')

    expect(y.total).toEqual({
      hogar: 650,
      personal: 500,
      total: 1150,
      personalUncategorized: 30,
    })
    expect(y.income).toBe(1010)
    expect(y.net).toBe(-140)
  })

  it("takes the mes típico of each part as its own median over the year's complete months", () => {
    const typical = overview().year('2026').typical!

    expect(typical.months).toEqual(YEAR_MONTHS)
    expect(typical.hogar).toBe(75)
    expect(typical.personal).toBe(110)
    expect(typical.total).toBe(225)
    expect(typical.net).toBe(-185)
    // Medians do not add up, on purpose.
    expect(typical.hogar + typical.personal).not.toBe(typical.total)
  })

  it('counts a complete month without spend in a part as 0', () => {
    // May has no Hogar spend: without that 0 the median would be 100.
    expect(overview().year('2026').typical!.hogar).toBe(75)
  })

  it('takes the mean of the two middle months for an even count', () => {
    const rows = [
      ...anchors('usd', ['2025-11', '2025-12']),
      row('usd', '2025-11-10', 'restaurants', 100),
      row('usd', '2025-12-10', 'restaurants', 300),
    ]
    const y = overview(rows).year('2025')

    expect(y.typical!.months).toEqual(['2025-11', '2025-12'])
    expect(y.typical!.total).toBe(200)
  })

  it('has no mes típico before any complete month, but keeps the totals', () => {
    const rows = [row('usd', '2026-05-10', 'restaurants', 40)]
    const y = overview(rows).year('2026')

    expect(y.months[4].complete).toBe(false)
    expect(y.typical).toBeNull()
    expect(y.total.total).toBe(40)
    expect(y.categories).toHaveLength(1)
    expect(y.categories[0].typical).toBeNull()
  })

  it("lists the year's incomplete months, oldest first", () => {
    const y = overview().year('2026')

    expect(y.incomplete.map((m) => m.month)).toEqual(['2026-03'])
  })

  it('does not list the running month as incomplete: it is time, not a missing statement', () => {
    const rows = [
      ...fixtureRows(),
      row('usd', '2026-06-05', 'groceries', 10),
      row('uyu', '2026-06-05', 'restaurants', 400),
    ]
    const y = overview(rows).year('2026')

    expect(y.months[5]).toMatchObject({ inData: true, inProgress: true })
    expect(y.incomplete.map((m) => m.month)).toEqual(['2026-03'])
  })

  it('lists each category with its year totals per part and its own median', () => {
    const y = overview().year('2026')

    expect(y.categories).toEqual([
      {
        category: 'groceries',
        hogar: 650,
        personal: 0,
        total: 650,
        typical: 75,
      },
      {
        category: 'restaurants',
        hogar: 0,
        personal: 450,
        total: 450,
        typical: 100,
      },
      {
        category: 'uncategorized',
        hogar: 0,
        personal: 30,
        total: 30,
        typical: 0,
      },
      { category: 'personal', hogar: 0, personal: 20, total: 20, typical: 0 },
    ])
  })

  it('normalizes category ids, so one category is one line', () => {
    const rows = [
      ...fixtureRows(),
      row('usd', '2026-05-13', ' Restaurants ', 0.5),
    ]
    const y = overview(rows).year('2026')

    expect(y.categories).toHaveLength(4)
    expect(y.categories.find((c) => c.category === 'restaurants')!.total).toBe(
      450.5
    )
  })
})

describe('buildSpendOverview: a month', () => {
  it('takes the mes típico over the complete months before it', () => {
    const m = overview().month('2026-05')

    expect(m.typical!.months).toEqual(['2026-01', '2026-02', '2026-04'])
    expect(m.typical).toMatchObject({ hogar: 100, personal: 100, total: 250 })
    expect(m.comparable).toBe(true)
  })

  it('uses at most the 12 newest complete months before it', () => {
    const months: string[] = []
    for (let i = 0; i < 15; i++) {
      const d = new Date(Date.UTC(2025, i, 1))
      months.push(d.toISOString().slice(0, 7))
    }
    const rows = [
      ...anchors('usd', months),
      ...months.map((m, i) =>
        row('usd', `${m}-10`, 'restaurants', 10 * (i + 1))
      ),
    ]
    const t = overview(rows).month('2026-03').typical!

    expect(t.months).toEqual(months.slice(2, 14))
    expect(t.total).toBe(85)
  })

  it('never compares an incomplete month', () => {
    const m = overview().month('2026-03')

    expect(m.complete).toBe(false)
    expect(m.comparable).toBe(false)
    expect(m.change).toBeNull()
    expect(m.typical!.total).toBe(225)
    expect(m.categories.length).toBeGreaterThan(0)
    for (const c of m.categories) expect(c.change).toBeNull()
  })

  it('compares a complete month with the US$ 10 noise floor', () => {
    const m = overview().month('2026-05')

    expect(m.change!.total.delta).toBe(-130)
    expect(m.change!.total.pct).toBeCloseTo(-0.52, 10)
    expect(m.change!.total.steady).toBe(false)
    expect(m.change!.hogar).toEqual({ delta: -100, pct: -1, steady: false })
    expect(changeAgainst(109, 100, 10)).toEqual({
      delta: 9,
      pct: 0.09,
      steady: true,
    })
    expect(changeAgainst(20, 5, 10)).toEqual({
      delta: 15,
      pct: null,
      steady: false,
    })
  })

  it('lists a category that stopped, at 0, and none with nothing to say', () => {
    const lines = overview().month('2026-05').categories

    expect(lines.map((c) => c.category)).toEqual([
      'restaurants',
      'personal',
      'groceries',
    ])
    expect(lines[0]).toMatchObject({
      total: 100,
      typical: 100,
      change: { delta: 0, pct: 0, steady: true },
    })
    expect(lines[1]).toMatchObject({
      total: 20,
      typical: 0,
      change: { delta: 20, pct: null, steady: false },
    })
    expect(lines[2]).toMatchObject({
      total: 0,
      typical: 100,
      change: { delta: -100, pct: -1, steady: false },
    })
  })

  it('the floor follows the home currency', () => {
    const withTransport = (may: number) => [
      ...fixtureRows(),
      row('usd', '2026-01-20', 'transport', 20),
      row('usd', '2026-02-20', 'transport', 20),
      row('usd', '2026-04-20', 'transport', 20),
      row('usd', '2026-05-20', 'transport', may),
    ]
    const line = (may: number, home: Currency) =>
      overview(withTransport(may), { home })
        .month('2026-05')
        .categories.find((c) => c.category === 'transport')!

    // US$ 9 / $U 360 moves: noise. US$ 10 / $U 400 moves: a change.
    expect(line(29, 'USD').change!.steady).toBe(true)
    expect(line(30, 'USD').change!.steady).toBe(false)
    expect(line(29, 'UYU').change!.steady).toBe(true)
    expect(line(30, 'UYU').change!.steady).toBe(false)
    expect(line(30, 'UYU').change!.delta).toBe(400)
  })

  it('has no typical before the first complete month', () => {
    const m = overview().month('2026-01')

    expect(m.complete).toBe(true)
    expect(m.typical).toBeNull()
    expect(m.comparable).toBe(false)
    expect(m.change).toBeNull()
  })

  it('returns zeros for a month outside the data', () => {
    const m = overview().month('2027-02')

    expect(m.inData).toBe(false)
    expect(m.complete).toBe(false)
    expect(m.spend.total).toBe(0)
  })

  it('does not read the clock', () => {
    const before = overview().month('2026-05')
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2030-01-01T12:00:00.000Z'))
      expect(overview().month('2026-05')).toEqual(before)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('buildSpendOverview agrees with', () => {
  it("today's Un mes típico del hogar over the same months", () => {
    const rows = fixtureRows()
    const hogarRows = householdExpenses(rows, RULES)
    const today = typicalMonth(
      buildMonthlyTrendRows(hogarRows, 'USD', 40, CURRENT, rows),
      hogarRows,
      'USD',
      40
    )!

    expect(overview(rows).year('2026').typical!.hogar).toBe(today.median)
    expect(today.median).toBe(75)
  })

  it("Qué cambió's medians when the baseline is the same three months", () => {
    const months = ['2026-01', '2026-02', '2026-03', '2026-04']
    const amounts: Record<string, number[]> = {
      restaurants: [100, 120, 80, 300],
      groceries: [200, 200, 200, 50],
      transport: [30, 40, 50, 45],
    }
    const rows = [
      ...anchors('usd', months),
      ...anchors('uyu', months),
      ...Object.entries(amounts).flatMap(([category, values]) =>
        values.map((v, i) => row('usd', `${months[i]}-10`, category, v))
      ),
    ]
    const changes = categoryChanges(
      rows,
      'USD',
      40,
      new Date('2026-05-15T12:00:00.000Z')
    )

    // Not vacuous: Qué cambió really lists changes here.
    expect(changes.kind).toBe('ok')
    if (changes.kind !== 'ok') return
    expect(changes.reference).toBe('2026-04')
    expect(changes.baseline).toEqual(['2026-01', '2026-02', '2026-03'])
    expect(changes.increases).toHaveLength(1)
    expect(changes.increases[0]).toMatchObject({
      category: 'restaurants',
      median: 100,
      delta: 200,
    })
    expect(changes.decrease).toMatchObject({
      category: 'groceries',
      median: 200,
      delta: -150,
    })

    const lines = overview(rows, { current: '2026-05' }).month(
      '2026-04'
    ).categories
    for (const c of [...changes.increases, changes.decrease!]) {
      const line = lines.find((l) => l.category === c.category)!
      expect(line.typical).toBeCloseTo(c.median, 10)
      expect(line.change!.delta).toBeCloseTo(c.delta, 10)
    }
    const transport = lines.find((l) => l.category === 'transport')!
    expect(transport.change!.delta).toBeCloseTo(5, 10)
    expect(transport.change!.steady).toBe(true)
    expect(
      [...changes.increases, changes.decrease].map((c) => c?.category)
    ).not.toContain('transport')
  })

  it('the rows Transacciones opens for each figure', () => {
    const rows = [
      ...fixtureRows(),
      // A refund under a Hogar category, and a split: neither may drift.
      row('usd', '2026-02-18', 'groceries', 25, { type: 'credit' }),
      row('usd', '2026-02-20', 'groceries', 90, {
        id: 'p',
        isSplitParent: true,
      }),
      row('usd', '2026-02-20', 'groceries', 60, { splitParentId: 'p' }),
      row('usd', '2026-02-20', 'restaurants', 30, { splitParentId: 'p' }),
    ]
    const o = overview(rows)
    const y = o.year('2026')
    const wholeYear = {
      mode: 'range' as const,
      from: '2026-01-01',
      to: '2026-12-31',
    }
    const opened = (patch: Partial<UrlFilterState>) =>
      filterTransactions(
        rows,
        { ...DEFAULT_URL_FILTERS, ...patch },
        { householdRules: RULES }
      ).reduce((sum, tx) => sum + convert(tx.amount, tx.currency, 'USD', 40), 0)

    expect(opened({ type: 'debit', period: wholeYear })).toBeCloseTo(
      y.total.total,
      10
    )
    expect(opened({ household: 'household', period: wholeYear })).toBeCloseTo(
      y.total.hogar,
      10
    )
    expect(
      opened({
        categories: ['groceries'],
        household: 'household',
        period: wholeYear,
      })
    ).toBeCloseTo(
      y.categories.find((c) => c.category === 'groceries')!.hogar,
      10
    )
    expect(
      opened({ categories: ['restaurants'], type: 'debit', period: wholeYear })
    ).toBeCloseTo(
      y.categories.find((c) => c.category === 'restaurants')!.total,
      10
    )
    // UrlPeriod months are 0-based: May is 4, April is 3.
    expect(
      opened({ type: 'debit', period: { mode: 'month', y: 2026, m: 4 } })
    ).toBeCloseTo(o.month('2026-05').spend.total, 10)
    expect(
      opened({ type: 'credit', period: { mode: 'month', y: 2026, m: 3 } })
    ).toBeCloseTo(o.month('2026-04').income, 10)
  })

  it('a Personal figure opens exactly its rows', () => {
    const rows = [
      ...fixtureRows(),
      row('usd', '2026-02-18', 'groceries', 25, { type: 'credit' }),
      row('usd', '2026-02-20', 'groceries', 90, {
        id: 'p2',
        isSplitParent: true,
      }),
      row('usd', '2026-02-20', 'groceries', 60, { splitParentId: 'p2' }),
      row('usd', '2026-02-20', 'restaurants', 30, { splitParentId: 'p2' }),
    ]
    const o = overview(rows)
    const y = o.year('2026')
    const wholeYear = {
      mode: 'range' as const,
      from: '2026-01-01',
      to: '2026-12-31',
    }
    const opened = (patch: Partial<UrlFilterState>) =>
      filterTransactions(
        rows,
        { ...DEFAULT_URL_FILTERS, ...patch },
        { householdRules: RULES }
      ).reduce((sum, tx) => sum + convert(tx.amount, tx.currency, 'USD', 40), 0)

    expect(y.total.personal).toBeGreaterThan(0)
    expect(
      opened({ household: 'not_household', period: wholeYear })
    ).toBeCloseTo(y.total.personal, 10)
    expect(y.total.personalUncategorized).toBeGreaterThan(0)
    expect(
      opened({
        categories: ['uncategorized'],
        household: 'not_household',
        period: wholeYear,
      })
    ).toBeCloseTo(y.total.personalUncategorized, 10)
    const restaurants = y.categories.find((c) => c.category === 'restaurants')!
    expect(restaurants.personal).toBeGreaterThan(0)
    expect(
      opened({
        categories: ['restaurants'],
        household: 'not_household',
        period: wholeYear,
      })
    ).toBeCloseTo(restaurants.personal, 10)
    // UrlPeriod months are 0-based: April is 3.
    expect(
      opened({
        household: 'not_household',
        period: { mode: 'month', y: 2026, m: 3 },
      })
    ).toBeCloseTo(o.month('2026-04').spend.personal, 10)
  })

  it("¿Estás ahorrando?'s typical month", () => {
    const y = overview().year('2026')
    const savings = summarizeSavings(
      y.months
        .filter((m) => m.complete)
        .map((m) => ({ month: m.month, net: m.net }))
    )

    expect(savings.typicalNet).toBe(y.typical!.net)
    expect(savings.typicalNet).toBe(-185)
  })
})
