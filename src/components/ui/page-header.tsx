import type { ReactNode } from 'react'
import { cn } from './utils'

// The one page-title treatment for every view: a band across the top of the
// page (surface fill, hairline under it) holding the title in the display
// font, an optional `tabs` slot right after it and the actions pushed to the
// right, wrapping below the title on narrow screens. The header owns the
// band's height: the title, the tabs and the actions carry their own vertical
// padding, so the tabs stretch to the band's bottom edge.
//
// The band is full-bleed: its content stays in the page column while a layer
// behind it (`::before`, one viewport wide, centred) paints the fill and the
// hairline. Nothing here clips, so a popover opened from the actions (the
// month picker) shows in full; `main` clips the layer's overflow sideways.
// 24px (mb-[24px]; rem is 15px here) separate the band from the page's first line, on every view.
// The band's box and its full-bleed layer, shared with the loading skeleton so
// the page does not jump when the real header replaces it. `z-10` (not
// `isolate`) makes the header a stacking context above the page's positioned
// controls, so a popover opened from the band (the month grid) is not painted
// under, or clicked through to, the filter bar below it; `before:-z-10` stays
// inside it. It is still under the sidebar, top bar and dialogs (z-40, z-50).
export const BAND_CLASS =
  "relative z-10 mb-[24px] flex flex-wrap items-stretch gap-x-6 before:absolute before:inset-y-0 before:left-1/2 before:-z-10 before:w-screen before:-translate-x-1/2 before:border-b before:border-[var(--border)] before:bg-[var(--surface)] before:content-['']"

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
    <header className={cn(BAND_CLASS, className)}>
      <h1 className="m-0 py-4 font-display text-page leading-tight font-semibold tracking-[-0.02em]">
        {title}
      </h1>
      {tabs}
      {actions && (
        <div className="ml-auto flex flex-wrap items-center gap-2.5 py-3">
          {actions}
        </div>
      )}
    </header>
  )
}
