// The period's figures as one stat strip (ADR-0008): Gasto, the mes típico (in
// Año), Hogar | Personal side by side, Ingresos and Balance, with the share
// bar under the tiles. Hogar and Personal are two parts of one whole, not a
// mode: shares and the bar come from the period's totals; the mes típico of
// each is its own median (they do not add up, and the page says so). Only
// summed figures open rows — a median is text, never a button.

import type { ReactNode } from 'react'
import type { Currency, TransactionsFilter } from '../../models'
import type {
  Change,
  PartSpend,
  TypicalSpend,
} from '../../services/charts/spend-overview'
import type { ResumenScale } from '../../services/filters/resumen-period'
import {
  HOGAR_LABEL,
  PERSONAL_DEFINITION,
  PERSONAL_LABEL,
  householdDrillLabel,
  householdShares,
  personalUncategorizedDrillLabel,
} from '../../services/household/household-copy'
import {
  fitMonoFontSize,
  formatCurrency,
  showsAsMoney,
} from '../../utils/formatting'
import { StatStrip, StatTile } from '../ui/stat-strip'
import { Delta } from './Delta'
import { DrillTarget } from './DrillTarget'
import { HOGAR_COLOR, PERSONAL_COLOR } from './part-colors'

const FIGURE_MAX_PX = 26

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

// A figure that shrinks to its tile instead of wrapping or spilling into the
// next one: the wrapper is the size container, `fit` is one size for the whole
// strip (from its longest text) so the figures read alike.
function Figure({
  text,
  fit,
  className = '',
  onOpen,
  label,
  note,
}: {
  text: string
  fit: string
  className?: string
  onOpen?: () => void
  label?: string
  // A quiet line inside the button (Ingresos' "incluye … sin categoría").
  note?: ReactNode
}) {
  const amount = (
    <span
      data-amount
      className={`font-mono font-semibold whitespace-nowrap tabular-nums ${className}`}
      style={{ '--amt': fit, fontSize: 'var(--amt)' } as React.CSSProperties}
    >
      {text}
    </span>
  )
  const content = (
    <>
      {amount}
      {note}
    </>
  )
  return (
    <div style={{ containerType: 'inline-size' }}>
      {label ? (
        <DrillTarget
          onOpen={onOpen}
          label={label}
          className="w-auto px-1 py-0.5"
        >
          {content}
        </DrillTarget>
      ) : (
        <div className="px-1 py-0.5">{content}</div>
      )}
    </div>
  )
}

type Part = 'hogar' | 'personal'

export function ResumenStats({
  scale,
  periodLabel,
  currency,
  spend,
  typical,
  change,
  monthState,
  income,
  incomeUncategorized,
  net,
  onOpen,
  noHouseholdEver,
  onNavigateToCategories,
}: {
  scale: ResumenScale
  periodLabel: string
  currency: Currency
  spend: PartSpend
  // The mes típico; null before any complete month.
  typical: TypicalSpend | null
  // Only when the month is comparable; always null in Año.
  change: { total: Change; hogar: Change; personal: Change } | null
  // Null in Año.
  monthState: 'complete' | 'inProgress' | 'incomplete' | null
  income: number
  incomeUncategorized: number
  net: number
  // The caller adds the period.
  onOpen?: (patch: TransactionsFilter) => void
  noHouseholdEver: boolean
  onNavigateToCategories?: () => void
}) {
  const money = (value: number) => formatCurrency(value, currency)
  const opener = (patch: TransactionsFilter, value: number) =>
    onOpen && showsAsMoney(value) ? () => onOpen(patch) : undefined
  const shares = householdShares(spend.hogar, spend.total)
  const typicalMonths = typical?.months.length ?? 0
  const showMedianFirst = scale === 'year' && typical !== null

  // A sliver must not print "US$ 0,00".
  const incomeNote = showsAsMoney(incomeUncategorized)
    ? money(incomeUncategorized)
    : null
  const incomeLabel = `Ver los ingresos de ${periodLabel}`
  const netText = `${net >= 0 ? '+' : '−'}${money(Math.abs(net))}`

  // One size for the strip, from its longest figure.
  const texts = [
    money(spend.total),
    money(spend.hogar),
    money(spend.personal),
    money(income),
    netText,
    ...(typical
      ? [money(typical.total), money(typical.hogar), money(typical.personal)]
      : []),
  ]
  const fit = fitMonoFontSize(
    texts.reduce((a, b) => (b.length > a.length ? b : a)),
    FIGURE_MAX_PX
  )

  const patchOf = (part: Part): TransactionsFilter => ({
    type: 'debit',
    household: part === 'hogar' ? 'household' : 'not_household',
  })

  const partTile = (part: Part, name: string, color: string) => {
    const value = spend[part]
    const drillLabel = householdDrillLabel(part, periodLabel)
    const open = opener(patchOf(part), value)
    const shareLine = shares && <div>{shares[part]} del gasto</div>
    const personalExtras = part === 'personal' && (
      <>
        <div>{PERSONAL_DEFINITION}</div>
      </>
    )
    const uncategorized = part === 'personal' &&
      showsAsMoney(spend.personalUncategorized) && (
        <DrillTarget
          onOpen={opener(
            {
              categories: ['uncategorized'],
              type: 'debit',
              household: 'not_household',
            },
            spend.personalUncategorized
          )}
          label={personalUncategorizedDrillLabel(periodLabel)}
          className="w-auto px-1 py-0.5 text-small text-[var(--text-faint)]"
        >
          incluye{' '}
          <span className="font-mono tabular-nums">
            {money(spend.personalUncategorized)}
          </span>{' '}
          sin categoría
        </DrillTarget>
      )
    const hogarHint = part === 'hogar' && noHouseholdEver && (
      <div className="flex flex-wrap items-center gap-x-3">
        <span>Elegí en Categorías cuáles son del hogar</span>
        {onNavigateToCategories && (
          <button
            type="button"
            onClick={onNavigateToCategories}
            className="font-semibold text-[var(--brand)] hover:underline"
          >
            Ir a Categorías
          </button>
        )}
      </div>
    )

    if (showMedianFirst) {
      return (
        <StatTile
          label={name}
          swatch={color}
          figure={<Figure text={money(typical[part])} fit={fit} />}
          sub={
            <>
              {personalExtras}
              <div>mes típico</div>
              {shareLine}
              <DrillTarget
                onOpen={open}
                label={drillLabel}
                className="w-auto px-1 py-0.5 text-small text-muted-foreground"
              >
                <span className="font-mono tabular-nums">{money(value)}</span>{' '}
                en {periodLabel}
              </DrillTarget>
              {uncategorized}
              {hogarHint}
            </>
          }
        />
      )
    }
    return (
      <StatTile
        label={name}
        swatch={color}
        figure={
          <Figure
            text={money(value)}
            fit={fit}
            onOpen={open}
            label={drillLabel}
          />
        }
        sub={
          <>
            {personalExtras}
            {scale === 'month' && typical !== null && (
              <div className="flex flex-wrap items-center gap-x-3">
                <span>
                  mes típico{' '}
                  <span className="font-mono tabular-nums">
                    {money(typical[part])}
                  </span>
                </span>
                {change && <Delta change={change[part]} currency={currency} />}
              </div>
            )}
            {shareLine}
            {uncategorized}
            {hogarHint}
          </>
        }
      />
    )
  }

  const totalLabel = `Ver todos los gastos de ${periodLabel}`
  const totalOpen = opener({ type: 'debit' }, spend.total)

  const spendTile =
    scale === 'year' ? (
      <StatTile
        label={`Gasto de ${periodLabel}`}
        figure={
          <Figure
            text={money(spend.total)}
            fit={fit}
            onOpen={totalOpen}
            label={totalLabel}
          />
        }
      />
    ) : (
      <StatTile
        label={`Gasto de ${periodLabel}`}
        figure={
          <Figure
            text={money(spend.total)}
            fit={fit}
            onOpen={totalOpen}
            label={totalLabel}
          />
        }
        sub={
          <>
            {monthState === 'inProgress' && <div>hasta ahora</div>}
            {monthState === 'incomplete' && <div>incompleto</div>}
            {change && (
              <div>
                <Delta change={change.total} currency={currency} />
              </div>
            )}
            <div>
              {typical !== null
                ? `Mes típico: ${money(typical.total)} (mediana de ${typicalMonths} ${plural(
                    typicalMonths,
                    'mes completo anterior',
                    'meses completos anteriores'
                  )})`
                : `Todavía no hay meses completos antes de ${periodLabel} para comparar`}
            </div>
          </>
        }
      />
    )

  const typicalTile = scale === 'year' && (
    <StatTile
      label="Mes típico"
      figure={
        typical ? (
          <Figure text={money(typical.total)} fit={fit} />
        ) : (
          <Figure text="—" fit={fit} className="text-muted-foreground" />
        )
      }
      sub={
        typical ? (
          <div>
            Mediana de {typicalMonths}{' '}
            {plural(typicalMonths, 'mes completo', 'meses completos')}
          </div>
        ) : (
          <div>
            Todavía no hay meses completos en {periodLabel}: sin mes típico
          </div>
        )
      }
    />
  )

  const bar = showsAsMoney(spend.total) && (
    <div
      data-proportion-bar
      aria-hidden="true"
      className="flex h-[8px] overflow-hidden rounded-full bg-[var(--surface-2)]"
    >
      <span
        style={{
          width: `${(spend.hogar / (spend.total || 1)) * 100}%`,
          background: HOGAR_COLOR,
        }}
      />
      <span
        style={{
          width: `${(spend.personal / (spend.total || 1)) * 100}%`,
          background: PERSONAL_COLOR,
        }}
      />
    </div>
  )
  const footer = (bar || showMedianFirst) && (
    <div className="space-y-3">
      {bar}
      {showMedianFirst && (
        <p className="m-0 text-small text-[var(--text-faint)]">
          Cada mes típico es la mediana de sus propios meses: no se suman.
        </p>
      )}
    </div>
  )

  return (
    <StatStrip label={`Resumen de ${periodLabel}`} footer={footer || undefined}>
      {spendTile}
      {typicalTile}
      {partTile('hogar', HOGAR_LABEL, HOGAR_COLOR)}
      {partTile('personal', PERSONAL_LABEL, PERSONAL_COLOR)}
      <StatTile
        label="Ingresos"
        figure={
          <Figure
            text={money(income)}
            fit={fit}
            className="text-[var(--pos)]"
            onOpen={
              showsAsMoney(income) && onOpen
                ? () => onOpen({ type: 'credit' })
                : undefined
            }
            label={
              incomeNote
                ? `${incomeLabel}, incluye ${incomeNote} sin categoría`
                : incomeLabel
            }
            note={
              incomeNote && (
                <span className="block text-caption font-normal text-[var(--text-faint)]">
                  incluye{' '}
                  <span className="font-mono tabular-nums">{incomeNote}</span>{' '}
                  sin categoría
                </span>
              )
            }
          />
        }
      />
      <StatTile
        label="Balance"
        figure={
          <Figure
            text={netText}
            fit={fit}
            className={net >= 0 ? 'text-[var(--pos)]' : 'text-[var(--neg)]'}
          />
        }
      />
    </StatStrip>
  )
}
