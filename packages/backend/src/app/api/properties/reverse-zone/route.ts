import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { errorResponse } from '@/lib/auth-route'
import { requireUser } from '@/middleware/auth'
import { ApiError } from '@/utils/errors'
import { rateLimit } from '@/services/session.service'

const coordinatesSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
})

const resultSchema = z.object({
  results: z.array(z.object({
    district: z.string().optional(),
    suburb: z.string().optional(),
    city: z.string().optional(),
    country_code: z.string().optional(),
  })),
})

export async function POST(request: NextRequest) {
  try {
    const viewer = await requireUser(request)
    const coordinates = coordinatesSchema.parse(await request.json())
    const apiKey = process.env.GEOAPIFY_API_KEY
    const zoneResponse = (neighborhood: string | null) =>
      NextResponse.json({ success: true, data: { neighborhood } }, { headers: { 'Cache-Control': 'private, no-store' } })
    if (!apiKey) return zoneResponse(null)

    await rateLimit('geoapify-reverse:' + viewer.id, 30, 60)
    const params = new URLSearchParams({
      lat: String(coordinates.latitude),
      lon: String(coordinates.longitude),
      format: 'json',
      limit: '1',
      lang: 'es',
      apiKey,
    })
    const options = {
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(3500)]),
      cache: 'no-store' as const,
    }
    const response = await fetch('https://api.geoapify.com/v1/geocode/reverse?' + params, options).catch(() => null)
    if (!response?.ok) throw new ApiError(502, 'ZONE_LOOKUP_UNAVAILABLE', 'No pudimos consultar la zona.')

    const data = resultSchema.safeParse(await response.json())
    const location = data.success ? data.data.results[0] : undefined
    if (!location || location.country_code !== 'bo') return zoneResponse(null)
    const city = location.city?.trim().toLocaleLowerCase()
    const neighborhood = [location.district, location.suburb]
      .map(name => name?.trim())
      .find(name => name && name.toLocaleLowerCase() !== city)
    return zoneResponse(neighborhood ?? null)
  } catch (error) {
    return errorResponse(error)
  }
}
