import { NextRequest } from 'next/server'
import { createVisit, listVisits } from '@/services/visit.service'
import { visitRoute } from './visit-route'

export async function GET(request: NextRequest) {
  return visitRoute(request, user => listVisits(user, request.nextUrl.searchParams.get('month')))
}

export async function POST(request: NextRequest) {
  return visitRoute(request, async user => createVisit(user, await request.json()), 201)
}
