import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PageHeader } from './page-header'

describe('PageHeader', () => {
  it('renders one title', () => {
    render(<PageHeader title="Transacciones" />)

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(
      screen.getByRole('heading', { level: 1, name: 'Transacciones' })
    ).toBeInTheDocument()
  })

  it('renders the tabs and the actions in the band', () => {
    render(
      <PageHeader
        title="Insights"
        tabs={<nav aria-label="Modo">tabs here</nav>}
        actions={<button type="button">Exportar</button>}
      />
    )

    const band = screen.getByRole('banner')
    expect(band).toContainElement(screen.getByRole('navigation'))
    expect(band).toContainElement(
      screen.getByRole('button', { name: 'Exportar' })
    )
  })
})
