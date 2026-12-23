// The two controls of Resumen's header: the scale (Año · Mes) and the stepper
// (‹ label ›). At an end a step button is `aria-disabled`, not `disabled`: a
// focused button that becomes disabled drops keyboard focus to <body>.

import { ChevronLeft, ChevronRight } from 'lucide-react'
import type {
  ResumenPeriod,
  ResumenScale,
} from '../../services/filters/resumen-period'
import { SegmentedToggle } from '../ui/segmented-toggle'

const SCALES = [
  { value: 'year', label: 'Año' },
  { value: 'month', label: 'Mes' },
] as const

function StepButton({
  name,
  enabled,
  onClick,
  children,
}: {
  name: string
  enabled: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={name}
      aria-disabled={enabled ? undefined : true}
      onClick={() => {
        if (enabled) onClick()
      }}
      className={`grid h-8 w-8 place-items-center rounded-md border border-[var(--border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        enabled
          ? 'hover:bg-muted/60'
          : 'cursor-default text-[var(--text-faint)] opacity-50'
      }`}
    >
      {children}
    </button>
  )
}

export function PeriodNav({
  period,
  label,
  onScale,
  onStep,
  canStep,
}: {
  period: ResumenPeriod
  label: string
  onScale: (scale: ResumenScale) => void
  onStep: (dir: -1 | 1) => void
  canStep: { back: boolean; forward: boolean }
}) {
  const noun = period.scale === 'year' ? 'Año' : 'Mes'
  return (
    <>
      <SegmentedToggle
        aria-label="Escala"
        options={SCALES}
        value={period.scale}
        onChange={onScale}
      />
      <div className="flex items-center gap-1.5">
        <StepButton
          name={`${noun} anterior`}
          enabled={canStep.back}
          onClick={() => onStep(-1)}
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </StepButton>
        <span
          aria-live="polite"
          className="min-w-[8.5rem] text-center text-body font-medium"
        >
          {label}
        </span>
        <StepButton
          name={`${noun} siguiente`}
          enabled={canStep.forward}
          onClick={() => onStep(1)}
        >
          <ChevronRight size={16} aria-hidden="true" />
        </StepButton>
      </div>
    </>
  )
}
