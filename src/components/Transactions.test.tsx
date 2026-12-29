import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { render } from '../test/render-with-router'
import { Toaster } from 'sonner'
import { Transactions } from './Transactions'
import { ITEMS_PER_PAGE } from '../hooks/useTransactionFiltering'
import type { Transaction } from '../models'
import { NeedsConfirmationError, PartialWriteError } from '../utils/user-error'
import { DEFAULT_URL_FILTERS } from '../services/filters/url-filters'
import { merchantKeyOf } from '../services/merchants/merchant-key'
import { captureCsvDownload } from '../test/csv-download'
import { parseSantanderDate } from '../services/parsers/utils'
import { toMonthKey } from '../utils/date-utils'
import {
  replaceDescriptionOverrides,
  setDescriptionOverride,
} from '../services/descriptions/description-overrides'
import { createInMemoryRepository } from '../services/repository/in-memory-repository'
import { workspaceStore } from '../stores/workspace-state'

// The Filtros panel is a modal sheet in jsdom (matchMedia says "not wide").
async function openFilters() {
  fireEvent.click(screen.getByRole('button', { name: /^Filtros/ }))
  return within(await screen.findByRole('dialog', { name: 'Filtros' }))
}

async function closeFilters() {
  fireEvent.click(
    within(screen.getByRole('dialog', { name: 'Filtros' })).getByRole(
      'button',
      { name: 'Cerrar' }
    )
  )
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
}

// A category created inline is saved before it can be picked; tests that do
// that get a signed-in user whose (in-memory) server accepts writes.
function signedInRepository() {
  const repo = createInMemoryRepository()
  workspaceStore.setState({ userId: repo.userId, status: 'ready' })
  return repo
}

function makeTransaction(index: number, description?: string): Transaction {
  return {
    id: `tx-${index}`,
    date: new Date(Date.UTC(2026, 0, index + 1)),
    description: description ?? `transaction ${index}`,
    amount: 100 + index,
    currency: 'UYU',
    type: 'debit',
    source: 'bank_account',
    rawData: {},
  }
}

describe('Transactions', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('calls the newest month "Este mes" in UTC-3 when its first row is dated the 1st', () => {
    // Tx dates are calendar days stored at UTC midnight; read in local time
    // in Uruguay, Oct 1 00:00Z is still Sep 30 and the label would disagree
    // with Resumen.
    // (The suite runs in America/Montevideo by default — see vite.config.ts.)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-03T15:00:00.000Z'))
    try {
      render(
        <Transactions
          transactions={[
            {
              ...makeTransaction(0),
              date: new Date('2026-10-01T00:00:00.000Z'),
            },
          ]}
        />
      )
      fireEvent.click(screen.getByRole('button', { name: /2026/ }))

      expect(screen.getByRole('button', { name: 'Este mes' })).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Último mes' })).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('has Importar in the header', () => {
    const onImport = vi.fn()
    render(
      <Transactions transactions={[makeTransaction(0)]} onImport={onImport} />
    )

    const header = screen
      .getByRole('heading', { level: 1, name: 'Gastos' })
      .closest('header')!
    fireEvent.click(within(header).getByRole('button', { name: 'Importar' }))
    expect(onImport).toHaveBeenCalledTimes(1)
  })

  it('has the Gastos tabs in the band, Movimientos current', () => {
    render(<Transactions transactions={[makeTransaction(0)]} />)

    const tabs = screen.getByRole('navigation', { name: 'Gastos' })
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((a) => a.textContent)
    ).toEqual(['Resumen', 'Movimientos'])
    expect(
      within(tabs).getByRole('link', { name: 'Movimientos' })
    ).toHaveAttribute('aria-current', 'page')
    expect(
      within(tabs).getByRole('link', { name: 'Resumen' })
    ).not.toHaveAttribute('aria-current')
  })

  it('carries the period it shows to the Resumen tab', () => {
    render(
      <Transactions
        transactions={[makeTransaction(0)]}
        initialFilters={{
          ...DEFAULT_URL_FILTERS,
          period: { mode: 'month', y: 2026, m: 0 },
        }}
      />
    )
    expect(screen.getByRole('link', { name: 'Resumen' })).toHaveAttribute(
      'href',
      '/?periodo=2026-01'
    )
  })

  it('keeps the filters with the movements they filter, in one region', () => {
    render(<Transactions transactions={[makeTransaction(0)]} />)

    const movements = screen.getByRole('region', { name: 'Movimientos' })
    expect(
      within(movements).getByPlaceholderText(/Buscar por comercio/)
    ).toBeInTheDocument()
    expect(within(movements).getByRole('table')).toBeInTheDocument()
  })

  it('counts ignored transfers on their toggle, not as a fourth total', async () => {
    render(
      <Transactions
        transactions={[
          makeTransaction(0),
          {
            ...makeTransaction(1, 'Transferencia a mi cuenta'),
            category: 'internal_transfer',
          },
        ]}
      />
    )

    const totals = screen.getByRole('region', { name: 'Totales del período' })
    expect(
      within(totals)
        .getAllByText(
          /^(Ingresos|Gastos|Hogar|Personal|Balance|Transferencias)$/
        )
        .map((el) => el.textContent)
    ).toEqual(['Gastos', 'Hogar', 'Personal', 'Ingresos', 'Balance'])
    // The toolbar says rows are hidden without opening anything.
    expect(screen.getByText('1 movimiento oculto')).toBeInTheDocument()
    const panel = await openFilters()
    const toggle = panel.getByRole('button', {
      name: /movimientos ignorados/,
    })
    expect(toggle).toHaveTextContent('· 1')
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
  })

  describe('totals under the Hogar filter', () => {
    const rows: Transaction[] = [
      {
        ...makeTransaction(0, 'devoto'),
        category: 'groceries',
        amount: 4000,
        currency: 'UYU',
      },
      {
        ...makeTransaction(1, 'farmacia'),
        category: 'healthcare',
        amount: 50,
        currency: 'USD',
      },
      { ...makeTransaction(2, 'cena'), category: 'restaurants', amount: 999 },
      {
        ...makeTransaction(3, 'sueldo'),
        category: 'income',
        type: 'credit',
        amount: 5000,
        currency: 'USD',
      },
      {
        ...makeTransaction(4, 'misterio'),
        category: 'uncategorized',
        amount: 2025,
        currency: 'UYU',
      },
    ]
    const strip = () =>
      screen.getByRole('region', { name: 'Totales del período' })
    const view = (household: 'all' | 'household') =>
      render(
        <Transactions
          transactions={rows}
          homeCurrency="USD"
          fxRate={40}
          initialFilters={{
            ...DEFAULT_URL_FILTERS,
            period: { mode: 'all' },
            household,
          }}
        />
      )

    it('shows one tile with the household total in the home currency', () => {
      view('household')
      // $U 4.000 / 40 + US$ 50 = US$ 150
      expect(within(strip()).getByText('Gastos del hogar')).toBeInTheDocument()
      expect(within(strip()).getByText('US$ 150,00')).toBeInTheDocument()
      expect(within(strip()).getByText('2 gastos')).toBeInTheDocument()
      for (const gone of ['Ingresos', 'Gastos', 'Balance']) {
        expect(within(strip()).queryByText(gone)).toBeNull()
      }
    })

    it('keeps the five tiles without the filter', () => {
      view('all')
      expect(
        within(strip())
          .getAllByText(/^(Ingresos|Gastos|Hogar|Personal|Balance)$/)
          .map((el) => el.textContent)
      ).toEqual(['Gastos', 'Hogar', 'Personal', 'Ingresos', 'Balance'])
    })
  })

  it('says there are no ignored transfers instead of a blank disabled toggle', async () => {
    render(<Transactions transactions={[makeTransaction(0)]} />)

    const panel = await openFilters()
    expect(
      panel.getByRole('button', { name: /Sin movimientos ignorados/ })
    ).toBeDisabled()
  })

  it('flags only categories worth reviewing, without a confidence column', () => {
    render(
      <Transactions
        transactions={[
          { ...makeTransaction(0, 'sin categoria'), category: undefined },
          {
            ...makeTransaction(1, 'dudosa'),
            category: 'groceries',
            categoryConfidence: 0.4,
          },
          {
            ...makeTransaction(2, 'segura'),
            category: 'groceries',
            categoryConfidence: 0.9,
          },
          {
            ...makeTransaction(3, 'manual'),
            category: 'groceries',
            categoryConfidence: 1,
          },
        ]}
      />
    )

    expect(screen.queryByText('Conf.')).not.toBeInTheDocument()
    // Desktop table + mobile list both render; count per layout.
    const flagged = screen.getAllByText(/categoría sin asignar o asignada/)
    expect(flagged.length).toBe(4)
  })

  it('lists only the rows the Revisar marker flags with the A revisar filter', () => {
    render(
      <Transactions
        transactions={[
          { ...makeTransaction(0, 'sin categoria'), category: undefined },
          {
            ...makeTransaction(1, 'dudosa'),
            category: 'groceries',
            categoryConfidence: 0.4,
          },
          {
            ...makeTransaction(2, 'segura'),
            category: 'groceries',
            categoryConfidence: 0.9,
          },
        ]}
        initialFilters={{
          ...DEFAULT_URL_FILTERS,
          period: { mode: 'all' },
          review: true,
        }}
      />
    )

    expect(screen.getByText('Mostrando 1-2 de 2')).toBeInTheDocument()
    expect(screen.queryByText('segura')).toBeNull()
    expect(screen.getAllByText('dudosa').length).toBeGreaterThan(0)
  })

  it('clamps pagination when filtering reduces total pages', () => {
    // More than one page, all in one month, so "Siguiente" really moves on.
    const transactions = Array.from({ length: ITEMS_PER_PAGE + 5 }, (_, i) => ({
      ...makeTransaction(i, i === 3 ? 'target merchant' : `transaction ${i}`),
      date: new Date(Date.UTC(2026, 0, 1, i)),
    }))

    render(<Transactions transactions={transactions} />)

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(
      screen.getByText(
        `Mostrando ${ITEMS_PER_PAGE + 1}-${ITEMS_PER_PAGE + 5} de ${ITEMS_PER_PAGE + 5}`
      )
    ).toBeInTheDocument()
    fireEvent.change(
      screen.getByPlaceholderText('Buscar por comercio o descripción...'),
      {
        target: { value: 'target merchant' },
      }
    )

    expect(screen.getAllByText('target merchant').length).toBeGreaterThan(0)
    expect(screen.getByText('Mostrando 1-1 de 1')).toBeInTheDocument()
  })

  it('shows pagination zero count when there are no transactions', () => {
    render(<Transactions transactions={[]} />)

    // No-data empty state is handled at App level (Onboarding); the component itself
    // renders fine with an empty table and correct pagination text.
    expect(screen.getByText('Mostrando 0 de 0')).toBeInTheDocument()
  })

  it('allows searching by tags', () => {
    const transactions = [
      makeTransaction(1, 'supermarket'),
      {
        ...makeTransaction(2, 'invoice'),
        tags: ['services', 'monthly'],
      },
    ]

    render(<Transactions transactions={transactions} />)

    fireEvent.change(
      screen.getByPlaceholderText('Buscar por comercio o descripción...'),
      {
        target: { value: 'monthly' },
      }
    )

    expect(screen.getAllByText('invoice').length).toBeGreaterThan(0)
    expect(screen.queryByText('supermarket')).not.toBeInTheDocument()
  })

  it('filters transactions by description, date range, category and account', async () => {
    const transactions: Transaction[] = [
      {
        ...makeTransaction(1, 'Alpha Market'),
        // Inside the date window: only the account step removes it.
        date: new Date(Date.UTC(2026, 0, 13)),
        category: 'groceries',
        source: 'bank_account',
      },
      {
        ...makeTransaction(2, 'Alpha Card'),
        date: new Date(Date.UTC(2026, 0, 15)),
        category: 'groceries',
        source: 'credit_card',
      },
      {
        ...makeTransaction(3, 'Utilities Payment'),
        date: new Date(Date.UTC(2026, 0, 20)),
        category: 'utilities',
        source: 'bank_account',
      },
    ]

    render(<Transactions transactions={transactions} />)

    fireEvent.change(
      screen.getByPlaceholderText('Buscar por comercio o descripción...'),
      { target: { value: 'alpha' } }
    )
    fireEvent.change(screen.getByLabelText('Filtro fecha desde'), {
      target: { value: '2026-01-12' },
    })
    fireEvent.change(screen.getByLabelText('Filtro fecha hasta'), {
      target: { value: '2026-01-18' },
    })
    fireEvent.change(screen.getByLabelText('Filtro categoría'), {
      target: { value: 'groceries' },
    })
    const panel = await openFilters()
    fireEvent.click(panel.getByRole('checkbox', { name: 'Tarjeta' }))
    await closeFilters()

    expect(screen.getAllByText('Alpha Card').length).toBeGreaterThan(0)
    expect(screen.queryByText('Alpha Market')).not.toBeInTheDocument()
    expect(screen.queryByText('Utilities Payment')).not.toBeInTheDocument()
    expect(screen.getByText('Mostrando 1-1 de 1')).toBeInTheDocument()
  })

  it('shows translated category labels in filter dropdown', () => {
    render(
      <Transactions
        transactions={[
          {
            ...makeTransaction(1, 'Alpha Market'),
            category: 'groceries',
          },
          {
            ...makeTransaction(2, 'Resto del Mundo'),
            category: 'restaurants',
          },
        ]}
      />
    )

    // Open the category filter popover
    fireEvent.click(screen.getByLabelText('Filtro categoría'))

    expect(screen.getAllByText('Alimentación').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Restaurantes').length).toBeGreaterThan(0)
    expect(screen.queryByText('groceries')).not.toBeInTheDocument()
    expect(screen.queryByText('restaurants')).not.toBeInTheDocument()
  })

  it('shows filter-specific empty state when structured filters remove all matches', async () => {
    render(
      <Transactions
        transactions={[
          {
            ...makeTransaction(1, 'Alpha Market'),
            category: 'groceries',
            source: 'bank_account',
          },
        ]}
      />
    )

    const panel = await openFilters()
    fireEvent.click(panel.getByRole('checkbox', { name: 'Tarjeta' }))
    await closeFilters()

    await waitFor(() =>
      expect(screen.getAllByText('Sin resultados').length).toBeGreaterThan(0)
    )
    expect(screen.getByText('Mostrando 0 de 0')).toBeInTheDocument()
  })

  it('shows display description when present', () => {
    render(
      <Transactions
        transactions={[
          {
            ...makeTransaction(1, 'AUT 998877 DEVOTO'),
            displayDescription: 'Devoto',
          },
        ]}
      />
    )

    expect(screen.getAllByText('Devoto').length).toBeGreaterThan(0)
    expect(
      screen.getAllByText('Original: AUT 998877 DEVOTO').length
    ).toBeGreaterThan(0)
  })

  it('opens modal editor when clicking edit', () => {
    render(<Transactions transactions={[makeTransaction(1, 'merchant')]} />)

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Editar merchant' })[0]
    )

    expect(screen.getByText('Editar movimiento')).toBeInTheDocument()
    expect(screen.getByLabelText('Descripción edición')).toBeInTheDocument()
  })

  it('allows selecting transactions and triggering auto-categorization', async () => {
    const onAutoCategorizeTransactions = vi
      .fn()
      .mockResolvedValue({ categorized: 1 })

    render(
      <Transactions
        transactions={[
          makeTransaction(1, 'Devoto Supermercado'),
          makeTransaction(2, 'Netflix'),
        ]}
        onAutoCategorizeTransactions={onAutoCategorizeTransactions}
      />
    )

    fireEvent.click(
      screen.getAllByRole('checkbox', {
        name: 'Seleccionar Devoto Supermercado',
      })[0]
    )
    fireEvent.click(screen.getByRole('button', { name: 'Categorizar' }))
    fireEvent.click(screen.getByRole('button', { name: /Volver a sugerir/ }))

    await waitFor(() =>
      expect(onAutoCategorizeTransactions).toHaveBeenCalledWith(['tx-1'])
    )
  })

  it('shows selected count and pending state while auto-categorizing', async () => {
    let resolveAutoCategorize: (() => void) | undefined
    const onAutoCategorizeTransactions = vi.fn(
      () =>
        new Promise<{ categorized: number }>((resolve) => {
          resolveAutoCategorize = () => resolve({ categorized: 1 })
        })
    )

    render(
      <Transactions
        transactions={[makeTransaction(1, 'Devoto Supermercado')]}
        onAutoCategorizeTransactions={onAutoCategorizeTransactions}
      />
    )

    fireEvent.click(
      screen.getAllByRole('checkbox', {
        name: 'Seleccionar Devoto Supermercado',
      })[0]
    )

    expect(screen.getAllByText('1 seleccionado').length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'Categorizar' }))
    fireEvent.click(screen.getByRole('button', { name: /Volver a sugerir/ }))

    expect(screen.getByRole('button', { name: /Sugiriendo/ })).toBeDisabled()

    resolveAutoCategorize?.()

    await waitFor(() =>
      expect(screen.queryByText(/seleccionado/)).not.toBeInTheDocument()
    )
  })

  // One full page plus 13 more, all in the same month (one per hour) so the
  // default "newest month" period shows every row.
  const P = ITEMS_PER_PAGE
  const N = P + 13
  const manyTransactions = () =>
    Array.from({ length: N }, (_, index) => ({
      ...makeTransaction(index, `merchant ${index}`),
      date: new Date(Date.UTC(2026, 0, 1, index)),
    }))

  it('selects all page transactions via header checkbox', () => {
    render(<Transactions transactions={manyTransactions()} />)

    const headerCheckboxes = screen.getAllByRole('checkbox', {
      name: 'Seleccionar todos',
    })
    fireEvent.click(headerCheckboxes[0])

    expect(screen.getAllByText(`${P} seleccionados`).length).toBeGreaterThan(0)
    expect(
      screen.getAllByRole('checkbox', {
        name: `Seleccionar merchant ${N - 1}`,
      })[0]
    ).toHaveAttribute('aria-checked', 'true')
  })

  it('deselects all via header checkbox when all are selected', () => {
    const transactions = [
      makeTransaction(1, 'Merchant A'),
      makeTransaction(2, 'Merchant B'),
    ]

    render(<Transactions transactions={transactions} />)

    const headerCheckboxes = screen.getAllByRole('checkbox', {
      name: 'Seleccionar todos',
    })
    fireEvent.click(headerCheckboxes[0])
    expect(screen.getAllByText('2 seleccionados').length).toBeGreaterThan(0)

    fireEvent.click(headerCheckboxes[0])
    expect(screen.queryByText(/seleccionado/)).not.toBeInTheDocument()
  })

  it('unchecking page header only deselects current page — other pages remain selected', () => {
    // N transactions split across 2 pages (P on page 1, 13 on page 2)
    render(<Transactions transactions={manyTransactions()} />)

    // Select all N via header + "select all" link
    const headerCheckboxes = screen.getAllByRole('checkbox', {
      name: 'Seleccionar todos',
    })
    fireEvent.click(headerCheckboxes[0])
    fireEvent.click(screen.getByText(`Seleccionar los ${N} movimientos`))
    expect(screen.getAllByText(`${N} seleccionados`).length).toBeGreaterThan(0)

    // Navigate to page 2, then back to page 1 — all page-1 items remain checked
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    fireEvent.click(screen.getByRole('button', { name: 'Anterior' }))

    // Uncheck header on page 1 — should only deselect the P page-1 items
    const page1HeaderCheckboxes = screen.getAllByRole('checkbox', {
      name: 'Seleccionar todos',
    })
    fireEvent.click(page1HeaderCheckboxes[0])

    // 13 page-2 selections remain (not 0, which the old bug would have caused)
    expect(screen.getAllByText('13 seleccionados').length).toBeGreaterThan(0)
  })

  it('shows select-all link after selecting full page on multi-page results', () => {
    render(<Transactions transactions={manyTransactions()} />)

    const headerCheckboxes = screen.getAllByRole('checkbox', {
      name: 'Seleccionar todos',
    })
    fireEvent.click(headerCheckboxes[0])

    expect(screen.getAllByText(`${P} seleccionados`).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByText(`Seleccionar los ${N} movimientos`))

    expect(screen.getAllByText(`${N} seleccionados`).length).toBeGreaterThan(0)
  })

  it('triggers transaction update from modal edit', async () => {
    const onUpdateTransaction = vi.fn().mockResolvedValue({ affected: 1 })

    const transactions = [
      {
        ...makeTransaction(1, 'original merchant'),
        tags: ['old'],
      },
      {
        ...makeTransaction(2, 'other merchant'),
        tags: ['monthly'],
      },
    ]

    render(
      <Transactions
        transactions={transactions}
        onUpdateTransaction={onUpdateTransaction}
        repository={signedInRepository()}
      />
    )

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Editar original merchant' })[0]
    )

    fireEvent.change(screen.getByLabelText('Descripción edición'), {
      target: { value: 'Edited merchant' },
    })
    fireEvent.click(screen.getByLabelText('Categoría dropdown'))
    fireEvent.change(screen.getByLabelText('Nueva categoría'), {
      target: { value: 'services' },
    })
    fireEvent.click(screen.getByLabelText('Crear categoría'))
    // The new category is selected once it is saved.
    await waitFor(() =>
      expect(screen.getByLabelText('Categoría dropdown')).toHaveTextContent(
        /services/i
      )
    )
    fireEvent.click(screen.getByLabelText('Etiquetas dropdown'))
    fireEvent.click(screen.getAllByText('monthly')[0])
    fireEvent.click(screen.getByLabelText('Etiquetas dropdown'))
    fireEvent.change(screen.getByLabelText('Nueva etiqueta'), {
      target: { value: 'recurring' },
    })
    fireEvent.click(screen.getByLabelText('Crear etiqueta'))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() =>
      expect(onUpdateTransaction).toHaveBeenCalledWith('tx-1', {
        displayDescription: 'Edited merchant',
        category: 'services',
        tags: ['old', 'monthly', 'recurring'],
        applyScope: 'single',
      })
    )
  })

  describe('the name field opens with the row label (#296)', () => {
    const RAW =
      'COMPRA CON TARJETA DEBITO TINTORERIA MARTINIZI, MONTEVIDEO TARJ: ############9172'

    beforeEach(() => {
      replaceDescriptionOverrides({})
    })

    function openRow() {
      const onUpdateTransaction = vi.fn().mockResolvedValue({ affected: 1 })
      render(
        <Transactions
          transactions={[makeTransaction(1, RAW)]}
          onUpdateTransaction={onUpdateTransaction}
        />
      )
      fireEvent.click(
        screen.getAllByRole('button', {
          name: 'Editar Tintoreria Martinizi',
        })[0]
      )
      return onUpdateTransaction
    }
    function pickCategoryAndSave() {
      fireEvent.click(screen.getByLabelText('Categoría dropdown'))
      fireEvent.click(screen.getByRole('button', { name: /Restaurantes/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    }

    it('an untouched name sends no name', async () => {
      const onUpdateTransaction = openRow()

      pickCategoryAndSave()

      await waitFor(() => expect(onUpdateTransaction).toHaveBeenCalled())
      expect(onUpdateTransaction.mock.calls[0][1].displayDescription).toBe(
        undefined
      )
    })

    it('the clean label typed back sends no name', async () => {
      const onUpdateTransaction = openRow()
      const input = screen.getByLabelText('Descripción edición')
      fireEvent.change(input, { target: { value: '' } })
      fireEvent.change(input, { target: { value: 'Tintoreria Martinizi' } })

      pickCategoryAndSave()

      await waitFor(() => expect(onUpdateTransaction).toHaveBeenCalled())
      expect(onUpdateTransaction.mock.calls[0][1].displayDescription).toBe(
        undefined
      )
    })

    it('an override that changes while the dialog is open does not turn an untouched save into a rename', async () => {
      const onUpdateTransaction = openRow()
      act(() =>
        setDescriptionOverride({
          description: RAW,
          friendlyDescription: 'Lavadero Martinizi',
        })
      )

      pickCategoryAndSave()

      await waitFor(() => expect(onUpdateTransaction).toHaveBeenCalled())
      expect(onUpdateTransaction.mock.calls[0][1].displayDescription).toBe(
        undefined
      )
    })

    it('another name is sent', async () => {
      const onUpdateTransaction = openRow()
      fireEvent.change(screen.getByLabelText('Descripción edición'), {
        target: { value: 'Lavadero Martinizi' },
      })

      pickCategoryAndSave()

      await waitFor(() => expect(onUpdateTransaction).toHaveBeenCalled())
      expect(onUpdateTransaction.mock.calls[0][1].displayDescription).toBe(
        'Lavadero Martinizi'
      )
    })
  })

  it('keeps the editor open and shows an error when saving fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const onUpdateTransaction = vi.fn().mockRejectedValue(new Error('boom'))

    render(
      <>
        <Transactions
          transactions={[makeTransaction(1, 'merchant')]}
          onUpdateTransaction={onUpdateTransaction}
        />
        <Toaster />
      </>
    )

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Editar merchant' })[0]
    )
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(
      await screen.findByText('No se pudieron guardar los cambios')
    ).toBeTruthy()
    expect(screen.queryByText('Cambios guardados')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Descripción edición')).toBeInTheDocument()
  })

  it('reports how many transactions an apply-to-similar edit changed', async () => {
    const onUpdateTransaction = vi.fn().mockResolvedValue({ affected: 13 })

    render(
      <>
        <Transactions
          transactions={[makeTransaction(1, 'merchant')]}
          onUpdateTransaction={onUpdateTransaction}
        />
        <Toaster />
      </>
    )

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Editar merchant' })[0]
    )
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(
      await screen.findByText('Cambios aplicados a 13 movimientos')
    ).toBeTruthy()
  })

  it('tells how many transactions an apply-to-similar edit will touch', () => {
    render(
      <Transactions
        transactions={[
          // Newest first in the table, so the first "Editar" is tx-4.
          makeTransaction(0, 'Devoto'),
          // A split part shares the merchant name but is never "similar".
          { ...makeTransaction(1, 'CANTINA 25'), splitParentId: 'tx-9' },
          makeTransaction(2, 'CANTINA 25'),
          makeTransaction(3, 'Cantina 25'),
          makeTransaction(4, 'CANTINA 25'),
        ]}
        onUpdateTransaction={vi.fn()}
      />
    )

    fireEvent.click(screen.getAllByRole('button', { name: /^Editar/ })[0])

    expect(
      screen.getByLabelText(/se aplica a 3 movimientos/)
    ).toBeInTheDocument()
  })

  it('shows which transaction is being edited and explains the future-only scope', () => {
    render(
      <Transactions
        transactions={[
          makeTransaction(0, 'CANTINA 25'),
          makeTransaction(1, 'CANTINA 25'),
        ]}
        onUpdateTransaction={vi.fn()}
      />
    )

    fireEvent.click(screen.getAllByRole('button', { name: /^Editar/ })[0])

    const dialog = screen.getByRole('dialog')
    expect(
      dialog.querySelector('[data-slot="dialog-header"]')
    ).toHaveTextContent(/Cuenta \$U · -\$U 10[01],00/)

    fireEvent.click(
      screen.getByLabelText('Este y los que importes en el futuro')
    )
    expect(
      screen.getByText(/El nombre visible se comparte con todos los similares/)
    ).toBeInTheDocument()
  })

  it('opens the split dialog for the row from the edit dialog, closing the edit', () => {
    render(
      <Transactions
        transactions={[makeTransaction(0, 'CANTINA 25')]}
        onUpdateTransaction={vi.fn()}
        onSplitTransaction={vi.fn()}
      />
    )

    fireEvent.click(screen.getAllByRole('button', { name: /^Editar/ })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Dividir…' }))

    expect(
      screen.getByRole('dialog', { name: 'Dividir movimiento' })
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('dialog', { name: 'Editar movimiento' })
    ).not.toBeInTheDocument()
  })

  it('does not offer Dividir… where the view cannot split', () => {
    render(
      <Transactions
        transactions={[makeTransaction(0, 'CANTINA 25')]}
        onUpdateTransaction={vi.fn()}
      />
    )

    fireEvent.click(screen.getAllByRole('button', { name: /^Editar/ })[0])

    expect(
      screen.queryByRole('button', { name: 'Dividir…' })
    ).not.toBeInTheDocument()
  })

  it('sends matching scope when selected in editor', async () => {
    const onUpdateTransaction = vi.fn().mockResolvedValue({ affected: 1 })

    render(
      <Transactions
        transactions={[makeTransaction(1, 'AUT 998877 DEVOTO')]}
        onUpdateTransaction={onUpdateTransaction}
      />
    )

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Editar AUT 998877 DEVOTO' })[0]
    )
    fireEvent.click(screen.getByLabelText(/^Todos los similares/))
    fireEvent.change(screen.getByLabelText('Descripción edición'), {
      target: { value: 'Devoto' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() =>
      expect(onUpdateTransaction).toHaveBeenCalledWith('tx-1', {
        displayDescription: 'Devoto',
        category: null,
        tags: [],
        applyScope: 'matching_past_and_future',
      })
    )
  })

  it('sends future scope when selected in editor', async () => {
    const onUpdateTransaction = vi.fn().mockResolvedValue({ affected: 1 })

    render(
      <Transactions
        transactions={[makeTransaction(1, 'AUT 998877 DEVOTO')]}
        onUpdateTransaction={onUpdateTransaction}
      />
    )

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Editar AUT 998877 DEVOTO' })[0]
    )
    fireEvent.click(
      screen.getByLabelText('Este y los que importes en el futuro')
    )
    fireEvent.change(screen.getByLabelText('Descripción edición'), {
      target: { value: 'Devoto' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() =>
      expect(onUpdateTransaction).toHaveBeenCalledWith('tx-1', {
        displayDescription: 'Devoto',
        category: null,
        tags: [],
        applyScope: 'future_matching_only',
      })
    )
  })

  it('validates empty description before saving edit', async () => {
    const onUpdateTransaction = vi.fn().mockResolvedValue({ affected: 1 })

    render(
      <Transactions
        transactions={[makeTransaction(1, 'merchant')]}
        onUpdateTransaction={onUpdateTransaction}
      />
    )

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Editar merchant' })[0]
    )
    fireEvent.change(screen.getByLabelText('Descripción edición'), {
      target: { value: '   ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(
      screen.getByText('La descripción no puede quedar vacía')
    ).toBeInTheDocument()
    expect(onUpdateTransaction).not.toHaveBeenCalled()
  })

  it('shows category and tag suggestions in modal editor', () => {
    const transactions = [
      {
        ...makeTransaction(1, 'merchant one'),
        category: 'utilities',
        tags: ['monthly'],
      },
      {
        ...makeTransaction(2, 'merchant two'),
        category: 'custom-category',
        tags: ['fixed-cost'],
      },
    ]

    render(<Transactions transactions={transactions} />)

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Editar merchant one' })[0]
    )

    fireEvent.click(screen.getByLabelText('Categoría dropdown'))
    expect(screen.getAllByText('Servicios').length).toBeGreaterThan(0)

    fireEvent.click(screen.getByLabelText('Etiquetas dropdown'))
    expect(screen.getAllByText('monthly').length).toBeGreaterThan(0)
    expect(screen.getByText('fixed-cost')).toBeInTheDocument()
  })

  it('deletes without asking and offers an undo that restores the row', async () => {
    const tx = makeTransaction(1, 'to-delete')
    const onDeleteTransaction = vi
      .fn()
      .mockResolvedValue({ removed: [tx], reversible: true })
    const onRestoreTransactions = vi.fn().mockResolvedValue({ restored: 1 })

    render(
      <>
        <Transactions
          transactions={[tx]}
          onDeleteTransaction={onDeleteTransaction}
          onRestoreTransactions={onRestoreTransactions}
        />
        <Toaster />
      </>
    )

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Eliminar to-delete' })[0]
    )

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await waitFor(() =>
      expect(onDeleteTransaction).toHaveBeenCalledWith('tx-1', {
        allowIrreversible: false,
      })
    )
    expect(await screen.findByText('1 movimiento eliminado')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))

    expect(onRestoreTransactions).toHaveBeenCalledWith([tx])
    expect(await screen.findByText('1 movimiento restaurado')).toBeTruthy()
  })

  it('asks for confirmation only when the delete cannot be undone', async () => {
    const tx = { ...makeTransaction(1, 'split-parent'), isSplitParent: true }
    const onDeleteTransaction = vi
      .fn()
      .mockRejectedValueOnce(new NeedsConfirmationError())
      .mockResolvedValueOnce({ removed: [tx], reversible: false })

    render(
      <>
        <Transactions
          transactions={[
            tx,
            {
              ...makeTransaction(2, 'split-part'),
              splitParentId: tx.id,
            },
          ]}
          onDeleteTransaction={onDeleteTransaction}
          onRestoreTransactions={vi.fn()}
        />
        <Toaster />
      </>
    )

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Eliminar split-parent' })[0]
    )
    await waitFor(() => screen.getByRole('alertdialog'))
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Eliminar',
      })
    )

    await waitFor(() =>
      expect(onDeleteTransaction).toHaveBeenLastCalledWith('tx-1', {
        allowIrreversible: true,
      })
    )
    expect(await screen.findByText('1 movimiento eliminado')).toBeTruthy()
    expect(
      screen.queryByRole('button', { name: 'Deshacer' })
    ).not.toBeInTheDocument()
  })

  it('does not delete when an irreversible delete is not confirmed', async () => {
    const onDeleteTransaction = vi
      .fn()
      .mockRejectedValue(new NeedsConfirmationError())

    render(
      <Transactions
        transactions={[makeTransaction(1, 'to-keep')]}
        onDeleteTransaction={onDeleteTransaction}
        onRestoreTransactions={vi.fn()}
      />
    )

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Eliminar to-keep' })[0]
    )

    await waitFor(() => screen.getByRole('alertdialog'))
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Cancelar',
      })
    )

    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    )
    expect(onDeleteTransaction).toHaveBeenCalledTimes(1)
  })

  it('shows an error, not a success, when a delete fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const onDeleteTransaction = vi.fn().mockRejectedValue(new Error('boom'))

    render(
      <>
        <Transactions
          transactions={[makeTransaction(1, 'to-keep')]}
          onDeleteTransaction={onDeleteTransaction}
          onRestoreTransactions={vi.fn()}
        />
        <Toaster />
      </>
    )

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Eliminar to-keep' })[0]
    )

    expect(
      await screen.findByText('No se pudo eliminar el movimiento')
    ).toBeTruthy()
    expect(screen.queryByText(/eliminada/)).not.toBeInTheDocument()
  })

  it('bulk categorizes selected transactions', async () => {
    const onBulkCategorize = vi.fn().mockResolvedValue({ updated: 2 })

    render(
      <Transactions
        transactions={[
          makeTransaction(1, 'Devoto'),
          makeTransaction(2, 'Netflix'),
        ]}
        onBulkCategorize={onBulkCategorize}
      />
    )

    fireEvent.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar Devoto' })[0]
    )
    fireEvent.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar Netflix' })[0]
    )

    fireEvent.click(screen.getByRole('button', { name: 'Categorizar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Entretenimiento' }))

    await waitFor(() =>
      expect(onBulkCategorize).toHaveBeenCalledWith(
        ['tx-1', 'tx-2'],
        'entertainment'
      )
    )
  })

  it('bulk deletes without asking and offers undo for all of them', async () => {
    const a = makeTransaction(1, 'Merchant A')
    const b = makeTransaction(2, 'Merchant B')
    const onBulkDelete = vi
      .fn()
      .mockResolvedValue({ removed: [a, b], reversible: true })
    const onRestoreTransactions = vi.fn().mockResolvedValue({ restored: 2 })

    render(
      <>
        <Transactions
          transactions={[a, b]}
          onBulkDelete={onBulkDelete}
          onRestoreTransactions={onRestoreTransactions}
        />
        <Toaster />
      </>
    )

    fireEvent.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar Merchant A' })[0]
    )
    fireEvent.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar Merchant B' })[0]
    )
    fireEvent.click(screen.getByRole('button', { name: /^Eliminar$/ }))

    await waitFor(() =>
      expect(onBulkDelete).toHaveBeenCalledWith(['tx-1', 'tx-2'], {
        allowIrreversible: false,
      })
    )
    expect(await screen.findByText('2 movimientos eliminados')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(onRestoreTransactions).toHaveBeenCalledWith([a, b])
  })

  it('reports a partial bulk edit with how many saved, and retries only the rest', async () => {
    const retry = vi.fn().mockResolvedValue({ updated: 1 })
    const onSetExcludedFromTotals = vi
      .fn()
      .mockRejectedValue(
        new PartialWriteError('Se actualizaron 247 de 300', 247, 300, retry)
      )

    render(
      <>
        <Transactions
          transactions={[makeTransaction(1, 'Merchant A')]}
          onSetExcludedFromTotals={onSetExcludedFromTotals}
          onReload={vi.fn()}
        />
        <Toaster />
      </>
    )

    fireEvent.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar Merchant A' })[0]
    )
    fireEvent.click(screen.getByRole('button', { name: /^No contar$/ }))

    expect(
      await screen.findByText('Se actualizaron 247 de 300 — reintentar')
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(retry).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Cambios guardados')).toBeTruthy()
  })

  it('keeps undo for the rows a partial delete did remove', async () => {
    const a = makeTransaction(1, 'Merchant A')
    const b = makeTransaction(2, 'Merchant B')
    const onBulkDelete = vi.fn().mockRejectedValue(
      new PartialWriteError('Se eliminaron 1 de 2', 1, 2, vi.fn(), {
        removed: [a],
        reversible: true,
      })
    )
    const onRestoreTransactions = vi.fn().mockResolvedValue({ restored: 1 })

    render(
      <>
        <Transactions
          transactions={[a, b]}
          onBulkDelete={onBulkDelete}
          onRestoreTransactions={onRestoreTransactions}
        />
        <Toaster />
      </>
    )

    fireEvent.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar Merchant A' })[0]
    )
    fireEvent.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar Merchant B' })[0]
    )
    fireEvent.click(screen.getByRole('button', { name: /^Eliminar$/ }))

    expect(
      await screen.findByText('Se eliminaron 1 de 2 — reintentar')
    ).toBeTruthy()
    expect(await screen.findByText('1 movimiento eliminado')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(onRestoreTransactions).toHaveBeenCalledWith([a])
  })

  it('does not bulk delete when an irreversible delete is not confirmed', async () => {
    const onBulkDelete = vi.fn().mockRejectedValue(new NeedsConfirmationError())

    render(
      <Transactions
        transactions={[makeTransaction(1, 'Merchant A')]}
        onBulkDelete={onBulkDelete}
        onRestoreTransactions={vi.fn()}
      />
    )

    fireEvent.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar Merchant A' })[0]
    )
    fireEvent.click(screen.getByRole('button', { name: /^Eliminar$/ }))

    await waitFor(() => screen.getByRole('alertdialog'))
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Cancelar',
      })
    )

    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    )
    expect(onBulkDelete).toHaveBeenCalledTimes(1)
  })

  it('titles the irreversible bulk delete with the count in the plural', async () => {
    const onBulkDelete = vi.fn().mockRejectedValue(new NeedsConfirmationError())

    render(
      <Transactions
        transactions={[
          makeTransaction(1, 'Merchant A'),
          makeTransaction(2, 'Merchant B'),
        ]}
        onBulkDelete={onBulkDelete}
        onRestoreTransactions={vi.fn()}
      />
    )

    fireEvent.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar Merchant A' })[0]
    )
    fireEvent.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar Merchant B' })[0]
    )
    fireEvent.click(screen.getByRole('button', { name: /^Eliminar$/ }))

    const dialog = await screen.findByRole('alertdialog')
    expect(
      within(dialog).getByText('¿Eliminar 2 movimientos?')
    ).toBeInTheDocument()
  })

  it('says what applied when a bulk tag step fails part-way', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const onBulkTag = vi
      .fn()
      .mockResolvedValueOnce({ updated: 1 })
      .mockRejectedValue(new Error('boom'))

    render(
      <>
        <Transactions
          transactions={[makeTransaction(1, 'Devoto')]}
          onBulkTag={onBulkTag}
        />
        <Toaster />
      </>
    )

    fireEvent.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar Devoto' })[0]
    )
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Acciones' })).getByRole(
        'button',
        { name: 'Etiquetas' }
      )
    )
    fireEvent.click(screen.getByRole('button', { name: /^Etiquetas/ }))
    for (const tag of ['viaje', 'trabajo']) {
      fireEvent.change(screen.getByLabelText('Buscar o crear etiqueta'), {
        target: { value: tag },
      })
      fireEvent.click(
        screen.getByRole('button', { name: `Crear etiqueta "${tag}"` })
      )
    }
    fireEvent.click(screen.getByRole('button', { name: 'Agregar etiquetas' }))

    expect(
      await screen.findByText(
        /Se aplicó la etiqueta "viaje", pero falló el resto: No se pudieron actualizar/
      )
    ).toBeTruthy()
    expect(screen.queryByText(/actualizada/)).not.toBeInTheDocument()
  })

  it('offers to retry the rest when a bulk tag step saved only some rows', async () => {
    const retry = vi.fn().mockResolvedValue({ updated: 1 })
    const onBulkTag = vi
      .fn()
      .mockResolvedValueOnce({ updated: 2 })
      .mockRejectedValue(
        new PartialWriteError('Se actualizaron 1 de 2', 1, 2, retry)
      )

    render(
      <>
        <Transactions
          transactions={[makeTransaction(1, 'Devoto')]}
          onBulkTag={onBulkTag}
        />
        <Toaster />
      </>
    )

    fireEvent.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar Devoto' })[0]
    )
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Acciones' })).getByRole(
        'button',
        { name: 'Etiquetas' }
      )
    )
    fireEvent.click(screen.getByRole('button', { name: /^Etiquetas/ }))
    for (const tag of ['viaje', 'trabajo']) {
      fireEvent.change(screen.getByLabelText('Buscar o crear etiqueta'), {
        target: { value: tag },
      })
      fireEvent.click(
        screen.getByRole('button', { name: `Crear etiqueta "${tag}"` })
      )
    }
    fireEvent.click(screen.getByRole('button', { name: 'Agregar etiquetas' }))

    expect(
      await screen.findByText(
        'Se aplicó la etiqueta "viaje", pero falló el resto: Se actualizaron 1 de 2 — reintentar'
      )
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('retrying a partial tag step also applies the tags that never ran', async () => {
    const retry = vi.fn().mockResolvedValue({ updated: 1 })
    const onBulkTag = vi
      .fn()
      .mockRejectedValueOnce(
        new PartialWriteError('Se actualizaron 1 de 2', 1, 2, retry)
      )
      .mockResolvedValue({ updated: 2 })

    render(
      <>
        <Transactions
          transactions={[makeTransaction(1, 'Devoto')]}
          onBulkTag={onBulkTag}
        />
        <Toaster />
      </>
    )

    fireEvent.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar Devoto' })[0]
    )
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Acciones' })).getByRole(
        'button',
        { name: 'Etiquetas' }
      )
    )
    fireEvent.click(screen.getByRole('button', { name: /^Etiquetas/ }))
    for (const tag of ['viaje', 'trabajo']) {
      fireEvent.change(screen.getByLabelText('Buscar o crear etiqueta'), {
        target: { value: tag },
      })
      fireEvent.click(
        screen.getByRole('button', { name: `Crear etiqueta "${tag}"` })
      )
    }
    fireEvent.click(screen.getByRole('button', { name: 'Agregar etiquetas' }))

    expect(
      await screen.findByText('Se actualizaron 1 de 2 — reintentar')
    ).toBeTruthy()
    expect(onBulkTag).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))

    expect(await screen.findByText('Cambios guardados')).toBeTruthy()
    expect(retry).toHaveBeenCalledTimes(1)
    expect(onBulkTag).toHaveBeenCalledWith(['tx-1'], 'trabajo')
  })

  it('offers undo for the rows a retried delete removed', async () => {
    const b = makeTransaction(2, 'Merchant B')
    const retry = vi.fn().mockResolvedValue({ removed: [b], reversible: true })
    const onBulkDelete = vi.fn().mockRejectedValue(
      new PartialWriteError('Se eliminaron 0 de 1', 0, 1, retry, {
        removed: [],
        reversible: true,
      })
    )
    const onRestoreTransactions = vi.fn().mockResolvedValue({ restored: 1 })

    render(
      <>
        <Transactions
          transactions={[b]}
          onBulkDelete={onBulkDelete}
          onRestoreTransactions={onRestoreTransactions}
        />
        <Toaster />
      </>
    )

    fireEvent.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar Merchant B' })[0]
    )
    fireEvent.click(screen.getByRole('button', { name: /^Eliminar$/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))

    expect(await screen.findByText('1 movimiento eliminado')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(onRestoreTransactions).toHaveBeenCalledWith([b])
  })

  it('bulk tags selected transactions', async () => {
    const onBulkTag = vi.fn().mockResolvedValue({ updated: 2 })

    render(
      <Transactions
        transactions={[
          { ...makeTransaction(1, 'Devoto'), tags: ['monthly'] },
          makeTransaction(2, 'Netflix'),
        ]}
        onBulkTag={onBulkTag}
      />
    )

    fireEvent.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar Devoto' })[0]
    )
    fireEvent.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar Netflix' })[0]
    )

    fireEvent.click(
      within(screen.getByRole('group', { name: 'Acciones' })).getByRole(
        'button',
        { name: 'Etiquetas' }
      )
    )

    fireEvent.click(screen.getByRole('button', { name: /^Etiquetas/ }))

    const tagButtons = screen.getAllByText('#monthly')
    fireEvent.click(tagButtons[tagButtons.length - 1])

    fireEvent.click(screen.getByRole('button', { name: 'Agregar etiquetas' }))

    await waitFor(() =>
      expect(onBulkTag).toHaveBeenCalledWith(['tx-1', 'tx-2'], 'monthly')
    )
  })

  it('bulk tags with a new tag via create button', async () => {
    const onBulkTag = vi.fn().mockResolvedValue({ updated: 2 })

    render(
      <Transactions
        transactions={[makeTransaction(1, 'Devoto')]}
        onBulkTag={onBulkTag}
      />
    )

    fireEvent.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar Devoto' })[0]
    )

    fireEvent.click(
      within(screen.getByRole('group', { name: 'Acciones' })).getByRole(
        'button',
        { name: 'Etiquetas' }
      )
    )

    fireEvent.click(screen.getByRole('button', { name: /^Etiquetas/ }))

    fireEvent.change(screen.getByLabelText('Buscar o crear etiqueta'), {
      target: { value: 'new-tag' },
    })

    fireEvent.click(
      screen.getByRole('button', { name: /Crear etiqueta "new-tag"/ })
    )

    fireEvent.click(screen.getByRole('button', { name: 'Agregar etiquetas' }))

    await waitFor(() =>
      expect(onBulkTag).toHaveBeenCalledWith(['tx-1'], 'new-tag')
    )
  })

  describe('Exportar', () => {
    const rows: Transaction[] = [
      { ...makeTransaction(0, 'super'), category: 'groceries' },
      { ...makeTransaction(1, 'pago tarjeta'), category: 'internal_transfer' },
    ]

    async function exportedDescriptions(showIgnored: boolean) {
      const csv = captureCsvDownload()
      try {
        render(
          <Transactions
            transactions={rows}
            initialFilters={{
              ...DEFAULT_URL_FILTERS,
              period: { mode: 'all' },
              showIgnored,
            }}
          />
        )
        fireEvent.click(screen.getByRole('button', { name: 'Exportar' }))
        const [header, ...data] = await csv.rows()
        const description = header.indexOf('Description')
        return data.map((row) => row[description])
      } finally {
        csv.restore()
      }
    }

    it('writes the ignored rows on screen when "show ignored" is on', async () => {
      expect(await exportedDescriptions(true)).toEqual(
        expect.arrayContaining(['super', 'pago tarjeta'])
      )
    })

    it('leaves out the ignored rows hidden from the list', async () => {
      expect(await exportedDescriptions(false)).toEqual(['super'])
    })
  })

  it('exports only the household rows, marked si, under the Hogar filter', async () => {
    const csv = captureCsvDownload()
    try {
      render(
        <Transactions
          transactions={[
            { ...makeTransaction(0, 'devoto'), category: 'groceries' },
            { ...makeTransaction(1, 'cena'), category: 'restaurants' },
            { ...makeTransaction(2, 'misterio'), category: 'uncategorized' },
          ]}
          initialFilters={{
            ...DEFAULT_URL_FILTERS,
            period: { mode: 'all' },
            household: 'household',
          }}
        />
      )
      fireEvent.click(screen.getByRole('button', { name: 'Exportar' }))
      const [header, ...data] = await csv.rows()
      expect(data.map((row) => row[header.indexOf('Description')])).toEqual([
        'devoto',
      ])
      expect(data.map((row) => row[header.indexOf('hogar')])).toEqual(['si'])
    } finally {
      csv.restore()
    }
  })

  // #194: the floating selection bar was a single 864px row centred on the
  // screen, so on a 390px phone Ignorar/Eliminar/× sat off-screen, and its
  // z-[70] put it above the dialog overlay (z-50). jsdom has no layout, so
  // this pins the responsive classes; the PR carries the Playwright check.
  describe('selection bar layout (#194)', () => {
    function selectOne() {
      render(
        <Transactions
          transactions={[makeTransaction(1, 'Devoto')]}
          onBulkTag={vi.fn()}
          onSetExcludedFromTotals={vi.fn()}
        />
      )
      fireEvent.click(
        screen.getAllByRole('checkbox', { name: 'Seleccionar Devoto' })[0]
      )
      return screen.getByRole('region', { name: 'Acciones de selección' })
    }

    it('sits under dialog overlays (z-50) instead of above them', () => {
      const bar = selectOne()
      expect(bar).toHaveClass('z-40')
      expect(bar).not.toHaveClass('z-[70]')
    })

    it('spans the screen and wraps its actions below md', () => {
      const bar = selectOne()
      expect(bar).toHaveClass('inset-x-4', 'md:inset-x-auto')
      expect(within(bar).getByRole('group', { name: 'Acciones' })).toHaveClass(
        'max-md:flex-wrap'
      )
    })

    it('has no Editar button: the rows have their own', () => {
      const bar = selectOne()
      const group = within(bar).getByRole('group', { name: 'Acciones' })
      expect(within(group).queryByRole('button', { name: /Editar/ })).toBeNull()
    })

    it('never wraps an action label mid-word', () => {
      const bar = selectOne()
      for (const name of [
        'Categorizar',
        'No contar',
        'Etiquetas',
        'Eliminar',
      ]) {
        expect(within(bar).getByRole('button', { name })).toHaveClass(
          'whitespace-nowrap'
        )
      }
      expect(
        within(bar).getByRole('button', { name: 'Deseleccionar' })
      ).toBeInTheDocument()
    })
  })
})

// A link that filters but names no period means all time, whatever filter
// it carries (Resumen's "Mayores comercios" links by merchant).
describe('Transactions deep links without a period', () => {
  const rows: Transaction[] = [
    {
      ...makeTransaction(0, 'UBER'),
      date: new Date('2026-02-10T00:00:00.000Z'),
    },
    {
      ...makeTransaction(1, 'DISCO'),
      date: new Date('2026-03-10T00:00:00.000Z'),
    },
  ]

  it('shows every month for a merchant link', () => {
    render(
      <Transactions
        transactions={rows}
        initialFilters={{
          ...DEFAULT_URL_FILTERS,
          merchant: merchantKeyOf(rows[0]),
        }}
      />
    )

    expect(
      screen.getByText(/1 movimiento · filtrado · Todo el período/)
    ).toBeInTheDocument()
  })

  it('opens a plain visit on the newest month', () => {
    render(<Transactions transactions={rows} />)

    expect(screen.queryAllByText('UBER')).toHaveLength(0)
    expect(screen.getAllByText('DISCO').length).toBeGreaterThan(0)
  })
})

// #58: Transacciones' month range must hold exactly the rows Resumen sums for
// that month (calendar months, read in UTC), in any browser zone. Three
// shapes of the same calendar day: parsed now, stored at UTC midnight, and
// stored before #58 by a UTC-3 browser (03:00Z).
describe('Transactions month range', () => {
  function at(id: string, date: Date): Transaction {
    return { ...makeTransaction(0, id), id, date }
  }
  const rows: Transaction[] = [
    ['28/02/2026', '2026-02-28'],
    ['01/03/2026', '2026-03-01'],
    ['31/03/2026', '2026-03-31'],
    ['01/04/2026', '2026-04-01'],
  ].flatMap(([csv, iso]) => [
    at(`csv ${iso}`, parseSantanderDate(csv)),
    at(`stored ${iso}`, new Date(`${iso}T00:00:00.000Z`)),
    at(`pre-58 ${iso}`, new Date(`${iso}T03:00:00.000Z`)),
  ])

  it('a month link shows exactly the rows Resumen counts in that month', () => {
    render(
      <Transactions
        transactions={rows}
        initialFilters={{
          ...DEFAULT_URL_FILTERS,
          period: { mode: 'month', y: 2026, m: 2 },
        }}
      />
    )

    const shown = rows
      .filter((row) => screen.queryAllByText(row.description).length > 0)
      .map((row) => row.id)
    expect(shown).toEqual([
      'csv 2026-03-01',
      'stored 2026-03-01',
      'pre-58 2026-03-01',
      'csv 2026-03-31',
      'stored 2026-03-31',
      'pre-58 2026-03-31',
    ])
    expect(
      rows.filter((row) => toMonthKey(row.date) === '2026-03').map((r) => r.id)
    ).toEqual(shown)
  })

  it('opens on the calendar month of the newest row', () => {
    render(
      <Transactions
        transactions={[at('stored', new Date('2026-03-01T00:00:00.000Z'))]}
      />
    )

    expect(screen.getByRole('button', { name: /Marzo 2026/ })).toBeTruthy()
    expect(screen.getAllByText('stored').length).toBeGreaterThan(0)
  })

  it('shows each row on its own calendar day', () => {
    render(
      <Transactions
        transactions={[
          at('stored', new Date('2026-03-01T00:00:00.000Z')),
          at('pre-58', new Date('2026-03-01T03:00:00.000Z')),
        ]}
        initialFilters={{ ...DEFAULT_URL_FILTERS, period: { mode: 'all' } }}
      />
    )

    expect(screen.getAllByText('01/03/2026').length).toBeGreaterThan(0)
    expect(screen.queryAllByText('28/02/2026')).toHaveLength(0)
  })

  describe('month picker', () => {
    const row = (id: string, date: string, extra: Partial<Transaction> = {}) =>
      ({
        ...makeTransaction(0, id),
        id,
        date: new Date(`${date}T00:00:00.000Z`),
        ...extra,
      }) as Transaction
    const rows = [
      row('m1', '2025-03-10'),
      row('m2', '2025-03-20'),
      row('n1', '2025-11-01'),
      row('n2', '2025-11-12', { category: 'restaurants' }),
      row('n3', '2025-11-25'),
      row('t1', '2025-11-15', { category: 'internal_transfer' }),
      row('d1', '2025-12-01'),
      row('d2', '2025-12-30'),
    ]

    function withClock(run: () => void) {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-11-20T15:00:00.000Z'))
      try {
        run()
      } finally {
        vi.useRealTimers()
      }
    }

    it('is wired to the view rows', () => {
      withClock(() => {
        render(<Transactions transactions={rows} />)
        fireEvent.click(screen.getByRole('button', { name: 'Diciembre 2025' }))
        for (const name of [
          'marzo 2025, 2 movimientos, mes incompleto',
          'noviembre 2025, 3 movimientos',
          'diciembre 2025, 2 movimientos',
          'enero 2025, sin movimientos',
        ]) {
          expect(screen.getByRole('button', { name })).toBeTruthy()
        }
      })
    })

    it('counts what picking the month lists, following the ignored toggle', () => {
      withClock(() => {
        render(<Transactions transactions={rows} />)
        fireEvent.click(screen.getByRole('button', { name: 'Diciembre 2025' }))
        fireEvent.click(
          screen.getByRole('button', { name: 'noviembre 2025, 3 movimientos' })
        )
        expect(screen.getByText(/^3 movimientos · Noviembre 2025/)).toBeTruthy()

        fireEvent.click(screen.getByRole('button', { name: /^Filtros/ }))
        const panel = within(screen.getByRole('dialog', { name: 'Filtros' }))
        fireEvent.click(
          panel.getByRole('button', { name: /movimientos ignorados/ })
        )
        fireEvent.click(panel.getByRole('button', { name: 'Cerrar' }))
        expect(screen.queryByRole('dialog')).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: 'Noviembre 2025' }))
        expect(
          screen.getByRole('button', { name: 'noviembre 2025, 4 movimientos' })
        ).toBeTruthy()
      })
    })

    it('still reaches other years when the search matches nothing', () => {
      withClock(() => {
        render(
          <Transactions
            transactions={[...rows, row('old', '2024-06-10')]}
            initialFilters={{ ...DEFAULT_URL_FILTERS, search: 'zzz-no-hits' }}
          />
        )
        fireEvent.click(screen.getByRole('button', { name: 'Todo el período' }))
        const prev = screen.getByRole('button', {
          name: 'Año anterior',
        }) as HTMLButtonElement
        expect(prev.disabled).toBe(false)
      })
    })

    it('counts follow the household rules under the Hogar filter', () => {
      withClock(() => {
        render(
          <Transactions
            transactions={[
              row('h1', '2025-11-05', { household: true }),
              row('h2', '2025-11-06', { household: true }),
              row('o1', '2025-11-07', { household: false }),
              row('o2', '2025-12-02', { household: false }),
            ]}
            initialFilters={{ ...DEFAULT_URL_FILTERS, household: 'household' }}
          />
        )
        fireEvent.click(screen.getByRole('button', { name: 'Todo el período' }))
        expect(
          screen.getByRole('button', {
            name: /^noviembre 2025, 2 movimientos/,
          })
        ).toBeTruthy()
        expect(
          screen.getByRole('button', {
            name: 'diciembre 2025, sin movimientos',
          })
        ).toBeTruthy()
      })
    })

    it('follows the other filters', () => {
      withClock(() => {
        render(
          <Transactions
            transactions={rows}
            initialFilters={{
              ...DEFAULT_URL_FILTERS,
              categories: ['restaurants'],
            }}
          />
        )
        fireEvent.click(screen.getByRole('button', { name: 'Todo el período' }))
        for (const name of [
          'noviembre 2025, 1 movimiento',
          'diciembre 2025, sin movimientos',
          'marzo 2025, sin movimientos',
        ]) {
          expect(screen.getByRole('button', { name })).toBeTruthy()
        }
      })
    })
  })
})
