import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { Panel } from './panel'

describe('Panel', () => {
  it('is a region named by its level-2 heading, which holds the content', () => {
    render(
      <Panel title="Apariencia">
        <p>Tema</p>
      </Panel>
    )

    const region = screen.getByRole('region', { name: 'Apariencia' })
    expect(
      within(region).getByRole('heading', { level: 2, name: 'Apariencia' })
    ).toBeInTheDocument()
    expect(within(region).getByText('Tema')).toBeInTheDocument()
  })

  it('shows the aside beside the heading, inside the panel', () => {
    render(
      <Panel title="Datos" aside={<button type="button">Ayuda</button>}>
        <p>filas</p>
      </Panel>
    )

    const region = screen.getByRole('region', { name: 'Datos' })
    expect(
      within(region).getByRole('button', { name: 'Ayuda' })
    ).toBeInTheDocument()
  })
})
