const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
function loadUtility(name, dependencies = {}) {
  const source = fs.readFileSync(path.resolve(__dirname, '../src/utils', name + '.ts'), 'utf8')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } })
  const loaded = { exports: {} }
  new Function('require', 'module', 'exports', outputText)(id => {
    if (Object.hasOwn(dependencies, id)) return dependencies[id]
    throw new Error(id)
  }, loaded, loaded.exports)
  return loaded.exports
}

const locations = loadUtility('searchLocation')
const { readMapFilters, readExploreFilters, inMapBounds, mapFeatureCollection } = loadUtility('propertyMap', {
  './searchLocation': locations,
  '@shared/propertyParking': loadUtility('../../../shared/src/propertyParking'),
  './propertyOperations': loadUtility('propertyOperations'),
  './mapGeometry': loadUtility('mapGeometry'),
})

test('map starts with every property type, including residential listings', () => {
  assert.deepEqual(readMapFilters(new URLSearchParams()), {})
  assert.deepEqual(readMapFilters(new URLSearchParams('type=')), {})
  assert.equal(readMapFilters(new URLSearchParams('type=RESIDENTIAL')).type, 'RESIDENTIAL')
})
test('shared map filters retain zero, decimal budgets and operation, ignoring malformed numbers', () => {
  assert.deepEqual(readMapFilters(new URLSearchParams('operation=RENTAL&currency=BOB&priceMin=0&priceMax=1500.50&areaMin=invalid&areaMax=-3&bedroomsMin=')), { operation: 'RENTAL', currency: 'BOB', priceMin: 0, priceMax: 1500.5 })
})
test('visible-area filtering handles world wrap and the antimeridian', () => {
  assert.equal(inMapBounds({ longitude: -66.15, latitude: -17.39 }, { west: -67, east: -65, south: -18, north: -17 }), true)
  assert.equal(inMapBounds({ longitude: -66.15, latitude: -19 }, { west: -67, east: -65, south: -18, north: -17 }), false)
  assert.equal(inMapBounds({ longitude: -175, latitude: 0 }, { west: 170, east: 190, south: -5, north: 5 }), true)
  assert.equal(inMapBounds({ longitude: 0, latitude: 0 }, { west: 170, east: 190, south: -5, north: 5 }), false)
  assert.equal(inMapBounds({ longitude: 0, latitude: 0 }, { west: -200, east: 200, south: -5, north: 5 }), true)
})
test('map features use public coordinates and no addresses or contact details', () => {
  const data = mapFeatureCollection([{ id: 'test', latitude: -17, longitude: -66, price: 1000, currency: 'BOB', address: 'Private', phone: 'Private' }])
  assert.deepEqual(data.features[0].geometry.coordinates, [-66, -17])
  assert.equal(data.features[0].properties.id, 'test')
  assert.equal(JSON.stringify(data).includes('Private'), false)
})

test('selected Mapbox areas retain their bounds across reloads, invalid and partial boxes are discarded', () => {
  const query = new URLSearchParams('location=Cochabamba&west=-66.3&south=-17.5&east=-66&north=-17.2')
  assert.deepEqual(readMapFilters(query), { location: 'Cochabamba', west: -66.3, south: -17.5, east: -66, north: -17.2 })
  for (const bad of ['west=&south=-17.5&east=-66&north=-17.2', 'west=-66&south=-17.5&east=-67&north=-17.2', 'west=-200&south=-17.5&east=-66&north=-17.2', 'west=-66.3', 'west=NaN&south=-17.5&east=-66&north=-17.2']) {
    assert.deepEqual(readMapFilters(new URLSearchParams(`location=Test&${bad}`)), {})
  }
})
test('Mapbox neighborhood search uses its bbox or a geographic fallback around the center', () => {
  const { boundsForPlace, validSearchBounds } = locations
  assert.deepEqual(boundsForPlace({ center: [-66.15, -17.39], bbox: [-66.2, -17.4, -66.1, -17.3] }), { west: -66.2, south: -17.4, east: -66.1, north: -17.3 })
  const result = boundsForPlace({ center: [-66.15, -17.39], place_type: ['neighborhood'] })
  assert.equal(validSearchBounds(result), true)
  assert.ok(result.west < -66.15 && result.east > -66.15 && result.south < -17.39 && result.north > -17.39)
})

test('map and grid keep the parking minimum when restoring search filters', () => {
  assert.deepEqual(readMapFilters(new URLSearchParams('parkingMin=2')), { parkingMin: 2 })
  assert.deepEqual(readMapFilters(new URLSearchParams('parkingMin=1.5')), {})
})

test('Explore restores only filters with visible controls', () => {
  const query = new URLSearchParams('priceMin=100&priceMax=1500.50&bedroomsMin=2&bedroomsMax=3&bathroomsMin=1&bathroomsMax=2&areaMin=45&areaMax=100&parkingMin=2')
  assert.deepEqual(readExploreFilters(query), { priceMax: 1500.5, bedroomsMin: 2, bathroomsMin: 1, areaMin: 45, parkingMin: 2 })
  assert.equal(readMapFilters(query).areaMax, 100)
  assert.deepEqual(readExploreFilters(new URLSearchParams('bedroomsMin=0&bathroomsMin=1.5')), {})
  assert.deepEqual(readExploreFilters(new URLSearchParams('bedroomsMin=7')), { bedroomsMin: 7 })
})

test('a saved zone survives navigation to and from the map without geographic bounds', () => {
  const location = locations.savedPropertyLocation({ city: 'Cochabamba', zone: 'Queru Queru' })
  const params = new URLSearchParams(Object.entries(location).filter(([, value]) => value !== undefined))
  assert.deepEqual(readMapFilters(params), { city: 'Cochabamba', zone: 'Queru Queru' })
  assert.deepEqual(readExploreFilters(params), { city: 'Cochabamba', zone: 'Queru Queru' })
})

test('a Mapbox address produces a nearby area and clears any selected zone', () => {
  const location = locations.mapboxPropertyLocation({
    center: [-66.153, -17.373], place_type: ['address'], place_name: 'Parque Fidel Anze Norte 555, Cochabamba',
  })
  assert.equal(location.zone, undefined)
  assert.equal(location.locationQuery, undefined)
  assert.equal(locations.validSearchBounds(location), true)
  assert.ok(location.west < -66.153 && location.east > -66.153)
})
