import { useId, type ReactNode, type Ref } from 'react'
import { PANEL_CHROME_CLASS } from '../ui/panel'
import { cn } from '../ui/utils'

// One tab's table in a panel: a named region (sr-only h2, the band's tab
// already says it in words) over a bordered surface. `headingRef`: for a tab
// that moves focus to its heading (the last household rule deleted).
export function TablePanel({
  title,
  headingRef,
  children,
}: {
  title: string
  headingRef?: Ref<HTMLHeadingElement>
  children: ReactNode
}) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={cn(PANEL_CHROME_CLASS)}>
      <h2
        id={id}
        ref={headingRef}
        tabIndex={headingRef ? -1 : undefined}
        className="sr-only"
      >
        {title}
      </h2>
      {children}
    </section>
  )
}

// The tables' shared classes. From md a real table; below it each row is a
// grid of two lines (`order` + spans per cell place the pieces), the header
// row hidden. A row cell sets its own phone placement.
export const TABLE_CLASS = 'block w-full md:table md:border-collapse'
export const THEAD_CLASS = 'hidden md:table-header-group'
export const TBODY_CLASS = 'block md:table-row-group'
export const TH_CLASS =
  'px-4 py-3 text-left text-label font-bold uppercase tracking-[0.05em] text-muted-foreground'
export const TR_CLASS =
  'grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-3 gap-y-1 border-b border-border px-4 py-3 last:border-b-0 md:table-row md:px-0 md:py-0'
export const TD_CLASS = 'md:table-cell md:px-4 md:py-3 md:align-middle'
