import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { PropertyGallery } from '../../packages/frontend/src/components/property/PropertyGallery'
import { PropertyPhoto } from '../../packages/frontend/src/components/property/PropertyPhoto'
import { PropertyShare } from '../../packages/frontend/src/components/property/PropertyShare'
import { PropertyLocationMap } from '../../packages/frontend/src/components/map/PropertyLocationMap'
import { clearPropertyPhotoCache } from '../../packages/frontend/src/services/propertyPhotoCache'
import type { User } from '../../packages/shared/src/types'

const images = Array.from({ length: 10 }, (_, i) => 'https://photo-test.supabase.co/storage/v1/object/public/properties/advisor/v1-12345678-1234-4234-8234-' + String(i).padStart(12, '0') + '/photo.jpg')
const property = { id: 'test-property', advisorId: 'advisor', title: 'Casa de prueba', images, operation: 'RENTAL', type: 'HOUSE', price: 1000, city: 'Cochabamba' }
const user = { id: 'advisor', role: 'ADVISOR', firstName: 'Asesora', lastName: 'QA', phone: '+59170000000' } as User

function Harness() {
  const [operation, setOperation] = useState('RENTAL')
  return <main>
    <section><PropertyGallery images={images} title={property.title} /><PropertyShare property={property} user={user} /></section>
    <button type="button" onClick={clearPropertyPhotoCache}>Simular cierre de sesión</button>
    <button type="button" onClick={() => setOperation(value => value === 'SALE' ? 'RENTAL' : 'SALE')}>Cambiar operación</button>
    <section style={{ marginTop: 2000 }} aria-label="Mapa de prueba"><PropertyLocationMap operation={operation}
      value={{ latitude: -17.39, longitude: -66.15, locationMode: 'EXACT', locationRadiusMeters: 500 }} /></section>
    <section><PropertyPhoto src={images[0].replace('000000000000', '000000000099')} size="thumbnail" loading="lazy" alt="Variante faltante" />
      <PropertyPhoto src="https://photo-test.supabase.co/storage/v1/object/public/properties/advisor/legacy.jpg" size="thumbnail" loading="lazy" alt="Foto anterior" /></section>
  </main>
}
createRoot(document.getElementById('root')!).render(<Harness />)
