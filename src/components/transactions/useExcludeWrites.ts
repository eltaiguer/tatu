import { useRef } from 'react'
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
 * stays out, and only to those still holding it: one counter per row, so an
 * old toast's Deshacer never undoes a newer click. Resolves with whether the
 * write saved.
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
  // The newest write of each row: a Deshacer applies only to rows whose newest
  // write is still the one it undoes.
  const seqs = useRef(new Map<string, number>())
  const next = useRef(0)
  function start(ids: string[]): number {
    const seq = ++next.current
    for (const id of ids) seqs.current.set(id, seq)
    return seq
  }

  async function write(
    ids: string[],
    excluded: boolean,
    { bulk = false }: { bulk?: boolean } = {}
  ): Promise<boolean> {
    if (!onSetExcludedFromTotals || ids.length === 0) return false
    const set = onSetExcludedFromTotals
    const changing = flippable(ids, excluded)
    const seq = start(ids)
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
              onClick: () => void undo(set, owner, changing, seq, !excluded),
            }
          : undefined,
    })
    return true
  }

  async function undo(
    set: NonNullable<TransactionsProps['onSetExcludedFromTotals']>,
    owner: string | null | undefined,
    ids: string[],
    seq: number,
    excluded: boolean
  ) {
    if (owner && !isWorkspaceOwner(owner)) return
    const current = ids.filter((id) => seqs.current.get(id) === seq)
    if (current.length === 0) {
      toast(
        ids.length === 1
          ? 'Mientras tanto cambió este movimiento; no se deshizo.'
          : 'Mientras tanto cambiaron estos movimientos; no se deshizo.'
      )
      return
    }
    // The undo is these rows' newest write.
    start(current)
    for (const id of current) setPending?.(id, true)
    try {
      await set(current, excluded)
    } catch (error) {
      reportError(error, 'No se pudo deshacer')
      return
    } finally {
      for (const id of current) setPending?.(id, false)
    }
    const skipped = ids.length - current.length
    toast.success('Se deshizo el cambio', {
      description:
        skipped === 0
          ? undefined
          : skipped === 1
            ? '1 cambió mientras tanto y quedó como está'
            : `${skipped} cambiaron mientras tanto y quedaron como están`,
    })
  }

  return { write, enabled: Boolean(onSetExcludedFromTotals) }
}
