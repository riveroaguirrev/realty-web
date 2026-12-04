import { useEffect } from 'react'
declare global { interface Window { photoMapImports: number; photoMapMounts: number } }
window.photoMapImports = (window.photoMapImports ?? 0) + 1
export default function MapFixture() {
  useEffect(() => { window.photoMapMounts = (window.photoMapMounts ?? 0) + 1 }, [])
  return <div role="region" aria-label="Mapa inicializado">Mapa de prueba</div>
}
