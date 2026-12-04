import { randomUUID } from 'crypto'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { ApiError } from '@/utils/errors'
import { supabase } from '@/lib/supabase'
import { ensurePublicImageBucket, imageExtensions } from '@/lib/imageStorage'
import { propertyPhotoPaths } from '@shared/propertyImages'
import { createPropertyPhotoVariants, PROPERTY_IMAGE_CACHE_SECONDS } from '@/utils/propertyImageVariants'

const BUCKET_NAME = 'properties'

export class PropertyImageService {
  async upload(image: { bytes: Buffer; type: string }, advisorId: string, preserveFull = false): Promise<string> {
    await ensurePublicImageBucket(BUCKET_NAME)

    const variants = await createPropertyPhotoVariants(image, preserveFull)
    const prefix = `${advisorId}/v1-${randomUUID()}`
    const path = `${prefix}/photo.${imageExtensions[variants.full.type]}`
    const bucket = supabase.storage.from(BUCKET_NAME)
    const url = bucket.getPublicUrl(path).data.publicUrl
    const uploads = [
      { path, ...variants.full },
      { path: `${prefix}/thumb.webp`, bytes: variants.thumbnail, type: 'image/webp' },
      { path: `${prefix}/card.webp`, bytes: variants.card, type: 'image/webp' },
    ]
    try {
      // Finish every upload before rollback, including late successful siblings.
      const results = await Promise.allSettled(uploads.map(async file => {
        const { error } = await bucket.upload(file.path, file.bytes, {
          contentType: file.type, cacheControl: String(PROPERTY_IMAGE_CACHE_SECONDS), upsert: false,
        })
        if (error) throw new Error(`Failed to upload image: ${error.message}`)
      }))
      const failure = results.find(result => result.status === 'rejected')
      if (failure?.status === 'rejected') throw failure.reason
      await prisma.propertyImage.create({ data: { path, url, uploadedBy: advisorId } })
    } catch (error) {
      // Unique objects are never exposed before registration succeeds.
      await bucket.remove(uploads.map(file => file.path)).catch(() => undefined)
      throw error
    }
    return url
  }

  async attach(tx: Prisma.TransactionClient, propertyId: string, advisorId: string, before: string[], after: string[]) {
    const additions = [...new Set(after)].filter(url => !before.includes(url))
    if (additions.length) {
      const attached = await tx.propertyImage.updateMany({
        where: { url: { in: additions }, uploadedBy: advisorId, propertyId: null, removedAt: null },
        data: { propertyId },
      })
      if (attached.count !== additions.length) {
        throw new ApiError(400, 'INVALID_PROPERTY_IMAGE', 'Vuelve a cargar las fotos nuevas para adjuntarlas a este inmueble.')
      }
    }

    const removals = before.filter(url => !after.includes(url))
    if (removals.length) {
      await tx.propertyImage.updateMany({
        where: { propertyId, url: { in: removals }, removedAt: null },
        data: { removedAt: new Date() },
      })
    }
  }

  async cleanupRemovedImages() {
    const expiration = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
    const abandoned = { propertyId: null, removedAt: null, createdAt: { lt: expiration } }
    const images = await prisma.propertyImage.findMany({
      where: { OR: [{ removedAt: { not: null } }, abandoned] },
      orderBy: [{ removedAt: 'asc' }, { id: 'asc' }],
      take: 25,
    })

    let removed = 0
    for (const image of images) {
      if (!image.removedAt) {
        const claim = await prisma.propertyImage.updateMany({
          where: { id: image.id, ...abandoned },
          data: { removedAt: new Date() },
        })
        if (!claim.count) continue
      }

      const reference = await prisma.property.findFirst({
        where: { images: { has: image.url } },
        select: { id: true },
      })
      if (reference) {
        await prisma.propertyImage.updateMany({ where: { id: image.id }, data: { removedAt: new Date() } })
        continue
      }

      const { error } = await supabase.storage.from(BUCKET_NAME).remove(propertyPhotoPaths(image.path))
      if (error) {
        // Move failed rows to the end so a persistent failure cannot block the queue.
        await prisma.propertyImage.updateMany({ where: { id: image.id }, data: { removedAt: new Date() } })
        console.error('Property image cleanup failed:', error.statusCode)
        continue
      }
      const result = await prisma.propertyImage.deleteMany({ where: { id: image.id } })
      removed += result.count
    }
    return removed
  }
}

export const propertyImageService = new PropertyImageService()
