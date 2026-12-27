// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { BrowserRouter, Link, Route, Routes, useMatch } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EditBar } from './EditBar'
import { Layout } from './Layout'
import { useEditExit } from './useEditExit'

vi.mock('./FooterMenu', async () => {
  const { Link: Enlace } = await import('react-router')
  return { FooterMenu: () => <Enlace to="/otra">Otra pestaña</Enlace> }
})

/**
 * Salir de una pantalla de edición (RF-314), con el enrutador y el historial de verdad: lo
 * que falla aquí es el orden entre los dos, y con un historial fingido no se vería.
 */
function Ficha() {
  const editing = useMatch('/ficha/edit') !== null
  const exit = useEditExit(editing, '/ficha')
  return editing ? (
    <Layout title="Editando AR-0007" back="/ficha" editing onBack={exit.cancel}>
      <Formulario exit={exit} />
    </Layout>
  ) : (
    <Layout title="AR-0007">
      <p>Leyendo</p>
      <Link to="/ficha/edit">Editar</Link>
    </Layout>
  )
}

const guardar = vi.fn()

function Formulario({ exit }: { exit: ReturnType<typeof useEditExit> }) {
  const [texto, setTexto] = useState('')
  const { setChanges } = exit
  useEffect(() => setChanges(texto === '' ? 0 : 1), [texto, setChanges])
  return (
    <>
      <input aria-label="Campo" value={texto} onChange={(e) => setTexto(e.target.value)} />
      <EditBar
        exit={exit}
        saving={false}
        onSave={() => {
          guardar()
          exit.finish()
        }}
      />
    </>
  )
}

async function editar(texto = '') {
  window.history.pushState(null, '', '/ficha')
  render(
    <BrowserRouter>
      <Routes>
        <Route path="/ficha" element={<Ficha />} />
        <Route path="/ficha/edit" element={<Ficha />} />
        <Route path="/otra" element={<p>Otra pantalla</p>} />
      </Routes>
    </BrowserRouter>,
  )
  fireEvent.click(screen.getByRole('link', { name: 'Editar' }))
  await screen.findByLabelText('Campo')
  if (texto !== '') fireEvent.change(screen.getByLabelText('Campo'), { target: { value: texto } })
}

const boton = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const leyendo = () => screen.findByText('Leyendo')
const atras = () => act(async () => window.history.back())

beforeEach(() => guardar.mockClear())

describe('el modo edición (RF-314)', () => {
  it('sin cambios lo dice, no deja guardar y sale sin preguntar', async () => {
    await editar()
    expect(screen.getByText('Editando AR-0007')).toBeTruthy()
    expect(screen.getByText('Sin cambios')).toBeTruthy()
    expect(boton('Guardar').disabled).toBe(true)
    fireEvent.click(boton('Cancelar'))
    await leyendo()
    expect(window.location.pathname).toBe('/ficha')
  })

  it.each([
    ['«Cancelar»', () => fireEvent.click(boton('Cancelar'))],
    ['la flecha de la cabecera', () => fireEvent.click(boton('Volver'))],
    ['el «atrás» del teléfono', atras],
  ])('con cambios, %s pregunta, y seguir editando conserva lo escrito', async (_, salir) => {
    await editar('óleo')
    expect(screen.getByText('1 cambio sin guardar')).toBeTruthy()
    await salir()
    fireEvent.click(await screen.findByRole('button', { name: 'Seguir editando' }))
    expect(screen.getByLabelText<HTMLInputElement>('Campo').value).toBe('óleo')
    expect(window.location.pathname).toBe('/ficha/edit')

    await salir()
    fireEvent.click(await screen.findByRole('button', { name: 'Salir sin guardar' }))
    await leyendo()
    expect(window.location.pathname).toBe('/ficha')
  })

  it('un segundo «atrás» sobre la pregunta la retira y no sale', async () => {
    await editar('óleo')
    await atras()
    await screen.findByRole('button', { name: 'Salir sin guardar' })
    // The entry is given back one task later.
    await waitFor(() => expect(window.history.state?.modalKey).toBeTruthy())
    await atras()
    await waitFor(() => expect(boton('Guardar').disabled).toBe(false))
    expect(window.location.pathname).toBe('/ficha/edit')
  })

  it('una pestaña del menú también pregunta, y al salir lleva a donde se iba', async () => {
    await editar('óleo')
    fireEvent.click(screen.getByRole('link', { name: 'Otra pestaña' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Salir sin guardar' }))
    await screen.findByText('Otra pantalla')
  })

  it('un teléfono que tarda en retroceder no devuelve al formulario', async () => {
    await editar('óleo')
    const back = window.history.back.bind(window.history)
    const lento = vi.spyOn(window.history, 'back').mockImplementation(() => {
      window.setTimeout(back, 600)
    })
    try {
      fireEvent.click(boton('Cancelar'))
      fireEvent.click(await screen.findByRole('button', { name: 'Salir sin guardar' }))
      await act(() => new Promise((resolve) => window.setTimeout(resolve, 1000)))
      await leyendo()
      expect(window.location.pathname).toBe('/ficha')
    } finally {
      lento.mockRestore()
    }
  })

  it('guardar sale sin preguntar, y «atrás» no devuelve al formulario', async () => {
    await editar('óleo')
    fireEvent.click(boton('Guardar'))
    await leyendo()
    expect(guardar).toHaveBeenCalledOnce()
    await atras()
    await waitFor(() => expect(window.location.pathname).toBe('/ficha'))
    expect(screen.queryByLabelText('Campo')).toBeNull()
  })
})
