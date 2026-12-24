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
//
// `replace` (default) rewrites the history entry: the tabs are modes of one
// page (Insights). Pass `replace={false}` when they are pages of different
// kinds, so Back returns to the other tab (Gastos). The current tab never
// navigates either way. `withActions`: the band also holds actions, so the
// tabs stay on their own last row until `xl` (title, actions, tabs) instead of
// sitting beside the title from `sm`.
export function PageTabs({
  label,
  items,
  replace = true,
  withActions = false,
}: {
  label: string
  items: PageTab[]
  replace?: boolean
  withActions?: boolean
}) {
  return (
    <nav
      aria-label={label}
      className={cn(
        'order-last flex w-full items-stretch gap-5 overflow-x-auto',
        withActions ? 'xl:order-none xl:w-auto' : 'sm:order-none sm:w-auto'
      )}
    >
      {items.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          replace={replace}
          onClick={(event) => {
            if (tab.current) event.preventDefault()
          }}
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
