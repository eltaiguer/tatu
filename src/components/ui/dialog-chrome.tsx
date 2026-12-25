import type { ComponentProps, ReactNode } from 'react'
import { cn } from './utils'

// The parts of the dialog chrome that Dialog and AlertDialog share, so the two
// cannot drift: the header band, the scrolling body and the footer bar.
export const DIALOG_HEADER_CLASS =
  'flex shrink-0 flex-col gap-1.5 border-b border-[var(--border)] px-6 pt-6 pb-4 text-left'

export const DIALOG_BODY_CLASS = 'min-h-0 flex-1 overflow-y-auto px-6 py-4'

const DIALOG_FOOTER_CLASS =
  'flex shrink-0 flex-col gap-3 border-t border-[var(--border)] px-6 py-4 sm:flex-row sm:items-center sm:justify-end'

/**
 * The footer bar: the actions on the right (the primary last, on top below
 * sm), and `start`, a note or a secondary action, on the left.
 */
export type DialogFooterProps = Omit<ComponentProps<'div'>, 'slot'> & {
  start?: ReactNode
}

export function DialogFooterBar({
  slotName,
  start,
  className,
  children,
  ...props
}: ComponentProps<'div'> & { slotName: string; start?: ReactNode }) {
  const hasStart = start != null && start !== false
  return (
    <div
      data-slot={slotName}
      className={cn(
        DIALOG_FOOTER_CLASS,
        hasStart && 'sm:justify-between',
        className
      )}
      {...props}
    >
      {hasStart && (
        <div data-slot={`${slotName}-start`} className="min-w-0">
          {start}
        </div>
      )}
      <div
        data-slot={`${slotName}-actions`}
        className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"
      >
        {children}
      </div>
    </div>
  )
}
