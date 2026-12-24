import { Link, useLocation } from 'react-router-dom'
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
// navigates on a plain click (a modified or middle click still opens it in a
// new tab). `belowActions`: the band also holds actions, so the tabs stay on
// their own last row until `xl` (title, actions, tabs) instead of sitting
// beside the title from `sm`; the loading skeleton uses the same classes.
// Where the tabs sit in a band that has actions: its last row, then right
// after the title from `xl`. Shared with the loading skeleton.
export const TABS_BELOW_ACTIONS_CLASS =
  'order-last w-full xl:order-none xl:w-auto'
const TABS_BESIDE_TITLE_CLASS = 'order-last w-full sm:order-none sm:w-auto'

export function PageTabs({
  label,
  items,
  replace = true,
  belowActions = false,
}: {
  label: string
  items: PageTab[]
  replace?: boolean
  belowActions?: boolean
}) {
  const location = useLocation()
  // The current tab points at this very page (path, filters, period), so a
  // new tab opened from it is a copy, not the page's bare form.
  const here = location.pathname + location.search
  return (
    <nav
      aria-label={label}
      className={cn(
        'flex items-stretch gap-5 overflow-x-auto',
        belowActions ? TABS_BELOW_ACTIONS_CLASS : TABS_BESIDE_TITLE_CLASS
      )}
    >
      {items.map((tab) => (
        <Link
          key={tab.to}
          to={tab.current ? here : tab.to}
          replace={replace}
          onClick={(event) => {
            const plain =
              event.button === 0 &&
              !(
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              )
            if (tab.current && plain) event.preventDefault()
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
