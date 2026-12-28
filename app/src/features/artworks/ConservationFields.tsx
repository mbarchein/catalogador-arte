import { Chips } from '../../components/ui'
import {
  FRAMING_ELEMENT_LABEL,
  hasNoFrame,
  toggleFraming,
  type FramingData,
} from '../../lib/framing'
import { CONSERVATION_LABEL, type Artwork, type ConservationStatusValue } from '../../lib/types'

/** The four columns of RF-219: the artwork's condition and its framing's, each with notes. */
export type ConservationData = Pick<
  Artwork,
  | 'conservation_status'
  | 'conservation_notes'
  | 'frame_conservation_status'
  | 'frame_conservation_notes'
>

/** What the form sends to the database, with the notes trimmed (RF-206). */
export function conservationColumns(data: ConservationData): ConservationData {
  return {
    conservation_status: data.conservation_status,
    conservation_notes: data.conservation_notes.trim(),
    frame_conservation_status: data.frame_conservation_status,
    frame_conservation_notes: data.frame_conservation_notes.trim(),
  }
}

const OPTIONS = Object.entries(CONSERVATION_LABEL).map(([value, text]) => ({
  value: value as ConservationStatusValue,
  text,
}))

/** The framing's list has one more: «Sin marco», which is the one of RF-222 and not a copy. */
const FRAME_OPTIONS: { value: ConservationStatusValue | 'NO_FRAME'; text: string }[] =
  OPTIONS.flatMap((option) =>
    option.value === 'UNREVIEWED'
      ? [{ value: 'NO_FRAME' as const, text: FRAMING_ELEMENT_LABEL.NO_FRAME }, option]
      : [option],
  )

/**
 * Condition of the artwork and of its framing (RF-219): two separate answers, because a
 * broken frame around a sound painting is not the same job as the opposite.
 */
export function ConservationFields({
  data,
  onChange,
  withFrame = true,
}: {
  /** False when each panel has its own frame (RF-226). */
  withFrame?: boolean
  data: ConservationData & FramingData
  onChange: (patch: Partial<ConservationData & FramingData>) => void
}) {
  return (
    <>
      <Chips
        id="e-conservation"
        label="Conservación de la obra"
        options={OPTIONS}
        value={data.conservation_status}
        onChange={(v) => onChange({ conservation_status: v })}
      />
      <Notes
        id="e-conservation-notes"
        label="Observaciones de la obra"
        value={data.conservation_notes}
        onChange={(v) => onChange({ conservation_notes: v })}
      />
      {withFrame && <FrameConservationFields data={data} onChange={onChange} />}
    </>
  )
}

type FrameConservationData = Pick<ConservationData, 'frame_conservation_notes'> & FramingData

/** The framing's half, which each panel has when it has its own frame (RF-226). */
export function FrameConservationFields({
  id = 'e',
  data,
  onChange,
}: {
  id?: string
  data: FrameConservationData
  onChange: (patch: Partial<FrameConservationData>) => void
}) {
  return (
    <>
      <Chips
        id={`${id}-frame-conservation`}
        label="Conservación del enmarcado"
        options={FRAME_OPTIONS}
        value={hasNoFrame(data) ? 'NO_FRAME' : data.frame_conservation_status}
        onChange={(v) => {
          if (v === 'NO_FRAME') return onChange(toggleFraming(data, 'NO_FRAME', true))
          // Any other answer says that there is a frame, and enables its elements again.
          onChange({
            ...(hasNoFrame(data) && { framing_elements: [] }),
            frame_conservation_status: v,
          })
        }}
      />
      <Notes
        id={`${id}-frame-conservation-notes`}
        label="Observaciones del enmarcado"
        value={data.frame_conservation_notes}
        onChange={(v) => onChange({ frame_conservation_notes: v })}
      />
    </>
  )
}

function Notes({
  id,
  label,
  value,
  onChange,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <textarea
        id={id}
        className="field"
        rows={2}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}
