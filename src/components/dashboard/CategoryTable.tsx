// Categorías of the period: Categoría | Hogar | Personal | total | mes típico.
// Año: the year's figures and each category's own "Mes típico"; Mes: the
// month's figures and "vs. mes típico". Every summed cell opens exactly its
// rows (total / Hogar / Personal); the mes típico is text. Below `xl` only the
// name and one amount (still a button) remain, with the rest as one summary
// line (text, in the accessibility tree: the hidden cells are display:none), so
// the DOM keeps one set of buttons: the total in Todo, the part's own figure in
// Solo Hogar / Solo Personal. The summary's mes típico shows only below `sm`;
// from `sm` its own column does, and the amounts in it never wrap. The view
// (Todo / Solo Hogar / Solo Personal) is the caller's: CategoriesPanel holds it
// with its toggle in the panel header. The table runs edge to edge in its
// panel, so its rows carry the panel's 24px padding.

import { useId } from 'react'
import type { Currency, TransactionsFilter } from '../../models'
import type { Change } from '../../services/charts/spend-overview'
import type { ResumenScale } from '../../services/filters/resumen-period'
import { resolveCategory } from '../../services/categories/category-registry'
import {
  HOGAR_LABEL,
  PERSONAL_LABEL,
  householdCategoryDrillLabel,
} from '../../services/household/household-copy'
import { formatCurrency, showsAsMoney } from '../../utils/formatting'
import { IconTile } from '../ui/icon-tile'
import { Delta } from './Delta'
import { DrillTarget } from './DrillTarget'

interface Line {
  category: string
  hogar: number
  personal: number
  total: number
  typical: number | null
  change?: Change | null
}

export interface CategoryTableProps {
  lines: readonly Line[]
  scale: ResumenScale
  comparable: boolean
  periodLabel: string
  currency: Currency
  view: CategoryView
  // The caller adds the period.
  onOpen?: (patch: TransactionsFilter) => void
}

export type CategoryView = 'all' | 'hogar' | 'personal'

// One grid for the header and every row: name + one amount below `sm` (the
// total, or the part in Solo Hogar / Solo Personal; the other cells are
// hidden there); from `sm` one amount (same rule) and the mes típico; five
// columns from `xl`: with seven-digit amounts (`$U 1.234.567,89`) there is no
// room for them at 1024.
const GRID =
  'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,9.5rem)] xl:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))_minmax(0,1.1fr)]'

export function CategoryTable({
  lines,
  scale,
  comparable,
  periodLabel,
  currency,
  view,
  onOpen,
}: CategoryTableProps) {
  let shown = [...lines]
  if (scale === 'month' && !comparable) {
    shown = shown.filter((line) => showsAsMoney(line.total))
  }
  if (view !== 'all') {
    shown = shown
      .filter((line) => showsAsMoney(line[view]))
      .sort((a, b) => b[view] - a[view])
  }

  const id = useId()
  const money = (value: number) => formatCurrency(value, currency)
  // Below `sm` exactly one amount shows: the total in Todo, the chosen part's
  // in Solo Hogar / Solo Personal. All of them show only from `xl`.
  const cellClass = (onPhone: boolean) =>
    onPhone ? 'sm:block' : 'hidden xl:block'

  return (
    <div role="table" aria-label={`Categorías de ${periodLabel}`}>
      <div
        role="row"
        className={`hidden border-b border-border px-6 pt-3 pb-2 text-label text-muted-foreground sm:grid ${GRID}`}
      >
        <span role="columnheader">Categoría</span>
        <span
          role="columnheader"
          className={`text-right ${cellClass(view === 'hogar')}`}
        >
          {HOGAR_LABEL}
        </span>
        <span
          role="columnheader"
          className={`text-right ${cellClass(view === 'personal')}`}
        >
          {PERSONAL_LABEL}
        </span>
        <span
          role="columnheader"
          className={`text-right ${cellClass(view === 'all')}`}
        >
          {scale === 'year' ? 'En el año' : 'Total'}
        </span>
        <span role="columnheader" className="text-right">
          {scale === 'year' ? 'Mes típico' : 'vs. mes típico'}
        </span>
      </div>
      {shown.map((line) => {
        const def = resolveCategory(line.category)
        const cell = (
          value: number,
          patch: TransactionsFilter,
          label: string
        ) =>
          showsAsMoney(value) ? (
            <DrillTarget
              onOpen={onOpen && (() => onOpen(patch))}
              label={label}
              className="-mr-1 w-auto px-1 py-0.5 text-right font-mono whitespace-nowrap tabular-nums sm:ml-auto"
            >
              {money(value)}
            </DrillTarget>
          ) : (
            <span className="block text-right font-mono text-muted-foreground tabular-nums">
              –
            </span>
          )
        const typicalText = line.typical === null ? null : money(line.typical)
        return (
          <div
            key={line.category}
            role="row"
            className={`border-b border-border px-6 py-2.5 text-body last:border-b-0 ${GRID}`}
          >
            <div
              role="rowheader"
              aria-labelledby={`${id}-${line.category}`}
              className="flex min-w-0 items-center gap-3"
            >
              <IconTile size="sm" color={def.color}>
                {def.icon}
              </IconTile>
              <div className="min-w-0 flex-1">
                <div
                  id={`${id}-${line.category}`}
                  className="truncate font-medium"
                >
                  {def.label}
                </div>
                <div
                  data-mobile-summary
                  className="text-caption text-muted-foreground xl:hidden"
                >
                  {`${HOGAR_LABEL} ${money(line.hogar)} · ${PERSONAL_LABEL} ${money(line.personal)}`}
                  {typicalText && (
                    <span data-summary-typical className="sm:hidden">
                      {` · típico ${typicalText}`}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div role="cell" className={cellClass(view === 'hogar')}>
              {cell(
                line.hogar,
                {
                  category: line.category,
                  type: 'debit',
                  household: 'household',
                },
                householdCategoryDrillLabel('hogar', def.label, periodLabel)
              )}
            </div>
            <div role="cell" className={cellClass(view === 'personal')}>
              {cell(
                line.personal,
                {
                  category: line.category,
                  type: 'debit',
                  household: 'not_household',
                },
                householdCategoryDrillLabel('personal', def.label, periodLabel)
              )}
            </div>
            <div role="cell" className={cellClass(view === 'all')}>
              {cell(
                line.total,
                { category: line.category, type: 'debit' },
                `Ver los gastos en ${def.label} de ${periodLabel}`
              )}
            </div>
            <div
              role="cell"
              data-typical-cell
              className="hidden text-right text-small text-muted-foreground sm:block"
            >
              {typicalText === null ? (
                '—'
              ) : scale === 'year' ? (
                <span className="font-mono whitespace-nowrap tabular-nums">
                  {typicalText}
                </span>
              ) : (
                <span className="flex flex-col items-end gap-0.5">
                  {comparable && line.change && (
                    <Delta change={line.change} currency={currency} />
                  )}
                  <span>
                    típico{' '}
                    <span className="font-mono whitespace-nowrap tabular-nums">
                      {typicalText}
                    </span>
                  </span>
                </span>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
