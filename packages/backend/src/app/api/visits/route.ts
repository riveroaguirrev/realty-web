import { NextRequest } from 'next/server'
import { createVisit, listPropertyVisits, listVisits } from '@/services/visit.service'
import { visitRoute } from './visit-route'
import { readPagination } from '@/utils/pagination'
import { z } from 'zod'

const propertyVisitQuery = z.object({
  propertyId: z.string().min(1).max(100),
  period: z.enum(['upcoming', 'past']),
})

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  return visitRoute(request, user => {
    if (!params.has('propertyId')) return listVisits(user, params.get('month'))
    const { propertyId, period } = propertyVisitQuery.parse({
      propertyId: params.get('propertyId'),
      period: params.get('period') ?? 'upcoming',
    })
    return listPropertyVisits(user, propertyId, period, readPagination(params, 6))
  })
}

export async function POST(request: NextRequest) {
  return visitRoute(request, async user => createVisit(user, await request.json()), 201)
}
