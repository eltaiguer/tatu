import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { render } from '../test/render-with-router'
import userEvent from '@testing-library/user-event'
import { Transactions } from './Transactions'
import type { Transaction } from '../models'

// #197: closing a dialog returns keyboard focus to the button that opened it,
// instead of dropping it to <body> (and the user back to the top of the page).

function makeTransaction(index: number): Transaction {
  return {
    id: `tx-${index}`,
    date: new Date(Date.UTC(2026, 0, index + 1)),
    description: `comercio ${index}`,
    amount: 100 + index,
    currency: 'UYU',
    type: 'debit',
    source: 'bank_account',
    rawData: {},
  }
}

const TRANSACTIONS = [makeTransaction(0), makeTransaction(1)]

async function openWithKeyboardAndEscape(opener: HTMLElement) {
  const user = userEvent.setup()
  opener.focus()
  await user.keyboard('{Enter}')
  await screen.findByRole('dialog')
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
}

describe('Transactions dialogs return focus on close', () => {
  it('returns focus to the row Editar button', async () => {
    render(<Transactions transactions={TRANSACTIONS} />)
    const opener = screen.getAllByRole('button', {
      name: 'Editar comercio 1',
    })[0]

    await openWithKeyboardAndEscape(opener)

    await waitFor(() => expect(opener).toHaveFocus())
  })

  it('returns focus to the row Editar button after Editar → Dividir… → Cancelar', async () => {
    const user = userEvent.setup()
    render(
      <Transactions
        transactions={TRANSACTIONS}
        onUpdateTransaction={vi.fn()}
        onSplitTransaction={vi.fn()}
      />
    )
    const opener = screen.getAllByRole('button', {
      name: 'Editar comercio 1',
    })[0]
    opener.focus()
    await user.keyboard('{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Dividir…' }))
    await screen.findByRole('dialog', { name: 'Dividir movimiento' })

    await user.click(screen.getByRole('button', { name: 'Cancelar' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(opener).toHaveFocus())
  })

  it('falls back to #main, not <body>, when the Editar click did not focus its button', async () => {
    const user = userEvent.setup()
    render(
      <>
        <div id="main" tabIndex={-1} />
        <Transactions
          transactions={TRANSACTIONS}
          onUpdateTransaction={vi.fn()}
          onSplitTransaction={vi.fn()}
        />
      </>
    )
    const opener = screen.getAllByRole('button', {
      name: 'Editar comercio 1',
    })[0]
    // Safari does not focus a button on click: nothing has focus (<body>).
    ;(document.activeElement as HTMLElement | null)?.blur()
    fireEvent.click(opener)
    await user.click(await screen.findByRole('button', { name: 'Dividir…' }))
    await screen.findByRole('dialog', { name: 'Dividir movimiento' })

    await user.click(screen.getByRole('button', { name: 'Cancelar' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(document.getElementById('main')).toHaveFocus())
  })

  it('returns focus to the row Dividir button', async () => {
    render(
      <Transactions transactions={TRANSACTIONS} onSplitTransaction={vi.fn()} />
    )
    const opener = screen.getAllByRole('button', {
      name: 'Dividir comercio 1',
    })[0]

    await openWithKeyboardAndEscape(opener)

    await waitFor(() => expect(opener).toHaveFocus())
  })

  it('returns focus to Etiquetas', async () => {
    const user = userEvent.setup()
    render(<Transactions transactions={TRANSACTIONS} onBulkTag={vi.fn()} />)
    await user.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar comercio 0' })[0]
    )
    await user.click(
      screen.getAllByRole('checkbox', { name: 'Seleccionar comercio 1' })[0]
    )
    const opener = screen.getByRole('button', { name: 'Etiquetas' })

    await openWithKeyboardAndEscape(opener)

    await waitFor(() => expect(opener).toHaveFocus())
  })
})
