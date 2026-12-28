import { useState } from 'react'
import { DraftOfferBanner } from '../../../components/DraftOfferBanner'
import { draftFingerprint } from '../../../components/draftStore'
import { draftDirty } from '../../../components/formDirty'
import { BottomSheet, SheetFooter } from '../../../components/ui'
import { useFormDraft } from '../../../components/useFormDraft'
import { useSheetGuard } from '../../../components/useSheetGuard'
import type { ParticipationRow } from '../documentaryRows'

/**
 * Corrects what a participation says of THIS artwork: its number in the show's catalogue
 * and its note (RF-501, RF-513). Which show it is does not change here: that is retiring
 * one participation and adding another.
 *
 * Mounted on opening, so the fields always start from the stored row.
 */
export function ParticipationSheet({
  row,
  saving,
  onSave,
  onClose,
}: {
  row: ParticipationRow
  saving: boolean
  onSave: (catalogueNumber: string, note: string) => Promise<string | null>
  onClose: () => void
}) {
  const initial = { catalogueNumber: row.catalogue_number, note: row.note }
  const [draft, setDraft] = useState(initial)
  const [failure, setFailure] = useState<string | null>(null)
  const dirty = draftDirty(draft, initial)

  const stored = useFormDraft({
    scope: `participacion:${row.id}`,
    draft,
    dirty,
    fingerprint: draftFingerprint([row.catalogue_number, row.note]),
  })
  const guard = useSheetGuard({ onClose, dirty, draftKept: true })

  async function save() {
    const message = await onSave(draft.catalogueNumber, draft.note)
    setFailure(message)
    if (message !== null) return
    stored.clear()
    onClose()
  }

  return (
    <BottomSheet open onClose={onClose} title="Editar la participación" guard={guard}>
      <DraftOfferBanner
        offer={stored.offer}
        onAccept={() => {
          const recovered = stored.accept()
          if (recovered !== null) setDraft(recovered)
        }}
        onDiscard={stored.discard}
      />

      <p className="text-sm font-medium">{row.exhibition?.title}</p>

      <div className="mt-3">
        <label className="label" htmlFor="edit-catalogue-number">
          Número en el catálogo de la muestra
        </label>
        <input
          id="edit-catalogue-number"
          className="field"
          value={draft.catalogueNumber}
          onChange={(e) => setDraft((d) => ({ ...d, catalogueNumber: e.target.value }))}
          autoComplete="off"
        />
      </div>

      <div className="mt-3">
        <label className="label" htmlFor="edit-participation-note">
          Nota de esta participación
        </label>
        <textarea
          id="edit-participation-note"
          className="field"
          rows={4}
          value={draft.note}
          onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
        />
      </div>

      {failure !== null && (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-800">
          No se ha podido guardar: {failure}
        </p>
      )}

      <SheetFooter>
        <button
          type="button"
          disabled={saving || !dirty}
          onClick={() => void save()}
          className="btn-primary min-h-touch flex-1"
        >
          {saving ? 'Guardando…' : 'Guardar'}
        </button>
        <button type="button" disabled={saving} onClick={guard.cancel} className="btn-secondary">
          Cancelar
        </button>
      </SheetFooter>
    </BottomSheet>
  )
}
