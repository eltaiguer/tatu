import { toast } from 'sonner'
import { transactionStore } from '../../stores/transaction-store'
import { isWorkspaceOwner, workspaceStore } from '../../stores/workspace-state'
import type { TransactionsProps } from './transactions-props'
import type { useMutationFeedback } from './useMutationFeedback'

type ReportError = ReturnType<typeof useMutationFeedback>['reportError']

const movements = (n: number) => (n === 1 ? 'movimiento' : 'movimientos')

// The rows whose "No contar" flag is not yet `excluded`, read from the store
// (props lag an await): the ones a write to `excluded` will change.
function flippable(ids: string[], excluded: boolean): string[] {
  const wanted = new Set(ids)
  return transactionStore
    .getState()
    .transactions.filter(
      (tx) => wanted.has(tx.id) && Boolean(tx.excludedFromTotals) !== excluded
    )
    .map((tx) => tx.id)
}

/**
 * "No contar" / "Contar" on rows (`setExcludedFromTotals`): the row's own
 * button and the bulk bar. The toast's Deshacer writes the opposite value to
 * exactly the rows this write changed, so a row that was already left out
 * stays out. Resolves with whether the write saved.
 */
export function useExcludeWrites({
  onSetExcludedFromTotals,
  setPending,
  reportError,
}: {
  onSetExcludedFromTotals: TransactionsProps['onSetExcludedFromTotals']
  setPending?: (transactionId: string, pending: boolean) => void
  reportError: ReportError
}) {
  async function write(
    ids: string[],
    excluded: boolean,
    { bulk = false }: { bulk?: boolean } = {}
  ): Promise<boolean> {
    if (!onSetExcludedFromTotals || ids.length === 0) return false
    const set = onSetExcludedFromTotals
    const changing = flippable(ids, excluded)
    const owner = workspaceStore.getState().userId
    for (const id of ids) setPending?.(id, true)
    try {
      await set(ids, excluded)
    } catch (error) {
      reportError(
        error,
        bulk
          ? excluded
            ? 'No se pudieron dejar los movimientos fuera de los totales'
            : 'No se pudieron volver a contar los movimientos'
          : excluded
            ? 'No se pudo dejar el movimiento fuera de los totales'
            : 'No se pudo volver a contar el movimiento'
      )
      return false
    } finally {
      for (const id of ids) setPending?.(id, false)
    }
    // Another user signed in meanwhile: nothing here is theirs.
    if (owner && !isWorkspaceOwner(owner)) return true

    const n = ids.length
    const message = bulk
      ? excluded
        ? `${n} ${movements(n)} no ${n === 1 ? 'cuenta' : 'cuentan'} en los totales`
        : `${n} ${movements(n)} ${n === 1 ? 'vuelve' : 'vuelven'} a contar en los totales`
      : excluded
        ? 'No cuenta en los totales'
        : 'Vuelve a contar en los totales'
    toast.success(message, {
      duration: 8000,
      action:
        changing.length > 0
          ? {
              label: 'Deshacer',
              onClick: () => void undo(set, owner, changing, !excluded),
            }
          : undefined,
    })
    return true
  }

  async function undo(
    set: NonNullable<TransactionsProps['onSetExcludedFromTotals']>,
    owner: string | null | undefined,
    ids: string[],
    excluded: boolean
  ) {
    if (owner && !isWorkspaceOwner(owner)) return
    for (const id of ids) setPending?.(id, true)
    try {
      await set(ids, excluded)
    } catch (error) {
      reportError(error, 'No se pudo deshacer')
      return
    } finally {
      for (const id of ids) setPending?.(id, false)
    }
    toast.success('Se deshizo el cambio')
  }

  return { write, enabled: Boolean(onSetExcludedFromTotals) }
}
