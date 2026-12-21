import { NextRequest } from 'next/server'
import { getVisitOptions } from '@/services/visit.service'
import { visitRoute } from '../visit-route'

export async function GET(request: NextRequest) {
  return visitRoute(request, getVisitOptions)
}
