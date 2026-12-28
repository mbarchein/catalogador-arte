// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import type { FramingData } from '../../lib/framing'
import { FramingFields } from './FramingFields'

const INICIAL: FramingData = {
  framing_elements: [],
  framing_other: '',
  framing_type: 'UNREVIEWED',
  frame_conservation_status: 'UNREVIEWED',
}

function montar(inicial = INICIAL) {
  let actual = inicial
  function Formulario() {
    const [data, setData] = useState(inicial)
    actual = data
    return <FramingFields data={data} onChange={setData} />
  }
  render(<Formulario />)
  return () => actual
}

const marca = (name: string) => screen.getByRole<HTMLButtonElement>('switch', { name })

describe('el grupo «Enmarcación» de la ficha (RF-222)', () => {
  it('ofrece los elementos con sus rótulos y en su orden', () => {
    montar()
    expect(screen.getAllByRole('switch').map((b) => b.textContent)).toEqual([
      'Sin marco',
      'Marco madera',
      'Marco aluminio',
      'Frontal metacrilato',
      'Frontal vidrio',
      'Paspartú',
      'Bastidor',
      'Soporte tablex',
      'Soporte aglomerado',
      'Hembrilla',
      'Otro',
    ])
  })

  it('se marcan varios elementos, y «Otro» pide cuál', async () => {
    const actual = montar()
    const user = userEvent.setup()
    expect(screen.queryByLabelText('Otro elemento')).toBeNull()
    await user.click(marca('Hembrilla'))
    await user.click(marca('Marco madera'))
    await user.click(marca('Otro'))
    await user.type(screen.getByLabelText('Otro elemento'), 'listón')
    await user.click(screen.getByRole('radio', { name: 'No profesional' }))
    expect(actual()).toEqual({
      ...INICIAL,
      framing_elements: ['WOOD', 'SCREW_EYE', 'OTHER'],
      framing_other: 'listón',
      framing_type: 'NON_PROFESSIONAL',
    })
  })

  it('«Sin marco» quita e inhabilita el resto, y al desmarcarlo vuelven a estar disponibles', async () => {
    const actual = montar({
      framing_elements: ['WOOD', 'OTHER'],
      framing_other: 'listón',
      framing_type: 'PROFESSIONAL',
      frame_conservation_status: 'GOOD',
    })
    const user = userEvent.setup()
    await user.click(marca('Sin marco'))
    expect(actual()).toEqual({ ...INICIAL, framing_elements: ['NO_FRAME'] })
    const resto = screen.getAllByRole<HTMLButtonElement>('switch').slice(1)
    expect(resto).toHaveLength(10)
    expect(resto.every((b) => b.disabled)).toBe(true)
    expect(screen.queryByRole('radiogroup', { name: 'Tipo' })).toBeNull()

    await user.click(marca('Sin marco'))
    expect(actual()).toEqual(INICIAL)
    expect(marca('Marco madera').disabled).toBe(false)
  })
})
