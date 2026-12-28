import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readPhotoExif } from './exif'
import {
  LEVELS,
  MAX_BYTES,
  RAW_NOT_EDITABLE,
  forgetDerivativeFormat,
  isUnreadable,
  prepareShot,
  rawSmallWarning,
  rawUnreadableWarning,
  validateFile,
  workingPhotograph,
} from './images'
import { editSource } from './imageRender'
import { findEmbeddedJpegs, firstDecodable, isRawName, readRaw } from './raw'

/**
 * Camera RAW files (RF-422), built byte by byte: the repository is public and holds no
 * photographs. The same extractor was run on 2026-12-28 over one real file of each of ten
 * cameras (CR2, CR3, NEF, ARW, DNG, RAF, ORF, RW2, PEF, SRW), see the test plan.
 */

vi.mock('./supabase', () => ({
  supabase: {
    functions: {
      invoke: async () => ({ data: { url: 'https://almacen/master' }, error: null }),
    },
    storage: {
      from: () => ({
        createSignedUrl: async () => ({ data: { signedUrl: 'https://almacen/copia' }, error: null }),
      }),
    },
  },
}))

const be16 = (n: number) => [n >>> 8, n & 0xff]

/** A JPEG with valid structure. `sof` 0xc3 is the lossless one of the sensor data. */
function jpeg(width: number, height: number, { sof = 0xc0, app = [] as number[] } = {}): number[] {
  return [
    0xff, 0xd8, ...app,
    0xff, sof, ...be16(11), 8, ...be16(height), ...be16(width), 1, 1, 0x11, 0,
    0xff, 0xda, ...be16(8), 1, 1, 0, 0, 63, 0,
    // Compressed data with the two sequences that look like markers and are not.
    1, 2, 0xff, 0x00, 3, 0xff, 0xd0, 4,
    0xff, 0xd9,
  ]
}

/** A little-endian TIFF directory with an orientation and a file date. */
function tiff(orientation: number, magic = 42): number[] {
  const date = Array.from('2024:03:14 09:05:01\0', (c) => c.charCodeAt(0))
  return [
    0x49, 0x49, magic & 0xff, magic >>> 8, 8, 0, 0, 0,
    2, 0,
    0x12, 0x01, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0,
    0x32, 0x01, 2, 0, date.length, 0, 0, 0, 38, 0, 0, 0,
    0, 0, 0, 0,
    ...date,
  ]
}

const exifApp = (orientation: number) => {
  const payload = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff(orientation)]
  return [0xff, 0xe1, ...be16(payload.length + 2), ...payload]
}

const noise = [0xff, 0x12, 0xff, 0xd8, 0x00, 7, 7]
const blob = (...parts: number[][]) => new Blob([Uint8Array.from(parts.flat())])
const rawFile = (name: string, ...parts: number[][]) =>
  new File([Uint8Array.from(parts.flat())], name)
const exifOf = async (photograph: Blob | undefined) =>
  readPhotoExif(await photograph!.arrayBuffer())

describe('RF-422: reconocer un RAW por su nombre', () => {
  it('reconoce las extensiones de cámara, también en mayúsculas y en una ruta', () => {
    expect(isRawName('IMG_0012.CR3')).toBe(true)
    expect(isRawName('AR-0001/AR-0001_x_master.nef')).toBe(true)
  })

  it('no confunde otros ficheros', () => {
    for (const name of ['obra.jpg', 'escaneo.tif', 'cr2', '.cr2', '', null]) {
      expect(isRawName(name)).toBe(false)
    }
  })

  it('un RAW sin tipo pasa la validación, con el mismo límite de tamaño', () => {
    const file = (size: number) => ({ name: 'a.cr3', type: '', size }) as File
    expect(validateFile(file(35_000_000))).toBeNull()
    expect(validateFile(file(MAX_BYTES))).toBeNull()
    expect(validateFile(file(MAX_BYTES + 1))).toContain('250 MB')
  })
})

describe('RF-422: encontrar la fotografía revelada', () => {
  const find = (...parts: number[][]) => findEmbeddedJpegs(Uint8Array.from(parts.flat()))

  it('devuelve la mayor primero y con sus límites exactos', () => {
    const small = jpeg(160, 120)
    const large = jpeg(6000, 4000)
    const found = find(noise, small, noise, large, noise)
    expect(found.map((j) => j.width)).toEqual([6000, 160])
    const start = noise.length * 2 + small.length
    expect(found[0]).toMatchObject({ start, end: start + large.length })
  })

  it('descarta los datos del sensor, que son JPEG sin pérdida', () => {
    expect(find(jpeg(8000, 6000, { sof: 0xc3 }), jpeg(1600, 1080)).map((j) => j.width)).toEqual([1600])
  })

  it('no ofrece como otra foto la miniatura que va dentro del EXIF', () => {
    const inner = jpeg(160, 120)
    const app = [0xff, 0xe1, ...be16(inner.length + 2), ...inner]
    expect(find(jpeg(6000, 4000, { app }))).toHaveLength(1)
  })

  it('descarta un JPEG cortado y acepta uno progresivo', () => {
    expect(find(jpeg(6000, 4000).slice(0, -2))).toEqual([])
    expect(find(jpeg(6000, 4000, { sof: 0xc2 }))).toHaveLength(1)
  })
})

describe('RF-422: la orientación y la fecha del RAW', () => {
  it('la vista previa sin orientación recibe la del RAW, y la fecha', async () => {
    const { photographs, taken } = await readRaw(blob(tiff(6), jpeg(6000, 4000)))
    expect((await exifOf(photographs[0]))?.orientation).toBe(6)
    expect(taken).toMatchObject({ date: '2024-03-14', exact: false })
  })

  it('no gira otra vez una vista previa que la cámara ya guardó en vertical', async () => {
    const { photographs } = await readRaw(blob(tiff(6), jpeg(4000, 6000)))
    expect((await exifOf(photographs[0]))?.orientation).toBe(1)
  })

  it('si la vista previa trae la suya, no se toca un byte', async () => {
    const own = jpeg(6000, 4000, { app: exifApp(8) })
    const { photographs } = await readRaw(blob(tiff(6), own))
    expect(Array.from(new Uint8Array(await photographs[0]!.arrayBuffer()))).toEqual(own)
  })

  it('lee la cabecera de Olympus, la de Panasonic y la caja de un CR3', async () => {
    const box = [0, 0, 0, 0, 0x43, 0x4d, 0x54, 0x31]
    for (const header of [tiff(3, 0x4f52), tiff(3, 0x55), [...box, ...tiff(3)]]) {
      const { photographs, taken } = await readRaw(blob(header, jpeg(6000, 4000)))
      expect((await exifOf(photographs[0]))?.orientation).toBe(3)
      expect(taken?.date).toBe('2024-03-14')
    }
  })

  it('un fichero que no es nada reconocible no da fotografías ni error', async () => {
    expect(await readRaw(blob(noise))).toEqual({ photographs: [], taken: null })
    expect(await readRaw(blob([]))).toEqual({ photographs: [], taken: null })
  })
})

describe('RF-422: si la mayor está dañada se usa la siguiente', () => {
  it('prueba en orden y se queda con la primera que se puede abrir', async () => {
    const [a, b] = [blob([1]), blob([2])]
    const decode = async (p: Blob) => {
      if (p === a) throw new Error('dañada')
      return 'bien'
    }
    expect(await firstDecodable([a, b], decode)).toEqual({ photograph: b, decoded: 'bien' })
    expect(await firstDecodable([a], decode)).toBeNull()
  })
})

/** What the environment lacks: a decoder and a canvas. They record, and draw nothing. */
describe('RF-422: subir y volver a editar un RAW', () => {
  let drawn: string[] = []
  let decodes = true

  beforeEach(() => {
    drawn = []
    decodes = true
    forgetDerivativeFormat()
    vi.stubGlobal('createImageBitmap', async (source: Blob) => {
      const found = findEmbeddedJpegs(new Uint8Array(await source.arrayBuffer()))[0]
      if (!decodes || !found) throw new Error('no se puede decodificar')
      return { width: found.width, height: found.height, close: () => undefined }
    })
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({
          drawImage: () => undefined,
          fillRect: () => undefined,
          fillText: (text: string) => drawn.push(text),
        }),
        toBlob: (done: (b: Blob) => void, type: string) => done(new Blob(['x'], { type })),
      }),
    })
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:previa' }))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('guarda el RAW intacto y trabaja con la fotografía que lleva dentro', async () => {
    const file = rawFile('IMG_1.CR2', tiff(1), jpeg(6000, 4000))
    const shot = await prepareShot(file)
    expect(shot.master).toBe(file)
    expect(shot.pixels?.type).toBe('image/jpeg')
    expect(workingPhotograph(shot)).toBe(shot.pixels)
    expect(shot).toMatchObject({ originalWidth: 6000, originalHeight: 4000, warning: null })
    expect(shot.fileDate?.date).toBe('2024-03-14')
  })

  it('avisa cuando la vista previa es menor que la copia de consulta', async () => {
    const edge = LEVELS.derivative.longEdge
    const small = await prepareShot(rawFile('b.arw', jpeg(1616, 1080)))
    expect(small.warning).toBe(rawSmallWarning('b.arw', 1616, 1080))
    expect((await prepareShot(rawFile('b.arw', jpeg(edge, 1000)))).warning).toBeNull()
  })

  it('sin vista previa avisa, y se puede guardar de todos modos', async () => {
    const file = rawFile('c.nef', tiff(1), jpeg(8000, 6000, { sof: 0xc3 }))
    const shot = await prepareShot(file)
    expect(shot.warning).toBe(rawUnreadableWarning('c.nef'))
    expect(isUnreadable(shot)).toBe(true)
    expect(shot.master).toBe(file)
    expect(shot.thumbnail.size).toBeGreaterThan(0)
    expect(shot.derivative.size).toBeGreaterThan(0)
    expect(drawn).toEqual(['NEF', 'Sin vista previa'])
  })

  it('si no cabe entero en la memoria, avisa y se guarda igualmente, con su fecha', async () => {
    const file = rawFile('grande.arw', tiff(1), jpeg(6000, 4000))
    // The head can be read and the whole file cannot, as when the memory runs out.
    const head = file.slice.bind(file)
    file.arrayBuffer = async () => Promise.reject(new DOMException('', 'NotReadableError'))
    file.slice = (start, end) => head(start, Math.min(end ?? file.size, tiff(1).length))
    const shot = await prepareShot(file)
    expect(shot.master).toBe(file)
    expect(shot.warning).toBe(rawUnreadableWarning('grande.arw'))
    expect(shot.fileDate?.date).toBe('2024-03-14')
  })

  it('un fichero que no se puede leer en absoluto no se da por bueno', async () => {
    const file = rawFile('roto.arw', tiff(1))
    const unreadable = async () => Promise.reject(new DOMException('', 'NotReadableError'))
    file.arrayBuffer = unreadable
    file.slice = () => Object.assign(new Blob(), { arrayBuffer: unreadable })
    await expect(prepareShot(file)).rejects.toThrow()
  })

  it('una vista previa que el navegador no abre es lo mismo que no tenerla', async () => {
    decodes = false
    expect(isUnreadable(await prepareShot(rawFile('d.dng', jpeg(6000, 4000))))).toBe(true)
  })

  it('un JPEG normal sigue su camino de siempre', async () => {
    const file = rawFile('obra.jpg', jpeg(4000, 3000))
    const shot = await prepareShot(file)
    expect(shot.pixels).toBeUndefined()
    expect(workingPhotograph(shot)).toBe(file)
  })

  it('al reeditar parte de la misma fotografía, y cuenta como el original', async () => {
    const bytes = Uint8Array.from([...tiff(1), ...jpeg(6000, 4000)])
    vi.stubGlobal('fetch', async () => new Response(bytes))
    const row = { master_path: 'TS-0001/a_master.cr2', derivative_path: 'TS-0001/a_der.webp' }
    const source = await editSource(row)
    expect(source.fromMaster).toBe(true)
    expect(source.blob.type).toBe('image/jpeg')
  })

  it('al reeditar uno sin vista previa lo dice, y no abre la placa', async () => {
    vi.stubGlobal('fetch', async () => new Response(Uint8Array.from(noise)))
    const row = { master_path: 'TS-0001/a_master.cr2', derivative_path: 'TS-0001/a_der.webp' }
    await expect(editSource(row)).rejects.toThrow(RAW_NOT_EDITABLE)
  })
})
