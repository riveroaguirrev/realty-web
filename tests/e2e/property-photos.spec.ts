import { test, expect } from '@playwright/test'
import { build } from 'esbuild'
import sharp from 'sharp'
import path from 'node:path'
import fs from 'node:fs/promises'

let html: string, script: string, css: string
const files: Record<string, Buffer> = {}
test.beforeAll(async () => {
  const fixture = path.resolve('tests/helpers/property-map-fixture.tsx')
  const output = await build({
    entryPoints: ['tests/helpers/property-photo-harness.tsx'], bundle: true, write: false,
    outfile: 'harness.js', format: 'iife', jsx: 'automatic',
    tsconfig: 'packages/frontend/tsconfig.json', define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{ name: 'map-provider-fixture', setup(builder) {
      builder.onResolve({ filter: /^\.\/MapboxPropertyLocationMap$/ }, () => ({ path: fixture }))
    } }],
  })
  script = output.outputFiles.find(file => file.path.endsWith('.js'))!.text
  css = (output.outputFiles.find(file => file.path.endsWith('.css'))?.text ?? '') +
    'body{margin:20px;font-family:sans-serif}main{max-width:800px}.gallery-main{width:100%;height:240px;object-fit:contain}' +
    '.gallery-thumbs{display:flex;gap:4px;overflow:auto}.gallery-thumbs button{flex:0 0 65px}.gallery-thumbs img{width:60px;height:45px;object-fit:cover}'
  html = '<!doctype html><html><head><link rel="stylesheet" href="/harness.css"></head><body><div id="root"></div><script src="/harness.js"></script></body></html>'
  files['photo.jpg'] = await sharp('packages/frontend/public/images/discovery-interior.webp').jpeg({ quality: 95 }).toBuffer()
  files['thumb.webp'] = await sharp(files['photo.jpg']).resize({ width: 320 }).webp({ quality: 80 }).toBuffer()
})

test.beforeEach(async ({ page }) => {
  await page.route('https://realty-photo-tests.invalid/**', route => {
    const pathname = new URL(route.request().url()).pathname
    return route.fulfill({ contentType: pathname.endsWith('.js') ? 'application/javascript' : pathname.endsWith('.css') ? 'text/css' : 'text/html',
      body: pathname.endsWith('.js') ? script : pathname.endsWith('.css') ? css : html })
  })
  await page.route('https://photo-test.supabase.co/**', route => {
    const url = route.request().url(), name = url.split('/').at(-1)!
    if (url.includes('000000000099/thumb')) return route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' } })
    return route.fulfill({ body: files[name] ?? files['photo.jpg'], contentType: name.endsWith('.webp') ? 'image/webp' : 'image/jpeg',
      headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=604800' } })
  })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })
    Object.defineProperty(navigator, 'share', { value: async (data: ShareData) => {
      (window as unknown as { shared: unknown }).shared = { names: data.files?.map(file => file.name), sizes: data.files?.map(file => file.size), text: data.text }
    }, configurable: true })
  })
  await page.goto('https://realty-photo-tests.invalid/')
})

test('ten-photo gallery downloads only the selected full image and real thumbnails', async ({ page }) => {
  const fullRequests: string[] = []
  await expect(page.locator('.gallery-main')).toBeVisible()
  await expect(page.locator('.gallery-main')).toHaveJSProperty('complete', true)
  const sources = await page.locator('.gallery-thumbs img').evaluateAll(images => images.map(image => (image as HTMLImageElement).src))
  expect(sources).toHaveLength(10)
  expect(sources.every(source => source.endsWith('/thumb.webp'))).toBeTruthy()
  const initial = await page.evaluate(() => performance.getEntriesByType('resource').map(entry => entry.name).filter(name => name.endsWith('/photo.jpg')))
  expect(initial).toHaveLength(1)
  page.on('request', request => { if (request.url().endsWith('/photo.jpg')) fullRequests.push(request.url()) })
  await page.getByRole('button', { name: 'Ver fotografía 2', exact: true }).click()
  await expect(page.locator('.gallery-main')).toHaveAttribute('src', /000000000001\/photo.jpg$/)
  await expect.poll(() => fullRequests.length).toBe(1)
})

test('reopening share and changing selections reuse downloads and share only selected full files', async ({ page }) => {
  let requests = 0
  page.on('request', request => { if (request.resourceType() === 'fetch' && request.url().endsWith('/photo.jpg')) requests++ })
  await page.getByRole('button', { name: 'Compartir propiedad', exact: true }).click()
  await expect(page.getByText('10 fotos listas', { exact: true })).toBeVisible()
  expect(requests).toBe(10)
  await page.getByLabel('Incluir fotografía 2', { exact: true }).uncheck({ force: true })
  await expect(page.getByText('9 fotos listas', { exact: true })).toBeVisible()
  expect(requests).toBe(10)
  await page.getByRole('button', { name: 'Compartir por WhatsApp', exact: true }).click()
  const sent = await page.evaluate(() => (window as unknown as { shared: { names: string[]; sizes: number[] } }).shared)
  expect(sent.names).toHaveLength(9)
  expect(sent.sizes.every(size => size === files['photo.jpg'].length)).toBeTruthy()
  await page.getByRole('button', { name: 'Cerrar compartir propiedad' }).click()
  await page.getByRole('button', { name: 'Compartir propiedad', exact: true }).click()
  await expect(page.getByText('10 fotos listas', { exact: true })).toBeVisible()
  expect(requests).toBe(10)
})

test('ZIP uses prepared full photos and logout clears the in-memory cache', async ({ page }) => {
  let requests = 0
  page.on('request', request => { if (request.resourceType() === 'fetch' && request.url().endsWith('/photo.jpg')) requests++ })
  await page.getByRole('button', { name: 'Compartir propiedad', exact: true }).click()
  await expect(page.getByText('10 fotos listas', { exact: true })).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Descargar fotos', exact: true }).click()
  const zip = await download
  expect(zip.suggestedFilename()).toMatch(/\.zip$/)
  const content = await fs.readFile((await zip.path())!)
  expect(content.readUInt32LE(0)).toBe(0x04034b50)
  expect(requests).toBe(10)
  await page.getByRole('button', { name: 'Cerrar compartir propiedad' }).click()
  await page.getByRole('button', { name: 'Simular cierre de sesión' }).click()
  await page.getByRole('button', { name: 'Compartir propiedad', exact: true }).click()
  await expect(page.getByText('10 fotos listas', { exact: true })).toBeVisible()
  expect(requests).toBe(20)
})

test('map code loads on visibility once and updates reuse its instance', async ({ page }) => {
  expect(await page.evaluate(() => window.photoMapImports ?? 0)).toBe(0)
  await page.getByRole('region', { name: 'Mapa de prueba' }).scrollIntoViewIfNeeded()
  await expect(page.getByRole('region', { name: 'Mapa inicializado' })).toBeVisible()
  expect(await page.evaluate(() => window.photoMapImports)).toBe(1)
  expect(await page.evaluate(() => window.photoMapMounts)).toBe(1)
  await page.getByRole('button', { name: 'Cambiar operación' }).click()
  await page.getByRole('region', { name: 'Mapa de prueba' }).scrollIntoViewIfNeeded()
  expect(await page.evaluate(() => window.photoMapMounts)).toBe(1)
})

test('missing derivatives fall back to full photos and legacy photos remain visible', async ({ page }) => {
  const missing = page.getByAltText('Variante faltante')
  await missing.scrollIntoViewIfNeeded()
  await expect(missing).toHaveAttribute('src', /000000000099\/photo.jpg$/)
  await expect(missing).toHaveJSProperty('naturalWidth', 2000)
  await expect(page.getByAltText('Foto anterior')).toHaveAttribute('src', /\/legacy.jpg$/)
  await expect(page.getByAltText('Foto anterior')).toHaveJSProperty('naturalWidth', 2000)
})
