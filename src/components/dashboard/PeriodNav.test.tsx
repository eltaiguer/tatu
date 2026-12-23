import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PeriodNav } from './PeriodNav'

const year = { scale: 'year', year: '2025' } as const
const month = { scale: 'month', month: '2025-11' } as const

function setup(
  props: Partial<Parameters<typeof PeriodNav>[0]> = {}
): Required<Pick<Parameters<typeof PeriodNav>[0], 'onScale' | 'onStep'>> {
  const onScale = vi.fn()
  const onStep = vi.fn()
  render(
    <PeriodNav
      period={year}
      label="2025"
      onScale={onScale}
      onStep={onStep}
      canStep={{ back: true, forward: true }}
      {...props}
    />
  )
  return { onScale, onStep }
}

describe('PeriodNav', () => {
  it('names the stepper after the scale', () => {
    setup()
    expect(
      screen.getByRole('button', { name: 'Año anterior' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Año siguiente' })
    ).toBeInTheDocument()
  })

  it('names the stepper for months in Mes', () => {
    setup({ period: month, label: 'noviembre de 2025' })
    expect(
      screen.getByRole('button', { name: 'Mes anterior' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Mes siguiente' })
    ).toBeInTheDocument()
  })

  it('offers the scale as a radiogroup and calls back', () => {
    const { onScale } = setup()
    const group = screen.getByRole('radiogroup', { name: 'Escala' })
    expect(group).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Año' })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: 'Mes' }))
    expect(onScale).toHaveBeenCalledWith('month')
  })

  it('moves the scale with the arrow keys', async () => {
    const { onScale } = setup()
    screen.getByRole('radio', { name: 'Año' }).focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(onScale).toHaveBeenCalledWith('month')
  })

  it('steps back and forward', () => {
    const { onStep } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Año anterior' }))
    fireEvent.click(screen.getByRole('button', { name: 'Año siguiente' }))
    expect(onStep).toHaveBeenNthCalledWith(1, -1)
    expect(onStep).toHaveBeenNthCalledWith(2, 1)
  })

  it('shows the label in a polite live region', () => {
    setup({ label: '2025' })
    const label = screen.getByText('2025')
    expect(label).toHaveAttribute('aria-live', 'polite')
  })

  it('at an end the button is aria-disabled, still focusable, and ignores clicks', async () => {
    const { onStep } = setup({ canStep: { back: false, forward: true } })
    const back = screen.getByRole('button', { name: 'Año anterior' })
    expect(back).toHaveAttribute('aria-disabled', 'true')
    expect(back).not.toBeDisabled()
    back.focus()
    expect(back).toHaveFocus()
    fireEvent.click(back)
    expect(onStep).not.toHaveBeenCalled()
  })
})
