import { gastosTabs } from '../services/filters/gastos-tabs'
import { PageTabs } from './ui/page-tabs'

// The tabs of the Gastos page (ADR-0009), in the band of both views. Each view
// says which tab it is and the period it shows; the link to the other tab
// carries that period.
export function GastosTabs(props: Parameters<typeof gastosTabs>[0]) {
  const links = gastosTabs(props)
  return (
    <PageTabs
      label="Gastos"
      replace={false}
      belowActions
      items={[
        {
          label: 'Resumen',
          to: links.resumen,
          current: props.from === 'resumen',
        },
        {
          label: 'Movimientos',
          to: links.movimientos,
          current: props.from === 'movimientos',
        },
      ]}
    />
  )
}
