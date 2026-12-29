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
import type { Currency } from '../../models'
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
import type { TransactionRowProps } from './TransactionRow'
import { categorySplitLine } from '../../services/descriptions/category-splits'

// One transaction as a mobile card.
export function TransactionCard({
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
  const hasFriendlyOverride =
    getDisplayDescription(transaction) !== transaction.description
  const category = resolveCategory(transaction.category)
  const isIgnored = category.isIgnored
  const showIgnoredFlag = needsIgnoredFlag(category)
  const isSplitParentM = isSplitParentTx(transaction)
  const mutedM = !countsTowardTotals(transaction)
  const isSplitChildM = isSplitChildTx(transaction)

  return (
    <div
      onKeyDown={(e) => {
        if (
          !onCategorize ||
          pickerOpen ||
          isSplitParentM ||
          pendingTransactionIds.has(transaction.id)
        ) {
          return
        }
        if (isCategorizeShortcut(e)) {
          e.preventDefault()
          setPickerOpen(true)
        }
      }}
      // A split part is indented with a guide line on the left.
      className={`space-y-3 ${
        isSplitChildM
          ? 'border-l-[2px] border-l-[var(--border)] py-4 pr-4 pl-[20px]'
          : 'p-4'
      }${mutedM ? ' text-[color:var(--text-muted)]' : ''}`}
    >
      <div className="flex items-start justify-between gap-3">
        <Checkbox
          aria-label={`Seleccionar ${displayDescription}`}
          checked={selectedTransactionIds.includes(transaction.id)}
          onCheckedChange={(checked) =>
            onToggleSelect(transaction.id, checked === true)
          }
          disabled={isBusy}
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <div
              className="font-medium truncate"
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
            {isSplitParentM && (
              <span className="inline-flex shrink-0 items-center gap-[3px] rounded-[4px] bg-[var(--muted)] px-[6px] py-[1px] text-[11px] font-medium text-[color:var(--text-muted)]">
                <Scissors size={9} />
                Dividida
              </span>
            )}
          </div>
          {hasFriendlyOverride && (
            <div className="text-xs text-muted-foreground mb-1">
              Original: {transaction.description}
            </div>
          )}
          <div className="text-xs text-muted-foreground mb-2">
            {formatDate(transaction.date)}
          </div>
        </div>
        <div className="text-right">
          <div
            className={`font-mono${
              isIgnored || transaction.excludedFromTotals ? ' line-through' : ''
            } ${
              mutedM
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
          {homeCurrency && fxRate && transaction.currency !== homeCurrency && (
            <div className="font-mono mt-[1px] text-[11px] text-[color:var(--text-muted)]">
              ≈{' '}
              {formatCurrency(
                convert(
                  transaction.amount,
                  transaction.currency as Currency,
                  homeCurrency as Currency,
                  fxRate
                ),
                homeCurrency as Currency
              )}
            </div>
          )}
        </div>
      </div>

      {/* One row: what it is on the left, what you can do on the right. */}
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {onCategorize && !isSplitParentM ? (
            <RowCategoryPicker
              transaction={transaction}
              description={displayDescription}
              variant="sheet"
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
          {(transaction.tags ?? []).map((tag) => (
            <span
              key={`${transaction.id}-${tag}`}
              className="inline-flex items-center rounded bg-muted px-2 py-0.5 text-xs"
            >
              #{tag}
            </span>
          ))}
          <span className="text-xs text-muted-foreground flex items-center gap-1">
            {getAccountIcon(transaction.source)}
            {getAccountLabel(transaction.source, transaction.currency)}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {isSplitParentM && onUnsplit && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Restaurar ${displayDescription}`}
              disabled={pendingTransactionIds.has(transaction.id)}
              onClick={() => onUnsplit(transaction)}
            >
              <Undo2 size={16} />
            </Button>
          )}
          {canSplitTx(transaction) && onSplit && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Dividir ${displayDescription}`}
              disabled={pendingTransactionIds.has(transaction.id)}
              onClick={() => onSplit(transaction)}
            >
              <Scissors size={16} />
            </Button>
          )}
          {excludeToggle && onToggleExcluded && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={`${
                excludeToggle === 'exclude' ? 'No contar' : 'Contar'
              } ${displayDescription}`}
              disabled={pendingTransactionIds.has(transaction.id)}
              onClick={() => onToggleExcluded(transaction)}
            >
              {excludeToggle === 'exclude' ? (
                <EyeOff size={16} />
              ) : (
                <Eye size={16} />
              )}
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Editar ${displayDescription}`}
            disabled={pendingTransactionIds.has(transaction.id)}
            onClick={() => onEdit(transaction)}
          >
            <Pencil size={16} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Eliminar ${displayDescription}`}
            className="text-destructive hover:text-destructive"
            disabled={pendingTransactionIds.has(transaction.id)}
            onClick={() => onDelete(transaction)}
          >
            <Trash2 size={16} />
          </Button>
        </div>
      </div>
    </div>
  )
}
