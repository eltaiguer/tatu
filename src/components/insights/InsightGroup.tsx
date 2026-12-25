import { Panel } from '../ui/panel'

/** One group of insights: a panel titled by the group, its count aside. */
export function InsightGroup({
  label,
  count,
  children,
}: {
  label: string
  count: number
  children: React.ReactNode
}) {
  return (
    <Panel title={label} aside={count}>
      <ul className="m-0 list-none p-0">{children}</ul>
    </Panel>
  )
}
