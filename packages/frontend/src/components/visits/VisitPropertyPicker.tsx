import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { VisitProperty } from '@shared/types/visits'
import { Icon } from '@/components/ui/Icon'
import { PropertyPhoto } from '@/components/property/PropertyPhoto'

function PropertyThumbnail({ src, className }: { src?: string | null; className: string }) {
  const [failedSource, setFailedSource] = useState<string | null>(null)
  return <span className={className} aria-hidden="true">
    {src && src !== failedSource
      ? <PropertyPhoto src={src} size="thumbnail" alt="" onError={() => setFailedSource(src)} />
      : <Icon name="home" width="22" height="22" />}
  </span>
}

function normalizeSearch(text: string) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es')
}

export function VisitPropertyPicker({ id, properties, value, onChange, disabled, invalid }: {
  id: string
  properties: VisitProperty[]
  value: string
  onChange: (id: string) => void
  disabled: boolean
  invalid: boolean
}) {
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const selected = properties.find(property => property.id === value)
  const normalized = normalizeSearch(query.trim())
  const matches = properties.filter(property => normalizeSearch([property.title, property.address, property.city].join(' ')).includes(normalized))

  useEffect(() => {
    if (!open) return
    search.current?.focus()
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open])

  useEffect(() => { if (disabled) setOpen(false) }, [disabled])

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      trigger.current?.focus()
      return
    }
    const fromSearch = event.target === search.current
    const keys = fromSearch ? ['ArrowUp', 'ArrowDown'] : ['ArrowUp', 'ArrowDown', 'Home', 'End']
    if (!keys.includes(event.key) || !matches.length) return
    event.preventDefault()
    const buttons = Array.from(list.current?.querySelectorAll<HTMLButtonElement>('[role=option]') ?? [])
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
    let next = current + (event.key === 'ArrowUp' ? -1 : 1)
    if (current < 0 || event.key === 'Home') next = 0
    if (event.key === 'End') next = buttons.length - 1
    buttons[(next + buttons.length) % buttons.length]?.focus()
  }

  return <div ref={root} className="visit-property-picker" onKeyDown={navigate}>
    <input type="hidden" name="propertyId" value={value} />
    <button id={id} ref={trigger} type="button" className="visit-property-trigger" disabled={disabled}
      aria-label={selected ? `Propiedad: ${selected.title}` : 'Seleccionar propiedad'}
      aria-expanded={open} aria-haspopup="dialog" aria-controls={`${id}-picker`}
      aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}-error` : undefined}
      onClick={() => { setQuery(''); setOpen(previous => !previous) }}>
      <PropertyThumbnail className="visit-property-symbol" src={selected?.image} />
      <span className="visit-property-selection">
        <strong>{selected?.title ?? 'Seleccionar propiedad'}</strong>
        {selected && <small>{[selected.address, selected.city].filter(Boolean).join(' · ')}</small>}
      </span>
      <Icon name="chevronRight" className={open ? 'visit-property-arrow is-open' : 'visit-property-arrow'} />
    </button>
    {open && <div className="visit-property-menu" id={`${id}-picker`} role="dialog" aria-label="Elegir propiedad">
      <div className="visit-property-search"><Icon name="search" /><input ref={search} type="search" value={query}
        onChange={event => setQuery(event.target.value)} aria-label="Buscar propiedad" placeholder="Buscar por nombre, dirección o ciudad" /></div>
      <div ref={list} className="visit-property-options" role="listbox" aria-label="Propiedades">
        {matches.map(property => <button key={property.id} type="button" role="option" aria-selected={value === property.id}
          tabIndex={-1} onClick={() => { onChange(property.id); setOpen(false); trigger.current?.focus() }}>
          <PropertyThumbnail className="visit-property-option-icon" src={property.image} />
          <span><strong>{property.title}</strong><small>{[property.address, property.city].filter(Boolean).join(' · ')}</small></span>
          {value === property.id && <Icon name="check" width="18" height="18" />}
        </button>)}
      </div>
      {!matches.length && <p role="status" className="visit-property-empty">No hay propiedades que coincidan.</p>}
    </div>}
    {invalid && <p id={`${id}-error`} className="form-error" role="alert">Selecciona una propiedad.</p>}
  </div>
}
