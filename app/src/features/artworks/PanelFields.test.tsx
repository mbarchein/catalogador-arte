// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { PanelFields, PanelFramingFields } from './PanelFields'
import { blankPanel, type PanelDraft } from './panelDraft'

function montar(inicial: PanelDraft[], separately = false) {
  let actual = inicial
  function Formulario() {
    const [panels, setPanels] = useState(inicial)
    actual = panels
    return (
      <>
        <PanelFields
          paneled
          panels={panels}
          separately={separately}
          onPaneled={() => {}}
          onPanels={setPanels}
          onSeparately={() => {}}
        />
        {separately && <PanelFramingFields panels={panels} onPanels={setPanels} />}
      </>
    )
  }
  render(<Formulario />)
  return () => actual
}

const panel = (n: number) => within(screen.getByRole('group', { name: `Panel ${n}` }))

describe('el grupo «Paneles» (RF-226)', () => {
  it('se añaden, se miden, se reordenan y se quitan, sin bajar de dos', async () => {
    const actual = montar([blankPanel(), blankPanel()])
    const user = userEvent.setup()
    expect(screen.getByText('Díptico, de izquierda a derecha.')).toBeTruthy()
    expect(screen.queryByLabelText(/^Quitar el panel/)).toBeNull()

    await user.click(screen.getByText('Añadir panel'))
    expect(screen.getByText('Tríptico, de izquierda a derecha.')).toBeTruthy()
    await user.type(panel(3).getByLabelText('Alto (cm)'), '50,5')
    const tercero = actual()[2]!.id
    await user.click(screen.getByLabelText('Mover el panel 3 a la izquierda'))
    expect(actual()[1]).toMatchObject({ id: tercero, height: '50,5' })

    await user.click(screen.getByLabelText('Quitar el panel 1'))
    expect(actual()).toHaveLength(2)
    expect(actual()[0]!.id).toBe(tercero)
  })

  it('con un marco por panel, cada uno se anota sin tocar al otro', async () => {
    const actual = montar([blankPanel(), blankPanel()], true)
    const user = userEvent.setup()
    const segundo = within(screen.getByRole('group', { name: 'Enmarcación del panel 2' }))
    expect(segundo.queryByText(/incluyendo el marco/)).toBeNull()
    await user.click(segundo.getByText('Marco aluminio'))
    await user.type(segundo.getByLabelText('Alto'), '60') // RF-227
    await user.click(segundo.getByText('Reverso verificado físicamente'))
    await user.type(segundo.getByLabelText('Anotaciones del reverso'), 'sello')
    expect(actual()[1]).toMatchObject({
      framing_elements: ['ALUMINIUM'],
      framedHeight: '60',
      back_verified: true,
      back_notes: 'sello',
    })
    expect(actual()[0]!.framing_elements).toEqual([])
  })
})
