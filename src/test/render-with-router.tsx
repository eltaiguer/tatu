import type { ReactElement } from 'react'
import { render as rtlRender, type RenderOptions } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ROUTER_FUTURE } from '../router-future'

// `render` for views that draw router links (the Gastos tabs in their header)
// without a router of their own: wraps the tree in a MemoryRouter, also across
// `rerender`.
export function render(
  ui: ReactElement,
  options?: Omit<RenderOptions, 'wrapper'> & { route?: string }
) {
  const { route = '/', ...rest } = options ?? {}
  return rtlRender(ui, {
    ...rest,
    wrapper: ({ children }) => (
      <MemoryRouter initialEntries={[route]} future={ROUTER_FUTURE}>
        {children}
      </MemoryRouter>
    ),
  })
}
