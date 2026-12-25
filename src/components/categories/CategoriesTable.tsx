import type { ReactNode } from 'react'
import { TABLE_CLASS, TBODY_CLASS, TableHead, TablePanel } from './TablePanel'

// The Categorías tab's table: its panel, header row and the rows it is given.
export function CategoriesTable({ children }: { children: ReactNode }) {
  return (
    <TablePanel title="Tus categorías">
      <table className={TABLE_CLASS}>
        <TableHead
          columns={[
            { label: 'Categoría' },
            { label: 'Hogar', align: 'center' },
            { label: 'Movimientos' },
            { label: 'Gasto total', align: 'right' },
          ]}
        />
        <tbody className={TBODY_CLASS}>{children}</tbody>
      </table>
    </TablePanel>
  )
}
