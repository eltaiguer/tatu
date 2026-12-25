import { House } from 'lucide-react'
import { Button } from '../ui/button'
import { CategoryBadge } from '../CategoryBadge'
import { formatCurrency } from '../../utils/formatting'
import {
  MARK_AS_HOUSEHOLD,
  householdValueLabel,
} from '../../services/household/household-copy'
import type { TransactionsFilter } from '../../models'
import type { InsightActions } from '../../services/insights/insight-actions'
import type {
  Insight,
  InsightSeverity,
} from '../../services/insights/insight-generator'

const SEVERITY_COLOR: Record<InsightSeverity, string> = {
  high: 'var(--neg)',
  medium: 'var(--accent)',
  low: 'var(--text-faint)',
}

// Colour is not the only signal: a screen reader gets the priority in words.
const SEVERITY_LABEL: Record<InsightSeverity, string> = {
  high: 'Prioridad alta',
  medium: 'Prioridad media',
  low: 'Prioridad baja',
}

interface InsightRowProps {
  insight: Insight
  actions: InsightActions
  onDrill: (filter: TransactionsFilter) => void
  /** Absent: the row offers no Hogar control (no write handler). */
  onMarkHousehold?: () => void
  marking: boolean
}

/**
 * One insight as a row of its group's panel: the text and the amount, then
 * one line of actions (category, drill, Hogar). A hairline separates rows.
 */
export function InsightRow({
  insight,
  actions,
  onDrill,
  onMarkHousehold,
  marking,
}: InsightRowProps) {
  const { drill, household, merchantLabel } = actions
  return (
    <li
      className="border-b border-[var(--border)] px-6 py-4 last:border-b-0"
      style={{ borderLeft: `3px solid ${SEVERITY_COLOR[insight.severity]}` }}
    >
      <span className="sr-only">{SEVERITY_LABEL[insight.severity]}</span>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-[200px] flex-1">
          <p className="mx-0 mt-0 mb-1 text-body font-semibold">
            {insight.title}
          </p>
          <p className="m-0 text-small text-muted-foreground">
            {insight.narrative}
          </p>
        </div>
        {typeof insight.amount === 'number' && (
          <p className="m-0 shrink-0 font-mono text-[16px] font-semibold tabular-nums">
            {insight.amount < 0 ? '−' : ''}
            {formatCurrency(Math.abs(insight.amount), insight.currency)}
          </p>
        )}
      </div>
      {(insight.category ||
        drill ||
        (household?.state === 'offer' && onMarkHousehold) ||
        household?.state === 'done') && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
          {insight.category && (
            <CategoryBadge categoryId={insight.category} size="sm" />
          )}
          {drill && (
            <button
              onClick={() => onDrill(drill.filter)}
              className="cursor-pointer border-none bg-transparent p-0 text-small font-semibold text-[var(--brand-text)]"
            >
              {drill.label}
            </button>
          )}
          {household?.state === 'offer' && onMarkHousehold && (
            <Button
              variant="outline"
              size="sm"
              onClick={onMarkHousehold}
              disabled={marking}
              aria-label={
                marking
                  ? undefined
                  : `${MARK_AS_HOUSEHOLD}: ${merchantLabel ?? ''}`
              }
            >
              <House size={14} aria-hidden="true" />
              {marking ? 'Marcando…' : MARK_AS_HOUSEHOLD}
            </Button>
          )}
          {household?.state === 'done' && (
            <span className="text-small text-[var(--text-faint)]">
              {householdValueLabel(true)}
            </span>
          )}
        </div>
      )}
    </li>
  )
}
