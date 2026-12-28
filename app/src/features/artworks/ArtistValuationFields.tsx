import { Chips, FieldGroup, PlusIcon, TrashIcon } from '../../components/ui'
import { BLANK_VALUATION, CURRENCY_LABEL, type ValuationDraft } from '../../lib/artistValuations'
import type { ValuationCurrency } from '../../lib/types'

const CURRENCIES = Object.entries(CURRENCY_LABEL).map(([value, text]) => ({
  value: value as ValuationCurrency,
  text,
}))

/** What the artist valued the artwork at, as many times as it is known (RF-224). */
export function ArtistValuationFields({
  drafts,
  onChange,
}: {
  drafts: readonly ValuationDraft[]
  onChange: (next: ValuationDraft[]) => void
}) {
  const patch = (index: number, change: Partial<ValuationDraft>) =>
    onChange(drafts.map((d, i) => (i === index ? { ...d, ...change } : d)))

  return (
    <FieldGroup title="Valoración económica del artista">
      {drafts.map((draft, index) => {
        const id = `e-valuation-${index}`
        return (
          // No identity of their own until they are saved: the position is the key, and every
          // input is controlled, so removing one does not mix them up.
          <div
            key={index}
            role="group"
            aria-label={`Valoración ${index + 1}`}
            className="space-y-3 rounded-lg border border-stone-200 p-3"
          >
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <label className="label" htmlFor={`${id}-amount`}>
                  Importe
                </label>
                <input
                  id={`${id}-amount`}
                  className="field"
                  inputMode="decimal"
                  value={draft.amount}
                  onChange={(e) => patch(index, { amount: e.target.value })}
                />
              </div>
              <div className="w-20 shrink-0">
                <label className="label" htmlFor={`${id}-year`}>
                  Año
                </label>
                <input
                  id={`${id}-year`}
                  className="field"
                  inputMode="numeric"
                  maxLength={4}
                  value={draft.year}
                  onChange={(e) => patch(index, { year: e.target.value })}
                />
              </div>
              <button
                type="button"
                aria-label={`Quitar la valoración ${index + 1}`}
                onClick={() => onChange(drafts.filter((_, i) => i !== index))}
                className="flex min-h-touch w-11 shrink-0 items-center justify-center text-stone-500"
              >
                <TrashIcon className="h-5 w-5" />
              </button>
            </div>
            <Chips
              id={`${id}-currency`}
              label="Moneda"
              options={CURRENCIES}
              value={draft.currency}
              onChange={(currency) => patch(index, { currency })}
            />
          </div>
        )
      })}
      <button
        type="button"
        onClick={() => onChange([...drafts, BLANK_VALUATION])}
        className="btn-secondary w-full"
      >
        <PlusIcon className="h-5 w-5" />
        Añadir valoración
      </button>
    </FieldGroup>
  )
}
