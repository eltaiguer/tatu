import { Children, useId, type CSSProperties, type ReactNode } from 'react'
import { PANEL_CHROME_CLASS } from './panel'
import { cn } from './utils'
import { fitMonoFontSize } from '../../utils/formatting'

// A row of figures in one panel: tiles side by side, split by hairlines, with
// an optional footer under them (e.g. a share bar). Wraps to 2 columns below
// `sm`, 3 from `sm`, and puts every tile in one row from `xl`. A named region,
// like Panel, but with no visible header: its `label` is a visually hidden
// level-2 heading, so the outline still runs page h1 → h2.
//
// Hairlines: each tile draws its top and left edge and the grid is pulled up
// and left by 1px inside an overflow-hidden box, so a line shows only between
// two tiles, never on the panel's own edge.
export function StatStrip({
  label,
  children,
  footer,
}: {
  label: string
  children: ReactNode
  footer?: ReactNode
}) {
  const columns = Children.toArray(children).length
  const id = useId()
  return (
    <section aria-labelledby={id} className={PANEL_CHROME_CLASS}>
      <h2 id={id} className="sr-only">
        {label}
      </h2>
      <StatGrid columns={columns}>{children}</StatGrid>
      {footer && (
        <div className="border-t border-[var(--border)] px-6 py-4">
          {footer}
        </div>
      )}
    </section>
  )
}

// The grid of a strip's tiles, shared with its loading shape so the two can't
// drift (an empty column of the skeleton would show as a grey cell).
export function StatGrid({
  columns,
  children,
}: {
  columns: number
  children: ReactNode
}) {
  return (
    <div className="overflow-hidden">
      <div
        className="-mt-px -ml-px grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-[repeat(var(--stat-columns),minmax(0,1fr))]"
        style={{ '--stat-columns': columns } as CSSProperties}
      >
        {children}
      </div>
    </div>
  )
}

// The edges a tile draws (its top and left hairline) and its padding.
export const STAT_TILE_CLASS =
  'min-w-0 border-t border-l border-[var(--border)] px-5 py-4'

// One figure of a StatStrip: a small muted label (with the colour of the part
// it names, if any), the figure, then quiet lines under it.
export function StatTile({
  label,
  figure,
  sub,
  swatch,
  single = false,
}: {
  label: string
  figure: ReactNode
  sub?: ReactNode
  swatch?: string
  // The only tile of its strip: spans every column, at every width.
  single?: boolean
}) {
  return (
    <div className={cn(STAT_TILE_CLASS, single && 'col-span-full')}>
      <div className="flex items-center gap-2 text-small font-semibold text-muted-foreground">
        {swatch && (
          <span
            aria-hidden="true"
            className="h-[9px] w-[9px] shrink-0 rounded-[2px]"
            style={{ background: swatch }}
          />
        )}
        {label}
      </div>
      <div className="mt-1">{figure}</div>
      {sub && (
        <div className="mt-1 space-y-0.5 text-small text-muted-foreground">
          {sub}
        </div>
      )}
    </div>
  )
}

// The largest figure of a strip, in px: every figure of one strip shares the
// size that fits its longest text in a tile.
export const FIGURE_MAX_PX = 26

/** One font size for a whole strip, from its longest figure text. */
export function fitStatFigures(texts: string[]): string {
  return fitMonoFontSize(
    texts.reduce((a, b) => (b.length > a.length ? b : a)),
    FIGURE_MAX_PX
  )
}

// A figure that shrinks to its tile instead of wrapping or spilling into the
// next one: the wrapper is the size container, `fit` the strip's one size.
// `wrap` puts the amount (and `note`) inside something else, e.g. a drill
// button; by default a plain padded block.
export function StatFigure({
  text,
  fit,
  className = '',
  color,
  note,
  wrap = (content) => <div className="py-0.5">{content}</div>,
}: {
  text: string
  fit: string
  className?: string
  color?: string
  // A quiet line inside `wrap` (Ingresos' "incluye … sin categoría").
  note?: ReactNode
  wrap?: (content: ReactNode) => ReactNode
}) {
  const content = (
    <>
      <span
        data-amount
        className={`font-mono font-semibold whitespace-nowrap tabular-nums ${className}`}
        style={
          {
            '--amt': fit,
            fontSize: 'var(--amt)',
            ...(color && { color }),
          } as CSSProperties
        }
      >
        {text}
      </span>
      {note}
    </>
  )
  return <div style={{ containerType: 'inline-size' }}>{wrap(content)}</div>
}
