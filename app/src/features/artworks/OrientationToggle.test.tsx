// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, it } from 'vitest'
import { fieldLabel } from '../history/changeEntry'
import { OrientationToggle } from './OrientationToggle'

it('la orientación se lee «Sin revisar» hasta que se determina, y se puede deshacer (RF-228)', async () => {
  function Formulario() {
    const [determined, setDetermined] = useState(false)
    return <OrientationToggle determined={determined} onChange={setDetermined} />
  }
  render(<Formulario />)
  const user = userEvent.setup()
  expect(screen.getByText('Sin revisar')).toBeTruthy()
  await user.click(screen.getByText('Orientación'))
  expect(screen.getByText('Determinada')).toBeTruthy()
  await user.click(screen.getByText('Orientación'))
  expect(screen.getByText('Sin revisar')).toBeTruthy()
})

it('el historial la nombra en español (RF-1503)', () => {
  expect(fieldLabel('orientation_determined')).toBe('si la orientación está determinada')
})
