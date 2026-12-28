import { describe, expect, it } from 'vitest'
import { fieldLabel } from '../features/history/changeEntry'
import {
  frameConservationText,
  framingColumns,
  framingLogText,
  framingText,
  toggleFraming,
  type FramingData,
} from './framing'

const data = (over: Partial<FramingData> = {}): FramingData => ({
  framing_elements: [],
  framing_other: '',
  framing_type: 'UNREVIEWED',
  frame_conservation_status: 'UNREVIEWED',
  ...over,
})

describe('la enmarcación (RF-222)', () => {
  it('sin nada marcado está sin revisar, que no es lo mismo que sin marco', () => {
    expect(framingText(data())).toBe('Sin revisar')
    expect(framingText(data({ framing_elements: ['NO_FRAME'] }))).toBe('Sin marco')
  })

  it('se lee en una línea, con el texto de «Otro» en su sitio', () => {
    const elementos = data({ framing_elements: ['WOOD', 'MOUNT', 'OTHER'], framing_other: 'listón' })
    expect(framingText(elementos)).toBe('Marco madera, paspartú, listón')
    expect(framingText({ ...elementos, framing_other: ' ' })).toBe('Marco madera, paspartú, otro')
  })

  it('marcar y desmarcar deja la lista como estaba, sea cual sea el orden', () => {
    const inicial = data({ framing_elements: ['WOOD', 'GLASS'] })
    const sin = toggleFraming(inicial, 'WOOD', false)
    expect(toggleFraming(sin, 'WOOD', true)).toEqual(inicial)
  })

  it('el texto de «Otro» no se guarda si «Otro» no está marcado', () => {
    expect(framingColumns(data({ framing_other: 'metacrilato' })).framing_other).toBe('')
    expect(
      framingColumns(data({ framing_elements: ['OTHER'], framing_other: ' metacrilato ' })).framing_other,
    ).toBe('metacrilato')
  })

  it('sin marco, el estado del enmarcado se lee «Sin marco» y no «Sin revisar» (RF-219)', () => {
    expect(frameConservationText(data({ framing_elements: ['NO_FRAME'] }))).toBe('Sin marco')
    expect(frameConservationText(data())).toBe('Sin revisar')
    expect(frameConservationText(data({ frame_conservation_status: 'GOOD' }))).toBe('Bueno')
  })

  it('el historial la cuenta en español (RF-1503)', () => {
    expect(framingLogText('framing_elements', '["WOOD", "PLASTIC", "HARDBOARD"]')).toBe(
      'Marco madera, frontal metacrilato, soporte tablex',
    )
    expect(framingLogText('framing_elements', '[]')).toBe('Sin revisar')
    expect(framingLogText('framing_type', 'NON_PROFESSIONAL')).toBe('No profesional')
    expect(framingLogText('height_cm', '120')).toBeNull()
    for (const column of Object.keys(framingColumns(data()))) {
      expect(fieldLabel(column)).not.toContain('un dato (')
    }
  })
})
