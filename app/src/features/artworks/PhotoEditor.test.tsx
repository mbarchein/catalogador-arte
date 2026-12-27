// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EdgeSuggestion } from '../../lib/edgeDetection'
import { NO_EDIT } from '../../lib/imageEdits'
import { PhotoEditor } from './PhotoEditor'

/** La búsqueda del borde, colgada hasta que el test la suelta. */
let responder: (s: EdgeSuggestion | null) => void
vi.mock('../../lib/imageEdges', () => ({
  suggestArtworkCrop: vi.fn(() => new Promise((resolve) => (responder = resolve))),
}))
vi.mock('../../lib/imagePixels', async (original) => ({
  ...(await original<object>()),
  readAnalysisPixels: async () => null,
}))

const onApply = vi.fn()
const onCancel = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  // jsdom no maqueta: sin medidas, el editor sigue «cargando la fotografía».
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(360)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(480)
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(1200)
  vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(1600)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  URL.createObjectURL = () => 'blob:foto'
  URL.revokeObjectURL = () => {}
})
afterEach(() => vi.restoreAllMocks())

async function buscar() {
  render(
    <PhotoEditor
      source={new Blob(['x'], { type: 'image/jpeg' })}
      initialEdit={NO_EDIT}
      title="AR-0001"
      canRestoreOriginal
      shotType="GENERAL"
      onApply={onApply}
      onCancel={onCancel}
    />,
  )
  fireEvent.load(await screen.findByAltText('Fotografía AR-0001'))
  const varita = await screen.findByRole<HTMLButtonElement>('button', { name: 'Sugerir recorte' })
  await waitFor(() => expect(varita.disabled).toBe(false))
  const antes = responder
  fireEvent.click(varita)
  await screen.findByRole('button', { name: 'Cancelar la búsqueda del borde' })
  await waitFor(() => expect(responder).not.toBe(antes))
}

const bloqueado = (name: string) =>
  screen.getByRole('button', { name, hidden: true }).closest('[inert]') !== null
const MANDOS = ['Rotar a la izquierda', 'Rectángulo', 'Ajuste de color', 'Cancelar', 'Aplicar']

const SUGERENCIA = {
  outer: { box: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 }, corners: null },
  inner: null,
} as unknown as EdgeSuggestion

describe('mientras la varita busca el borde (RF-410)', () => {
  it('el resto de mandos se bloquea, y se libera al terminar', async () => {
    await buscar()
    expect(MANDOS.filter((m) => !bloqueado(m))).toEqual([])
    await act(async () => responder(SUGERENCIA))
    await screen.findByText(/^Recorte sugerido/)
    expect(MANDOS.filter(bloqueado)).toEqual([])
  })

  it('tocar el icono cancela, y la respuesta que llega tarde no mueve nada', async () => {
    await buscar()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar la búsqueda del borde' }))
    await screen.findByRole('button', { name: 'Sugerir recorte' })
    expect(MANDOS.filter(bloqueado)).toEqual([])
    await act(async () => {
      responder(SUGERENCIA)
      await new Promise((resolve) => setTimeout(resolve, 120))
    })
    expect(screen.queryByText(/^Recorte sugerido/)).toBeNull()
    expect(screen.getByText(/^Sin recorte/)).toBeTruthy()
  })

  it('Escape cancela la búsqueda y no cierra el editor', async () => {
    await buscar()
    fireEvent.keyDown(window, { key: 'Escape' })
    await screen.findByRole('button', { name: 'Sugerir recorte' })
    expect(onCancel).not.toHaveBeenCalled()
  })
})
