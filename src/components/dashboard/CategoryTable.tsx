// Categorías of the period: Categoría | Hogar | Personal | total | mes típico.
// Año: the year's figures and each category's own "Mes típico"; Mes: the
// month's figures and "vs. mes típico". Every summed cell opens exactly its
// rows (total / Hogar / Personal); the mes típico is text. Below `sm` only the
// name and the total (still a button) remain, with the rest as one
// aria-hidden summary line, so the DOM keeps one set of buttons.

import { useState } from 'react'
import type { Currency, TransactionsFilter } from '../../models'
import type { Change } from '../../services/charts/spend-overview'
import type { ResumenScale } from '../../services/filters/resumen-period'
import { resolveCategory } from '../../services/categories/category-registry'
import { formatCurrency } from '../../utils/formatting'
import { IconTile } from '../ui/icon-tile'
import { SegmentedToggle } from '../ui/segmented-toggle'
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

type View = 'all' | 'hogar' | 'personal'
const VIEWS = [
  { value: 'all', label: 'Todo' },
  { value: 'hogar', label: 'Solo Hogar' },
  { value: 'personal', label: 'Solo Personal' },
] as const

const MIN = 0.005
// One grid for the header and every row: name + total below `sm` (the
// Hogar, Personal and típico cells are hidden there), five columns from it.
const GRID =
  'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 sm:grid-cols-[minmax(0,2.2fr)_repeat(3,minmax(0,1fr))_minmax(0,1.5fr)]'

export function CategoryTable({
  lines,
  scale,
  comparable,
  periodLabel,
  currency,
  onOpen,
}: {
  lines: readonly Line[]
  scale: ResumenScale
  comparable: boolean
  periodLabel: string
  currency: Currency
  // The caller adds the period.
  onOpen?: (patch: TransactionsFilter) => void
}) {
  const [view, setView] = useState<View>('all')

  let shown = [...lines]
  if (scale === 'month' && !comparable) {
    shown = shown.filter((line) => line.total >= MIN)
  }
  if (view !== 'all') {
    shown = shown
      .filter((line) => line[view] >= MIN)
      .sort((a, b) => b[view] - a[view])
  }

  const money = (value: number) => formatCurrency(value, currency)

  return (
    <div className="space-y-3">
      <SegmentedToggle
        aria-label="Categorías: ver"
        size="sm"
        options={VIEWS}
        value={view}
        onChange={setView}
      />
      <div role="table" aria-label={`Categorías de ${periodLabel}`}>
        <div
          role="row"
          className={`hidden border-b border-border pb-2 text-label text-muted-foreground sm:grid ${GRID}`}
        >
          <span role="columnheader">Categoría</span>
          <span role="columnheader" className="text-right">
            Hogar
          </span>
          <span role="columnheader" className="text-right">
            Personal
          </span>
          <span role="columnheader" className="text-right">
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
            value >= MIN ? (
              <DrillTarget
                onOpen={onOpen && (() => onOpen(patch))}
                label={label}
                className="w-auto px-1 py-0.5 text-right font-mono tabular-nums sm:ml-auto"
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
              className={`border-b border-border py-2.5 text-body ${GRID}`}
            >
              <div role="rowheader" className="flex min-w-0 items-center gap-3">
                <IconTile size="sm" color={def.color}>
                  {def.icon}
                </IconTile>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{def.label}</div>
                  <div
                    data-mobile-summary
                    aria-hidden="true"
                    className="text-caption text-muted-foreground sm:hidden"
                  >
                    {`Hogar ${money(line.hogar)} · Personal ${money(line.personal)}${
                      typicalText ? ` · típico ${typicalText}` : ''
                    }`}
                  </div>
                </div>
              </div>
              <div role="cell" className="hidden sm:block">
                {cell(
                  line.hogar,
                  {
                    category: line.category,
                    type: 'debit',
                    household: 'household',
                  },
                  `Ver los gastos del hogar en ${def.label} de ${periodLabel}`
                )}
              </div>
              <div role="cell" className="hidden sm:block">
                {cell(
                  line.personal,
                  {
                    category: line.category,
                    type: 'debit',
                    household: 'not_household',
                  },
                  `Ver los gastos personales en ${def.label} de ${periodLabel}`
                )}
              </div>
              <div role="cell">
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
                  <span className="font-mono tabular-nums">{typicalText}</span>
                ) : (
                  <span className="flex flex-col items-end gap-0.5">
                    {comparable && line.change && (
                      <Delta change={line.change} currency={currency} />
                    )}
                    <span className="font-mono tabular-nums">
                      típico {typicalText}
                    </span>
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
