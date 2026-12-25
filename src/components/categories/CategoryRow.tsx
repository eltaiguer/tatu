import { House, Pencil, Trash } from 'lucide-react'
import type { Currency, TransactionsFilter } from '../../models'
import { Category } from '../../models'
import type { CategoryDefinition } from '../../services/categories/category-registry'
import { normalizeCategoryId } from '../../services/categories/category-aliases'
import type { CategorySpendingDatum } from '../../services/charts/chart-data'
import { householdValueLabel } from '../../services/household/household-copy'
import { formatCurrency } from '../../utils/formatting'
import { IconTile } from '../ui/icon-tile'
import { cn } from '../ui/utils'
import { TD_CLASS, TR_CLASS } from './TablePanel'

// A defined category, or an orphan: a category whose definition was deleted
// but that transactions still carry (shown without edit/delete).
export type CategoryRowData = CategoryDefinition & { isOrphan: boolean }

interface CategoryRowProps {
  cat: CategoryRowData
  count: number
  spend: CategorySpendingDatum | undefined
  homeCurrency: Currency
  // Whether the category is a household one (ADR-0005); the toggle shows only
  // when onToggleHousehold is given (not for Sin categoría, Ingresos, ignored categories, orphans).
  household?: boolean
  householdSaving?: boolean
  onToggleHousehold?: (categoryId: string) => void
  onNavigateToTransactions?: (filter: TransactionsFilter) => void
  onEdit: (categoryId: string) => void
  onDelete: (categoryId: string) => void
}

const CHIP_CLASS =
  'shrink-0 rounded-[4px] bg-[var(--surface-2)] px-[5px] py-[1px] text-[10px] font-medium text-[var(--text-faint)]'
const ICON_BUTTON_CLASS =
  'grid cursor-pointer place-items-center rounded-[6px] border-none bg-none p-[4px] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--brand)]'

// One category as a row of the Categorías table: name (the row header), the
// Hogar toggle, how many movements, what was spent, the actions. Below md the
// row is two lines: name and spend, then count, Hogar and actions.
export function CategoryRow({
  cat,
  count,
  spend,
  homeCurrency,
  household = false,
  householdSaving = false,
  onToggleHousehold,
  onNavigateToTransactions,
  onEdit,
  onDelete,
}: CategoryRowProps) {
  const total = spend && spend.total > 0 ? spend : undefined
  const expenses = total
    ? `${total.count} ${total.count === 1 ? 'gasto' : 'gastos'}`
    : undefined
  return (
    <tr className={TR_CLASS}>
      <th
        scope="row"
        className={cn(TD_CLASS, 'order-1 min-w-0 flex-1 text-left font-normal')}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <IconTile color={cat.color} size="md" aria-hidden="true">
            {cat.icon}
          </IconTile>
          <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-body font-semibold text-[var(--text)]">
            {cat.label}
            {cat.isOrphan && (
              <span
                title="Categoría eliminada que todavía tiene movimientos"
                className={CHIP_CLASS}
              >
                sin definir
              </span>
            )}
            {cat.isIgnored && <span className={CHIP_CLASS}>ignorada</span>}
          </span>
        </div>
      </th>

      <td className={cn(TD_CLASS, 'order-5 text-center max-md:w-10')}>
        {onToggleHousehold ? (
          <button
            type="button"
            // aria-disabled, not disabled: a disabled button drops keyboard
            // focus to <body> while it saves.
            onClick={() => {
              if (!householdSaving) onToggleHousehold(cat.id)
            }}
            aria-disabled={householdSaving || undefined}
            aria-pressed={household}
            aria-label={`Hogar: ${cat.label}`}
            title={householdValueLabel(household)}
            className={cn(
              ICON_BUTTON_CLASS,
              'mx-auto aria-disabled:cursor-default aria-disabled:opacity-50',
              household
                ? 'text-[color:var(--brand-text)]'
                : 'text-[color:var(--text-muted)]'
            )}
          >
            <House
              size={15}
              fill={household ? 'currentColor' : 'none'}
              aria-hidden="true"
            />
          </button>
        ) : (
          <span className="text-[var(--text-faint)]">—</span>
        )}
      </td>

      <td
        className={cn(
          TD_CLASS,
          'order-4 flex-1 text-small text-[var(--text-muted)] md:text-body'
        )}
      >
        <span className="font-mono tabular-nums">{count}</span>
        <span className="md:hidden">
          {' '}
          {count === 1 ? 'movimiento' : 'movimientos'}
        </span>
        {cat.id === Category.Uncategorized &&
          count > 0 &&
          onNavigateToTransactions && (
            <>
              {' · '}
              <button
                type="button"
                onClick={() =>
                  onNavigateToTransactions({
                    categories: [Category.Uncategorized],
                    reviewMode: true,
                  })
                }
                className="text-small font-medium text-[color:var(--brand-text)] underline-offset-2 hover:underline"
              >
                Revisar {count}
              </button>
            </>
          )}
      </td>

      <td className={cn(TD_CLASS, 'order-2 shrink-0 text-right')}>
        {total ? (
          <div className="flex flex-col items-end gap-px">
            {onNavigateToTransactions ? (
              <button
                type="button"
                onClick={() =>
                  onNavigateToTransactions({
                    categories: [normalizeCategoryId(cat.id)],
                    type: 'debit',
                  })
                }
                aria-label={`Ver los gastos en ${cat.label}`}
                className="amt font-mono text-body font-medium tabular-nums text-[color:var(--text)] underline-offset-2 hover:underline"
              >
                {formatCurrency(total.total, homeCurrency)}
              </button>
            ) : (
              <span className="amt font-mono text-body tabular-nums text-[color:var(--text)]">
                {formatCurrency(total.total, homeCurrency)}
              </span>
            )}
            <span className="text-[12px] text-[var(--text-muted)]">
              {expenses}
            </span>
          </div>
        ) : (
          <span className="text-[var(--text-faint)]">—</span>
        )}
      </td>

      <td className={cn(TD_CLASS, 'order-6 max-md:w-[60px] md:text-right')}>
        {!cat.isOrphan && (
          <div className="flex justify-end gap-[4px]">
            <button
              type="button"
              onClick={() => onEdit(cat.id)}
              aria-label={`Editar categoría ${cat.label}`}
              className={cn(ICON_BUTTON_CLASS, 'text-[var(--text-faint)]')}
            >
              <Pencil size={13} />
            </button>
            {cat.isCustom && (
              <button
                type="button"
                onClick={() => onDelete(cat.id)}
                aria-label={`Eliminar categoría ${cat.label}`}
                className={cn(ICON_BUTTON_CLASS, 'text-[var(--neg)]')}
              >
                <Trash size={13} />
              </button>
            )}
          </div>
        )}
      </td>
    </tr>
  )
}
