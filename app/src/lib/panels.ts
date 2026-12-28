import { FRAMING_TYPE_LABEL, frameConservationText, framingText, hasNoFrame } from './framing'
import { displayMeasurements, framedMeasurements } from './title'
import type { ArtworkPanel, PanelFraming } from './types'

/** Every framing field at its starting value: what the place that does not hold it stores. */
export const BLANK_FRAMING: PanelFraming = {
  framing_elements: [],
  framing_other: '',
  framing_type: 'UNREVIEWED',
  frame_conservation_status: 'UNREVIEWED',
  frame_conservation_notes: '',
  back_verified: false,
  back_notes: '',
}

/** `Díptico`, `Tríptico`, `Políptico de 5 paneles`. */
export function panelsName(count: number): string {
  if (count === 2) return 'Díptico'
  if (count === 3) return 'Tríptico'
  return `Políptico de ${count} paneles`
}

/** `Díptico: 50 × 40 cm + 50 × 30 cm`. */
export function panelsText(panels: readonly Pick<ArtworkPanel, 'height_cm' | 'width_cm'>[]): string {
  const sizes = panels.map((p) => displayMeasurements({ ...p, depth_cm: null }))
  return `${panelsName(panels.length)}: ${sizes.join(' + ')}`
}

/** `Panel 2`, or null when the photograph is of the whole or the panel is gone. */
export function panelLabel(
  panels: readonly Pick<ArtworkPanel, 'id'>[],
  id: string | null | undefined,
): string | null {
  const index = panels.findIndex((p) => p.id === id)
  return index < 0 ? null : `Panel ${index + 1}`
}

/** The framing of one panel on one line, for the printed record. */
export function panelFramingText(
  panel: PanelFraming & Partial<Pick<ArtworkPanel, 'framed_height_cm' | 'framed_width_cm'>>,
): string {
  if (hasNoFrame(panel)) return 'Sin marco'
  const parts = [framingText(panel)]
  const size = framedMeasurements(panel)
  if (size !== null) parts.push(`${size} con marco`)
  if (panel.framing_type !== 'UNREVIEWED') {
    parts.push(FRAMING_TYPE_LABEL[panel.framing_type].toLowerCase())
  }
  if (panel.frame_conservation_status !== 'UNREVIEWED') {
    parts.push(`conservación: ${frameConservationText(panel).toLowerCase()}`)
  }
  const notes = panel.frame_conservation_notes.trim()
  return parts.join(' · ') + (notes === '' ? '' : `. ${notes}`)
}

/** These columns as the change log stores them, in Spanish. Null when they are not. */
export function panelsLogText(column: string | null, value: string): string | null {
  if (column === 'framed_separately') {
    return value === 'true' ? 'un marco por panel' : 'un solo marco'
  }
  if (column !== 'panels') return null
  try {
    const panels = JSON.parse(value) as ArtworkPanel[]
    return panels.length === 0 ? 'una sola pieza' : panelsText(panels)
  } catch {
    return null
  }
}
