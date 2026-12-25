import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ListChecks } from 'lucide-react'
import type { Currency, Transaction } from '../../models'
import { resolveCategory } from '../../services/categories/category-registry'
import { transactionLabel } from '../../services/merchants/merchant-key'
import {
  buildReviewQueue,
  reviewSuggestion,
  toHome,
} from '../../services/review/review-queue'
import { ACCOUNT_LABELS, accountOf } from '../../utils/account-display'
import {
  formatCurrency,
  formatDate,
  formatSignedAmount,
} from '../../utils/formatting'
import { needsCategoryReview } from '../../utils/transaction-display'
import { CategoryPicker } from '../CategoryPicker'
import { Button } from '../ui/button'
import { PageHeader } from '../ui/page-header'
import { PANEL_CHROME_CLASS } from '../ui/panel'
import { isPlainShortcut } from './category-shortcut'
import type { ReviewPick, useCategoryWrites } from './useCategoryWrites'

type ReviewWrites = Pick<ReturnType<typeof useCategoryWrites>, 'pickForReview'>

export interface ReviewModeProps {
  // The A revisar rows the view lists: the queue is taken from them once.
  rows: Transaction[]
  // All of the user's rows, live: a row is looked up here by id.
  transactions: Transaction[]
  homeCurrency: string
  fxRate: number
  writes: ReviewWrites
  // Rows with a write in flight (a toast's Reintentar counts).
  pending: ReadonlySet<string>
  onLeave: () => void
  onGoToOverview?: () => void
}

/** The table's way into the mode (over the A revisar rows). */
// "US$ 110,00 ahora tiene categoría" for spend alone; credits get their own
// figure so the expense one equals the nudge's amount.
function categorizedLine(
  expense: number,
  income: number,
  home: Currency
): string {
  if (income <= 0) {
    return `${formatCurrency(expense, home)} ahora tiene categoría`
  }
  if (expense <= 0) {
    return `${formatCurrency(income, home)} en ingresos ahora tienen categoría`
  }
  return `${formatCurrency(expense, home)} en gastos y ${formatCurrency(income, home)} en ingresos ahora tienen categoría`
}

export function ReviewModeButton({
  onClick,
  autoFocus,
}: {
  onClick: () => void
  autoFocus?: boolean
}) {
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={onClick}
      autoFocus={autoFocus}
      className="mt-2 gap-[6px]"
    >
      <ListChecks size={15} aria-hidden />
      Revisar uno por uno
    </Button>
  )
}

interface LastPick extends ReviewPick {
  row: Transaction
  category: string
}

/**
 * The review mode (#280): the A revisar rows one at a time, biggest first,
 * with the category picker open. The queue is a snapshot taken on mount; a row
 * is done when the live store says it needs no review (or it is skipped), so
 * the mode never keeps its own idea of what was written.
 */
export function ReviewMode({
  rows,
  transactions,
  homeCurrency,
  fxRate,
  writes,
  pending,
  onLeave,
  onGoToOverview,
}: ReviewModeProps) {
  const home = homeCurrency as Currency
  const [queue] = useState(() => buildReviewQueue(rows, home, fxRate))
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(() => new Set())
  const [working, setWorking] = useState(false)
  const [lastPick, setLastPick] = useState<LastPick | null>(null)
  const [focusTick, setFocusTick] = useState(0)
  const workingRef = useRef(false)
  // The newest pick started: an older Reintentar landing late must not
  // replace its strip.
  const pickSeq = useRef(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)

  const byId = useMemo(
    () => new Map(transactions.map((tx) => [tx.id, tx])),
    [transactions]
  )
  const isResolved = (id: string) => {
    const live = byId.get(id)
    return !live || !needsCategoryReview(live) || skipped.has(id)
  }
  const handled = queue.filter(isResolved).length
  const currentId = queue.find((id) => !isResolved(id))
  const current = currentId ? byId.get(currentId) : undefined
  const busy = working || (currentId !== undefined && pending.has(currentId))

  const suggested = useMemo(
    () => (current ? reviewSuggestion(current, transactions) : null),
    [current, transactions]
  )

  // Desktop keeps the search box (typing finds another category; the
  // suggestion is highlighted and Enter picks it). Touch focuses an option so
  // the keyboard does not cover the list.
  function focusPicker() {
    const root = rootRef.current
    if (!root) return
    const coarse = window.matchMedia?.('(pointer: coarse)').matches
    const target = coarse
      ? (root.querySelector<HTMLElement>('[data-suggested]') ??
        root.querySelector<HTMLElement>('[data-category-option]'))
      : root.querySelector<HTMLElement>('input[aria-label="Buscar categoría"]')
    target?.focus()
  }

  // Every row (and every strip that closes) starts with the picker focused:
  // the option that was focused is gone. Done: the heading.
  useEffect(() => {
    if (currentId) focusPicker()
    else titleRef.current?.focus()
  }, [currentId, focusTick])

  function skip() {
    if (!currentId || busy) return
    setLastPick(null)
    setSkipped((previous) => new Set(previous).add(currentId))
  }

  async function pick(category: string) {
    if (!current || busy || workingRef.current) return
    workingRef.current = true
    setWorking(true)
    setLastPick(null)
    const mine = ++pickSeq.current
    try {
      await writes.pickForReview(current, category, (result) => {
        if (mine === pickSeq.current) {
          setLastPick({ ...result, row: current, category })
        }
      })
    } finally {
      workingRef.current = false
      setWorking(false)
    }
  }

  async function runOffer(action: () => Promise<unknown>) {
    workingRef.current = true
    setWorking(true)
    try {
      return await action()
    } finally {
      workingRef.current = false
      setWorking(false)
    }
  }

  async function applyToSimilar() {
    const apply = lastPick?.apply
    if (!apply || busy || workingRef.current) return
    // Its Deshacer would be stale once the rule is written.
    setLastPick(null)
    await runOffer(apply)
    setFocusTick((tick) => tick + 1)
  }

  async function undoLast() {
    const undo = lastPick?.undo
    if (!undo || busy || workingRef.current) return
    // A stale or failed undo has said so (toast): the strip is spent too.
    await runOffer(undo)
    setLastPick(null)
  }

  // s and Escape work from the review or from the page body (focus drops
  // there when the focused option unmounts), never from the sidebar, a
  // dialog or a toast.
  const keys = useRef({ skip, onLeave })
  keys.current = { skip, onLeave }
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.repeat) return
      const target = e.target
      const inScope =
        target === document.body ||
        (target instanceof Node && !!rootRef.current?.contains(target))
      if (!inScope) return
      if (e.key === 'Escape') {
        e.preventDefault()
        keys.current.onLeave()
      } else if (isPlainShortcut(e, 's')) {
        e.preventDefault()
        keys.current.skip()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  const skippedLeft = queue.filter((id) => {
    const live = byId.get(id)
    return !!live && skipped.has(id) && needsCategoryReview(live)
  }).length
  // Money that now has a category: the queue's rows, full precision, expenses
  // and credits apart (the queue holds both; the nudge's amount is spend).
  const categorized = queue.reduce(
    (sum, id) => {
      const live = byId.get(id)
      if (!live || needsCategoryReview(live)) return sum
      const amount = toHome(live, home, fxRate)
      return live.type === 'credit'
        ? { ...sum, income: sum.income + amount }
        : { ...sum, expense: sum.expense + amount }
    },
    { expense: 0, income: 0 }
  )

  return (
    <div
      ref={rootRef}
      className="space-y-4"
      onKeyDownCapture={(e) => {
        // Focus lands on the next row's suggestion: a held Enter must not
        // chain-pick rows.
        if (e.key === 'Enter' && e.repeat) e.preventDefault()
      }}
    >
      <PageHeader title="Revisar movimientos" />
      <section
        aria-labelledby="review-title"
        className={`mx-auto max-w-xl ${PANEL_CHROME_CLASS}`}
      >
        {current ? (
          <>
            <div className="border-b border-[var(--border)]">
              <p className="m-0 px-6 py-4 text-sm text-muted-foreground">
                {/* Only the progress is announced, not the fixed suffix. */}
                <span aria-live="polite" className="tabular-nums">
                  {`${handled + 1} de ${queue.length}`}
                </span>
                {' · los más grandes primero'}
              </p>
              <div aria-hidden className="h-1 bg-muted">
                <div
                  className="h-full bg-primary"
                  style={{ width: `${(handled / queue.length) * 100}%` }}
                />
              </div>
            </div>
            <div className="space-y-4 px-6 py-4">
              {lastPick && (
                <div
                  role="status"
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-muted px-3 py-2 text-sm"
                >
                  <span className="flex items-center gap-1.5">
                    <Check size={14} aria-hidden />
                    {resolveCategory(lastPick.category).label} en{' '}
                    {transactionLabel(lastPick.row)}
                  </span>
                  {lastPick.apply && (
                    <Button
                      variant="link"
                      size="sm"
                      className="h-auto p-0"
                      disabled={busy}
                      onClick={() => void applyToSimilar()}
                    >
                      {lastPick.others === 1
                        ? 'Aplicar al otro similar'
                        : `Aplicar a los ${lastPick.others} similares`}
                    </Button>
                  )}
                  {lastPick.undo && (
                    <Button
                      variant="link"
                      size="sm"
                      className="h-auto p-0"
                      disabled={busy}
                      onClick={() => void undoLast()}
                    >
                      Deshacer
                    </Button>
                  )}
                </div>
              )}
              <CurrentRow row={current} home={home} fxRate={fxRate} />
              <div
                role="group"
                aria-label="Elegir categoría"
                aria-busy={busy}
                className={busy ? 'pointer-events-none opacity-60' : undefined}
              >
                <CategoryPicker
                  key={current.id}
                  suggested={suggested}
                  enterPicksSuggested
                  touch={!!window.matchMedia?.('(pointer: coarse)').matches}
                  onPick={(category) => void pick(category)}
                />
              </div>
              <p className="hidden text-xs text-muted-foreground md:block">
                Enter elige · s salta · Esc sale
              </p>
            </div>
            <div
              data-slot="review-footer"
              className="flex items-center justify-between border-t border-[var(--border)] px-6 py-4"
            >
              <Button
                variant="outline"
                size="sm"
                onClick={onLeave}
                aria-keyshortcuts="Escape"
              >
                Salir
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={skip}
                aria-keyshortcuts="s"
              >
                Saltar
              </Button>
            </div>
          </>
        ) : (
          <Done
            titleRef={titleRef}
            empty={queue.length === 0}
            skipped={skippedLeft}
            categorized={categorized}
            home={home}
            onReviewSkipped={() => setSkipped(new Set())}
            onGoToOverview={onGoToOverview}
            onLeave={onLeave}
          />
        )}
      </section>
    </div>
  )
}

function CurrentRow({
  row,
  home,
  fxRate,
}: {
  row: Transaction
  home: Currency
  fxRate: number
}) {
  const label = transactionLabel(row)
  const currency = row.currency as Currency
  return (
    <div className="space-y-1">
      <h2
        id="review-title"
        className="font-display text-xl font-semibold break-words"
      >
        {label}
      </h2>
      {label !== row.description && (
        <p className="text-xs text-muted-foreground break-words">
          Original: {row.description}
        </p>
      )}
      <p className="font-mono text-2xl tabular-nums">
        {formatSignedAmount(row.type, row.amount, currency)}
      </p>
      {currency !== home && (
        <p className="font-mono text-sm text-muted-foreground tabular-nums">
          ≈ {formatCurrency(toHome(row, home, fxRate), home)}
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        {ACCOUNT_LABELS[accountOf(row.source, row.currency)]} ·{' '}
        {formatDate(row.date)}
      </p>
    </div>
  )
}

function Done({
  titleRef,
  empty,
  skipped,
  categorized,
  home,
  onReviewSkipped,
  onGoToOverview,
  onLeave,
}: {
  titleRef: React.RefObject<HTMLHeadingElement>
  empty: boolean
  skipped: number
  categorized: { expense: number; income: number }
  home: Currency
  onReviewSkipped: () => void
  onGoToOverview?: () => void
  onLeave: () => void
}) {
  const title = empty
    ? 'Nada para revisar'
    : skipped > 0
      ? 'Revisión terminada'
      : 'Todo categorizado'
  return (
    <>
      <div className="space-y-3 px-6 py-4">
        <h2
          id="review-title"
          ref={titleRef}
          tabIndex={-1}
          className="font-display text-xl font-semibold outline-none"
        >
          {title}
        </h2>
        {empty && (
          <p className="text-sm text-muted-foreground">
            No quedan movimientos sin categoría ni con poca seguridad en esta
            lista.
          </p>
        )}
        {skipped > 0 && (
          <p className="text-sm text-muted-foreground">
            {skipped === 1
              ? 'Saltaste 1 · sigue en la lista'
              : `Saltaste ${skipped} · siguen en la lista`}
          </p>
        )}
        {!empty && categorized.expense + categorized.income > 0 && (
          <p className="font-mono text-sm tabular-nums">
            {categorizedLine(categorized.expense, categorized.income, home)}
          </p>
        )}
      </div>
      <div
        data-slot="review-footer"
        className="flex flex-wrap justify-end gap-2 border-t border-[var(--border)] px-6 py-4"
      >
        {skipped > 0 && (
          <Button size="sm" onClick={onReviewSkipped}>
            Revisar las salteadas
          </Button>
        )}
        {onGoToOverview && (
          <Button variant="outline" size="sm" onClick={onGoToOverview}>
            Ver Resumen
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={onLeave}>
          Volver a la lista
        </Button>
      </div>
    </>
  )
}
