// Hogar | Personal side by side: two parts of one whole, not a mode. Shares
// and the bar come from the period's totals; the mes típico of each part is
// its own median (they do not add up, and the page says so). Only summed
// figures open rows.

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
import { formatCurrency, showsAsMoney } from '../../utils/formatting'
import { Delta } from './Delta'
import { DrillTarget } from './DrillTarget'
import { HOGAR_COLOR, PERSONAL_COLOR } from './part-colors'

type Part = 'hogar' | 'personal'

export function PartsRow({
  spend,
  typical,
  change,
  scale,
  periodLabel,
  currency,
  onOpen,
  noHouseholdEver,
  onNavigateToCategories,
}: {
  spend: PartSpend
  typical: Pick<TypicalSpend, 'hogar' | 'personal'> | null
  change: { hogar: Change; personal: Change } | null
  scale: ResumenScale
  periodLabel: string
  currency: Currency
  // The caller adds the period.
  onOpen?: (patch: TransactionsFilter) => void
  noHouseholdEver: boolean
  onNavigateToCategories?: () => void
}) {
  const shares = householdShares(spend.hogar, spend.total)
  const patchOf = (part: Part): TransactionsFilter => ({
    type: 'debit',
    household: part === 'hogar' ? 'household' : 'not_household',
  })
  const opener = (patch: TransactionsFilter, value: number) =>
    onOpen && showsAsMoney(value) ? () => onOpen(patch) : undefined

  const parts: { key: Part; name: string; color: string }[] = [
    { key: 'hogar', name: HOGAR_LABEL, color: HOGAR_COLOR },
    { key: 'personal', name: PERSONAL_LABEL, color: PERSONAL_COLOR },
  ]
  const showMedianFirst = scale === 'year' && typical !== null

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        {parts.map((part) => {
          const value = spend[part.key]
          const drillLabel = householdDrillLabel(part.key, periodLabel)
          const figure = formatCurrency(value, currency)
          return (
            <div key={part.key}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-small font-semibold">
                <span
                  aria-hidden="true"
                  className="h-[9px] w-[9px] rounded-[2px]"
                  style={{ background: part.color }}
                />
                {part.name}
                {part.key === 'personal' && (
                  <span className="font-normal text-muted-foreground">
                    · {PERSONAL_DEFINITION}
                  </span>
                )}
                {shares && (
                  <span className="font-normal text-muted-foreground">
                    {shares[part.key]} del gasto de {periodLabel}
                  </span>
                )}
              </div>

              {showMedianFirst ? (
                <>
                  <div className="mt-1 font-mono text-[26px] font-semibold tabular-nums">
                    {formatCurrency(typical[part.key], currency)}
                    <span className="ml-1.5 font-sans text-body font-normal text-muted-foreground">
                      mes típico
                    </span>
                  </div>
                  <DrillTarget
                    onOpen={opener(patchOf(part.key), value)}
                    label={drillLabel}
                    className="w-auto px-1 py-0.5 text-small text-muted-foreground"
                  >
                    <span className="font-mono tabular-nums">{figure}</span> en{' '}
                    {periodLabel}
                  </DrillTarget>
                </>
              ) : (
                <>
                  <DrillTarget
                    onOpen={opener(patchOf(part.key), value)}
                    label={drillLabel}
                    className="mt-1 w-auto px-1 py-0.5 font-mono text-[26px] font-semibold tabular-nums"
                  >
                    {figure}
                  </DrillTarget>
                  {scale === 'month' && typical !== null && (
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-small text-muted-foreground">
                      <span>
                        mes típico{' '}
                        <span className="font-mono tabular-nums">
                          {formatCurrency(typical[part.key], currency)}
                        </span>
                      </span>
                      {change && (
                        <Delta change={change[part.key]} currency={currency} />
                      )}
                    </div>
                  )}
                </>
              )}

              {part.key === 'personal' &&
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
                    className="mt-0.5 w-auto px-1 py-0.5 text-small text-[var(--text-faint)]"
                  >
                    incluye{' '}
                    <span className="font-mono tabular-nums">
                      {formatCurrency(spend.personalUncategorized, currency)}
                    </span>{' '}
                    sin categoría
                  </DrillTarget>
                )}

              {part.key === 'hogar' && noHouseholdEver && (
                <div className="mt-1 flex flex-wrap items-center gap-x-3 text-small text-muted-foreground">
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
              )}
            </div>
          )
        })}
      </div>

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

      {showMedianFirst && (
        <p className="m-0 text-small text-[var(--text-faint)]">
          Cada mes típico es la mediana de sus propios meses: no se suman.
        </p>
      )}
    </div>
  )
}
