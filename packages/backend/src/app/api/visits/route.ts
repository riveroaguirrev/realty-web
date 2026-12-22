import { NextRequest } from 'next/server'
import { createVisit, listPropertyVisits, listVisits } from '@/services/visit.service'
import { visitRoute } from './visit-route'
import { readPagination } from '@/utils/pagination'
import { z } from 'zod'

const propertyVisitQuery = z.object({
  propertyId: z.string().min(1).max(100),
  period: z.enum(['upcoming', 'past']),
})

const visitFilterQuery = z.object({
  scope: z.enum(['mine', 'organization']),
  advisorId: z.string().min(1).max(100).optional(),
}).refine(filter => !filter.advisorId || filter.scope === 'organization', {
  path: ['advisorId'],
  message: 'Para filtrar por asesor, selecciona la vista de tu inmobiliaria.',
})

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  return visitRoute(request, user => {
    const filter = visitFilterQuery.parse({
      scope: params.get('scope') ?? 'mine',
      advisorId: params.get('advisorId') ?? undefined,
    })
    if (!params.has('propertyId')) return listVisits(user, params.get('month'), filter)
    const { propertyId, period } = propertyVisitQuery.parse({
      propertyId: params.get('propertyId'),
      period: params.get('period') ?? 'upcoming',
    })
    return listPropertyVisits(user, propertyId, period, readPagination(params, 6), filter)
  })
}

export async function POST(request: NextRequest) {
  return visitRoute(request, async user => createVisit(user, await request.json()), 201)
}
