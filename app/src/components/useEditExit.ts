import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useCloseOnBack } from './useCloseOnBack'
import { useUnloadGuard } from './useUnloadGuard'

/** What the edit bar needs in order to say what is pending and to ask before losing it. */
export interface EditExit {
  /** How many fields differ from what is stored. */
  changes: number
  setChanges: (changes: number) => void
  /** The question «¿Salir sin guardar?» is on screen. */
  asking: boolean
  /** «Cancelar» and the header's arrow: back to the record, asking if something is pending. */
  cancel: () => void
  /** «Salir sin guardar»: goes wherever the user was going when the question came up. */
  discard: () => void
  /** «Seguir editando». */
  stay: () => void
  /** After saving: back to the record without asking. */
  finish: () => void
}

/**
 * The single way out of an edit screen, record or exhibition (RF-314).
 *
 * There are four exits —«Cancelar», the header's arrow, the phone's back button and any
 * link of the page, the bottom menu included— and all of them come through here, because
 * the one left out would be the one that loses the work. `useUnloadGuard` adds the reload.
 *
 * The router is a `BrowserRouter`, which cannot block a navigation. So the back button is
 * caught as the sheets do it, with `useCloseOnBack`: the screen holds one history entry
 * while it is being edited, and refusing to close gives it back. It is held from the start
 * and not from the first change, so that it always lies below any sheet opened on top.
 *
 * @param active The edit form is on screen.
 * @param record Where the record is read.
 */
export function useEditExit(active: boolean, record: string): EditExit {
  const navigate = useNavigate()
  const [changes, setChanges] = useState(0)
  /** Where the user was going when the question came up. Null: nothing is being asked. */
  const [pending, setPending] = useState<{ go: () => void } | null>(null)
  const [leaving, setLeaving] = useState(false)

  // The same component paints the record and its form, so the state outlives an edit.
  useEffect(() => {
    if (active) return
    setChanges(0)
    setPending(null)
    setLeaving(false)
  }, [active])

  const toRecord = useCallback(() => navigate(record, { replace: true }), [navigate, record])

  /** Gives the history entry back, and only then goes: otherwise it would stay buried. */
  const leave = useCallback((go: () => void) => {
    let gone = false
    const once = () => {
      if (gone) return
      gone = true
      window.removeEventListener('popstate', once)
      go()
    }
    // Read before leaving: only the entry on top is given back, so without it no pop comes.
    const held = typeof window.history.state?.modalKey === 'string'
    setPending(null)
    setLeaving(true)
    if (!held) {
      once()
      return
    }
    window.addEventListener('popstate', once)
    // A last resort, and long on purpose: going before a slow phone has popped the entry
    // makes that late pop land back on the form.
    window.setTimeout(once, 3000)
  }, [])

  const request = useCallback(
    (go: () => void) => {
      if (changes > 0) setPending({ go })
      else leave(go)
    },
    [changes, leave],
  )

  useCloseOnBack(() => {
    // With the question up, back means «no»: it withdraws it and keeps editing.
    if (pending !== null) setPending(null)
    else if (changes > 0) setPending({ go: toRecord })
    else {
      // This back has already consumed the entry.
      setLeaving(true)
      toRecord()
    }
  }, active && !leaving)

  useUnloadGuard(active && !leaving && changes > 0)

  // The links, caught before the router sees them.
  const requestRef = useRef(request)
  requestRef.current = request
  useEffect(() => {
    if (!active || leaving) return
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!link || link.hasAttribute('download')) return
      if ((link.target !== '' && link.target !== '_self') || link.origin !== window.location.origin) return
      event.preventDefault()
      event.stopPropagation()
      const to = link.pathname + link.search + link.hash
      requestRef.current(() => navigate(to))
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [active, leaving, navigate])

  return {
    changes,
    setChanges,
    asking: pending !== null,
    cancel: () => request(toRecord),
    discard: () => pending !== null && leave(pending.go),
    stay: () => setPending(null),
    finish: () => leave(toRecord),
  }
}
