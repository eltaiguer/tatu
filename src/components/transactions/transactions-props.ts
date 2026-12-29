import type { Currency, Transaction } from '../../models'
import type {
  CategorySnapshot,
  ForgetResult,
} from '../../services/mutations/transaction-mutations'
import type { Repository } from '../../services/repository/repository'
import type { UrlFilterState } from '../../services/filters/url-filters'
import type { DeleteResult } from './useMutationFeedback'

// The Movimientos view's public props.
interface BaseTransactionsProps {
  transactions: Transaction[]
  // Filters to start from (parsed from the URL). Read once; the parent
  // remounts the view to apply a new set.
  initialFilters?: UrlFilterState
  // Called with the serialized filter state whenever it changes, so the
  // parent can keep the URL in sync.
  onFiltersChange?: (search: string) => void
  homeCurrency?: Currency
  fxRate?: number
  // Mutation handlers reject on failure and resolve with what changed; the
  // component only reports success after they resolve.
  onUpdateTransaction?: (
    transactionId: string,
    updates: {
      displayDescription?: string
      // null clears it ("Sin categoría"); absent leaves it alone.
      category?: string | null
      tags?: string[]
      applyScope: 'single' | 'matching_past_and_future' | 'future_matching_only'
    }
  ) => Promise<{ affected: number }>
  // Puts rows' category + confidence back exactly (the inline pick's
  // Deshacer). Without it the toast has no Deshacer.
  onRestoreCategories?: (
    rows: CategorySnapshot[]
  ) => Promise<{ restored: number }>
  onAutoCategorizeTransactions?: (
    transactionIds: string[]
  ) => Promise<{ categorized: number; savedIds?: string[] }>
  onBulkCategorize?: (
    transactionIds: string[],
    category: string
  ) => Promise<{ updated: number }>
  onBulkTag?: (
    transactionIds: string[],
    tag: string
  ) => Promise<{ updated: number }>
  onSplitTransaction?: (
    transactionId: string,
    parts: Array<{ description: string; amount: number; category?: string }>
  ) => Promise<{ parts: number }>
  onUnsplitTransaction?: (transactionId: string) => Promise<void>
  // The household choice of rows: true / false, or null to follow the
  // category again (setHousehold). Resolves with how many rows changed.
  onSetHousehold?: (
    transactionIds: string[],
    household: boolean | null
  ) => Promise<{ updated: number }>
  // "No contar" (true) / "Contar" (false) on rows: left out of every total,
  // category kept (setExcludedFromTotals). Without it neither the row's
  // button nor the bar's No contar is offered.
  onSetExcludedFromTotals?: (
    transactionIds: string[],
    excluded: boolean
  ) => Promise<{ updated: number }>
  // Saves (true / false) the merchant's household rule and
  // applies it to the similar rows (applyHouseholdToSimilar). Without it the
  // edit dialog only offers the row's own choice.
  onApplyHouseholdToSimilar?: (
    transactionId: string,
    household: boolean
  ) => Promise<{ affected: number }>
  // Deletes the merchant's household rule and keeps `shown` as this row's own
  // choice (null: it follows its category; forgetHouseholdRule). Without it
  // the edit dialog does not offer "Recordar para todos los de …".
  onForgetHouseholdRule?: (
    transactionId: string,
    shown: boolean | null
  ) => Promise<ForgetResult>
  // Where the review mode's "Ver Resumen" goes (the view has no router).
  onGoToOverview?: () => void
  // Opens the import dialog (the header's Importar).
  onImport?: () => void
  // Offered on error toasts so the user can re-sync after a partial write.
  onReload?: () => void
  // The signed-in user's repository: a category created inline saves there.
  repository?: Repository | null
}

// Deleting offers "Deshacer", so whoever wires a delete handler must also
// wire the restore — enforced by the type rather than remembered.
type DeleteProps =
  | {
      onDeleteTransaction?: never
      onBulkDelete?: never
      onRestoreTransactions?: never
    }
  | {
      onDeleteTransaction?: (
        transactionId: string,
        options?: { allowIrreversible?: boolean }
      ) => Promise<DeleteResult>
      onBulkDelete?: (
        transactionIds: string[],
        options?: { allowIrreversible?: boolean }
      ) => Promise<DeleteResult>
      onRestoreTransactions: (
        transactions: Transaction[]
      ) => Promise<{ restored: number }>
    }

export type TransactionsProps = BaseTransactionsProps & DeleteProps
