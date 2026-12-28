// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { BackVerificationFields, PhaseOneToggle, backColumns } from './BackVerification'

type Data = Parameters<typeof PhaseOneToggle>[0]['data']

const ENMARCADA: Data = {
  framing_elements: ['WOOD'],
  framing_other: '',
  framing_type: 'UNREVIEWED',
  frame_conservation_status: 'UNREVIEWED',
  back_verified: false,
  back_notes: '',
  inventory_phase_completed: false,
}

function montar(over: Partial<Data> = {}) {
  let actual = { ...ENMARCADA, ...over }
  function Formulario() {
    const [data, setData] = useState(actual)
    actual = data
    const onChange = (patch: Partial<Data>) => setData((d) => ({ ...d, ...patch }))
    return (
      <>
        <BackVerificationFields data={data} onChange={onChange} />
        <PhaseOneToggle data={data} onChange={onChange} />
      </>
    )
  }
  render(<Formulario />)
  return () => actual
}

const PREGUNTA = /¿Se ha desmontado el enmarcado/
const reverso = () => screen.queryByText('Reverso verificado físicamente')
const fase1 = () => screen.getByText('Fase 1 completada')

describe('el reverso de una obra enmarcada (RF-225)', () => {
  it('solo se ofrece si hay enmarcación, o si ya estaba marcado', () => {
    montar()
    expect(reverso()).not.toBeNull()
  })

  it.each([
    ['sin revisar la enmarcación', { framing_elements: [] }, false],
    ['sin marco', { framing_elements: ['NO_FRAME'] }, false],
    ['con el estado del enmarcado anotado', { framing_elements: [], frame_conservation_status: 'GOOD' }, true],
    ['sin marco pero ya verificado', { framing_elements: ['NO_FRAME'], back_verified: true }, true],
  ] as [string, Partial<Data>, boolean][])('%s', (_, over, visible) => {
    montar(over)
    expect(reverso() !== null).toBe(visible)
  })

  it('al completar la fase 1 pregunta, y «Sí» marca el reverso y pide las anotaciones', async () => {
    const actual = montar()
    const user = userEvent.setup()
    await user.click(fase1())
    expect(screen.getByText(PREGUNTA)).toBeTruthy()
    expect(actual().inventory_phase_completed).toBe(false)
    await user.click(screen.getByText('Sí', { selector: 'button' }))
    expect(actual()).toMatchObject({ inventory_phase_completed: true, back_verified: true })
    await user.type(screen.getByLabelText('Anotaciones del reverso'), 'sello ')
    expect(backColumns(actual())).toEqual({ back_verified: true, back_notes: 'sello' })
    expect(backColumns({ ...actual(), back_verified: false }).back_notes).toBe('')
  })

  it('«Todavía no» completa la fase y deja el reverso pendiente', async () => {
    const actual = montar()
    const user = userEvent.setup()
    await user.click(fase1())
    await user.click(screen.getByText('Todavía no', { selector: 'button' }))
    expect(actual()).toMatchObject({ inventory_phase_completed: true, back_verified: false })
    expect(screen.queryByText(PREGUNTA)).toBeNull()
  })

  it('sin enmarcación, o con el reverso ya verificado, no pregunta', async () => {
    const actual = montar({ back_verified: true })
    await userEvent.setup().click(fase1())
    expect(screen.queryByText(PREGUNTA)).toBeNull()
    expect(actual().inventory_phase_completed).toBe(true)
  })
})
