import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SettingRow } from './setting-row'

describe('SettingRow', () => {
  it('shows the label and description on the left and the control on the right', () => {
    render(
      <SettingRow
        label="Tema"
        description="Claro u oscuro"
        control={<button type="button">Cambiar</button>}
      />
    )
    const label = screen.getByText('Tema')
    const control = screen.getByRole('button', { name: 'Cambiar' })
    expect(screen.getByText('Claro u oscuro')).toBeInTheDocument()
    expect(
      label.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('works without a description', () => {
    render(<SettingRow label="Tema" control={<span>x</span>} />)
    expect(screen.getByText('Tema')).toBeInTheDocument()
  })

  it('marks a danger row so its label can be told apart', () => {
    render(
      <SettingRow
        label="Eliminar todo"
        tone="danger"
        control={<span>x</span>}
      />
    )
    expect(screen.getByText('Eliminar todo')).toHaveAttribute(
      'data-tone',
      'danger'
    )
  })
})
