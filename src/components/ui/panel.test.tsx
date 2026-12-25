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

  it('can sit one level down, under another section', () => {
    render(
      <Panel title="Cobertura" headingLevel={3}>
        <p>x</p>
      </Panel>
    )
    expect(
      screen.getByRole('heading', { level: 3, name: 'Cobertura' })
    ).toBeInTheDocument()
  })

  it('shows an aside after the title and actions in the header, both optional', () => {
    render(
      <Panel
        title="Categorías"
        aside="2025"
        actions={<button type="button">Ver</button>}
      >
        <p>Cuerpo</p>
      </Panel>
    )

    const region = screen.getByRole('region', { name: 'Categorías' })
    expect(within(region).getByText('2025')).toBeInTheDocument()
    expect(within(region).getByRole('button', { name: 'Ver' })).toBeVisible()
    // The aside is not part of the heading's name: the region keeps its name.
    expect(
      within(region).getByRole('heading', { level: 2 })
    ).toHaveAccessibleName('Categorías')
  })

  it('has only the title when given neither', () => {
    render(
      <Panel title="Apariencia">
        <p>Tema</p>
      </Panel>
    )
    const region = screen.getByRole('region', { name: 'Apariencia' })
    expect(within(region).queryByRole('button')).toBeNull()
    expect(within(region).getAllByRole('heading')).toHaveLength(1)
    // Only the title and the body: nothing beside the title.
    expect(
      within(region).getByRole('heading', { level: 2 }).parentElement
    ).toHaveTextContent(/^Apariencia$/)
  })
})
