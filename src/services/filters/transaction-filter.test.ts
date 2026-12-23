import { describe, it, expect } from 'vitest'
import type { Transaction } from '../../models'
import { DEFAULT_URL_FILTERS, type UrlFilterState } from './url-filters'
import { categoryRules } from '../../test/household-rules'
import {
  filterTransactions as filterRows,
  groupSplitRows,
  monthRowCounts,
  periodDateRange,
  periodWithDateBound,
  sortTransactions,
} from './transaction-filter'

// The rule needs the user's category defaults; most specs have none.
const NO_DEFAULTS = categoryRules([])
function filterTransactions(
  rows: Transaction[],
  state: UrlFilterState,
  options: Omit<Parameters<typeof filterRows>[2], 'householdRules'> & {
    householdRules?: Parameters<typeof filterRows>[2]['householdRules']
  } = {}
) {
  return filterRows(rows, state, { householdRules: NO_DEFAULTS, ...options })
}

function tx(id: string, overrides: Partial<Transaction> = {}): Transaction {
  return {
    id,
    date: new Date('2026-03-15T00:00:00.000Z'),
    description: `TX ${id}`,
    amount: 100,
    currency: 'USD',
    type: 'debit',
    source: 'bank_account',
    category: 'groceries',
    rawData: {},
    ...overrides,
  }
}

function filters(overrides: Partial<UrlFilterState> = {}): UrlFilterState {
  return { ...DEFAULT_URL_FILTERS, ...overrides }
}

function ids(rows: Transaction[]): string[] {
  return rows.map((row) => row.id)
}

function day(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`)
}

describe('filterTransactions — no filters', () => {
  it('returns every countable row, in input order', () => {
    const rows = [tx('b'), tx('a'), tx('c')]
    expect(ids(filterTransactions(rows, filters()))).toEqual(['b', 'a', 'c'])
  })

  it('treats an undefined period and "all" the same: no date bounds', () => {
    const rows = [
      tx('old', { date: day('2019-01-01') }),
      tx('new', { date: day('2026-09-30') }),
    ]
    expect(ids(filterTransactions(rows, filters()))).toEqual(['old', 'new'])
    expect(
      ids(filterTransactions(rows, filters({ period: { mode: 'all' } })))
    ).toEqual(['old', 'new'])
  })
})

describe('filterTransactions — split parents', () => {
  it('never matches a split parent, even when its own fields match', () => {
    const rows = [
      tx('parent', { isSplitParent: true, description: 'SUPER' }),
      tx('part', { splitParentId: 'parent', description: 'SUPER parte' }),
    ]
    expect(ids(filterTransactions(rows, filters({ search: 'super' })))).toEqual(
      ['part']
    )
    expect(
      ids(filterTransactions(rows, filters({ showIgnored: true })))
    ).toEqual(['part'])
  })
})

describe('filterTransactions — category', () => {
  it('normalizes ids the way Resumen counts: missing, empty, other, casing', () => {
    const rows = [
      tx('missing', { category: undefined }),
      tx('empty', { category: '' }),
      tx('other', { category: 'other' }),
      tx('upper', { category: 'GROCERIES' }),
      tx('food', { category: 'restaurants' }),
    ]
    expect(
      ids(filterTransactions(rows, filters({ categories: ['other'] })))
    ).toEqual(['missing', 'empty', 'other'])
    expect(
      ids(filterTransactions(rows, filters({ categories: ['Groceries'] })))
    ).toEqual(['upper'])
  })

  it('matches any of several categories', () => {
    const rows = [
      tx('g', { category: 'groceries' }),
      tx('r', { category: 'restaurants' }),
      tx('u', { category: 'utilities' }),
    ]
    expect(
      ids(
        filterTransactions(
          rows,
          filters({ categories: ['groceries', 'restaurants'] })
        )
      )
    ).toEqual(['g', 'r'])
  })
})

describe('filterTransactions — search and merchant', () => {
  const rows = [
    tx('raw', { description: 'FARMACIA SAN ROQUE' }),
    tx('display', {
      description: 'PAGO VARIOS',
      displayDescription: 'Farmashop',
    }),
    tx('tag', { description: 'OTRA COSA', tags: ['farmacia-mes'] }),
    tx('none', { description: 'SUPERMERCADO DISCO' }),
  ]

  it('searches display name, raw description and tags, case-insensitively', () => {
    expect(ids(filterTransactions(rows, filters({ search: 'FARMA' })))).toEqual(
      ['raw', 'display', 'tag']
    )
  })

  it('matches the merchant by its exact merchant key, not substring', () => {
    const merchants = [
      tx('exact', { displayDescription: 'Disco' }),
      tx('longer', { displayDescription: 'Disco Pocitos' }),
    ]
    expect(
      ids(filterTransactions(merchants, filters({ merchant: 'disco' })))
    ).toEqual(['exact'])
  })

  it('groups a merchant across auth codes, as Resumen does (#120)', () => {
    const merchants = [
      tx('a', { description: 'UBER' }),
      // Same merchant, another auth code: same key as Resumen groups by.
      tx('a2', { description: 'UBER 4455TT12' }),
      tx('b', { description: 'UBER EATS' }),
      tx('c', { description: 'Taxi', tags: ['uber'] }),
    ]
    expect(
      ids(filterTransactions(merchants, filters({ merchant: 'uber' }))).sort()
    ).toEqual(['a', 'a2'])
  })
})

describe('filterTransactions — search over bank-row labels (#274)', () => {
  const rows = [
    tx('debit', {
      description:
        'COMPRA CON TARJETA DEBITO TINTORERIA MARTINIZI, MONTEVIDEO TARJ: ############9172',
    }),
    tx('transfer', {
      description:
        'DEBITO OPERACION EN SUPERNET O SMS 754930TT55557465 TRF. PLAZA- FEDERICO GAZZANO',
    }),
    tx('fee', {
      description: 'COMISION POR COSTO PRODUCTO COMISION COSTO PRODUCTO',
    }),
  ]
  const found = (search: string) =>
    ids(filterTransactions(rows, filters({ search })))

  it('matches the clean label, which the raw text does not contain', () => {
    expect(found('transferencia supernet')).toEqual(['transfer'])
    expect(found('comisión')).toEqual(['fee'])
  })

  it('finds an accented label without the accent, and the reverse', () => {
    const withAccent = [
      tx('card', { description: 'PAGO ELECTRONICO TARJETA CREDITO' }),
      tx('other', { description: 'SUPERMERCADO' }),
    ]
    const search = (q: string) =>
      ids(filterTransactions(withAccent, filters({ search: q })))
    expect(search('tarjeta de credito')).toEqual(['card'])
    expect(search('Pago de tarjeta de CRÉDITO')).toEqual(['card'])
    expect(search('super')).toEqual(['other'])
  })

  it('still matches the raw statement text', () => {
    expect(found('martinizi')).toEqual(['debit'])
    expect(found('tarj:')).toEqual(['debit'])
  })
})

describe('filterTransactions — account, currency, type', () => {
  const rows = [
    tx('card-usd-debit', { source: 'credit_card' }),
    tx('bank-uyu-credit', {
      source: 'bank_account',
      currency: 'UYU',
      type: 'credit',
    }),
  ]

  it('filters by account source', () => {
    expect(
      ids(filterTransactions(rows, filters({ accounts: ['credit_card'] })))
    ).toEqual(['card-usd-debit'])
  })

  it('filters by currency', () => {
    expect(ids(filterTransactions(rows, filters({ currency: 'UYU' })))).toEqual(
      ['bank-uyu-credit']
    )
  })

  it('filters by type', () => {
    expect(ids(filterTransactions(rows, filters({ type: 'debit' })))).toEqual([
      'card-usd-debit',
    ])
  })
})

describe('filterTransactions — amounts', () => {
  const rows = [
    tx('small', { amount: 50 }),
    tx('edge', { amount: 100 }),
    tx('refund', { amount: -150 }),
    tx('big', { amount: 200 }),
  ]

  it('compares absolute amounts against inclusive bounds', () => {
    expect(
      ids(filterTransactions(rows, filters({ min: '100', max: '150' })))
    ).toEqual(['edge', 'refund'])
  })
})

describe('filterTransactions — ignored rows', () => {
  const rows = [
    tx('spend', { category: 'groceries' }),
    tx('transfer', { category: 'transfer' }),
  ]

  it('hides rows that do not count toward totals unless showIgnored', () => {
    expect(ids(filterTransactions(rows, filters()))).toEqual(['spend'])
    expect(
      ids(filterTransactions(rows, filters({ showIgnored: true })))
    ).toEqual(['spend', 'transfer'])
  })
})

describe('filterTransactions — period (UTC calendar days)', () => {
  const rows = [
    tx('feb-last', { date: new Date('2026-02-28T23:59:59.999Z') }),
    tx('mar-first', { date: day('2026-03-01') }),
    // Stored before #58 at Uruguay's local midnight: still 1 March.
    tx('mar-legacy', { date: new Date('2026-03-01T03:00:00.000Z') }),
    tx('mar-last', { date: new Date('2026-03-31T23:59:59.999Z') }),
    tx('apr-first', { date: day('2026-04-01') }),
  ]

  it('bounds a month by its first and last UTC day', () => {
    expect(
      ids(
        filterTransactions(
          rows,
          filters({ period: { mode: 'month', y: 2026, m: 2 } })
        )
      )
    ).toEqual(['mar-first', 'mar-legacy', 'mar-last'])
  })

  it('counts "recent n" back from the anchor month, anchor included', () => {
    const recent = [
      tx('dec', { date: day('2025-12-31') }),
      tx('jan', { date: day('2026-01-01') }),
      tx('mar', { date: day('2026-03-31') }),
    ]
    expect(
      ids(
        filterTransactions(
          recent,
          filters({ period: { mode: 'recent', n: 3 } }),
          {
            recentAnchor: day('2026-03-10'),
          }
        )
      )
    ).toEqual(['jan', 'mar'])
  })

  it('anchors "recent n" on the newest row when no anchor is given', () => {
    const recent = [
      tx('nov', { date: day('2025-11-30') }),
      tx('dec', { date: day('2025-12-01') }),
      tx('jan', { date: day('2026-01-20') }),
    ]
    expect(
      ids(
        filterTransactions(
          recent,
          filters({ period: { mode: 'recent', n: 2 } })
        )
      )
    ).toEqual(['dec', 'jan'])
  })

  it('applies a range with both ends inclusive', () => {
    expect(
      ids(
        filterTransactions(
          rows,
          filters({
            period: { mode: 'range', from: '2026-03-01', to: '2026-03-31' },
          })
        )
      )
    ).toEqual(['mar-first', 'mar-legacy', 'mar-last'])
  })

  it('applies an open-ended range', () => {
    expect(
      ids(
        filterTransactions(
          rows,
          filters({ period: { mode: 'range', from: '2026-03-31', to: '' } })
        )
      )
    ).toEqual(['mar-last', 'apr-first'])
    expect(
      ids(
        filterTransactions(
          rows,
          filters({ period: { mode: 'range', from: '', to: '2026-02-28' } })
        )
      )
    ).toEqual(['feb-last'])
  })

  it('ignores an inverted range rather than returning nothing', () => {
    expect(
      filterTransactions(
        rows,
        filters({
          period: { mode: 'range', from: '2026-12-31', to: '2026-01-01' },
        })
      )
    ).toHaveLength(rows.length)
  })

  it('lets an explicit anchor win over the newest row', () => {
    const recent = [
      tx('jan', { date: day('2026-01-15') }),
      tx('jun', { date: day('2026-06-15') }),
    ]
    expect(
      ids(
        filterTransactions(
          recent,
          filters({ period: { mode: 'recent', n: 1 } }),
          { recentAnchor: day('2026-01-02') }
        )
      )
    ).toEqual(['jan'])
  })
})

describe('filterTransactions — edge inputs', () => {
  it('ignores a non-numeric amount bound and applies a lone one', () => {
    const rows = [tx('small', { amount: 5 }), tx('big', { amount: -500 })]
    expect(ids(filterTransactions(rows, filters({ min: 'abc' })))).toEqual([
      'small',
      'big',
    ])
    expect(ids(filterTransactions(rows, filters({ max: '10' })))).toEqual([
      'small',
    ])
  })

  it('combines filters with AND', () => {
    const rows = [
      tx('match', { currency: 'UYU', category: 'restaurants' }),
      tx('wrong-currency', { currency: 'USD', category: 'restaurants' }),
      tx('wrong-category', { currency: 'UYU', category: 'groceries' }),
    ]
    expect(
      ids(
        filterTransactions(
          rows,
          filters({ currency: 'UYU', categories: ['restaurants'] })
        )
      )
    ).toEqual(['match'])
  })
})

describe('periodDateRange', () => {
  const anchor = day('2026-03-10')

  it('handles December and a "recent" window across the year boundary', () => {
    expect(periodDateRange({ mode: 'month', y: 2025, m: 11 }, anchor)).toEqual({
      from: '2025-12-01',
      to: '2025-12-31',
    })
    expect(
      periodDateRange({ mode: 'recent', n: 3 }, day('2026-01-20'))
    ).toEqual({ from: '2025-11-01', to: '2026-01-31' })
  })

  it('gives a month as its first and last day', () => {
    expect(periodDateRange({ mode: 'month', y: 2024, m: 1 }, anchor)).toEqual({
      from: '2024-02-01',
      to: '2024-02-29',
    })
  })

  it('gives "recent n" as n whole months ending with the anchor month', () => {
    expect(periodDateRange({ mode: 'recent', n: 3 }, anchor)).toEqual({
      from: '2026-01-01',
      to: '2026-03-31',
    })
  })

  it('passes a range through and leaves "all" / no period unbounded', () => {
    expect(
      periodDateRange({ mode: 'range', from: '2026-01-05', to: '' }, anchor)
    ).toEqual({ from: '2026-01-05', to: '' })
    expect(periodDateRange({ mode: 'all' }, anchor)).toEqual({
      from: '',
      to: '',
    })
    expect(periodDateRange(undefined, anchor)).toEqual({ from: '', to: '' })
  })
})

describe('sortTransactions', () => {
  const rows = [
    tx('b', {
      date: day('2026-03-02'),
      amount: -300,
      displayDescription: 'Ñandú',
      category: 'utilities',
    }),
    tx('a', {
      date: day('2026-03-01'),
      amount: 200,
      displayDescription: 'Nube',
      category: 'groceries',
    }),
    tx('c', {
      date: day('2026-03-03'),
      amount: 100,
      displayDescription: 'Oca',
      category: 'restaurants',
    }),
  ]

  it('sorts by date', () => {
    expect(ids(sortTransactions(rows, 'date', 'desc'))).toEqual(['c', 'b', 'a'])
    expect(ids(sortTransactions(rows, 'date', 'asc'))).toEqual(['a', 'b', 'c'])
  })

  it('sorts by absolute amount', () => {
    expect(ids(sortTransactions(rows, 'amount', 'desc'))).toEqual([
      'b',
      'a',
      'c',
    ])
  })

  it('sorts by display name in Spanish collation (ñ after n)', () => {
    expect(ids(sortTransactions(rows, 'description', 'asc'))).toEqual([
      'a',
      'b',
      'c',
    ])
  })

  it('sorts bank rows by their clean label, as the table shows them', () => {
    const mixed = [
      tx('debit', {
        description:
          'COMPRA CON TARJETA DEBITO PANADERIA MARACANA, MONTEVIDEO TARJ: ############9172',
      }),
      tx('card', { description: 'Devoto Supermercado' }),
    ]
    expect(ids(sortTransactions(mixed, 'description', 'asc'))).toEqual([
      'card',
      'debit',
    ])
  })

  it('sorts by category id', () => {
    expect(ids(sortTransactions(rows, 'category', 'asc'))).toEqual([
      'a',
      'c',
      'b',
    ])
  })

  it('does not reorder its input', () => {
    sortTransactions(rows, 'date', 'asc')
    expect(ids(rows)).toEqual(['b', 'a', 'c'])
  })
})

describe('periodWithDateBound', () => {
  const march = { from: '2026-03-01', to: '2026-03-31' }

  it('keeps the other end when one end is edited', () => {
    expect(periodWithDateBound(march, 'from', '2026-03-05')).toEqual({
      mode: 'range',
      from: '2026-03-05',
      to: '2026-03-31',
    })
    expect(periodWithDateBound(march, 'to', '2026-03-20')).toEqual({
      mode: 'range',
      from: '2026-03-01',
      to: '2026-03-20',
    })
  })

  it('leaves an open end open', () => {
    expect(
      periodWithDateBound({ from: '', to: '' }, 'to', '2026-03-20')
    ).toEqual({ mode: 'range', from: '', to: '2026-03-20' })
  })

  it('means all dates once both ends are empty', () => {
    expect(
      periodWithDateBound({ from: '', to: '2026-03-20' }, 'to', '')
    ).toEqual({ mode: 'all' })
  })
})

describe('groupSplitRows', () => {
  const parent = tx('parent', { isSplitParent: true })
  const part1 = tx('part-1', { splitParentId: 'parent' })
  const part2 = tx('part-2', { splitParentId: 'parent' })
  const other = tx('other')
  const all = [parent, part1, part2, other]

  it('leaves rows without split parts in their order', () => {
    expect(ids(groupSplitRows([tx('a'), tx('b'), tx('c')], all))).toEqual([
      'a',
      'b',
      'c',
    ])
  })

  // Split parents never match the filter; they come from all rows.
  it('shows the parent, as context, right above its matching parts', () => {
    expect(ids(groupSplitRows([other, part1, part2], all))).toEqual([
      'other',
      'parent',
      'part-1',
      'part-2',
    ])
  })

  it('gathers the parts under the parent where the first one appears', () => {
    expect(ids(groupSplitRows([part2, other, part1], all))).toEqual([
      'parent',
      'part-2',
      'part-1',
      'other',
    ])
  })

  it('lists only the parts that matched', () => {
    expect(ids(groupSplitRows([part2], all))).toEqual(['parent', 'part-2'])
  })

  it('shows a part whose parent is gone as a row of its own', () => {
    const orphan = tx('orphan', { splitParentId: 'missing' })
    expect(ids(groupSplitRows([other, orphan], all))).toEqual([
      'other',
      'orphan',
    ])
  })

  it('emits every row once, even if the parent also matched', () => {
    expect(ids(groupSplitRows([parent, part1, part2, other], all))).toEqual([
      'parent',
      'part-1',
      'part-2',
      'other',
    ])
  })
})

describe('filterTransactions — Hogar', () => {
  const none = categoryRules([])
  const hogar = (
    rows: Transaction[],
    household: UrlFilterState['household'],
    extra: Partial<UrlFilterState> = {},
    householdRules = none
  ) =>
    ids(
      filterTransactions(rows, filters({ household, ...extra }), {
        householdRules,
      })
    )

  const rows = [
    tx('groceries', { category: 'groceries' }),
    tx('restaurants', { category: 'restaurants' }),
    tx('restaurants-yes', { category: 'restaurants', household: true }),
    tx('groceries-no', { category: 'groceries', household: false }),
    tx('income', { category: 'income', type: 'credit' }),
    tx('transfer', { category: 'transfer' }),
    tx('uncategorized', { category: 'uncategorized' }),
    tx('uncategorized-yes', { category: 'uncategorized', household: true }),
  ]

  it('Solo hogar keeps the counted expenses that resolve to household', () => {
    expect(hogar(rows, 'household')).toEqual([
      'groceries',
      'restaurants-yes',
      'uncategorized-yes',
    ])
  })

  it('Solo hogar drops an ignored transfer even when shown and mapped household', () => {
    const map = categoryRules([['transfer', true]])
    // The transfer is there to be dropped (it shows under "all")…
    expect(hogar(rows, 'all', { showIgnored: true }, map)).toContain('transfer')
    // …and Hogar still leaves it out.
    expect(hogar(rows, 'household', { showIgnored: true }, map)).not.toContain(
      'transfer'
    )
  })

  it('Hogar leaves out an uncategorized expense with no choice', () => {
    expect(hogar(rows, 'household')).not.toContain('uncategorized')
  })

  it("follows the user's category default", () => {
    const map = categoryRules([['restaurants', true]])
    expect(hogar(rows, 'household', {}, map)).toContain('restaurants')
  })

  it('all leaves every row alone', () => {
    expect(hogar(rows, 'all')).toHaveLength(rows.length - 1)
  })

  it('shows only the matching parts of a split, like the category filter', () => {
    const parent = tx('parent', { isSplitParent: true })
    const split = [
      parent,
      tx('p1', { splitParentId: 'parent', category: 'groceries' }),
      tx('p2', { splitParentId: 'parent', category: 'restaurants' }),
    ]
    const matched = filterTransactions(
      split,
      filters({ household: 'household' }),
      { householdRules: none }
    )
    expect(ids(matched)).toEqual(['p1'])
    expect(ids(groupSplitRows(matched, split))).toEqual(['parent', 'p1'])
  })
})

describe('filterTransactions — Personal', () => {
  it('keeps the counted expenses that are not household', () => {
    const rows = [
      tx('groceries', { category: 'groceries' }),
      tx('restaurants', { category: 'restaurants' }),
      tx('uncategorized', { category: 'uncategorized' }),
      tx('restaurants-credit', { category: 'restaurants', type: 'credit' }),
      tx('transfer', { category: 'transfer' }),
      tx('parent', { category: 'restaurants', isSplitParent: true }),
      tx('part-no', {
        category: 'restaurants',
        splitParentId: 'parent',
        household: false,
      }),
    ]
    const kept = filterTransactions(
      rows,
      filters({ household: 'not_household' }),
      { householdRules: categoryRules([['groceries', true]]) }
    )
    expect(ids(kept)).toEqual(['restaurants', 'uncategorized', 'part-no'])
  })
})

describe('monthRowCounts', () => {
  const options = { householdRules: NO_DEFAULTS }

  it('counts rows per UTC month, ignoring the period', () => {
    const rows = [
      tx('a', { date: day('2025-03-10') }),
      tx('b', { date: day('2025-11-01') }),
      tx('c', { date: day('2025-11-30') }),
      tx('d', { date: day('2025-12-31') }),
    ]
    expect(
      monthRowCounts(
        rows,
        filters({ period: { mode: 'month', y: 2025, m: 2 } }),
        options
      )
    ).toEqual(
      new Map([
        ['2025-03', 1],
        ['2025-11', 2],
        ['2025-12', 1],
      ])
    )
  })

  it('counts ignored rows only with showIgnored', () => {
    const rows = [
      tx('a', { date: day('2025-11-05') }),
      tx('t', { date: day('2025-11-06'), category: 'internal_transfer' }),
    ]
    expect(monthRowCounts(rows, filters(), options).get('2025-11')).toBe(1)
    expect(
      monthRowCounts(rows, filters({ showIgnored: true }), options).get(
        '2025-11'
      )
    ).toBe(2)
  })

  it('never counts split parents', () => {
    const rows = [
      tx('parent', { date: day('2025-11-05'), isSplitParent: true }),
      tx('p1', { date: day('2025-11-05'), splitParentId: 'parent' }),
      tx('p2', { date: day('2025-11-05'), splitParentId: 'parent' }),
    ]
    expect(monthRowCounts(rows, filters(), options).get('2025-11')).toBe(2)
  })

  it('applies every other filter', () => {
    const rows = [
      tx('a', { date: day('2025-11-05'), category: 'restaurants' }),
      tx('b', { date: day('2025-11-06'), category: 'groceries' }),
    ]
    expect(
      monthRowCounts(rows, filters({ categories: ['restaurants'] }), options)
    ).toEqual(new Map([['2025-11', 1]]))
  })
})

describe('filterTransactions — A revisar', () => {
  it('keeps what needs a category review and drops the rest', () => {
    const rows = [
      tx('none', { category: undefined }),
      tx('uncat', { category: 'uncategorized' }),
      tx('low', { categoryConfidence: 0.4 }),
      tx('high', { categoryConfidence: 0.9 }),
      tx('user', { categoryConfidence: 1 }),
      tx('parent', { category: undefined, isSplitParent: true }),
      tx('ignored', {
        category: 'internal_transfer',
        categoryConfidence: 0.4,
      }),
    ]
    expect(ids(filterTransactions(rows, filters({ review: true })))).toEqual([
      'none',
      'uncat',
      'low',
    ])
    expect(
      ids(
        filterTransactions(rows, filters({ review: true, showIgnored: true }))
      )
    ).toContain('ignored')
  })

  it('ANDs with the other filters', () => {
    const rows = [
      tx('a', { category: 'uncategorized', currency: 'USD' }),
      tx('b', { category: 'uncategorized', currency: 'UYU' }),
    ]
    expect(
      ids(filterTransactions(rows, filters({ review: true, currency: 'UYU' })))
    ).toEqual(['b'])
  })
})
