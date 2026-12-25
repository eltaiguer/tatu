import { useMemo, useState } from 'react'
import { PageHeader } from './ui/page-header'
import { Sparkles, RefreshCw, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Card } from './ui/card'
import { PANEL_CHROME_CLASS } from './ui/panel'
import { Notice } from './dashboard/PeriodNotices'
import { Button } from './ui/button'
import { InsightRow } from './insights/InsightRow'
import { InsightGroup } from './insights/InsightGroup'
import { InsightsBodySkeleton } from './StateSkeletons'
import { InsightsStats } from './insights/InsightsStats'
import { useMutationFeedback } from './transactions/useMutationFeedback'
import { PageTabs } from './ui/page-tabs'
import { householdModeToSearch } from '../services/filters/url-filters'
import { pathForView } from '../routes'
import { NoHouseholdState } from './insights/NoHouseholdState'
import { todayAsUtcDate, toMonthKey } from '../utils/date-utils'
import { Category } from '../models'
import type { Currency, Transaction, TransactionsFilter } from '../models'
import type { TransactionsProps } from './transactions/transactions-props'
import type { Repository } from '../services/repository/repository'
import type { ClaudeClient } from '../services/ai/claude-client'
import { householdExpenses } from '../services/household/household'
import { householdMarkedToast } from '../services/household/household-copy'
import {
  buildInsightActionIndex,
  insightActions,
} from '../services/insights/insight-actions'
import { useHouseholdRules } from '../hooks/useHouseholdRules'
import {
  buildInsightInput,
  type InsightsMode,
} from '../services/insights/insight-data'
import type {
  Insight,
  InsightSeverity,
  InsightType,
} from '../services/insights/insight-generator'
import { useInsightsByMode } from './insights/useInsightsByMode'

const NO_ROWS: Transaction[] = []

interface InsightsProps {
  transactions: Transaction[]
  homeCurrency: Currency
  fxRate: number
  /** The signed-in user's repository: the insights cache lives there. */
  repository: Repository
  aiEnabled: boolean
  claudeApiKey: string
  onNavigateToTransactions: (filter: TransactionsFilter) => void
  onNavigateToSettings: () => void
  onNavigateToImport?: () => void
  /** Hogar mode (`/insights?hogar=si`, owned by App): the household's rows only. */
  householdMode?: boolean
  onNavigateToCategories?: () => void
  /** Recurring cards' "Marcar como hogar" (Todo): the merchant's household rule. */
  onApplyHouseholdToSimilar?: TransactionsProps['onApplyHouseholdToSimilar']
  /** Tests hand in a fake; the app builds the real one from the key. */
  claudeClient?: ClaudeClient
}

const TYPE_ORDER: InsightType[] = [
  'bleeding_money',
  'easiest_cut',
  'recurring',
  'trend',
  'anomaly',
]

const TYPE_LABEL: Record<InsightType, string> = {
  bleeding_money: '¿Dónde se fue tu dinero?',
  easiest_cut: 'Fácil de recortar',
  recurring: 'Suscripciones y cargos recurrentes',
  trend: 'Tendencias',
  anomaly: 'Anomalías',
}

// A "Sin categoría" insight with no merchant: what `insightActions` turns into
// the review drill.
const UNCATEGORIZED_PROBE: Insight = {
  type: 'bleeding_money',
  title: '',
  narrative: '',
  currency: 'USD',
  category: Category.Uncategorized,
  severity: 'low',
}

const SEVERITY_RANK: Record<InsightSeverity, number> = {
  high: 0,
  medium: 1,
  low: 2,
}

function groupAndSortInsights(
  insights: Insight[]
): Array<{ type: InsightType; items: Insight[] }> {
  const byType = new Map<InsightType, Insight[]>()
  insights.forEach((insight) => {
    const list = byType.get(insight.type) ?? []
    list.push(insight)
    byType.set(insight.type, list)
  })

  return TYPE_ORDER.filter((type) => byType.has(type)).map((type) => ({
    type,
    items: [...(byType.get(type) ?? [])].sort(
      (a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]
    ),
  }))
}

export function Insights({
  transactions,
  homeCurrency,
  fxRate,
  repository,
  aiEnabled,
  claudeApiKey,
  onNavigateToTransactions,
  onNavigateToSettings,
  onNavigateToImport,
  householdMode = false,
  onNavigateToCategories,
  onApplyHouseholdToSimilar,
  claudeClient,
}: InsightsProps) {
  // Todo and Hogar are two analyses with their own cache row and their own
  // state (ADR-0005; see useInsightsByMode).
  const mode: InsightsMode = householdMode ? 'hogar' : 'todo'
  const isConfigured = aiEnabled && Boolean(claudeApiKey)
  const hasTransactions = transactions.length > 0

  // Hogar's rows: the ones that resolve to household. The rules come through
  // the hook so a merchant rule alone changes them. Todo never looks at them,
  // so a rule never rebuilds Todo's input.
  const householdRules = useHouseholdRules()
  const householdRows = useMemo(
    () =>
      householdMode ? householdExpenses(transactions, householdRules) : NO_ROWS,
    [householdMode, transactions, householdRules]
  )
  const noHouseholdSpend = householdMode && householdRows.length === 0
  const hasRows = householdMode ? !noHouseholdSpend : hasTransactions

  // Today's month, as on Resumen: the comparison reads the clock, so both
  // inputs rebuild when it rolls over (a month can become complete on the 1st
  // with no data change). `now` is passed so the memos depend on what they read.
  const currentMonth = toMonthKey(todayAsUtcDate())

  const todoInput = useMemo(
    () =>
      buildInsightInput(transactions, homeCurrency, fxRate, {
        now: new Date(),
      }),
    // currentMonth: the clock decides the month in progress.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, homeCurrency, fxRate, currentMonth]
  )
  const householdInput = useMemo(
    () =>
      householdMode && householdRows.length > 0
        ? buildInsightInput(householdRows, homeCurrency, fxRate, {
            scope: 'hogar',
            // The imports' months and end, not the household rows'.
            coverage: transactions,
            now: new Date(),
          })
        : null,
    // currentMonth: the clock decides the month in progress.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      householdMode,
      householdRows,
      transactions,
      homeCurrency,
      fxRate,
      currentMonth,
    ]
  )
  const input = householdMode ? householdInput : todoInput

  const { cached, lookedUp, generating, error, generate } = useInsightsByMode({
    repository,
    mode,
    input: hasRows ? input : null,
    isConfigured,
    claudeApiKey,
    claudeClient,
  })
  const handleGenerate = generate

  const groups = useMemo(
    () => groupAndSortInsights(cached?.result.insights ?? []),
    [cached]
  )

  const actionIndex = useMemo(
    () =>
      buildInsightActionIndex({
        rows: householdMode ? householdRows : transactions,
        all: transactions,
        householdMode,
        householdRules,
        homeCurrency,
        fxRate,
      }),
    [
      householdMode,
      householdRows,
      transactions,
      householdRules,
      homeCurrency,
      fxRate,
    ]
  )

  // Each card's actions, decided once per cache result / data change rather
  // than on every render (a write in flight re-renders the list).
  const actionsByInsight = useMemo(
    () =>
      new Map(
        (cached?.result.insights ?? []).map((insight) => [
          insight,
          insightActions(insight, actionIndex),
        ])
      ),
    [cached, actionIndex]
  )

  // The strip's "Revisar →": the very drill the cards' "Revisar N →" use,
  // asked of the action index with the card it would be (Todo only).
  const uncategorizedDrill = useMemo(() => {
    if (householdMode || actionIndex.uncategorizedCount === 0) return null
    const { drill } = insightActions(UNCATEGORIZED_PROBE, actionIndex)
    return drill ? { ...drill, count: actionIndex.uncategorizedCount } : null
  }, [householdMode, actionIndex])

  // Every card whose "Marcar como hogar" write is in flight.
  const [markingKeys, setMarkingKeys] = useState<ReadonlySet<string>>(
    () => new Set()
  )
  const { reportError } = useMutationFeedback({})
  function setMarking(key: string, on: boolean) {
    setMarkingKeys((current) => {
      const next = new Set(current)
      if (on) next.add(key)
      else next.delete(key)
      return next
    })
  }
  // One write saves one rule, so a merchant spanning several rule keys is
  // marked one anchor after another, with one toast for the summed count.
  async function markHousehold(
    key: string,
    merchant: string,
    transactionIds: string[]
  ) {
    if (!onApplyHouseholdToSimilar) return
    setMarking(key, true)
    // A failed anchor does not stop the rest: the keys that saved stay saved,
    // so the outcome is the summed count of those plus the first error.
    let affected = 0
    let saved = 0
    let firstError: unknown
    let failed = false
    for (const id of transactionIds) {
      try {
        affected += (await onApplyHouseholdToSimilar(id, true)).affected
        saved += 1
      } catch (markError) {
        if (!failed) firstError = markError
        failed = true
      }
    }
    setMarking(key, false)
    if (saved > 0) toast.success(householdMarkedToast(merchant, affected))
    if (failed) reportError(firstError, 'No se pudo marcar como hogar')
  }

  return (
    <div className="flex flex-col gap-[24px]">
      <PageHeader
        className="mb-0"
        title="Insights"
        actions={
          hasRows &&
          isConfigured &&
          cached && (
            <Button
              variant={cached.isStale ? 'default' : 'outline'}
              size="sm"
              onClick={() => void handleGenerate()}
              disabled={generating}
            >
              <RefreshCw size={14} />
              {generating ? 'Regenerando…' : 'Regenerar'}
            </Button>
          )
        }
        tabs={
          hasTransactions && (
            <PageTabs
              label="Qué gastos"
              items={[
                {
                  label: 'Todos tus gastos',
                  to: `${pathForView('insights')}${householdModeToSearch(false)}`,
                  current: !householdMode,
                },
                {
                  label: 'Gastos del hogar',
                  to: `${pathForView('insights')}${householdModeToSearch(true)}`,
                  current: householdMode,
                },
              ]}
            />
          )
        }
      />

      {hasTransactions && (
        <p className="m-0 text-body text-muted-foreground">
          {householdMode
            ? 'Solo los gastos del hogar · toda tu historia'
            : 'Toda tu historia'}
          {hasRows && isConfigured && cached && (
            <>
              {' · generado el '}
              {new Date(cached.generatedAt).toLocaleString('es-UY', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </>
          )}
        </p>
      )}

      {hasRows && isConfigured && !lookedUp && <InsightsBodySkeleton />}

      {hasRows && isConfigured && input && lookedUp && (
        <InsightsStats
          input={input}
          findings={
            cached
              ? { count: cached.result.insights.length, groups: groups.length }
              : null
          }
          uncategorized={uncategorizedDrill}
          onDrill={onNavigateToTransactions}
        />
      )}

      {error && (
        <p role="alert" className="text-[13px] text-[var(--neg)]">
          {error}
        </p>
      )}

      {hasTransactions && noHouseholdSpend && (
        <NoHouseholdState onNavigateToCategories={onNavigateToCategories} />
      )}

      {!hasTransactions && (
        <Card
          className={`${PANEL_CHROME_CLASS} p-8 text-center space-y-4 items-center`}
        >
          <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
            <Upload className="text-primary" size={28} />
          </div>
          <div>
            <h2 className="mb-2">Importá tus movimientos primero</h2>
            <p className="text-muted-foreground max-w-md mx-auto">
              Los insights se generan a partir de tu historial de transacciones.
              Importá un extracto para empezar.
            </p>
          </div>
          {onNavigateToImport && (
            <Button onClick={onNavigateToImport}>
              <Upload size={16} />
              Importar CSV
            </Button>
          )}
        </Card>
      )}

      {hasRows && !isConfigured && (
        <Card
          className={`${PANEL_CHROME_CLASS} p-8 text-center space-y-4 items-center`}
        >
          <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
            <Sparkles className="text-primary" size={28} />
          </div>
          <div>
            <h2 className="mb-2">Activá la IA para ver insights</h2>
            <p className="text-muted-foreground max-w-md mx-auto">
              Los insights usan tu clave de Claude configurada en Configuración
              para analizar todo tu historial de gastos.
            </p>
          </div>
          <Button onClick={onNavigateToSettings}>Ir a Configuración</Button>
        </Card>
      )}

      {hasRows && isConfigured && lookedUp && !cached && (
        <Card
          className={`${PANEL_CHROME_CLASS} p-8 text-center space-y-4 items-center`}
        >
          <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
            <Sparkles className="text-primary" size={28} />
          </div>
          <div>
            <h2 className="mb-2">
              {householdMode
                ? 'Generá los insights del hogar'
                : 'Generá tus primeros insights'}
            </h2>
            <p className="text-muted-foreground max-w-md mx-auto">
              {householdMode
                ? 'Analizamos las categorías, comercios y cargos recurrentes de los gastos del hogar para mostrarte dónde se va la plata de la casa.'
                : 'Analizamos todas tus categorías, comercios y cargos recurrentes para mostrarte dónde se fue tu dinero.'}
            </p>
            <p className="text-muted-foreground max-w-md mx-auto mt-2 text-xs">
              Se envían a Anthropic tus totales por categoría y comercio, usando
              tu clave API. El costo de uso corre por tu cuenta.
            </p>
          </div>
          <Button onClick={() => void handleGenerate()} disabled={generating}>
            <Sparkles size={16} />
            {generating ? 'Generando…' : 'Generar insights'}
          </Button>
        </Card>
      )}

      {hasRows && isConfigured && cached && (
        <>
          {cached.isStale && (
            <Notice>
              {householdMode
                ? 'Desde la última vez que generaste los insights del hogar cambiaron tus gastos del hogar o se completó un mes.'
                : 'Desde la última vez que generaste insights cambiaron tus transacciones o se completó un mes.'}{' '}
              Los insights pueden estar desactualizados.
            </Notice>
          )}

          {groups.length === 0 && (
            <Card className="p-6 text-center">
              <p className="m-0 text-muted-foreground">
                No encontramos patrones destacados en tu historial.
              </p>
            </Card>
          )}

          {groups.map((group) => (
            <InsightGroup
              key={group.type}
              label={TYPE_LABEL[group.type]}
              count={group.items.length}
            >
              {group.items.map((insight, i) => {
                const listKey = `${group.type}-${i}`
                const actions = actionsByInsight.get(insight)
                if (!actions) return null
                // In-flight state follows the row's merchant, not its
                // position: a Regenerar can reorder the list mid-write.
                const key = `${insight.type}:${actions.merchantLabel ?? listKey}`
                const offer =
                  actions.household?.state === 'offer'
                    ? actions.household
                    : null
                return (
                  <InsightRow
                    key={listKey}
                    insight={insight}
                    actions={actions}
                    onDrill={onNavigateToTransactions}
                    onMarkHousehold={
                      offer && onApplyHouseholdToSimilar
                        ? () =>
                            void markHousehold(
                              key,
                              actions.merchantLabel ?? insight.merchant ?? '',
                              offer.transactionIds
                            )
                        : undefined
                    }
                    marking={markingKeys.has(key)}
                  />
                )
              })}
            </InsightGroup>
          ))}
        </>
      )}
    </div>
  )
}
