const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

// Compile the actual TS modules without adding a runtime dependency to the app.
function loadTS(relative) {
  const filename = path.resolve(__dirname, relative)
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
  const module = { exports: {} }
  new Function('require', 'module', 'exports', source)(id =>
    id === '@shared/types' || id === '../types' || id === './types' ? loadTS('../../shared/src/types/index.ts') : id === '@shared/propertyTypes' ? loadTS('../../shared/src/propertyTypes.ts') : id === '@shared/propertyParking' ? loadTS('../../shared/src/propertyParking.ts') : id === '@shared/propertyStatus' ? loadTS('../../shared/src/propertyStatus.ts') : id === '@shared/validation/auth' ? loadTS('../../shared/src/validation/auth.ts') : require(id), module, module.exports)
  return module.exports
}
const { validatePropertyInput } = loadTS('../src/utils/validators.ts')
const { publicPropertyLocation } = loadTS('../src/utils/propertyLocation.ts')
const valid = { title: 'Casa de prueba', address: 'Dirección privada', city: 'Cochabamba', region: 'Cochabamba', type: 'HOUSE', price: 100000, images: [], latitude: -17.3935, longitude: -66.157, isExclusive: false, locationMode: 'RADIUS', locationRadiusMeters: 500 }

test('exclusive listings allow both exact pins and radius areas', () => {
  for (const locationMode of ['EXACT', 'RADIUS']) {
    assert.equal(validatePropertyInput({ ...valid, isExclusive: true, locationMode }).isValid, true)
  }
})
test('non-exclusive listings cannot bypass radius-only mode through the API', () => {
  assert.equal(validatePropertyInput({ ...valid, locationMode: 'EXACT' }).isValid, false)
  assert.equal(validatePropertyInput({ ...valid, isExclusive: 'true', locationMode: 'EXACT' }).isValid, false)
  assert.equal(validatePropertyInput(valid).isValid, true)
})
test('radius limits and coordinate pairs are validated', () => {
  for (const radius of [0, 99, 1001, 5000, 5001, 100.5, '500', Infinity]) {
    assert.equal(validatePropertyInput({ ...valid, locationRadiusMeters: radius }).isValid, false)
  }
  for (const point of [{latitude: 86}, {longitude: 181}, {latitude: NaN}, {longitude: null}, {latitude: '0'}]) {
    assert.equal(validatePropertyInput({ ...valid, ...point }).isValid, false)
  }
  for (const radius of [100, 1000]) assert.equal(validatePropertyInput({ ...valid, locationRadiusMeters: radius }).isValid, true)
  assert.equal(validatePropertyInput({ ...valid, latitude: 0, longitude: 0 }).isValid, true)
  assert.equal(validatePropertyInput({ ...valid, locationMode: 'OTHER' }).isValid, false)
})
test('legacy listings without a location can still be edited by older clients', () => {
  const { isExclusive, locationMode, locationRadiusMeters, latitude, longitude, ...legacy } = valid
  const result = validatePropertyInput(legacy)
  assert.equal(result.isValid, true)
  assert.equal(result.data.locationMode, 'RADIUS')
  assert.equal(result.data.latitude, null)
})
test('radius listings hide address and external map links for every exclusivity state', () => {
  for (const isExclusive of [true, false]) {
    const original = { ...valid, isExclusive, mapUrl: 'https://maps.example/private', zipCode: '1234' }
    const result = publicPropertyLocation(original)
    assert.equal(result.address, 'Zona aproximada')
    assert.equal(result.mapUrl, null)
    assert.equal(result.zipCode, null)
    assert.equal(result.latitude, original.latitude)
    assert.equal(original.address, 'Dirección privada')
  }
})
test('exact address is visible only for exclusive exact-mode listings', () => {
  assert.equal(publicPropertyLocation({ ...valid, isExclusive: true, locationMode: 'EXACT' }).address, valid.address)
  assert.equal(publicPropertyLocation({ ...valid, locationMode: 'EXACT' }).address, 'Zona aproximada')
})

test('property input preserves explicit zero and null and rejects invalid parking counts', () => {
  assert.equal(validatePropertyInput(valid).data.parking, undefined)
  for (const parking of [null, 0, 2]) assert.equal(validatePropertyInput({ ...valid, parking }).data.parking, parking)
  for (const parking of [-1, 1.5, 2147483648, '2']) assert.equal(validatePropertyInput({ ...valid, parking }).isValid, false)
})

test('property publishing accepts existing commercial and industrial codes and retires the residential option', () => {
  for (const type of ['COMMERCIAL', 'INDUSTRIAL']) {
    assert.equal(validatePropertyInput({ ...valid, type }).data.type, type)
  }
  assert.equal(validatePropertyInput({ ...valid, type: 'RESIDENTIAL' }).isValid, false)
})

test('property amenities distinguish yes, no and unspecified values', () => {
  const fields = ['hasGarden', 'hasPool', 'hasBarbecue', 'hasGym', 'hasCommunityRoom']
  const omitted = validatePropertyInput(valid)

  for (const field of fields) {
    assert.equal(omitted.data[field], undefined)

    for (const value of [true, false, null]) {
      const result = validatePropertyInput({ ...valid, [field]: value })
      assert.equal(result.isValid, true)
      assert.equal(result.data[field], value)
    }

    for (const value of ['false', 0, {}]) {
      assert.equal(validatePropertyInput({ ...valid, [field]: value }).isValid, false)
    }
  }
})
