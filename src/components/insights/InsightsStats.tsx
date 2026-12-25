import {
  StatFigure,
  StatStrip,
  StatTile,
  fitStatFigures,
} from '../ui/stat-strip'
import { monthSpanLabel } from '../../services/filters/period-label'
import type { InsightInput } from '../../services/insights/insight-data'
import type { InsightDrill } from '../../services/insights/insight-actions'
import type { TransactionsFilter } from '../../models'

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`

/**
 * The strip over the insights: the range analysed, how many findings (only
 * once there is a result) and, in Todo, the "Sin categoría" rows to review.
 * Every figure already exists in the view; nothing is computed here.
 */
export function InsightsStats({
  input,
  findings,
  uncategorized,
  onDrill,
}: {
  input: InsightInput
  /** The result's size, or null before the first generation. */
  findings: { count: number; groups: number } | null
  /** The "Revisar N →" the rows use, only when the rows have some. */
  uncategorized: (InsightDrill & { count: number }) | null
  onDrill: (filter: TransactionsFilter) => void
}) {
  const numbers = [
    ...(findings ? [String(findings.count)] : []),
    ...(uncategorized ? [String(uncategorized.count)] : []),
  ]
  const fit = fitStatFigures(numbers.length > 0 ? numbers : ['0'])
  return (
    <StatStrip label="Resumen de los insights">
      <StatTile
        label="Historial"
        figure={
          <div className="py-0.5 text-subhead leading-tight font-semibold">
            {monthSpanLabel(input.historyStart, input.historyEnd)}
          </div>
        }
        sub={plural(input.monthlyTrend.length, 'mes', 'meses')}
      />
      {findings && (
        <StatTile
          label="Hallazgos"
          figure={<StatFigure text={String(findings.count)} fit={fit} />}
          sub={`en ${plural(findings.groups, 'grupo', 'grupos')}`}
        />
      )}
      {uncategorized && (
        <StatTile
          label="Sin categoría"
          figure={<StatFigure text={String(uncategorized.count)} fit={fit} />}
          sub={
            <button
              type="button"
              onClick={() => onDrill(uncategorized.filter)}
              className="cursor-pointer border-none bg-transparent p-0 text-small font-semibold text-[var(--brand-text)]"
            >
              Revisar →
            </button>
          }
        />
      )}
    </StatStrip>
  )
}
