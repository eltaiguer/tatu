import type { ReactNode } from 'react'
import { cn } from './utils'

// One row of a settings panel: the label and its explanation on the left, the
// control on the right, a hairline between rows. `tone="danger"` colours the
// label for a destructive action.
export function SettingRow({
  label,
  description,
  control,
  tone = 'default',
}: {
  label: string
  description?: ReactNode
  control: ReactNode
  tone?: 'default' | 'danger'
}) {
  return (
    <div className="flex items-center justify-between gap-[24px] border-b border-[var(--border)] px-[24px] py-[16px] last:border-b-0">
      <div>
        <div
          data-tone={tone}
          className={cn(
            'text-body font-semibold',
            tone === 'danger' ? 'text-[var(--neg)]' : 'text-[var(--text)]'
          )}
        >
          {label}
        </div>
        {description && (
          <div className="mt-[2px] text-label text-[var(--text-muted)]">
            {description}
          </div>
        )}
      </div>
      {control}
    </div>
  )
}
