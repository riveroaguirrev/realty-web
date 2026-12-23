import { MAX_PARKING_COUNT } from '@shared/propertyParking'
import { FilterSelect } from '@/components/ui/FilterSelect'
import { CityAutocomplete } from './CityAutocomplete'
import { mapboxPropertyLocation, savedPropertyLocation, typedPropertyLocation } from '@/utils/searchLocation'
import { useEffect, useState } from 'react'
import { Icon, type IconName } from '@/components/ui/Icon'
import { PROPERTY_TYPE_OPTIONS } from '@/utils/propertyPresentation'
import './SearchFilters.css'
export interface SearchFilters { location?: string; locationQuery?: string; zone?: string; west?: number; south?: number; east?: number; north?: number; operation?: string; currency?: string; city?: string; region?: string; type?: string; priceMin?: number; priceMax?: number; bedroomsMin?: number; bedroomsMax?: number; bathroomsMin?: number; bathroomsMax?: number; parkingMin?: number; areaMin?: number; areaMax?: number }
type NumericFilterKey = 'priceMin' | 'priceMax' | 'bedroomsMin' | 'bedroomsMax' | 'bathroomsMin' | 'bathroomsMax' | 'parkingMin' | 'areaMin' | 'areaMax'
const countOptions = [0, 1, 2, 3, 4, 5]
const numberIcons: Record<NumericFilterKey, IconName> = {
  priceMin: 'money', priceMax: 'money', bedroomsMin: 'bed', bedroomsMax: 'bed',
  bathroomsMin: 'bath', bathroomsMax: 'bath', parkingMin: 'car', areaMin: 'area', areaMax: 'area',
}
interface SearchFiltersProps { compact?: boolean; applySelectsImmediately?: boolean; onSearch: (filters: SearchFilters) => void; isLoading?: boolean; initialFilters?: SearchFilters }
export const SearchFiltersComponent = ({ onSearch, isLoading = false, initialFilters = {}, compact = false, applySelectsImmediately = false }: SearchFiltersProps) => {
  const [filters, setFilters] = useState<SearchFilters>(initialFilters)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [error, setError] = useState('')
  const appliedFilters = JSON.stringify(initialFilters)
  useEffect(() => { setFilters(JSON.parse(appliedFilters) as SearchFilters) }, [appliedFilters])
  const change = (key: keyof SearchFilters, value: string, numeric = false) => {
    const next = { ...filters, [key]: value === '' ? undefined : numeric ? Number(value) : value }
    setFilters(next)
    if (applySelectsImmediately && ['type', 'operation', 'currency'].includes(key)) {
      const ranges = [['priceMin','priceMax'],['bedroomsMin','bedroomsMax'],['bathroomsMin','bathroomsMax'],['areaMin','areaMax']] as const
      if (ranges.some(([min,max]) => next[min] != null && next[max] != null && next[min]! > next[max]!)) {
        setError('El valor mínimo no puede superar al máximo. Revisa los rangos.')
        return
      }
      setError('')
      onSearch(next)
    }
  }
  const numberField = (key: NumericFilterKey, label: string, placeholder = 'Sin límite') => {
    const input = <input id={`filter-${key}`} type="number" min={key === 'parkingMin' ? 1 : 0} max={key === 'parkingMin' ? MAX_PARKING_COUNT : undefined} step={key === 'parkingMin' ? 1 : 'any'} value={filters[key] ?? ''} placeholder={placeholder} onChange={e => change(key, e.target.value, true)} />
    return <div className="field" key={key}>
      {compact && key === 'priceMax' && <svg className="search-field-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" aria-hidden="true"><path d="M3 3h8l10 10-8 8L3 11Z"/><circle cx="7.5" cy="7.5" r="1"/></svg>}
      <label htmlFor={`filter-${key}`}>{label}</label>
      {key === 'priceMax' ? input : <div className="advanced-filter-control"><Icon name={numberIcons[key]} className="advanced-filter-icon" />{input}</div>}
    </div>
  }
  const minimumButtons = (key: 'bedroomsMin' | 'bathroomsMin', label: string) => {
    const selected = filters[key] ?? 0
    const options = selected > 5 ? [...countOptions, selected] : countOptions
    return <fieldset className="minimum-count-filter">
      <legend>{label}</legend>
      <div className="minimum-count-options">
        {options.map(count => <button
          key={count}
          type="button"
          aria-pressed={selected === count}
          onClick={() => change(key, count === 0 ? '' : String(count), true)}
        >{count === 0 ? 'Cualquiera' : `${count}+`}</button>)}
      </div>
    </fieldset>
  }

  const selectLocation = (location: ReturnType<typeof mapboxPropertyLocation> | ReturnType<typeof savedPropertyLocation>) => {
    const next = { ...filters, region: undefined, ...location }
    setFilters(next)
    const ranges = [['priceMin','priceMax'],['bedroomsMin','bedroomsMax'],['bathroomsMin','bathroomsMax'],['areaMin','areaMax']] as const
    if (ranges.some(([min,max]) => next[min] != null && next[max] != null && next[min]! > next[max]!)) {
      setError('El valor mínimo no puede superar al máximo. Revisa los rangos.')
      return
    }
    setError('')
    onSearch(next)
  }

  return <form className="filter-panel" onSubmit={e => { e.preventDefault(); const ranges = [['priceMin','priceMax'],['bedroomsMin','bedroomsMax'],['bathroomsMin','bathroomsMax'],['areaMin','areaMax']] as const; if (ranges.some(([min,max]) => filters[min] != null && filters[max] != null && filters[min]! > filters[max]!)) { setError('El valor mínimo no puede superar al máximo. Revisa los rangos.'); setShowAdvanced(true); return } setError(''); onSearch(filters) }}>
    <div className="filter-basic"><div className="field">{compact && <Icon name="pin" className="search-field-icon" />}<CityAutocomplete id="filter-city" label={compact ? 'Ubicación' : '¿Dónde buscas?'} required={false}
      value={filters.location || filters.zone || filters.locationQuery || filters.city || ''}
      placeholder="Ciudad, zona o dirección"
      onChange={value => setFilters(previous => ({ ...previous, region: undefined, ...typedPropertyLocation(value) }))}
      onSelect={place => selectLocation(mapboxPropertyLocation(place))}
      onSelectZone={zone => selectLocation(savedPropertyLocation(zone))}
    /></div><div className="field">{compact && <Icon name="building" className="search-field-icon" />}<label htmlFor="filter-type">{compact ? 'Tipo' : 'Tipo de propiedad'}</label><FilterSelect id="filter-type" label="Tipo de propiedad" value={filters.type || ''} options={[['', 'Todos los tipos'], ...PROPERTY_TYPE_OPTIONS]} onChange={value => change('type',value)} /></div>{numberField('priceMax', 'Presupuesto máximo', compact ? 'Presupuesto máximo' : 'Sin límite')}<button className="button button-primary" type="submit" disabled={isLoading}><Icon name="search" />{isLoading ? 'Buscando…' : compact ? 'Buscar' : 'Buscar propiedades'}</button></div>
    <div className="filter-toolbar">{compact && <div className="search-operation-tabs" role="group" aria-label="Operación">{[['','Todos'],['SALE','Venta'],['RENTAL','Alquiler'],['ANTICRETIC','Anticrético']].map(([value,label]) => <button key={value} type="button" aria-pressed={(filters.operation || '') === value} onClick={() => change('operation', value)}>{label}</button>)}</div>}<button type="button" className="text-link" aria-expanded={showAdvanced} aria-controls="advanced-filters" onClick={() => setShowAdvanced(!showAdvanced)}><Icon name="filter" />{showAdvanced ? 'Ocultar filtros' : compact ? 'Filtros' : 'Más filtros'}</button><button type="button" className="text-link muted" disabled={isLoading} onClick={() => { setFilters({}); setError(''); onSearch({}) }}>{compact ? 'Limpiar' : 'Limpiar filtros'}</button></div>
    {showAdvanced && <div id="advanced-filters" className="filter-advanced">
      {!compact && <div className="field"><label htmlFor="filter-operation">Operación</label><div className="advanced-filter-control"><Icon name="home" className="advanced-filter-icon" /><FilterSelect id="filter-operation" label="Operación" value={filters.operation || ''} options={[["", "Todas las operaciones"], ["SALE", "Venta"], ["RENTAL", "Alquiler"], ["ANTICRETIC", "Anticrético"]]} onChange={value => change('operation', value)} /></div></div>}
      <div className="field"><label htmlFor="filter-currency">Moneda</label><div className="advanced-filter-control"><Icon name="money" className="advanced-filter-icon" /><FilterSelect id="filter-currency" label="Moneda" value={filters.currency || ''} options={[["", "Todas las monedas"], ["USD", "Dólares (USD)"], ["BOB", "Bolivianos (BOB)"]]} onChange={value => change('currency', value)} /></div></div>
      <div className="field"><label htmlFor="filter-region">Región</label><div className="advanced-filter-control"><Icon name="pin" className="advanced-filter-icon" /><input id="filter-region" value={filters.region || ''} onChange={e => change('region',e.target.value)} placeholder="Todas las regiones" /></div></div>
      {compact ? <>
        {numberField('areaMin', 'Superficie mínima (m²)')}
        {numberField('parkingMin', 'Parqueos mínimos')}
        {minimumButtons('bedroomsMin', 'Habitaciones')}
        {minimumButtons('bathroomsMin', 'Baños')}
      </> : <>
        {numberField('priceMin','Precio mínimo')}{numberField('bedroomsMin','Habitaciones mínimas')}{numberField('bedroomsMax','Habitaciones máximas')}{numberField('bathroomsMin','Baños mínimos')}{numberField('bathroomsMax','Baños máximos')}{numberField('parkingMin','Parqueos mínimos')}{numberField('areaMin','Superficie mínima (m²)')}{numberField('areaMax','Superficie máxima (m²)')}
      </>}
    </div>}{error && <p role="alert" className="form-error">{error}</p>}
  </form>
}
