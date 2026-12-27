import { Chips, FieldGroup, ToggleChip } from '../../components/ui'
import {
  FRAMING_ELEMENT_LABEL,
  FRAMING_TYPE_LABEL,
  hasNoFrame,
  toggleFraming,
  type FramingData,
} from '../../lib/framing'
import type { FramingElementValue, FramingTypeValue } from '../../lib/types'

const ELEMENTS = Object.entries(FRAMING_ELEMENT_LABEL) as [FramingElementValue, string][]
const TYPES = Object.entries(FRAMING_TYPE_LABEL).map(([value, text]) => ({
  value: value as FramingTypeValue,
  text,
}))

/** What the framing is made of and whether a professional made it (RF-222). */
export function FramingFields({
  data,
  onChange,
}: {
  data: FramingData
  onChange: (next: FramingData) => void
}) {
  const noFrame = hasNoFrame(data)
  return (
    <FieldGroup title="Enmarcación">
      <div role="group" aria-label="Elementos de la enmarcación" className="grid grid-cols-3 gap-2">
        {ELEMENTS.map(([value, text]) => (
          <ToggleChip
            key={value}
            label={text}
            active={data.framing_elements.includes(value)}
            disabled={noFrame && value !== 'NO_FRAME'}
            onChange={(active) => onChange(toggleFraming(data, value, active))}
          />
        ))}
      </div>

      {data.framing_elements.includes('OTHER') && (
        <div>
          <label className="label" htmlFor="e-framing-other">
            Otro elemento
          </label>
          <input
            id="e-framing-other"
            className="field"
            value={data.framing_other}
            onChange={(e) => onChange({ ...data, framing_other: e.target.value })}
          />
        </div>
      )}

      {/* A type of framing with no frame is a contradiction the database refuses. */}
      {!noFrame && (
        <Chips
          id="e-framing-type"
          label="Tipo"
          options={TYPES}
          value={data.framing_type}
          onChange={(v) => onChange({ ...data, framing_type: v })}
        />
      )}
    </FieldGroup>
  )
}
