import { Category } from '../../models'
import type {
  CategoryHousehold,
  HouseholdResolution,
  HouseholdRules,
  MerchantHousehold,
} from '../../models'
import {
  canHaveHouseholdDefault,
  normalizeCategoryId,
} from '../categories/category-aliases'
import {
  listCustomCategories,
  type CustomCategory,
} from '../categories/category-store'
import { listMerchantHouseholdRules } from './household-rules-store'
import { merchantOverrideKey } from '../categorizer/category-overrides'
import { isCountedExpense } from '../spending/spending-rules'
import type { Currency, Transaction } from '../../models'
import { convert } from '../currency/convert'

// THE answer to "is this a household expense?" (Hogar sí / no). Every
// surface (the row toggle, the Hogar filter, the Resumen mode) calls
// resolveHousehold; never re-derive it. It says nothing about whether a row
// counts toward totals: callers combine it with
// services/spending/spending-rules.ts (Hogar mode shows counted expenses).

/**
 * Categories whose rows are household expenses until the user says
 * otherwise. Every other category (built-in, custom, income, transfers) is
 * not; Sin categoría is not, and cannot be given a default.
 */
export const SEEDED_HOUSEHOLD_CATEGORIES: ReadonlySet<string> = new Set<string>(
  [
    Category.Groceries,
    Category.Utilities,
    Category.Housing,
    Category.Healthcare,
    Category.Insurance,
    Category.Education,
    Category.Automotive,
  ]
)

/**
 * The user's per-category defaults, keyed the way rows are read
 * (normalizeCategoryId), so a choice stored under an old id or another
 * casing still applies. Entries that are not a yes/no are dropped; a later
 * entry for the same category wins.
 */
export function buildCategoryHousehold(
  entries: Iterable<readonly [string, boolean]>
): CategoryHousehold {
  const map = new Map<string, boolean>()
  for (const [id, household] of entries) {
    if (typeof household === 'boolean') {
      map.set(normalizeCategoryId(id), household)
    }
  }
  return map
}

/**
 * Precedence: the row's own choice → the user's rule for its merchant → the
 * user's default for its category → the seeded default. An uncategorized row
 * with no choice and no merchant rule is not household, and Sin categoría
 * cannot be given a default. A split part ignores merchant rules (a split is a
 * mixed purchase) and keeps its own choice and its category default.
 */
export function resolveHousehold(
  tx: {
    category?: string | null
    household?: boolean | null
    description?: string
    splitParentId?: string
  },
  householdRules: HouseholdRules
): HouseholdResolution {
  if (typeof tx.household === 'boolean') {
    return { status: statusOf(tx.household), source: 'row' }
  }
  const merchant = merchantRule(tx, householdRules.merchants)
  if (merchant !== undefined) {
    return { status: statusOf(merchant), source: 'merchant' }
  }
  const id = normalizeCategoryId(tx.category)
  // Sin categoría and Ingresos cannot have a default: a stray stored one is
  // ignored.
  const stored = canHaveHouseholdDefault(id)
    ? householdRules.categories.get(id)
    : undefined
  return {
    status: statusOf(stored ?? SEEDED_HOUSEHOLD_CATEGORIES.has(id)),
    source: 'category',
  }
}

// merchantOverrideKey runs regexes and Resumen resolves thousands of rows per
// render, so the key is cached per description (bounded: cleared when full).
const KEY_CACHE_LIMIT = 20000
const keyCache = new Map<string, string | null>()

function householdRuleKey(description: string): string | null {
  const cached = keyCache.get(description)
  if (cached !== undefined) return cached
  if (keyCache.size >= KEY_CACHE_LIMIT) keyCache.clear()
  const key = merchantOverrideKey(description)
  keyCache.set(description, key)
  return key
}

/**
 * The user's merchant rule for this row (true / false), or undefined when no
 * rule covers it: none stored, no merchant key, or a split part (a split is a
 * mixed purchase, so it never takes a merchant's rule).
 */
export function merchantRule(
  tx: { description?: string; splitParentId?: string },
  merchants: MerchantHousehold
): boolean | undefined {
  if (merchants.size === 0) return undefined
  const key = merchantRuleKey(tx)
  return key === null ? undefined : merchants.get(key)
}

/**
 * The key of the merchant rule this row can have, or null (a split part, or no
 * key). The one place that says which rule a row belongs to.
 */
export function merchantRuleKey(tx: {
  description?: string
  splitParentId?: string
}): string | null {
  if (tx.splitParentId || !tx.description) return null
  return householdRuleKey(tx.description)
}

/**
 * Whether the row would show household with no choice of its own and without
 * its merchant's rule: what its category (or the seeded default) says. What
 * "forgetting" a rule leaves a row following.
 */
export function inheritedWithoutMerchantRule(
  tx: {
    category?: string | null
    description?: string
    splitParentId?: string
  },
  householdRules: HouseholdRules
): boolean {
  const key = merchantRuleKey(tx)
  const merchants = new Map(householdRules.merchants)
  if (key !== null) merchants.delete(key)
  return (
    resolveHousehold(
      { ...tx, household: null },
      { ...householdRules, merchants }
    ).status === 'household'
  )
}

/** Whether a merchant rule can cover this row: it has a key and is not a split part. */
export function canHaveMerchantRule(tx: {
  description?: string
  splitParentId?: string
}): boolean {
  return merchantRuleKey(tx) !== null
}

/**
 * The counted expenses, split parts excluded, that share `tx`'s merchant key
 * (`tx` included when it qualifies): the rows a merchant rule reaches. The
 * toast count, the dialog count and both writes read this one list, so a
 * preview cannot drift from the save. Empty when `tx` has no key, is a split
 * part or is not a counted expense.
 */
export function rowsSharingMerchantRule(
  all: readonly Transaction[],
  tx: Transaction
): Transaction[] {
  if (!isCountedExpense(tx) || tx.splitParentId) return []
  const key = merchantRuleKey(tx)
  if (key === null) return []
  return rowsReachedByMerchantKey(all, key)
}

/**
 * The same rows by key, for a rule with no transaction in hand (the
 * Categorías list): counted expenses, split parts excluded, whose merchant
 * key is `key`. `rowsSharingMerchantRule` delegates here, so the list's count
 * cannot drift from the toast's.
 */
export function rowsReachedByMerchantKey(
  all: readonly Transaction[],
  key: string
): Transaction[] {
  return all.filter(
    (row) => isCountedExpense(row) && merchantRuleKey(row) === key
  )
}

/**
 * Per merchant key, how many rows the rule actually decides: the rows
 * `rowsReachedByMerchantKey` finds without a choice of their own
 * (a row's choice outranks the rule, so the rule neither covers nor, on
 * delete, changes them). One pass over `all` for any number of rules.
 */
export function ruleReachCounts(
  all: readonly Transaction[]
): Map<string, number> {
  const counts = new Map<string, number>()
  for (const row of all) {
    if (row.household != null) continue
    if (!isCountedExpense(row)) continue
    const key = merchantRuleKey(row)
    if (key === null) continue
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

/**
 * The rows a merchant rule would change the shown value of, if it became
 * `household`: `tx` and its similar rows (`rowsSharingMerchantRule`) whose
 * status differs once it is in place. A rule save clears every similar row's
 * own choice (they follow it), so each is judged without its own. The one
 * list behind the one-click toast's count.
 */
export function rowsChangedByRule(
  all: readonly Transaction[],
  tx: Transaction,
  household: boolean,
  householdRules: HouseholdRules
): Transaction[] {
  const key = merchantRuleKey(tx)
  if (key === null) return []
  const after: HouseholdRules = {
    ...householdRules,
    merchants: new Map(householdRules.merchants).set(key, household),
  }
  return rowsSharingMerchantRule(all, tx).filter(
    (row) =>
      resolveHousehold(row, householdRules).status !==
      resolveHousehold({ ...row, household: null }, after).status
  )
}

/** The effective household default of a category (false for Sin categoría). */
export function isCategoryHousehold(
  categoryId: string,
  householdRules: HouseholdRules
): boolean {
  return (
    resolveHousehold({ category: categoryId }, householdRules).status ===
    'household'
  )
}

/**
 * What to store when the user wants `household` for a category: null (follow
 * the app's default) when that is already the seeded default, else the value.
 */
export function categoryHouseholdChoice(
  categoryId: string,
  household: boolean
): boolean | null {
  const seeded = SEEDED_HOUSEHOLD_CATEGORIES.has(
    normalizeCategoryId(categoryId)
  )
  return household === seeded ? null : household
}

/**
 * What a transaction row shows for the household control, or null when the
 * row has none: only counted expenses can be household (income, ignored rows
 * and split parents get no control). The row toggle, the edit dialog and the
 * bulk action all read this, so they agree.
 */
export function rowHouseholdView(
  tx: Transaction,
  householdRules: HouseholdRules
): HouseholdResolution | null {
  if (!isCountedExpense(tx)) return null
  return resolveHousehold(tx, householdRules)
}

/**
 * The counted expenses that are household, in one pass over `rows` (order
 * kept). It comes from `rowHouseholdView`, so every surface that cuts rows
 * this way agrees with the row toggle.
 */
export function householdExpenses(
  rows: readonly Transaction[],
  householdRules: HouseholdRules
): Transaction[] {
  const household: Transaction[] = []
  for (const tx of rows) {
    if (rowHouseholdView(tx, householdRules)?.status === 'household') {
      household.push(tx)
    }
  }
  return household
}

/**
 * What a click on the row's house writes: the opposite of what the row is
 * now. When that equals what the row would show with no choice of its own
 * (its merchant's rule, else its category), null: the row goes back to
 * following it. Null also for a row with no control; callers never write it.
 */
export function nextHouseholdChoice(
  tx: Transaction,
  householdRules: HouseholdRules
): boolean | null {
  const view = rowHouseholdView(tx, householdRules)
  if (!view) return null
  const target = view.status !== 'household'
  // What the row would show with no choice of its own: rule, then category.
  const inherited = resolveHousehold({ ...tx, household: null }, householdRules)
  return (inherited.status === 'household') === target ? null : target
}

export { canHaveHouseholdDefault } from '../categories/category-aliases'

/**
 * Everything resolveHousehold reads besides the row: the signed-in user's
 * category defaults and merchant rules. The same object comes back until the
 * category store or the rules store changes (both replace their value on
 * every write), so memos keyed on it recompute only when they must.
 */
export function currentHouseholdRules(): HouseholdRules {
  const categories = listCustomCategories()
  const merchants = listMerchantHouseholdRules()
  if (
    cached &&
    cached.categories === categories &&
    cached.merchants === merchants
  ) {
    return cached.rules
  }
  const rules: HouseholdRules = {
    categories: buildCategoryHousehold(
      categories.flatMap((c) =>
        typeof c.isHousehold === 'boolean'
          ? [[c.id, c.isHousehold] as const]
          : []
      )
    ),
    merchants,
  }
  cached = { categories, merchants, rules }
  return rules
}

let cached: {
  categories: CustomCategory[]
  merchants: MerchantHousehold
  rules: HouseholdRules
} | null = null

function statusOf(household: boolean): HouseholdResolution['status'] {
  return household ? 'household' : 'not_household'
}

/**
 * The counted expense of `rows`, in the home currency, split into the
 * household part and the rest: the partition of `buildSpendOverview`
 * (Resumen's Hogar and Personal) over any list of rows. Household status
 * comes from `rowHouseholdView`, so it agrees with `householdExpenses` and
 * the row toggle. The order of summing is the rows' own, not Resumen's
 * month > category > part grouping, so a half-cent total can round a cent
 * apart from Resumen's (a logged follow-up: sum money in cents).
 */
export function sumHouseholdParts(
  rows: readonly Transaction[],
  householdRules: HouseholdRules,
  homeCurrency: Currency,
  fxRate: number
): { hogar: number; personal: number } {
  let hogar = 0
  let personal = 0
  for (const tx of rows) {
    const status = rowHouseholdView(tx, householdRules)?.status
    if (status === undefined) continue // not a counted expense
    const value = convert(tx.amount, tx.currency, homeCurrency, fxRate)
    if (status === 'household') hogar += value
    else personal += value
  }
  return { hogar, personal }
}
