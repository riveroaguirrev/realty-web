import { NextRequest } from 'next/server'
import { listVisitDirectory } from '@/services/visit.service'
import { visitRoute } from '../visit-route'

export async function GET(request: NextRequest) {
  return visitRoute(request, async user => listVisitDirectory(user))
}
