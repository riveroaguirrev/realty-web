import { useState, type ImgHTMLAttributes } from 'react'
import { isStoredPropertyPhoto, propertyPhotoUrl, type PropertyPhotoSize } from '@shared/propertyImages'

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & { src: string; size?: PropertyPhotoSize }

export function PropertyPhoto({ src, size = 'full', onError, ...props }: Props) {
  const candidate = propertyPhotoUrl(src, size)
  const [failedVariant, setFailedVariant] = useState<string | null>(null)
  const resolved = failedVariant === candidate ? src : candidate
  return <img {...props} src={resolved} decoding="async"
    crossOrigin={isStoredPropertyPhoto(resolved) ? 'anonymous' : undefined}
    onError={event => {
      if (resolved !== src) setFailedVariant(candidate)
      else onError?.(event)
    }} />
}
