// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import type { ValuationDraft } from '../../lib/artistValuations'
import { ArtistValuationFields } from './ArtistValuationFields'

describe('el grupo «Valoración económica del artista» (RF-224)', () => {
  it('se añaden varias, cada una con su moneda, y se quita la que se elige', async () => {
    let actual: ValuationDraft[] = []
    function Formulario() {
      const [drafts, setDrafts] = useState<ValuationDraft[]>([])
      actual = drafts
      return <ArtistValuationFields drafts={drafts} onChange={setDrafts} />
    }
    render(<Formulario />)
    const user = userEvent.setup()
    const anadir = screen.getByRole('button', { name: 'Añadir valoración' })
    const fila = (n: number) => within(screen.getByRole('group', { name: `Valoración ${n}` }))

    await user.click(anadir)
    await user.type(fila(1).getByLabelText('Importe'), '150.000')
    await user.type(fila(1).getByLabelText('Año'), '1985')
    await user.click(anadir)
    await user.type(fila(2).getByLabelText('Importe'), '3000')
    await user.click(fila(2).getByRole('radio', { name: 'Euros' }))
    expect(actual).toEqual([
      { amount: '150.000', currency: 'ESP', year: '1985' },
      { amount: '3000', currency: 'EUR', year: '' },
    ])

    await user.click(screen.getByRole('button', { name: 'Quitar la valoración 1' }))
    expect(actual).toEqual([{ amount: '3000', currency: 'EUR', year: '' }])
  })
})
