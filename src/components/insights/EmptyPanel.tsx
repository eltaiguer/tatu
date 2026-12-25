import type { LucideIcon } from 'lucide-react'
import { Card } from '../ui/card'
import { PANEL_CHROME_CLASS } from '../ui/panel'

/** An Insights state with nothing to list: icon, title, text and an action. */
export function EmptyPanel({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon
  title: string
  children: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <Card
      className={`${PANEL_CHROME_CLASS} items-center space-y-4 p-8 text-center`}
    >
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
        <Icon className="text-primary" size={28} aria-hidden="true" />
      </div>
      <div>
        <h2 className="mb-2">{title}</h2>
        {children}
      </div>
      {action}
    </Card>
  )
}
