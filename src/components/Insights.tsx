import { useMemo, useState } from 'react'
import { PageHeader } from './ui/page-header'
import { Sparkles, RefreshCw, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Notice } from './ui/notice'
import { EmptyPanel } from './insights/EmptyPanel'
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
import type { Currency, Transaction, TransactionsFilter } from '../models'
import type { TransactionsProps } from './transactions/transactions-props'
import type { Repository } from '../services/repository/repository'
import type { ClaudeClient } from '../services/ai/claude-client'
import { householdExpenses } from '../services/household/household'
import { householdMarkedToast } from '../services/household/household-copy'
import {
  buildInsightActionIndex,
  insightActions,
  uncategorizedDrill,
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
  /** Recurring rows' "Marcar como hogar" (Todo): the merchant's household rule. */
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

  // A result is on screen: the band's Regenerar, the date, the groups.
  // The AI is on and the mode has rows: the states below the band apply.
  const canAnalyse = hasRows && isConfigured
  const shown = canAnalyse ? cached : null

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

  // Each row's actions, decided once per cache result / data change rather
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

  // The strip's "Revisar →": the cards' own "Revisar N →" drill (Todo only).
  const reviewDrill = useMemo(() => {
    if (householdMode) return null
    const drill = uncategorizedDrill(actionIndex)
    return drill && { ...drill, count: actionIndex.uncategorizedCount }
  }, [householdMode, actionIndex])

  // Every row whose "Marcar como hogar" write is in flight.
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
          shown && (
            <Button
              variant={shown.isStale ? 'default' : 'outline'}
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
          {shown && (
            <>
              {' · generado el '}
              <span className="whitespace-nowrap">
                {new Date(shown.generatedAt).toLocaleString('es-UY', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </span>
            </>
          )}
        </p>
      )}

      {canAnalyse && !lookedUp && <InsightsBodySkeleton />}

      {canAnalyse && input && lookedUp && (
        <InsightsStats
          input={input}
          findings={
            cached
              ? { count: cached.result.insights.length, groups: groups.length }
              : null
          }
          uncategorized={reviewDrill}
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
        <EmptyPanel
          icon={Upload}
          title="Importá tus movimientos primero"
          action={
            onNavigateToImport && (
              <Button onClick={onNavigateToImport}>
                <Upload size={16} />
                Importar CSV
              </Button>
            )
          }
        >
          <p className="mx-auto max-w-md text-muted-foreground">
            Los insights se generan a partir de tu historial de movimientos.
            Importá un extracto para empezar.
          </p>
        </EmptyPanel>
      )}

      {hasRows && !isConfigured && (
        <EmptyPanel
          icon={Sparkles}
          title="Activá la IA para ver insights"
          action={
            <Button onClick={onNavigateToSettings}>Ir a Configuración</Button>
          }
        >
          <p className="mx-auto max-w-md text-muted-foreground">
            Los insights usan tu clave de Claude configurada en Configuración
            para analizar todo tu historial de gastos.
          </p>
        </EmptyPanel>
      )}

      {canAnalyse && lookedUp && !cached && (
        <EmptyPanel
          icon={Sparkles}
          title={
            householdMode
              ? 'Generá los insights del hogar'
              : 'Generá tus primeros insights'
          }
          action={
            <Button onClick={() => void handleGenerate()} disabled={generating}>
              <Sparkles size={16} />
              {generating ? 'Generando…' : 'Generar insights'}
            </Button>
          }
        >
          <p className="mx-auto max-w-md text-muted-foreground">
            {householdMode
              ? 'Analizamos las categorías, comercios y cargos recurrentes de los gastos del hogar para mostrarte dónde se va la plata de la casa.'
              : 'Analizamos todas tus categorías, comercios y cargos recurrentes para mostrarte dónde se fue tu dinero.'}
          </p>
          <p className="mx-auto mt-2 max-w-md text-xs text-muted-foreground">
            Se envían a Anthropic tus totales por categoría y comercio, usando
            tu clave API. El costo de uso corre por tu cuenta.
          </p>
        </EmptyPanel>
      )}

      {shown && (
        <>
          {shown.isStale && (
            <Notice>
              {householdMode
                ? 'Desde la última vez que generaste los insights del hogar cambiaron tus gastos del hogar o se completó un mes.'
                : 'Desde la última vez que generaste insights cambiaron tus movimientos o se completó un mes.'}{' '}
              Los insights pueden estar desactualizados.
            </Notice>
          )}

          {groups.length === 0 && (
            <p className="m-0 text-muted-foreground">
              No encontramos patrones destacados en tu historial.
            </p>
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
