// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { expect, it, vi } from 'vitest'
import { ArtworkPhotosPage } from './ArtworkPhotosPage'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))
vi.mock('../../components/FooterMenu', () => ({ FooterMenu: () => null }))
vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ canEdit: true, roleKnown: true }),
  useEditingAccess: () => 'allowed',
}))
vi.mock('./artworkImages', async (original) => ({
  ...(await original<typeof import('./artworkImages')>()),
  useArtworkImages: () => ({
    images: [],
    mainId: null,
    manuallyChosen: false,
    thumbUrls: {},
    loading: false,
    error: null,
    reload: async () => {},
  }),
}))
// The page reads the artwork for its panels (RF-226).
vi.mock('./useArtworks', async (original) => ({
  ...(await original<typeof import('./useArtworks')>()),
  useArtwork: () => ({ artwork: null, loading: false, error: null, reload: async () => {} }),
}))
vi.mock('./usePhotoDetails', () => ({
  usePhotoDetails: () => ({ details: {}, detailsFailed: false }),
}))

it('RF-314: la pantalla de fotografías se presenta como edición, igual que la ficha', async () => {
  const { container } = render(
    <MemoryRouter initialEntries={['/artwork/TS-0001/photos']}>
      <Routes>
        <Route path="/artwork/:id/photos" element={<ArtworkPhotosPage />} />
      </Routes>
    </MemoryRouter>,
  )
  expect(await screen.findByText('Editando fotos de TS-0001')).toBeTruthy()
  // The same tint as the record's form, which is what makes them read as one mode.
  expect(container.querySelector('header')?.className).toContain('bg-teal-700')
  expect(container.firstElementChild?.className).toContain('bg-teal-100')
})
