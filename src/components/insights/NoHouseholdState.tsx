import { House } from 'lucide-react'
import { Card } from '../ui/card'
import { Button } from '../ui/button'
import { PANEL_CHROME_CLASS } from '../ui/panel'

// Hogar mode, but no counted expense is a household one: say how to get
// some instead of zeroed cards.
export function NoHouseholdState({
  onNavigateToCategories,
}: {
  onNavigateToCategories?: () => void
}) {
  return (
    <Card className={`${PANEL_CHROME_CLASS} p-8 text-center space-y-4`}>
      <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
        <House className="text-primary" size={28} />
      </div>
      <div>
        <h2 className="mb-2">Todavía no hay gastos del hogar</h2>
        <p className="text-muted-foreground max-w-md mx-auto">
          Elegí en Categorías cuáles son del hogar, o tocá el ícono de la casa
          en cada transacción, y acá vas a ver cuánto se va en la casa.
        </p>
      </div>
      {onNavigateToCategories && (
        <Button size="lg" variant="outline" onClick={onNavigateToCategories}>
          Ir a Categorías
        </Button>
      )}
    </Card>
  )
}
