import { describe, expect, it } from 'vitest'
import {
  categoriesTabFromSearch,
  categoriesTabToSearch,
} from './categories-tab'

describe('categoriesTabFromSearch', () => {
  it('reads no query as Categorías', () => {
    expect(categoriesTabFromSearch('')).toBe('categorias')
  })

  it('reads ?ver=reglas and ?ver=hogar', () => {
    expect(categoriesTabFromSearch('?ver=reglas')).toBe('reglas')
    expect(categoriesTabFromSearch('?ver=hogar')).toBe('hogar')
  })

  it('reads any other value as Categorías', () => {
    expect(categoriesTabFromSearch('?ver=otra')).toBe('categorias')
    expect(categoriesTabFromSearch('?ver=')).toBe('categorias')
    expect(categoriesTabFromSearch('?hogar=si')).toBe('categorias')
  })
})

describe('categoriesTabToSearch', () => {
  it('writes nothing for Categorías, the default', () => {
    expect(categoriesTabToSearch('categorias')).toBe('')
  })

  it('writes ?ver= for the other two', () => {
    expect(categoriesTabToSearch('reglas')).toBe('?ver=reglas')
    expect(categoriesTabToSearch('hogar')).toBe('?ver=hogar')
  })

  it('round-trips', () => {
    for (const tab of ['categorias', 'reglas', 'hogar'] as const) {
      expect(categoriesTabFromSearch(categoriesTabToSearch(tab))).toBe(tab)
    }
  })
})
