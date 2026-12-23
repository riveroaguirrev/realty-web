import { isParkingCount } from '@shared/propertyParking'
import { validSearchBounds } from './searchLocation'
import { propertyOperation, propertyOperationColor } from './propertyOperations'
import { radiusPolygon } from './mapGeometry'
import type { PropertyCardProps } from '@/components/property/PropertyCard'
import type { SearchFilters } from '@/components/property/SearchFilters'

export interface MapProperty extends PropertyCardProps {
  latitude: number
  longitude: number
  isExclusive: boolean
  locationMode: string
  locationRadiusMeters: number
  region: string
}
export interface MapBounds { west: number; east: number; south: number; north: number }

export function readMapFilters(params: URLSearchParams): SearchFilters {
  const filters: SearchFilters = {}
  for (const key of ['city', 'region', 'type', 'operation', 'currency', 'location', 'zone', 'locationQuery'] as const) {
    const value = params.get(key)?.trim()
    if (value) filters[key] = value
  }
  for (const key of ['priceMin', 'priceMax', 'bedroomsMin', 'bedroomsMax', 'bathroomsMin', 'bathroomsMax', 'areaMin', 'areaMax'] as const) {
    const value = params.get(key)
    if (value?.trim() && Number.isFinite(Number(value)) && Number(value) >= 0) filters[key] = Number(value)
  }
  const parking = params.get('parkingMin')?.trim()
  if (parking && isParkingCount(Number(parking))) filters.parkingMin = Number(parking)
  const bounds = Object.fromEntries(['west', 'south', 'east', 'north'].map(key => [key, params.get(key)?.trim() ? Number(params.get(key)) : undefined]))
  if (validSearchBounds(bounds)) Object.assign(filters, bounds)
  else delete filters.location
  return filters
}

export function readExploreFilters(params: URLSearchParams): SearchFilters {
  const filters = readMapFilters(params)
  for (const key of ['priceMin', 'bedroomsMax', 'bathroomsMax', 'areaMax'] as const) delete filters[key]
  for (const key of ['bedroomsMin', 'bathroomsMin'] as const) {
    const count = filters[key]
    if (!Number.isSafeInteger(count) || count === 0) delete filters[key]
  }
  return filters
}

export function inMapBounds(property: MapProperty, bounds: MapBounds): boolean {
  const longitude = ((property.longitude + 180) % 360 + 360) % 360 - 180
  const west = ((bounds.west + 180) % 360 + 360) % 360 - 180
  const east = ((bounds.east + 180) % 360 + 360) % 360 - 180
  const withinLongitude = bounds.east - bounds.west >= 360 || (west <= east ? longitude >= west && longitude <= east : longitude >= west || longitude <= east)
  return property.latitude >= bounds.south && property.latitude <= bounds.north && withinLongitude
}

export function mapFeatureCollection(properties: MapProperty[]): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return { type: 'FeatureCollection', features: properties.filter(p => Number.isFinite(p.latitude) && Number.isFinite(p.longitude)).map(p => ({
    type: 'Feature', geometry: { type: 'Point', coordinates: [p.longitude, p.latitude] },
    properties: { id: p.id, operation: propertyOperation(p.operation), color: propertyOperationColor(p.operation), exact: p.isExclusive && p.locationMode === 'EXACT', price: new Intl.NumberFormat('es-BO', { maximumFractionDigits: 0, notation: 'compact' }).format(Number(p.price)), currency: p.currency || 'USD' },
  })) }
}

export function mapAreaFeature(property: MapProperty): GeoJSON.Feature<GeoJSON.Polygon> {
  return {
    ...radiusPolygon(property.longitude, property.latitude, property.locationRadiusMeters || 500),
    properties: { id: property.id, operation: propertyOperation(property.operation), color: propertyOperationColor(property.operation) },
  }
}
