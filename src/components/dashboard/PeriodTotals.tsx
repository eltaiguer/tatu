// Ingresos y ahorro of the period: Ingresos (opens the credit rows; says how
// much of it is still Sin categoría, #278), Gastos (plain text: the headline's
// total is the button for expenses) and Balance. Balance has no rows of its own.

import type { Currency } from '../../models'
import { formatCurrency, showsAsMoney } from '../../utils/formatting'
import { Card } from '../ui/card'
import { DrillTarget } from './DrillTarget'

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
          <div className="font-mono text-subhead whitespace-nowrap text-[var(--pos)] tabular-nums">
            {formatCurrency(income, currency)}
          </div>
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
          <div className="font-mono text-subhead whitespace-nowrap tabular-nums">
            {formatCurrency(spend, currency)}
          </div>
        </div>
        <div className="px-2 py-1.5">
          <div className="text-label text-muted-foreground">Balance</div>
          <div
            className={`font-mono text-subhead whitespace-nowrap tabular-nums ${
              net >= 0 ? 'text-[var(--pos)]' : 'text-[var(--neg)]'
            }`}
          >
            {net >= 0 ? '+' : '−'}
            {formatCurrency(Math.abs(net), currency)}
          </div>
        </div>
      </div>
    </Card>
  )
}
