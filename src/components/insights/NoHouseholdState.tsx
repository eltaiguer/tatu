import { House } from 'lucide-react'
import { Button } from '../ui/button'
import { EmptyPanel } from './EmptyPanel'

// Hogar mode, but no counted expense is a household one: say how to get
// some instead of zeroed rows.
export function NoHouseholdState({
  onNavigateToCategories,
}: {
  onNavigateToCategories?: () => void
}) {
  return (
    <EmptyPanel
      icon={House}
      title="Todavía no hay gastos del hogar"
      action={
        onNavigateToCategories && (
          <Button size="lg" variant="outline" onClick={onNavigateToCategories}>
            Ir a Categorías
          </Button>
        )
      }
    >
      <p className="mx-auto max-w-md text-muted-foreground">
        Elegí en Categorías cuáles son del hogar, o tocá el ícono de la casa en
        cada movimiento, y acá vas a ver cuánto se va en la casa.
      </p>
    </EmptyPanel>
  )
}
