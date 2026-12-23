// The incomplete months of the period, said once, with "Importar extracto →"
// when a statement is plausibly missing (an account with no rows at all around
// the month: `absent`). The running month is time, not a missing statement: it
// never asks for one (#293).

import type { OverviewMonth } from '../../services/charts/spend-overview'
import type { ResumenScale } from '../../services/filters/resumen-period'
import { shortMonthLabel } from '../../services/filters/period-label'
import { ACCOUNT_LABELS } from '../../utils/account-display'

function listWithY(items: string[]): string {
  return items.length <= 1
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`
}

function monthName(key: string): string {
  const name = new Intl.DateTimeFormat('es-UY', {
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${key}-01T00:00:00.000Z`))
  return name.charAt(0).toUpperCase() + name.slice(1)
}

function Notice({
  children,
  onImport,
}: {
  children: React.ReactNode
  onImport?: () => void
}) {
  return (
    <div className="flex items-center gap-[10px] rounded-[8px] bg-[var(--surface-2)] px-[12px] py-[8px] text-small">
      <span className="min-w-0 flex-1">{children}</span>
      {onImport && (
        <button
          type="button"
          onClick={onImport}
          className="shrink-0 font-semibold text-[var(--brand)] hover:underline"
        >
          Importar extracto →
        </button>
      )}
    </div>
  )
}

export function PeriodNotices({
  incomplete,
  currentMonth,
  scale,
  onImport,
}: {
  incomplete: OverviewMonth[]
  currentMonth: string
  scale: ResumenScale
  onImport?: () => void
}) {
  if (scale === 'month') {
    const month = incomplete[0]
    if (!month) return null
    if (month.inProgress) {
      return (
        <Notice>
          {monthName(month.month)} todavía no terminó · no se compara hasta que
          termine
        </Notice>
      )
    }
    return (
      <Notice onImport={month.absent.length > 0 ? onImport : undefined}>
        {`A ${shortMonthLabel(month.month)} le faltan datos de ${listWithY(
          month.missing.map((account) => ACCOUNT_LABELS[account])
        )} · no se compara hasta que esté completo`}
      </Notice>
    )
  }

  const listed = incomplete.filter((m) => !m.inProgress)
  if (listed.length === 0) return null
  const askForStatement = listed.some(
    (m) => m.month < currentMonth && m.absent.length > 0
  )
  return (
    <Notice onImport={askForStatement ? onImport : undefined}>
      {`${listed.length} ${
        listed.length === 1 ? 'mes incompleto' : 'meses incompletos'
      }: ${listWithY(
        listed.map((m) => shortMonthLabel(m.month))
      )} · no entran en el mes típico`}
    </Notice>
  )
}
