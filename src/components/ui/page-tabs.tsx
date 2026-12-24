import { Link } from 'react-router-dom'
import { cn } from './utils'

export interface PageTab {
  label: string
  to: string
  current: boolean
}

// Tabs for the page header band: plain links (not an ARIA tablist), so the
// browser's back and forward move between them. The current one is brand
// coloured with a 2px underline on the band's bottom edge. The header
// stretches the row to the band's height; each link carries the vertical
// padding. Narrow screens: its own full-width row under the title, scrolling
// sideways if the tabs do not fit (hence the inset focus ring).
export function PageTabs({
  label,
  items,
}: {
  label: string
  items: PageTab[]
}) {
  return (
    <nav
      aria-label={label}
      className="order-last flex w-full items-stretch gap-5 overflow-x-auto sm:order-none sm:w-auto"
    >
      {items.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          replace
          aria-current={tab.current ? 'page' : undefined}
          className={cn(
            'flex shrink-0 items-center border-b-2 px-0.5 pt-4 pb-[14px] text-body font-medium whitespace-nowrap outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
            tab.current
              ? 'border-[var(--brand)] font-semibold text-brand-text'
              : 'border-transparent text-text-muted hover:text-text'
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}
