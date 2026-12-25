import type { ReactNode } from 'react'
import {
  TABLE_CLASS,
  TBODY_CLASS,
  THEAD_CLASS,
  TH_CLASS,
  TablePanel,
} from './TablePanel'
import { cn } from '../ui/utils'

// The Categorías tab's table: its panel, header row and the rows it is given.
export function CategoriesTable({ children }: { children: ReactNode }) {
  return (
    <TablePanel title="Tus categorías">
      <table className={TABLE_CLASS}>
        <thead className={THEAD_CLASS}>
          <tr className="border-b border-border bg-muted/50">
            <th scope="col" className={TH_CLASS}>
              Categoría
            </th>
            <th scope="col" className={cn(TH_CLASS, 'text-center')}>
              Hogar
            </th>
            <th scope="col" className={TH_CLASS}>
              Movimientos
            </th>
            <th scope="col" className={cn(TH_CLASS, 'text-right')}>
              Gasto total
            </th>
            <th scope="col" className={cn(TH_CLASS, 'text-right')}>
              <span className="sr-only">Acciones</span>
            </th>
          </tr>
        </thead>
        <tbody className={TBODY_CLASS}>{children}</tbody>
      </table>
    </TablePanel>
  )
}
