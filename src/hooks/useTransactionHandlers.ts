import { useRef } from 'react'
import type { Transaction } from '../models'
import {
  requireRepository,
  type Repository,
} from '../services/repository/repository'
import {
  applyPatternToPast,
  autoCategorize,
  bulkCategorize,
  bulkTag,
  deleteTransactions,
  editTransaction,
  applyHouseholdToSimilar,
  forgetHouseholdRule,
  restoreCategories,
  restoreDeleted,
  setExcludedFromTotals,
  setHousehold,
  splitTransaction,
  unsplitTransaction,
  type CategorySnapshot,
  type DeleteResult,
  type SplitPart,
  type TransactionEdit,
} from '../services/mutations/transaction-mutations'
import type { CustomPattern } from '../services/categorizer/custom-patterns'
import {
  importStatement,
  type ImportStatementOptions,
  type StatementFile,
} from '../services/import/import-statement'

export type { DeleteResult }

/**
 * The transaction mutations (`services/mutations/transaction-mutations.ts`)
 * bound to the signed-in user's repository. One contract: without a
 * repository (signed out) every handler rejects the same way. Handlers throw
 * on failure — a PartialWriteError when only some rows saved — and resolve
 * with what actually changed, so the UI only reports success that happened.
 */
export function useTransactionHandlers({
  repository,
  setError,
}: {
  repository: Repository | null
  setError: (msg: string) => void
}) {
  // Read when a handler runs, not when it was rendered: a toast's action can
  // fire after the session changed.
  const repositoryRef = useRef(repository)
  repositoryRef.current = repository

  function run<A extends unknown[], R>(
    mutation: (repo: Repository, ...args: A) => Promise<R>
  ) {
    return async (...args: A): Promise<R> => {
      const repo = requireRepository(repositoryRef.current)
      const result = await mutation(repo, ...args)
      setError('')
      return result
    }
  }

  return {
    // A statement file in, its rows saved (services/import/import-statement.ts).
    handleTransactionsImported: run(
      (repo, file: StatementFile, options?: ImportStatementOptions) =>
        importStatement(repo, file, options)
    ),
    handleUpdateTransaction: run(
      (repo, transactionId: string, edit: TransactionEdit) =>
        editTransaction(repo, transactionId, edit)
    ),
    handleDeleteTransaction: run(
      (
        repo,
        transactionId: string,
        options: { allowIrreversible?: boolean } = {}
      ) => deleteTransactions(repo, [transactionId], options)
    ),
    handleBulkDeleteTransactions: run(
      (
        repo,
        transactionIds: string[],
        options: { allowIrreversible?: boolean } = {}
      ) => deleteTransactions(repo, transactionIds, options)
    ),
    // Undo runs with the repository that deleted the rows, never whoever is
    // signed in when the toast is clicked.
    handleRestoreTransactions: run((_repo, transactions: Transaction[]) =>
      restoreDeleted(transactions)
    ),
    handleSplitTransaction: run(
      (repo, transactionId: string, parts: SplitPart[]) =>
        splitTransaction(repo, transactionId, parts)
    ),
    handleUnsplitTransaction: run((repo, transactionId: string) =>
      unsplitTransaction(repo, transactionId)
    ),
    handleBulkCategorizeTransactions: run(
      (repo, transactionIds: string[], category: string) =>
        bulkCategorize(repo, transactionIds, category)
    ),
    // Puts rows' category + confidence back from a snapshot (the inline
    // pick's Deshacer).
    handleRestoreCategories: run((repo, rows: CategorySnapshot[]) =>
      restoreCategories(repo, rows)
    ),
    handleBulkTagTransactions: run(
      (repo, transactionIds: string[], tag: string) =>
        bulkTag(repo, transactionIds, tag)
    ),
    handleSetHousehold: run(
      (repo, transactionIds: string[], household: boolean | null) =>
        setHousehold(repo, transactionIds, household)
    ),
    // "No contar" / "Contar": rows left out of (or back in) every total.
    handleSetExcludedFromTotals: run(
      (repo, transactionIds: string[], excluded: boolean) =>
        setExcludedFromTotals(repo, transactionIds, excluded)
    ),
    handleApplyHouseholdToSimilar: run(
      (repo, transactionId: string, household: boolean) =>
        applyHouseholdToSimilar(repo, transactionId, household)
    ),
    handleForgetHouseholdRule: run(
      (repo, transactionId: string, shown: boolean | null) =>
        forgetHouseholdRule(repo, transactionId, shown)
    ),
    handleAutoCategorizeTransactions: run((repo, transactionIds: string[]) =>
      autoCategorize(repo, transactionIds)
    ),
    handleApplyPatternToPast: run((repo, pattern: CustomPattern) =>
      applyPatternToPast(repo, pattern)
    ),
  }
}
