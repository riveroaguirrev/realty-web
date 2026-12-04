import { useState } from 'react'
import { PropertyPhoto } from './PropertyPhoto'

export function PropertyGallery({ images, title }: { images: string[]; title: string }) {
  const [selection, setSelection] = useState(images[0])
  const index = Math.max(0, images.indexOf(selection))
  if (!images.length) return null
  return <>
    <PropertyPhoto src={images[index]} alt={title + ', fotografía ' + (index + 1)} className="gallery-main" />
    {images.length > 1 && <div className="gallery-thumbs" aria-label="Fotografías de la propiedad">
      {images.map((source, position) => <button key={source} type="button" aria-label={'Ver fotografía ' + (position + 1)}
        aria-pressed={index === position} onClick={() => setSelection(source)}>
        <PropertyPhoto src={source} size="thumbnail" loading="lazy" alt="" />
      </button>)}
    </div>}
  </>
}
