// The page's one headline. Año: the mes típico (the median of the year's
// complete months) with the year total, the clickable figure. Mes: the month
// total (clickable) against its mes típico. A median is text, never a button:
// it has no rows of its own.

import type { Currency } from '../../models'
import type { Change } from '../../services/charts/spend-overview'
import type { ResumenScale } from '../../services/filters/resumen-period'
import { formatCurrency, showsAsMoney } from '../../utils/formatting'
import { Delta } from './Delta'
import { DrillTarget } from './DrillTarget'

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

export function PeriodHeadline({
  scale,
  periodLabel,
  total,
  typical,
  typicalMonths,
  change,
  monthState,
  currency,
  onOpenTotal,
}: {
  scale: ResumenScale
  periodLabel: string
  total: number
  typical: number | null
  typicalMonths: number
  // Only when the month is comparable; always null in Año.
  change: Change | null
  // Null in Año.
  monthState: 'complete' | 'inProgress' | 'incomplete' | null
  currency: Currency
  onOpenTotal?: () => void
}) {
  const open = showsAsMoney(total) ? onOpenTotal : undefined
  const totalLabel = `Ver todos los gastos de ${periodLabel}`
  const totalText = formatCurrency(total, currency)

  if (scale === 'year' && typical !== null) {
    return (
      <section className="space-y-1.5">
        <h2 className="m-0 font-display text-heading-lg font-semibold">
          Tu mes típico en {periodLabel}
        </h2>
        <div className="font-mono text-[34px] leading-tight font-semibold tabular-nums">
          {formatCurrency(typical, currency)}
        </div>
        <p className="m-0 text-small text-muted-foreground">
          Mediana de {typicalMonths}{' '}
          {plural(typicalMonths, 'mes completo', 'meses completos')}
        </p>
        <DrillTarget
          onOpen={open}
          label={totalLabel}
          className="w-auto px-1 py-0.5 text-body"
        >
          <span className="font-mono font-semibold tabular-nums">
            {totalText}
          </span>{' '}
          en {periodLabel}
        </DrillTarget>
      </section>
    )
  }

  if (scale === 'year') {
    return (
      <section className="space-y-1.5">
        <h2 className="m-0 font-display text-heading-lg font-semibold">
          Tus gastos en {periodLabel}
        </h2>
        <DrillTarget
          onOpen={open}
          label={totalLabel}
          className="w-auto px-1 py-0.5 font-mono text-[34px] leading-tight font-semibold tabular-nums"
        >
          {totalText}
        </DrillTarget>
        <p className="m-0 text-small text-muted-foreground">
          Todavía no hay meses completos en {periodLabel}: sin mes típico
        </p>
      </section>
    )
  }

  return (
    <section className="space-y-1.5">
      <h2 className="m-0 font-display text-heading-lg font-semibold">
        Tus gastos en {periodLabel}
      </h2>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="inline-flex items-baseline">
          <DrillTarget
            onOpen={open}
            label={totalLabel}
            className="w-auto px-1 py-0.5 font-mono text-[34px] leading-tight font-semibold tabular-nums"
          >
            {totalText}
          </DrillTarget>
          {monthState === 'inProgress' && (
            <span className="ml-2 text-body text-muted-foreground">
              hasta ahora
            </span>
          )}
          {monthState === 'incomplete' && (
            <span className="ml-2 text-body text-muted-foreground">
              · incompleto
            </span>
          )}
        </span>
        {change && (
          <span className="text-body">
            <Delta change={change} currency={currency} />
          </span>
        )}
      </div>
      <p className="m-0 text-small text-muted-foreground">
        {typical !== null
          ? `Mes típico: ${formatCurrency(typical, currency)} (mediana de ${typicalMonths} ${plural(
              typicalMonths,
              'mes completo anterior',
              'meses completos anteriores'
            )})`
          : `Todavía no hay meses completos antes de ${periodLabel} para comparar`}
      </p>
    </section>
  )
}
