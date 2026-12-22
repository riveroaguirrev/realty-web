import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/middleware/auth'
import { errorResponse } from '@/lib/auth-route'
import { Errors } from '@/utils/errors'
import type { VisitViewer } from '@/services/visit.service'

export async function visitRoute(
  request: NextRequest,
  handler: (advisor: VisitViewer) => Promise<unknown>,
  status = 200,
) {
  try {
    const user = await requireUser(request)
    if (user.role !== 'ADVISOR') throw Errors.FORBIDDEN
    const data = await handler({ id: user.id, organizationId: user.organizationId ?? null, roleInOrganization: user.roleInOrganization })
    return NextResponse.json({ success: true, data }, { status, headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return errorResponse(error)
  }
}
