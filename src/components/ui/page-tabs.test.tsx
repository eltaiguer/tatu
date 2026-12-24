import { describe, expect, it } from 'vitest'
import {
  createEvent,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation, useNavigationType } from 'react-router-dom'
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

function Probe() {
  const location = useLocation()
  return (
    <output data-testid="at">
      {location.pathname + location.search} {useNavigationType()}
    </output>
  )
}

function renderPair(replace?: boolean) {
  render(
    <MemoryRouter initialEntries={['/a?x=1']} future={ROUTER_FUTURE}>
      <PageTabs
        label="Páginas"
        replace={replace}
        items={[
          { label: 'Aquí', to: '/a', current: true },
          { label: 'Allá', to: '/b', current: false },
        ]}
      />
      <Probe />
    </MemoryRouter>
  )
}

describe('PageTabs navigation', () => {
  it('replaces the history entry by default (modes of one page)', async () => {
    renderPair()
    await userEvent.click(screen.getByRole('link', { name: 'Allá' }))
    expect(screen.getByTestId('at')).toHaveTextContent('/b REPLACE')
  })

  it('pushes when replace is false (pages of different kinds)', async () => {
    renderPair(false)
    await userEvent.click(screen.getByRole('link', { name: 'Allá' }))
    expect(screen.getByTestId('at')).toHaveTextContent('/b PUSH')
  })

  it('never navigates when the current tab is clicked', async () => {
    renderPair(false)
    await userEvent.click(screen.getByRole('link', { name: 'Aquí' }))
    expect(screen.getByTestId('at')).toHaveTextContent('/a?x=1 POP')
  })

  it('leaves a modified or middle click on the current tab to the browser', () => {
    renderPair(false)
    const link = screen.getByRole('link', { name: 'Aquí' })
    for (const init of [
      { ctrlKey: true },
      { metaKey: true },
      { shiftKey: true },
      { altKey: true },
      { button: 1 },
    ]) {
      const event = createEvent.click(link, init)
      fireEvent(link, event)
      expect(event.defaultPrevented).toBe(false)
    }
  })
})
