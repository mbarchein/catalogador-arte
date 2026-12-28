import { amountInputValue, parseAmount } from './amount'
import { MIN_YEAR, maxYear } from './structuredDate'
import type { ArtistValuation, ValuationCurrency } from './types'

export const CURRENCY_LABEL: Record<ValuationCurrency, string> = {
  ESP: 'Pesetas',
  EUR: 'Euros',
}

/** A valuation while it is being typed (RF-224): amount and year are still text. */
export interface ValuationDraft {
  amount: string
  currency: ValuationCurrency
  year: string
}

export const BLANK_VALUATION: ValuationDraft = { amount: '', currency: 'ESP', year: '' }

export function valuationDrafts(stored: readonly ArtistValuation[]): ValuationDraft[] {
  return stored.map((v) => ({
    amount: amountInputValue(v.amount),
    currency: v.currency,
    year: v.year === null ? '' : String(v.year),
  }))
}

const isBlank = (d: ValuationDraft) => d.amount.trim() === '' && d.year.trim() === ''

/** A row that was added and left empty is not a change: it is not stored either. */
export function valuationsChanged(
  current: readonly ValuationDraft[],
  initial: readonly ValuationDraft[],
): boolean {
  const key = (drafts: readonly ValuationDraft[]) =>
    JSON.stringify(
      drafts.filter((d) => !isBlank(d)).map((d) => [d.amount.trim(), d.currency, d.year.trim()]),
    )
  return key(current) !== key(initial)
}

/** What is stored, or the sentence saying what to correct. */
export function planValuations(
  drafts: readonly ValuationDraft[],
): { valuations: ArtistValuation[] } | { message: string } {
  const valuations: ArtistValuation[] = []
  for (const draft of drafts) {
    if (isBlank(draft)) continue
    const amount = parseAmount(draft.amount)
    if (amount === null || amount <= 0) {
      return { message: 'Revisa el importe de la valoración. Escríbelo como 150.000 o 4500,50.' }
    }
    const typedYear = draft.year.trim()
    const year = typedYear === '' ? null : Number(typedYear)
    if (year !== null && (!/^\d{4}$/.test(typedYear) || year < MIN_YEAR || year > maxYear())) {
      return { message: `El año de la valoración tiene que estar entre ${MIN_YEAR} y ${maxYear()}.` }
    }
    valuations.push({ amount, currency: draft.currency, year })
  }
  return { valuations }
}

/** `150.000 pesetas`. */
export function valuationText(valuation: ArtistValuation): string {
  return `${amountInputValue(valuation.amount)} ${CURRENCY_LABEL[valuation.currency].toLowerCase()}`
}

/** The list as the change log stores it, in Spanish. Null when it is not that column. */
export function valuationsLogText(column: string | null, value: string): string | null {
  if (column !== 'artist_valuations') return null
  try {
    const list = JSON.parse(value) as ArtistValuation[]
    if (list.length === 0) return 'sin dato'
    return list.map((v) => `${valuationText(v)} (${v.year ?? 'sin año'})`).join(', ')
  } catch {
    return null
  }
}
