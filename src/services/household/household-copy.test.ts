import { describe, expect, it } from 'vitest'
import {
  followOptionLabel,
  householdCategoryDrillLabel,
  householdDrillLabel,
  householdLine,
  householdShares,
  personalUncategorizedDrillLabel,
  householdValueLabel,
} from './household-copy'

describe('household copy', () => {
  it('names the value compactly', () => {
    expect(householdValueLabel(true)).toBe('Hogar: Sí')
    expect(householdValueLabel(false)).toBe('Hogar: No')
  })

  it('says value and source in one line', () => {
    expect(
      householdLine('groceries', { status: 'household', source: 'category' })
    ).toBe('Hogar · según Alimentación')
    expect(
      householdLine('groceries', { status: 'not_household', source: 'row' })
    ).toBe('No es del hogar · elegido a mano')
    expect(
      householdLine(undefined, { status: 'household', source: 'merchant' })
    ).toBe('Hogar · según comercio')
  })

  it('labels the "follow" option of the edit dialog', () => {
    expect(followOptionLabel('comercio', true)).toBe('Según comercio (Sí)')
    expect(followOptionLabel('categoría', false)).toBe('Según categoría (No)')
  })

  describe('householdShares (the two parts of one whole)', () => {
    it('says the rounded share of each part', () => {
      expect(householdShares(640, 790)).toEqual({
        hogar: '81%',
        personal: '19%',
      })
    })

    it('makes the pair add up to 100: Personal is the rest of Hogar', () => {
      // 12.5% rounds to 13, so Personal is 87 (not round(87.5) = 88).
      expect(householdShares(1, 8)).toEqual({ hogar: '13%', personal: '87%' })
      expect(householdShares(1, 3)).toEqual({ hogar: '33%', personal: '67%' })
    })

    it('says <1% for a sliver and never claims 0% or 100% it is not', () => {
      expect(householdShares(1, 1000)).toEqual({
        hogar: '<1%',
        personal: '99%',
      })
      expect(householdShares(999, 1000)).toEqual({
        hogar: '99%',
        personal: '<1%',
      })
    })

    it('says 0% and 100% only when exact', () => {
      expect(householdShares(0, 300)).toEqual({ hogar: '0%', personal: '100%' })
      expect(householdShares(300, 300)).toEqual({
        hogar: '100%',
        personal: '0%',
      })
    })

    it('reads a part under half a cent as none, as the figure does', () => {
      // US$ 0,004 prints as 0,00 and has no drill: it is 0%, not "<1%".
      expect(householdShares(0.004, 300)).toEqual({
        hogar: '0%',
        personal: '100%',
      })
      expect(householdShares(299.996, 300)).toEqual({
        hogar: '100%',
        personal: '0%',
      })
    })

    it('has no shares when both parts print as 0,00 though the total shows', () => {
      // 0.003 + 0.003 = 0.006 shows as money, each part does not.
      expect(householdShares(0.003, 0.006)).toBeNull()
    })

    it('has no shares when the total itself prints as 0,00', () => {
      expect(householdShares(0.001, 0.004)).toBeNull()
    })

    it('has nothing to say about an empty total', () => {
      expect(householdShares(0, 0)).toBeNull()
    })
  })

  describe('Resumen drill labels', () => {
    it('names the part and the period', () => {
      expect(householdDrillLabel('hogar', '2025')).toBe(
        'Ver los gastos del hogar de 2025'
      )
      expect(householdDrillLabel('personal', 'noviembre de 2025')).toBe(
        'Ver los gastos personales de noviembre de 2025'
      )
    })

    it('names the part, the category and the period', () => {
      expect(householdCategoryDrillLabel('hogar', 'Salud', '2025')).toBe(
        'Ver los gastos del hogar en Salud de 2025'
      )
      expect(householdCategoryDrillLabel('personal', 'Compras', '2025')).toBe(
        'Ver los gastos personales en Compras de 2025'
      )
    })

    it('names the uncategorized part of Personal', () => {
      expect(personalUncategorizedDrillLabel('2025')).toBe(
        'Ver los gastos personales sin categoría de 2025'
      )
    })
  })
})
