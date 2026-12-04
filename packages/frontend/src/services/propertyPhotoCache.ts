const MAX_BYTES = 32 * 1024 * 1024
const MAX_AGE_MS = 10 * 60 * 1000
const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
type Flight = { controller: AbortController; promise: Promise<Blob> }
const entries = new Map<string, { blob: Blob; expires: number }>()
const flights = new Map<string, Flight>()
let bytes = 0
let generation = 0
let expiryTimer: ReturnType<typeof setTimeout> | undefined

export function clearPropertyPhotoCache() {
  generation++
  clearTimeout(expiryTimer); expiryTimer = undefined
  entries.clear(); bytes = 0
  for (const flight of flights.values()) flight.controller.abort()
  flights.clear()
}

function discard(url: string) {
  const item = entries.get(url)
  if (item) bytes -= item.blob.size
  entries.delete(url)
}

function remember(url: string, blob: Blob) {
  for (const [key, entry] of entries) if (entry.expires <= Date.now()) discard(key)
  discard(url)
  while (bytes + blob.size > MAX_BYTES && entries.size) discard(entries.keys().next().value as string)
  entries.set(url, { blob, expires: Date.now() + MAX_AGE_MS }); bytes += blob.size
  scheduleExpiry()
}

function scheduleExpiry() {
  clearTimeout(expiryTimer)
  if (!entries.size) { expiryTimer = undefined; return }
  const earliest = Math.min(...Array.from(entries.values(), entry => entry.expires))
  expiryTimer = setTimeout(() => {
    expiryTimer = undefined
    for (const [url, entry] of entries) if (entry.expires <= Date.now()) discard(url)
    scheduleExpiry()
  }, Math.max(1, earliest - Date.now()))
}

function waitForPhoto(promise: Promise<Blob>, signal: AbortSignal): Promise<Blob> {
  if (signal.aborted) return Promise.reject(new DOMException('Preparación cancelada', 'AbortError'))
  return new Promise((resolve, reject) => {
    const abort = () => { signal.removeEventListener('abort', abort); reject(new DOMException('Preparación cancelada', 'AbortError')) }
    signal.addEventListener('abort', abort, { once: true })
    promise.then(value => { signal.removeEventListener('abort', abort); resolve(value) },
      error => { signal.removeEventListener('abort', abort); reject(error) })
  })
}

export function getPropertyPhotoBlob(url: string, signal: AbortSignal): Promise<Blob> {
  if (signal.aborted) return Promise.reject(new DOMException('Preparación cancelada', 'AbortError'))
  const cached = entries.get(url)
  if (cached && cached.expires > Date.now()) {
    entries.delete(url); entries.set(url, cached)
    return Promise.resolve(cached.blob)
  }
  discard(url)
  let flight = flights.get(url)
  if (!flight) {
    const controller = new AbortController()
    const startedIn = generation
    const promise = (async () => {
      const response = await fetch(url, { signal: controller.signal, credentials: 'omit', cache: 'default' })
      if (!response.ok) throw new Error('No pudimos descargar todas las fotos. Intenta prepararlas nuevamente.')
      if (Number(response.headers.get('content-length')) > MAX_BYTES) throw new Error('Las fotos superan 32 MB. Selecciona menos fotografías.')
      const type = response.headers.get('content-type')?.split(';')[0].toLowerCase() ?? ''
      if (!allowedTypes.has(type)) throw new Error('Una fotografía no tiene un formato compatible. Desmárcala y vuelve a intentar.')
      // Bound responses even when Content-Length is absent or incorrect.
      const reader = response.body?.getReader()
      if (!reader) throw new Error('No pudimos leer la fotografía.')
      const chunks: Uint8Array[] = []
      let size = 0
      try {
        for (;;) {
          const result = await reader.read()
          if (result.done) break
          size += result.value.byteLength
          if (size > MAX_BYTES) { await reader.cancel(); throw new Error('Las fotos superan 32 MB. Selecciona menos fotografías.') }
          chunks.push(result.value)
        }
      } finally { reader.releaseLock() }
      if (!size) throw new Error('Una fotografía está vacía.')
      const blob = new Blob(chunks as BlobPart[], { type })
      if (startedIn !== generation || controller.signal.aborted) throw new DOMException('Preparación cancelada', 'AbortError')
      remember(url, blob)
      return blob
    })()
    flight = { controller, promise }
    flights.set(url, flight)
    const current = flight
    // Cancel one caller's wait without cancelling a download another selection needs.
    void promise.then(() => { if (flights.get(url) === current) flights.delete(url) },
      () => { if (flights.get(url) === current) flights.delete(url) })
  }
  return waitForPhoto(flight.promise, signal)
}
