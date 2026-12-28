import { framingColumns, hasFrame, hasNoFrame } from '../../lib/framing'
import { BLANK_FRAMING } from '../../lib/panels'
import type { ArtworkPanel, PanelFraming } from '../../lib/types'
import { backColumns } from './BackVerification'

/** A panel while it is being edited (RF-226): the measures are still text. */
export interface PanelDraft extends PanelFraming {
  id: string
  height: string
  width: string
  /** With its own frame on (RF-227). */
  framedHeight: string
  framedWidth: string
  notes: string
}

/**
 * Not `crypto.randomUUID()`, which does not exist outside a secure context, and that is how
 * the phone opens the local stack (see `images.ts`).
 */
function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6]! & 0x0f) | 0x40
  b[8] = (b[8]! & 0x3f) | 0x80
  const hex = Array.from(b, (n) => n.toString(16).padStart(2, '0')).join('')
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
}

export function blankPanel(): PanelDraft {
  return { id: newId(), height: '', width: '', framedHeight: '', framedWidth: '', notes: '', ...BLANK_FRAMING }
}

/** The framing fields and nothing else, always in the same order. */
export function framingOf(source: PanelFraming): PanelFraming {
  return {
    framing_elements: source.framing_elements,
    framing_other: source.framing_other,
    framing_type: source.framing_type,
    frame_conservation_status: source.frame_conservation_status,
    frame_conservation_notes: source.frame_conservation_notes,
    back_verified: source.back_verified,
    back_notes: source.back_notes,
  }
}

const isBlankFraming = (source: PanelFraming) =>
  JSON.stringify(framingOf(source)) === JSON.stringify(BLANK_FRAMING)

export const measureText = (v: number | null) => (v === null ? '' : String(v).replace('.', ','))

export function panelDrafts(stored: readonly ArtworkPanel[]): PanelDraft[] {
  return stored.map((p) => ({
    id: p.id,
    height: measureText(p.height_cm),
    width: measureText(p.width_cm),
    framedHeight: measureText(p.framed_height_cm),
    framedWidth: measureText(p.framed_width_cm),
    notes: p.notes,
    ...framingOf(p),
  }))
}

/**
 * From one frame to one per panel: what was noted for the whole starts out in every panel
 * that has nothing of its own, so nothing already written is lost on the way.
 */
export function spreadFraming(shared: PanelFraming, panels: readonly PanelDraft[]): PanelDraft[] {
  return panels.map((p) => (isBlankFraming(p) ? { ...p, ...framingOf(shared) } : p))
}

/** And back: with nothing noted for the whole, the first panel's framing is the starting point. */
export function gatherFraming(shared: PanelFraming, panels: readonly PanelDraft[]): PanelFraming {
  const first = panels[0]
  return framingOf(isBlankFraming(shared) && first !== undefined ? first : shared)
}

/** «Sí» to the question of phase 1: every framed panel was taken apart. */
export function verifyBacks(panels: readonly PanelDraft[]): PanelDraft[] {
  return panels.map((p) => (hasFrame(p) ? { ...p, back_verified: true } : p))
}

/** Undefined when it is not a measure, which is not the same as not having it. */
export function parseMeasure(typed: string): number | null | undefined {
  const clean = typed.trim().replace(',', '.')
  if (clean === '') return null
  const value = Number(clean)
  return Number.isFinite(value) && value > 0 ? value : undefined
}

/** What is stored, or the sentence saying what to correct. */
export function planPanels(
  drafts: readonly PanelDraft[],
  separately: boolean,
): { panels: ArtworkPanel[] } | { message: string } {
  const panels: ArtworkPanel[] = []
  for (const [index, draft] of drafts.entries()) {
    const height = parseMeasure(draft.height)
    const width = parseMeasure(draft.width)
    const framed = separately && !hasNoFrame(draft)
    const framedHeight = framed ? parseMeasure(draft.framedHeight) : null
    const framedWidth = framed ? parseMeasure(draft.framedWidth) : null
    if (
      height === undefined ||
      width === undefined ||
      framedHeight === undefined ||
      framedWidth === undefined
    ) {
      return { message: `Revisa las medidas del panel ${index + 1}. Escríbelas como 50 o 50,5.` }
    }
    panels.push({
      id: draft.id,
      height_cm: height,
      width_cm: width,
      framed_height_cm: framedHeight,
      framed_width_cm: framedWidth,
      notes: draft.notes.trim(),
      ...(separately
        ? {
            ...framingColumns(draft),
            frame_conservation_status: draft.frame_conservation_status,
            frame_conservation_notes: draft.frame_conservation_notes.trim(),
            ...backColumns(draft),
          }
        : BLANK_FRAMING),
    })
  }
  return { panels }
}

export function panelsChanged(
  current: readonly PanelDraft[],
  stored: readonly ArtworkPanel[],
  separately: boolean,
): boolean {
  const key = (drafts: readonly PanelDraft[]) =>
    JSON.stringify(
      drafts.map((d) => [
        d.id,
        d.height.trim(),
        d.width.trim(),
        d.notes.trim(),
        separately ? [framingOf(d), d.framedHeight.trim(), d.framedWidth.trim()] : null,
      ]),
    )
  return key(current) !== key(panelDrafts(stored))
}
