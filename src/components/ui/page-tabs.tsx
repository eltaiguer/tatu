import { Link } from 'react-router-dom'
import { cn } from './utils'

export interface PageTab {
  label: string
  to: string
  current: boolean
}

// Tabs for the page header band: plain links (not an ARIA tablist), so the
// browser's back and forward move between them. The current one is brand
// coloured with a 2px underline on the band's bottom edge.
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
      className="-my-4 flex items-stretch gap-5 self-stretch"
    >
      {items.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          replace
          aria-current={tab.current ? 'page' : undefined}
          className={cn(
            'flex items-center border-b-2 px-0.5 text-body font-medium outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]',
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
