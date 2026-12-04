import './setup'
import assert from 'node:assert/strict'
import test, { afterEach } from 'node:test'
import sharp from 'sharp'
import { readFile } from 'node:fs/promises'
import { propertyPhotoPaths, propertyPhotoUrl } from '../packages/shared/src/propertyImages'
import { createPropertyPhotoVariants, PROPERTY_IMAGE_CACHE_SECONDS } from '../packages/backend/src/utils/propertyImageVariants'
import { preparePropertyPhotos, sharePreparedPropertyPhotos } from '../packages/frontend/src/services/propertyShare'
import { clearPropertyPhotoCache, getPropertyPhotoBlob } from '../packages/frontend/src/services/propertyPhotoCache'
import { createPhotoArchive } from '../packages/frontend/src/utils/photoArchive'
import { propertyImageService } from '../packages/backend/src/services/propertyImage.service'
import { supabase } from '../packages/backend/src/lib/supabase'
import { prisma } from '../packages/backend/src/lib/prisma'

afterEach(() => clearPropertyPhotoCache())
const controller = () => new AbortController()
const base = 'https://test.supabase.co/storage/v1/object/public/properties/advisor/v1-12345678-1234-4234-8234-123456789abc/'

test('only versioned managed images request derivatives; legacy, external and local previews retain their URLs', () => {
  assert.equal(propertyPhotoUrl(base + 'photo.jpg', 'thumbnail'), base + 'thumb.webp')
  assert.equal(propertyPhotoUrl(base + 'photo.webp', 'card'), base + 'card.webp')
  assert.equal(propertyPhotoUrl(base + 'photo.jpg', 'full'), base + 'photo.jpg')
  for (const url of ['blob:preview', 'https://example.com/photo.jpg', base.replace(/v1-[^/]+\/$/, '') + 'legacy.jpg']) {
    assert.equal(propertyPhotoUrl(url, 'thumbnail'), url)
  }
  assert.equal(propertyPhotoPaths('advisor/v1-12345678-1234-4234-8234-123456789abc/photo.jpg').length, 3)
  assert.deepEqual(propertyPhotoPaths('advisor/legacy.jpg'), ['advisor/legacy.jpg'])
})

test('small photos keep the exact full bytes; derivatives keep aspect ratio and never upscale', async () => {
  const bytes = await sharp({ create: { width: 200, height: 100, channels: 3, background: 'blue' } }).jpeg().toBuffer()
  const result = await createPropertyPhotoVariants({ bytes, type: 'image/jpeg' })
  assert.deepEqual(result.full.bytes, bytes)
  assert.equal(result.full.type, 'image/jpeg')
  for (const variant of [result.thumbnail, result.card]) {
    const info = await sharp(variant).metadata()
    assert.equal(info.width, 200); assert.equal(info.height, 100); assert.equal(info.format, 'webp')
  }
})

test('large listing photos get smaller full-size WebP while backfill preserves the existing full photo', async () => {
  const source = await readFile('packages/frontend/public/images/discovery-interior.webp')
  const bytes = await sharp(source).png().toBuffer()
  assert.ok(bytes.length > 512 * 1024)
  const result = await createPropertyPhotoVariants({ bytes, type: 'image/png' })
  assert.equal(result.full.type, 'image/webp')
  assert.ok(result.full.bytes.length <= bytes.length * 0.85)
  const thumb = await sharp(result.thumbnail).metadata(), card = await sharp(result.card).metadata()
  assert.equal(thumb.width, 320); assert.equal(card.width, 960)
  const kept = await createPropertyPhotoVariants({ bytes, type: 'image/png' }, true)
  assert.deepEqual(kept.full.bytes, bytes)
})

test('sharing reuses blobs across reopen, selection and title changes and preserves selected order', async t => {
  let requests = 0
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    requests++
    return new Response(url.endsWith('one') ? 'first' : 'second', { headers: { 'content-type': 'image/jpeg' } })
  })
  const first = await preparePropertyPhotos(['one', 'two'], 'Casa', controller().signal)
  const subset = await preparePropertyPhotos(['two'], 'Otro título', controller().signal)
  const reopened = await preparePropertyPhotos(['two', 'one'], 'Casa', controller().signal)
  assert.equal(requests, 2)
  assert.equal(await first[0].text(), 'first')
  assert.equal(await subset[0].text(), 'second')
  assert.match(subset[0].name, /Otro-titulo-1.jpg$/)
  assert.equal(await reopened[0].text(), 'second')
  let sent: unknown
  await sharePreparedPropertyPhotos(reopened, 'Casa', 'Mensaje', { canShare: () => true, share: async data => { sent = data } })
  assert.deepEqual(sent, { files: reopened, title: 'Casa', text: 'Mensaje' })
  const archive = await createPhotoArchive(reopened)
  assert.equal(archive.type, 'application/zip')
  assert.equal(new DataView(await archive.arrayBuffer()).getUint32(0, true), 0x04034b50)
  assert.equal(requests, 2)
})

test('cancelling one selection does not redownload a shared in-flight photo', async t => {
  let finish!: (response: Response) => void
  let requests = 0
  t.mock.method(globalThis, 'fetch', () => { requests++; return new Promise<Response>(resolve => { finish = resolve }) })
  const first = controller(), second = controller()
  const a = getPropertyPhotoBlob('one', first.signal)
  const rejected = assert.rejects(a, { name: 'AbortError' })
  const b = getPropertyPhotoBlob('one', second.signal)
  first.abort()
  finish(new Response('photo', { headers: { 'content-type': 'image/jpeg' } }))
  await rejected
  assert.equal(await (await b).text(), 'photo')
  assert.equal(requests, 1)
})

test('failed downloads can retry; expired and signed-out entries must be downloaded again', async t => {
  let now = Date.now(), requests = 0
  t.mock.method(Date, 'now', () => now)
  t.mock.method(globalThis, 'fetch', async () => {
    requests++
    return requests === 1 ? new Response('', { status: 503 }) : new Response('photo', { headers: { 'content-type': 'image/jpeg' } })
  })
  await assert.rejects(getPropertyPhotoBlob('one', controller().signal))
  await getPropertyPhotoBlob('one', controller().signal)
  await getPropertyPhotoBlob('one', controller().signal)
  assert.equal(requests, 2)
  now += 10 * 60 * 1000 + 1
  await getPropertyPhotoBlob('one', controller().signal)
  clearPropertyPhotoCache()
  await getPropertyPhotoBlob('one', controller().signal)
  assert.equal(requests, 4)
})

test('streamed photos enforce the byte limit even without Content-Length', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({
    start(stream) { stream.enqueue(new Uint8Array(32 * 1024 * 1024 + 1)); stream.close() },
  }), { headers: { 'content-type': 'image/jpeg' } }))
  await assert.rejects(getPropertyPhotoBlob('huge', controller().signal), /32 MB/)
})

test('uploads publish all three versioned files with seven-day cache and roll back a partial failure', async t => {
  const uploads: { path: string; options: { cacheControl: string; upsert: boolean } }[] = []
  const removed: string[][] = []
  let shouldFail = false, registered = 0
  const bucket = {
    getPublicUrl: (path: string) => ({ data: { publicUrl: 'https://test.supabase.co/storage/v1/object/public/properties/' + path } }),
    upload: async (path: string, _bytes: Buffer, options: { cacheControl: string; upsert: boolean }) => {
      uploads.push({ path, options }); return { error: shouldFail && path.endsWith('thumb.webp') ? { message: 'test failure' } : null }
    },
    remove: async (paths: string[]) => { removed.push(paths); return { error: null } },
  }
  t.mock.method(supabase.storage, 'getBucket', async () => ({ data: { name: 'properties' }, error: null }))
  t.mock.method(supabase.storage, 'from', () => bucket)
  const originalCreate = prisma.propertyImage.create
  // Prisma delegates expose methods through a proxy rather than own descriptors.
  prisma.propertyImage.create = (async () => { registered++; return {} }) as typeof originalCreate
  t.after(() => { prisma.propertyImage.create = originalCreate })
  const bytes = await sharp({ create: { width: 30, height: 20, channels: 3, background: 'blue' } }).jpeg().toBuffer()
  const url = await propertyImageService.upload({ bytes, type: 'image/jpeg' }, 'advisor')
  assert.match(url, /\/v1-[^/]+\/photo.jpg$/)
  assert.equal(uploads.length, 3); assert.equal(registered, 1)
  assert.ok(uploads.every(file => file.options.cacheControl === String(PROPERTY_IMAGE_CACHE_SECONDS) && file.options.upsert === false))
  shouldFail = true
  await assert.rejects(propertyImageService.upload({ bytes, type: 'image/jpeg' }, 'advisor'), /test failure/)
  assert.equal(registered, 1)
  assert.deepEqual(removed[0].sort(), uploads.slice(3).map(file => file.path).sort())
})
