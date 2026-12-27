// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { expect, it, vi } from 'vitest'
import { ExhibitionPage } from './ExhibitionPage'

const exposicion = {
  id: 'ex-1',
  title: 'Obra reciente',
  exhibition_type: 'INDIVIDUAL',
  venue_id: null,
  venue_note: 'una galería de Madrid',
  venue: null,
  year: 1985,
  start_date: null,
  end_date: null,
  unknown_date: false,
  date_note: '',
  catalogue_published: 'UNREVIEWED',
  catalogue_reference_id: null,
  note: '',
  poster_thumbnail_path: null,
  poster_derivative_path: null,
  poster_uploaded_at: null,
  active: true,
}
const save = vi.fn(async () => null)

vi.mock('../../lib/supabase', () => ({ supabase: {} }))
vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ canEdit: true, roleKnown: true }),
  useEditingAccess: () => 'allowed',
}))
vi.mock('./useExhibition', () => ({
  useExhibition: () => ({
    exhibition: exposicion,
    loading: false,
    error: null,
    saving: false,
    reload: async () => {},
    save,
    setActive: async () => null,
    setCatalogueReference: async () => null,
  }),
}))
vi.mock('./useExhibitionArtworks', () => ({
  useExhibitionArtworks: () => ({ rows: [], thumbnails: {}, loading: false, error: null }),
}))
vi.mock('../documentary/useDocumentary', () => ({
  useExhibitionDocuments: () => ({ rows: [], loading: false, error: null, reload: () => {} }),
}))
vi.mock('../bibliography/useReferences', () => ({
  useReferences: () => ({ references: [], loading: false, error: null }),
}))
vi.mock('./ExhibitionPoster', () => ({ ExhibitionPoster: () => null }))
vi.mock('./ExhibitionDocuments', () => ({ ExhibitionDocuments: () => null }))
vi.mock('./ParticipatingArtworks', () => ({ ParticipatingArtworks: () => null }))
vi.mock('./VenuePicker', () => ({ VenuePicker: () => null }))

// By text and not by role: a role query walks the whole form, and on a loaded machine that
// alone used up the waiting time.
const boton = (name: string) =>
  screen.findByText<HTMLButtonElement>(name, { selector: 'button' })
const titulo = () => screen.findByDisplayValue<HTMLInputElement>(/^Obra/)

it('RF-314: lo descartado no vuelve al entrar otra vez a editar, y guardar lo confirma', async () => {
  window.history.pushState(null, '', '/exhibitions/ex-1')
  render(
    <BrowserRouter>
      <Routes>
        <Route path="/exhibitions/:id" element={<ExhibitionPage />} />
        <Route path="/exhibitions/:id/edit" element={<ExhibitionPage />} />
      </Routes>
    </BrowserRouter>,
  )
  fireEvent.click(await boton('Editar'))
  expect(await screen.findByText('Editando Obra reciente')).toBeTruthy()
  fireEvent.change(await titulo(), { target: { value: 'Obra equivocada' } })
  await screen.findByText('1 cambio sin guardar')
  fireEvent.click(await boton('Cancelar'))
  fireEvent.click(await boton('Salir sin guardar'))

  fireEvent.click(await boton('Editar'))
  expect((await titulo()).value).toBe('Obra reciente')
  expect(screen.getByText('Sin cambios')).toBeTruthy()

  fireEvent.change(await titulo(), { target: { value: 'Obra completa' } })
  await screen.findByText('1 cambio sin guardar')
  fireEvent.click(await boton('Guardar'))
  expect(await screen.findByText('Guardado')).toBeTruthy()
  await boton('Editar')
  expect(save).toHaveBeenCalledOnce()
})
