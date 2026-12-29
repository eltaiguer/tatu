import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { render } from '../../test/render-with-router'
import { useStore } from 'zustand'
import userEvent from '@testing-library/user-event'
import { Toaster, toast } from 'sonner'
import { Transactions } from '../Transactions'
import type { Transaction } from '../../models'
import {
  setExcludedFromTotals,
  splitTransaction,
} from '../../services/mutations/transaction-mutations'
import {
  createInMemoryRepository,
  type InMemoryRepository,
} from '../../services/repository/in-memory-repository'
import {
  DEFAULT_URL_FILTERS,
  type UrlFilterState,
} from '../../services/filters/url-filters'
import { transactionStore } from '../../stores/transaction-store'
import { workspaceStore } from '../../stores/workspace-state'
import { replaceCustomCategories } from '../../services/categories/category-store'

function tx(id: string, overrides: Partial<Transaction> = {}): Transaction {
  return {
    id,
    date: new Date('2026-03-10T00:00:00.000Z'),
    description: id,
    amount: 100,
    currency: 'UYU',
    type: 'debit',
    source: 'bank_account',
    category: 'groceries',
    categoryConfidence: 1,
    rawData: {},
    ...overrides,
  } as Transaction
}

let repo: InMemoryRepository

afterEach(() => {
  act(() => {
    toast.dismiss()
  })
})

beforeEach(() => {
  replaceCustomCategories([])
})

function Harness({ initialFilters }: { initialFilters: UrlFilterState }) {
  const transactions = useStore(transactionStore, (s) => s.transactions)
  return (
    <Transactions
      transactions={transactions}
      initialFilters={initialFilters}
      onSetExcludedFromTotals={(ids, excluded) =>
        setExcludedFromTotals(repo, ids, excluded)
      }
      onSplitTransaction={(id, parts) => splitTransaction(repo, id, parts)}
    />
  )
}

function seed(rows: Transaction[], filters: Partial<UrlFilterState> = {}) {
  repo = createInMemoryRepository({ transactions: rows })
  transactionStore.getState().setTransactions(rows)
  workspaceStore.setState({ userId: repo.userId, status: 'ready' })
  render(<Toaster duration={30000} />)
  return render(
    <Harness
      initialFilters={{
        ...DEFAULT_URL_FILTERS,
        period: { mode: 'all' },
        ...filters,
      }}
    />
  )
}

const stored = (id: string) =>
  transactionStore.getState().transactions.find((t) => t.id === id)

// Both the desktop row and the mobile card render; [0] is the row.
const rowButton = (name: string) => screen.getAllByRole('button', { name })[0]

async function visible(element: HTMLElement | Promise<HTMLElement>) {
  const el = await element
  await waitFor(() => expect(el).toBeVisible())
  return el
}

describe('No contar on one row', () => {
  it('leaves the row out of the totals, keeping its category, with Deshacer', async () => {
    seed([tx('Devoto'), tx('Tienda Inglesa')])

    await userEvent.click(rowButton('No contar Devoto'))

    await visible(screen.findByText('No cuenta en los totales'))
    for (const read of [stored, repo.row]) {
      expect(read('Devoto')).toMatchObject({
        category: 'groceries',
        excludedFromTotals: true,
      })
    }
    // Rows that do not count are hidden unless "movimientos ignorados" is on.
    await waitFor(() =>
      expect(
        screen.queryAllByRole('checkbox', { name: 'Seleccionar Devoto' })
      ).toHaveLength(0)
    )

    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))

    await visible(screen.findByText('Se deshizo el cambio'))
    expect(stored('Devoto')).not.toHaveProperty('excludedFromTotals')
    expect(
      screen.getAllByRole('checkbox', { name: 'Seleccionar Devoto' })
    ).not.toHaveLength(0)
  })

  it('marks a row left out and offers Contar when ignored rows are shown', async () => {
    seed([tx('Devoto', { excludedFromTotals: true })], { showIgnored: true })

    expect(screen.getAllByText('No cuenta')[0]).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'No contar Devoto' })
    ).toBeNull()

    await userEvent.click(rowButton('Contar Devoto'))

    await visible(screen.findByText('Vuelve a contar en los totales'))
    for (const read of [stored, repo.row]) {
      expect(read('Devoto')).not.toHaveProperty('excludedFromTotals')
    }
    await waitFor(() => expect(screen.queryByText('No cuenta')).toBeNull())
  })

  it('is not offered on a row its category already leaves out', () => {
    seed([tx('Transferencia', { category: 'internal_transfer' })], {
      showIgnored: true,
    })

    expect(
      screen.queryByRole('button', { name: 'No contar Transferencia' })
    ).toBeNull()
  })

  it('is not offered on a split parent: its parts are what count', async () => {
    seed([tx('Devoto', { amount: 1000 })], { showIgnored: true })
    await act(async () => {
      await splitTransaction(repo, 'Devoto', [
        { description: 'Comida', amount: 600, category: 'groceries' },
        { description: 'Bebida', amount: 400, category: 'restaurants' },
      ])
    })

    await waitFor(() =>
      expect(
        screen.queryAllByRole('button', { name: 'No contar Devoto' })
      ).toHaveLength(0)
    )
    expect(
      screen.getAllByRole('button', { name: 'No contar Comida' })
    ).not.toHaveLength(0)
  })

  it('a split parent left out before its split offers Contar only on its parts', async () => {
    seed([tx('Devoto', { amount: 1000, excludedFromTotals: true })], {
      showIgnored: true,
    })
    await act(async () => {
      await splitTransaction(repo, 'Devoto', [
        { description: 'Comida', amount: 600, category: 'groceries' },
        { description: 'Bebida', amount: 400, category: 'restaurants' },
      ])
    })

    await waitFor(() =>
      expect(
        screen.getAllByRole('button', { name: 'Contar Comida' })
      ).not.toHaveLength(0)
    )
    expect(
      screen.queryAllByRole('button', { name: 'Contar Devoto' })
    ).toHaveLength(0)
  })

  it('an old Deshacer does not undo a newer click on the row', async () => {
    seed([tx('Devoto')], { showIgnored: true })

    await userEvent.click(rowButton('No contar Devoto'))
    const first = (
      await visible(screen.findByText('No cuenta en los totales'))
    ).closest('[data-sonner-toast]') as HTMLElement
    await userEvent.click(rowButton('Contar Devoto'))
    await visible(screen.findByText('Vuelve a contar en los totales'))
    await userEvent.click(rowButton('No contar Devoto'))
    await waitFor(() => expect(stored('Devoto')?.excludedFromTotals).toBe(true))

    fireEvent.click(within(first).getByRole('button', { name: 'Deshacer' }))

    await visible(
      screen.findByText('Mientras tanto cambió este movimiento; no se deshizo.')
    )
    expect(stored('Devoto')?.excludedFromTotals).toBe(true)
    expect(repo.row('Devoto')?.excludedFromTotals).toBe(true)
  })

  it('reports a failed write and leaves the row counted', async () => {
    seed([tx('Devoto')])
    repo.failOn('update', { error: new Error('timeout') })
    vi.spyOn(console, 'error').mockImplementation(() => {})

    await userEvent.click(rowButton('No contar Devoto'))

    await visible(
      screen.findByText('No se pudo dejar el movimiento fuera de los totales')
    )
    expect(stored('Devoto')).not.toHaveProperty('excludedFromTotals')
  })
})
