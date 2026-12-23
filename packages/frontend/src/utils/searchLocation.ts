import type { MapboxPlace } from './mapboxAddress'
import type { SavedPropertyZone } from '@/services/propertyLocation'

const emptyLocation = {
  city: undefined, zone: undefined, location: undefined, locationQuery: undefined,
  west: undefined, south: undefined, east: undefined, north: undefined,
}

export function typedPropertyLocation(value: string, city?: string) {
  return { ...emptyLocation, city, locationQuery: value || undefined }
}

export function savedPropertyLocation({ city, zone }: SavedPropertyZone) {
  return { ...emptyLocation, city, zone }
}

export function mapboxPropertyLocation(place: MapboxPlace, city?: string) {
  if (place.place_type?.includes('place')) {
    return { ...emptyLocation, city: place.text || place.place_name.split(',')[0].trim() }
  }
  return { ...emptyLocation, city, location: place.place_name, ...boundsForPlace(place) }
}

export interface SearchBounds { west: number; south: number; east: number; north: number }

export function validSearchBounds(value: Partial<SearchBounds>): value is SearchBounds {
  return [value.west, value.south, value.east, value.north].every(n => typeof n === 'number' && Number.isFinite(n)) &&
    value.west! >= -180 && value.east! <= 180 && value.south! >= -85 && value.north! <= 85 &&
    value.west! < value.east! && value.south! < value.north!
}

export function boundsForPlace(place: MapboxPlace): SearchBounds {
  if (place.bbox && !place.place_type?.some(type => type === 'address' || type === 'street')) {
    const [west, south, east, north] = place.bbox
    const bounds = { west, south, east, north }
    if (validSearchBounds(bounds)) return bounds
  }
  // Search an area extending 2 km in each direction from the selected address.
  const [longitude, latitude] = place.center
  const distance = place.place_type?.includes('place') ? 8000 : 2000
  const latDelta = distance / 111320
  const lngDelta = latDelta / Math.cos(latitude * Math.PI / 180)
  return { west: longitude - lngDelta, south: latitude - latDelta, east: longitude + lngDelta, north: latitude + latDelta }
}
