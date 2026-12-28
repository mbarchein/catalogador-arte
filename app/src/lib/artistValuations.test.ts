import { describe, expect, it } from 'vitest'
import { fieldLabel } from '../features/history/changeEntry'
import {
  BLANK_VALUATION,
  planValuations,
  valuationDrafts,
  valuationText,
  valuationsChanged,
  valuationsLogText,
} from './artistValuations'
import type { ArtistValuation } from './types'

const GUARDADAS: ArtistValuation[] = [
  { amount: 150000, currency: 'ESP', year: 1985 },
  { amount: 4500.5, currency: 'EUR', year: null },
]

describe('la valoración económica del artista (RF-224)', () => {
  it('se edita y se guarda sin perder nada', () => {
    expect(planValuations(valuationDrafts(GUARDADAS))).toEqual({ valuations: GUARDADAS })
  })

  it('el punto es el millar, y una fila vacía no se guarda', () => {
    expect(
      planValuations([{ ...BLANK_VALUATION, amount: '150.000', year: '1985' }, BLANK_VALUATION]),
    ).toEqual({ valuations: [GUARDADAS[0]] })
  })

  it('un importe o un año que no se entienden se dicen, no se pierden', () => {
    for (const draft of [
      { ...BLANK_VALUATION, year: '1985' },
      { ...BLANK_VALUATION, amount: '0' },
      { ...BLANK_VALUATION, amount: 'mucho' },
      { ...BLANK_VALUATION, amount: '10', year: '85' },
      { ...BLANK_VALUATION, amount: '10', year: '2999' },
    ]) {
      expect('message' in planValuations([draft])).toBe(true)
    }
  })

  it('una fila añadida y vacía no es un cambio; cambiar la moneda sí', () => {
    const inicial = valuationDrafts(GUARDADAS)
    expect(valuationsChanged([...inicial, BLANK_VALUATION], inicial)).toBe(false)
    expect(valuationsChanged(inicial.slice(1), inicial)).toBe(true)
    expect(valuationsChanged([{ ...inicial[0]!, currency: 'EUR' }, inicial[1]!], inicial)).toBe(true)
  })

  it('se lee en español, también en el historial (RF-1503)', () => {
    expect(valuationText(GUARDADAS[0]!)).toBe('150.000 pesetas')
    expect(valuationsLogText('artist_valuations', JSON.stringify(GUARDADAS))).toBe(
      '150.000 pesetas (1985), 4500,50 euros (sin año)',
    )
    expect(valuationsLogText('artist_valuations', '[]')).toBe('sin dato')
    expect(valuationsLogText('height_cm', '120')).toBeNull()
    expect(fieldLabel('artist_valuations')).toBe('la valoración económica del artista')
  })
})
