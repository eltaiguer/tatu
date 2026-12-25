import { useId, type ReactNode } from 'react'
import { cn } from './utils'

// The look of a panel's box (radius, border, background, shadow) without a
// clip: for a panel whose popovers must open past its edge (the Movimientos
// table).
export const PANEL_SURFACE_CLASS =
  'rounded-[var(--radius-md)] border border-[var(--border)] bg-card text-card-foreground shadow-[var(--shadow-sm)]'

// The look of a panel's box, shared by StatStrip and the loading skeletons.
export const PANEL_CHROME_CLASS = `overflow-hidden ${PANEL_SURFACE_CLASS}`

// A bordered card whose head sits inside it: a display-font heading (h2 by
// default, see `headingLevel`), a hairline, then the content (rows) edge to
// edge. A named region, like Section, so the outline runs page h1 → panel h2.
export function Panel({
  title,
  aside,
  actions,
  children,
  className,
  headingLevel = 2,
}: {
  title: string
  // Muted small text after the title (e.g. the period the panel covers).
  aside?: ReactNode
  // Controls pushed to the right of the header.
  actions?: ReactNode
  children: ReactNode
  className?: string
  // A panel nested under another section's h2 (the dev tools) uses 3.
  headingLevel?: 2 | 3
}) {
  const id = useId()
  const Heading = `h${headingLevel}` as const
  return (
    <section aria-labelledby={id} className={cn(PANEL_CHROME_CLASS, className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--border)] px-6 py-4">
        <div className="flex min-w-0 items-baseline gap-x-3">
          <Heading
            id={id}
            className="m-0 font-display text-subhead leading-tight font-semibold tracking-[-0.01em]"
          >
            {title}
          </Heading>
          {aside && (
            <span className="shrink-0 text-small text-[var(--text-faint)]">
              {aside}
            </span>
          )}
        </div>
        {actions && <div className="ml-auto">{actions}</div>}
      </div>
      {children}
    </section>
  )
}
