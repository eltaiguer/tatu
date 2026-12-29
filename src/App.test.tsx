import { beforeAll, beforeEach, describe, it, expect, vi } from 'vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { ROUTER_FUTURE } from './router-future'
import App from './App'
import { preloadViews } from './lazy-views'
import { transactionStore } from './stores/transaction-store'
import {
  DEFAULT_PREFERENCES,
  teardownWorkspace,
} from './stores/workspace-store'
import { listCustomCategories } from './services/categories/category-store'
import { makeSession } from './services/auth/in-memory-auth'
import { createFakeBackend, type FakeBackend } from './test/fake-backend'
import { merchantLabelFor } from './services/merchants/merchant-key'
import { merchantOverrideKey } from './services/categorizer/category-overrides'

// The backend: user-1 is signed in, with nothing stored until a test seeds
// it. A fresh one per test.
let backend: FakeBackend
const seed = (data: Parameters<FakeBackend['seed']>[0]) => backend.seed(data)

// Exposes the router's location and a back button, so tests can observe the
// URL and history the way a user would.
function RouterProbe() {
  const location = useLocation()
  const navigate = useNavigate()
  return (
    <>
      <output data-testid="location">
        {location.pathname + location.search}
      </output>
      <button type="button" onClick={() => navigate(-1)}>
        test-back
      </button>
    </>
  )
}

function renderApp(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]} future={ROUTER_FUTURE}>
      <App auth={backend.auth} createRepository={backend.createRepository} />
      <RouterProbe />
    </MemoryRouter>
  )
}

const currentUrl = () => screen.getByTestId('location').textContent

// A Santander UYU account statement: four rows, all in November 2025.
const UYU_STATEMENT_CSV = `Cliente,Test,
Cuenta,Ca De Ahorro Atm,
Número,007003529520,
Moneda,UYU,
Sucursal,02 - 18 De Julio,

Movimientos,
Desde:,01/11/2025,Hasta:,30/11/2025

Fecha,Referencia,Concepto,Descripción,Débito,Crédito,Saldos,
27/11/2025,000000,DEBITO OPERACION EN SUPERNET O SMS NRO FAMILIA                  5506,,-6820.00,,116.44,
27/11/2025,598386,CREDITO POR OPERACION EN SUPERNET P--/GAZZANO ARISMENDI JOSE,,,6820.00,6936.44,
25/11/2025,001075501044,"RETIRO CORRESPONSALES , MONTEVIDEO TARJ: ############9172",,-1500.00,,116.44,
24/11/2025,532500606784,"COMPRA CON TARJETA DEBITO PEDIDOSYA, MONTEVIDEO TARJ: ############9172",,-47.00,,339.92,
`

// The same statement plus one purchase no merchant rule knows: it lands
// uncategorized, so the import has something to review.
const UYU_WITH_UNKNOWN_MERCHANT_CSV = `${UYU_STATEMENT_CSV}26/11/2025,532500606999,"COMPRA CON TARJETA DEBITO ZQXW KLMNOPQ, MONTEVIDEO TARJ: ############9172",,-321.00,,100.00,
`

function tx(
  id: string,
  isoDate: string,
  description: string,
  category: string
) {
  return {
    id,
    date: new Date(isoDate),
    description,
    amount: 100,
    currency: 'UYU' as const,
    type: 'debit' as const,
    source: 'credit_card' as const,
    category,
    rawData: {},
  }
}

// Views are lazy chunks; load them up front so a test's first visit to a
// view doesn't spend its waitFor budget on module loading.
beforeAll(async () => {
  await preloadViews()
})

describe('App', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // The workspace is module state: start every test signed out of it.
    teardownWorkspace()
    localStorage.clear()
    window.history.replaceState({}, '', '/')

    backend = createFakeBackend({
      session: makeSession('user-1', 'test@example.com'),
    })
  })

  it('renders overview (dashboard) view by default', async () => {
    renderApp()

    // With no transactions, Onboarding is shown after sync completes
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: /Bienvenido a Tatú/i })
      ).toBeInTheDocument()
    )
  })

  it('first Tab reaches a skip link that moves focus to the main content (#203)', async () => {
    const user = userEvent.setup()
    renderApp()
    await screen.findByRole('heading', { name: /Bienvenido a Tatú/i })

    await user.tab()
    const skip = screen.getByRole('link', { name: 'Saltar al contenido' })
    expect(skip).toHaveFocus()

    await user.keyboard('{Enter}')
    expect(screen.getByRole('main')).toHaveFocus()
    expect(currentUrl()).toBe('/')
  })

  it('announces the loading state while the first sync runs (#203)', async () => {
    backend.repo().hold('load')
    renderApp('/configuracion')

    const statuses = await screen.findAllByRole('status')
    const busy = statuses.filter((s) => s.getAttribute('aria-busy') === 'true')
    expect(busy).toHaveLength(1)
    expect(busy[0]).toHaveTextContent('Cargando…')
  })

  it('has no floating theme button covering content and toasts', async () => {
    // Theme lives in Configuración; the old fixed bottom-right toggle sat on
    // top of row actions and the toast corner.
    renderApp()
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: /Bienvenido a Tatú/i })
      ).toBeInTheDocument()
    )

    expect(
      screen.queryByRole('button', {
        name: /modo (claro|oscuro)|Tema automático/,
      })
    ).not.toBeInTheDocument()
  })

  it('opens import view when clicking the first-run import button', async () => {
    renderApp()
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Seleccionar archivo CSV' })
      ).toBeInTheDocument()
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Seleccionar archivo CSV' })
    )

    expect(
      screen.getByRole('heading', { name: 'Importar extractos' })
    ).toBeInTheDocument()
    expect(
      screen.getByText('Arrastrá tus archivos CSV aquí')
    ).toBeInTheDocument()
  })

  it('names the import dialog "Importar extractos", with its description in the header', async () => {
    renderApp()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Seleccionar archivo CSV' })
    )

    const dialog = screen.getByRole('dialog', { name: 'Importar extractos' })
    expect(
      within(dialog).getByText(
        'CSV de Santander Uruguay: tarjeta, caja de ahorro en $U y en US$. Podés subir varios a la vez.'
      )
    ).toBeInTheDocument()
  })

  it('returns focus to the first-run import button when the import dialog closes', async () => {
    renderApp()
    const opener = await screen.findByRole('button', {
      name: 'Seleccionar archivo CSV',
    })
    const user = userEvent.setup()

    opener.focus()
    await user.keyboard('{Enter}')
    await screen.findByRole('heading', { name: 'Importar extractos' })
    await user.keyboard('{Escape}')

    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: 'Importar extractos' })
      ).toBeNull()
    )
    await waitFor(() => expect(opener).toHaveFocus())
  })

  it('keeps the import dialog open on a summary until the user picks "Ver movimientos" (#202)', async () => {
    const user = userEvent.setup()
    renderApp()
    const opener = await screen.findByRole('button', {
      name: 'Seleccionar archivo CSV',
    })
    await user.click(opener)

    await user.upload(
      screen.getByLabelText('Seleccionar archivo'),
      new File([UYU_STATEMENT_CSV], 'UYUmovements.csv', { type: 'text/csv' })
    )

    expect(
      await screen.findByRole('heading', { name: 'Importación completada' })
    ).toHaveFocus()
    expect(
      screen.getByRole('list', { name: 'Resumen de la importación' })
    ).toHaveTextContent('4 nuevos')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(currentUrl()).toBe('/')

    await user.click(screen.getByRole('button', { name: 'Ver movimientos' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    // The imported month, through the same link Resumen's drill-throughs use.
    await waitFor(() =>
      expect(currentUrl()).toBe('/transacciones?periodo=2025-11')
    )
    // The opener (first-run button) is gone with the old view: focus goes to
    // the page's main region, not <body>.
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus())
  })

  it('opens the review mode on what the import leaves to review from "Revisar N" on the summary (#275, #305)', async () => {
    const user = userEvent.setup()
    // The Transacciones chunk is already loaded, as after any visit to it:
    // the review mode then mounts before Radix's onCloseAutoFocus runs.
    seed({
      transactions: [
        tx('seed', '2026-03-10T12:00:00.000Z', 'Devoto', 'groceries'),
      ],
    })
    renderApp('/transacciones')
    await screen.findByText(/Mostrando/)
    await user.click(screen.getByRole('button', { name: 'Gastos' }))
    await user.click(await screen.findByRole('button', { name: /^Importar$/ }))

    await user.upload(
      screen.getByLabelText('Seleccionar archivo'),
      new File([UYU_WITH_UNKNOWN_MERCHANT_CSV], 'UYUmovements.csv', {
        type: 'text/csv',
      })
    )

    await screen.findByRole('heading', { name: 'Importación completada' })
    expect(
      screen.getByText(
        (_, el) =>
          el?.tagName === 'P' && el.textContent === 'nov. 2025 · 5 movimientos'
      )
    ).toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: 'Revisar 1 movimiento' })
    )

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const reviewUrl =
      '/transacciones?cuenta=bank_account&moneda=UYU&revisar=si&modo=revisar&desde=2025-11-24&hasta=2025-11-27'
    await waitFor(() => expect(currentUrl()).toBe(reviewUrl))
    // N on the button == M of the queue.
    expect(await screen.findByText('1 de 1')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /ZQXW/i })).toBeVisible()
    // The dialog's return-focus must not take focus off the review card.
    await waitFor(() =>
      expect(
        screen.getByRole('textbox', { name: 'Buscar categoría' })
      ).toHaveFocus()
    )

    await user.click(screen.getByRole('button', { name: 'Salir' }))
    await waitFor(() =>
      expect(currentUrl()).toBe(reviewUrl.replace('&modo=revisar', ''))
    )
    expect(
      screen.getByRole('button', { name: 'Quitar filtro A revisar' })
    ).toBeInTheDocument()
    expect(await screen.findByText('Mostrando 1-1 de 1')).toBeInTheDocument()
    expect(
      screen.getAllByText(/categoría sin asignar o asignada/).length
    ).toBeGreaterThan(0)
  })

  describe('import dialog opened from Transacciones (#305)', () => {
    async function importFromTransacciones(
      user: ReturnType<typeof userEvent.setup>
    ) {
      seed({
        transactions: [
          tx('seed', '2026-03-10T12:00:00.000Z', 'Devoto', 'groceries'),
        ],
      })
      renderApp('/transacciones')
      await screen.findByText(/Mostrando/)
      await user.click(screen.getByRole('button', { name: /^Importar$/ }))
      await user.upload(
        screen.getByLabelText('Seleccionar archivo'),
        new File([UYU_WITH_UNKNOWN_MERCHANT_CSV], 'UYUmovements.csv', {
          type: 'text/csv',
        })
      )
      await screen.findByRole('heading', { name: 'Importación completada' })
    }

    it('"Revisar N" opens the review mode over the filters it links', async () => {
      const user = userEvent.setup()
      await importFromTransacciones(user)
      await user.click(
        screen.getByRole('button', { name: 'Revisar 1 movimiento' })
      )

      await waitFor(() =>
        expect(currentUrl()).toBe(
          '/transacciones?cuenta=bank_account&moneda=UYU&revisar=si&modo=revisar&desde=2025-11-24&hasta=2025-11-27'
        )
      )
      expect(await screen.findByText('1 de 1')).toBeInTheDocument()
      await waitFor(() =>
        expect(
          screen.getByRole('textbox', { name: 'Buscar categoría' })
        ).toHaveFocus()
      )
    })

    it('"Ver movimientos" lands on the new month', async () => {
      const user = userEvent.setup()
      await importFromTransacciones(user)
      await user.click(screen.getByRole('button', { name: 'Ver movimientos' }))

      await waitFor(() =>
        expect(currentUrl()).toBe('/transacciones?periodo=2025-11')
      )
      expect((await screen.findAllByText(/ZQXW/i)).length).toBeGreaterThan(0)
    })
  })

  it('starts the import dialog over when another user signs in under it (#275)', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.click(
      await screen.findByRole('button', { name: 'Seleccionar archivo CSV' })
    )
    await user.upload(
      screen.getByLabelText('Seleccionar archivo'),
      new File([UYU_STATEMENT_CSV], 'UYUmovements.csv', { type: 'text/csv' })
    )
    await screen.findByRole('heading', { name: 'Importación completada' })

    act(() => backend.auth.emit(makeSession('user-2', 'other@example.com')))

    // A fresh dialog for the new user: no summary of the old one's batch.
    expect(
      await screen.findByRole('button', { name: 'Seleccionar archivo' })
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Importación completada' })
    ).toBeNull()
  })

  it('shows supported file types on import view', async () => {
    renderApp()
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Seleccionar archivo CSV' })
      ).toBeInTheDocument()
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Seleccionar archivo CSV' })
    )

    expect(screen.getByText('Tarjeta de crédito')).toBeInTheDocument()
    expect(screen.getByText('Cuenta USD')).toBeInTheDocument()
    expect(screen.getByText('Cuenta $U')).toBeInTheDocument()
    expect(
      screen.getByText(/Extracto de tarjeta Santander/)
    ).toBeInTheDocument()
  })

  it('switches to transactions view from sidebar navigation', async () => {
    seed({
      transactions: [
        {
          id: 'tx-nav',
          date: new Date('2026-01-10T00:00:00.000Z'),
          description: 'Comercio Nav',
          amount: 100,
          currency: 'UYU',
          type: 'debit',
          source: 'bank_account',
          rawData: {},
        },
      ],
    })
    renderApp()
    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: 'Movimientos' })
      ).toBeInTheDocument()
    )
    fireEvent.click(screen.getByRole('link', { name: 'Movimientos' }))

    expect(await screen.findByText(/movimiento.*·/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Gastos' })).toBeInTheDocument()
  })

  it('auto-categorizes selected transactions from the transactions view', async () => {
    seed({
      transactions: [
        {
          id: 'tx-1',
          date: new Date('2026-01-10T00:00:00.000Z'),
          description: 'Devoto Supermercado',
          amount: 100,
          currency: 'UYU',
          type: 'debit',
          source: 'bank_account',
          rawData: {},
        },
      ],
    })

    renderApp()
    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: 'Movimientos' })
      ).toBeInTheDocument()
    )
    fireEvent.click(screen.getByRole('link', { name: 'Movimientos' }))
    const checkbox = (
      await screen.findAllByLabelText('Seleccionar Devoto Supermercado')
    )[0]
    await act(async () => {
      fireEvent.click(checkbox)
    })

    const categorizeButton = screen.getByRole('button', {
      name: 'Categorizar',
    })
    await waitFor(() => expect(categorizeButton).not.toBeDisabled())
    fireEvent.click(categorizeButton)
    const autoCategorizeButton = await screen.findByRole('button', {
      name: /Volver a sugerir/,
    })

    await act(async () => {
      fireEvent.click(autoCategorizeButton)
    })

    await waitFor(() =>
      expect(transactionStore.getState().transactions[0].category).toBe(
        'groceries'
      )
    )
    expect(
      transactionStore.getState().transactions[0].categoryConfidence
    ).toBeGreaterThan(0)
    expect(screen.getAllByText('Alimentación').length).toBeGreaterThan(0)
    expect(
      await screen.findByText('1 movimiento categorizado')
    ).toBeInTheDocument()
  })

  it('shows a notice when auto-categorization finds no category matches', async () => {
    seed({
      transactions: [
        {
          id: 'tx-1',
          date: new Date('2026-01-10T00:00:00.000Z'),
          description: 'Comercio Inventado XYZ',
          amount: 100,
          currency: 'UYU',
          type: 'credit',
          source: 'bank_account',
          rawData: {},
        },
      ],
    })

    renderApp()
    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: 'Movimientos' })
      ).toBeInTheDocument()
    )
    fireEvent.click(screen.getByRole('link', { name: 'Movimientos' }))

    const checkbox = (
      await screen.findAllByLabelText('Seleccionar Comercio Inventado XYZ')
    )[0]
    await act(async () => {
      fireEvent.click(checkbox)
    })

    const categorizeButton = screen.getByRole('button', {
      name: 'Categorizar',
    })
    await waitFor(() => expect(categorizeButton).not.toBeDisabled())
    fireEvent.click(categorizeButton)
    const autoCategorizeButton = await screen.findByRole('button', {
      name: /Volver a sugerir/,
    })

    await act(async () => {
      fireEvent.click(autoCategorizeButton)
    })

    await waitFor(() =>
      expect(screen.getByText('Sin coincidencias')).toBeInTheDocument()
    )
    // Category must not be overwritten when nothing matched — previously a bug
    // where 'uncategorized' would be written over any existing user-set category
    expect(transactionStore.getState().transactions[0].category).toBeUndefined()
  })

  it('switches to categorías view from sidebar navigation', async () => {
    renderApp()
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Categorías' })
      ).toBeInTheDocument()
    )
    fireEvent.click(screen.getByRole('button', { name: 'Categorías' }))

    expect(
      await screen.findByRole('heading', { name: 'Categorías' })
    ).toBeInTheDocument()
  })

  it('filters Transacciones by category when deep-linking from Resumen', async () => {
    seed({
      transactions: [
        {
          id: 'tx-cat',
          date: new Date('2026-01-10T00:00:00.000Z'),
          description: 'Devoto Supermercado',
          amount: 100,
          currency: 'UYU',
          type: 'debit',
          source: 'bank_account',
          category: 'groceries',
          rawData: {},
        },
        {
          id: 'tx-other',
          date: new Date('2026-01-11T00:00:00.000Z'),
          description: 'Café Bacacay',
          amount: 50,
          currency: 'UYU',
          type: 'debit',
          source: 'bank_account',
          category: 'restaurants',
          rawData: {},
        },
      ],
    })

    renderApp()
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Ver los gastos en Alimentación de 2026',
      })
    )

    expect(
      await screen.findByRole('heading', { name: 'Gastos' })
    ).toBeInTheDocument()
  })

  it('opens import as a dialog overlay without navigating away from current view', async () => {
    renderApp()
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Seleccionar archivo CSV' })
      ).toBeInTheDocument()
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Seleccionar archivo CSV' })
    )

    expect(
      screen.getByRole('heading', { name: 'Importar extractos' })
    ).toBeInTheDocument()
    expect(
      screen.getByText('Arrastrá tus archivos CSV aquí')
    ).toBeInTheDocument()
  })

  describe('Importar from the page headers and Configuración', () => {
    const seedOne = () =>
      seed({
        transactions: [
          tx('seed', '2026-03-10T12:00:00.000Z', 'Devoto', 'groceries'),
        ],
      })

    it.each([
      ['Resumen', '/', 'Gastos'],
      ['Movimientos', '/transacciones', 'Gastos'],
    ])('opens the import dialog from the %s header', async (_n, path, h1) => {
      const user = userEvent.setup()
      seedOne()
      renderApp(path)
      const title = await screen.findByRole('heading', {
        level: 1,
        name: h1,
      })
      await user.click(
        within(title.closest('header')!).getByRole('button', {
          name: 'Importar',
        })
      )

      expect(
        await screen.findByRole('heading', { name: 'Importar extractos' })
      ).toBeInTheDocument()
    })

    it('opens the import dialog from Configuración › Datos', async () => {
      const user = userEvent.setup()
      seedOne()
      renderApp('/configuracion')
      const datos = await screen.findByRole('region', { name: 'Datos' })
      await user.click(within(datos).getByRole('button', { name: 'Importar' }))

      expect(
        await screen.findByRole('heading', { name: 'Importar extractos' })
      ).toBeInTheDocument()
    })
  })

  it('applies dark theme when user preferences return dark', async () => {
    seed({
      preferences: {
        ...DEFAULT_PREFERENCES,
        theme: 'dark',
        currency: 'USD',
        fxRate: 40.5,
      },
    })

    renderApp()

    await waitFor(() =>
      expect(document.documentElement.classList.contains('dark')).toBe(true)
    )
  })

  it('switches the theme from the sidebar and Configuración follows', async () => {
    renderApp()
    fireEvent.click(await screen.findByRole('button', { name: 'Tema oscuro' }))

    await waitFor(() =>
      expect(document.documentElement.classList.contains('dark')).toBe(true)
    )
    expect(
      screen.getByRole('button', { name: 'Tema claro' })
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Configuración' }))
    expect(await screen.findByRole('radio', { name: 'Oscuro' })).toBeChecked()

    fireEvent.click(screen.getByRole('button', { name: 'Tema claro' }))
    await waitFor(() =>
      expect(document.documentElement.classList.contains('dark')).toBe(false)
    )
    expect(screen.getByRole('radio', { name: 'Claro' })).toBeChecked()
  })

  it('sidebar nav items are visible and functional', async () => {
    renderApp()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Gastos' })).toBeInTheDocument()
    )

    expect(screen.getByRole('button', { name: 'Gastos' })).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Resumen|Transacciones/ })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Análisis' })
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Categorías' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Configuración' })
    ).toBeInTheDocument()
  })

  it('bulk categorizes selected transactions and updates the store', async () => {
    seed({
      transactions: [
        {
          id: 'tx-1',
          date: new Date('2026-01-10T00:00:00.000Z'),
          description: 'Comercio A',
          amount: 100,
          currency: 'UYU',
          type: 'debit',
          source: 'bank_account',
          rawData: {},
        },
        {
          id: 'tx-2',
          date: new Date('2026-01-11T00:00:00.000Z'),
          description: 'Comercio B',
          amount: 50,
          currency: 'UYU',
          type: 'debit',
          source: 'bank_account',
          rawData: {},
        },
      ],
    })

    renderApp()
    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: 'Movimientos' })
      ).toBeInTheDocument()
    )
    fireEvent.click(screen.getByRole('link', { name: 'Movimientos' }))

    fireEvent.click(
      (await screen.findAllByLabelText('Seleccionar Comercio A'))[0]
    )
    fireEvent.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar Comercio B' })[0]
    )

    fireEvent.click(screen.getByRole('button', { name: 'Categorizar' }))
    const option = await screen.findByRole('button', {
      name: 'Entretenimiento',
    })
    await act(async () => {
      fireEvent.click(option)
    })

    await waitFor(() => {
      const txs = transactionStore.getState().transactions
      expect(txs.find((t) => t.id === 'tx-1')?.category).toBe('entertainment')
      expect(txs.find((t) => t.id === 'tx-2')?.category).toBe('entertainment')
    })
    // One request for the whole selection (#60), saved for both rows.
    expect(backend.repo().requests.update).toBe(1)
    for (const id of ['tx-1', 'tx-2']) {
      expect(backend.repo().row(id)).toMatchObject({
        category: 'entertainment',
        categoryConfidence: 1,
      })
    }
  })

  it('picks a category from the badge and undoes it through the real handlers (#279)', async () => {
    seed({
      transactions: [
        {
          id: 'tx-1',
          date: new Date('2026-01-10T00:00:00.000Z'),
          description: 'Comercio A',
          amount: 100,
          currency: 'UYU',
          type: 'debit',
          source: 'bank_account',
          category: 'groceries',
          categoryConfidence: 0.4,
          rawData: {},
        },
      ],
    })
    renderApp()
    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: 'Movimientos' })
      ).toBeInTheDocument()
    )
    fireEvent.click(screen.getByRole('link', { name: 'Movimientos' }))

    const badge = (
      await screen.findAllByRole('button', {
        name: /^Categoría de Comercio A:/,
      })
    )[0]
    fireEvent.click(badge)
    const dialog = await screen.findByRole('dialog', {
      name: 'Elegir categoría',
    })
    await act(async () => {
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Transporte' })
      )
    })
    await waitFor(() =>
      expect(backend.repo().row('tx-1')).toMatchObject({
        category: 'transport',
        categoryConfidence: 1,
      })
    )

    // Found outside act(): a findBy inside act() logs act warnings (#300).
    const undo = await screen.findByRole('button', { name: 'Deshacer' })
    await act(async () => {
      fireEvent.click(undo)
    })

    await waitFor(() =>
      expect(backend.repo().row('tx-1')).toMatchObject({
        category: 'groceries',
        categoryConfidence: 0.4,
      })
    )
    expect(
      transactionStore.getState().transactions.find((t) => t.id === 'tx-1')
    ).toMatchObject({ category: 'groceries', categoryConfidence: 0.4 })
  })

  it('bulk deletes selected transactions and removes them from the store', async () => {
    seed({
      transactions: [
        {
          id: 'tx-1',
          date: new Date('2026-01-10T00:00:00.000Z'),
          description: 'Comercio A',
          amount: 100,
          currency: 'UYU',
          type: 'debit',
          source: 'bank_account',
          rawData: {},
        },
        {
          id: 'tx-2',
          date: new Date('2026-01-11T00:00:00.000Z'),
          description: 'Comercio B',
          amount: 50,
          currency: 'UYU',
          type: 'debit',
          source: 'bank_account',
          rawData: {},
        },
      ],
    })
    renderApp()
    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: 'Movimientos' })
      ).toBeInTheDocument()
    )
    fireEvent.click(screen.getByRole('link', { name: 'Movimientos' }))

    fireEvent.click(
      (await screen.findAllByLabelText('Seleccionar Comercio A'))[0]
    )
    fireEvent.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar Comercio B' })[0]
    )

    // Reversible, so no confirmation — the toast offers undo instead.
    fireEvent.click(screen.getByRole('button', { name: /^Eliminar$/ }))

    await waitFor(() => {
      expect(transactionStore.getState().transactions).toHaveLength(0)
    })
    expect(backend.repo().requests.softDelete).toBe(1)
    expect(backend.repo().isDeleted('tx-1')).toBe(true)
    expect(backend.repo().isDeleted('tx-2')).toBe(true)
    expect(
      await screen.findByText('2 movimientos eliminados')
    ).toBeInTheDocument()
  })

  it('bulk tags selected transactions and updates the store', async () => {
    seed({
      transactions: [
        {
          id: 'tx-1',
          date: new Date('2026-01-10T00:00:00.000Z'),
          description: 'Comercio A',
          amount: 100,
          currency: 'UYU',
          type: 'debit',
          source: 'bank_account',
          rawData: {},
        },
      ],
    })

    renderApp()
    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: 'Movimientos' })
      ).toBeInTheDocument()
    )
    fireEvent.click(screen.getByRole('link', { name: 'Movimientos' }))

    fireEvent.click(
      (await screen.findAllByLabelText('Seleccionar Comercio A'))[0]
    )

    fireEvent.click(
      within(screen.getByRole('group', { name: 'Acciones' })).getByRole(
        'button',
        { name: 'Etiquetas' }
      )
    )
    fireEvent.click(screen.getByRole('button', { name: /^Etiquetas/ }))
    fireEvent.change(screen.getByLabelText('Buscar o crear etiqueta'), {
      target: { value: 'recurrente' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: /Crear etiqueta "recurrente"/ })
    )

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Agregar etiquetas' }))
    })

    await waitFor(() => {
      const tx = transactionStore
        .getState()
        .transactions.find((t) => t.id === 'tx-1')
      expect(tx?.tags).toContain('recurrente')
    })
    expect(backend.repo().requests.update).toBe(1)
    expect(backend.repo().row('tx-1')?.tags).toContain('recurrente')
  })

  it('bulk action buttons are disabled when no transactions are selected', async () => {
    seed({
      transactions: [
        {
          id: 'tx-1',
          date: new Date('2026-01-10T00:00:00.000Z'),
          description: 'Comercio A',
          amount: 100,
          currency: 'UYU',
          type: 'debit',
          source: 'bank_account',
          rawData: {},
        },
      ],
    })

    renderApp()
    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: 'Movimientos' })
      ).toBeInTheDocument()
    )
    fireEvent.click(screen.getByRole('link', { name: 'Movimientos' }))

    await waitFor(() =>
      expect(screen.getAllByText('Comercio A').length).toBeGreaterThan(0)
    )

    // No checkboxes selected — the bulk selection toolbar should not be visible
    // (the toolbar is identified by its selection count status span)
    expect(
      screen.queryByRole('status', { name: /seleccionado/i })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /^Eliminar$/ })
    ).not.toBeInTheDocument()
  })

  it('mobile hamburger opens nav sheet and closes on nav item click', async () => {
    seed({
      transactions: [
        {
          id: 'tx-mobile',
          date: new Date('2026-01-10T00:00:00.000Z'),
          description: 'Comercio Mobile',
          amount: 200,
          currency: 'UYU',
          type: 'debit',
          source: 'bank_account',
          rawData: {},
        },
      ],
    })
    renderApp('/transacciones')
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /abrir menú/i })
      ).toBeInTheDocument()
    )

    const hamburger = screen.getByRole('button', { name: /abrir menú/i })
    expect(hamburger).toBeInTheDocument()
    expect(hamburger).toHaveAttribute('aria-expanded', 'false')

    await act(async () => {
      fireEvent.click(hamburger)
    })

    expect(hamburger).toHaveAttribute('aria-expanded', 'true')
    expect(
      screen.getByRole('dialog', { name: /menú de navegación/i })
    ).toBeInTheDocument()

    const dialogNavButtons = screen
      .getByRole('dialog', { name: /menú de navegación/i })
      .querySelectorAll('button')
    const gastosBtn = Array.from(dialogNavButtons).find((b) =>
      b.textContent?.includes('Gastos')
    )
    await act(async () => {
      fireEvent.click(gastosBtn!)
    })

    // From Movimientos this is a real navigation, to the Resumen tab.
    expect(currentUrl()).toBe('/')
    expect(hamburger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('heading', { name: 'Gastos' })).toBeInTheDocument()
  })

  it('a token refresh (new session object, same user) keeps the repository: Insights does not refetch its cache', async () => {
    seed({
      transactions: [
        tx('tx-1', '2026-02-10T00:00:00.000Z', 'Comercio', 'food'),
      ],
      preferences: {
        ...DEFAULT_PREFERENCES,
        aiEnabled: true,
        claudeApiKey: 'sk-ant-test',
      },
    })
    renderApp('/insights')
    await waitFor(() => expect(backend.repo().requests.loadInsights).toBe(1))

    act(() => backend.auth.emit(makeSession('user-1', 'test@example.com')))
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(backend.repo().requests.loadInsights).toBe(1)
    expect(backend.repo().requests.load).toBe(1)
  })

  it('clears custom categories from memory on sign out', async () => {
    seed({
      customCategories: [
        {
          id: 'mi-cat',
          label: 'Mi Categoría',
          color: '#ff0000',
          isIgnored: false,
          isArchived: false,
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
    })

    renderApp()
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Categorías' })
      ).toBeInTheDocument()
    )

    // After sync, the custom category is in memory
    expect(listCustomCategories().map((c) => c.id)).toContain('mi-cat')

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    })

    // After sign out, the in-memory store must be empty
    expect(listCustomCategories()).toHaveLength(0)
  })

  describe('URLs', () => {
    it('opens the view named by the URL on a direct load', async () => {
      renderApp('/categorias')
      expect(
        await screen.findByRole('heading', { name: 'Categorías' })
      ).toBeInTheDocument()
    })

    it('lands on the first tab of Categorías from the sidebar link, whatever tab was open', async () => {
      renderApp('/categorias?ver=reglas')
      expect(
        await screen.findByRole('region', { name: 'Reglas automáticas' })
      ).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Categorías' }))

      await waitFor(() => expect(currentUrl()).toBe('/categorias'))
      expect(
        await screen.findByRole('region', { name: 'Tus categorías' })
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('region', { name: 'Reglas automáticas' })
      ).toBeNull()
    })

    it('tolerates a trailing slash and capitals in shared links', async () => {
      renderApp('/Categorias/')
      expect(
        await screen.findByRole('heading', { name: 'Categorías' })
      ).toBeInTheDocument()
    })

    it('changes the URL on navigation and goes back with the browser', async () => {
      renderApp('/')
      fireEvent.click(
        await screen.findByRole('button', { name: 'Configuración' })
      )
      // Navigation runs in a transition (v7_startTransition): the URL commits
      // once the lazily loaded view is ready, as in the app.
      await waitFor(() => expect(currentUrl()).toBe('/configuracion'))

      fireEvent.click(screen.getByRole('button', { name: 'test-back' }))
      await waitFor(() => expect(currentUrl()).toBe('/'))
    })

    it('does not stack history when re-clicking the current view', async () => {
      renderApp('/')
      const settings = await screen.findByRole('button', {
        name: 'Configuración',
      })
      fireEvent.click(settings)
      fireEvent.click(settings)
      fireEvent.click(screen.getByRole('button', { name: 'test-back' }))

      await waitFor(() => expect(currentUrl()).toBe('/'))
    })

    it('shows an unknown path as Resumen without redirecting', async () => {
      renderApp('/no-existe')
      expect(
        await screen.findByRole('heading', { name: /Bienvenido a Tatú/i })
      ).toBeInTheDocument()
      expect(currentUrl()).toBe('/no-existe')
    })

    it('resets scroll and the tab title when the view changes', async () => {
      renderApp('/')
      fireEvent.click(
        await screen.findByRole('button', { name: 'Configuración' })
      )
      await waitFor(() => expect(window.scrollTo).toHaveBeenCalledWith(0, 0))
      expect(document.title).toBe('Configuración · Tatú')
    })

    it('deep-links to "Restaurantes en marzo"', async () => {
      seed({
        transactions: [
          tx(
            'mar-rest',
            '2026-03-10T12:00:00.000Z',
            'Cantina marzo',
            'restaurants'
          ),
          tx(
            'mar-food',
            '2026-03-11T12:00:00.000Z',
            'Devoto marzo',
            'groceries'
          ),
          tx(
            'apr-rest',
            '2026-04-10T12:00:00.000Z',
            'Cantina abril',
            'restaurants'
          ),
        ],
      })
      renderApp('/transacciones?categoria=restaurants&periodo=2026-03')

      expect(
        (await screen.findAllByText('Cantina marzo')).length
      ).toBeGreaterThan(0)
      expect(screen.queryByText('Devoto marzo')).not.toBeInTheDocument()
      expect(screen.queryByText('Cantina abril')).not.toBeInTheDocument()
    })

    describe('Resumen period', () => {
      // Jan–Mar are complete (one account, rows on the 1st and the 28th), so
      // the default is 2026, and March is the newest complete month.
      function seedPeriod() {
        seed({
          transactions: [
            ...['01', '02', '03'].flatMap((m) => [
              tx(`a${m}`, `2026-${m}-01T12:00:00.000Z`, 'Borde', 'fees'),
              tx(`b${m}`, `2026-${m}-28T12:00:00.000Z`, 'Borde', 'fees'),
            ]),
            tx(
              'super',
              '2026-03-10T12:00:00.000Z',
              'Devoto marzo',
              'groceries'
            ),
            tx(
              'resto',
              '2026-03-11T12:00:00.000Z',
              'Cantina marzo',
              'restaurants'
            ),
          ],
        })
      }
      const scale = () => screen.getByRole('radiogroup', { name: 'Escala' })

      it('/?hogar=si opens the default Resumen, without redirecting', async () => {
        seedPeriod()
        renderApp('/?hogar=si')
        expect(
          await screen.findByRole('heading', { name: 'Resumen de 2026' })
        ).toBeInTheDocument()
        expect(currentUrl()).toBe('/?hogar=si')
      })

      it('reads ?periodo=2026-03 as that month', async () => {
        seedPeriod()
        renderApp('/?periodo=2026-03')
        expect(
          await screen.findByRole('heading', {
            name: 'Resumen de marzo de 2026',
          })
        ).toBeInTheDocument()
      })

      it('picking Mes and stepping writes ?periodo= with REPLACE', async () => {
        seedPeriod()
        renderApp('/')
        await screen.findByRole('heading', { name: 'Resumen de 2026' })
        // Opening the default Resumen wrote nothing.
        expect(currentUrl()).toBe('/')

        fireEvent.click(within(scale()).getByRole('radio', { name: 'Mes' }))
        await waitFor(() => expect(currentUrl()).toBe('/?periodo=2026-03'))

        fireEvent.click(screen.getByRole('button', { name: 'Mes anterior' }))
        await waitFor(() => expect(currentUrl()).toBe('/?periodo=2026-02'))

        // REPLACE: Back leaves Resumen's history untouched.
        fireEvent.click(screen.getByRole('button', { name: 'test-back' }))
        await act(async () => {
          await new Promise((r) => setTimeout(r, 50))
        })
        expect(currentUrl()).not.toMatch(/^\/\?periodo=2026-0[13]$/)
      })

      it('the sidebar’s Gastos goes back to the default period (`/`)', async () => {
        seedPeriod()
        renderApp('/?periodo=2026-03')
        await screen.findByRole('heading', { name: /Resumen de marzo/ })

        fireEvent.click(screen.getByRole('button', { name: 'Gastos' }))

        await waitFor(() => expect(currentUrl()).toBe('/'))
        expect(
          await screen.findByRole('heading', { name: 'Resumen de 2026' })
        ).toBeInTheDocument()
      })

      it('re-selecting Resumen replaces the entry: Back does not return to the month', async () => {
        seedPeriod()
        renderApp('/?periodo=2026-03')
        await screen.findByRole('heading', { name: /Resumen de marzo/ })

        fireEvent.click(screen.getByRole('button', { name: 'Gastos' }))
        await waitFor(() => expect(currentUrl()).toBe('/'))

        fireEvent.click(screen.getByRole('button', { name: 'test-back' }))
        await act(async () => {
          await new Promise((r) => setTimeout(r, 50))
        })
        expect(currentUrl()).toBe('/')
      })

      it('ignores ?hogar=si on other views', async () => {
        seedPeriod()
        renderApp('/transacciones?hogar=si')
        await screen.findAllByText('Devoto marzo')

        fireEvent.click(screen.getByRole('button', { name: 'Gastos' }))

        await waitFor(() => expect(currentUrl()).toBe('/'))
        expect(
          await screen.findByRole('heading', { name: 'Resumen de 2026' })
        ).toBeInTheDocument()
      })

      it('the Hogar part opens Transacciones with hogar=si, the Personal part with hogar=no, both with the period', async () => {
        seedPeriod()
        renderApp('/')
        fireEvent.click(
          await screen.findByRole('button', {
            name: 'Ver los gastos del hogar de 2026',
          })
        )

        await waitFor(() => expect(currentUrl()).toMatch(/^\/transacciones\?/))
        expect(currentUrl()).toContain('hogar=si')
        expect(currentUrl()).toContain('desde=2026-01-01')
        expect(currentUrl()).toContain('hasta=2026-12-31')
        expect(
          (await screen.findAllByText('Devoto marzo')).length
        ).toBeGreaterThan(0)
        expect(screen.queryByText('Cantina marzo')).not.toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Gastos' }))
        fireEvent.click(
          await screen.findByRole('button', {
            name: 'Ver los gastos personales de 2026',
          })
        )
        await waitFor(() => expect(currentUrl()).toContain('hogar=no'))
        expect(
          (await screen.findAllByText('Cantina marzo')).length
        ).toBeGreaterThan(0)
        expect(screen.queryByText('Devoto marzo')).not.toBeInTheDocument()
      })
    })

    describe('Insights Todo / Hogar mode', () => {
      // The Hogar line marks Hogar mode, whatever the AI state.
      function seedInsights() {
        seed({
          transactions: [
            tx(
              'super',
              '2026-03-10T12:00:00.000Z',
              'Devoto marzo',
              'groceries'
            ),
            tx('kiosco', '2026-03-11T12:00:00.000Z', 'Kiosco', 'uncategorized'),
          ],
          preferences: {
            ...DEFAULT_PREFERENCES,
            aiEnabled: true,
            claudeApiKey: 'sk-ant-test',
          },
        })
      }
      const tab = (name: 'Todos tus gastos' | 'Gastos del hogar') =>
        screen.getByRole('link', { name })

      it('opens in Hogar mode from /insights?hogar=si', async () => {
        seedInsights()
        renderApp('/insights?hogar=si')

        expect(
          await screen.findByText(
            'Solo los gastos del hogar · toda tu historia'
          )
        ).toBeInTheDocument()
        expect(tab('Gastos del hogar')).toHaveAttribute('aria-current', 'page')
        expect(tab('Todos tus gastos')).not.toHaveAttribute('aria-current')
      })

      it('reads any other value as Todo', async () => {
        seedInsights()
        renderApp('/insights?hogar=x')

        await screen.findByRole('link', { name: 'Gastos del hogar' })
        expect(tab('Todos tus gastos')).toHaveAttribute('aria-current', 'page')
        expect(
          screen.queryByText('Solo los gastos del hogar · toda tu historia')
        ).not.toBeInTheDocument()
      })

      it('writes the mode to the URL, without stacking history', async () => {
        seedInsights()
        renderApp('/insights')
        await screen.findByRole('link', { name: 'Gastos del hogar' })

        fireEvent.click(tab('Gastos del hogar'))
        await waitFor(() => expect(currentUrl()).toBe('/insights?hogar=si'))
        expect(
          await screen.findByText(
            'Solo los gastos del hogar · toda tu historia'
          )
        ).toBeVisible()

        fireEvent.click(tab('Todos tus gastos'))
        await waitFor(() => expect(currentUrl()).toBe('/insights'))
        expect(
          screen.queryByText('Solo los gastos del hogar · toda tu historia')
        ).not.toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'test-back' }))
        await act(async () => {
          await new Promise((r) => setTimeout(r, 50))
        })
        expect(currentUrl()).toBe('/insights')
      })

      it('marks a recurring merchant as household from its Insights card', async () => {
        const rows = [
          tx('nf1', '2026-01-05T12:00:00.000Z', 'NETFLIX.COM', 'restaurants'),
          tx('nf2', '2026-02-05T12:00:00.000Z', 'NETFLIX.COM', 'restaurants'),
          tx('nf3', '2026-03-05T12:00:00.000Z', 'NETFLIX.COM', 'restaurants'),
        ]
        seed({
          transactions: rows,
          preferences: {
            ...DEFAULT_PREFERENCES,
            aiEnabled: true,
            claudeApiKey: 'sk-ant-test',
          },
        })
        backend.repo().insights = {
          inputHash: 'any-hash',
          model: 'claude-opus-4-8',
          generatedAt: '2026-03-20T10:00:00.000Z',
          insights: {
            insights: [
              {
                type: 'recurring',
                title: 'Netflix cada mes',
                narrative: 'N',
                currency: 'USD',
                merchant: merchantLabelFor(
                  rows as unknown as Parameters<typeof merchantLabelFor>[0]
                ),
                severity: 'medium',
              },
            ],
          },
        }
        renderApp('/insights')

        fireEvent.click(
          await screen.findByRole('button', { name: /^Marcar como hogar/ })
        )

        await waitFor(() =>
          expect(
            backend
              .repo()
              .householdRules.get(merchantOverrideKey('NETFLIX.COM') ?? '')
              ?.isHousehold
          ).toBe(true)
        )
        expect(await screen.findByText('Hogar: Sí')).toBeInTheDocument()
      })

      it('covers every rule key of a merchant spread over two descriptions', async () => {
        const named = (id: string, iso: string, description: string) => ({
          ...tx(id, iso, description, 'restaurants'),
          displayDescription: 'Netflix',
        })
        const rows = [
          named('a1', '2026-01-05T12:00:00.000Z', 'NETFLIX.COM'),
          named('a2', '2026-02-05T12:00:00.000Z', 'NETFLIX.COM'),
          named('b1', '2026-03-05T12:00:00.000Z', 'NETFLIX AR'),
        ]
        seed({
          transactions: rows,
          preferences: {
            ...DEFAULT_PREFERENCES,
            aiEnabled: true,
            claudeApiKey: 'sk-ant-test',
          },
        })
        backend.repo().insights = {
          inputHash: 'any-hash',
          model: 'claude-opus-4-8',
          generatedAt: '2026-03-20T10:00:00.000Z',
          insights: {
            insights: [
              {
                type: 'recurring',
                title: 'Netflix cada mes',
                narrative: 'N',
                currency: 'USD',
                merchant: 'Netflix',
                severity: 'medium',
              },
            ],
          },
        }
        renderApp('/insights')

        fireEvent.click(
          await screen.findByRole('button', { name: /^Marcar como hogar/ })
        )

        expect(await screen.findByText('Hogar: Sí')).toBeInTheDocument()
        const rules = backend.repo().householdRules
        expect(
          rules.get(merchantOverrideKey('NETFLIX.COM') ?? '')?.isHousehold
        ).toBe(true)
        expect(
          rules.get(merchantOverrideKey('NETFLIX AR') ?? '')?.isHousehold
        ).toBe(true)
      })

      it('the sidebar’s Insights opens Todo', async () => {
        seedInsights()
        renderApp('/insights?hogar=si')
        await screen.findByText('Solo los gastos del hogar · toda tu historia')

        fireEvent.click(screen.getByRole('button', { name: 'Insights' }))

        await waitFor(() => expect(currentUrl()).toBe('/insights'))
        expect(
          screen.queryByText('Solo los gastos del hogar · toda tu historia')
        ).not.toBeInTheDocument()
      })
    })

    it('keeps the filters when re-clicking the Movimientos tab', async () => {
      seed({
        transactions: [
          tx('a', '2026-03-10T12:00:00.000Z', 'Cantina', 'restaurants'),
        ],
      })
      renderApp('/transacciones?q=cantina&periodo=todo')
      await screen.findAllByText('Cantina')

      fireEvent.click(screen.getByRole('link', { name: 'Movimientos' }))

      expect(currentUrl()).toBe('/transacciones?q=cantina&periodo=todo')
      expect(screen.getByPlaceholderText(/Buscar por comercio/)).toHaveValue(
        'cantina'
      )
    })

    it('drops the period from the URL when filters are cleared', async () => {
      seed({
        transactions: [
          tx('a', '2026-03-10T12:00:00.000Z', 'Cantina', 'restaurants'),
        ],
      })
      renderApp('/transacciones?categoria=restaurants&periodo=2026-03')
      await screen.findAllByText('Cantina')

      fireEvent.click(screen.getByRole('button', { name: 'Limpiar todo' }))

      await waitFor(() =>
        expect(currentUrl()).toBe('/transacciones?periodo=todo')
      )
    })

    it('keeps filter edits in the URL without adding history entries', async () => {
      seed({
        transactions: [
          tx('a', '2026-03-10T12:00:00.000Z', 'Cantina', 'restaurants'),
        ],
      })
      renderApp('/')
      fireEvent.click(await screen.findByRole('link', { name: 'Movimientos' }))
      fireEvent.change(
        await screen.findByPlaceholderText(/Buscar por comercio/),
        { target: { value: 'cantina' } }
      )

      await waitFor(() => expect(currentUrl()).toContain('q=cantina'))
      expect(currentUrl()).toMatch(/^\/transacciones\?/)

      // Back leaves Transacciones instead of undoing the keystroke.
      fireEvent.click(screen.getByRole('button', { name: 'test-back' }))
      await waitFor(() => expect(currentUrl()).toBe('/'))
    })
  })

  it('applies an edit to as many similar transactions as the dialog said', async () => {
    const row = (id: string, day: string) => ({
      id,
      date: new Date(`2026-03-${day}T12:00:00.000Z`),
      description: 'CANTINA 25',
      amount: 100,
      currency: 'UYU' as const,
      type: 'debit' as const,
      source: 'credit_card' as const,
      category: 'restaurants',
      rawData: {},
    })
    seed({ transactions: [row('a', '10'), row('b', '11'), row('c', '12')] })
    renderApp()

    fireEvent.click(await screen.findByRole('link', { name: 'Movimientos' }))
    fireEvent.click(
      (await screen.findAllByRole('button', { name: /^Editar/ }))[0]
    )
    const option = within(
      screen.getByRole('group', { name: 'Aplicar nombre y categoría a' })
    ).getByLabelText(/se aplica a 3 movimientos/)
    fireEvent.click(option)
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(
      await screen.findByText('Cambios aplicados a 3 movimientos')
    ).toBeInTheDocument()
  })

  it('opens exactly a merchant\'s rows from "Mayores comercios"', async () => {
    // One merchant under two auth codes (merged by the merchant key, #120)
    // and a different merchant sharing its first word.
    seed({
      transactions: [
        tx('a', '2026-03-10T12:00:00.000Z', 'UBER 1234TT56', 'transport'),
        tx('b', '2026-03-11T12:00:00.000Z', 'UBER 7890TT12', 'transport'),
        tx('c', '2026-03-12T12:00:00.000Z', 'UBER EATS', 'restaurants'),
      ],
    })
    renderApp('/')

    // Labelled by its most recent variant.
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Ver los gastos en UBER 7890TT12',
      })
    )

    await waitFor(() =>
      expect(currentUrl()).toBe(
        '/transacciones?comercio=uber&tipo=debit&desde=2026-01-01&hasta=2026-12-31'
      )
    )
    expect(
      await screen.findByRole('button', {
        name: 'Quitar filtro de comercio UBER 7890TT12',
      })
    ).toBeInTheDocument()
    expect(screen.queryByText('UBER EATS')).not.toBeInTheDocument()
    expect(screen.getAllByText(/^2 movimientos/).length).toBeGreaterThan(0)
  })

  it('opens Transacciones on /transacciones?hogar=no with the Personal chip and only the non-household expenses', async () => {
    seed({
      transactions: [
        tx('super', '2026-03-10T12:00:00.000Z', 'Devoto marzo', 'groceries'),
        tx('resto', '2026-03-11T12:00:00.000Z', 'Cantina marzo', 'restaurants'),
      ],
    })
    renderApp('/transacciones?hogar=no&tipo=debit&periodo=2026-03')

    expect(
      (await screen.findAllByText('Cantina marzo')).length
    ).toBeGreaterThan(0)
    expect(screen.queryByText('Devoto marzo')).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Quitar filtro Personal' })
    ).toBeInTheDocument()
    expect(screen.getByText('Gastos personales')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Filtro Hogar' })
    ).toHaveAttribute('aria-pressed', 'false')
  })

  it('badges Transacciones with how many have no category', async () => {
    seed({
      transactions: [
        tx('a', '2026-03-10T12:00:00.000Z', 'Sin cat 1', ''),
        tx('b', '2026-03-11T12:00:00.000Z', 'Sin cat 2', 'uncategorized'),
        tx('c', '2026-03-12T12:00:00.000Z', 'Devoto', 'groceries'),
        {
          ...tx('d', '2026-03-13T12:00:00.000Z', 'Sin cat 3', ''),
          // Left out of the totals: hidden from the list the badge opens.
          excludedFromTotals: true as const,
        },
      ],
    })
    renderApp('/')

    expect(
      (await screen.findAllByTitle('2 sin categoría')).length
    ).toBeGreaterThan(0)
  })

  describe('review mode', () => {
    const REVIEW_URL =
      '/transacciones?categoria=uncategorized&revisar=si&modo=revisar&periodo=todo'
    const seedReview = () =>
      seed({
        transactions: [
          tx('a', '2026-03-10T12:00:00.000Z', 'Kiosco Uno', ''),
          {
            ...tx('b', '2026-03-11T12:00:00.000Z', 'Kiosco Dos', ''),
            amount: 300,
          },
          // A plain description: a transfer keyword would recategorize it.
          {
            ...tx('r', '2026-03-13T12:00:00.000Z', 'Reintegro Kiosco', ''),
            amount: 200,
            type: 'credit' as const,
          },
          tx('c', '2026-03-12T12:00:00.000Z', 'Devoto', 'groceries'),
        ],
      })

    it('opens from the Resumen nudge, one row at a time', async () => {
      seedReview()
      renderApp('/')

      const nudge = await screen.findByRole('button', {
        name: /Ver los movimientos sin categoría/,
      })
      // The nudge's count is the queue's size: 2 expenses + 1 credit.
      expect(nudge).toHaveTextContent('2 gastos (US$ 9,88) y 1 ingreso')
      fireEvent.click(nudge)

      await waitFor(() => expect(currentUrl()).toBe(REVIEW_URL))
      expect(await screen.findByText('1 de 3')).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Kiosco Dos' })).toBeVisible()
      expect(
        screen.getByRole('textbox', { name: 'Buscar categoría' })
      ).toHaveFocus()

      fireEvent.click(screen.getByRole('button', { name: /Alimentación/ }))
      expect(await screen.findByText('2 de 3')).toBeInTheDocument()
    })

    it('shows the same figures in the list as the nudge after leaving the review', async () => {
      const user = userEvent.setup()
      seedReview()
      renderApp('/')

      const nudge = await screen.findByRole('button', {
        name: /Ver los movimientos sin categoría/,
      })
      // 400 UYU of uncategorized expenses (100 + 300) in the home currency.
      const amount = within(nudge).getByText(/\$U|US\$/).textContent
      await user.click(nudge)
      await screen.findByText('1 de 3')
      await user.click(screen.getByRole('button', { name: 'Salir' }))

      const totals = await screen.findByRole('region', {
        name: 'Totales del período',
      })
      expect(
        within(totals).getByText('Gastos').parentElement?.parentElement
      ).toHaveTextContent(amount as string)
      // The credit: 200 UYU at the default 40,5.
      expect(
        within(totals).getByText('Ingresos').parentElement?.parentElement
      ).toHaveTextContent('US$ 4,94')
    })

    it('keeps the Hogar cut in the queue (#305)', async () => {
      seed({
        transactions: [
          {
            ...tx('h', '2026-03-10T12:00:00.000Z', 'Kiosco Hogar', ''),
            household: true,
          },
          tx('n', '2026-03-11T12:00:00.000Z', 'Kiosco Otro', ''),
        ],
      })
      renderApp(
        '/transacciones?categoria=uncategorized&tipo=debit&hogar=si&revisar=si&modo=revisar&periodo=todo'
      )

      expect(await screen.findByText('1 de 1')).toBeInTheDocument()
      expect(
        screen.getByRole('heading', { name: 'Kiosco Hogar' })
      ).toBeVisible()
    })

    it('shows the panel again on a reload', async () => {
      seedReview()
      renderApp(REVIEW_URL)

      expect(await screen.findByText('1 de 3')).toBeInTheDocument()
    })

    it('goes to Resumen from the done state', async () => {
      seedReview()
      renderApp(REVIEW_URL)
      await screen.findByText('1 de 3')
      fireEvent.click(screen.getByRole('button', { name: /Alimentación/ }))
      await screen.findByText('2 de 3')
      fireEvent.click(screen.getByRole('button', { name: /Alimentación/ }))
      await screen.findByText('3 de 3')
      fireEvent.click(screen.getByRole('button', { name: /Alimentación/ }))

      fireEvent.click(
        await screen.findByRole('button', { name: 'Ver Resumen' })
      )
      await waitFor(() => expect(currentUrl()).toBe('/'))
    })
  })

  it('opens the mobile menu without React ref warnings', async () => {
    // Installed before the first open: React reports this warning once per
    // component, so a later spy would pass vacuously.
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    renderApp('/')
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir menú' }))
    await screen.findByRole('dialog')

    expect(
      errorSpy.mock.calls.some((call) =>
        String(call[0]).includes('Function components cannot be given refs')
      )
    ).toBe(false)
    errorSpy.mockRestore()
  })

  it('opens exactly the rows behind a "what changed" amount', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-03T12:00:00.000Z'))
    const months = ['2026-06', '2026-07', '2026-08', '2026-09']
    seed({
      transactions: months.flatMap((m, i) => [
        tx(`a${i}`, `${m}-01T12:00:00.000Z`, 'Borde', 'fees'),
        tx(`b${i}`, `${m}-28T12:00:00.000Z`, 'Borde', 'fees'),
        tx(`r${i}`, `${m}-10T12:00:00.000Z`, 'Cantina', 'restaurants'),
        ...(m === '2026-09'
          ? [
              {
                ...tx(
                  'r-extra-1',
                  `${m}-11T12:00:00.000Z`,
                  'Cantina',
                  'restaurants'
                ),
                amount: 2000,
              },
              {
                ...tx(
                  'r-extra-2',
                  `${m}-12T12:00:00.000Z`,
                  'Cantina',
                  'restaurants'
                ),
                amount: 1500,
              },
            ]
          : []),
      ]),
    })
    try {
      renderApp('/?periodo=2026-09')
      const link = await screen.findByRole('button', {
        name: /Ver los gastos en Restaurantes de (setiembre|septiembre) de 2026/,
      })
      const amount = link.textContent!

      fireEvent.click(link)

      await waitFor(() => expect(currentUrl()).toMatch(/^\/transacciones\?/))
      // The summed amount only appears in the expense total, never on a row.
      expect((await screen.findAllByText(amount)).length).toBeGreaterThan(0)
      expect(screen.getAllByText(/^3 movimientos/).length).toBeGreaterThan(0)
    } finally {
      vi.useRealTimers()
    }
  })

  describe('the Gastos page: Resumen | Movimientos tabs (ADR-0009)', () => {
    function seedTwoPeriods() {
      seed({
        transactions: [
          tx('mar', '2025-03-10T12:00:00.000Z', 'Devoto Marzo', 'groceries'),
          tx(
            'nov',
            '2025-11-10T12:00:00.000Z',
            'Cantina Noviembre',
            'restaurants'
          ),
        ],
      })
    }

    it('takes the Resumen month to Movimientos', async () => {
      seedTwoPeriods()
      renderApp('/?periodo=2025-11')

      fireEvent.click(await screen.findByRole('link', { name: 'Movimientos' }))

      await waitFor(() =>
        expect(currentUrl()).toBe('/transacciones?periodo=2025-11')
      )
      expect(await screen.findAllByText('Cantina Noviembre')).not.toHaveLength(
        0
      )
      expect(screen.queryByText('Devoto Marzo')).not.toBeInTheDocument()
      expect(document.title).toBe('Movimientos · Gastos · Tatú')
    })

    it('takes the Resumen year (the default one) to Movimientos as its range', async () => {
      seedTwoPeriods()
      renderApp('/')

      fireEvent.click(await screen.findByRole('link', { name: 'Movimientos' }))

      await waitFor(() =>
        expect(currentUrl()).toBe(
          '/transacciones?desde=2025-01-01&hasta=2025-12-31'
        )
      )
      expect(await screen.findAllByText('Devoto Marzo')).not.toHaveLength(0)
      expect(screen.getAllByText('Cantina Noviembre')).not.toHaveLength(0)
    })

    it('opens the Resumen tab, with no query, from the Gastos entry on Movimientos', async () => {
      seedTwoPeriods()
      renderApp('/transacciones?periodo=2025-03&categoria=groceries')
      await screen.findAllByText('Devoto Marzo')

      fireEvent.click(screen.getByRole('button', { name: /Gastos/ }))

      await waitFor(() => expect(currentUrl()).toBe('/'))
    })

    it('takes the Movimientos month to Resumen, and no other filter', async () => {
      seedTwoPeriods()
      renderApp('/transacciones?periodo=2025-03&categoria=groceries')
      await screen.findAllByText('Devoto Marzo')

      fireEvent.click(screen.getByRole('link', { name: 'Resumen' }))

      await waitFor(() => expect(currentUrl()).toBe('/?periodo=2025-03'))
      expect(document.title).toBe('Gastos · Tatú')
    })

    it('leaves Resumen on its default for a Movimientos period it cannot show', async () => {
      seedTwoPeriods()
      renderApp('/transacciones?periodo=ultimos-3')
      await screen.findByRole('link', { name: 'Resumen' })

      fireEvent.click(screen.getByRole('link', { name: 'Resumen' }))

      await waitFor(() => expect(currentUrl()).toBe('/'))
    })

    it('carries the period Movimientos shows by default, not only the URL one', async () => {
      seedTwoPeriods()
      renderApp('/transacciones')
      await screen.findAllByText('Cantina Noviembre')

      // No `periodo` in the URL: Movimientos opened on its newest month.
      expect(screen.getByRole('link', { name: 'Resumen' })).toHaveAttribute(
        'href',
        '/?periodo=2025-11'
      )
    })

    it('goes back to the other tab with Back', async () => {
      seedTwoPeriods()
      renderApp('/?periodo=2025-11')
      fireEvent.click(await screen.findByRole('link', { name: 'Movimientos' }))
      await waitFor(() =>
        expect(currentUrl()).toBe('/transacciones?periodo=2025-11')
      )

      fireEvent.click(screen.getByRole('button', { name: 'test-back' }))

      await waitFor(() => expect(currentUrl()).toBe('/?periodo=2025-11'))
      expect(
        await screen.findByRole('link', { name: 'Movimientos' })
      ).toBeInTheDocument()
    })

    it('does nothing when the current Movimientos tab is clicked', async () => {
      seedTwoPeriods()
      renderApp('/?periodo=2025-03')
      fireEvent.click(await screen.findByRole('link', { name: 'Movimientos' }))
      await screen.findAllByText('Devoto Marzo')
      fireEvent.change(screen.getByPlaceholderText(/Buscar por comercio/), {
        target: { value: 'devoto' },
      })
      await waitFor(() => expect(currentUrl()).toContain('q=devoto'))
      const before = currentUrl()

      fireEvent.click(screen.getByRole('link', { name: 'Movimientos' }))

      expect(currentUrl()).toBe(before)
      expect(screen.getAllByText('Devoto Marzo')).not.toHaveLength(0)
      // No history entry was added: one Back returns to Resumen.
      fireEvent.click(screen.getByRole('button', { name: 'test-back' }))
      await waitFor(() => expect(currentUrl()).toBe('/?periodo=2025-03'))
    })

    it('points each current tab at the page as it is, filters and period included', async () => {
      seedTwoPeriods()
      renderApp('/transacciones?periodo=2025-03&categoria=groceries')
      await screen.findAllByText('Devoto Marzo')
      expect(screen.getByRole('link', { name: 'Movimientos' })).toHaveAttribute(
        'href',
        currentUrl()!
      )
      expect(currentUrl()).toContain('categoria=groceries')
      cleanup()
      renderApp('/?periodo=2025-03')
      expect(
        await screen.findByRole('link', { name: 'Resumen' })
      ).toHaveAttribute('href', '/?periodo=2025-03')
    })

    it('does nothing when the current Resumen tab is clicked', async () => {
      seedTwoPeriods()
      renderApp('/?periodo=2025')

      fireEvent.click(await screen.findByRole('link', { name: 'Resumen' }))

      expect(currentUrl()).toBe('/?periodo=2025')
    })
  })
  describe('No contar on a row', () => {
    it('saves the flag for the signed-in user and keeps the category', async () => {
      seed({
        transactions: [
          tx('a', '2026-03-05T00:00:00.000Z', 'DEVOTO', 'groceries'),
          tx('b', '2026-03-06T00:00:00.000Z', 'TIENDA INGLESA', 'groceries'),
        ],
      })
      renderApp('/transacciones?periodo=todo')

      fireEvent.click(
        (
          await screen.findAllByRole('button', { name: /^No contar Devoto/i })
        )[0]
      )

      await waitFor(() =>
        expect(backend.repo().row('a')?.excludedFromTotals).toBe(true)
      )
      expect(backend.repo().row('a')?.category).toBe('groceries')
      expect(backend.repo().row('b')).not.toHaveProperty('excludedFromTotals')
    })
  })
})
