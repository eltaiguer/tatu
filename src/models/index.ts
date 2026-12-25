/**
 * Models module - TypeScript interfaces for Tatu expense tracker
 * Designed for Santander Uruguay CSV formats
 */

import type { HouseholdFilter } from './household'

// Transaction models
export type {
  Currency,
  TransactionType,
  TransactionSource,
  Transaction,
  CreditCardTransaction,
  BankAccountTransaction,
} from './transaction'
export { isSplitParentTx, isSplitChildTx, canSplitTx } from './transaction'

// Parsed data and metadata models
export type {
  FileType,
  CreditCardMetadata,
  BankAccountMetadata,
  ParsedData,
} from './parsed-data'

export type { ImportRun, ImportRunStatus } from './import-run'

// A period in Movimientos' period picker (m is 0-based).
export type UrlPeriod =
  | { mode: 'month'; y: number; m: number }
  | { mode: 'recent'; n: number }
  | { mode: 'all' }
  | { mode: 'range'; from: string; to: string }

// A link into Movimientos from another view. A drill-through must land on
// exactly the rows behind the number clicked, so it carries everything that
// number was computed from (categories, merchant, type, period…).
export interface TransactionsFilter {
  category?: string
  categories?: string[]
  merchant?: string
  accountType?: 'all' | 'credit_card' | 'bank_account'
  currency?: 'all' | 'USD' | 'UYU'
  type?: 'credit' | 'debit'
  // Native absolute amount bounds (with `currency`): a link to one movement.
  min?: number
  max?: number
  household?: Exclude<HouseholdFilter, 'all'>
  // Only the rows that need a category review (`needsCategoryReview`).
  review?: true
  // Open the review mode (one row at a time) over those rows; implies review.
  reviewMode?: true
  period?: UrlPeriod
}
export type { CustomCategoryRecord } from './custom-category'
export type {
  HouseholdStatus,
  HouseholdFilter,
  HouseholdResolution,
  CategoryHousehold,
  HouseholdRules,
  MerchantHousehold,
} from './household'

// Category system
export {
  Category,
  CATEGORY_LABELS,
  CATEGORY_ICONS,
  CATEGORY_COLORS,
  PAST_CATEGORY_COLORS,
  PAST_CATEGORY_LABELS,
  DEFAULT_CATEGORY_COLOR,
  PAST_DEFAULT_CATEGORY_COLORS,
  isShippedDefaultColor,
} from './category'
