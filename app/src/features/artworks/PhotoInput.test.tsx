// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PreparedShot } from '../../lib/images'
import { PhotoInput, fileAccept } from './PhotoInput'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))
const WARNING = '«a.cr3» no trae vista previa: se guardará el original, pero aquí no se verá.'
vi.mock('../../lib/images', async (original) => ({
  ...(await original<typeof import('../../lib/images')>()),
  prepareShot: async (file: File) => ({ master: file, warning: WARNING }) as PreparedShot,
}))

const before = window.matchMedia
afterEach(() => {
  window.matchMedia = before
})
const pointer = (fine: boolean) => {
  window.matchMedia = (() => ({ matches: fine })) as unknown as typeof window.matchMedia
}

describe('RF-422: elegir un RAW', () => {
  it('avisa y aun así lo entrega para guardarlo', async () => {
    const onPrepare = vi.fn()
    const { container } = render(<PhotoInput onPrepare={onPrepare} disabled={false} />)
    const input = container.querySelectorAll('input[type=file]')[1]!
    fireEvent.change(input, { target: { files: [new File(['x'], 'a.cr3')] } })
    expect((await screen.findByRole('alert')).textContent).toContain(WARNING)
    expect(onPrepare).toHaveBeenCalledTimes(1)
    expect(onPrepare.mock.calls[0]![0]).toHaveLength(1)
  })

  it('con ratón se ofrecen los RAW; en el teléfono se conserva la galería', () => {
    pointer(true)
    expect(fileAccept()).toMatch(/^image\/\*,.*\.cr3/)
    pointer(false)
    expect(fileAccept()).toBe('image/*')
  })
})
