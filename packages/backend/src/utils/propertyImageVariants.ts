import sharp from 'sharp'

export const PROPERTY_IMAGE_CACHE_SECONDS = 7 * 24 * 60 * 60
export const PROPERTY_PHOTO_POLICY = {
  thumbnailSide: 320, cardSide: 960, fullSide: 2560,
  minimumOptimizationBytes: 512 * 1024, minimumSaving: 0.15, quality: 86,
} as const
export type StoredPhoto = { bytes: Buffer; type: string }

// Input already passed readImageUpload's signature, size and pixel checks.
// Full-size optimization belongs to publications, never inventory evidence.
export async function createPropertyPhotoVariants(input: StoredPhoto, preserveFull = false) {
  const decode = () => sharp(input.bytes, { limitInputPixels: 50_000_000, failOn: 'warning' }).autoOrient()
  let full = input
  if (!preserveFull && input.bytes.length >= PROPERTY_PHOTO_POLICY.minimumOptimizationBytes) {
    const candidate = await decode().resize({ width: PROPERTY_PHOTO_POLICY.fullSide, height: PROPERTY_PHOTO_POLICY.fullSide,
      fit: 'inside', withoutEnlargement: true }).webp({ quality: PROPERTY_PHOTO_POLICY.quality, effort: 4 }).toBuffer()
    if (candidate.length <= input.bytes.length * (1 - PROPERTY_PHOTO_POLICY.minimumSaving)) {
      full = { bytes: candidate, type: 'image/webp' }
    }
  }
  const [thumbnail, card] = await Promise.all([
    decode().resize({ width: PROPERTY_PHOTO_POLICY.thumbnailSide, height: PROPERTY_PHOTO_POLICY.thumbnailSide,
      fit: 'inside', withoutEnlargement: true }).webp({ quality: 80, effort: 4 }).toBuffer(),
    decode().resize({ width: PROPERTY_PHOTO_POLICY.cardSide, height: PROPERTY_PHOTO_POLICY.cardSide,
      fit: 'inside', withoutEnlargement: true }).webp({ quality: 84, effort: 4 }).toBuffer(),
  ])
  return { full, thumbnail, card }
}
