import { useState } from 'react'
import { BottomSheet, SheetFooter, Toggle } from '../../components/ui'
import { hasFrame, type FramingData } from '../../lib/framing'
import type { Artwork } from '../../lib/types'

/** The two columns of RF-225. */
export type BackData = Pick<Artwork, 'back_verified' | 'back_notes'>

/** What the form sends to the database: the notes only travel with their mark. */
export function backColumns(data: BackData): BackData {
  return {
    back_verified: data.back_verified,
    back_notes: data.back_verified ? data.back_notes.trim() : '',
  }
}

/**
 * Only a framed artwork has to be taken apart. A mark already set is always shown, or it
 * could not be taken off after correcting the framing.
 */
export const showsBack = (data: BackData & FramingData) => data.back_verified || hasFrame(data)

/** Whether the framing was taken apart to look at the back, and what was found (RF-225). */
export function BackVerificationFields({
  id = 'e',
  data,
  onChange,
}: {
  id?: string
  data: BackData & FramingData
  onChange: (patch: Partial<BackData>) => void
}) {
  if (!showsBack(data)) return null
  return (
    <>
      <Toggle
        label="Reverso verificado físicamente"
        help="Obra enmarcada que se ha desmontado para obtener anotaciones adicionales."
        active={data.back_verified}
        onChange={(v) => onChange({ back_verified: v })}
      />
      {data.back_verified && (
        <div>
          <label className="label" htmlFor={`${id}-back-notes`}>
            Anotaciones del reverso
          </label>
          <textarea
            id={`${id}-back-notes`}
            className="field"
            rows={3}
            value={data.back_notes}
            onChange={(e) => onChange({ back_notes: e.target.value })}
          />
          <p className="mt-1 text-xs text-stone-500">Déjalo vacío si no había ninguna.</p>
        </div>
      )}
    </>
  )
}

/**
 * «Fase 1 completada», which asks about the back of a framed artwork before being marked
 * (RF-225): once the artwork is put away, nobody takes it apart again. Either answer
 * completes the phase; closing without answering leaves everything as it was.
 */
export function PhaseOneToggle({
  data,
  units = [data],
  onChange,
}: {
  data: BackData & FramingData & Pick<Artwork, 'inventory_phase_completed'>
  /** What has a frame of its own: the artwork, or each of its panels (RF-226). */
  units?: readonly (BackData & FramingData)[]
  onChange: (patch: Partial<BackData & Pick<Artwork, 'inventory_phase_completed'>>) => void
}) {
  const [asking, setAsking] = useState(false)

  function answer(patch: Partial<BackData>) {
    setAsking(false)
    onChange({ ...patch, inventory_phase_completed: true })
  }

  return (
    <>
      <Toggle
        label="Fase 1 completada"
        help="Toma de datos con la obra delante."
        active={data.inventory_phase_completed}
        onChange={(v) => {
          if (v && units.some((u) => hasFrame(u) && !u.back_verified)) setAsking(true)
          else onChange({ inventory_phase_completed: v })
        }}
      />
      <BottomSheet open={asking} onClose={() => setAsking(false)} title="Reverso de la obra">
        <p className="text-sm text-stone-700">
          ¿Se ha desmontado el enmarcado para buscar anotaciones?
        </p>
        <SheetFooter>
          <button
            type="button"
            className="btn-primary min-h-touch flex-1"
            onClick={() => answer({ back_verified: true })}
          >
            Sí
          </button>
          <button
            type="button"
            className="btn-secondary min-h-touch flex-1"
            onClick={() => answer({})}
          >
            Todavía no
          </button>
        </SheetFooter>
      </BottomSheet>
    </>
  )
}
