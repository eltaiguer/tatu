// Categorías of the period as a panel: the "Ver: Todo / Solo Hogar / Solo
// Personal" toggle sits in the panel's header, and the table runs edge to edge
// below it. This wrapper owns the view so Resumen's page does not.

import { useState } from 'react'
import {
  HOGAR_LABEL,
  PERSONAL_LABEL,
} from '../../services/household/household-copy'
import { Panel } from '../ui/panel'
import { SegmentedToggle } from '../ui/segmented-toggle'
import { CategoryTable, type CategoryView } from './CategoryTable'

const VIEWS = [
  { value: 'all', label: 'Todo' },
  { value: 'hogar', label: `Solo ${HOGAR_LABEL}` },
  { value: 'personal', label: `Solo ${PERSONAL_LABEL}` },
] as const

type TableProps = Omit<Parameters<typeof CategoryTable>[0], 'view'>

export function CategoriesPanel(props: TableProps) {
  const [view, setView] = useState<CategoryView>('all')
  return (
    <Panel
      title="Categorías"
      aside={props.periodLabel}
      actions={
        <SegmentedToggle
          aria-label="Categorías: ver"
          size="sm"
          options={VIEWS}
          value={view}
          onChange={setView}
        />
      }
    >
      <CategoryTable {...props} view={view} />
    </Panel>
  )
}
