import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { StatStrip, StatTile } from './stat-strip'

describe('StatStrip', () => {
  it('is a region named by its label, holding its tiles in order', () => {
    render(
      <StatStrip label="Resumen de 2025">
        <StatTile label="Gasto" figure={<span>US$ 10,00</span>} />
        <StatTile label="Ingresos" figure={<span>US$ 20,00</span>} />
      </StatStrip>
    )

    const region = screen.getByRole('region', { name: 'Resumen de 2025' })
    const labels = within(region)
      .getAllByText(/^(Gasto|Ingresos)$/)
      .map((el) => el.textContent)
    expect(labels).toEqual(['Gasto', 'Ingresos'])
    expect(within(region).getByText('US$ 10,00')).toBeInTheDocument()
  })

  it('shows the footer under the tiles when given, and nothing when not', () => {
    const { rerender } = render(
      <StatStrip label="Resumen" footer={<p>La barra</p>}>
        <StatTile label="Gasto" figure="1" />
      </StatStrip>
    )
    expect(screen.getByText('La barra')).toBeInTheDocument()

    rerender(
      <StatStrip label="Resumen">
        <StatTile label="Gasto" figure="1" />
      </StatStrip>
    )
    expect(screen.queryByText('La barra')).toBeNull()
  })
})

describe('StatTile', () => {
  it('shows the colour swatch only when given one, hidden from assistive tech', () => {
    const { container, rerender } = render(
      <StatTile label="Hogar" swatch="#123456" figure="1" />
    )
    // The swatch is decoration: its only trace is an aria-hidden box.
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(1)

    rerender(<StatTile label="Hogar" figure="1" />)
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(0)
  })

  it('renders its sub lines under the figure', () => {
    render(
      <StatTile label="Hogar" figure="1" sub={<span>75% del gasto</span>} />
    )
    expect(screen.getByText('75% del gasto')).toBeInTheDocument()
  })

  it('puts every tile in one row from xl, as many columns as tiles', () => {
    render(
      <StatStrip label="Resumen">
        <StatTile label="A" figure="1" />
        <StatTile label="B" figure="2" />
        <StatTile label="C" figure="3" />
      </StatStrip>
    )
    const grid = screen.getByText('A').closest('[style]') as HTMLElement
    expect(grid.style.getPropertyValue('--stat-columns')).toBe('3')
  })
})
