// Only this versioned namespace promises pre-generated variants. Legacy URLs stay intact.
const versionedPhoto = /\/v1-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/photo\.(?:jpg|png|webp)$/i
export type PropertyPhotoSize = 'full' | 'thumbnail' | 'card'

export function isStoredPropertyPhoto(source: string): boolean {
  try { return new URL(source).pathname.includes('/storage/v1/object/public/properties/') }
  catch { return false }
}

export function propertyPhotoUrl(source: string, size: PropertyPhotoSize): string {
  if (size === 'full' || !isStoredPropertyPhoto(source)) return source
  const url = new URL(source)
  if (!versionedPhoto.test(url.pathname)) return source
  url.pathname = url.pathname.replace(/photo\.(?:jpg|png|webp)$/i, size === 'thumbnail' ? 'thumb.webp' : 'card.webp')
  return url.href
}

export function propertyPhotoPaths(path: string): string[] {
  if (!versionedPhoto.test('/' + path)) return [path]
  return [path, path.replace(/photo\.[^.]+$/, 'thumb.webp'), path.replace(/photo\.[^.]+$/, 'card.webp')]
}
