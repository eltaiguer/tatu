// Mayores comercios — the body of its panel (Dashboard owns the panel and its
// title): top merchants of the period in home currency, grouped
// by the merchant key the Movimientos merchant filter matches on.

import type { Currency, TransactionsFilter } from '../../models'
import type { UrlPeriod } from '../../services/filters/url-filters'
import type { MerchantSpendDatum } from '../../services/charts/chart-data'
import { resolveCategory } from '../../services/categories/category-registry'
import { formatCurrency } from '../../utils/formatting'
import { IconTile } from '../ui/icon-tile'
import { DrillTarget } from './DrillTarget'

interface TopMerchantsProps {
  topMerchants: MerchantSpendDatum[]
  homeCurrency: Currency
  // The period the merchants were summed over, so the drill opens the same rows.
  period?: UrlPeriod
  onNavigateToTransactions?: (filter: TransactionsFilter) => void
}

export function TopMerchants({
  topMerchants,
  homeCurrency,
  period,
  onNavigateToTransactions,
}: TopMerchantsProps) {
  return (
    <div className="flex flex-col px-6 pb-2">
      {topMerchants.map((m, i) => {
        const display = resolveCategory(m.categoryId)
        return (
          <DrillTarget
            key={m.key}
            onOpen={
              onNavigateToTransactions &&
              (() =>
                onNavigateToTransactions({
                  merchant: m.key,
                  type: 'debit',
                  ...(period && { period }),
                }))
            }
            label={`Ver los gastos en ${m.label}`}
            className="flex items-center gap-3 border-b border-border py-[10px] last:border-b-0"
          >
            <span className="font-mono w-[16px] text-[12px] text-muted-foreground">
              {i + 1}
            </span>
            <IconTile size="sm" color={display.color}>
              {display.icon}
            </IconTile>
            <div className="min-w-0 flex-1">
              <div className="overflow-hidden text-[14px] font-medium text-ellipsis whitespace-nowrap">
                {m.label}
              </div>
              <div className="text-[12px] text-muted-foreground">
                {m.count} {m.count > 1 ? 'movimientos' : 'movimiento'}
              </div>
            </div>
            <span className="font-mono text-[13px]">
              {formatCurrency(m.total, homeCurrency)}
            </span>
          </DrillTarget>
        )
      })}
    </div>
  )
}
