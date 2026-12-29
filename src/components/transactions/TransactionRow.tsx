import { useState } from 'react'
import {
  Eye,
  EyeOff,
  Scissors,
  Slash,
  Pencil,
  Trash2,
  Undo2,
} from 'lucide-react'
import { Button } from '../ui/button'
import { Checkbox } from '../ui/checkbox'
import { IconTile } from '../ui/icon-tile'
import { CategoryBadge } from '../CategoryBadge'
import { HouseToggle } from './HouseToggle'
import { RowCategoryPicker } from './RowCategoryPicker'
import { isCategorizeShortcut } from './category-shortcut'
import {
  Category,
  canSplitTx,
  isSplitParentTx,
  isSplitChildTx,
} from '../../models'
import type { Currency, Transaction } from '../../models'
import {
  needsIgnoredFlag,
  resolveCategory,
} from '../../services/categories/category-registry'
import {
  getDisplayDescription,
  needsCategoryReview,
} from '../../utils/transaction-display'
import {
  formatCurrency,
  formatDate,
  formatSignedAmount,
} from '../../utils/formatting'
import { transactionLabel } from '../../services/merchants/merchant-key'
import {
  categorySplitLine,
  type CategorySplit,
} from '../../services/descriptions/category-splits'
import { convert } from '../../services/currency/convert'
import { countsTowardTotals } from '../../services/spending/spending-rules'
import {
  getAccountIcon,
  getAccountLabel,
  CategorySplitMarker,
  ExcludedChip,
  ReviewMarker,
  excludeToggleFor,
} from './transaction-row-parts'

export interface TransactionRowProps {
  transaction: Transaction
  selectedTransactionIds: string[]
  isBusy: boolean
  pendingTransactionIds: ReadonlySet<string>
  homeCurrency?: string
  fxRate?: number
  onToggleSelect: (id: string, checked: boolean) => void
  onEdit: (transaction: Transaction) => void
  onDelete: (transaction: Transaction) => void
  onSplit?: (transaction: Transaction) => void
  onUnsplit?: (transaction: Transaction) => void
  onToggleHousehold?: (transaction: Transaction) => void
  // "No contar" / "Contar" on this row; without it the button is not shown.
  onToggleExcluded?: (transaction: Transaction) => void
  // Picks a category from the badge (#279); without it the badge is plain.
  onCategorize?: (transaction: Transaction, categoryId: string) => void
  // Where the merchant's other rows are, when it is split across categories.
  categorySplit?: CategorySplit
}

// One transaction as a desktop table row.
export function TransactionRow({
  transaction,
  selectedTransactionIds,
  isBusy,
  pendingTransactionIds,
  homeCurrency,
  fxRate,
  onToggleSelect,
  onEdit,
  onDelete,
  onSplit,
  onUnsplit,
  onToggleHousehold,
  onToggleExcluded,
  onCategorize,
  categorySplit,
}: TransactionRowProps) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const excludeToggle = onToggleExcluded ? excludeToggleFor(transaction) : null
  const displayDescription = transactionLabel(transaction)
  // Only a rename earns the second line: an auto-cleaned bank label keeps the
  // statement text in its title instead.
  const hasFriendlyOverride =
    getDisplayDescription(transaction) !== transaction.description
  const category = resolveCategory(transaction.category)
  const isIgnored = category.isIgnored
  const showIgnoredFlag = needsIgnoredFlag(category)
  const isSplitParent = isSplitParentTx(transaction)
  // Muted when the row adds nothing to the totals.
  const muted = !countsTowardTotals(transaction)
  const isSplitChild = isSplitChildTx(transaction)
  const showConverted =
    homeCurrency && fxRate && transaction.currency !== homeCurrency
  const convertedAmount = showConverted
    ? convert(
        transaction.amount,
        transaction.currency as Currency,
        homeCurrency as Currency,
        fxRate
      )
    : null

  return (
    <tr
      onKeyDown={(e) => {
        if (
          !onCategorize ||
          pickerOpen ||
          isSplitParent ||
          pendingTransactionIds.has(transaction.id)
        ) {
          return
        }
        if (isCategorizeShortcut(e)) {
          e.preventDefault()
          setPickerOpen(true)
        }
      }}
      // Ignored and split-parent rows read as secondary through
      // muted text, not opacity, so their pills keep AA contrast.
      className={`group border-b border-border hover:bg-muted/30 transition-colors${
        muted ? ' text-muted-foreground' : ''
      }`}
    >
      <td className="px-3.5 py-1.5 align-middle">
        <Checkbox
          aria-label={`Seleccionar ${displayDescription}`}
          checked={selectedTransactionIds.includes(transaction.id)}
          onCheckedChange={(checked) =>
            onToggleSelect(transaction.id, checked === true)
          }
          disabled={isBusy}
        />
      </td>
      <td className="px-3.5 py-1.5 whitespace-nowrap">
        <div className="text-sm">{formatDate(transaction.date)}</div>
      </td>
      <td
        className="px-3.5 py-1.5"
        style={
          isSplitChild
            ? {
                borderLeft: '2px solid var(--border)',
                paddingLeft: 20,
              }
            : undefined
        }
      >
        <div className="flex items-start gap-[10px]">
          <IconTile
            aria-hidden="true"
            size="sm"
            color={category.color}
            className="mt-[1px]"
          >
            {category.icon}
          </IconTile>
          <div className="min-w-0">
            <div className="flex items-center gap-[7px]">
              <div
                className="font-medium truncate leading-snug max-w-[220px]"
                title={
                  displayDescription !== transaction.description
                    ? transaction.description
                    : undefined
                }
              >
                {displayDescription}
              </div>
              {showIgnoredFlag && (
                <span className="inline-flex shrink-0 items-center gap-[3px] rounded-[4px] bg-[var(--muted)] px-[6px] py-[1px] text-[11px] font-medium text-[color:var(--text-muted)]">
                  <Slash size={9} />
                  Ignorada
                </span>
              )}
              {transaction.excludedFromTotals && <ExcludedChip />}
              {isSplitParent && (
                <span className="inline-flex shrink-0 items-center gap-[3px] rounded-[4px] bg-[var(--muted)] px-[6px] py-[1px] text-[11px] font-medium text-[color:var(--text-muted)]">
                  <Scissors size={9} />
                  Dividida
                </span>
              )}
            </div>
            {hasFriendlyOverride && (
              <div className="text-muted-foreground truncate leading-tight text-[11px] max-w-[220px]">
                {transaction.description}
              </div>
            )}
            {(transaction.tags ?? []).length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {(transaction.tags ?? []).map((tag) => (
                  <span
                    key={`${transaction.id}-${tag}`}
                    className="inline-flex items-center rounded bg-muted px-2 py-0.5 text-xs"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </td>
      <td className="px-3.5 py-1.5">
        <div className="flex items-center gap-1.5">
          {onCategorize && !isSplitParent ? (
            <RowCategoryPicker
              transaction={transaction}
              description={displayDescription}
              variant="popover"
              open={pickerOpen}
              onOpenChange={setPickerOpen}
              pending={pendingTransactionIds.has(transaction.id)}
              onPick={(id) => onCategorize(transaction, id)}
            />
          ) : (
            <CategoryBadge
              categoryId={transaction.category || Category.Uncategorized}
              size="sm"
            />
          )}
          {categorySplit && (
            <CategorySplitMarker
              line={categorySplitLine(categorySplit, displayDescription)}
            />
          )}
          {needsCategoryReview(transaction) && <ReviewMarker />}
          {onToggleHousehold && (
            <HouseToggle
              transaction={transaction}
              description={displayDescription}
              disabled={pendingTransactionIds.has(transaction.id)}
              onToggle={onToggleHousehold}
            />
          )}
        </div>
      </td>
      <td className="px-3.5 py-1.5">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {getAccountIcon(transaction.source)}
          <span>
            {getAccountLabel(transaction.source, transaction.currency)}
          </span>
        </div>
      </td>
      <td className="px-3.5 py-1.5 text-right whitespace-nowrap">
        <div
          className={`font-mono leading-snug${
            isIgnored || transaction.excludedFromTotals ? ' line-through' : ''
          } ${
            muted
              ? 'text-[color:var(--text-muted)]'
              : transaction.type === 'credit'
                ? 'text-[color:var(--pos)]'
                : 'text-[color:var(--text)]'
          }`}
        >
          {formatSignedAmount(
            transaction.type,
            transaction.amount,
            transaction.currency as Currency
          )}
        </div>
        {convertedAmount !== null && (
          <div className="font-mono leading-tight mt-[1px] text-[11px] text-[color:var(--text-muted)]">
            {/* Separate text nodes, as before the move: "≈", " ", amount. */}
            {'≈'} {formatCurrency(convertedAmount, homeCurrency as Currency)}
          </div>
        )}
      </td>
      <td className="px-3.5 py-1.5 text-center">
        <div className="flex items-center justify-center gap-1 opacity-100 transition-opacity duration-[120ms] [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100">
          {isSplitParent && onUnsplit && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0"
              aria-label={`Restaurar ${displayDescription}`}
              disabled={pendingTransactionIds.has(transaction.id)}
              onClick={() => onUnsplit(transaction)}
              title="Restaurar (quitar división)"
            >
              <Undo2 size={14} />
            </Button>
          )}
          {canSplitTx(transaction) && onSplit && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0"
              aria-label={`Dividir ${displayDescription}`}
              disabled={pendingTransactionIds.has(transaction.id)}
              onClick={() => onSplit(transaction)}
              title="Dividir movimiento"
            >
              <Scissors size={14} />
            </Button>
          )}
          {excludeToggle && onToggleExcluded && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0"
              aria-label={`${
                excludeToggle === 'exclude' ? 'No contar' : 'Contar'
              } ${displayDescription}`}
              title={
                excludeToggle === 'exclude'
                  ? 'Dejar fuera de los totales'
                  : 'Volver a contar en los totales'
              }
              disabled={pendingTransactionIds.has(transaction.id)}
              onClick={() => onToggleExcluded(transaction)}
            >
              {excludeToggle === 'exclude' ? (
                <EyeOff size={14} />
              ) : (
                <Eye size={14} />
              )}
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0"
            aria-label={`Editar ${displayDescription}`}
            disabled={pendingTransactionIds.has(transaction.id)}
            onClick={() => onEdit(transaction)}
          >
            <Pencil size={14} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0"
            aria-label={`Eliminar ${displayDescription}`}
            disabled={pendingTransactionIds.has(transaction.id)}
            onClick={() => onDelete(transaction)}
          >
            <Trash2 size={14} />
          </Button>
        </div>
      </td>
    </tr>
  )
}
