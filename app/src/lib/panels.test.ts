import { describe, expect, it } from 'vitest'
import { fieldLabel } from '../features/history/changeEntry'
import { BLANK_FRAMING, panelFramingText, panelLabel, panelsLogText, panelsText } from './panels'
import { displayMeasurements } from './title'
import type { ArtworkPanel } from './types'

const panel = (over: Partial<ArtworkPanel> = {}): ArtworkPanel => ({
  id: 'p1',
  height_cm: 50,
  width_cm: 40.5,
  framed_height_cm: null,
  framed_width_cm: null,
  notes: '',
  ...BLANK_FRAMING,
  ...over,
})
const DOS = [panel(), panel({ id: 'p2', width_cm: null })]

describe('los paneles de una obra (RF-226)', () => {
  it('el nombre sale de cuántos son', () => {
    expect(panelsText(DOS)).toBe('Díptico: 50 × 40,5 cm + 50 × ? cm')
    expect(panelsText([...DOS, panel()])).toMatch(/^Tríptico: /)
    expect(panelsText([...DOS, ...DOS])).toMatch(/^Políptico de 4 paneles: /)
  })

  it('sin medida del conjunto se leen las de los paneles, y no «Sin medir»', () => {
    const obra = { height_cm: null, width_cm: null, depth_cm: null }
    expect(displayMeasurements({ ...obra, panels: [panel(), panel()] })).toBe(
      '50 × 40,5 cm + 50 × 40,5 cm',
    )
    expect(displayMeasurements({ ...obra, height_cm: 50, width_cm: 90, panels: DOS })).toBe('50 × 90 cm')
    expect(displayMeasurements({ ...obra, panels: [] })).toBe('Sin medir')
  })

  it('una fotografía dice de qué panel es, o nada si es del conjunto', () => {
    expect(panelLabel(DOS, 'p2')).toBe('Panel 2')
    expect(panelLabel(DOS, null)).toBeNull()
    expect(panelLabel(DOS, 'otro')).toBeNull()
  })

  it('la enmarcación de un panel cabe en una línea', () => {
    expect(
      panelFramingText({
        ...BLANK_FRAMING,
        framing_elements: ['WOOD', 'GLASS'],
        framing_type: 'PROFESSIONAL',
        frame_conservation_status: 'GOOD',
        frame_conservation_notes: 'Cristal nuevo.',
      }),
    ).toBe('Marco madera, frontal vidrio · profesional · conservación: bueno. Cristal nuevo.')
    expect(panelFramingText({ ...BLANK_FRAMING, framing_elements: ['NO_FRAME'] })).toBe('Sin marco')
  })

  it('el historial la cuenta en español (RF-1503)', () => {
    expect(panelsLogText('panels', '[]')).toBe('una sola pieza')
    expect(panelsLogText('panels', JSON.stringify(DOS))).toMatch(/^Díptico/)
    expect(panelsLogText('framed_separately', 'true')).toBe('un marco por panel')
    expect(panelsLogText('height_cm', '120')).toBeNull()
    for (const column of ['panels', 'framed_separately', 'panel_id']) {
      expect(fieldLabel(column)).not.toContain('un dato (')
    }
  })
})
