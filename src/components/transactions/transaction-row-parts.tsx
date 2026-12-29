import { CreditCard, EyeOff, Wallet } from 'lucide-react'
import type { Transaction } from '../../models'
import { isSplitParentTx } from '../../models'
import { isCategoryIgnored } from '../../services/categories/category-registry'
import { ACCOUNT_SHORT_LABELS, accountOf } from '../../utils/account-display'

// What the row's "No contar" button offers: 'include' on a row the user left
// out, 'exclude' on one that counts, nothing where it would change no total
// (a split parent, whose parts count and carry it; a row its category already
// leaves out).
export function excludeToggleFor(
  tx: Transaction
): 'exclude' | 'include' | null {
  // A split parent counts through its parts: they carry the button.
  if (isSplitParentTx(tx)) return null
  if (tx.excludedFromTotals) return 'include'
  if (isCategoryIgnored(tx.category)) return null
  return 'exclude'
}

// The pill on a row the user left out of the totals ("No contar").
export function ExcludedChip() {
  return (
    <span
      className="inline-flex shrink-0 items-center gap-[3px] rounded-[4px] bg-[var(--muted)] px-[6px] py-[1px] text-[11px] font-medium text-[color:var(--text-muted)]"
      title="No cuenta en los totales"
    >
      <EyeOff size={9} aria-hidden="true" />
      No cuenta
    </span>
  )
}

export function getAccountIcon(type: string) {
  if (type === 'credit_card') return <CreditCard size={14} />
  return <Wallet size={14} />
}

// Which of the three Santander accounts a row came from. A bank account is
// identified by its currency (USD and $U are separate accounts).
export function getAccountLabel(source: string, currency: string): string {
  return ACCOUNT_SHORT_LABELS[accountOf(source, currency)]
}

// Hint on a row whose merchant is split across categories (#281): "≠" with
// the line saying where the others are. Not interactive; the line is also the
// accessible text (the glyph is hidden so it isn't read as "no es igual a").
export function CategorySplitMarker({ line }: { line: string }) {
  return (
    <span
      className="inline-flex items-center rounded-full border border-[color:var(--accent)] px-1.5 py-px text-caption font-semibold text-[color:var(--text)]"
      title={line}
    >
      <span aria-hidden="true">≠</span>
      <span className="sr-only">{line}</span>
    </span>
  )
}

// Flags a category worth a second look (none, or a low-confidence automatic
// one). The explanation is in the accessible name, not only a tooltip.
export function ReviewMarker() {
  return (
    <span
      className="inline-flex items-center rounded-full border border-[color:var(--accent)] px-1.5 py-px text-caption font-semibold text-[color:var(--text)]"
      title="Categoría sin asignar o asignada automáticamente con poca seguridad"
    >
      Revisar
      <span className="sr-only">
        : categoría sin asignar o asignada automáticamente con poca seguridad
      </span>
    </span>
  )
}
