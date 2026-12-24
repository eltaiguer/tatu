import { Children, useId, type CSSProperties, type ReactNode } from 'react'
import { cn } from './utils'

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
  className,
}: {
  label: string
  children: ReactNode
  footer?: ReactNode
  className?: string
}) {
  const columns = Children.toArray(children).length
  const id = useId()
  return (
    <section
      aria-labelledby={id}
      className={cn(
        'overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-card text-card-foreground shadow-[var(--shadow-sm)]',
        className
      )}
    >
      <h2 id={id} className="sr-only">
        {label}
      </h2>
      <div className="overflow-hidden">
        <div
          className="-mt-px -ml-px grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-[repeat(var(--stat-columns),minmax(0,1fr))]"
          style={{ '--stat-columns': columns } as CSSProperties}
        >
          {children}
        </div>
      </div>
      {footer && (
        <div className="border-t border-[var(--border)] px-6 py-4">
          {footer}
        </div>
      )}
    </section>
  )
}

// One figure of a StatStrip: a small muted label (with the colour of the part
// it names, if any), the figure, then quiet lines under it.
export function StatTile({
  label,
  figure,
  sub,
  swatch,
}: {
  label: string
  figure: ReactNode
  sub?: ReactNode
  swatch?: string
}) {
  return (
    <div className="min-w-0 border-t border-l border-[var(--border)] px-5 py-4">
      <div className="flex items-center gap-2 text-small font-semibold text-muted-foreground">
        {swatch && (
          <span
            data-swatch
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
