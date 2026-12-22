export const PROPERTY_TYPE_IDS = ['HOUSE', 'APARTMENT', 'COMMERCIAL', 'OFFICE', 'INDUSTRIAL', 'LAND'] as const

export type SelectablePropertyType = typeof PROPERTY_TYPE_IDS[number]

const labels: Record<SelectablePropertyType, string> = {
  HOUSE: 'Casa',
  APARTMENT: 'Departamento',
  COMMERCIAL: 'Local comercial',
  OFFICE: 'Oficina',
  INDUSTRIAL: 'Galpón',
  LAND: 'Terreno',
}

export const PROPERTY_TYPE_OPTIONS: [SelectablePropertyType, string][] =
  PROPERTY_TYPE_IDS.map(type => [type, labels[type]])

export const PROPERTY_TYPE_LABELS: Record<string, string> = {
  ...labels,
  RESIDENTIAL: 'Tipo por actualizar',
}

export function isSelectablePropertyType(value: unknown): value is SelectablePropertyType {
  return PROPERTY_TYPE_IDS.some(type => type === value)
}
