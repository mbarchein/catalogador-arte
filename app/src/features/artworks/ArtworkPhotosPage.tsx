import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { Layout } from '../../components/Layout'
import { supabase } from '../../lib/supabase'
import { photoSourceHint, photoSourceLabel } from './photoSource'
import {
  draftSourceText,
  pendingDataNotice,
  photoDataColumns,
  photoDataDirty,
  photoDataDraft,
  withSourceText,
  PHOTO_SECTIONS,
  type PhotoDataDraft,
} from './photoData'
import {
  CORRECTED_NOT_GENERATED,
  RAW_NOT_EDITABLE,
  uploadShot,
  workingPhotograph,
  type CorrectedCopyResult,
} from '../../lib/images'
import { isRawName } from '../../lib/raw'
import {
  colorAvailability,
  composeEdits,
  editSummary,
  editToColumns,
  isNoEdit,
  sameEdit,
  NO_EDIT,
  type CropSource,
  type NormalizedPhotoEdit,
  type PhotoEdit,
} from '../../lib/imageEdits'
import { editSource, renderCorrectedCopy, savePhotoEdit } from '../../lib/imageRender'
import {
  pendingUploadNotice,
  pendingUploadText,
  preparingCopyText,
  uploadFailureText,
  uploadPercent,
  uploadStatusText,
} from './uploadProgress'
import {
  PHOTO_PROVENANCE_LABEL,
  SHOT_TYPE_LABEL,
  type ArtworkPanel,
  type ShotTypeValue,
} from '../../lib/types'
import { displayDate } from '../../lib/dates'
import { useEditingAccess } from '../../auth/AuthContext'
import {
  ActionBar,
  BottomSheet,
  Chips,
  CropIcon,
  InfoNote,
  LoadingNotice,
  MoveAfterIcon,
  MoveBeforeIcon,
  ProgressRing,
  StarIcon,
  Toast,
  TrashIcon,
} from '../../components/ui'
import { ringLabel } from '../../lib/progressRing'
import {
  canMove,
  mainButtonState,
  photoStatusText,
  MAIN_AUTO_NOTE,
  MOVE_AFTER_LABEL,
  MOVE_BEFORE_LABEL,
  REMOVE_CANCEL_LABEL,
  REMOVE_CONFIRM_LABEL,
  REMOVE_CONSEQUENCE,
  REMOVE_LABEL,
  REMOVE_QUESTION,
  REMOVE_TITLE,
} from './photoOverlay'
import {
  photoStage,
  WORK_DOWNLOADING_MASTER,
  WORK_OPENING_COPY,
  WORK_SAVING_TRACE,
  WORK_UPLOADING,
  type PhotoWork,
} from './photoWork'
import type { UploadProgressEvent } from '../../lib/signedUpload'
import { moveItem } from '../../lib/reorder'
import { useAutoClear } from '../../components/useAutoClear'
import { useUnloadGuard } from '../../components/useUnloadGuard'
import { rememberBatchColor } from './batch'
import { PhotoPicker, type QueuedShot } from './PhotoPicker'
import { useArtworkImages, type ImageRow } from './artworkImages'
import { useArtwork } from './useArtworks'
import {
  PHOTO_DETAIL_COLUMNS,
  PHOTO_PROVENANCES,
  correctedStateText,
  generalColorOf,
  photoEdit,
  provenanceOf,
  traceOnlyChange,
  type PhotoDetailRow,
} from './photoDetails'
import { PhotoCarousel } from './PhotoCarousel'
import { photoDateWhisper } from './PhotoDataPanel'
import { PhotoEditor } from './PhotoEditor'
import { ReorderableThumbnails } from './ReorderableThumbnails'
import { usePhotoDetails } from './usePhotoDetails'

/**
 * The colour, the provenance and the state of the corrected copy of ONE photograph,
 * read again at the moment of opening the editor.
 *
 * Not taken from the list already on screen, and that is the difference between a
 * detail and a defect: `savePhotoEdit` writes the whole transformation, so it writes
 * the fourteen colour columns too. Opening the editor on a row whose colour was never
 * read means saving the identity over an adjustment somebody made — a silent
 * destruction of work that the photograph would show and the row would deny. One row
 * of short columns, next to a master download of several megabytes.
 */
async function fetchPhotoDetail(imageId: string): Promise<PhotoDetailRow | null> {
  const { data, error } = await supabase
    .from('images')
    .select(PHOTO_DETAIL_COLUMNS)
    .eq('image_id', imageId)
    .maybeSingle()
  if (error || !data) return null
  const row = data as unknown as PhotoDetailRow
  return { ...row, provenance: provenanceOf(row.provenance) }
}

/**
 * Photo management of a record, on its own route (/artwork/:id/photos): the
 * record view stays a view, and everything that changes the photos — adding
 * with a shot type, retyping, choosing the main one, retiring — lives here.
 * Every action applies immediately, with no save-and-cancel: each one touches
 * only the images table and is reversible by another tap (except retiring,
 * which asks twice). That is why this is not part of the edit form: a
 * "Cancelar" that cannot undo would promise what it cannot keep.
 */
/** What the icon over the photograph does, written once. */
const EDIT_ACTION = 'Girar, recortar y color'

export function ArtworkPhotosPage() {
  const { id, imageId } = useParams<{ id: string; imageId?: string }>()
  const navigate = useNavigate()
  const access = useEditingAccess()
  const catalogId = id ?? ''
  const { images, thumbUrls, mainId, manuallyChosen, loading, reload } =
    useArtworkImages(catalogId)
  const { details, detailsFailed } = usePhotoDetails(catalogId, images, loading)
  // Only for its panels: which one each photograph shows (RF-226).
  const panels = useArtwork(catalogId).artwork?.panels ?? []

  /**
   * Which photograph has its panel open lives in the ROUTE, not in local state
   * (`/artwork/TS-0005/photos/TS-0005_v2`): it survives a reload, it can be sent as
   * a link, and the phone's back button closes the panel instead of leaving the
   * screen. The same reason the record's edit mode is a route — see App.tsx.
   */
  const selectedId = imageId ?? null

  /**
   * Opens a photograph's panel, or closes it with null.
   *
   * Always `replace`, never push. The first version pushed when nothing was open, to
   * make «atrás» close the panel — and that branch is unreachable: the effect below
   * opens a photograph as soon as the rows arrive, so «nothing open» only exists in
   * an artwork with no photographs at all. Verified in the browser: «atrás» from the
   * screen goes to the record, which is what it did before this was a route.
   *
   * What `replace` does buy is the thing that would be felt: tapping through
   * thumbnails does not pile a history entry each, so «atrás» does not walk every
   * photograph looked at before leaving. It is the same reason the list's filters
   * replace instead of pushing.
   */
  const openPhoto = useCallback(
    (next: string | null) => {
      const base = `/artwork/${catalogId}/photos`
      navigate(next ? `${base}/${next}` : base, { replace: true })
    },
    [catalogId, navigate],
  )
  // Order being dragged, before the database confirms it. null means "what the
  // database says": there is one order and one owner, so a dropped thumbnail
  // never fights the order arriving from a reload or from Realtime.
  const [draggedOrder, setDraggedOrder] = useState<string[] | null>(null)
  const [staged, setStaged] = useState<QueuedShot[]>([])
  const [uploading, setUploading] = useState<string | null>(null)
  /**
   * Why the last upload failed, kept apart from the page's `error` so it can be shown
   * IN THE FOOTER BAR, next to the button that was pressed.
   *
   * The page's error lives at the end of the photographs section, which after adding
   * four shots is a long way down: pressing «Subir» and having the reason appear off
   * screen is how «la conexión se ha cortado» turns into «no ha pasado nada».
   */
  const [uploadError, setUploadError] = useState<string | null>(null)
  /** What the reframing is doing right now, so the screen is never half done. */
  const [working, setWorking] = useState<PhotoWork | null>(null)
  // How far `working`'s file has travelled, or null when it is unknown.
  const [transfer, setTransfer] = useState<UploadProgressEvent | null>(null)
  // Null while the total is unknown: then the ring spins instead of lying. And 100 % is not
  // shown either: see `photoStage`, which is where the why lives.
  const stage = photoStage(
    working,
    transfer === null ? null : uploadPercent(transfer.loaded, transfer.total),
  )
  const percent = stage.percent
  const [saving, setSaving] = useState(false)
  /**
   * The confirmation of the last thing done, which leaves on its own.
   *
   * The error alongside does NOT leave: it asks for something to be done, and one that disappears before
   * it is decided what forces the action to be repeated to read again why it failed.
   */
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmRemoval, setConfirmRemoval] = useState<string | null>(null)
  /**
   * Photo being reframed. `source` is the image the editor works on and `baked`
   * is the framing that image ALREADY shows: no framing when it is the master,
   * the stored one when the master could not be downloaded and the consultation
   * copy is used instead — the copy carries it in its pixels.
   *
   * `stored` and `detail` are the row as it was read when the editor opened, and they
   * are kept instead of looked up again on save: what the save compares against and
   * writes has to be the state the cataloger was shown, not one that changed underneath
   * while the panel was open. `fromMaster` is that same fact stated for
   * `savePhotoEdit`, which needs it to decide whether a full-resolution copy can be
   * built at all (RF-420) — and it was already being carried, disguised as
   * `note === null`.
   */
  const [editing, setEditing] = useState<{
    row: ImageRow
    detail: PhotoDetailRow
    source: Blob
    fromMaster: boolean
    stored: NormalizedPhotoEdit
    baked: PhotoEdit
    initial: PhotoEdit
    note: string | null
  } | null>(null)


  // The selection starts on the main image and follows removals; it never
  // jumps on its own while the cataloger is working.
  useEffect(() => {
    if (loading) return
    const known = selectedId !== null && images.some((r) => r.image_id === selectedId)
    if (known) return
    // Nothing open, or the address names a photograph this artwork does not have —
    // a link shared before it was retired, or one typed by hand. It is corrected
    // with `replace` so «atrás» does not walk through the wrong address, and it
    // waits for the rows: correcting while they are still loading would throw away
    // a perfectly good link.
    const fallback = mainId ?? images[0]?.image_id ?? null
    if (fallback === selectedId) return
    navigate(fallback ? `/artwork/${catalogId}/photos/${fallback}` : `/artwork/${catalogId}/photos`, {
      replace: true,
    })
  }, [loading, images, mainId, selectedId, catalogId, navigate])

  /**
   * The photos in the order on screen. While a thumbnail is being dragged that
   * is the provisional order; a photo the drag knows nothing about (someone
   * else just added one) goes last instead of disappearing.
   */
  const ordered = useMemo(() => {
    if (!draggedOrder) return images
    const byId = new Map(images.map((i) => [i.image_id, i]))
    const known = draggedOrder.flatMap((id) => {
      const row = byId.get(id)
      return row ? [row] : []
    })
    const rest = images.filter((i) => !draggedOrder.includes(i.image_id))
    return [...known, ...rest]
  }, [images, draggedOrder])

  const selected = ordered.find((r) => r.image_id === selectedId)
  const selectedDetail = selectedId ? details[selectedId] : undefined
  // The framing and the colour read together, which is the only way they mean anything:
  // the summary of a photograph with a correction and no colour column read would
  // announce «sin ajuste de color» over a photograph that plainly shows one.
  const selectedEdit = photoEdit(selected, selectedDetail)
  // Its place in the order starting at 1, which is how the controls count it and how it is
  // read under the photograph. Zero when none is open.
  const position = selected ? ordered.findIndex((i) => i.image_id === selected.image_id) + 1 : 0
  const mainState = mainButtonState(
    selected?.image_id === mainId && mainId !== null,
    manuallyChosen,
  )
  const status = selected
    ? photoStatusText({
        isMain: selected.image_id === mainId,
        manuallyChosen,
        position,
        total: ordered.length,
      })
    : ''

  /**
   * The open shot's data as it is stored, and the draft being
   * written over it.
   *
   * The draft lives HERE and not inside the form because «Guardar» and «Deshacer» have
   * gone to the footer bar, which belongs to the page: the same reason why the record's
   * form does not save itself either.
   */
  const savedData: PhotoDataDraft | null = selected
    ? photoDataDraft({
        shot_type: selected.shot_type,
        panel_id: selected.panel_id,
        provenance: selectedDetail?.provenance ?? 'OWN',
        photo_credit: selectedDetail?.photo_credit ?? '',
        provenance_source: selectedDetail?.provenance_source ?? '',
      })
    : null
  // The identity of what is stored as text, to be able to compare by value: `savedData`
  // is a new object on every paint and in an effect's dependencies it would be a
  // loop.
  const savedKey = savedData === null ? '' : JSON.stringify(savedData)
  const [dataDraft, setDataDraft] = useState<PhotoDataDraft | null>(savedData)
  // What is stored, reachable from inside the effect without being in its dependencies.
  const savedRef = useRef(savedData)
  savedRef.current = savedData
  useEffect(() => {
    // It is reset on moving to another shot —one's draft is not the other's— and
    // also when what is stored changes, which are two moments: on finishing
    // saving, and when the photograph's detail arrives from the base a few
    // milliseconds after opening the panel. Without the second, the draft was left
    // with the default provenance and the screen announced unsaved changes
    // nobody had made.
    setDataDraft(savedRef.current)
  }, [selectedId, savedKey])
  const dataDirty =
    dataDraft !== null && savedData !== null && photoDataDirty(dataDraft, savedData)

  /**
   * An accidental reload here takes real work away (RNF-106).
   *
   * With an upload under way, what was sent and the seconds spent generating the full-size copy are
   * lost. And with staged photographs THE PHOTOGRAPHS are lost: unlike
   * the capture screen, which notes its queue down on the phone, here they are
   * only in memory — they were chosen from the roll or taken with the camera, they were given
   * their kind of shot and perhaps cropped, and none of that is left.
   *
   * And since the shot's data has its own «Guardar», what was written and not
   * saved is lost too: they are four fields, but one of them is where
   * somebody else's photograph came from, which is not worked out again in a minute.
   */
  useUnloadGuard(uploading !== null || staged.length > 0 || dataDirty)
  useAutoClear(notice, () => setNotice(null))

  function discardStaged() {
    staged.forEach((s) => URL.revokeObjectURL(s.prepared.preview))
    setStaged([])
    setUploadError(null)
  }

  async function uploadStaged() {
    setError(null)
    setUploadError(null)
    setNotice(null)
    const queue = staged
    const failed: QueuedShot[] = []
    const pending: string[] = []
    let done = 0
    // The last thing the counter said, so a failure can be written down and not merely
    // watched: «se quedó en el original, 2,1 MB de 3,6 MB» is a different report from the
    // same sentence with no numbers in it, and it is the difference between a bad
    // connection and something that stops at the same byte every time.
    let at: Parameters<typeof uploadFailureText>[0]['at']
    const startedAt = Date.now()
    for (let i = 0; i < queue.length; i += 1) {
      const shot = queue[i]
      if (!shot) continue
      try {
        // The full-resolution copy is built HERE and not later, because here the master is
        // still in memory: RF-420 with no download. One shot at a time, which keeps the
        // peak at one master and not at the whole queue — this is a file the size of the
        // master, and a phone holding four of them at once is a phone that reloads.
        //
        // Announced with its own message because on a 9248 px master it is twelve seconds
        // of a screen that would otherwise claim to be uploading. `isNoEdit` here decides
        // only the WORDING; whether there is a copy at all is the generator's call.
        const position = { index: i + 1, count: queue.length }
        setUploading(
          isNoEdit(shot.prepared.edit)
            ? uploadStatusText(position)
            : preparingCopyText(position.index, position.count),
        )
        const correctedCopy = await correctedCopyOf(shot)
        setUploading(uploadStatusText(position))
        // Never marked as index: which one represents the artwork is decided
        // separately, and adding a photo should not change the cover without
        // anyone asking.
        const result = await uploadShot(catalogId, shot.prepared, {
          shotType: shot.shotType,
          isIndex: false,
          cropSource: shot.prepared.cropSource,
          // Chosen in the staging panel and persisted with the queue, so a reload while
          // the camera was in the foreground does not turn a reproduction into own work.
          provenance: shot.prepared.provenance,
          correctedCopy,
          // The bytes as they go out (RNF-106). Straight to state: these arrive a few
          // times a second at most — the browser throttles `upload.onprogress` — so
          // there is nothing here worth debouncing.
          onProgress: (step, event, attempt) => {
            at = { step, loaded: event.loaded, total: event.total, attempt }
            setUploading(uploadStatusText({ ...position, step, ...event, attempt }))
          },
        })
        if (result.correctedPending) pending.push(result.correctedPending)
        URL.revokeObjectURL(shot.prepared.preview)
        done += 1
      } catch (e) {
        failed.push({
          ...shot,
          status: 'error',
          error: e instanceof Error ? e.message : String(e),
        })
      }
    }
    // Failed shots stay staged with their type chosen, ready to retry.
    setStaged(failed)
    setUploading(null)
    await reload()
    if (failed.length > 0) {
      setUploadError(
        uploadFailureText({
          failed: failed.length,
          total: queue.length,
          message: failed[0]?.error ?? '',
          at,
          seconds: (Date.now() - startedAt) / 1000,
        }),
      )
    } else {
      // What is missing is said with the photographs that were added, and not instead of
      // them: the shot IS registered and its correction IS stored; what is pending is a
      // file for a print shop, and staying quiet about it is what ADR-010 refuses.
      const missing =
        pending.length > 0
          ? ` ${pending.length === 1 ? 'Una' : pending.length} sin copia a resolución completa: ${pending[0]}`
          : ''
      setNotice(
        (done === 1 ? 'Fotografía añadida.' : `${done} fotografías añadidas.`) + missing,
      )
    }
  }

  /**
   * The full-resolution corrected copy of a shot about to be uploaded (RF-420).
   *
   * It never throws and never takes the upload down with it: a master that will not
   * decode, or a canvas ceiling this phone cannot reach, leaves the copy pending — which
   * is a row that says «hace falta y falta» and a queue a computer empties later
   * (RF-421). Losing the photograph over the fourth level would be the wrong trade by a
   * wide margin, and a shot with no correction answers «no hace falta» without decoding
   * anything.
   */
  async function correctedCopyOf(shot: QueuedShot): Promise<CorrectedCopyResult> {
    try {
      return await renderCorrectedCopy(workingPhotograph(shot.prepared), shot.prepared.edit)
    } catch {
      return { status: 'PENDING', reason: CORRECTED_NOT_GENERATED }
    }
  }

  /**
   * The shot's data, stored all at once and only on pressing (RF-417).
   *
   * They used to be three separate writes —the chips on being touched and the text on leaving
   * the field— and that last one is half invisible on a phone. Now it is a form:
   * nothing is written until it is pressed, and the screen says whether anything is pending.
   */
  async function savePhotoData(imageId: string, draft: PhotoDataDraft) {
    setSaving(true)
    setError(null)
    setNotice(null)
    const { error } = await supabase
      .from('images')
      .update(photoDataColumns(draft))
      .eq('image_id', imageId)
    if (error) {
      setError(error.message)
    } else {
      await reload()
      setNotice('Datos de la toma guardados.')
    }
    setSaving(false)
  }

  /**
   * Persists the arranged order (RF-401). The database validates that the list
   * is exactly the artwork's active photos, so a stale client — someone else
   * added or retired one meanwhile — gets a readable error instead of half an
   * order; reloading then shows the real one.
   */
  async function saveOrder(imageIds: string[]) {
    setSaving(true)
    setError(null)
    setNotice(null)
    const { error } = await supabase.rpc('reorder_images', {
      p_catalog_id: catalogId,
      p_image_ids: imageIds,
    })
    if (error) {
      setError(error.message)
    } else {
      setNotice('Orden de las fotografías actualizado.')
    }
    // Whatever happened, the database has the last word: the reload brings the
    // real order and the provisional one is dropped — after a failure that
    // means snapping back to the truth instead of showing a lie.
    await reload()
    setDraggedOrder(null)
    setSaving(false)
  }

  /** Moves the selected photo one place, for whoever does not drag. */
  async function moveSelected(delta: number) {
    if (!selectedId) return
    const current = ordered.map((i) => i.image_id)
    const from = current.indexOf(selectedId)
    if (from < 0) return
    await saveOrder(moveItem(current, from, from + delta))
  }

  async function useAsMain(imageId: string) {
    setSaving(true)
    setError(null)
    setNotice(null)
    const { error } = await supabase.rpc('set_main_image', { p_image_id: imageId })
    if (error) {
      setError(error.message)
    } else {
      await reload()
      setNotice('Imagen principal actualizada.')
    }
    setSaving(false)
  }

  /**
   * Removing a photo is a logical deletion: the row is kept and the bucket
   * file is not deleted. A deleted master is unrecoverable, and for a
   * destroyed or missing artwork the photograph may be the only proof it
   * existed.
   */
  async function removePhoto(imageId: string) {
    setSaving(true)
    setError(null)
    setNotice(null)
    const { error } = await supabase
      .from('images')
      .update({ active: false })
      .eq('image_id', imageId)
    if (error) {
      setError(error.message)
    } else {
      const { main } = await reload()
      openPhoto(main)
      setNotice('Fotografía retirada. El archivo se conserva.')
    }
    setConfirmRemoval(null)
    setSaving(false)
  }

  /**
   * Opens the editor on a photo already uploaded.
   *
   * The source is the master, because cropping the consultation copy and
   * re-encoding it at the same size throws away resolution the archive already
   * has. It is a 2-8 MB download and it is announced; if it fails, the copy is
   * used and the editor says so instead of leaving the screen doing nothing.
   */
  async function openEditor(row: ImageRow) {
    setError(null)
    setNotice(null)
    setWorking(row.master_path ? WORK_DOWNLOADING_MASTER : WORK_OPENING_COPY)
    setTransfer(null)
    try {
      // The colour and the provenance first, and if they cannot be read the editor does
      // not open. Not caution: saving writes the fourteen colour columns from what was
      // read here, so opening without them would turn a crop into the deletion of an
      // adjustment nobody asked to remove.
      const detail = await fetchPhotoDetail(row.image_id)
      if (!detail) {
        setError(
          'No se han podido leer el color ni la procedencia, así que no se abre el editor: guardar sin ese dato borraría el ajuste. Inténtalo con mejor cobertura.',
        )
        return
      }
      // A RAW stored without a preview (RF-422): said before downloading its megabytes.
      if (isRawName(row.master_path) && detail.original_width === null) {
        setError(RAW_NOT_EDITABLE)
        return
      }
      const stored = photoEdit(row, detail)
      const source = await editSource(row, setTransfer)

      // A straightened photograph cannot be re-edited from the consultation copy.
      // That copy IS the straightened image, so there is no way to express a framing
      // over the master starting from it, and `composeEdits` refuses perspective for
      // exactly that reason — it would throw here. Saying so is better than the
      // error it would produce two taps later.
      if (!source.fromMaster && stored.corners) {
        setError(
          'Tiene la perspectiva corregida y no se ha podido descargar el máster: reencuadrarla ahora la deformaría. Inténtalo con mejor cobertura.',
        )
        return
      }

      setEditing({
        row,
        detail,
        source: source.blob,
        fromMaster: source.fromMaster,
        stored,
        baked: source.fromMaster ? NO_EDIT : stored,
        initial: source.fromMaster ? stored : NO_EDIT,
        note: source.fromMaster
          ? null
          : 'Sin máster: se parte de la copia. Puedes recortar, pero no ajustar el color.',
      })
    } catch (e) {
      setError(
        `No se ha podido abrir la fotografía para editarla: ${
          e instanceof Error ? e.message : String(e)
        }`,
      )
    } finally {
      setWorking(null)
      setTransfer(null)
    }
  }

  /**
   * Publishes the correction: the framing and the colour of the room's light. The new
   * copies go to NEW paths and the row is pointed at them: the paths of the bucket are
   * immutable because the service worker caches images by path, and overwriting one
   * would keep showing the old framing from the phone's cache. The superseded files
   * stay in the bucket — here nothing is ever really deleted — and the master is not
   * touched.
   *
   * `edit` comes measured over the image the editor worked on; what is stored is
   * the whole transformation from the master, colour included, absolute over it and
   * replacing whatever was there before (RF-414).
   */
  async function applyEdit(edit: PhotoEdit, cropSource: CropSource) {
    const current = editing
    setEditing(null)
    if (!current) return
    const stored = current.stored
    const absolute = composeEdits(current.baked, edit)
    if (sameEdit(absolute, stored)) {
      // Same pixels. Two different situations, and telling them apart is what keeps a
      // review from being lost: if the ROW changed —«se abrió el panel de color, se miró
      // la obra y se dejó como estaba», or the grey was sampled somewhere else— that
      // trace is written on its own, without touching a single file. `sameEdit`
      // deliberately ignores where the numbers came from, and `imageEdits.ts` exports
      // `editToColumns` for exactly this comparison.
      if (traceOnlyChange(absolute, stored)) {
        await saveEditTrace(current.row.image_id, absolute, cropSource)
        return
      }
      // Not rewriting for nothing: every rewrite leaves the previous copies
      // orphaned in the bucket.
      setNotice('El encuadre y el color no han cambiado: no se ha reescrito ninguna copia.')
      return
    }
    setWorking(WORK_UPLOADING)
    setTransfer(null)
    setError(null)
    setNotice(null)
    try {
      const result = await savePhotoEdit({
        catalogId,
        imageId: current.row.image_id,
        source: current.source,
        render: edit,
        store: absolute,
        cropSource,
        // What switches RF-420 on. Said explicitly and not deduced inside: from the
        // consultation copy a «full-resolution» copy would be a quietly reduced one,
        // which is what ADR-010 forbids, so whoever does not know says nothing and the
        // copy stays pending — recoverable from a computer (RF-421).
        sourceIsMaster: current.fromMaster,
        masterPath: current.row.master_path,
        onProgress: setTransfer,
      })
      // The light of the batch, remembered for the next photograph (RF-414). It is the
      // same room and the same afternoon whether the shot is already uploaded or still
      // waiting, so correcting one here also fills «El mismo color que la anterior» for
      // the ones being added above. Cleared by itself when the correction is undone.
      rememberBatchColor(absolute.color)
      // The reload brings the new paths; Realtime tells the record and the
      // listing, which also listen to the images table.
      await reload()
      // The print copy is announced only when there is something to say. Pending comes
      // with the generator's own reason — it says the size, that it is generated later
      // from a computer and that the master is intact — and «uploaded» says nothing,
      // because a file that is where it should be is not news.
      const pending =
        result.corrected.status === 'PENDING' ? ` ${result.corrected.reason}` : ''
      setNotice(
        `${editSummary(absolute) ?? 'Fotografía original restablecida'}. El máster de archivo se conserva intacto.${pending}`,
      )
    } catch (e) {
      setError(
        `No se ha podido guardar la corrección: ${
          e instanceof Error ? e.message : String(e)
        }. La fotografía sigue como estaba.`,
      )
    } finally {
      setWorking(null)
      setTransfer(null)
    }
  }

  /**
   * Writes the row when the pixels did not change but the trace did.
   *
   * No files are encoded and none are uploaded: what changed is where the grey was
   * measured, which preset the numbers came from, or the fact that the colour was
   * reviewed and left alone (`REVIEWED_UNCHANGED`) — which is the one thing that tells
   * «revisado» from «pendiente», and «sin revisar» no es «no». The geometry columns are
   * written along with them and land on the values they already had, because the edit is
   * the same one.
   */
  async function saveEditTrace(imageId: string, edit: PhotoEdit, cropSource: CropSource) {
    setWorking(WORK_SAVING_TRACE)
    setError(null)
    setNotice(null)
    const { error } = await supabase
      .from('images')
      .update({ ...editToColumns(edit), crop_source: cropSource })
      .eq('image_id', imageId)
    if (error) {
      setError(`No se ha podido anotar la revisión del color: ${error.message}`)
    } else {
      await reload()
      setNotice(
        'El color no cambia ningún píxel, así que no se ha reescrito ninguna copia: solo se ha ' +
          'anotado que esta fotografía ya se ha revisado.',
      )
    }
    setWorking(null)
  }

  // A reader reaching this URL falls back to the record view (RF-109) — but only
  // once the role is KNOWN. Deciding on the first render sent the cataloger back to
  // the record every time she reloaded this address, because the profile arrives
  // after the session. See useEditingAccess.
  if (access === 'loading') return <LoadingNotice />
  if (access === 'denied') {
    return <Navigate to={`/artwork/${catalogId}`} replace />
  }

  return (
    // The look of an edit form (RF-314), though here each action is saved as it is made and
    // there is nothing pending to ask about on the way out.
    <Layout title={`Editando fotos de ${catalogId}`} back={`/artwork/${catalogId}`} editing>
      {/* ── Adding, with the shot type chosen before uploading ── */}
      <section className="card mb-3">
        <h2 className="mb-2 font-medium">Añadir fotografías</h2>
        {uploading ? (
          <p role="status" className="text-sm text-stone-600">
            {uploading}
          </p>
        ) : (
          <PhotoPicker shots={staged} onChange={setStaged} disabled={saving} withIndex={false} />
        )}
      </section>

      {/* ── The photos already in the record ── */}
      <section className="card">
        <h2 className="mb-2 font-medium">
          {images.length === 0
            ? 'Fotografías de la ficha'
            : `${images.length} ${images.length === 1 ? 'fotografía' : 'fotografías'}`}
        </h2>

        {loading ? (
          <div className="aspect-[4/3] animate-pulse rounded-xl bg-stone-200" />
        ) : images.length === 0 ? (
          // RF-404: explicit placeholder, not an unexplained gap.
          <p className="text-sm text-stone-500">Sin fotografías registradas.</p>
        ) : (
          <>
            <ReorderableThumbnails
              images={ordered}
              thumbUrls={thumbUrls}
              mainId={mainId}
              selectedId={selectedId}
              onSelect={(imageId) => {
                openPhoto(imageId)
                setConfirmRemoval(null)
              }}
              onReorder={(from, to) => {
                // Shown at once and persisted right after: the provisional
                // order avoids the thumbnails jumping back while the database
                // answers.
                const next = moveItem(
                  ordered.map((i) => i.image_id),
                  from,
                  to,
                )
                setDraggedOrder(next)
                void saveOrder(next)
              }}
              disabled={saving}
            />

            {/* Same swipe carousel as the record view: flicking through the
                shots while retyping them is exactly the reviewing gesture. */}
            {/* El icono de editar va SOBRE la fotografía, no en el panel de datos:
                actúa sobre lo que se está mirando y no sobre «la seleccionada»,
                que es la ambigüedad que tenía en una lista con cuatro tomas. Fuera
                del carrusel y no dentro de cada diapositiva, para que se quede
                quieto mientras se pasa de una a otra. */}
            <div className="relative mt-3">
              <PhotoCarousel
                images={ordered}
                thumbUrls={thumbUrls}
                viewId={selectedId}
                onView={(imageId) => {
                  openPhoto(imageId)
                  setConfirmRemoval(null)
                }}
                catalogId={catalogId}
              />
              {/* Qué está pasando, encima de la propia imagen: el anillo dice CUÁNTO
                  queda pero no DE QUÉ, y quien pulsó el icono se queda mirando la
                  fotografía. Arriba a la izquierda, en la esquina opuesta al icono,
                  para no taparlo ni taparse con él. */}
              {stage.work !== null && (
                <p
                  className="absolute left-2 top-2 flex max-w-[85%] items-baseline gap-1.5
                             rounded-full bg-stone-900/70 px-3 py-1 text-2xs text-white shadow-lg
                             backdrop-blur"
                >
                  {/* El rótulo cede sitio; el porcentaje no. Con los dos en el mismo
                      texto, el recorte se comía justo el número, que es lo único que
                      se mira aquí. */}
                  <span className="min-w-0 truncate">{stage.work.short}</span>
                  {percent !== null && <span className="shrink-0 tabular-nums">{percent}%</span>}
                </p>
              )}

              {/* ── LOS CUATRO MANDOS, UNO POR ESQUINA ────────────────
                  Todos actúan sobre la toma que se está mirando, y por eso están
                  sobre ella. Cada uno en un sitio fijo, que es lo que permite ir
                  a por él sin buscarlo:

                    · arriba a la izquierda, el rótulo de lo que está pasando;
                    · arriba a la derecha, la portada;
                    · abajo a la izquierda, quitar —lo único que quita algo, y
                      lo más lejos posible del recortar, que es el de todos los
                      días—;
                    · abajo a la derecha, girar, recortar y color.

                  El orden va en los BORDES LATERALES a media altura, que es hacia
                  donde mueve. Y sus iconos no son galones: sobre una fotografía
                  que se pasa deslizando, un «‹» se lee como «foto anterior». */}
              {selected && (
                <>
                  <PhotoAction
                    corner="top-right"
                    label={mainState.label}
                    disabled={saving || mainState.disabled || working !== null}
                    onClick={() => void useAsMain(selected.image_id)}
                  >
                    <StarIcon className="h-5 w-5" filled={mainState.filled} />
                  </PhotoAction>

                  {ordered.length > 1 && (
                    <>
                      <PhotoAction
                        corner="left"
                        label={MOVE_BEFORE_LABEL}
                        disabled={saving || working !== null || !canMove(position, ordered.length, -1)}
                        onClick={() => void moveSelected(-1)}
                      >
                        <MoveBeforeIcon className="h-5 w-5" />
                      </PhotoAction>
                      <PhotoAction
                        corner="right"
                        label={MOVE_AFTER_LABEL}
                        disabled={saving || working !== null || !canMove(position, ordered.length, 1)}
                        onClick={() => void moveSelected(1)}
                      >
                        <MoveAfterIcon className="h-5 w-5" />
                      </PhotoAction>
                    </>
                  )}

                  <PhotoAction
                    corner="bottom-left"
                    label={REMOVE_LABEL}
                    disabled={saving || working !== null}
                    onClick={() => setConfirmRemoval(selected.image_id)}
                  >
                    <TrashIcon className="h-5 w-5" />
                  </PhotoAction>

                  <PhotoAction
                    corner="bottom-right"
                    // While it works, the label is what is happening and its
                    // percentage: whoever is looking at the photograph does not read the line below,
                    // and a screen reader does not see anything spinning.
                    label={
                      stage.work === null
                        ? EDIT_ACTION
                        : ringLabel(stage.work.long.replace(/…$/, ''), percent)
                    }
                    busy={working !== null}
                    disabled={saving || working !== null}
                    onClick={() => void openEditor(selected)}
                  >
                    {/* El anillo ocupa el sitio del icono, no se pone al lado: lo que
                        se está mirando es la fotografía, y el único punto donde ya
                        está puesta la vista es el propio control que se pulsó. */}
                    {working === null ? (
                      <CropIcon className="h-5 w-5" />
                    ) : (
                      <ProgressRing percent={percent} className="h-6 w-6" />
                    )}
                  </PhotoAction>
                </>
              )}
            </div>

            {/* Lo que le ha pasado a esta fotografía, bajo la fotografía: es donde se
                ve lo que describen. Mientras se trabaja, aquí va el paso en curso —el
                icono no tiene sitio para decirlo—. */}
            {selected && (
              <div className="mt-1">
                {/* Lo que los iconos de arriba no pueden decir con un dibujo: si esta
                    es la portada y por dónde va en el orden. Y cuando la portada la
                    puso la regla y no una persona, el porqué —que subir otra general
                    la cambia sola— detrás del icono, porque es lo único de esto que
                    tiene consecuencia. */}
                {status !== '' && (
                  <div className="flex items-start gap-1 text-xs font-medium text-stone-600">
                    <p className="min-w-0">{status}</p>
                    {selected.image_id === mainId && !manuallyChosen && (
                      <InfoNote title="La imagen principal" className="-mt-1 shrink-0">
                        <p>{MAIN_AUTO_NOTE}</p>
                      </InfoNote>
                    )}
                  </div>
                )}
                <p className="text-xs text-stone-500">
                  {stage.work !== null
                    ? ringLabel(stage.work.long.replace(/…$/, ''), percent)
                    : editSummary(selectedEdit)
                      ? `${editSummary(selectedEdit)}. El máster de archivo se conserva sin tocar.`
                      : 'Sin giro, recorte ni ajuste de color. Se editan las copias, nunca el máster de archivo.'}
                </p>
                {/* El estado del cuarto nivel, siempre dicho y nunca un hueco: una copia,
                    ninguna que haga falta, una que hace falta y no está, o una fotografía
                    corregida antes de que existieran las copias (RF-420). */}
                <p className="mt-1 text-xs text-stone-500">
                  {selectedDetail || detailsFailed
                    ? correctedStateText(selectedDetail, selectedEdit)
                    : 'Comprobando el color y el estado de la copia a resolución completa…'}
                </p>
                {detailsFailed && (
                  <p className="mt-1 text-xs text-amber-800">
                    No se han podido leer el color ni el estado de las copias. Lo guardado no se ha tocado.
                  </p>
                )}
              </div>
            )}

            {selected && (
              <div className="mt-3 space-y-3 rounded-lg border border-stone-300 bg-stone-50 p-3">
                <p className="text-xs text-stone-500">
                  {selected.image_id}
                  {selected.photo_date ? ` · ${displayDate(selected.photo_date)}` : ''}
                  {/* The size of the original as the decoder gave it, orientation already
                      applied. It is in the row precisely because the master is in B2 and
                      reading it back would mean downloading megabytes. */}
                  {selectedDetail?.original_width && selectedDetail.original_height
                    ? ` · ${selectedDetail.original_width}×${selectedDetail.original_height} px`
                    : ''}
                </p>

                {/* The date the file carries, next to the record's and never instead of it
                    (RF-416). Same sentence as the editor's data panel, from the same
                    function: two wordings for the same discrepancy would be two rules.
                    In a low voice — today all 39 rows disagree, because their stored date
                    is the day they were uploaded — and saying which of the two it is,
                    because an approximation read as a measurement is worse than no date. */}
                {photoDateWhisper(selectedDetail?.file_photo_date, selected.photo_date) && (
                  <p className="text-xs text-stone-500">
                    {photoDateWhisper(selectedDetail?.file_photo_date, selected.photo_date)}
                    {selectedDetail?.file_photo_date_exact === false &&
                      ' Es la fecha del fichero, aproximada: la cámara no escribió la del disparo.'}
                  </p>
                )}

                {/* ── Qué es esta toma ──
                    Los tres datos que describen la fotografía, juntos y con un solo
                    «Guardar»: son la misma pregunta —qué es esto y de dónde salió— y
                    antes se guardaban de tres formas distintas. Ver photoData.ts. */}
                {dataDraft !== null && (
                  <PhotoDataForm
                    draft={dataDraft}
                    panels={panels}
                    busy={saving}
                    onChange={setDataDraft}
                  />
                )}
              </div>
            )}

            {/* ── Quitar, en una hoja ──
                La papelera está sobre la fotografía, al alcance del pulgar que la
                está pasando, así que la pregunta interrumpe: es el mismo gesto que
                retirar un eslabón o una cita, y el «atrás» del móvil la cierra sin
                hacer nada. Una banda debajo se habría quedado fuera de la pantalla
                con una foto vertical, que es justo el caso en el que se pulsa por
                error. */}
            <BottomSheet
              open={confirmRemoval !== null}
              onClose={() => setConfirmRemoval(null)}
              title={REMOVE_TITLE}
            >
              <p className="text-sm text-stone-700">{REMOVE_QUESTION}</p>
              <p className="mt-1 text-sm text-stone-600">{REMOVE_CONSEQUENCE}</p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => confirmRemoval && void removePhoto(confirmRemoval)}
                  className="btn min-h-touch bg-red-700 text-white"
                >
                  {saving ? 'Quitando…' : REMOVE_CONFIRM_LABEL}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmRemoval(null)}
                  className="btn-secondary"
                >
                  {REMOVE_CANCEL_LABEL}
                </button>
              </div>
            </BottomSheet>
          </>
        )}

        {error && (
          <p role="alert" className="mt-2 rounded-lg bg-red-50 p-2 text-xs text-red-800">
            {error}
          </p>
        )}
      </section>

      {/* La confirmación de lo que acaba de pasar, flotando arriba y unos segundos:
          vivía al final de la tarjeta, debajo del panel entero, y con la vista puesta
          en la fotografía —que es donde están los mandos que la producen— aparecía
          fuera de la pantalla. El porqué de que se vaya sola, en `useAutoClear`. */}
      {notice && <Toast>{notice}</Toast>}

      {editing && (
        <PhotoEditor
          source={editing.source}
          initialEdit={editing.initial}
          title={editing.row.image_id}
          note={editing.note}
          shotType={editing.row.shot_type}
          // Only from the master: with the consultation copy there is nothing
          // outside the crop to come back to. It is also what closes the colour panel on
          // the degraded path — those pixels already carry the colour baked in, and
          // adjusting them again would correct the compression as if it were the artwork.
          canRestoreOriginal={editing.fromMaster}
          // RF-417: the other switch of the colour panel, and the reason it prints.
          provenance={editing.detail.provenance}
          // §7: the general shot rules. The back, the signature, the damage and the frame
          // start from her adjustment and can be brought back to it; the general shot
          // itself is left out, because it inherits from nobody.
          generalColor={generalColorOf(ordered, details, editing.row.image_id)}
          // The record's own date for this photograph, so §7.1 can name a discrepancy
          // with the date the file carries — in a low voice, without alarm. Today all 39
          // rows differ, because the record date is the day they were uploaded.
          recordPhotoDate={editing.row.photo_date}
          onApply={(edit, cropSource) => void applyEdit(edit, cropSource)}
          onCancel={() => setEditing(null)}
        />
      )}

      {/* ── LA BARRA DEL PIE, CON LOS DOS PENDIENTES QUE PUEDE HABER ──
          Esta pantalla puede tener dos cosas a medias a la vez: fotografías
          preparadas y sin subir, y los datos de la toma abierta escritos y sin
          guardar. **Son una sola barra y no dos**: dos elementos pegados al mismo
          borde se pintan uno encima del otro, y el que quedara debajo sería un botón
          que existe y no se puede pulsar.

          Los dos van al pie por el mismo motivo, que es el que ya sacó de la tarjeta
          al de subir: con cuatro miniaturas arriba y el panel de datos abajo, el
          botón que cierra el trabajo se queda fuera de la pantalla, y «no lo he
          guardado» no se distingue de «no lo he hecho».

          Sin nada pendiente la barra no existe: una barra fija que no hace nada tapa
          la ficha a cambio de nada. */}
      {(staged.length > 0 || uploading || dataDirty) && (
        <ActionBar
          notice={
            uploading ? (
              <p role="status" className="rounded-lg bg-stone-50 p-2 text-sm text-stone-700">
                {uploading}
              </p>
            ) : uploadError ? (
              // The reason, where the button was pressed. And the photos are still staged
              // below, with their shot type chosen, ready to try again.
              <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-800">
                {uploadError}
              </p>
            ) : staged.length > 0 ? (
              <p className="text-xs text-stone-600">{pendingUploadNotice(staged.length)}</p>
            ) : (
              // What is pending is said, as well as lighting the button: a button changing
              // colour is not seen when what is being looked at is the photograph.
              <p className="text-xs text-amber-800">{pendingDataNotice(dataDirty)}</p>
            )
          }
        >
          <div className="flex flex-1 flex-col gap-2">
            {(staged.length > 0 || uploading) && (
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={saving || uploading !== null}
                  onClick={() => void uploadStaged()}
                  className="btn min-h-touch flex-1 bg-stone-900 text-white"
                >
                  {uploading
                    ? 'Subiendo…'
                    : uploadError
                      ? 'Volver a intentarlo'
                      : pendingUploadText(staged.length)}
                </button>
                <button
                  type="button"
                  disabled={uploading !== null}
                  onClick={discardStaged}
                  className="btn-secondary"
                >
                  Descartar
                </button>
              </div>
            )}

            {dataDirty && selected && savedData !== null && (
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={saving}
                  onClick={() => setDataDraft(savedData)}
                >
                  Deshacer
                </button>
                <button
                  type="button"
                  className="btn-primary flex-1"
                  disabled={saving || dataDraft === null}
                  onClick={() => dataDraft && void savePhotoData(selected.image_id, dataDraft)}
                >
                  {saving ? 'Guardando…' : 'Guardar los datos'}
                </button>
              </div>
            )}
          </div>
        </ActionBar>
      )}
    </Layout>
  )
}

/** The title of each block of the panel, in the same voice as the filter's. */
function SectionTitle({ children }: { children: string }) {
  return (
    <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-stone-500">{children}</h3>
  )
}

/** Where each control goes over the photograph. */
const CORNER = {
  'top-right': 'right-2 top-2',
  'bottom-right': 'bottom-2 right-2',
  'bottom-left': 'bottom-2 left-2',
  // At mid-height and really centred: with a bare `top-1/2` they end up half a button
  // below the centre.
  left: 'left-2 top-1/2 -translate-y-1/2',
  right: 'right-2 top-1/2 -translate-y-1/2',
} as const

/**
 * One of the controls that go over the photograph.
 *
 * All alike —44 points, round, translucent dark— because they are the same kind
 * of thing and the only thing distinguishing them has to be the drawing and the place. The
 * label goes in `aria-label` **and** in `title`: with no word alongside, it is the only thing that
 * says what it does, and `title` is what tells it with a mouse.
 *
 * Disabled it stays in sight, dimmer, instead of disappearing: a control
 * that appears and disappears depending on the photograph moves the others about, and
 * then one can no longer reach for one without looking.
 */
function PhotoAction({
  corner,
  label,
  onClick,
  disabled = false,
  busy = false,
  children,
}: {
  corner: keyof typeof CORNER
  label: string
  onClick: () => void
  disabled?: boolean
  busy?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-busy={busy}
      disabled={disabled}
      onClick={onClick}
      className={`absolute ${CORNER[corner]} flex h-11 w-11 items-center justify-center
                  rounded-full bg-stone-900/70 text-white shadow-lg backdrop-blur
                  active:bg-stone-900 disabled:opacity-40`}
    >
      {children}
    </button>
  )
}

/**
 * What this shot is: kind, provenance and whose it is (RF-417, RF-405).
 *
 * A real form, with its draft and its «Guardar»: nothing is written until it is
 * pressed. They used to be three separate writes —two on touching a chip and one on
 * leaving the text field— and that mixture is what made it impossible to know whether anything
 * was pending. The arithmetic is in `photoData.ts`, with its tests; here
 * it is only painted.
 *
 * The `key` of whoever mounts it is the photograph's identifier, so moving to
 * another shot brings its data and not the previous one's half-done draft.
 */
function PhotoDataForm({
  draft,
  panels,
  busy,
  onChange,
}: {
  draft: PhotoDataDraft
  panels: readonly ArtworkPanel[]
  busy: boolean
  onChange: (draft: PhotoDataDraft) => void
}) {
  const setDraft = onChange

  return (
    <div>
      <SectionTitle>{PHOTO_SECTIONS.data}</SectionTitle>

      <Chips
        id="p-shot-type"
        label="Tipo de toma"
        columns={3}
        options={(Object.keys(SHOT_TYPE_LABEL) as ShotTypeValue[]).map((v) => ({
          value: v,
          text: SHOT_TYPE_LABEL[v],
        }))}
        value={draft.shotType}
        onChange={(shotType) => setDraft({ ...draft, shotType })}
      />

      {panels.length > 0 && (
        <div className="mt-3">
          <Chips
            id="p-panel"
            label="Qué parte de la obra"
            columns={3}
            options={[
              { value: '', text: 'Conjunto' },
              ...panels.map((p, i) => ({ value: p.id, text: `Panel ${i + 1}` })),
            ]}
            value={draft.panelId ?? ''}
            onChange={(id) => setDraft({ ...draft, panelId: id === '' ? null : id })}
          />
        </div>
      )}

      {/* Where the photograph comes from (RF-417). Asked and never inferred: a
          1080×2400 file with no camera data looks exactly like a screenshot of an
          online catalog, and looking like one is not being one. */}
      <div className="mt-3">
        <Chips
          id="p-provenance"
          label="Procedencia"
          options={PHOTO_PROVENANCES.map((v) => ({ value: v, text: PHOTO_PROVENANCE_LABEL[v] }))}
          value={draft.provenance}
          onChange={(provenance) => setDraft({ ...draft, provenance })}
        />
        {/* La consecuencia, en el mismo sitio que la causa, y tomada de la regla del
            propio modelo para que no se separe de lo que hace el editor. */}
        <p className="mt-1 text-xs text-stone-500">
          {colorAvailability(true, draft.provenance).reason ??
            'En una fotografía propia se ofrece el ajuste de color de la luz de la sala.'}
        </p>
      </div>

      <div className="mt-3">
        <label className="label" htmlFor="p-photo-source">
          {photoSourceLabel(draft.provenance)}
        </label>
        <input
          id="p-photo-source"
          className="field"
          value={draftSourceText(draft)}
          disabled={busy}
          onChange={(e) => setDraft(withSourceText(draft, e.target.value))}
        />
        <p className="mt-1 text-xs text-stone-500">{photoSourceHint(draft.provenance)}</p>
      </div>

    </div>
  )
}
