import { config } from 'dotenv'

// Read-only by default. The operator explicitly chooses the environment and --apply.
config({ path: process.env.REALTY_ENV_FILE ?? '.env.local' })

async function main() {
  const { prisma } = await import('../packages/backend/src/lib/prisma')
  const { supabase } = await import('../packages/backend/src/lib/supabase')
  const { propertyImageService } = await import('../packages/backend/src/services/propertyImage.service')
  const { propertyPhotoPaths } = await import('../packages/shared/src/propertyImages')
  const apply = process.argv.includes('--apply')
  const limitArg = process.argv.find(arg => arg.startsWith('--limit='))?.split('=')[1]
  const limit = limitArg === undefined ? 25 : Number(limitArg)
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('--limit must be between 1 and 100')
  const bucket = supabase.storage.from('properties')
  let eligible = 0, migrated = 0, cursor: string | undefined
  try {
    while (eligible < limit) {
      const candidates = await prisma.propertyImage.findMany({
        where: { propertyId: { not: null }, removedAt: null }, orderBy: { id: 'asc' },
        take: 100, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      })
      if (!candidates.length) break
      cursor = candidates[candidates.length - 1].id
      for (const image of candidates) {
        if (eligible >= limit) break
        if (propertyPhotoPaths(image.path).length > 1) continue
        const property = await prisma.property.findUnique({ where: { id: image.propertyId! }, select: { images: true } })
        if (!property?.images.includes(image.url)) continue
        eligible++
        if (!apply) continue
        const result = await bucket.download(image.path)
        if (result.error || !result.data) throw new Error('Could not read registered photo ' + image.id)
        const type = result.data.type.split(';')[0]
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) throw new Error('Unsupported registered photo type')
        // Preserve the exact full-size bytes during the legacy backfill.
        const url = await propertyImageService.upload({ bytes: Buffer.from(await result.data.arrayBuffer()), type }, image.uploadedBy, true)
        // Keep this mapping in the operator's execution log for rollback. No credentials.
        console.log(JSON.stringify({ event: 'prepared', propertyId: image.propertyId, previousUrl: image.url, newUrl: url }))
        const changed = await prisma.$transaction(async tx => {
          const current = await tx.property.findUniqueOrThrow({ where: { id: image.propertyId! }, select: { images: true } })
          if (!current.images.includes(image.url)) return false
          await propertyImageService.attach(tx, image.propertyId!, image.uploadedBy, current.images, [...current.images, url])
          await tx.property.update({ where: { id: image.propertyId! }, data: { images: current.images.map(source => source === image.url ? url : source) } })
          // Preserve the previous object and registration for old links and rollback.
          // Deliberately do not mark the previous image as removed.
          return true
        }, { isolationLevel: 'Serializable' })
        if (changed) migrated++
      }
    }
    console.log(JSON.stringify({ mode: apply ? 'applied' : 'dry-run', eligible, migrated, limit, oldObjectsPreserved: true }))
  } finally { await prisma.$disconnect() }
}
main().catch(error => { console.error(error instanceof Error ? error.message : 'Backfill failed'); process.exitCode = 1 })
