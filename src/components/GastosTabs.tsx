import type { UrlPeriod } from '../models'
import { gastosTabs } from '../services/filters/gastos-tabs'
import type { ResumenPeriod } from '../services/filters/resumen-period'
import { PageTabs } from './ui/page-tabs'

// The tabs of the Gastos page (ADR-0009), in the band of both views. Each view
// passes the period it is showing; the link to the other tab carries it.
export function GastosTabs(
  props:
    | { current: 'resumen'; period?: ResumenPeriod }
    | { current: 'movimientos'; period?: UrlPeriod }
) {
  const links =
    props.current === 'resumen'
      ? gastosTabs({ resumen: props.period })
      : gastosTabs({ movimientos: props.period })
  return (
    <PageTabs
      label="Gastos"
      replace={false}
      withActions
      items={[
        {
          label: 'Resumen',
          to: links.resumen,
          current: props.current === 'resumen',
        },
        {
          label: 'Movimientos',
          to: links.movimientos,
          current: props.current === 'movimientos',
        },
      ]}
    />
  )
}
