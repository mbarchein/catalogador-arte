import { FieldGroup, PlusIcon, Toggle, TrashIcon } from '../../components/ui'
import { hasFrame, hasNoFrame } from '../../lib/framing'
import { panelsName } from '../../lib/panels'
import { BackVerificationFields } from './BackVerification'
import { FrameConservationFields } from './ConservationFields'
import { FramedMeasures } from './FramedMeasures'
import { FramingFields } from './FramingFields'
import { blankPanel, type PanelDraft } from './panelDraft'

/** The panels of a diptych, triptych or polyptych, from left to right (RF-226). */
export function PanelFields({
  paneled,
  panels,
  separately,
  onPaneled,
  onPanels,
  onSeparately,
}: {
  paneled: boolean
  panels: readonly PanelDraft[]
  separately: boolean
  onPaneled: (v: boolean) => void
  onPanels: (next: PanelDraft[]) => void
  onSeparately: (v: boolean) => void
}) {
  const patch = (index: number, change: Partial<PanelDraft>) =>
    onPanels(panels.map((p, i) => (i === index ? { ...p, ...change } : p)))

  function moveBack(index: number) {
    const next = [...panels]
    const [panel] = next.splice(index, 1)
    if (panel) next.splice(index - 1, 0, panel)
    onPanels(next)
  }

  return (
    <FieldGroup title="Paneles">
      <Toggle
        label="Obra en varios paneles"
        help="Díptico, tríptico o políptico catalogado como una sola obra."
        active={paneled}
        onChange={onPaneled}
      />
      {paneled && (
        <>
          <p className="text-sm text-stone-600">{panelsName(panels.length)}, de izquierda a derecha.</p>
          {panels.map((panel, index) => {
            const id = `e-panel-${panel.id}`
            return (
              <div
                key={panel.id}
                role="group"
                aria-label={`Panel ${index + 1}`}
                className="space-y-3 rounded-lg border border-stone-200 p-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Panel {index + 1}</span>
                  <span className="flex items-center gap-2">
                    {index > 0 && (
                      <button
                        type="button"
                        aria-label={`Mover el panel ${index + 1} a la izquierda`}
                        onClick={() => moveBack(index)}
                        className="min-h-touch px-2 text-sm text-stone-600 underline"
                      >
                        Mover a la izquierda
                      </button>
                    )}
                    {/* Two is the least there can be: a single piece is the toggle above. */}
                    {panels.length > 2 && (
                      <button
                        type="button"
                        aria-label={`Quitar el panel ${index + 1}`}
                        onClick={() => onPanels(panels.filter((p) => p.id !== panel.id))}
                        className="flex min-h-touch w-11 items-center justify-center text-stone-500"
                      >
                        <TrashIcon className="h-5 w-5" />
                      </button>
                    )}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['Alto (cm)', 'height'],
                      ['Ancho (cm)', 'width'],
                    ] as const
                  ).map(([label, key]) => (
                    <div key={key}>
                      <label className="label" htmlFor={`${id}-${key}`}>
                        {label}
                      </label>
                      <input
                        id={`${id}-${key}`}
                        className="field"
                        inputMode="decimal"
                        value={panel[key]}
                        onChange={(e) => patch(index, { [key]: e.target.value })}
                      />
                    </div>
                  ))}
                </div>
                <div>
                  <label className="label" htmlFor={`${id}-notes`}>
                    Nota del panel
                  </label>
                  <input
                    id={`${id}-notes`}
                    className="field"
                    value={panel.notes}
                    onChange={(e) => patch(index, { notes: e.target.value })}
                    placeholder="firmado; mancha en el borde"
                  />
                </div>
              </div>
            )
          })}
          <button
            type="button"
            onClick={() => onPanels([...panels, blankPanel()])}
            className="btn-secondary w-full"
          >
            <PlusIcon className="h-5 w-5" />
            Añadir panel
          </button>
          <Toggle
            label="Cada panel con su propio marco"
            help="Sin marcar, comparten un único marco."
            active={separately}
            onChange={onSeparately}
          />
        </>
      )}
    </FieldGroup>
  )
}

/** With a frame per panel, the framing of each one: the same fields the artwork has. */
export function PanelFramingFields({
  panels,
  onPanels,
}: {
  panels: readonly PanelDraft[]
  onPanels: (next: PanelDraft[]) => void
}) {
  return (
    <>
      {panels.map((panel, index) => {
        const onChange = (change: Partial<PanelDraft>) =>
          onPanels(panels.map((p) => (p.id === panel.id ? { ...p, ...change } : p)))
        const id = `e-panel-${panel.id}`
        return (
          <FramingFields
            key={panel.id}
            id={id}
            title={`Enmarcación del panel ${index + 1}`}
            data={panel}
            onChange={onChange}
          >
            {(hasFrame(panel) || panel.framedHeight !== '' || panel.framedWidth !== '') &&
              !hasNoFrame(panel) && (
                <FramedMeasures
                  id={id}
                  values={{ height: panel.framedHeight, width: panel.framedWidth }}
                  onChange={({ height, width }) =>
                    onChange({
                      ...(height !== undefined && { framedHeight: height }),
                      ...(width !== undefined && { framedWidth: width }),
                    })
                  }
                />
              )}
            <FrameConservationFields id={id} data={panel} onChange={onChange} />
            <BackVerificationFields id={id} data={panel} onChange={onChange} />
          </FramingFields>
        )
      })}
    </>
  )
}
