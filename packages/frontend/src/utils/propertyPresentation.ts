export { PROPERTY_TYPE_LABELS as PROPERTY_TYPES, PROPERTY_TYPE_OPTIONS } from '@shared/propertyTypes'
export const formatPrice = (price: number | string, currency = 'USD') => new Intl.NumberFormat('es-BO', { style: 'currency', currency, maximumFractionDigits: 0 }).format(Number(price))
