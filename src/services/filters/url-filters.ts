import type {
  HouseholdFilter,
  TransactionsFilter,
  UrlPeriod,
} from '../../models'

export type { UrlPeriod }

// The Transacciones filter state as it lives in the URL, so a filtered view
// survives a refresh, works with back/forward, and can be linked to
// ("Restaurantes en marzo" = ?categoria=restaurants&periodo=2026-03).

export interface UrlFilterState {
  search: string
  // Exact merchant key (services/merchants/merchant-key.ts), as "Mayores
  // comercios" groups by (search is a substring match and would pull in
  // other merchants).
  merchant: string
  categories: string[]
  accounts: Array<'credit_card' | 'bank_account'>
  currency: 'all' | 'USD' | 'UYU'
  type: 'all' | 'credit' | 'debit'
  min: string
  max: string
  showIgnored: boolean
  // Hogar: only counted expenses that are household
  // (services/household/household.ts decides which).
  household: HouseholdFilter
  // A revisar: only rows `needsCategoryReview` flags (uncategorized or
  // low-confidence). Independent of the others: it ANDs with every filter.
  review: boolean
  // Review mode (`?modo=revisar`): one row at a time over the A revisar rows.
  // Not a filter (filterTransactions and hasActiveFilters ignore it); it never
  // stands without `review`.
  reviewMode: boolean
  // Undefined when the URL doesn't say; the view picks its default.
  period?: UrlPeriod
}

export const DEFAULT_URL_FILTERS: UrlFilterState = {
  search: '',
  merchant: '',
  categories: [],
  accounts: [],
  currency: 'all',
  type: 'all',
  min: '',
  max: '',
  showIgnored: false,
  household: 'all',
  review: false,
  reviewMode: false,
}

// Whether the view is "filtrado" — and whether a link filters at all: every
// filter the bar sets. The period is
// not one (the month navigator shows it), nor is showing ignored rows (a
// toggle in the Filtros panel); clearing the filters resets those too.
export function hasActiveFilters(filters: UrlFilterState): boolean {
  return (
    filters.search.trim() !== '' ||
    filters.merchant !== '' ||
    filters.categories.length > 0 ||
    filters.accounts.length > 0 ||
    filters.currency !== 'all' ||
    filters.type !== 'all' ||
    filters.min !== '' ||
    filters.max !== '' ||
    filters.household !== 'all' ||
    filters.review
  )
}

const ACCOUNTS = ['credit_card', 'bank_account'] as const
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

function isNumeric(value: string): boolean {
  return value.trim() !== '' && Number.isFinite(Number(value))
}

function parsePeriod(params: URLSearchParams): UrlPeriod | undefined {
  const periodo = params.get('periodo')
  if (periodo === 'todo') return { mode: 'all' }
  const month = periodo?.match(/^(\d{4})-(\d{2})$/)
  if (month) {
    const m = Number(month[2]) - 1
    if (m >= 0 && m <= 11) return { mode: 'month', y: Number(month[1]), m }
  }
  const recent = periodo?.match(/^ultimos-(\d{1,2})$/)
  if (recent && Number(recent[1]) > 0) {
    return { mode: 'recent', n: Number(recent[1]) }
  }
  const from = params.get('desde') ?? ''
  const to = params.get('hasta') ?? ''
  if ((ISO_DAY.test(from) || ISO_DAY.test(to)) && !periodo) {
    return {
      mode: 'range',
      from: ISO_DAY.test(from) ? from : '',
      to: ISO_DAY.test(to) ? to : '',
    }
  }
  return undefined
}

// The household token, shared by the Transacciones filter below and the Hogar
// mode of Resumen and Insights (`/?hogar=si`, `/insights?hogar=si`): it lives
// here and nowhere else.
const HOUSEHOLD_PARAM = 'hogar'
const HOUSEHOLD_YES = 'si'
const HOUSEHOLD_NO = 'no'

// A revisar (`?revisar=si`): the rows `needsCategoryReview` flags.
const REVIEW_PARAM = 'revisar'
const REVIEW_YES = 'si'
// The review mode on top of it (`?modo=revisar`): never without the filter.
const REVIEW_MODE_PARAM = 'modo'
const REVIEW_MODE_VALUE = 'revisar'

export function householdModeFromSearch(search: string): boolean {
  return new URLSearchParams(search).get(HOUSEHOLD_PARAM) === HOUSEHOLD_YES
}

export function householdModeToSearch(on: boolean): string {
  return on ? `?${HOUSEHOLD_PARAM}=${HOUSEHOLD_YES}` : ''
}

// Unknown enum values and malformed numbers/periods are dropped rather than
// failing. Category ids are kept as-is: custom categories load after the URL
// is first read, so validating them here would lose them on a cold refresh.
export function parseFilterParams(search: string): UrlFilterState {
  const params = new URLSearchParams(search)
  const currency = params.get('moneda')
  const type = params.get('tipo')
  const min = params.get('min') ?? ''
  const max = params.get('max') ?? ''
  const hogar = params.get(HOUSEHOLD_PARAM)
  const review = params.get(REVIEW_PARAM) === REVIEW_YES
  return {
    search: params.get('q') ?? '',
    merchant: params.get('comercio') ?? '',
    categories: params.getAll('categoria').filter(Boolean),
    accounts: params
      .getAll('cuenta')
      .filter((a): a is (typeof ACCOUNTS)[number] =>
        (ACCOUNTS as readonly string[]).includes(a)
      ),
    currency: currency === 'USD' || currency === 'UYU' ? currency : 'all',
    type: type === 'credit' || type === 'debit' ? type : 'all',
    min: isNumeric(min) ? min : '',
    max: isNumeric(max) ? max : '',
    showIgnored: params.get('ignoradas') === '1',
    review,
    reviewMode: review && params.get(REVIEW_MODE_PARAM) === REVIEW_MODE_VALUE,
    // Income has no household answer, so that mix would list nothing: the
    // income type wins and hogar is dropped.
    household:
      type === 'credit'
        ? 'all'
        : hogar === HOUSEHOLD_YES
          ? 'household'
          : hogar === HOUSEHOLD_NO
            ? 'not_household'
            : 'all',
    ...(parsePeriod(params) && { period: parsePeriod(params) }),
  }
}

// Defaults are omitted so an unfiltered view has a clean URL.
export function serializeFilterParams(state: UrlFilterState): string {
  const params = new URLSearchParams()
  if (state.search) params.set('q', state.search)
  if (state.merchant) params.set('comercio', state.merchant)
  state.categories.forEach((c) => params.append('categoria', c))
  state.accounts.forEach((a) => params.append('cuenta', a))
  if (state.currency !== 'all') params.set('moneda', state.currency)
  if (state.type !== 'all') params.set('tipo', state.type)
  if (state.min) params.set('min', state.min)
  if (state.max) params.set('max', state.max)
  if (state.showIgnored) params.set('ignoradas', '1')
  // Never written beside tipo=credit (see parseFilterParams).
  if (state.type !== 'credit') {
    if (state.household === 'household')
      params.set(HOUSEHOLD_PARAM, HOUSEHOLD_YES)
    if (state.household === 'not_household')
      params.set(HOUSEHOLD_PARAM, HOUSEHOLD_NO)
  }
  if (state.review) {
    params.set(REVIEW_PARAM, REVIEW_YES)
    if (state.reviewMode) params.set(REVIEW_MODE_PARAM, REVIEW_MODE_VALUE)
  }
  const period = state.period
  if (period?.mode === 'all') params.set('periodo', 'todo')
  if (period?.mode === 'month') {
    params.set(
      'periodo',
      `${period.y}-${String(period.m + 1).padStart(2, '0')}`
    )
  }
  if (period?.mode === 'recent') params.set('periodo', `ultimos-${period.n}`)
  if (period?.mode === 'range') {
    if (period.from) params.set('desde', period.from)
    if (period.to) params.set('hasta', period.to)
  }
  return params.toString()
}

// Deep link from another view. A filtered link with no period means all
// time — the same default the view used for deep links before URLs existed.
export function filterToSearch(filter: TransactionsFilter): string {
  const categories =
    filter.categories ?? (filter.category ? [filter.category] : [])
  const state: UrlFilterState = {
    ...DEFAULT_URL_FILTERS,
    merchant: filter.merchant ?? '',
    categories,
    accounts:
      filter.accountType && filter.accountType !== 'all'
        ? [filter.accountType]
        : [],
    currency: filter.currency ?? 'all',
    type: filter.type ?? 'all',
    household: filter.household ?? 'all',
    review: filter.review === true || filter.reviewMode === true,
    reviewMode: filter.reviewMode === true,
    min: filter.min === undefined ? '' : String(filter.min),
    max: filter.max === undefined ? '' : String(filter.max),
  }
  const period =
    filter.period ??
    (hasActiveFilters(state) ? { mode: 'all' as const } : undefined)
  return serializeFilterParams({ ...state, ...(period && { period }) })
}
