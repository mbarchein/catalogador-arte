/**
 * Camera RAW files (RF-422): finding the photograph the camera already developed.
 *
 * No browser decodes a RAW, and developing one here would mean shipping a WebAssembly
 * demosaicer to a phone. What makes that unnecessary is that practically every camera
 * writes a finished JPEG inside the RAW, often at full size: it is what the camera's own
 * screen shows. That JPEG is what the thumbnail, the consultation copy and the editor
 * use. **The RAW itself is uploaded as it came**: it is the archive master (ADR-002).
 *
 * **One algorithm for every brand.** CR2, NEF, ARW, DNG and PEF are TIFF, CR3 is
 * ISO-BMFF, RAF is a container of its own, and each keeps its previews in different tags,
 * several of them undocumented. All of them store the JPEG in one contiguous piece, so
 * instead of reading each container this walks the file looking for complete JPEG
 * streams. The largest one a browser can decode is the photograph.
 *
 * It is a best effort by decision of the owner: a RAW with no usable JPEG is stored all
 * the same and the cataloger is told (see `prepareShot`).
 *
 * Pure over bytes: no DOM and no canvas, so it is tested with files built in the test.
 */
import { readPhotoExif, readTiffExif, type PhotoExif, type PhotoTakenDate } from './exif'

/** Extensions of the RAW formats of the cameras in use, lowercase. */
export const RAW_EXTENSIONS = [
  '3fr', 'arw', 'cr2', 'cr3', 'crw', 'dcr', 'dng', 'erf', 'fff', 'gpr', 'iiq', 'kdc', 'mef',
  'mos', 'mrw', 'nef', 'nrw', 'orf', 'pef', 'raf', 'raw', 'rw2', 'rwl', 'sr2', 'srf', 'srw',
  'x3f',
] as const

const RAW_EXTENSION_SET: ReadonlySet<string> = new Set(RAW_EXTENSIONS)

/** What a file selector needs added to `image/*`: the systems do not count these as images. */
export const RAW_ACCEPT = RAW_EXTENSIONS.map((e) => `.${e}`).join(',')

/**
 * Whether a file name or a stored path is a camera RAW.
 *
 * By extension and not by type: browsers report an empty type for most of them, and the
 * path in the bucket keeps the extension and nothing else.
 */
export function isRawName(name: string | null | undefined): boolean {
  if (!name) return false
  const dot = name.lastIndexOf('.')
  return dot > 0 && RAW_EXTENSION_SET.has(name.slice(dot + 1).toLowerCase())
}

/** A complete JPEG inside a larger file: `start` inclusive, `end` exclusive. */
export interface EmbeddedJpeg {
  start: number
  end: number
  width: number
  height: number
}

/**
 * The JPEG starting at `start`, or null when what is there is not a photograph.
 *
 * Only baseline, extended and progressive at 8 bits. **Lossless JPEG (SOF3) is refused on
 * purpose**: it is how CR2 and DNG store the sensor data itself, it is the largest
 * «JPEG» of the file, and no browser decodes it.
 */
function jpegAt(bytes: Uint8Array, start: number): EmbeddedJpeg | null {
  let width = 0
  let height = 0
  let scanned = false
  let p = start + 2
  while (p + 1 < bytes.length) {
    if (bytes[p] !== 0xff) {
      // Outside the compressed data everything is a marker. Inside it, skip to the next.
      if (!scanned) return null
      p = bytes.indexOf(0xff, p)
      if (p < 0) return null
      continue
    }
    const marker = bytes[p + 1]!
    if (marker === 0xff) {
      p += 1
      continue
    }
    // A stuffed 0xFF and the restart markers belong to the compressed data.
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
      if (!scanned) return null
      p += 2
      continue
    }
    if (marker === 0xd9) {
      return scanned && width > 0 && height > 0 ? { start, end: p + 2, width, height } : null
    }
    if (marker === 0xd8 || p + 3 >= bytes.length) return null

    const size = (bytes[p + 2]! << 8) | bytes[p + 3]!
    if (size < 2 || p + 2 + size > bytes.length) return null
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
    if (isFrame) {
      if (marker > 0xc2 || size < 8 || bytes[p + 4] !== 8) return null
      height = (bytes[p + 5]! << 8) | bytes[p + 6]!
      width = (bytes[p + 7]! << 8) | bytes[p + 8]!
    }
    if (marker === 0xda) {
      if (width === 0) return null
      scanned = true
    }
    p += 2 + size
  }
  return null
}

/**
 * Every complete JPEG of the file, largest first.
 *
 * The search resumes **after** each one found, so the thumbnail a JPEG carries in its own
 * EXIF is not offered as if it were another preview.
 */
export function findEmbeddedJpegs(bytes: Uint8Array): EmbeddedJpeg[] {
  const found: EmbeddedJpeg[] = []
  let p = bytes.indexOf(0xff)
  while (p >= 0 && p + 3 < bytes.length) {
    const jpeg =
      bytes[p + 1] === 0xd8 && bytes[p + 2] === 0xff ? jpegAt(bytes, p) : null
    if (jpeg) found.push(jpeg)
    p = bytes.indexOf(0xff, jpeg ? jpeg.end : p + 1)
  }
  return found.sort((a, b) => b.width * b.height - a.width * a.height)
}

/** How far into a CR3 its metadata boxes are looked for: they precede the pixels. */
const CR3_HEADER_BYTES = 262_144

function indexOfTag(bytes: Uint8Array, tag: string): number {
  const codes = Array.from(tag, (c) => c.charCodeAt(0))
  const limit = Math.min(bytes.length, CR3_HEADER_BYTES)
  for (let p = bytes.indexOf(codes[0]!); p >= 0 && p < limit; p = bytes.indexOf(codes[0]!, p + 1)) {
    if (codes.every((code, i) => bytes[p + i] === code)) return p
  }
  return -1
}

/** What the RAW container says about the shot, outside any JPEG. */
function containerExif(buffer: ArrayBuffer, bytes: Uint8Array): PhotoExif | null {
  const direct = readTiffExif(buffer, 0)
  if (direct) return direct
  // CR3: the IFD0 and the Exif directory travel in two boxes, CMT1 and CMT2.
  const ifd0 = indexOfTag(bytes, 'CMT1')
  if (ifd0 < 0) return null
  const exif = indexOfTag(bytes, 'CMT2')
  return readTiffExif(buffer, ifd0 + 4, exif < 0 ? undefined : exif + 4)
}

const dateText = ({ when }: PhotoTakenDate): string => {
  const two = (n: number) => String(n).padStart(2, '0')
  return (
    `${String(when.year).padStart(4, '0')}:${two(when.month)}:${two(when.day)} ` +
    `${two(when.hour)}:${two(when.minute)}:${two(when.second)}`
  )
}

type Field = { tag: number; type: 2 | 3 | 4 | 5; count: number; data: number[] }

const long = (value: number) => [24, 16, 8, 0].map((shift) => (value >>> shift) & 0xff)
const short = (tag: number, value: number): Field => ({
  tag, type: 3, count: 1, data: [(value >>> 8) & 0xff, value & 0xff, 0, 0],
})
const ascii = (tag: number, value: string): Field => {
  const data = [...Array.from(value, (c) => c.charCodeAt(0) & 0xff), 0]
  return { tag, type: 2, count: data.length, data }
}
const RATIONAL_SCALE = 100_000
const rational = (tag: number, value: number): Field => ({
  tag, type: 5, count: 1,
  data: [...long(Math.round(value * RATIONAL_SCALE)), ...long(RATIONAL_SCALE)],
})

/** One TIFF directory, big-endian. `offset` is where it will sit from the TIFF header. */
function directory(fields: Field[], offset: number): number[] {
  const sorted = [...fields].sort((a, b) => a.tag - b.tag)
  const head = [(sorted.length >>> 8) & 0xff, sorted.length & 0xff]
  const tail: number[] = []
  const tailAt = offset + 2 + sorted.length * 12 + 4
  for (const { tag, type, count, data } of sorted) {
    head.push(tag >>> 8, tag & 0xff, 0, type, ...long(count))
    if (data.length <= 4) {
      head.push(...data, ...Array<number>(4 - data.length).fill(0))
    } else {
      head.push(...long(tailAt + tail.length))
      tail.push(...data)
      if (tail.length % 2 === 1) tail.push(0)
    }
  }
  return [...head, 0, 0, 0, 0, ...tail]
}

/** An APP1 segment with the camera data of the RAW, for a JPEG that lacks it. */
function exifSegment(exif: PhotoExif, orientation: number): Uint8Array {
  const ifd0: Field[] = [short(0x0112, orientation)]
  if (exif.make) ifd0.push(ascii(0x010f, exif.make))
  if (exif.model) ifd0.push(ascii(0x0110, exif.model))
  if (exif.software) ifd0.push(ascii(0x0131, exif.software))
  const camera: Field[] = []
  if (exif.exposureTime) camera.push(rational(0x829a, exif.exposureTime))
  if (exif.fNumber) camera.push(rational(0x829d, exif.fNumber))
  if (exif.iso && exif.iso <= 0xffff) camera.push(short(0x8827, exif.iso))
  if (exif.flash !== null) camera.push(short(0x9209, exif.flash))
  if (exif.focalLength) camera.push(rational(0x920a, exif.focalLength))
  if (exif.taken) {
    if (exif.taken.exact) camera.push(ascii(0x9003, dateText(exif.taken)))
    else ifd0.push(ascii(0x0132, dateText(exif.taken)))
  }

  let tiff = directory(ifd0, 8)
  if (camera.length > 0) {
    // Measured with the pointer in place: its size does not depend on its value.
    const pointer = (at: number): Field => ({ tag: 0x8769, type: 4, count: 1, data: long(at) })
    const at = 8 + directory([...ifd0, pointer(0)], 8).length
    tiff = [...directory([...ifd0, pointer(at)], 8), ...directory(camera, at)]
  }
  const payload = [
    0x45, 0x78, 0x69, 0x66, 0, 0, // «Exif\0\0»
    0x4d, 0x4d, 0, 42, 0, 0, 0, 8,
    ...tiff,
  ]
  const size = payload.length + 2
  return Uint8Array.from([0xff, 0xe1, size >>> 8, size & 0xff, ...payload])
}

/**
 * The JPEG as a file that stands on its own, upright and with its camera data.
 *
 * Many cameras write the preview without EXIF and leave the orientation only in the RAW,
 * so extracted as it is a vertical photograph would lie on its side everywhere. Giving
 * the JPEG its own EXIF block solves that **once**: the browser, the editor and the
 * corrected copy already honour it. The pixels are not re-encoded.
 */
function standalone(
  bytes: Uint8Array,
  jpeg: EmbeddedJpeg,
  own: PhotoExif | null,
  container: PhotoExif | null,
): Blob {
  const body = bytes.slice(jpeg.start, jpeg.end)
  if (!container || (own !== null && own.orientation !== null)) {
    return new Blob([body], { type: 'image/jpeg' })
  }
  const merged: PhotoExif = { ...container }
  if (own?.taken?.exact) merged.taken = own.taken
  // A sensor is wider than tall. A preview that is already tall was turned by the camera,
  // and turning it again would lay it down.
  const turned = container.orientation ?? 1
  const orientation = turned >= 5 && jpeg.height > jpeg.width ? 1 : turned
  return new Blob(
    [body.slice(0, 2), exifSegment(merged, orientation) as Uint8Array<ArrayBuffer>, body.slice(2)],
    { type: 'image/jpeg' },
  )
}

/** How many previews are tried before giving up: past the third they are thumbnails. */
const MAX_CANDIDATES = 3

export interface RawContents {
  /** The developed photographs the file carries, largest first. Empty when none. */
  photographs: Blob[]
  /** When it was taken (RF-416), from the RAW or from its JPEG. */
  taken: PhotoTakenDate | null
}

/** Reads a RAW. Never throws over its contents: what is not found is simply missing. */
export async function readRaw(file: Blob): Promise<RawContents> {
  const buffer = await file.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  const container = containerExif(buffer, bytes)
  let taken = container?.taken ?? null
  const photographs = findEmbeddedJpegs(bytes)
    .slice(0, MAX_CANDIDATES)
    .map((jpeg) => {
      const own = readPhotoExif(buffer.slice(jpeg.start, jpeg.end))
      if (own?.taken && (taken === null || (!taken.exact && own.taken.exact))) taken = own.taken
      return standalone(bytes, jpeg, own, container)
    })
  return { photographs, taken }
}

/**
 * The first photograph `decode` accepts, with what it answered, or null.
 *
 * The decoder is a parameter because only a browser has one, and because a stream with
 * the right markers can still be damaged inside: the next preview is then the answer.
 */
export async function firstDecodable<T>(
  photographs: readonly Blob[],
  decode: (photograph: Blob) => Promise<T>,
): Promise<{ photograph: Blob; decoded: T } | null> {
  for (const photograph of photographs) {
    try {
      return { photograph, decoded: await decode(photograph) }
    } catch {
      /* damaged: the next one, smaller */
    }
  }
  return null
}
