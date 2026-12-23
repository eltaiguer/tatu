// PROTOTYPE (throwaway, branch prototype/toggl-reports) — example data shaped
// like a real history, so the new Resumen can be judged on something other
// than the sparse seed: Jan 2025 – Dec 2026, all three accounts every month
// (Dec 2026 is the running month, so only partly imported), a Hogar /
// Personal mix, two currencies. Deterministic: same rows on every load.

import type { Transaction } from '../../../models'

// Small seeded PRNG (mulberry32).
function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Acc = 'card_usd' | 'card_uyu' | 'usd' | 'uyu'

interface Spec {
  merchant: string
  category: string
  acc: Acc
  // Hogar set by hand on the row; most rows leave it to the category default
  household?: boolean
  // per month: how many times, and amount range (native currency)
  times: [number, number]
  amount: [number, number]
  // months where it applies (1-12); default all
  months?: number[]
}

const SPECS: Spec[] = [
  // Hogar
  {
    merchant: 'DEVOTO SUPERMERCADO',
    category: 'groceries',
    acc: 'card_uyu',
    times: [4, 7],
    amount: [1800, 5200],
  },
  {
    merchant: 'TATA MONTEVIDEO',
    category: 'groceries',
    acc: 'card_uyu',
    times: [1, 3],
    amount: [900, 3000],
  },
  {
    merchant: 'FERIA POCITOS',
    category: 'groceries',
    acc: 'uyu',
    times: [2, 4],
    amount: [600, 1500],
  },
  {
    merchant: 'UTE',
    category: 'utilities',
    acc: 'uyu',
    times: [1, 1],
    amount: [3200, 5800],
  },
  {
    merchant: 'OSE',
    category: 'utilities',
    acc: 'uyu',
    times: [1, 1],
    amount: [900, 1400],
  },
  {
    merchant: 'ANTEL FIBRA',
    category: 'utilities',
    acc: 'uyu',
    times: [1, 1],
    amount: [1900, 1900],
  },
  {
    merchant: 'GASTOS COMUNES EDIFICIO',
    category: 'housing',
    acc: 'uyu',
    times: [1, 1],
    amount: [9500, 9500],
  },
  {
    merchant: 'ALQUILER INMOBILIARIA',
    category: 'housing',
    acc: 'usd',
    times: [1, 1],
    amount: [950, 950],
  },
  {
    merchant: 'SUMMUM MEDICINA PRIVADA',
    category: 'healthcare',
    acc: 'usd',
    times: [1, 1],
    amount: [278, 296],
  },
  {
    merchant: 'FARMASHOP',
    category: 'healthcare',
    acc: 'card_uyu',
    times: [0, 2],
    amount: [500, 2400],
  },
  {
    merchant: 'COLEGIO',
    category: 'education',
    acc: 'usd',
    times: [1, 1],
    amount: [420, 420],
    months: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  },
  {
    merchant: 'SODIMAC',
    category: 'shopping',
    acc: 'card_usd',
    household: true,
    times: [0, 1],
    amount: [40, 420],
  },
  {
    merchant: 'SURA SEGURO AUTO',
    category: 'insurance',
    acc: 'card_usd',
    times: [1, 1],
    amount: [92, 92],
  },
  {
    merchant: 'ANCAP',
    category: 'automotive',
    acc: 'card_uyu',
    times: [2, 3],
    amount: [1800, 2600],
  },
  // Personal
  {
    merchant: 'LA PASIVA',
    category: 'restaurants',
    acc: 'card_uyu',
    times: [2, 6],
    amount: [700, 2600],
  },
  {
    merchant: 'PEDIDOSYA',
    category: 'restaurants',
    acc: 'card_uyu',
    times: [2, 6],
    amount: [450, 1400],
  },
  {
    merchant: 'CAFE MARTINEZ',
    category: 'restaurants',
    acc: 'card_uyu',
    times: [3, 8],
    amount: [180, 420],
  },
  {
    merchant: 'UBER TRIP',
    category: 'transport',
    acc: 'card_usd',
    times: [3, 9],
    amount: [4, 14],
  },
  {
    merchant: 'CLAUDE AI SUBSCRIPTION',
    category: 'software',
    acc: 'card_usd',
    times: [1, 1],
    amount: [20, 20],
  },
  {
    merchant: 'SPOTIFY',
    category: 'entertainment',
    acc: 'card_usd',
    times: [1, 1],
    amount: [9.32, 9.32],
  },
  {
    merchant: 'NETFLIX',
    category: 'entertainment',
    acc: 'card_usd',
    times: [1, 1],
    amount: [15.49, 15.49],
  },
  {
    merchant: 'MOVIE CENTER',
    category: 'entertainment',
    acc: 'card_uyu',
    times: [0, 2],
    amount: [450, 900],
  },
  {
    merchant: 'ATLASSIAN',
    category: 'software',
    acc: 'card_usd',
    times: [1, 1],
    amount: [129, 129],
  },
  {
    merchant: 'ADIDAS US ONLINE STORE',
    category: 'shopping',
    acc: 'card_usd',
    times: [0, 1],
    amount: [60, 190],
  },
  {
    merchant: 'ZARA MONTEVIDEO SHOPPING',
    category: 'shopping',
    acc: 'card_uyu',
    times: [0, 1],
    amount: [1900, 5500],
  },
  {
    merchant: 'PELUQUERIA',
    category: 'personal',
    acc: 'uyu',
    times: [1, 1],
    amount: [900, 900],
  },
  {
    merchant: 'SMART FIT',
    category: 'personal',
    acc: 'card_uyu',
    times: [1, 1],
    amount: [1690, 1690],
  },
  {
    merchant: 'COMISION MANTENIMIENTO CUENTA',
    category: 'fees',
    acc: 'usd',
    times: [1, 1],
    amount: [6, 6],
  },
  // Never categorized: unreviewed, they land in Personal.
  {
    merchant: 'MERPAGO*KIOSCO',
    category: 'uncategorized',
    acc: 'card_uyu',
    times: [0, 3],
    amount: [150, 900],
  },
  {
    merchant: 'TRANSFERENCIA BROU 0034',
    category: 'uncategorized',
    acc: 'uyu',
    times: [0, 1],
    amount: [2000, 6000],
  },
  // A summer trip, personal, January only.
  {
    merchant: 'BUQUEBUS',
    category: 'transport',
    acc: 'card_usd',
    times: [1, 1],
    amount: [180, 260],
    months: [1],
  },
  {
    merchant: 'AIRBNB',
    category: 'housing',
    acc: 'card_usd',
    household: false,
    times: [1, 1],
    amount: [420, 690],
    months: [1],
  },
]

const pad = (n: number) => String(n).padStart(2, '0')

export function buildSampleTransactions(): Transaction[] {
  const rand = rng(42)
  const between = ([a, b]: [number, number]) => a + rand() * (b - a)
  const rows: Transaction[] = []
  let n = 0
  const add = (
    y: number,
    m: number,
    day: number,
    acc: Acc,
    description: string,
    amount: number,
    category: string,
    type: 'debit' | 'credit',
    household?: boolean
  ) => {
    const source = acc.startsWith('card') ? 'credit_card' : 'bank_account'
    const currency = acc === 'card_usd' || acc === 'usd' ? 'USD' : 'UYU'
    rows.push({
      id: `sample-${n++}`,
      date: new Date(`${y}-${pad(m)}-${pad(day)}T00:00:00.000Z`),
      description,
      amount: Math.round(amount * 100) / 100,
      currency,
      type,
      source,
      category,
      categoryConfidence: category === 'uncategorized' ? 0 : 1,
      household,
      rawData: {} as Transaction['rawData'],
    } as Transaction)
  }

  // Dec 2026 is the running month: only the first half of the card.
  const months: [number, number][] = []
  for (let y = 2025; y <= 2026; y++)
    for (let m = 1; m <= 12; m++) months.push([y, m])

  for (const [y, m] of months) {
    const running = y === 2026 && m === 12
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
    // Salary in, card payment and a transfer: these keep all three accounts
    // covering the month (first days and last days) and are not spending.
    if (!running) {
      add(
        y,
        m,
        1,
        'usd',
        'TRANSFERENCIA RECIBIDA SUELDO',
        5200,
        'income',
        'credit'
      )
      add(
        y,
        m,
        2,
        'uyu',
        'TRASPASO ENTRE CUENTAS',
        40000,
        'internal_transfer',
        'credit'
      )
      add(
        y,
        m,
        lastDay - 1,
        'usd',
        'TRASPASO ENTRE CUENTAS',
        1000,
        'internal_transfer',
        'debit'
      )
      add(y, m, lastDay, 'uyu', 'INTERESES', 12, 'income', 'credit')
    }
    add(y, m, 1, 'card_usd', 'SPOTIFY', 9.32, 'entertainment', 'debit', false)
    if (!running)
      add(
        y,
        m,
        lastDay,
        'card_uyu',
        'CAFE MARTINEZ',
        240,
        'restaurants',
        'debit',
        false
      )

    // Spending drifts up a little over time; December is heavier.
    const drift = 1 + (y - 2025) * 0.06 + (m === 12 ? 0.25 : 0)
    for (const s of SPECS) {
      if (s.months && !s.months.includes(m)) continue
      const times = Math.round(between([s.times[0], s.times[1] + 0.99]) - 0.49)
      for (let i = 0; i < times; i++) {
        const day = 2 + Math.floor(rand() * (lastDay - 4))
        if (running && day > 15) continue
        if (running && !s.acc.startsWith('card')) continue
        add(
          y,
          m,
          day,
          s.acc,
          s.merchant,
          between(s.amount) * drift,
          s.category,
          'debit',
          s.household
        )
      }
    }
    // A refund now and then: a credit in a spending category.
    if (!running && m % 4 === 0)
      add(
        y,
        m,
        12,
        'card_uyu',
        'DEVOLUCION ZARA MONTEVIDEO',
        1900,
        'shopping',
        'credit'
      )
  }
  return rows
}
