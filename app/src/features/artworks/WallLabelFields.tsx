import { FieldGroup, Toggle } from '../../components/ui'
import type { Artwork } from '../../lib/types'

/** The two columns of RF-223. */
export type WallLabelData = Pick<Artwork, 'wall_label' | 'wall_label_notes'>

/** What the form sends to the database: the notes only travel with their mark. */
export function wallLabelColumns(data: WallLabelData): WallLabelData {
  return {
    wall_label: data.wall_label,
    wall_label_notes: data.wall_label ? data.wall_label_notes.trim() : '',
  }
}

/** Whether the artwork has a label, and what is worth noting about it (RF-223). */
export function WallLabelFields({
  data,
  onChange,
}: {
  data: WallLabelData
  onChange: (patch: Partial<WallLabelData>) => void
}) {
  return (
    <FieldGroup title="Cartela">
      <Toggle
        label="Tiene cartela"
        active={data.wall_label}
        onChange={(v) => onChange({ wall_label: v })}
      />
      {/* Unticking hides the notes without erasing them: a slip of the thumb costs nothing. */}
      {data.wall_label && (
        <div>
          <label className="label" htmlFor="e-wall-label-notes">
            Observaciones de la cartela
          </label>
          <textarea
            id="e-wall-label-notes"
            className="field"
            rows={2}
            value={data.wall_label_notes}
            onChange={(e) => onChange({ wall_label_notes: e.target.value })}
          />
        </div>
      )}
    </FieldGroup>
  )
}
