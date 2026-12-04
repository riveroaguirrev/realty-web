import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { LocationAddress } from '@/utils/mapboxAddress'
import type { LocationValue } from './MapboxPropertyLocationMap'

const MapboxPropertyLocationMap = lazy(() => import('./MapboxPropertyLocationMap'))

export function PropertyLocationMap(props: {
  value: LocationValue
  operation?: string
  onChange?: (coordinates: { latitude: number; longitude: number }) => void
  onAddressChange?: (details: LocationAddress, baseline: LocationAddress) => void
  onRadiusChange?: (meters: number) => void
  address?: string
  neighborhood?: string
  city?: string
}) {
  const host = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(false)
  useEffect(() => {
    if (active || !host.current) return
    if (typeof IntersectionObserver === 'undefined') { setActive(true); return }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setActive(true); observer.disconnect() }
    }, { threshold: 0.01 })
    observer.observe(host.current)
    return () => observer.disconnect()
  }, [active])
  // Keep the same map mounted after its first appearance, including while expanded.
  return <div ref={host} style={{ minHeight: 320 }}>
    {active ? <Suspense fallback={<p role="status">Cargando mapa…</p>}><MapboxPropertyLocationMap {...props} /></Suspense>
      : <button type="button" className="button button-secondary" onClick={() => setActive(true)}>Ver mapa</button>}
  </div>
}
