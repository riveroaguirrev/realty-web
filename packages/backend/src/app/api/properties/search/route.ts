import { ApiError as AccountApiError } from '@/utils/errors'
import { errorResponse as accountErrorResponse } from '@/lib/auth-route'
import { isParkingCount } from '@shared/propertyParking'
import { NextRequest, NextResponse } from 'next/server'
import { verifyAuth } from '@/middleware/auth'
import { propertyService } from '@/services/property.service'
import { ApiResponse } from '@shared/types'

export async function GET(request: NextRequest): Promise<NextResponse<ApiResponse<any>>> {
  try {
    const { searchParams } = new URL(request.url)

    const boundsKeys = ['west', 'south', 'east', 'north'] as const
    const bounds = Object.fromEntries(boundsKeys.map(key => [key, searchParams.has(key) && searchParams.get(key)?.trim() ? Number(searchParams.get(key)) : undefined])) as Record<typeof boundsKeys[number], number | undefined>
    if (boundsKeys.some(key => searchParams.has(key)) &&
      (!boundsKeys.every(key => typeof bounds[key] === 'number' && Number.isFinite(bounds[key])) ||
        bounds.west! < -180 || bounds.east! > 180 || bounds.south! < -85 || bounds.north! > 85 ||
        bounds.west! >= bounds.east! || bounds.south! >= bounds.north!)) {
      return NextResponse.json({ success: false, error: { code: 'INVALID_BOUNDS', message: 'El área de búsqueda no es válida.' } }, { status: 400 })
    }

    const city = searchParams.get('city') || undefined
    const region = searchParams.get('region') || undefined
    const type = searchParams.get('type') || undefined
    const organizationId = searchParams.get('organizationId') || undefined
    const priceMin = searchParams.get('priceMin') ? Number(searchParams.get('priceMin')) : undefined
    const priceMax = searchParams.get('priceMax') ? Number(searchParams.get('priceMax')) : undefined
    const bedroomsMin = searchParams.get('bedroomsMin') ? parseInt(searchParams.get('bedroomsMin')!) : undefined
    const bedroomsMax = searchParams.get('bedroomsMax') ? parseInt(searchParams.get('bedroomsMax')!) : undefined
    const bathroomsMin = searchParams.get('bathroomsMin') ? parseInt(searchParams.get('bathroomsMin')!) : undefined
    const bathroomsMax = searchParams.get('bathroomsMax') ? parseInt(searchParams.get('bathroomsMax')!) : undefined
    const parkingParam = searchParams.get('parkingMin')?.trim()
    const parkingMin = parkingParam ? Number(parkingParam) : undefined
    if (parkingMin !== undefined && !isParkingCount(parkingMin)) {
      return NextResponse.json({ success: false, error: { code: 'INVALID_PARKING_MIN', message: 'Ingresa una cantidad válida de parqueos.' } }, { status: 400 })
    }
    const areaMin = searchParams.get('areaMin') ? Number(searchParams.get('areaMin')) : undefined
    const areaMax = searchParams.get('areaMax') ? Number(searchParams.get('areaMax')) : undefined
    const page = searchParams.get('page') ? parseInt(searchParams.get('page')!) : 1
    const pageSize = searchParams.get('pageSize') ? parseInt(searchParams.get('pageSize')!) : 20

    const auth = await verifyAuth(request)
    const result = await propertyService.searchProperties({
      viewer: auth.user,
      ...bounds,
      mapView: searchParams.get('view') === 'map',
      operation: searchParams.get('operation') || undefined,
      currency: searchParams.get('currency') || undefined,
      city,
      region,
      zone: searchParams.get('zone')?.slice(0, 120),
      locationQuery: searchParams.get('locationQuery')?.slice(0, 120),
      type,
      organizationId,
      priceMin,
      priceMax,
      bedroomsMin,
      bedroomsMax,
      bathroomsMin,
      bathroomsMax,
      parkingMin,
      areaMin,
      areaMax,
      page,
      pageSize,
    })

    return NextResponse.json(
      {
        success: true,
        data: result.properties,
        meta: {
          ...('locatedTotal' in result ? { locatedTotal: result.locatedTotal, limit: result.limit } : {}),
          page: result.page,
          pageSize: result.pageSize,
          total: result.total,
          totalPages: Math.ceil(result.total / result.pageSize),
        },
      },
      { status: 200 }
    )
  } catch (error) {
    if (error instanceof AccountApiError) return accountErrorResponse(error)
    console.error('Search properties error:', error)
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'SEARCH_ERROR',
          message: 'Failed to search properties',
        },
      },
      { status: 500 }
    )
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  })
}
