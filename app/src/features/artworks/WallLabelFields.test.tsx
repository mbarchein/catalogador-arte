// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { fieldLabel } from '../history/changeEntry'
import { WallLabelFields, wallLabelColumns, type WallLabelData } from './WallLabelFields'

const INICIAL: WallLabelData = { wall_label: false, wall_label_notes: '' }

describe('el grupo «Cartela» de la ficha (RF-223)', () => {
  it('las observaciones solo se piden, y solo se guardan, con la marca puesta', async () => {
    let actual = INICIAL
    function Formulario() {
      const [data, setData] = useState(INICIAL)
      actual = data
      return <WallLabelFields data={data} onChange={(p) => setData((d) => ({ ...d, ...p }))} />
    }
    render(<Formulario />)
    const user = userEvent.setup()
    const marca = screen.getByRole('switch', { name: 'Tiene cartela' })
    expect(screen.queryByLabelText('Observaciones de la cartela')).toBeNull()

    await user.click(marca)
    await user.type(screen.getByLabelText('Observaciones de la cartela'), 'manuscrita ')
    expect(wallLabelColumns(actual)).toEqual({ wall_label: true, wall_label_notes: 'manuscrita' })

    await user.click(marca)
    expect(screen.queryByLabelText('Observaciones de la cartela')).toBeNull()
    expect(wallLabelColumns(actual)).toEqual(INICIAL)
  })

  it('el historial nombra sus campos en español (RF-1503)', () => {
    for (const column of Object.keys(INICIAL)) {
      expect(fieldLabel(column)).not.toContain('un dato (')
    }
  })
})
