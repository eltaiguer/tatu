import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type SetStateAction,
} from 'react'
import {
  countsTowardTotals,
  countsAsRow,
} from '../services/spending/spending-rules'
import { useHouseholdRules } from './useHouseholdRules'
import { normalizeCategoryId } from '../services/categories/category-aliases'
import { sortCategoryIdsByLabel } from '../services/categories/category-registry'
import { newestDate, toMonthKey, todayAsUtcDate } from '../utils/date-utils'
import { completeMonths } from '../services/charts/complete-months'
import type { Transaction } from '../models'
import {
  DEFAULT_URL_FILTERS,
  type UrlFilterState,
} from '../services/filters/url-filters'
import {
  filterTransactions,
  groupSplitRows,
  monthRowCounts,
  periodDateRange,
  periodWithDateBound,
  sortTransactions,
  type FilterPatch,
  type FilterState,
  type SortDirection,
  type SortField,
} from '../services/filters/transaction-filter'

export type { FilterPatch, FilterState, SortDirection, SortField }

export const ITEMS_PER_PAGE = 25

// Fresh lists every time: the state never shares DEFAULT_URL_FILTERS' arrays.
function clearedFilters(): FilterState {
  return {
    ...DEFAULT_URL_FILTERS,
    categories: [],
    accounts: [],
    period: { mode: 'all' },
  }
}

// Structural equality over filter values: primitives, lists and the period
// (a plain object), however the state grows.
function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (Array.isArray(a) && Array.isArray(b)) {
    return (
      a.length === b.length && a.every((value, i) => sameValue(value, b[i]))
    )
  }
  if (
    a !== null &&
    b !== null &&
    typeof a === 'object' &&
    typeof b === 'object' &&
    !Array.isArray(a) &&
    !Array.isArray(b)
  ) {
    const left = a as Record<string, unknown>
    const right = b as Record<string, unknown>
    const keys = Object.keys(left)
    return (
      keys.length === Object.keys(right).length &&
      keys.every((key) => key in right && sameValue(left[key], right[key]))
    )
  }
  return false
}

// `current` with the patch's defined fields applied — or `current` itself
// when no field changes, so the value (and the URL written from it) only
// changes when a filter does.
function sameMonth(a: Date, b: Date): boolean {
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth()
  )
}

function applyPatch(current: FilterState, patch: FilterPatch): FilterState {
  const changes = Object.fromEntries(
    Object.entries(patch).filter(
      ([key, value]) =>
        value !== undefined &&
        !sameValue(value, current[key as keyof FilterState])
    )
  ) as FilterPatch
  return Object.keys(changes).length === 0
    ? current
    : { ...current, ...changes }
}

// The Movimientos filters as one value in the URL's shape (what
// filterTransactions, #121, decides matches on), plus sort, split grouping
// and pagination. `initial` seeds the filters once (from the URL), period
// included, so a deep-linked month filters the very first render; no period
// means all dates (the view supplies its own default). To apply a different
// initial state, remount the consumer — the view does this on navigations.
export function useTransactionFiltering({
  transactions,
  initial = DEFAULT_URL_FILTERS,
}: {
  transactions: Transaction[]
  initial?: UrlFilterState
}) {
  const newestRowDate = useMemo(() => newestDate(transactions), [transactions])
  // The newest row as of the last commit, for the stable updaters below
  // (read when they are called, never written during render).
  const newestRef = useRef(newestRowDate)
  useLayoutEffect(() => {
    newestRef.current = newestRowDate
  }, [newestRowDate])

  // The filters, and the month "últimos n meses" counts back from: the
  // newest month with data at the moment it is chosen (or the page is
  // opened); it does not move when rows are imported or deleted afterwards.
  // The sort and the page shown are part of the same state: anything that
  // changes which rows are on a page (a filter, the anchor's month, the sort)
  // goes back to page 1 in the same update (#231), and a no-op keeps it.
  const [{ filters, recentAnchor, sortField, sortDirection, page }, setState] =
    useState<{
      filters: FilterState
      recentAnchor: Date
      sortField: SortField
      sortDirection: SortDirection
      page: number
    }>(() => ({
      filters: {
        ...initial,
        categories: [...initial.categories],
        accounts: [...initial.accounts],
        period: initial.period ?? { mode: 'all' },
      },
      recentAnchor: newestRowDate ?? todayAsUtcDate(),
      sortField: 'date',
      sortDirection: 'desc',
      page: 1,
    }))

  // Applied to the latest state, so several changes in one batch all stick.
  // Choosing "últimos n meses" (again) anchors it to the newest row now.
  const update = useCallback((patch: FilterPatch) => {
    // Taken when the change is made, from committed rows.
    const chosenAnchor =
      patch.period?.mode === 'recent'
        ? (newestRef.current ?? todayAsUtcDate())
        : null
    setState((current) => {
      const nextFilters = applyPatch(current.filters, patch)
      // The window counts whole months back, so only the month matters.
      const anchor =
        chosenAnchor && !sameMonth(chosenAnchor, current.recentAnchor)
          ? chosenAnchor
          : current.recentAnchor
      if (nextFilters === current.filters && anchor === current.recentAnchor) {
        return current
      }
      return { ...current, filters: nextFilters, recentAnchor: anchor, page: 1 }
    })
  }, [])

  // Editing one end of the date inputs: a custom range that keeps the other
  // end of the period as it is now (not as last rendered).
  const setDateBound = useCallback((bound: 'from' | 'to', value: string) => {
    setState((current) => {
      const range = periodDateRange(
        current.filters.period,
        current.recentAnchor
      )
      const nextFilters = applyPatch(current.filters, {
        period: periodWithDateBound(range, bound, value),
      })
      return nextFilters === current.filters
        ? current
        : { ...current, filters: nextFilters, page: 1 }
    })
  }, [])

  // Every filter back to its default: all dates, ignored rows hidden.
  const clear = useCallback(() => update(clearedFilters()), [update])

  // The period as days, for the date inputs.
  const dateRange = periodDateRange(filters.period, recentAnchor)

  // The user's household rules (merchant rules and category defaults), read at
  // render; the hook re-renders on a merchant rule (nothing subscribes to the
  // category store; navigating to Categorías and back remounts the view). The
  // value changes identity when either does, so a re-render re-runs the Hogar
  // filter without the rows or the filters changing.
  const householdRules = useHouseholdRules()

  // Every matching row, ignored ones included (the totals strip and the
  // "n ignoradas" count need them), sorted for the table.
  const allFilteredTransactions = useMemo(
    () =>
      sortTransactions(
        filterTransactions(
          transactions,
          { ...filters, showIgnored: true },
          { recentAnchor, householdRules }
        ),
        sortField,
        sortDirection
      ),
    [
      transactions,
      filters,
      recentAnchor,
      householdRules,
      sortField,
      sortDirection,
    ]
  )

  // What the month picker needs besides the period: the newest row of ALL
  // rows (null only without rows), the rows each month would list under the
  // other filters (so a caption equals the header after picking), and which
  // months are complete (the statements, not the filters: as in Resumen).
  // The filters without the period, as a stable value: changing the month or
  // the page doesn't redo the pass (plain data, so JSON round-trips it).
  const periodlessKey = JSON.stringify({ ...filters, period: null })
  const monthCounts = useMemo(
    () =>
      monthRowCounts(transactions, JSON.parse(periodlessKey), {
        householdRules,
      }),
    [transactions, periodlessKey, householdRules]
  )
  // Years the arrows can reach: every row, whatever the filters say.
  const rowYears = useMemo(
    () =>
      new Set(
        transactions.filter(countsAsRow).map((tx) => tx.date.getUTCFullYear())
      ),
    [transactions]
  )
  const currentMonth = toMonthKey(todayAsUtcDate())
  const completeMonthKeys = useMemo(
    () => completeMonths(transactions, currentMonth),
    [transactions, currentMonth]
  )
  const monthNav = useMemo(
    () => ({
      newest: newestRowDate ?? todayAsUtcDate(),
      monthCounts,
      completeMonthKeys,
      rowYears,
    }),
    [newestRowDate, monthCounts, completeMonthKeys, rowYears]
  )

  const showIgnored = filters.showIgnored
  const filteredTransactions = useMemo(() => {
    if (showIgnored) return allFilteredTransactions
    // Split parents are already out, so the rows that don't count are the
    // ignored ones; "show ignored" reveals them.
    return allFilteredTransactions.filter(countsTowardTotals)
  }, [allFilteredTransactions, showIgnored])

  const ignoredCount = useMemo(
    () =>
      allFilteredTransactions.filter((tx) => !countsTowardTotals(tx)).length,
    [allFilteredTransactions]
  )

  const availableCategories = useMemo(
    () =>
      sortCategoryIdsByLabel(
        Array.from(
          new Set(
            transactions
              .filter(countsAsRow)
              .map((tx) => normalizeCategoryId(tx.category))
          )
        )
      ),
    [transactions]
  )

  // Same column flips the direction; a new column starts descending.
  const handleSort = useCallback((field: SortField) => {
    setState((current) => ({
      ...current,
      sortField: field,
      sortDirection:
        current.sortField === field && current.sortDirection === 'desc'
          ? 'asc'
          : 'desc',
      page: 1,
    }))
  }, [])

  const groupedTransactions = useMemo(
    () => groupSplitRows(filteredTransactions, transactions),
    [filteredTransactions, transactions]
  )

  const totalPages = Math.ceil(groupedTransactions.length / ITEMS_PER_PAGE)
  const safeTotalPages = Math.max(1, totalPages)

  // Clamped where it is read, so a page past the end (the rows shrank) never
  // renders empty; the stored page comes back if the rows grow again.
  const currentPage = Math.min(page, safeTotalPages)
  const lastPageRef = useRef(safeTotalPages)
  useLayoutEffect(() => {
    lastPageRef.current = safeTotalPages
  }, [safeTotalPages])

  // Kept within 1..last page; an updater sees the page as shown.
  const setCurrentPage = useCallback((next: SetStateAction<number>) => {
    setState((current) => {
      const last = lastPageRef.current
      const shown = Math.min(current.page, last)
      const asked = typeof next === 'function' ? next(shown) : next
      const page = Number.isFinite(asked)
        ? Math.min(Math.max(1, Math.trunc(asked)), last)
        : 1
      return current.page === page ? current : { ...current, page }
    })
  }, [])

  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE

  // These three are handed to memoized children, so a fresh array identity on
  // every render defeats that memoization entirely — identity is behavior
  // here, not a micro-optimization. filteredTransactionIds in particular
  // re-mapped the whole filtered set, not just the visible page.
  const paginatedTransactions = useMemo(
    () => groupedTransactions.slice(startIndex, startIndex + ITEMS_PER_PAGE),
    [groupedTransactions, startIndex]
  )
  const paginatedTransactionIds = useMemo(
    () => paginatedTransactions.map((tx) => tx.id),
    [paginatedTransactions]
  )
  const filteredTransactionIds = useMemo(
    () => groupedTransactions.map((tx) => tx.id),
    [groupedTransactions]
  )

  return {
    filters,
    householdRules,
    update,
    clear,
    setDateBound,
    dateRange,
    sortField,
    sortDirection,
    handleSort,
    allFilteredTransactions,
    filteredTransactions,
    ignoredCount,
    availableCategories,
    monthNav,
    currentPage,
    setCurrentPage,
    totalPages,
    safeTotalPages,
    startIndex,
    paginatedTransactions,
    // Rows on screen across all pages: matching rows plus the split parents
    // shown above their parts as context. Paging counts these.
    displayedRowCount: groupedTransactions.length,
    paginatedTransactionIds,
    filteredTransactionIds,
  }
}
