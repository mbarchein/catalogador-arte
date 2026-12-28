import { describe, expect, it } from 'vitest'
import { BLANK_FRAMING } from '../../lib/panels'
import type { ArtworkPanel } from '../../lib/types'
import {
  blankPanel,
  gatherFraming,
  panelDrafts,
  panelsChanged,
  planPanels,
  spreadFraming,
  verifyBacks,
} from './panelDraft'

const MARCO = { ...BLANK_FRAMING, framing_elements: ['WOOD' as const], back_verified: true, back_notes: 'sello' }
const GUARDADOS: ArtworkPanel[] = [
  { id: 'p1', height_cm: 50, width_cm: 40.5, framed_height_cm: 60, framed_width_cm: 50, notes: 'firmado', ...MARCO },
  { id: 'p2', height_cm: null, width_cm: null, framed_height_cm: null, framed_width_cm: null, notes: '', ...BLANK_FRAMING },
]

describe('editar los paneles (RF-226)', () => {
  it('ir y volver del formulario no pierde nada ni cuenta como cambio', () => {
    const drafts = panelDrafts(GUARDADOS)
    expect(planPanels(drafts, true)).toEqual({ panels: GUARDADOS })
    expect(panelsChanged(drafts, GUARDADOS, true)).toBe(false)
    expect(panelsChanged([drafts[1]!, drafts[0]!], GUARDADOS, true)).toBe(true)
    expect(panelsChanged([], GUARDADOS, false)).toBe(true)
  })

  it('con un único marco, los paneles se guardan sin enmarcación', () => {
    const plan = planPanels(panelDrafts(GUARDADOS), false)
    expect('panels' in plan && plan.panels[0]).toEqual({
      ...GUARDADOS[0],
      ...BLANK_FRAMING,
      framed_height_cm: null,
      framed_width_cm: null,
    })
  })

  it('una medida que no se entiende se dice, con su panel', () => {
    for (const width of ['ancho', '0', '-3']) {
      const plan = planPanels([blankPanel(), { ...blankPanel(), width }], false)
      expect('message' in plan && plan.message).toContain('panel 2')
    }
  })

  it('al pasar a un marco por panel, lo anotado llega a todos; y al volver, no se pierde', () => {
    const vacios = [blankPanel(), blankPanel()]
    const repartidos = spreadFraming(MARCO, vacios)
    expect(repartidos.map((p) => p.framing_elements)).toEqual([['WOOD'], ['WOOD']])
    // One that already had its own keeps it.
    const propio = { ...blankPanel(), framing_elements: ['ALUMINIUM' as const] }
    expect(spreadFraming(MARCO, [propio])[0]!.framing_elements).toEqual(['ALUMINIUM'])
    expect(gatherFraming(BLANK_FRAMING, repartidos)).toEqual(MARCO)
    expect(gatherFraming(MARCO, [propio])).toEqual(MARCO)
  })

  it('verificar el reverso alcanza a los paneles enmarcados y a ninguno más (RF-225)', () => {
    const paneles = [
      { ...blankPanel(), framing_elements: ['WOOD' as const] },
      { ...blankPanel(), framing_elements: ['NO_FRAME' as const] },
    ]
    expect(verifyBacks(paneles).map((p) => p.back_verified)).toEqual([true, false])
  })

  it('cada panel nace con un identificador propio y válido', () => {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    const [a, b] = [blankPanel().id, blankPanel().id]
    expect(a).toMatch(uuid)
    expect(a).not.toBe(b)
  })
})
