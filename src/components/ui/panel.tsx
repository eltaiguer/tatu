import { useId, type ReactNode } from 'react'
import { cn } from './utils'

// A bordered card whose head sits inside it: a display-font h2, an optional
// `aside` on the right, a hairline, then the content (rows) edge to edge. A
// named region, like Section, so the outline runs page h1 → panel h2.
export function Panel({
  title,
  aside,
  children,
  className,
}: {
  title: string
  aside?: ReactNode
  children: ReactNode
  className?: string
}) {
  const id = useId()
  return (
    <section
      aria-labelledby={id}
      className={cn(
        'overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-card text-card-foreground shadow-[var(--shadow-sm)]',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-[var(--border)] px-6 py-4">
        <h2
          id={id}
          className="m-0 font-display text-subhead leading-tight font-semibold tracking-[-0.01em]"
        >
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  )
}
