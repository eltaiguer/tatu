// A change against the mes típico: "▲ 12% +US$ 40", "▼ …" or "≈ como siempre".
// Never a button: a change has no rows of its own. Up is bad for spend, so up
// reads as --neg and down as --pos.

import type { Currency } from '../../models'
import type { Change } from '../../services/charts/spend-overview'
import { formatCurrencyShort } from '../../utils/formatting'

function percentText(pct: number): string {
  const whole = Math.abs(pct) * 100
  return whole < 1 ? '<1%' : `${Math.round(whole)}%`
}

export function Delta({
  change,
  currency,
}: {
  change: Change
  currency: Currency
}) {
  if (change.steady) {
    return <span className="text-[var(--text-muted)]">≈ como siempre</span>
  }
  const up = change.delta > 0
  return (
    <span className={up ? 'text-[var(--neg)]' : 'text-[var(--pos)]'}>
      {up ? '▲' : '▼'}
      {change.pct !== null && ` ${percentText(change.pct)}`}{' '}
      <span className="font-mono text-[0.92em] tabular-nums">
        {up ? '+' : '−'}
        {formatCurrencyShort(Math.abs(change.delta), currency)}
      </span>
    </span>
  )
}
