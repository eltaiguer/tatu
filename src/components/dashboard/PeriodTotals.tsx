// Ingresos y ahorro of the period: Ingresos (opens the credit rows; says how
// much of it is still Sin categoría, #278), Gastos (plain text: the headline's
// total is the button for expenses) and Balance. Balance has no rows of its own.

import type { Currency } from '../../models'
import {
  fitMonoFontSize,
  formatCurrency,
  showsAsMoney,
} from '../../utils/formatting'
import { Card } from '../ui/card'
import { DrillTarget } from './DrillTarget'

const AMOUNT_MAX_PX = 18

// An amount that shrinks to its column instead of wrapping or spilling into
// the next one (as TotalsStrip does): the cell is the size container.
function Amount({
  text,
  className = '',
}: {
  text: string
  className?: string
}) {
  return (
    <div style={{ containerType: 'inline-size' }}>
      <div
        data-amount
        className={`font-mono whitespace-nowrap tabular-nums ${className}`}
        style={
          {
            '--amt': fitMonoFontSize(text, AMOUNT_MAX_PX),
            fontSize: 'var(--amt)',
          } as React.CSSProperties
        }
      >
        {text}
      </div>
    </div>
  )
}

export function PeriodTotals({
  income,
  incomeUncategorized,
  spend,
  net,
  periodLabel,
  currency,
  onOpenIncome,
}: {
  income: number
  incomeUncategorized: number
  spend: number
  net: number
  periodLabel: string
  currency: Currency
  onOpenIncome?: () => void
}) {
  // A sliver must not print "US$ 0,00".
  const uncategorized = showsAsMoney(incomeUncategorized)
    ? formatCurrency(incomeUncategorized, currency)
    : null
  const incomeLabel = `Ver los ingresos de ${periodLabel}`
  return (
    <Card className="p-6">
      <h3 className="m-0 mb-[14px] font-[family-name:var(--font-sans)] text-[15px] font-semibold">
        Ingresos y ahorro
      </h3>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
        <DrillTarget
          onOpen={showsAsMoney(income) ? onOpenIncome : undefined}
          label={
            uncategorized
              ? `${incomeLabel}, incluye ${uncategorized} sin categoría`
              : incomeLabel
          }
          className="px-2 py-1.5"
        >
          <div className="text-label text-muted-foreground">Ingresos</div>
          <Amount
            text={formatCurrency(income, currency)}
            className="text-[var(--pos)]"
          />
          {uncategorized && (
            <div className="text-caption text-[var(--text-faint)]">
              incluye{' '}
              <span className="font-mono tabular-nums">{uncategorized}</span>{' '}
              sin categoría
            </div>
          )}
        </DrillTarget>
        <div className="px-2 py-1.5">
          <div className="text-label text-muted-foreground">Gastos</div>
          <Amount text={formatCurrency(spend, currency)} />
        </div>
        <div className="px-2 py-1.5">
          <div className="text-label text-muted-foreground">Balance</div>
          <Amount
            text={`${net >= 0 ? '+' : '−'}${formatCurrency(Math.abs(net), currency)}`}
            className={net >= 0 ? 'text-[var(--pos)]' : 'text-[var(--neg)]'}
          />
        </div>
      </div>
    </Card>
  )
}
