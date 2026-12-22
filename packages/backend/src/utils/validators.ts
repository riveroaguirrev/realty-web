import { emailSchema, passwordSchema, registerSchema, loginSchema } from '@shared/validation/auth'
import { isSelectablePropertyType } from '@shared/propertyTypes'
import type { PropertyStatus, PropertyType } from '@prisma/client'
import { isParkingCount } from '@shared/propertyParking'
import { isPropertyStatus } from '@shared/propertyStatus'

export const validateEmail = (value: unknown) => emailSchema.safeParse(value).success
export const validatePassword = (value: unknown) => passwordSchema.safeParse(value).success
const validate = (schema: typeof registerSchema | typeof loginSchema, payload: unknown) => {
  const result = schema.safeParse(payload)
  return { isValid: result.success, errors: result.success ? [] : result.error.issues.map((issue) => issue.message) }
}
export const validateSignUp = (payload: unknown) => validate(registerSchema, payload)
export const validateLogin = (payload: unknown) => validate(loginSchema, payload)

const MAX_PROPERTY_IMAGES = 20

export interface PropertyInput {
  visibility?: 'PUBLIC' | 'ORGANIZATION'
  title: string
  description?: string
  type: PropertyType
  operation: 'SALE' | 'RENTAL' | 'ANTICRETIC'
  price: number
  currency: 'USD' | 'BOB'
  furnished: 'UNFURNISHED' | 'PARTIALLY_FURNISHED' | 'FULLY_FURNISHED'
  petsAllowed: boolean
  expensesIncluded: boolean
  wifiIncluded: boolean
  commissionPercentage: number
  address: string
  city: string
  region: string
  bedrooms?: number
  bathrooms?: number
  parking?: number | null
  hasGarden?: boolean | null
  hasPool?: boolean | null
  hasBarbecue?: boolean | null
  hasGym?: boolean | null
  hasCommunityRoom?: boolean | null
  areaSquareMeters?: number
  images: string[]
  status?: PropertyStatus
  isExclusive: boolean
  locationMode: 'EXACT' | 'RADIUS'
  locationRadiusMeters: number
  latitude: number | null
  longitude: number | null
}

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0

const isNonNegativeNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0

const validateOptionalCount = (value: unknown, label: string, errors: string[]): number | undefined => {
  if (value === undefined || value === null) return undefined
  if (!isNonNegativeNumber(value) || !Number.isInteger(value)) {
    errors.push(`${label} must be a non-negative whole number`)
    return undefined
  }
  return value
}

export const validatePropertyInput = (payload: any) => {
  const errors: string[] = []
  const body = payload ?? {}
  if (body.visibility !== undefined && !['PUBLIC', 'ORGANIZATION'].includes(body.visibility)) errors.push('Selecciona una visibilidad válida')
  const operation = body.operation ?? 'SALE'
  const currency = body.currency ?? 'USD'
  const furnished = body.furnished ?? 'UNFURNISHED'
  const petsAllowed = body.petsAllowed ?? false
  const expensesIncluded = body.expensesIncluded ?? false
  const wifiIncluded = body.wifiIncluded ?? false
  const commissionPercentage = body.commissionPercentage ?? 0
  if (!['SALE', 'RENTAL', 'ANTICRETIC'].includes(operation)) errors.push('Selecciona el tipo de operación')
  if (!['USD', 'BOB'].includes(currency)) errors.push('La moneda debe ser USD o BOB')
  if (!['UNFURNISHED', 'PARTIALLY_FURNISHED', 'FULLY_FURNISHED'].includes(furnished)) errors.push('Selecciona si está amoblado')
  for (const [value, label] of [[petsAllowed, 'mascotas'], [expensesIncluded, 'expensas'], [wifiIncluded, 'wifi']] as const) {
    if (typeof value !== 'boolean') errors.push(`La opción de ${label} no es válida`)
  }
  if (typeof commissionPercentage !== 'number' || !Number.isFinite(commissionPercentage) || commissionPercentage < 0 || commissionPercentage > 100) errors.push('La comisión debe estar entre 0 y 100%')
  const isExclusive = body.isExclusive ?? false
  const locationMode = body.locationMode ?? 'RADIUS'
  const locationRadiusMeters = body.locationRadiusMeters ?? 500
  const latitude = body.latitude ?? null
  const longitude = body.longitude ?? null
  if (typeof isExclusive !== 'boolean') errors.push('Indica si la propiedad tiene exclusiva')
  if (!['EXACT', 'RADIUS'].includes(locationMode)) errors.push('Modalidad de ubicación inválida')
  if (locationMode === 'EXACT' && isExclusive !== true) errors.push('Sin exclusiva solo puedes publicar una zona con radio')
  if (!Number.isInteger(locationRadiusMeters) || locationRadiusMeters < 100 || locationRadiusMeters > 1000) {
    errors.push('El radio debe estar entre 100 y 1000 metros')
  }
  if ((latitude === null) !== (longitude === null) ||
      (latitude !== null && (typeof latitude !== 'number' || !Number.isFinite(latitude) || Math.abs(latitude) > 85)) ||
      (longitude !== null && (typeof longitude !== 'number' || !Number.isFinite(longitude) || Math.abs(longitude) > 180))) {
    errors.push('Selecciona una ubicación válida en el mapa')
  }

  if (!isNonEmptyString(body.title)) errors.push('Title is required')
  if (!isNonEmptyString(body.address)) errors.push('Address is required')
  if (!isNonEmptyString(body.city)) errors.push('City is required')
  if (!isNonEmptyString(body.region)) errors.push('Region is required')
  if (!isSelectablePropertyType(body.type)) errors.push('Selecciona un tipo de propiedad válido.')
  if (typeof body.price !== 'number' || !Number.isFinite(body.price) || body.price <= 0) {
    errors.push('Price must be greater than 0')
  }

  const bedrooms = validateOptionalCount(body.bedrooms, 'Bedrooms', errors)
  const bathrooms = validateOptionalCount(body.bathrooms, 'Bathrooms', errors)

  const { hasGarden, hasPool, hasBarbecue, hasGym, hasCommunityRoom } = body
  for (const [value, label] of [
    [hasGarden, 'jardín'],
    [hasPool, 'piscina'],
    [hasBarbecue, 'parrillero'],
    [hasGym, 'gimnasio'],
    [hasCommunityRoom, 'salón de copropietarios'],
  ]) {
    if (value != null && typeof value !== 'boolean') errors.push(`Selecciona una opción válida para ${label}.`)
  }

  const parking: unknown = body.parking
  if (parking != null && !isParkingCount(parking)) errors.push('Ingresa una cantidad válida de parqueos.')

  let areaSquareMeters: number | undefined
  if (body.areaSquareMeters !== undefined && body.areaSquareMeters !== null) {
    if (!isNonNegativeNumber(body.areaSquareMeters)) errors.push('Area must be a non-negative number')
    else areaSquareMeters = body.areaSquareMeters
  }

  if (body.status !== undefined && !isPropertyStatus(body.status)) {
    errors.push('Selecciona un estado válido: Disponible, En pausa, Reservada o Cerrada.')
  }

  const images = body.images ?? []
  if (!Array.isArray(images) || images.length > MAX_PROPERTY_IMAGES || !images.every(isNonEmptyString)) {
    errors.push(`Images must be a list of at most ${MAX_PROPERTY_IMAGES} URLs`)
  }

  if (errors.length > 0) return { isValid: false as const, errors }

  const data: PropertyInput = {
    visibility: body.visibility,
    title: body.title.trim(),
    description: isNonEmptyString(body.description) ? body.description.trim() : undefined,
    type: body.type,
    operation,
    price: body.price,
    currency,
    furnished,
    petsAllowed,
    expensesIncluded,
    wifiIncluded,
    commissionPercentage,
    address: body.address.trim(),
    city: body.city.trim(),
    region: body.region.trim(),
    bedrooms,
    bathrooms,
    parking: isParkingCount(parking) ? parking : parking === null ? null : undefined,
    hasGarden,
    hasPool,
    hasBarbecue,
    hasGym,
    hasCommunityRoom,
    areaSquareMeters,
    images,
    status: body.status,
    isExclusive,
    locationMode,
    locationRadiusMeters,
    latitude,
    longitude,
  }
  return { isValid: true as const, errors, data }
}
