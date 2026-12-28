import {
  CONSERVATION_LABEL,
  type Artwork,
  type FramingElementValue,
  type FramingTypeValue,
} from './types'

/** In the order they are offered, which is also the order they are stored and printed in. */
export const FRAMING_ELEMENT_LABEL: Record<FramingElementValue, string> = {
  NO_FRAME: 'Sin marco',
  WOOD: 'Marco madera',
  ALUMINIUM: 'Marco aluminio',
  // Born as «Plástico». The value keeps its name so as not to break the frontend in use.
  PLASTIC: 'Frontal metacrilato',
  GLASS: 'Frontal vidrio',
  MOUNT: 'Paspartú',
  STRETCHER: 'Bastidor',
  HARDBOARD: 'Soporte tablex',
  CHIPBOARD: 'Soporte aglomerado',
  SCREW_EYE: 'Hembrilla',
  OTHER: 'Otro',
}

export const FRAMING_TYPE_LABEL: Record<FramingTypeValue, string> = {
  PROFESSIONAL: 'Profesional',
  NON_PROFESSIONAL: 'No profesional',
  UNREVIEWED: 'Sin revisar',
}

/** The three columns of RF-222. */
export type FramingColumns = Pick<Artwork, 'framing_elements' | 'framing_other' | 'framing_type'>

/**
 * The three, plus the framing's condition (RF-219): «Sin marco» is offered in both places
 * and stored once, in the elements, so the condition has to be emptied along with them.
 */
export type FramingData = FramingColumns & Pick<Artwork, 'frame_conservation_status'>

const ORDER = Object.keys(FRAMING_ELEMENT_LABEL) as FramingElementValue[]

export const hasNoFrame = (data: Pick<FramingColumns, 'framing_elements'>) =>
  data.framing_elements.includes('NO_FRAME')

/** Somebody has noted a framing: an element of it or its condition. Unreviewed is not a frame. */
export const hasFrame = (
  data: Pick<FramingData, 'framing_elements' | 'frame_conservation_status'>,
): boolean =>
  !hasNoFrame(data) &&
  (data.framing_elements.length > 0 || data.frame_conservation_status !== 'UNREVIEWED')

/** The framing's condition as it is read: with no frame there is none to state. */
export function frameConservationText(
  data: Pick<FramingData, 'framing_elements' | 'frame_conservation_status'>,
): string {
  return hasNoFrame(data)
    ? FRAMING_ELEMENT_LABEL.NO_FRAME
    : CONSERVATION_LABEL[data.frame_conservation_status]
}

/**
 * Ticks or unticks an element. «Sin marco» clears everything else, type and condition too: the
 * database refuses them together. The order is always the list's, so that ticking and
 * unticking leaves the same value and does not count as a change.
 */
export function toggleFraming(
  data: FramingData,
  element: FramingElementValue,
  active: boolean,
): FramingData {
  if (element === 'NO_FRAME') {
    return active
      ? {
          framing_elements: ['NO_FRAME'],
          framing_other: '',
          framing_type: 'UNREVIEWED',
          frame_conservation_status: 'UNREVIEWED',
        }
      : { ...data, framing_elements: [] }
  }
  return {
    ...data,
    framing_elements: ORDER.filter((e) =>
      e === element ? active : e !== 'NO_FRAME' && data.framing_elements.includes(e),
    ),
  }
}

/** What the form sends to the database: the text of «Otro» only travels with its mark. */
export function framingColumns(data: FramingColumns): FramingColumns {
  return {
    framing_elements: data.framing_elements,
    framing_other: data.framing_elements.includes('OTHER') ? data.framing_other.trim() : '',
    framing_type: data.framing_type,
  }
}

/** `Marco madera, frontal vidrio, listón dorado`: the elements as one line, never as a gap (RF-304). */
export function framingText(data: Pick<FramingColumns, 'framing_elements' | 'framing_other'>): string {
  if (data.framing_elements.length === 0) return 'Sin revisar'
  const names = data.framing_elements.map((e) =>
    e === 'OTHER' && data.framing_other.trim() !== ''
      ? data.framing_other.trim()
      : FRAMING_ELEMENT_LABEL[e].toLowerCase(),
  )
  const text = names.join(', ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/**
 * A value of these columns as the change log stores it —a JSON list for the elements— in
 * Spanish. Null when the column is not one of them or the value is not recognised.
 */
export function framingLogText(column: string | null, value: string): string | null {
  if (column === 'framing_type') return FRAMING_TYPE_LABEL[value as FramingTypeValue] ?? null
  if (column !== 'framing_elements') return null
  try {
    const elements = JSON.parse(value) as FramingElementValue[]
    if (!elements.every((e) => e in FRAMING_ELEMENT_LABEL)) return null
    return framingText({ framing_elements: elements, framing_other: '' })
  } catch {
    return null
  }
}
