const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
function load(relative, dependencies) {
  const source = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, relative), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const loaded = { exports: {} }
  new Function('require', 'module', 'exports', source)(id => dependencies[id] || {}, loaded, loaded.exports)
  return loaded.exports
}
const permissions = load('../src/lib/permissions.ts', { '@shared/types': { UserRole: { BUYER: 'BUYER' }, Permission: { ORG_ADMIN: 'ORG_ADMIN' } } })
const location = load('../src/utils/propertyLocation.ts', {})
test('map discovery covers the filtered search independently of pagination and protects approximate addresses', async () => {
  let query
  const counts = []
  const { propertyService } = load('../src/services/property.service.ts', {
    '@/lib/permissions': permissions,
    '@/utils/propertyLocation': location,
    '@/lib/prisma': { prisma: { property: {
      findMany: async args => { query = args; return [{ id: 'residential', isExclusive: false, locationMode: 'RADIUS', address: 'Private street', latitude: -17.39, longitude: -66.15 }] },
      count: async args => { counts.push(args); return args.where.latitude ? 25 : 27 },
    } } },
  })
  const result = await propertyService.searchProperties({ mapView: true, page: 3, pageSize: 12, type: 'RESIDENTIAL', city: ' Cochabamba ', operation: 'RENTAL', currency: 'BOB', priceMin: 0, priceMax: 1500.5, areaMin: 40 })
  assert.equal(query.skip, undefined)
  assert.equal(query.take, 2000)
  assert.equal(query.where.status, 'AVAILABLE')
  assert.equal(query.where.type, 'RESIDENTIAL')
  assert.equal(query.where.operation, 'RENTAL')
  assert.equal(query.where.currency, 'BOB')
  assert.deepEqual(query.where.city, { contains: 'Cochabamba', mode: 'insensitive' })
  assert.deepEqual(query.where.price, { gte: 0, lte: 1500.5 })
  assert.deepEqual(query.where.areaSquareMeters, { gte: 40 })
  assert.deepEqual(query.where.latitude, { not: null, gte: -85, lte: 85 })
  assert.equal(counts[0].where.latitude, undefined)
  assert.equal(result.total, 27)
  assert.equal(result.locatedTotal, 25)
  assert.equal(result.properties[0].address, 'Zona aproximada')
  assert.equal(query.select.advisor, undefined)
})

test('Mapbox geographic bounds constrain discovery and counts in both map and grid modes', async () => {
  for (const mapView of [true, false]) {
    let query
    const counts = []
    const { propertyService } = load('../src/services/property.service.ts', {
      '@/lib/permissions': permissions,
      '@/utils/propertyLocation': location,
      '@/lib/prisma': { prisma: { property: {
        findMany: async args => { query = args; return [] },
        count: async args => { counts.push(args.where); return 0 },
      } } },
    })
    await propertyService.searchProperties({ mapView, west: -66.3, east: -66.1, south: -17.5, north: -17.2, type: 'APARTMENT', parkingMin: 2 })
    assert.equal(query.where.longitude.gte, -66.3)
    assert.equal(query.where.longitude.lte, -66.1)
    assert.equal(query.where.latitude.gte, -17.5)
    assert.equal(query.where.latitude.lte, -17.2)
    assert.equal(query.where.type, 'APARTMENT')
    assert.deepEqual(query.where.parking, { gte: 2 })
    assert.ok(counts.every(where => where.longitude.gte === -66.3 && where.latitude.lte === -17.2))
  }
})

test('a legacy garage can match a one-space filter without overriding audience restrictions', async () => {
  let where
  const { propertyService } = load('../src/services/property.service.ts', {
    '@/lib/permissions': permissions,
    '@/utils/propertyLocation': location,
    '@/lib/prisma': { prisma: { property: {
      findMany: async args => { where = args.where; return [] },
      count: async () => 0,
    } } },
  })
  await propertyService.searchProperties({ parkingMin: 1 })
  assert.deepEqual(where.OR, [{ visibility: 'PUBLIC' }])
  assert.deepEqual(where.AND, [{ OR: [{ parking: { gte: 1 } }, { parking: null, hasGarage: true }] }])
})

test('zone suggestions come from available properties visible to the viewer', async () => {
  let grouping
  const viewer = { id: 'advisor', organizationId: 'org' }
  const { propertyService } = load('../src/services/property.service.ts', {
    '@/lib/permissions': permissions,
    '@/lib/prisma': { prisma: { property: {
      groupBy: async args => {
        grouping = args
        return [{ city: 'Cochabamba', region: 'Queru Queru' }, { city: 'COCHABAMBA', region: 'queru queru' }]
      },
    } } },
  })
  assert.deepEqual(await propertyService.suggestZones(viewer, 'Queru', 'Cochabamba'), [
    { city: 'Cochabamba', zone: 'Queru Queru' },
  ])
  assert.equal(grouping.where.status, 'AVAILABLE')
  assert.deepEqual(grouping.where.OR, [
    { visibility: 'PUBLIC' }, { advisorId: 'advisor' }, { visibility: 'ORGANIZATION', organizationId: 'org' },
  ])
  assert.deepEqual(grouping.where.region, { contains: 'Queru', mode: 'insensitive' })
  assert.deepEqual(grouping.where.city, { equals: 'Cochabamba', mode: 'insensitive' })
})

test('a selected zone matches the recorded name without coordinates and typed text keeps audience restrictions', async () => {
  let where
  const { propertyService } = load('../src/services/property.service.ts', {
    '@/lib/permissions': permissions,
    '@/utils/propertyLocation': location,
    '@/lib/prisma': { prisma: { property: {
      findMany: async args => { where = args.where; return [] },
      count: async () => 0,
    } } },
  })
  await propertyService.searchProperties({ city: 'Cochabamba', zone: 'Queru Queru' })
  assert.equal(where.latitude, undefined)
  assert.deepEqual(where.AND, [{ region: { equals: 'Queru Queru', mode: 'insensitive' } }])

  await propertyService.searchProperties({ locationQuery: 'Queru', parkingMin: 1 })
  assert.deepEqual(where.OR, [{ visibility: 'PUBLIC' }])
  assert.deepEqual(where.AND, [
    { OR: [
      { city: { contains: 'Queru', mode: 'insensitive' } },
      { region: { contains: 'Queru', mode: 'insensitive' } },
    ] },
    { OR: [{ parking: { gte: 1 } }, { parking: null, hasGarage: true }] },
  ])
})

test('reverse zone prefers the Geoapify district and skips the provider when configuration is missing', async t => {
  const previousKey = process.env.GEOAPIFY_API_KEY
  t.after(() => {
    if (previousKey === undefined) delete process.env.GEOAPIFY_API_KEY
    else process.env.GEOAPIFY_API_KEY = previousKey
  })
  const fetchGeoapify = t.mock.method(globalThis, 'fetch', async () => Response.json({
    results: [{ country_code: 'bo', city: 'Cochabamba', district: 'Recoleta', suburb: 'Adela Zamudio' }],
  }))
  const { POST } = load('../src/app/api/properties/reverse-zone/route.ts', {
    'next/server': { NextResponse: Response },
    zod: require('zod'),
    '@/lib/auth-route': { errorResponse: error => { throw error } },
    '@/middleware/auth': { requireUser: async () => ({ id: 'advisor' }) },
    '@/services/session.service': { rateLimit: async () => {} },
  })
  const request = () => new Request('http://localhost/api/properties/reverse-zone', {
    method: 'POST', body: JSON.stringify({ latitude: -17.378453, longitude: -66.1518096 }),
  })
  delete process.env.GEOAPIFY_API_KEY
  assert.deepEqual((await (await POST(request())).json()).data, { neighborhood: null })
  assert.equal(fetchGeoapify.mock.callCount(), 0)

  process.env.GEOAPIFY_API_KEY = 'test'
  const response = await POST(request())
  assert.deepEqual((await response.json()).data, { neighborhood: 'Recoleta' })
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  const [url] = fetchGeoapify.mock.calls[0].arguments
  const params = new URL(url).searchParams
  assert.equal(params.get('lat'), '-17.378453')
  assert.equal(params.get('lon'), '-66.1518096')
})
