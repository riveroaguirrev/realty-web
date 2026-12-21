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
