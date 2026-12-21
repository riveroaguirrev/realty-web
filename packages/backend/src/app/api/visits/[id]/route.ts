import { NextRequest } from 'next/server'
import { cancelVisit } from '@/services/visit.service'
import { visitRoute } from '../visit-route'

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return visitRoute(request, async user => {
    await cancelVisit(user.id, (await params).id)
    return null
  })
}
