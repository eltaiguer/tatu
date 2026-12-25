import type { CategoriesTab } from '../services/filters/categories-tab'
import type { ReactNode } from 'react'
import type { ResumenScale } from '../services/filters/resumen-period'
import type { View } from './AppSidebar'
import { Card } from './ui/card'
import { Skeleton } from './ui/skeleton'
import { BAND_CLASS } from './ui/page-header'
import { TABS_BELOW_ACTIONS_CLASS } from './ui/page-tabs'
import { PANEL_CHROME_CLASS } from './ui/panel'
import { STAT_TILE_CLASS, StatGrid } from './ui/stat-strip'
import { cn } from './ui/utils'

/**
 * Loading skeletons shaped like the real screens. Built on the existing
 * shadcn <Skeleton> (bg-accent animate-pulse). Render while the initial
 * Supabase sync is in flight (useUserWorkspace status is 'loading'), or
 * while a view's lazy chunk loads. Use <ViewSkeleton>: it picks the shape
 * for the view and announces the wait to screen readers (#203).
 */

// A Panel's loading shape: the header row (title), then the body.
function PanelSkeleton({
  testId,
  children,
}: {
  testId: string
  children: ReactNode
}) {
  return (
    <div data-testid={testId} className={PANEL_CHROME_CLASS}>
      <div className="border-b border-border px-6 py-4">
        <Skeleton className="h-5 w-32" />
      </div>
      {children}
    </div>
  )
}

// A stat strip's loading shape, drawn with the real grid and tile edges so the
// loaded strip lands on it. `footer`: Resumen's share bar under the tiles;
// `single`: one tile spanning the strip (Movimientos under the Hogar filter).
function StatStripSkeleton({
  tiles,
  footer = false,
  single = false,
  subLines,
}: {
  tiles: number
  footer?: boolean
  single?: boolean
  // Movimientos: how many lines the loaded tile `i` has under its figure.
  // Absent: one short bar on every tile (Resumen's).
  subLines?: (tile: number) => number
}) {
  return (
    <div data-testid="stat-strip-skeleton" className={PANEL_CHROME_CLASS}>
      <StatGrid columns={tiles}>
        {Array.from({ length: tiles }).map((_, i) => (
          <div
            key={i}
            data-testid="stat-tile-skeleton"
            className={cn(
              'space-y-2',
              STAT_TILE_CLASS,
              single && 'col-span-full'
            )}
          >
            <Skeleton className="h-2.5 w-20" />
            <Skeleton className="h-6 w-3/5" />
            {subLines === undefined ? (
              <Skeleton className="h-2.5 w-2/5" />
            ) : (
              subLines(i) > 0 && (
                // Lines as tall as the loaded tile's small text.
                <div data-testid="stat-sub-skeleton" className="space-y-0.5">
                  {Array.from({ length: subLines(i) }).map((_, line) => (
                    <div key={line} className="flex h-5 items-center">
                      <Skeleton className="h-2.5 w-2/5" />
                    </div>
                  ))}
                </div>
              )
            )}
          </div>
        ))}
      </StatGrid>
      {footer && (
        <div className="border-t border-border px-6 py-4">
          <Skeleton className="h-2 w-full rounded-full" />
        </div>
      )}
    </div>
  )
}

function DashboardSkeleton({ resumenScale }: { resumenScale: ResumenScale }) {
  // One tile per figure of the loaded strip: six in Año, five in Mes.
  const tiles = resumenScale === 'month' ? 5 : 6
  return (
    <div className="space-y-4">
      <GastosBandSkeleton actions={RESUMEN_ACTIONS} />

      <div className="space-y-6">
        {/* The rate line (FxLine) the loaded page opens with. */}
        <Skeleton className="h-8 w-72 rounded-md" />
        <StatStripSkeleton tiles={tiles} footer />

        <PanelSkeleton testId="bars-skeleton">
          <div className="grid grid-cols-12 items-end gap-2 p-6">
            {Array.from({ length: 12 }).map((_, i) => (
              <Skeleton
                key={i}
                className="w-full rounded-t-[3px]"
                style={{ height: 40 + ((i * 37) % 100) }}
              />
            ))}
          </div>
        </PanelSkeleton>

        <PanelSkeleton testId="categories-skeleton">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="flex items-center gap-3 border-b border-border px-6 py-2.5"
            >
              <Skeleton className="h-8 w-8 rounded-[9px]" />
              <Skeleton className="h-3 w-1/3" />
              <Skeleton className="ml-auto h-3 w-16" />
            </div>
          ))}
        </PanelSkeleton>
      </div>
    </div>
  )
}

// The review mode's body: a caption line over one centred card (progress,
// the row, its suggestion, the actions).
function ReviewBodySkeleton() {
  return (
    <>
      <Skeleton className="h-4 w-56" />
      <Card
        data-testid="review-card-skeleton"
        className="mx-auto w-full max-w-xl space-y-4 p-4 md:p-6"
      >
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-1 w-full" />
        <Skeleton className="h-6 w-3/5" />
        <Skeleton className="h-4 w-2/5" />
        <Skeleton className="h-16 w-full rounded-md" />
        <div className="flex gap-2">
          <Skeleton className="h-9 w-28 rounded-md" />
          <Skeleton className="h-9 w-28 rounded-md" />
        </div>
      </Card>
    </>
  )
}

// `reviewMode`: the review mode's band has no tabs and its body is one card.
export function TransactionTableSkeleton({
  rows = 8,
  reviewMode = false,
  householdFilter = false,
}: {
  rows?: number
  reviewMode?: boolean
  // The Hogar / Personal filter is on: the strip is one tile.
  householdFilter?: boolean
}) {
  return (
    <div className="space-y-4">
      {reviewMode ? (
        <PageHeaderSkeleton action />
      ) : (
        <GastosBandSkeleton actions={MOVIMIENTOS_ACTIONS} />
      )}

      {reviewMode ? (
        <ReviewBodySkeleton />
      ) : (
        <>
          {/* "N movimientos · período", above the strip. */}
          <Skeleton className="h-4 w-56" />
          <StatStripSkeleton
            tiles={householdFilter ? 1 : 5}
            single={householdFilter}
            // Only the first tile has lines under its figure when loaded:
            // Gastos' native amounts and total (the Hogar tile: the count
            // and the same). Sized for the tallest case, two currencies with a $U
            // home (native pair + total); heights measured at 375, 768, 1440.
            subLines={(i) => (i === 0 ? (householdFilter ? 3 : 4) : 0)}
          />
          {/* One card: the filters head the movements, as in the view. */}
          <Card
            data-testid="table-skeleton"
            className={cn('gap-0', PANEL_CHROME_CLASS)}
          >
            <div className="flex flex-wrap gap-2.5 border-b border-border p-4">
              <Skeleton className="h-9 flex-1 min-w-[240px] rounded-md" />
              <Skeleton className="h-9 w-28 rounded-md" />
              <Skeleton className="h-9 w-28 rounded-md" />
              <Skeleton className="h-9 w-44 rounded-md" />
            </div>
            <div className="border-b border-border bg-muted/40 px-4 py-3 hidden md:flex gap-4">
              {['w-4', 'w-16', 'w-40', 'w-24', 'w-16', 'w-10', 'w-16'].map(
                (w, i) => (
                  <Skeleton key={i} className={`h-3 ${w}`} />
                )
              )}
            </div>
            {/* Desktop: table rows (spaced like the Card's own children were) */}
            <div className="hidden md:flex md:flex-col md:gap-6">
              {Array.from({ length: rows }).map((_, i) => (
                <div
                  key={i}
                  className="flex items-center gap-4 border-b border-border px-4 py-3.5 last:border-b-0"
                >
                  <Skeleton className="h-4 w-4 rounded" />
                  <Skeleton className="h-3 w-14" />
                  <div className="flex flex-1 items-center gap-2.5">
                    <Skeleton className="h-[30px] w-[30px] rounded-lg" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-3 w-3/5" />
                      <Skeleton className="h-2.5 w-2/5" />
                    </div>
                  </div>
                  <Skeleton className="h-5 w-24 rounded-full" />
                  <Skeleton className="h-3 w-14" />
                  <Skeleton className="h-3 w-16" />
                </div>
              ))}
            </div>
            {/* Mobile: the card list TransactionTable shows below md */}
            <div className="divide-y divide-border md:hidden">
              <div className="flex items-center gap-3 bg-muted/30 p-4">
                <Skeleton className="h-4 w-4 rounded" />
                <Skeleton className="h-3 w-28" />
              </div>
              {Array.from({ length: rows }).map((_, i) => (
                <div key={i} className="space-y-3 p-4">
                  <div className="flex items-start gap-3">
                    <Skeleton className="h-4 w-4 rounded" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-3 w-3/5" />
                      <Skeleton className="h-2.5 w-2/5" />
                    </div>
                    <Skeleton className="h-3 w-16" />
                  </div>
                  <div className="flex items-center gap-2">
                    <Skeleton className="h-5 w-24 rounded-full" />
                    <Skeleton className="h-2.5 w-14" />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </>
      )}
    </div>
  )
}

const GASTOS_TABS = ['w-20', 'w-24']

// The Gastos band (both tabs) as the loaded views draw it: the title row, the
// actions (wrapping the way the real ones do, so the band is as tall loading
// as loaded at every width) and the two tabs (own last row below xl, right
// after the title from xl). `actions`: the sizes (w, h) of the real action
// controls of the tab being loaded.
function GastosBandSkeleton({
  actions,
  className,
  tabs = GASTOS_TABS,
  title = 'w-24',
}: {
  actions: [number, number][]
  className?: string
  // The widths (Tailwind w-*) of the tab bars: two for the Gastos views and
  // Insights, three for Categorías.
  tabs?: string[]
  // The title's width (Tailwind w-*): the tabs start right after it.
  title?: string
}) {
  return (
    <div className={cn(BAND_CLASS, 'items-stretch', className)}>
      <div className="flex h-[65px] items-center">
        <Skeleton className={cn('h-7', title)} />
      </div>
      <div
        className={cn(
          TABS_BELOW_ACTIONS_CLASS,
          'flex h-[52px] items-center gap-5 xl:h-auto'
        )}
      >
        {tabs.map((width, i) => (
          <Skeleton
            key={i}
            data-testid="tab-skeleton"
            className={cn('h-4', width)}
          />
        ))}
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2.5 py-3">
        {actions.map(([w, h], i) => (
          <Skeleton
            key={i}
            data-testid="action-skeleton"
            className="rounded-md"
            style={{ width: w, height: h }}
          />
        ))}
      </div>
    </div>
  )
}

// Resumen's actions (the Año | Mes switch, the period steps, Importar) and
// Movimientos' (the month picker, Exportar, Importar).
const RESUMEN_ACTIONS: [number, number][] = [
  [111, 37],
  [199, 30],
  [91, 30],
]
// Categorías': "Nueva categoría" on the first tab, "Nueva regla" on the
// rules tab, none on Reglas del hogar.
const CATEGORIAS_ACTIONS: Record<CategoriesTab, [number, number][]> = {
  categorias: [[156, 34]],
  reglas: [[128, 34]],
  hogar: [],
}
const MOVIMIENTOS_ACTIONS: [number, number][] = [
  [254, 23],
  [94, 30],
  [91, 30],
]

// The header band as the loaded views draw it (same box, hairline and 24px
// below), with a title bar and optionally an action.
function PageHeaderSkeleton({ action = false }: { action?: boolean }) {
  return (
    <div className={cn(BAND_CLASS, 'min-h-[65px] items-center')}>
      <Skeleton className="h-7 w-48" />
      {action && <Skeleton className="ml-auto h-8 w-28 rounded-md" />}
    </div>
  )
}

// Configuración: the page header over its five panels (Apariencia, Monedas,
// IA, Cuenta, Datos) of label/description rows, with the rows each one has.
const SETTINGS_PANEL_ROWS = [1, 2, 3, 2, 4]

function SettingsSkeleton() {
  return (
    <div className="space-y-6">
      <PageHeaderSkeleton />
      {SETTINGS_PANEL_ROWS.map((rowCount, panel) => (
        <div
          key={panel}
          data-testid="settings-panel-skeleton"
          className={PANEL_CHROME_CLASS}
        >
          <div className="border-b border-[var(--border)] px-6 py-4">
            <Skeleton className="h-5 w-32" />
          </div>
          {Array.from({ length: rowCount }).map((_, i) => (
            <div
              key={i}
              data-testid="settings-row-skeleton"
              className="flex items-center justify-between gap-6 border-b border-[var(--border)] px-6 py-4 last:border-b-0"
            >
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3 w-2/5" />
                <Skeleton className="h-2.5 w-3/5" />
              </div>
              <Skeleton className="h-8 w-28 rounded-md" />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

// The body of Insights under its first line: a three-tile strip and two
// panels of three rows. The view draws it itself while the cache lookup is
// pending (its real first line is already there).
export function InsightsBodySkeleton() {
  return (
    <>
      <StatStripSkeleton tiles={3} />
      {[0, 1].map((panel) => (
        <PanelSkeleton key={panel} testId="insights-panel-skeleton">
          {[0, 1, 2].map((row) => (
            <div
              key={row}
              data-testid="insights-row-skeleton"
              className="space-y-2 border-b border-border px-6 py-4 last:border-b-0"
            >
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="h-3 w-4/5" />
            </div>
          ))}
        </PanelSkeleton>
      ))}
    </>
  )
}

// Insights: the band with its two tabs, the first line, then the body.
function InsightsSkeleton() {
  return (
    <div className="flex flex-col gap-[24px]">
      <GastosBandSkeleton actions={[]} className="mb-0" />
      <Skeleton data-testid="insights-line-skeleton" className="h-5 w-64" />
      <InsightsBodySkeleton />
    </div>
  )
}

// Categorías: the band with its three tabs and "Nueva categoría", the tab's
// first line, then one table panel of rows.
function CategoriesSkeleton({ tab }: { tab: CategoriesTab }) {
  return (
    <div className="space-y-8">
      <GastosBandSkeleton
        actions={CATEGORIAS_ACTIONS[tab]}
        tabs={['w-[71px]', 'w-[124px]', 'w-[104px]']}
        title="w-[128px]"
      />
      {/* The tab's line and its panel sit 12px apart, as in the view. */}
      <div className="space-y-3">
        <Skeleton
          data-testid="categories-line-skeleton"
          className="h-[19.5px] w-96 max-w-full"
        />
        <div
          data-testid="categories-table-skeleton"
          className={PANEL_CHROME_CLASS}
        >
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              data-testid="categories-row-skeleton"
              className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-b-0"
            >
              <Skeleton className="h-[34px] w-[34px] rounded-[9px]" />
              <Skeleton className="h-3 w-1/4" />
              <Skeleton className="ml-auto h-3 w-16" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

const SHAPES: Record<
  View,
  (props: {
    reviewMode: boolean
    resumenScale: ResumenScale
    householdFilter: boolean
    categoriesTab: CategoriesTab
  }) => JSX.Element
> = {
  overview: ({ resumenScale }) => (
    <DashboardSkeleton resumenScale={resumenScale} />
  ),
  transactions: ({ reviewMode, householdFilter }) => (
    <TransactionTableSkeleton
      reviewMode={reviewMode}
      householdFilter={householdFilter}
    />
  ),
  insights: InsightsSkeleton,
  categories: ({ categoriesTab }) => <CategoriesSkeleton tab={categoriesTab} />,
  settings: SettingsSkeleton,
}

/**
 * The loading state for a view, shaped like that view and announced as a
 * busy status. The wrapper is a plain block so the shape's own layout is
 * untouched.
 */
export function ViewSkeleton({
  view,
  reviewMode = false,
  resumenScale = 'year',
  householdFilter = false,
  categoriesTab = 'categorias',
}: {
  view: View
  // Movimientos opened in the review mode: its band has no Gastos tabs.
  reviewMode?: boolean
  // Resumen's scale from the URL: Mes has one tile fewer than Año.
  resumenScale?: ResumenScale
  // Movimientos with the Hogar / Personal filter (`?hogar=si|no`): one tile.
  householdFilter?: boolean
  // Categorías' tab from the URL: its band's action follows it.
  categoriesTab?: CategoriesTab
}) {
  const Shape = SHAPES[view]
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">Cargando…</span>
      <Shape
        reviewMode={reviewMode}
        resumenScale={resumenScale}
        householdFilter={householdFilter}
        categoriesTab={categoriesTab}
      />
    </div>
  )
}
