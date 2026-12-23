import { NextRequest, NextResponse } from 'next/server'
import { errorResponse } from '@/lib/auth-route'
import { requireUser } from '@/middleware/auth'
import { propertyService } from '@/services/property.service'

export async function GET(request: NextRequest) {
  try {
    const viewer = await requireUser(request)
    const query = request.nextUrl.searchParams.get('q')?.trim() ?? ''
    const city = request.nextUrl.searchParams.get('city')?.trim()
    const zones = query.length >= 2 && query.length <= 120
      ? await propertyService.suggestZones(viewer, query, city?.slice(0, 120))
      : []
    return NextResponse.json({ success: true, data: zones }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    return errorResponse(error)
  }
}
