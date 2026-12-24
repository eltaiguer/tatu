import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ROUTER_FUTURE } from '../../router-future'
import { PageTabs } from './page-tabs'

function renderTabs() {
  render(
    <MemoryRouter future={ROUTER_FUTURE}>
      <PageTabs
        label="Qué gastos"
        items={[
          { label: 'Todos tus gastos', to: '/insights', current: false },
          {
            label: 'Gastos del hogar',
            to: '/insights?hogar=si',
            current: true,
          },
        ]}
      />
    </MemoryRouter>
  )
}

describe('PageTabs', () => {
  it('lists the tabs as links in a labelled navigation', () => {
    renderTabs()

    const nav = screen.getByRole('navigation', { name: 'Qué gastos' })
    expect(
      within(nav)
        .getAllByRole('link')
        .map((a) => [a.textContent, a.getAttribute('href')])
    ).toEqual([
      ['Todos tus gastos', '/insights'],
      ['Gastos del hogar', '/insights?hogar=si'],
    ])
  })

  it('marks only the current tab as the current page', () => {
    renderTabs()

    expect(
      screen.getByRole('link', { name: 'Gastos del hogar' })
    ).toHaveAttribute('aria-current', 'page')
    expect(
      screen.getByRole('link', { name: 'Todos tus gastos' })
    ).not.toHaveAttribute('aria-current')
  })
})
