/**
 * An amount of money typed the Spanish way: the point is the thousands separator and the
 * comma the decimal one. Null when it is not understood.
 *
 * `Number()` believes the opposite and turns 4.500 into four and a half, which is a valid
 * number, so nothing downstream could notice. Two decimals at most.
 */
export function parseAmount(typed: string): number | null {
  const clean = typed.replace(/\s/g, '')
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(clean)) return null
  const value = Number(clean.replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(value) ? value : null
}

/** The amount as it is typed: `4.500,50`, with no symbol and no idle decimals. */
export function amountInputValue(amount: number): string {
  return amount.toLocaleString('es-ES', {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  })
}
