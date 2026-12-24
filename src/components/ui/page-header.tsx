import type { ReactNode } from 'react'
import { cn } from './utils'

// The one page-title treatment for every view: a band across the top of the
// page (surface fill, hairline under it) holding the title in the display
// font, an optional `tabs` slot right after it and the actions pushed to the
// right, wrapping below the title on narrow screens. The band is full-bleed:
// its content stays in the page column, while the fill and hairline are drawn
// with a huge spread shadow clipped to the box (a pseudo-element that wide
// would add horizontal scroll). No outer margin — the view spaces what follows.
export function PageHeader({
  title,
  tabs,
  actions,
  className,
}: {
  title: ReactNode
  tabs?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <header
      className={cn(
        'flex flex-wrap items-center gap-x-6 gap-y-3 bg-[var(--surface)] py-4',
        '[box-shadow:0_0_0_100vmax_var(--surface),0_1px_0_100vmax_var(--border)] [clip-path:inset(0_-100vmax_-1px_-100vmax)]',
        className
      )}
    >
      <h1 className="m-0 font-display text-page leading-tight font-semibold tracking-[-0.02em]">
        {title}
      </h1>
      {tabs}
      {actions && (
        <div className="ml-auto flex flex-wrap items-center gap-2.5">
          {actions}
        </div>
      )}
    </header>
  )
}
