/** The measures with the frame on, while they are typed (RF-227). */
export interface FramedMeasuresDraft {
  height: string
  width: string
  depth?: string
}

const FIELDS = [
  ['height', 'Alto'],
  ['width', 'Ancho'],
  ['depth', 'Prof.'],
] as const

/** Only for what has a frame. A panel is measured without its depth, as its own measures are. */
export function FramedMeasures({
  id = 'e',
  values,
  onChange,
}: {
  id?: string
  values: FramedMeasuresDraft
  onChange: (patch: Partial<FramedMeasuresDraft>) => void
}) {
  const fields = FIELDS.filter(([key]) => values[key] !== undefined)
  return (
    <div role="group" aria-labelledby={`${id}-framed-label`}>
      <p id={`${id}-framed-label`} className="label">
        Medidas de la obra incluyendo el marco (cm)
      </p>
      <div className={fields.length === 3 ? 'grid grid-cols-3 gap-2' : 'grid grid-cols-2 gap-2'}>
        {fields.map(([key, label]) => (
          <div key={key}>
            <label className="mb-1 block text-xs text-stone-500" htmlFor={`${id}-framed-${key}`}>
              {label}
            </label>
            <input
              id={`${id}-framed-${key}`}
              className="field"
              inputMode="decimal"
              value={values[key]}
              onChange={(e) => onChange({ [key]: e.target.value })}
            />
          </div>
        ))}
      </div>
    </div>
  )
}
