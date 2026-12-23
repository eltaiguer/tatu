// Mes a mes: the 12 months of a year as stacked bars (Hogar under Personal),
// the mes típico as a dashed line, incomplete months hatched and labelled
// "parcial". Hand-drawn: each bar is a native <button> that opens its month in
// Mes, so the bar is its own keyboard equivalent. Decoration (the bars' art,
// the reference line, the letters) is aria-hidden; the button's name carries
// the numbers.

import type { Currency } from '../../models'
import type { OverviewMonth } from '../../services/charts/spend-overview'
import {
  longMonthName,
  shortMonthName,
} from '../../services/filters/period-label'
import {
  HOGAR_LABEL,
  PERSONAL_LABEL,
} from '../../services/household/household-copy'
import { formatCurrency, formatCurrencyShort } from '../../utils/formatting'
import { HOGAR_COLOR, PERSONAL_COLOR } from './part-colors'

const BAR_HEIGHT = 160
// Month letter row + "parcial" row under the bars, so the reference line can
// be placed from the bottom of the grid.
const CAPTION_PX = 34

function hatch(color: string, complete: boolean): string {
  return complete
    ? color
    : `repeating-linear-gradient(135deg, ${color} 0 4px, transparent 4px 7px)`
}

export function MonthBars({
  months,
  reference,
  referenceLabel,
  selected,
  currency,
  onPick,
}: {
  months: OverviewMonth[]
  reference: number | null
  referenceLabel: string
  selected?: string
  currency: Currency
  onPick: (month: string) => void
}) {
  const max = Math.max(1, reference ?? 0, ...months.map((m) => m.spend.total))
  const height = (value: number) =>
    Math.max(0, Math.round((value / max) * BAR_HEIGHT))
  const year = months[0]?.month.slice(0, 4) ?? ''

  return (
    <div role="group" aria-label={`Mes a mes ${year}`}>
      {reference !== null && (
        <p
          data-reference-legend
          className="m-0 mb-2 flex items-center gap-2 text-caption text-[var(--text-muted)]"
        >
          <span
            aria-hidden="true"
            className="w-6 border-t border-dashed border-[var(--text-muted)]"
          />
          <span>
            {referenceLabel}{' '}
            <span className="font-mono tabular-nums">
              {formatCurrencyShort(reference, currency)}
            </span>
          </span>
        </p>
      )}
      <div className="relative">
        {reference !== null && (
          <div
            data-reference-line
            aria-hidden="true"
            className="pointer-events-none absolute right-0 left-0 border-t border-dashed border-[var(--text-muted)]"
            style={{ bottom: CAPTION_PX + height(reference) }}
          />
        )}
        <div className="grid grid-cols-12 gap-0.5 sm:gap-2">
          {months.map((m) => {
            if (!m.inData) {
              return <div key={m.month} aria-hidden="true" />
            }
            const partial = !m.complete
            const name = `Ver ${longMonthName(m.month)} ${year}: ${formatCurrency(
              m.spend.total,
              currency
            )} · ${HOGAR_LABEL} ${formatCurrency(m.spend.hogar, currency)} · ${PERSONAL_LABEL} ${formatCurrency(
              m.spend.personal,
              currency
            )}${partial ? ' · mes incompleto' : ''}`
            const dim = selected !== undefined && selected !== m.month
            return (
              <button
                key={m.month}
                type="button"
                aria-label={name}
                title={name}
                aria-pressed={selected === undefined ? undefined : !dim}
                onClick={() => onPick(m.month)}
                className={`group flex min-h-6 w-full flex-col items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  dim ? 'opacity-45 hover:opacity-90' : ''
                }`}
              >
                <span
                  data-bar-art
                  aria-hidden="true"
                  className="flex w-full flex-col justify-end"
                  style={{ height: BAR_HEIGHT }}
                >
                  <span
                    className="mx-auto w-full max-w-[46px] rounded-t-[3px]"
                    style={{
                      height: height(m.spend.personal),
                      background: hatch(PERSONAL_COLOR, !partial),
                      border:
                        partial && m.spend.personal
                          ? `1px solid ${PERSONAL_COLOR}`
                          : undefined,
                    }}
                  />
                  <span
                    className="mx-auto w-full max-w-[46px]"
                    style={{
                      height: height(m.spend.hogar),
                      background: hatch(HOGAR_COLOR, !partial),
                      border:
                        partial && m.spend.hogar
                          ? `1px solid ${HOGAR_COLOR}`
                          : undefined,
                    }}
                  />
                </span>
                <span
                  aria-hidden="true"
                  className={`mt-[5px] h-[15px] text-caption leading-[15px] ${
                    selected === m.month
                      ? 'font-semibold text-[var(--text)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <span className="sm:hidden">
                    {longMonthName(m.month).charAt(0).toUpperCase()}
                  </span>
                  <span className="hidden sm:inline">
                    {shortMonthName(m.month)}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className="h-[14px] text-micro leading-[14px] text-[var(--text-faint)]"
                >
                  <span className="hidden sm:inline">
                    {partial ? 'parcial' : ''}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
