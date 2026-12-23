import { useEffect, useState } from 'react'
import { Icon, type IconName } from '@/components/ui/Icon'
import { mapboxForwardPlace, type MapboxForwardFeature, type MapboxPlace } from '@/utils/mapboxAddress'
import { searchPropertyZones, type SavedPropertyZone } from '@/services/propertyLocation'
import { useAuthStore } from '@/stores/authStore'

type Suggestion = { kind: 'zone'; value: SavedPropertyZone } | { kind: 'mapbox'; value: MapboxPlace }

function isCity(place: MapboxPlace) {
  return place.place_type?.includes('place')
}

export function CityAutocomplete({
  value, onChange, onSelect, onSelectZone, id = 'property-city', label = 'Ciudad *', required = true,
  placeholder = 'Escribe para buscar una ciudad', withinCity, icon,
}: {
  value: string; onChange: (value: string) => void
  onSelect?: (place: MapboxPlace) => void
  onSelectZone?: (zone: SavedPropertyZone) => void
  id?: string; label?: string; required?: boolean; placeholder?: string; withinCity?: string; icon?: IconName
}) {
  const mapboxToken = import.meta.env.VITE_MAPBOX_ACCESS_TOKEN
  const sessionToken = useAuthStore(state => state.accessToken)
  const searchLocations = Boolean(onSelectZone)
  const [query, setQuery] = useState<string | null>(null)
  const [focused, setFocused] = useState(false)
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [active, setActive] = useState(-1)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    setSuggestions([])
    setActive(-1)
    setMessage('')
    setLoading(false)
    if (!focused || query !== value || query.trim().length < 2 || (!mapboxToken && !(searchLocations && sessionToken))) return
    const controller = new AbortController()
    const text = query.trim()
    const timer = window.setTimeout(async () => {
      setLoading(true)
      const searchMapbox = async () => {
        if (!mapboxToken) return []
        const params = new URLSearchParams({
          access_token: mapboxToken, language: 'es', country: 'bo',
          types: searchLocations ? 'place,address,street' : 'place', autocomplete: 'true', limit: '5',
        })
        if (withinCity === 'Cochabamba') {
          params.set('bbox', '-66.27,-17.46,-66.06,-17.28')
          params.set('proximity', '-66.1568,-17.3935')
        }
        if (searchLocations) params.set('q', text)
        const url = searchLocations
          ? `https://api.mapbox.com/search/geocode/v6/forward?${params}`
          : `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(text)}.json?${params}`
        const response = await fetch(url, { signal: controller.signal })
        if (!response.ok) throw new Error()
        const data = await response.json()
        const places: MapboxPlace[] = searchLocations
          ? (data.features as MapboxForwardFeature[]).map(mapboxForwardPlace)
          : data.features
        return places.filter(place => {
          if (!withinCity) return true
          const city = isCity(place) ? place.text : place.context?.find(context => context.id.startsWith('place.'))?.text
          return city?.toLocaleLowerCase() === withinCity.toLocaleLowerCase() || (!city && withinCity === 'Cochabamba')
        })
      }
      const [saved, mapbox] = await Promise.allSettled([
        searchLocations && sessionToken ? searchPropertyZones(sessionToken, text, withinCity, controller.signal) : Promise.resolve([]),
        searchMapbox(),
      ])
      if (controller.signal.aborted) return

      const results: Suggestion[] = [
        ...(saved.status === 'fulfilled' ? saved.value.map(zone => ({ kind: 'zone' as const, value: zone })) : []),
        ...(mapbox.status === 'fulfilled' ? mapbox.value.map(place => ({ kind: 'mapbox' as const, value: place })) : []),
      ]
      setSuggestions(results)
      if (!results.length) {
        setMessage(saved.status === 'rejected' || mapbox.status === 'rejected'
          ? 'No pudimos cargar todas las sugerencias. Puedes escribir el nombre manualmente.'
          : 'No encontramos ubicaciones. Puedes escribir el nombre manualmente.')
      }
      setLoading(false)
    }, 350)
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [mapboxToken, sessionToken, query, value, focused, searchLocations, withinCity])

  const open = focused && query === value && (loading || suggestions.length > 0 || Boolean(message))
  const choose = (suggestion: Suggestion) => {
    setQuery(null)
    setSuggestions([])
    setActive(-1)
    if (suggestion.kind === 'zone') onSelectZone?.(suggestion.value)
    else if (onSelect) onSelect(suggestion.value)
    else onChange(suggestion.value.text || suggestion.value.place_name.split(',')[0].trim())
  }

  return <div className="city-autocomplete">
    <label htmlFor={id} className="property-label">{label}</label>
    <div className={icon ? 'property-icon-control' : undefined}>{icon && <Icon name={icon} className="property-control-icon" />}<input id={id} name="city" className="property-control" value={value} required={required} autoComplete="off" spellCheck={false} placeholder={placeholder}
      role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={`${id}-suggestions`} aria-activedescendant={open && active >= 0 ? `${id}-option-${active}` : undefined}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onChange={event => { setQuery(event.target.value); setSuggestions([]); setActive(-1); onChange(event.target.value) }}
      onKeyDown={event => {
        if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && suggestions.length) {
          event.preventDefault()
          setActive(previous => event.key === 'ArrowDown' ? (previous + 1) % suggestions.length : previous <= 0 ? suggestions.length - 1 : previous - 1)
        } else if (event.key === 'Escape') { event.preventDefault(); setQuery(null); setActive(-1) }
        else if (event.key === 'Enter' && open && suggestions.length && (active >= 0 || !searchLocations)) {
          event.preventDefault()
          choose(suggestions[Math.max(0, active)])
        }
      }} /></div>
    {open && <div className="city-suggestions">
      {loading && <p role="status">Buscando ubicaciones…</p>}
      {message && <p role="status">{message}</p>}
      <ul id={`${id}-suggestions`} role="listbox" aria-label="Ubicaciones sugeridas">
        {suggestions.map((suggestion, index) => {
          const key = suggestion.kind === 'zone' ? JSON.stringify([suggestion.value.city, suggestion.value.zone]) : suggestion.value.id
          const title = suggestion.kind === 'zone' ? suggestion.value.zone : suggestion.value.text || suggestion.value.place_name.split(',')[0]
          const detail = suggestion.kind === 'zone' ? `Zona registrada · ${suggestion.value.city}`
            : searchLocations && !isCity(suggestion.value) ? `Cerca de esta dirección · ${suggestion.value.place_name}` : suggestion.value.place_name
          return <li key={key} id={`${id}-option-${index}`} role="option" aria-selected={active === index} onPointerDown={event => event.preventDefault()} onPointerMove={() => setActive(index)} onClick={() => choose(suggestion)}>
            <Icon name="pin" width="18" height="18" />
            <span><strong>{title}</strong><small>{detail}</small></span>
          </li>
        })}
      </ul>
      {suggestions.some(suggestion => suggestion.kind === 'mapbox') && <span className="city-suggestions-source">Direcciones y ciudades de Mapbox</span>}
    </div>}
  </div>
}
