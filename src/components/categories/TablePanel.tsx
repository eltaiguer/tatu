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

// The tables' shared classes. From md a real table; below it each row is two
// lines (a flex row that wraps: `order` places the cells, an empty ::after at
// order 3 is the line break), the header row hidden. A row cell sets its own
// phone placement; widths that keep the second line's cells in line from row
// to row are `max-md:` so the table cells are left alone.
export const TABLE_CLASS = 'block w-full md:table md:border-collapse'
export const THEAD_CLASS = 'hidden md:table-header-group'
export const TBODY_CLASS = 'block md:table-row-group'
export const TH_CLASS =
  'px-4 py-3 text-left text-label font-bold uppercase tracking-[0.05em] text-muted-foreground'
export const TR_CLASS =
  "flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-4 py-3 after:order-3 after:h-0 after:basis-full after:content-[''] last:border-b-0 md:table-row md:px-0 md:py-0 md:after:hidden"
export const TD_CLASS = 'md:table-cell md:px-4 md:py-3 md:align-middle'

export interface TableColumn {
  label: string
  align?: 'center' | 'right'
}

// The header row every table shares: its columns, then an unlabeled actions
// column (named for screen readers). Hidden below md, where rows are cards.
export function TableHead({ columns }: { columns: TableColumn[] }) {
  return (
    <thead className={THEAD_CLASS}>
      <tr className="border-b border-border bg-muted/50">
        {columns.map(({ label, align }) => (
          <th
            key={label}
            scope="col"
            className={cn(
              TH_CLASS,
              align === 'center' && 'text-center',
              align === 'right' && 'text-right'
            )}
          >
            {label}
          </th>
        ))}
        <th scope="col" className={cn(TH_CLASS, 'text-right')}>
          <span className="sr-only">Acciones</span>
        </th>
      </tr>
    </thead>
  )
}
