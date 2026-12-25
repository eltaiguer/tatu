import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Trash } from 'lucide-react'
import { cn } from '../ui/utils'
import {
  TABLE_CLASS,
  TBODY_CLASS,
  THEAD_CLASS,
  TH_CLASS,
  TD_CLASS,
  TR_CLASS,
  TablePanel,
} from './TablePanel'
import { formatLocalDate } from '../../utils/formatting'
import type { Transaction } from '../../models'
import { useHouseholdRuleRecords } from '../../hooks/useHouseholdRules'
import { householdValueLabel } from '../../services/household/household-copy'
import { statementMerchantLabel } from '../../services/merchants/merchant-key'
import { ruleReachCounts } from '../../services/household/household'
import {
  deleteHouseholdRuleWithSync,
  restoreHouseholdRuleWithSync,
} from '../../services/household/household-rules-store'
import {
  requireRepository,
  type Repository,
} from '../../services/repository/repository'
import type { HouseholdRuleRecord } from '../../services/supabase/household-rules'
import { userErrorMessage } from '../../utils/user-error'

function ruleLabel(rule: HouseholdRuleRecord): string {
  return rule.merchantOriginal
    ? statementMerchantLabel(rule.merchantOriginal)
    : rule.merchantNormalized
}

interface HouseholdRulesSectionProps {
  transactions: Transaction[]
  // The signed-in user's repository: deleting and restoring save through it.
  repository?: Repository | null
}

// "Reglas del hogar": the merchants the user told Tatu are (or are not)
// household expenses, each with how many rows it reaches and a delete with
// undo. Reads the rules from the store itself, so a rule saved from
// Movimientos shows without a remount.
export function HouseholdRulesSection({
  transactions,
  repository,
}: HouseholdRulesSectionProps) {
  const records = useHouseholdRuleRecords()
  // Rules whose delete is in flight (their button is disabled).
  const [deleting, setDeleting] = useState<ReadonlySet<string>>(new Set())

  // Rows each rule decides (see ruleReachCounts): one pass for all rules.
  const reached = useMemo(() => ruleReachCounts(transactions), [transactions])
  // The clean group label drops the place a rule's key keeps, so two rules can
  // read alike; those show the statement text instead.
  const labelCounts = new Map<string, number>()
  for (const rule of records) {
    const label = ruleLabel(rule)
    labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1)
  }

  // Focus after a delete: its row unmounts, so the next row's delete button,
  // else the previous one, else the heading. Set before the write (the store
  // notifies before the await returns) and applied once the row is gone.
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const headingRef = useRef<HTMLHeadingElement>(null)
  const pendingFocus = useRef<{ removed: string; to: string | null } | null>(
    null
  )
  useEffect(() => {
    const pending = pendingFocus.current
    if (
      !pending ||
      records.some((r) => r.merchantNormalized === pending.removed)
    )
      return
    pendingFocus.current = null
    const target = pending.to ? buttons.current.get(pending.to) : undefined
    ;(target ?? headingRef.current)?.focus()
  }, [records])

  async function handleDelete(key: string) {
    setDeleting((current) => new Set(current).add(key))
    const index = records.findIndex((r) => r.merchantNormalized === key)
    pendingFocus.current = {
      removed: key,
      to:
        (records[index + 1] ?? records[index - 1])?.merchantNormalized ?? null,
    }
    try {
      const repo = requireRepository(repository)
      const removed = await deleteHouseholdRuleWithSync(repo, key)
      if (!removed) {
        pendingFocus.current = null
        return
      }
      toast('Regla eliminada', {
        duration: 8000,
        action: {
          label: 'Deshacer',
          onClick: () => {
            void toast.promise(restoreHouseholdRuleWithSync(repo, removed), {
              loading: 'Restaurando…',
              success: 'Regla restaurada',
              error: (error) =>
                userErrorMessage(error, 'No se pudo deshacer la eliminación'),
            })
          },
        },
      })
    } catch (error) {
      pendingFocus.current = null
      toast.error(userErrorMessage(error, 'No se pudo eliminar la regla'))
    } finally {
      setDeleting((current) => {
        const next = new Set(current)
        next.delete(key)
        return next
      })
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-small text-[var(--text-muted)]">
        Comercios para los que recordaste si son gastos del hogar.
      </p>
      <TablePanel title="Reglas del hogar" headingRef={headingRef}>
        {records.length > 0 ? (
          <table className={TABLE_CLASS}>
            <thead className={THEAD_CLASS}>
              <tr className="border-b border-border bg-muted/50">
                <th scope="col" className={TH_CLASS}>
                  Comercio
                </th>
                <th scope="col" className={TH_CLASS}>
                  Cuenta como
                </th>
                <th scope="col" className={TH_CLASS}>
                  Alcanza
                </th>
                <th scope="col" className={TH_CLASS}>
                  Desde
                </th>
                <th scope="col" className={cn(TH_CLASS, 'text-right')}>
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody className={TBODY_CLASS}>
              {records.map((rule) => {
                const label = ruleLabel(rule)
                const name =
                  (labelCounts.get(label) ?? 0) > 1 && rule.merchantOriginal
                    ? rule.merchantOriginal
                    : label
                const count = reached.get(rule.merchantNormalized) ?? 0
                return (
                  <tr key={rule.merchantNormalized} className={TR_CLASS}>
                    <th
                      scope="row"
                      className={cn(
                        TD_CLASS,
                        'order-1 min-w-0 flex-1 text-left font-normal'
                      )}
                    >
                      <span
                        title={rule.merchantOriginal || name}
                        className="block min-w-0 max-w-full truncate font-mono text-[12px]"
                      >
                        {name}
                      </span>
                    </th>
                    <td
                      className={cn(
                        TD_CLASS,
                        'order-2 shrink-0 text-small whitespace-nowrap text-[var(--text-muted)] md:text-body'
                      )}
                    >
                      {householdValueLabel(rule.isHousehold)}
                    </td>
                    <td
                      className={cn(
                        TD_CLASS,
                        'order-4 text-small whitespace-nowrap text-[var(--text-muted)] md:text-body'
                      )}
                    >
                      {count} {count === 1 ? 'movimiento' : 'movimientos'}
                    </td>
                    <td
                      className={cn(
                        TD_CLASS,
                        'order-5 flex-1 font-mono text-small whitespace-nowrap tabular-nums text-[var(--text-muted)] md:text-body'
                      )}
                    >
                      {formatLocalDate(new Date(rule.createdAt))}
                    </td>
                    <td className={cn(TD_CLASS, 'order-6 shrink-0')}>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            void handleDelete(rule.merchantNormalized)
                          }}
                          ref={(el) => {
                            if (el)
                              buttons.current.set(rule.merchantNormalized, el)
                            else buttons.current.delete(rule.merchantNormalized)
                          }}
                          disabled={deleting.has(rule.merchantNormalized)}
                          aria-label={`Eliminar regla del hogar ${name}`}
                          className="grid shrink-0 cursor-pointer place-items-center rounded-[6px] border-none bg-none p-[4px] text-[var(--neg)] disabled:cursor-default disabled:opacity-50"
                        >
                          <Trash size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : (
          <p className="px-6 py-8 text-center text-[13px] text-[var(--text-faint)]">
            Todavía no hay reglas del hogar. Se crean desde un movimiento,
            cuando elegís Hogar para todas las de un comercio.
          </p>
        )}
      </TablePanel>
    </div>
  )
}
