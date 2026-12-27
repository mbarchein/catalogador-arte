import type { ReactNode } from 'react'
import { ActionBar } from './ui'
import type { EditExit } from './useEditExit'

export function changesText(changes: number): string {
  if (changes === 0) return 'Sin cambios'
  return changes === 1 ? '1 cambio sin guardar' : `${changes} cambios sin guardar`
}

/**
 * The bar of an edit screen (RF-314): what is pending, «Guardar» and «Cancelar».
 *
 * The question before leaving takes the place of the buttons instead of opening a sheet:
 * it is where the thumb is, and a sheet would put a second entry in the browser's history
 * on top of the one this screen already holds.
 */
export function EditBar({
  exit,
  saving,
  notice,
  onSave,
}: {
  exit: EditExit
  saving: boolean
  notice?: ReactNode
  /** Without it, the button submits the form it is in. */
  onSave?: () => void
}) {
  if (exit.asking) {
    return (
      <ActionBar
        notice={
          <p role="alert" className="text-sm font-medium text-stone-900">
            Hay {changesText(exit.changes)}. ¿Salir y perder{exit.changes === 1 ? 'lo' : 'los'}?
          </p>
        }
      >
        <button type="button" className="btn-primary flex-1" onClick={exit.stay}>
          Seguir editando
        </button>
        <button
          type="button"
          className="btn min-h-touch bg-red-700 text-white"
          onClick={exit.discard}
        >
          Salir sin guardar
        </button>
      </ActionBar>
    )
  }
  return (
    <ActionBar
      notice={
        <>
          {notice}
          <p
            aria-live="polite"
            className={`text-sm ${exit.changes > 0 ? 'font-medium text-amber-900' : 'text-stone-600'}`}
          >
            {changesText(exit.changes)}
          </p>
        </>
      }
    >
      <button
        type={onSave ? 'button' : 'submit'}
        className="btn-primary min-h-[3.25rem] flex-1 text-base disabled:opacity-50"
        disabled={saving || exit.changes === 0}
        onClick={onSave}
      >
        {saving ? 'Guardando…' : 'Guardar'}
      </button>
      <button type="button" className="btn-secondary" onClick={exit.cancel} disabled={saving}>
        Cancelar
      </button>
    </ActionBar>
  )
}
