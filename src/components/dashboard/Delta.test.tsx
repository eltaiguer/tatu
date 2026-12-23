import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Delta } from './Delta'

describe('Delta', () => {
  it('says "≈ como siempre" for a steady change', () => {
    render(
      <Delta change={{ delta: 3, pct: 0.01, steady: true }} currency="USD" />
    )
    expect(screen.getByText('≈ como siempre')).toBeInTheDocument()
    expect(screen.queryByText(/▲|▼/)).toBeNull()
  })

  it('shows an increase with its percentage and amount', () => {
    render(
      <Delta change={{ delta: 40, pct: 0.123, steady: false }} currency="USD" />
    )
    expect(screen.getByText(/▲ 12%/)).toBeInTheDocument()
    expect(screen.getByText('+US$ 40')).toBeInTheDocument()
  })

  it('shows a decrease with a minus', () => {
    render(
      <Delta change={{ delta: -40, pct: -0.5, steady: false }} currency="USD" />
    )
    expect(screen.getByText(/▼ 50%/)).toBeInTheDocument()
    expect(screen.getByText('−US$ 40')).toBeInTheDocument()
  })

  it('shows only the amount when there is no percentage', () => {
    render(
      <Delta change={{ delta: 25, pct: null, steady: false }} currency="USD" />
    )
    expect(screen.getByText('+US$ 25')).toBeInTheDocument()
    expect(screen.queryByText(/%/)).toBeNull()
  })

  it('reads a move under 1% as <1%', () => {
    render(
      <Delta change={{ delta: 11, pct: 0.004, steady: false }} currency="USD" />
    )
    expect(screen.getByText(/<1%/)).toBeInTheDocument()
  })

  it('puts the amount in a mono element', () => {
    render(
      <Delta change={{ delta: 40, pct: 0.1, steady: false }} currency="USD" />
    )
    const amount = screen.getByText('+US$ 40')
    expect(amount.className).toMatch(/font-mono/)
    expect(amount.className).toMatch(/tabular-nums/)
  })
})
