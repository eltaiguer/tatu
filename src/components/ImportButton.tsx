import { Upload } from 'lucide-react'
import { Button } from './ui/button'

// The page headers' primary action (Resumen, Transacciones): opens the import
// dialog. The sidebar no longer carries it.
export function ImportButton({ onClick }: { onClick: () => void }) {
  return (
    <Button size="sm" onClick={onClick}>
      <Upload size={15} strokeWidth={2.2} aria-hidden="true" />
      Importar
    </Button>
  )
}
