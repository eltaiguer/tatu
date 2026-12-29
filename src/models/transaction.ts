/**
 * Currency types supported by Santander Uruguay
 */
export type Currency = 'USD' | 'UYU'

/**
 * Transaction type - debit (expense) or credit (income)
 */
export type TransactionType = 'debit' | 'credit'

/**
 * Source of the transaction data
 */
export type TransactionSource = 'credit_card' | 'bank_account'

/**
 * Unified transaction interface - normalized from different CSV formats
 */
export interface Transaction {
  /** Unique identifier for the transaction */
  id: string

  /** Transaction date */
  date: Date

  /** Transaction description/merchant name */
  description: string

  /** Optional user-friendly description shown in the UI */
  displayDescription?: string

  /** Transaction amount (always positive, type determines debit/credit) */
  amount: number

  /** Currency of the transaction */
  currency: Currency

  /** Type of transaction (debit = expense, credit = income) */
  type: TransactionType

  /** Source of the transaction data */
  source: TransactionSource

  /** Inferred or manually assigned category (optional) */
  category?: string

  /** User-defined tags for filtering and organization (optional) */
  tags?: string[]

  /** Confidence score for auto-categorization (0-1, optional) */
  categoryConfidence?: number

  /** Account balance after this transaction (optional, from bank accounts) */
  balance?: number

  /** True when this transaction has been split into parts; excluded from aggregation totals */
  isSplitParent?: boolean

  /** ID of the parent transaction this row was split from */
  splitParentId?: string

  /**
   * The user's own answer to "is this a household expense?" for this row.
   * Absent = follow its category (resolveHousehold, ADR-0005).
   */
  household?: boolean

  /**
   * The user left this row out of every income, expense and net total
   * ("No contar"), keeping its category. Absent = it counts
   * (countsTowardTotals). Only ever true.
   */
  excludedFromTotals?: true

  /**
   * The import run that stored this row (`transactions.import_id`). Absent for
   * rows stored before import runs were recorded, and for split parts.
   * Read-only provenance: never written back by an edit.
   */
  importId?: string

  /**
   * When the row was stored (`transactions.created_at`): the time its import
   * run inserted it. Set on load; absent on rows imported in this session.
   */
  createdAt?: Date

  /** Reference to the original raw data */
  rawData:
    | CreditCardTransaction
    | BankAccountTransaction
    | Record<string, unknown>
}

export function isSplitParentTx(tx: Transaction): boolean {
  return tx.isSplitParent === true
}

export function isSplitChildTx(tx: Transaction): boolean {
  return Boolean(tx.splitParentId)
}

// THE "can this row be split" rule: the row's Dividir action and the edit
// dialog's Dividir… share it.
export function canSplitTx(tx: Transaction): boolean {
  return !isSplitParentTx(tx) && !isSplitChildTx(tx)
}

/**
 * Credit Card Transaction - Raw format from Santander CSV
 * Corresponds to CreditCardsMovementsDetail.csv format
 */
export interface CreditCardTransaction {
  /** Date in DD/MM/YYYY format */
  fecha: string

  /** Masked card number (e.g., XXXXX-4362) */
  numeroTarjeta: string

  /** Authorization number */
  numeroAutorizacion: string

  /** Transaction description/merchant */
  descripcion: string

  /** Original amount (may be in foreign currency), format: "1.234,56" */
  importeOriginal: string

  /** Amount in UYU pesos, format: "1.234,56" */
  pesos: string

  /** Amount in USD dollars, format: "1.234,56" */
  dolares: string
}

/**
 * Bank Account Transaction - Raw format from Santander CSV
 * Corresponds to USDmovements.csv and UYUmovements.csv formats
 */
export interface BankAccountTransaction {
  /** Date in DD/MM/YYYY format */
  fecha: string

  /** Transaction reference number */
  referencia: string

  /** Transaction concept/type */
  concepto: string

  /** Transaction description */
  descripcion: string

  /** Debit amount (expense), format: "123.45" or "1234.56" */
  debito: string

  /** Credit amount (income), format: "123.45" or "1234.56" */
  credito: string

  /** Account balance after transaction, format: "12345.67" */
  saldos: string
}
