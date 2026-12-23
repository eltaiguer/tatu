// PROTOTYPE (throwaway, branch prototype/toggl-reports) — the new Resumen.
// The owner's answers (2026-12-23): a top-level view of my expenses; the
// monthly average by Hogar / Personal; categories; read by month and by year.
// So: two scales (Año, Mes), Hogar and Personal side by side (not a mode),
// averages over complete months, and every number opens its rows.

import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Currency, Transaction, TransactionsFilter } from '../../../models'
import { useHouseholdRules } from '../../../hooks/useHouseholdRules'
import { formatCurrency, formatCurrencyShort } from '../../../utils/formatting'
import { IconTile } from '../../ui/icon-tile'
import {
  buildOverview,
  monthPeriod,
  yearPeriod,
  type CategoryLine,
  type MonthInfo,
  type Split,
} from './overview'

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'setiembre',
  'octubre',
  'noviembre',
  'diciembre',
]
const monthName = (key: string) => MONTHS[Number(key.slice(5, 7)) - 1]
const monthTitle = (key: string) =>
  `${monthName(key)[0].toUpperCase()}${monthName(key).slice(1)} ${key.slice(0, 4)}`
const list = (xs: string[]) =>
  xs.length <= 1
    ? (xs[0] ?? '')
    : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`

const HOGAR = 'var(--brand)'
const PERSONAL = 'var(--accent)'

function Amount({
  value,
  currency,
  className = '',
}: {
  value: number
  currency: Currency
  className?: string
}) {
  return (
    <span className={`font-mono tabular-nums ${className}`}>
      {Math.abs(value) < 0.005 ? '–' : formatCurrency(value, currency)}
    </span>
  )
}

// A change against the average. "Como siempre" only when the change is
// small in BOTH senses: under 5% and under `floor` (a share of the month's
// total), so a tiny category's 40% swing of $3 and rent's 4% of $2.000 don't
// mislead. The money difference is always shown with the %.
function Delta({
  value,
  base,
  floor,
  currency,
}: {
  value: number
  base: number | null
  floor: number
  currency: Currency
}) {
  if (base === null) return null
  const diff = value - base
  if (Math.abs(diff) < floor && (base === 0 || Math.abs(diff / base) < 0.05))
    return <span className="text-[var(--text-muted)]">≈ como siempre</span>
  if (base === 0) return <span className="text-[var(--neg)]">nuevo</span>
  const up = diff > 0
  return (
    <span className={up ? 'text-[var(--neg)]' : 'text-[var(--pos)]'}>
      {up ? '▲' : '▼'} {Math.abs((diff / base) * 100).toFixed(0)}%
      <span className="ml-[5px] font-mono text-[0.92em] tabular-nums">
        {up ? '+' : '−'}
        {formatCurrencyShort(Math.abs(diff), currency)}
      </span>
    </span>
  )
}

// A quiet line with an action: missing statements, rows to review.
function Notice({
  children,
  action,
  onAction,
}: {
  children: React.ReactNode
  action?: string
  onAction?: () => void
}) {
  return (
    <div className="flex items-center gap-[10px] rounded-[8px] bg-[var(--surface-2)] px-[12px] py-[8px] text-[13px]">
      <span className="min-w-0 flex-1">{children}</span>
      {action && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="shrink-0 font-semibold text-[var(--brand)] hover:underline"
        >
          {action} →
        </button>
      )}
    </div>
  )
}

// ── Month by month: stacked Hogar + Personal, the average as a line ────────
function MonthBars({
  months,
  average,
  averageLabel,
  selected,
  currency,
  onPick,
}: {
  months: MonthInfo[]
  average: number | null
  averageLabel: string
  selected?: string
  currency: Currency
  onPick: (month: string) => void
}) {
  const max = Math.max(1, average ?? 0, ...months.map((m) => m.spend.total))
  const H = 170
  const y = (v: number) => (v / max) * H
  return (
    <div className="relative">
      {average !== null && (
        <div
          className="pointer-events-none absolute right-0 left-0 border-t border-dashed border-[var(--text-muted)]"
          style={{ bottom: 38 + y(average) }}
        >
          <span className="absolute -top-[17px] right-0 bg-[var(--bg)] pl-[6px] font-mono text-[11px] text-[var(--text-muted)]">
            {averageLabel} {formatCurrencyShort(average, currency)}
          </span>
        </div>
      )}
      <div className="flex items-end gap-[8px]">
        {months.map((m) => {
          const empty = m.spend.total === 0
          const dim = selected && selected !== m.month
          const hatch = (c: string) =>
            m.complete
              ? c
              : `repeating-linear-gradient(135deg, ${c} 0 4px, transparent 4px 7px)`
          return (
            <button
              type="button"
              key={m.month}
              disabled={empty}
              onClick={() => onPick(m.month)}
              title={
                empty
                  ? `${monthTitle(m.month)}: sin datos`
                  : `${monthTitle(m.month)}: ${formatCurrencyShort(m.spend.total, currency)} (Hogar ${formatCurrencyShort(m.spend.hogar, currency)} · Personal ${formatCurrencyShort(m.spend.personal, currency)})${m.complete ? '' : ` · parcial: falta ${list(m.missing)}`}`
              }
              className={`group flex flex-1 flex-col items-center ${dim ? 'opacity-40 hover:opacity-80' : ''}`}
            >
              <span
                className="flex w-full flex-col justify-end"
                style={{ height: H }}
              >
                <span
                  className="mx-auto w-full max-w-[46px] rounded-t-[3px]"
                  style={{
                    height: y(m.spend.personal),
                    background: hatch(PERSONAL),
                    border:
                      m.complete || !m.spend.personal
                        ? undefined
                        : `1px solid ${PERSONAL}`,
                  }}
                />
                <span
                  className="mx-auto w-full max-w-[46px]"
                  style={{
                    height: y(m.spend.hogar),
                    background: hatch(HOGAR),
                    border:
                      m.complete || !m.spend.hogar
                        ? undefined
                        : `1px solid ${HOGAR}`,
                  }}
                />
              </span>
              <span
                className={`mt-[5px] text-[11.5px] ${selected === m.month ? 'font-semibold text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
              >
                {monthName(m.month).slice(0, 3)}
              </span>
              <span className="h-[14px] text-[10.5px] text-[var(--text-faint)]">
                {!empty && !m.complete ? 'parcial' : ''}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ── Hogar | Personal side by side ─────────────────────────────────────────
function PartsRow({
  value,
  base,
  caption,
  sub,
  floor,
  currency,
  onOpenHogar,
}: {
  value: Split
  base: Split | null
  caption: string
  sub: (part: 'hogar' | 'personal') => string | null
  floor: number
  currency: Currency
  onOpenHogar?: () => void
}) {
  const parts = [
    { key: 'hogar' as const, label: 'Hogar', color: HOGAR },
    { key: 'personal' as const, label: 'Personal', color: PERSONAL },
  ]
  return (
    <div>
      <div className="grid grid-cols-2 gap-[32px]">
        {parts.map((p) => (
          <div key={p.key}>
            <div className="flex items-center gap-[7px] text-[13px] font-semibold">
              <span
                className="h-[9px] w-[9px] rounded-[2px]"
                style={{ background: p.color }}
              />
              {p.label}
              <span className="font-normal text-[var(--text-muted)]">
                {value.total > 0
                  ? `${((value[p.key] / value.total) * 100).toFixed(0)}%`
                  : ''}
                {p.key === 'personal' && ' · todo lo que no es Hogar'}
              </span>
            </div>
            <div className="mt-[4px] text-[26px] font-semibold">
              <Amount value={value[p.key]} currency={currency} />
              <span className="ml-[6px] text-[14px] font-normal text-[var(--text-muted)]">
                {caption}
              </span>
            </div>
            <div className="mt-[2px] flex flex-wrap gap-x-[10px] text-[13px] text-[var(--text-muted)]">
              {p.key === 'hogar' && onOpenHogar ? (
                <button
                  type="button"
                  className="hover:text-[var(--text)] hover:underline"
                  onClick={onOpenHogar}
                >
                  {sub(p.key)} →
                </button>
              ) : (
                sub(p.key)
              )}
              {base && (
                <Delta
                  value={value[p.key]}
                  base={base[p.key]}
                  floor={floor}
                  currency={currency}
                />
              )}
            </div>
            {p.key === 'personal' && value.uncat > 0.005 && (
              <div className="mt-[2px] text-[12.5px] text-[var(--text-faint)]">
                incluye {formatCurrency(value.uncat, currency)} sin categoría
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-[14px] flex h-[8px] overflow-hidden rounded-full bg-[var(--surface-2)]">
        <span
          style={{
            width: `${(value.hogar / (value.total || 1)) * 100}%`,
            background: HOGAR,
          }}
        />
        <span
          style={{
            width: `${(value.personal / (value.total || 1)) * 100}%`,
            background: PERSONAL,
          }}
        />
      </div>
    </div>
  )
}

// ── Categories: Hogar / Personal / total, with the reference column ───────
type SortBy = 'total' | 'hogar' | 'personal'
function CategoryTable({
  lines,
  currency,
  mode,
  floor,
  onOpen,
}: {
  lines: CategoryLine[]
  currency: Currency
  mode: 'year' | 'month'
  floor: number
  onOpen?: (id: string) => void
}) {
  const [sortBy, setSortBy] = useState<SortBy>('total')
  const shown =
    sortBy === 'total'
      ? lines
      : lines
          .filter((l) => l.value[sortBy] > 0.005)
          .sort((a, b) => b.value[sortBy] - a.value[sortBy])
  const max = Math.max(1, ...shown.map((l) => l.value.total))
  const cols =
    mode === 'year'
      ? 'grid-cols-[minmax(0,1fr)_110px_110px_120px_130px]'
      : 'grid-cols-[minmax(0,1fr)_110px_110px_120px_170px]'
  return (
    <div>
      <div className="mb-[10px] flex items-center gap-[6px] text-[12.5px] text-[var(--text-muted)]">
        Ver:
        {(['total', 'hogar', 'personal'] as const).map((s) => (
          <button
            type="button"
            key={s}
            onClick={() => setSortBy(s)}
            className={`rounded-full px-[10px] py-[2px] ${sortBy === s ? 'bg-[var(--text)] text-[var(--bg)]' : 'hover:bg-[var(--surface-2)]'}`}
          >
            {s === 'total'
              ? 'Todo'
              : s === 'hogar'
                ? 'Solo Hogar'
                : 'Solo Personal'}
          </button>
        ))}
      </div>
      <div
        className={`grid ${cols} items-end gap-[8px] border-b border-[var(--border)] pb-[6px] text-[11.5px] font-semibold tracking-wide text-[var(--text-muted)] uppercase`}
      >
        <span>Categoría</span>
        <span className="text-right">Hogar</span>
        <span className="text-right">Personal</span>
        <span className="text-right">
          {mode === 'year' ? 'Por mes' : 'Total'}
        </span>
        <span className="text-right">
          {mode === 'year' ? 'En el año' : 'vs. promedio'}
        </span>
      </div>
      {shown.map((l) => (
        <button
          type="button"
          key={l.id}
          disabled={!onOpen}
          onClick={() => onOpen?.(l.id)}
          className={`grid w-full ${cols} items-center gap-[8px] border-b border-[var(--border)] py-[8px] text-left text-[14px] ${onOpen ? 'hover:bg-[var(--surface-2)]' : ''}`}
        >
          <span className="flex min-w-0 items-center gap-[9px]">
            <IconTile size="sm" color={l.color}>
              {l.icon}
            </IconTile>
            <span className="min-w-0">
              <span className="block truncate">{l.label}</span>
              <span className="mt-[3px] block h-[4px] rounded-full bg-[var(--surface-2)]">
                <span
                  className="flex h-full overflow-hidden rounded-full"
                  style={{ width: `${(l.value.total / max) * 100}%` }}
                >
                  <span
                    style={{
                      width: `${(l.value.hogar / (l.value.total || 1)) * 100}%`,
                      background: HOGAR,
                    }}
                  />
                  <span style={{ flex: 1, background: PERSONAL }} />
                </span>
              </span>
            </span>
          </span>
          <Amount
            value={l.value.hogar}
            currency={currency}
            className={`text-right text-[13px] ${sortBy === 'hogar' ? 'font-semibold' : ''}`}
          />
          <Amount
            value={l.value.personal}
            currency={currency}
            className={`text-right text-[13px] ${sortBy === 'personal' ? 'font-semibold' : ''}`}
          />
          <Amount
            value={l.value.total}
            currency={currency}
            className="text-right font-semibold"
          />
          {mode === 'year' ? (
            <Amount
              value={l.total}
              currency={currency}
              className="text-right text-[13px] text-[var(--text-muted)]"
            />
          ) : (
            <span className="flex flex-col items-end text-[12.5px]">
              <Delta
                value={l.value.total}
                base={l.baseline}
                floor={floor}
                currency={currency}
              />
              {l.baseline !== null && (
                <span className="font-mono text-[11.5px] text-[var(--text-faint)] tabular-nums">
                  prom. {formatCurrencyShort(l.baseline, currency)}
                </span>
              )}
            </span>
          )}
        </button>
      ))}
    </div>
  )
}

// ── The page ──────────────────────────────────────────────────────────────
export function ResumenNuevo({
  transactions,
  homeCurrency,
  fxRate,
  sample,
  onNavigateToTransactions,
}: {
  transactions: Transaction[]
  homeCurrency: Currency
  fxRate: number
  sample: boolean
  onNavigateToTransactions?: (filter: TransactionsFilter) => void
}) {
  const rules = useHouseholdRules()
  const model = useMemo(
    () => buildOverview(transactions, rules, homeCurrency, fxRate),
    [transactions, rules, homeCurrency, fxRate]
  )
  const defaultMonth =
    model.newestComplete ?? model.months[model.months.length - 1]?.month
  const [scale, setScale] = useState<'year' | 'month'>('year')
  const [year, setYear] = useState(defaultMonth?.slice(0, 4) ?? '')
  const [month, setMonth] = useState(defaultMonth ?? '')

  // Drill-throughs only make sense on the user's own rows.
  const drill = sample ? undefined : onNavigateToTransactions
  const period = scale === 'year' ? yearPeriod(year) : monthPeriod(month)

  const monthsWithData = model.months.map((m) => m.month)
  const step = (dir: -1 | 1) => {
    if (scale === 'year') {
      const i = model.years.indexOf(year) + dir
      if (model.years[i]) setYear(model.years[i])
    } else {
      const i = monthsWithData.indexOf(month) + dir
      if (monthsWithData[i]) {
        setMonth(monthsWithData[i])
        setYear(monthsWithData[i].slice(0, 4))
      }
    }
  }
  const canStep = (dir: -1 | 1) =>
    scale === 'year'
      ? !!model.years[model.years.indexOf(year) + dir]
      : !!monthsWithData[monthsWithData.indexOf(month) + dir]

  const y = model.year(year)
  const m = model.month(month)
  const pickMonth = (key: string) => {
    setMonth(key)
    setYear(key.slice(0, 4))
    setScale('month')
  }

  if (!defaultMonth) return null

  const reviewCount = scale === 'year' ? y.reviewCount : m.reviewCount
  const reviewNotice = reviewCount > 0 && (
    <Notice
      action="Revisar"
      onAction={
        drill && (() => drill({ review: true, reviewMode: true, period }))
      }
    >
      <strong>
        {reviewCount} {reviewCount === 1 ? 'movimiento' : 'movimientos'} por
        revisar
      </strong>{' '}
      <span className="text-[var(--text-muted)]">
        · sin categoría o con categoría dudosa; mientras tanto cuentan en
        Personal
      </span>
    </Notice>
  )
  const h2 =
    'm-0 font-[family-name:var(--font-display)] text-[19px] font-semibold'

  return (
    <div className="mx-auto max-w-[1080px] pb-[100px]">
      {/* Header: title, scale, navigator */}
      <div className="flex flex-wrap items-end justify-between gap-[12px]">
        <div>
          <h1 className="m-0 font-[family-name:var(--font-display)] text-[30px] font-semibold">
            Resumen
          </h1>
          <p className="m-0 mt-[2px] text-[13px] text-[var(--text-muted)]">
            {sample ? 'Datos de ejemplo · ' : ''}En{' '}
            {homeCurrency === 'USD' ? 'dólares' : 'pesos'} · 1 US$ = $U{' '}
            {fxRate.toLocaleString('es-UY')}
          </p>
        </div>
        <div className="flex items-center gap-[8px]">
          <div
            role="radiogroup"
            className="flex rounded-[8px] bg-[var(--surface-2)] p-[3px]"
          >
            {(['month', 'year'] as const).map((s) => (
              <button
                type="button"
                role="radio"
                aria-checked={scale === s}
                key={s}
                onClick={() => setScale(s)}
                className={`rounded-[6px] px-[12px] py-[4px] text-[13px] font-medium ${scale === s ? 'bg-[var(--card)] shadow-sm' : 'text-[var(--text-muted)]'}`}
              >
                {s === 'month' ? 'Mes' : 'Año'}
              </button>
            ))}
          </div>
          <div className="flex h-[34px] items-stretch rounded-[8px] border border-[var(--border)] bg-[var(--card)]">
            <button
              type="button"
              aria-label="Anterior"
              disabled={!canStep(-1)}
              onClick={() => step(-1)}
              className="px-[8px] disabled:opacity-30"
            >
              <ChevronLeft size={15} />
            </button>
            <span className="flex min-w-[150px] items-center justify-center border-x border-[var(--border)] px-[10px] text-[13.5px] font-semibold">
              {scale === 'year' ? year : monthTitle(month)}
            </span>
            <button
              type="button"
              aria-label="Siguiente"
              disabled={!canStep(1)}
              onClick={() => step(1)}
              className="px-[8px] disabled:opacity-30"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      </div>

      {scale === 'year' ? (
        <>
          {/* 1. The headline */}
          <section className="mt-[28px]">
            <div className="text-[30px] font-semibold">
              <Amount
                value={y.average?.split.total ?? 0}
                currency={homeCurrency}
              />
              <span className="ml-[8px] text-[16px] font-normal text-[var(--text-muted)]">
                por mes
              </span>
            </div>
            <p className="m-0 mt-[2px] text-[13.5px] text-[var(--text-muted)]">
              {y.average && y.average.n > 0
                ? `Promedio de ${y.average.n} ${y.average.n === 1 ? 'mes completo' : 'meses completos'}`
                : 'Todavía no hay meses completos: promedio de los meses con datos, provisorio'}
              {' · '}
              <Amount value={y.total.total} currency={homeCurrency} /> en {year}
            </p>
          </section>

          {/* What keeps the numbers from being trusted, said once. */}
          <div className="mt-[16px] flex flex-col gap-[6px]">
            {y.incomplete.map((im) => (
              <Notice key={im.month}>
                <strong>{monthTitle(im.month)} está incompleto</strong>{' '}
                <span className="text-[var(--text-muted)]">
                  · falta {list(im.missing) || 'algún extracto'}; no cuenta en
                  los promedios
                </span>
              </Notice>
            ))}
            {reviewNotice}
          </div>

          {/* 2. Hogar | Personal */}
          <section className="mt-[22px]">
            <PartsRow
              value={
                y.average?.split ?? {
                  hogar: 0,
                  personal: 0,
                  total: 0,
                  uncat: 0,
                }
              }
              base={null}
              caption="por mes"
              floor={0}
              currency={homeCurrency}
              sub={(p) =>
                `${formatCurrency(y.total[p], homeCurrency)} en ${year}`
              }
              onOpenHogar={
                drill &&
                (() => drill({ household: 'household', type: 'debit', period }))
              }
            />
          </section>

          {/* 3. Month by month */}
          <section className="mt-[34px]">
            <h2 className={`${h2} mb-[14px]`}>Mes a mes</h2>
            <MonthBars
              months={y.months}
              average={y.average?.split.total ?? null}
              averageLabel="promedio"
              currency={homeCurrency}
              onPick={pickMonth}
            />
          </section>

          {/* 4. Categories */}
          <section className="mt-[34px]">
            <h2 className={`${h2} mb-[10px]`}>
              Categorías{' '}
              <span className="font-[family-name:var(--font-sans)] text-[13px] font-normal text-[var(--text-muted)]">
                promedio por mes
              </span>
            </h2>
            <CategoryTable
              lines={y.categories}
              currency={homeCurrency}
              mode="year"
              floor={0}
              onOpen={
                drill &&
                ((id) => drill({ category: id, type: 'debit', period }))
              }
            />
          </section>
        </>
      ) : (
        <>
          {/* 1. The headline: the month against your average — only when
              the month is complete; a partial month is not "cheaper". */}
          <section className="mt-[28px]">
            <div className="text-[30px] font-semibold">
              <Amount value={m.spend.total} currency={homeCurrency} />
              <span className="ml-[10px] text-[16px] font-normal">
                {m.complete ? (
                  <Delta
                    value={m.spend.total}
                    base={m.baseline?.split.total ?? null}
                    floor={(m.baseline?.split.total ?? 0) * 0.03}
                    currency={homeCurrency}
                  />
                ) : (
                  <span className="text-[var(--text-muted)]">hasta ahora</span>
                )}
              </span>
            </div>
            <p className="m-0 mt-[2px] text-[13.5px] text-[var(--text-muted)]">
              {m.baseline
                ? `Tu promedio: ${formatCurrency(m.baseline.split.total, homeCurrency)} por mes (${m.baseline.n} ${m.baseline.n === 1 ? 'mes completo anterior' : 'meses completos anteriores'})`
                : 'Todavía no hay meses completos antes de este para comparar'}
            </p>
          </section>

          <div className="mt-[16px] flex flex-col gap-[6px]">
            {!m.complete && (
              <Notice>
                <strong>Mes incompleto</strong>{' '}
                <span className="text-[var(--text-muted)]">
                  · falta {list(m.missing) || 'algún extracto'}; sin
                  comparaciones hasta que esté completo
                </span>
              </Notice>
            )}
            {reviewNotice}
          </div>

          <section className="mt-[22px]">
            <PartsRow
              value={m.spend}
              base={m.complete ? (m.baseline?.split ?? null) : null}
              caption=""
              floor={(m.baseline?.split.total ?? 0) * 0.03}
              currency={homeCurrency}
              sub={(p) =>
                m.baseline
                  ? `promedio ${formatCurrency(m.baseline.split[p], homeCurrency)}`
                  : null
              }
              onOpenHogar={
                drill &&
                (() => drill({ household: 'household', type: 'debit', period }))
              }
            />
          </section>

          <section className="mt-[34px]">
            <h2 className={`${h2} mb-[14px]`}>{year}</h2>
            <MonthBars
              months={y.months}
              average={m.baseline?.split.total ?? null}
              averageLabel="tu promedio"
              selected={month}
              currency={homeCurrency}
              onPick={pickMonth}
            />
          </section>

          <section className="mt-[34px]">
            <h2 className={`${h2} mb-[10px]`}>Categorías</h2>
            <CategoryTable
              lines={
                m.complete
                  ? m.categories
                  : m.categories
                      .filter((l) => l.value.total > 0)
                      .map((l) => ({ ...l, baseline: null }))
              }
              currency={homeCurrency}
              mode="month"
              floor={(m.baseline?.split.total ?? 0) * 0.015}
              onOpen={
                drill &&
                ((id) => drill({ category: id, type: 'debit', period }))
              }
            />
          </section>
        </>
      )}
    </div>
  )
}
