import type { HouseholdResolution } from '../../models'
import { showsAsMoney } from '../../utils/formatting'
import { resolveCategory } from '../categories/category-registry'

// THE Spanish copy of a Hogar answer, so every surface says it the same way
// (CONTEXT.md, "Hogar"). Never hand-build these strings in a component.

/** A value in compact form: "Hogar: Sí" / "Hogar: No". */
export function householdValueLabel(isHousehold: boolean): string {
  return isHousehold ? 'Hogar: Sí' : 'Hogar: No'
}

/**
 * A row's status line: "Hogar · según Alimentación",
 * "No es del hogar · elegido a mano", "Hogar · según comercio".
 */
export function householdLine(
  category: string | undefined,
  view: HouseholdResolution
): string {
  const value = view.status === 'household' ? 'Hogar' : 'No es del hogar'
  const source =
    view.source === 'row'
      ? 'elegido a mano'
      : view.source === 'merchant'
        ? 'según comercio'
        : `según ${resolveCategory(category).label}`
  return `${value} · ${source}`
}

/** The edit dialog's "follow" option: "Según comercio (Sí)". */
export function followOptionLabel(
  source: 'comercio' | 'categoría',
  isHousehold: boolean
): string {
  return `Según ${source} (${isHousehold ? 'Sí' : 'No'})`
}

/** The Insights card's action that saves a merchant's household rule. */
export const MARK_AS_HOUSEHOLD = 'Marcar como hogar'

/** The toast after it: "Hogar: Sí en 3 transacciones de Netflix". */
export function householdMarkedToast(merchant: string, count: number): string {
  return count === 1
    ? `${householdValueLabel(true)} en 1 transacción de ${merchant}`
    : `${householdValueLabel(true)} en ${count} transacciones de ${merchant}`
}

/** The two parts of Resumen and the Transacciones filter (ADR-0008). */
export const HOGAR_LABEL = 'Hogar'
export const PERSONAL_LABEL = 'Personal'
/** The Transacciones strip when the Personal filter is on. */
export const PERSONAL_EXPENSES_LABEL = 'Gastos personales'
/** The Transacciones strip when the Hogar filter is on. */
export const HOGAR_EXPENSES_LABEL = 'Gastos del hogar'
/** What Personal is, said next to its name. */
export const PERSONAL_DEFINITION = 'todo lo que no es Hogar'

/**
 * The share of each part of one whole, as copy: { hogar: "81%", personal:
 * "19%" }. Personal is the rest of Hogar, so the pair always adds up to 100;
 * a part is never said to be 0% or 100% unless it is exactly none / all
 * ("<1%" for a sliver, the other part then reads 99%). null with no total.
 */
export function householdShares(
  hogar: number,
  total: number
): { hogar: string; personal: string } | null {
  // What the page prints as US$ 0,00 is none: no share, no sliver.
  // Each part is judged on its own value; with neither showing there is
  // nothing to share.
  const hogarShows = showsAsMoney(hogar)
  const personalShows = showsAsMoney(total - hogar)
  if (!showsAsMoney(total) || (!hogarShows && !personalShows)) return null
  if (!hogarShows) hogar = 0
  if (!personalShows) hogar = total
  const personal = total - hogar
  const hogarPct =
    hogar <= 0
      ? 0
      : hogar >= total
        ? 100
        : Math.min(99, Math.max(1, Math.round((hogar / total) * 100)))
  const label = (part: number, pct: number) =>
    part > 0 && part < total && (part / total) * 100 < 0.5 ? '<1%' : `${pct}%`
  return {
    hogar: label(hogar, hogarPct),
    personal: label(personal, 100 - hogarPct),
  }
}

/** "Ver los gastos del hogar de 2025" / "… personales de 2025". */
export function householdDrillLabel(
  part: 'hogar' | 'personal',
  periodLabel: string
): string {
  return `Ver los gastos ${part === 'hogar' ? 'del hogar' : 'personales'} de ${periodLabel}`
}

/** "Ver los gastos del hogar en Salud de 2025" / "… personales en …". */
export function householdCategoryDrillLabel(
  part: 'hogar' | 'personal',
  category: string,
  periodLabel: string
): string {
  return `Ver los gastos ${part === 'hogar' ? 'del hogar' : 'personales'} en ${category} de ${periodLabel}`
}

/** The Sin categoría line inside Personal. */
export function personalUncategorizedDrillLabel(periodLabel: string): string {
  return `Ver los gastos personales sin categoría de ${periodLabel}`
}
