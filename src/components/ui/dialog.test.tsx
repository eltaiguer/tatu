import { describe, expect, it } from 'vitest'
import { useState } from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './dialog'
import {
  AlertDialog,
  AlertDialogBody,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './alert-dialog'

// The app's dialogs are controlled (open + onOpenChange) and have no
// DialogTrigger, so Radix has nothing to return focus to on close.
function ControlledDialog({ removeOpenerOnClose = false }) {
  const [open, setOpen] = useState(false)
  const [openerGone, setOpenerGone] = useState(false)
  return (
    <>
      <button type="button">Antes</button>
      {!openerGone && (
        <button type="button" onClick={() => setOpen(true)}>
          Abrir
        </button>
      )}
      <Dialog
        open={open}
        onOpenChange={(isOpen) => {
          setOpen(isOpen)
          if (!isOpen && removeOpenerOnClose) setOpenerGone(true)
        }}
      >
        <DialogContent>
          <DialogTitle>Diálogo</DialogTitle>
          <DialogDescription>Contenido</DialogDescription>
          <button type="button" onClick={() => setOpen(false)}>
            Cancelar
          </button>
        </DialogContent>
      </Dialog>
    </>
  )
}

function ControlledAlertDialog() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Eliminar
      </button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogTitle>¿Eliminar?</AlertDialogTitle>
          <AlertDialogDescription>No se puede deshacer.</AlertDialogDescription>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

describe('DialogContent focus', () => {
  it('returns focus to the button that opened it when closed with Escape', async () => {
    const user = userEvent.setup()
    render(<ControlledDialog />)
    const opener = screen.getByRole('button', { name: 'Abrir' })

    await user.click(opener)
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(opener).toHaveFocus())
  })

  it('returns focus to the opener when closed from inside the dialog', async () => {
    const user = userEvent.setup()
    render(<ControlledDialog />)
    const opener = screen.getByRole('button', { name: 'Abrir' })

    await user.click(opener)
    await user.click(await screen.findByRole('button', { name: 'Cancelar' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(opener).toHaveFocus())
  })

  it('falls back to the main region when the opener is gone after closing', async () => {
    const user = userEvent.setup()
    render(
      <main id="main" tabIndex={-1}>
        <ControlledDialog removeOpenerOnClose />
      </main>
    )

    await user.click(screen.getByRole('button', { name: 'Abrir' }))
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByRole('button', { name: 'Abrir' })).toBeNull()
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus())
  })

  it('leaves focus on the page when the opener is gone and there is no main region', async () => {
    const user = userEvent.setup()
    render(<ControlledDialog removeOpenerOnClose />)

    await user.click(screen.getByRole('button', { name: 'Abrir' }))
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(document.body).toHaveFocus())
  })

  it('returns focus to the opener of a confirmation dialog', async () => {
    const user = userEvent.setup()
    render(<ControlledAlertDialog />)
    const opener = screen.getByRole('button', { name: 'Eliminar' })

    await user.click(opener)
    await screen.findByRole('alertdialog')
    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    await waitFor(() => expect(opener).toHaveFocus())
  })

  it('names the close button in Spanish', async () => {
    const user = userEvent.setup()
    render(<ControlledDialog />)

    await user.click(screen.getByRole('button', { name: 'Abrir' }))

    expect(
      await screen.findByRole('button', { name: 'Cerrar' })
    ).toBeInTheDocument()
  })
})

// The chrome's parts are plain divs (no landmark roles: a dialog with several
// banners would confuse a screen reader), so they are found by their slot.
function slot(root: HTMLElement, name: string): HTMLElement {
  const el = root.querySelector<HTMLElement>(`[data-slot="${name}"]`)
  if (!el) throw new Error(`no ${name} in the dialog`)
  return el
}

describe('dialog chrome', () => {
  function Chrome({ start }: { start?: React.ReactNode }) {
    return (
      <Dialog open>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar movimiento</DialogTitle>
            <DialogDescription>Detalle</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <label>
              Nombre
              <input />
            </label>
          </DialogBody>
          <DialogFooter start={start}>
            <button type="button">Cancelar</button>
            <button type="button">Guardar</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }

  it('lays out a header, a body and a footer inside the dialog, in that order', () => {
    render(<Chrome />)
    const dialog = screen.getByRole('dialog', { name: 'Editar movimiento' })
    const header = slot(dialog, 'dialog-header')
    const body = slot(dialog, 'dialog-body')
    const footer = slot(dialog, 'dialog-footer')

    expect(within(header).getByText('Editar movimiento')).toBeInTheDocument()
    expect(within(header).getByText('Detalle')).toBeInTheDocument()
    expect(within(body).getByLabelText('Nombre')).toBeInTheDocument()
    expect(
      within(footer).getByRole('button', { name: 'Guardar' })
    ).toBeInTheDocument()
    expect(
      header.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(
      body.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('keeps the close button and the accessible description', () => {
    render(<Chrome />)
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAccessibleDescription('Detalle')
    expect(
      within(dialog).getByRole('button', { name: 'Cerrar' })
    ).toBeInTheDocument()
  })

  it('puts the start slot before the actions in the footer', () => {
    render(<Chrome start={<p>Estas copias suman $ 10</p>} />)
    const footer = slot(screen.getByRole('dialog'), 'dialog-footer')
    const note = within(footer).getByText('Estas copias suman $ 10')
    const cancel = within(footer).getByRole('button', { name: 'Cancelar' })
    const save = within(footer).getByRole('button', { name: 'Guardar' })

    expect(
      note.compareDocumentPosition(cancel) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(
      cancel.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('renders no start slot when none is given', () => {
    render(<Chrome />)
    const footer = slot(screen.getByRole('dialog'), 'dialog-footer')
    expect(footer.querySelector('[data-slot="dialog-footer-start"]')).toBeNull()
  })

  it('gives the confirmation dialog the same header, body and footer', () => {
    render(
      <AlertDialog open>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar?</AlertDialogTitle>
            <AlertDialogDescription>
              No se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogBody>Detalle largo</AlertDialogBody>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    )
    const dialog = screen.getByRole('alertdialog')
    expect(slot(dialog, 'alert-dialog-header')).toHaveTextContent('¿Eliminar?')
    expect(slot(dialog, 'alert-dialog-body')).toHaveTextContent('Detalle largo')
    expect(slot(dialog, 'alert-dialog-footer')).toContainElement(
      within(dialog).getByRole('button', { name: 'Cancelar' })
    )
    // A confirmation has no X: it is answered, not dismissed.
    expect(within(dialog).queryByRole('button', { name: 'Cerrar' })).toBeNull()
  })

  it('lets a confirmation footer carry a start note too', () => {
    render(
      <AlertDialog open>
        <AlertDialogContent>
          <AlertDialogTitle>¿Eliminar?</AlertDialogTitle>
          <AlertDialogDescription>No se puede deshacer.</AlertDialogDescription>
          <AlertDialogFooter start={<p>3 movimientos</p>}>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    )
    const footer = slot(screen.getByRole('alertdialog'), 'alert-dialog-footer')
    expect(within(footer).getByText('3 movimientos')).toBeInTheDocument()
    expect(
      within(footer).getByRole('button', { name: 'Cancelar' })
    ).toBeInTheDocument()
  })
})
