// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import type { FramingData } from '../../lib/framing'
import { fieldLabel } from '../history/changeEntry'
import { FramingFields } from './FramingFields'
import {
  ConservationFields,
  conservationColumns,
  type ConservationData,
} from './ConservationFields'

afterEach(cleanup)

const INICIAL: ConservationData & FramingData = {
  conservation_status: 'GOOD',
  conservation_notes: '',
  frame_conservation_status: 'UNREVIEWED',
  frame_conservation_notes: '',
  framing_elements: [],
  framing_other: '',
  framing_type: 'UNREVIEWED',
}

function montar(over: Partial<ConservationData & FramingData> = {}) {
  const inicial = { ...INICIAL, ...over }
  let actual = inicial
  function Formulario() {
    const [data, setData] = useState(inicial)
    actual = data
    const onChange = (patch: Partial<ConservationData & FramingData>) =>
      setData((d) => ({ ...d, ...patch }))
    return (
      <>
        <ConservationFields data={data} onChange={onChange} />
        <FramingFields data={data} onChange={onChange} />
      </>
    )
  }
  render(<Formulario />)
  return () => actual
}

const grupo = (name: string) => screen.getByRole('radiogroup', { name })

describe('conservación de la obra y del enmarcado (RF-219)', () => {
  it('los dos ofrecen los mismos valores, y el enmarcado además «Sin marco»', () => {
    montar()
    const textos = (name: string) =>
      within(grupo(name)).getAllByRole('radio').map((o) => o.textContent)
    const obra = textos('Conservación de la obra')
    const enmarcado = textos('Conservación del enmarcado')
    expect(obra).toHaveLength(5)
    expect(obra).not.toContain('Sin marco')
    expect(enmarcado.filter((texto) => texto !== 'Sin marco')).toEqual(obra)
    expect(enmarcado).toHaveLength(6)
  })

  it('«Sin marco» inhabilita la enmarcación, y otro estado la vuelve a habilitar (RF-222)', async () => {
    const actual = montar({ framing_elements: ['WOOD'], framing_type: 'PROFESSIONAL' })
    const user = userEvent.setup()
    const estado = (name: string) => within(grupo('Conservación del enmarcado')).getByRole('radio', { name })
    const madera = () => screen.getByRole<HTMLButtonElement>('switch', { name: 'Marco madera' })

    await user.click(estado('Sin marco'))
    expect(actual()).toEqual({ ...INICIAL, framing_elements: ['NO_FRAME'] })
    expect(madera().disabled).toBe(true)

    await user.click(estado('Regular'))
    expect(actual()).toEqual({ ...INICIAL, frame_conservation_status: 'FAIR' })
    expect(madera().disabled).toBe(false)
  })

  it('y marcarlo en «Enmarcación» se ve también en la conservación (RF-222)', async () => {
    const actual = montar({ frame_conservation_status: 'GOOD' })
    await userEvent.click(screen.getByRole('switch', { name: 'Sin marco' }))
    expect(actual().frame_conservation_status).toBe('UNREVIEWED')
    const opcion = within(grupo('Conservación del enmarcado')).getByRole('radio', { name: 'Sin marco' })
    expect(opcion.getAttribute('aria-checked')).toBe('true')
  })

  it('cambiar el enmarcado no cambia la obra, y cada uno lleva sus observaciones', async () => {
    const actual = montar()
    const user = userEvent.setup()
    await user.click(
      within(grupo('Conservación del enmarcado')).getByRole('radio', {
        name: 'Requiere restauración',
      }),
    )
    await user.type(screen.getByLabelText('Observaciones de la obra'), 'craquelado')
    await user.type(screen.getByLabelText('Observaciones del enmarcado'), 'cristal roto')
    expect(actual()).toEqual({
      ...INICIAL,
      conservation_status: 'GOOD',
      conservation_notes: 'craquelado',
      frame_conservation_status: 'NEEDS_RESTORATION',
      frame_conservation_notes: 'cristal roto',
    })
  })

  it('las observaciones se guardan sin espacios sobrantes (RF-206)', () => {
    const columnas = conservationColumns({
      ...INICIAL,
      conservation_notes: '  ',
      frame_conservation_notes: ' cristal roto ',
    })
    expect(columnas.conservation_notes).toBe('')
    expect(columnas.frame_conservation_notes).toBe('cristal roto')
  })

  it('toda columna que se guarda tiene nombre propio en el historial (RF-1502)', () => {
    const nombres = Object.keys(conservationColumns(INICIAL)).map((c) => fieldLabel(c))
    expect(nombres.filter((n) => n.startsWith('un dato ('))).toEqual([])
    expect(new Set(nombres).size).toBe(4)
  })
})
