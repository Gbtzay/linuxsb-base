export const MEDIA_DB_NAME = 'lsb_skin_media'
export const VIDEO_MAX_BYTES = 50 * 1024 * 1024
export const IMAGE_MAX_BYTES = 20 * 1024 * 1024
export const FONT_MAX_BYTES = 10 * 1024 * 1024

const memory = new Map()

function kindMeta(kind) {
  if (kind === 'image' || kind === 'images') return { store: 'images', kind: 'image', limit: IMAGE_MAX_BYTES }
  if (kind === 'font' || kind === 'fonts') return { store: 'fonts', kind: 'font', limit: FONT_MAX_BYTES }
  return { store: 'videos', kind: 'video', limit: VIDEO_MAX_BYTES }
}

const memoryKey = (kind, key) => `${kindMeta(kind).store}:${String(key || '')}`

function validMime(kind, rawType) {
  const type = String(rawType || '').toLowerCase()
  if (!type) return true
  if (kind === 'video') return type.startsWith('video/')
  if (kind === 'image') return type.startsWith('image/')
  return /^(?:font|application)\//.test(type) || /(?:woff2?|ttf|otf)/.test(type)
}

export function isHttpsUrl(value) {
  try {
    const s = String(value || '')
    return new URL(s, 'https://linux.sb/').protocol === 'https:' && /^https:\/\//i.test(s.trim())
  } catch { return false }
}

export function validateMediaFile(file, { kind = 'video' } = {}) {
  const meta = kindMeta(kind)
  const size = Number(file?.size)
  if (!Number.isFinite(size) || size < 0) return { ok: false, reason: 'invalid-size' }
  if (size > meta.limit) return { ok: false, reason: 'too-large', limit: meta.limit }
  if (!validMime(meta.kind, file?.type)) return { ok: false, reason: 'invalid-type' }
  return { ok: true, kind: meta.kind, limit: meta.limit }
}

/** Validate a persisted media descriptor without touching IndexedDB. */
export function validateMediaDescriptor(kind, descriptor = {}) {
  const meta = kindMeta(kind)
  const item = descriptor && typeof descriptor === 'object' ? descriptor : {}
  const source = String(item.source || item.url || '').trim()
  if (source) {
    return isHttpsUrl(source)
      ? { ok: true, kind: meta.kind, source }
      : { ok: false, kind: meta.kind, reason: 'https-required' }
  }
  const size = Number(item.size)
  if (!Number.isFinite(size) || size < 0) return { ok: false, kind: meta.kind, reason: 'invalid-size', limit: meta.limit }
  if (size > meta.limit) return { ok: false, kind: meta.kind, reason: 'too-large', limit: meta.limit }
  if (!validMime(meta.kind, item.mime || item.type)) return { ok: false, kind: meta.kind, reason: 'invalid-type', limit: meta.limit }
  return { ok: true, kind: meta.kind, size, limit: meta.limit }
}

export const mediaRecordKey = (origin, name) => `${String(origin || '')}:${String(name || '')}`

export function openMediaDb(indexedDBRef = globalThis.indexedDB, name = MEDIA_DB_NAME) {
  const memoryDb = () => ({ memory: true, name })
  if (!indexedDBRef?.open) return Promise.resolve(memoryDb())
  return new Promise((resolve) => {
    let req
    try { req = indexedDBRef.open(name, 2) } catch { resolve(memoryDb()); return }
    req.onupgradeneeded = () => {
      const db = req.result
      for (const s of ['videos', 'images', 'fonts']) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => resolve(memoryDb())
  })
}

const optionsFrom = (first, second) =>
  (first && typeof first === 'object' && ('kind' in first || 'key' in first || 'value' in first) ? first : { ...(second || {}), db: first })

function idbOp(db, kind, mode, op, errCode, onOk) {
  const store = kindMeta(kind).store
  return new Promise((resolve, reject) => {
    try {
      const req = op(db.transaction(store, mode).objectStore(store))
      req.onsuccess = () => resolve(onOk(req.result))
      req.onerror = () => reject(req.error || new Error(errCode))
    } catch (e) { reject(e) }
  })
}

export async function readMedia(first, second) {
  const { db, kind = 'video', key } = optionsFrom(first, second)
  if (!key) return null
  if (!db || db.memory) return memory.get(memoryKey(kind, key)) ?? null
  return idbOp(db, kind, 'readonly', (s) => s.get(String(key)), 'media-read-failed', (r) => r ?? null)
}

export async function writeMedia(first, second) {
  const { db, kind = 'video', key, value } = optionsFrom(first, second)
  if (!key) throw new Error('media-key-required')
  if (!db || db.memory) { memory.set(memoryKey(kind, key), value); return value }
  return idbOp(db, kind, 'readwrite', (s) => s.put(value, String(key)), 'media-write-failed', () => value)
}

export async function clearMedia(first, second) {
  const { db, kind = 'video', key } = optionsFrom(first, second)
  if (!key) return
  if (!db || db.memory) { memory.delete(memoryKey(kind, key)); return }
  return idbOp(db, kind, 'readwrite', (s) => s.delete(String(key)), 'media-clear-failed', () => undefined)
}

export async function loadFontFace({ family, source, document: docRef = globalThis.document, FontFaceCtor = globalThis.FontFace, URLCtor = globalThis.URL } = {}) {
  if (!family || !source || typeof FontFaceCtor !== 'function' || !docRef?.fonts?.add) throw new Error('font-face-unavailable')
  let objectUrl = ''
  let fontSource = source
  if (typeof Blob !== 'undefined' && source instanceof Blob) {
    if (!URLCtor?.createObjectURL) throw new Error('font-object-url-unavailable')
    objectUrl = URLCtor.createObjectURL(source)
    fontSource = `url(${objectUrl})`
  }
  try {
    const face = new FontFaceCtor(String(family), fontSource)
    await face.load()
    docRef.fonts.add(face)
    face.dispose = () => {
      try { docRef.fonts.delete?.(face) } catch { /* ignore */ }
      if (objectUrl) URLCtor.revokeObjectURL?.(objectUrl)
    }
    return face
  } catch (e) {
    if (objectUrl) URLCtor.revokeObjectURL?.(objectUrl)
    throw e
  }
}
