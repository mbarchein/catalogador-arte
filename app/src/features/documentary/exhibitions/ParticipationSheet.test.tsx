// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import type { ParticipationRow } from '../documentaryRows'
import { ExhibitionHistorySection } from './ExhibitionHistorySection'

const filas = vi.hoisted(() => ({ rows: [] as unknown[] }))
const peticion = vi.hoisted(() => ({ update: vi.fn(), eq: vi.fn(), select: vi.fn() }))
const reload = vi.hoisted(() => vi.fn(async () => {}))

vi.mock('../../../lib/supabase', () => ({
  supabase: {
    from: () => ({
      update: (values: unknown) => {
        peticion.update(values)
        return {
          eq: (_: string, id: string) => {
            peticion.eq(id)
            return { select: peticion.select }
          },
        }
      },
    }),
  },
}))
vi.mock('../../../auth/AuthContext', () => ({ useAuth: () => ({ canEdit: true }) }))
vi.mock('../useDocumentary', () => ({
  useArtworkExhibitions: () => ({ rows: filas.rows, loading: false, error: null, reload }),
}))
vi.mock('./ExhibitionPicker', () => ({ ExhibitionPicker: () => null }))
vi.mock('./ResearchStatusPicker', () => ({ ResearchStatusPicker: () => null }))

const FILA = {
  id: 'pa-1',
  catalog_id: 'TS-0001',
  exhibition_id: 'ex-1',
  catalogue_number: '12 bis',
  note: 'sin marco',
  active: true,
  exhibition: null,
} satisfies ParticipationRow

function montar(writable: boolean) {
  render(
    <ExhibitionHistorySection
      catalogId="TS-0001"
      documentary={null}
      setResearchStatus={async () => null}
      writable={writable}
    />,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  filas.rows = [FILA]
  peticion.select.mockResolvedValue({ data: [{ id: 'pa-1' }], error: null })
})

it('RF-501: la nota de la obra en la exposición se edita, y también se puede vaciar', async () => {
  montar(true)
  const user = userEvent.setup()
  await user.click(screen.getByText('Editar', { selector: 'button' }))
  await user.clear(screen.getByLabelText('Nota de esta participación'))
  await user.click(screen.getByText('Guardar', { selector: 'button' }))
  expect(peticion.update).toHaveBeenCalledWith({ catalogue_number: '12 bis', note: '' })
  expect(peticion.eq).toHaveBeenCalledWith('pa-1')
  expect(reload).toHaveBeenCalled()
  expect(screen.queryByLabelText('Nota de esta participación')).toBeNull()
})

it('RF-501: si la base no cambia ninguna fila, se dice y no se cierra', async () => {
  peticion.select.mockResolvedValue({ data: [], error: null })
  montar(true)
  const user = userEvent.setup()
  await user.click(screen.getByText('Editar', { selector: 'button' }))
  await user.type(screen.getByLabelText('Nota de esta participación'), '.')
  await user.click(screen.getByText('Guardar', { selector: 'button' }))
  expect(await screen.findByText(/No se ha podido guardar/)).toBeTruthy()
  expect(screen.getByLabelText<HTMLTextAreaElement>('Nota de esta participación').value).toBe(
    'sin marco.',
  )
})

it('RF-308: en la ficha que se lee no se ofrece editar', () => {
  montar(false)
  expect(screen.queryByText('Editar', { selector: 'button' })).toBeNull()
})
