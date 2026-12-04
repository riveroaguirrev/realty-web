import { NextRequest, NextResponse } from 'next/server'
import { Permission } from '@shared/types'
import { createNetworkSchema, directorSchema, planSchema, planTierSchema, updateNetworkSchema } from '@shared/validation/platformAdmin'
import { errorResponse } from '@/lib/auth-route'
import { requirePermission } from '@/lib/permissions'
import { requireUser } from '@/middleware/auth'
import { assignDirector, createNetwork, platformOverview, revokeDirector, updateNetwork, updatePlan } from '@/services/platformAdmin.service'
import { advisorService } from '@/services/advisor.service'
import { ApiError } from '@/utils/errors'

async function platformRoute(request: NextRequest, { params }: { params: Promise<{ path?: string[] }> }) {
  try {
    const user = await requireUser(request, { allowUnassigned: true })
    requirePermission(user.permissions, Permission.PLATFORM_ADMIN)
    const path = (await params).path ?? []
    const [resource, id, section, recordId] = path
    const { method } = request

    const success = (data: unknown, status = 200) =>
      NextResponse.json({ success: true, data }, { status, headers: { 'Cache-Control': 'no-store' } })

    if (method === 'GET' && path.length === 0) return success(await platformOverview())
    if (method === 'POST' && resource === 'networks' && path.length === 1) {
      return success(await createNetwork(user.id, createNetworkSchema.parse(await request.json())), 201)
    }
    if (method === 'PUT' && resource === 'networks' && path.length === 2) {
      return success(await updateNetwork(id, updateNetworkSchema.parse(await request.json())))
    }
    if (method === 'POST' && resource === 'networks' && section === 'directors' && path.length === 3) {
      return success(await assignDirector(id, directorSchema.parse(await request.json()).email))
    }
    if (method === 'DELETE' && resource === 'networks' && section === 'director-invites' && path.length === 4) {
      await advisorService.cancelInvite(id, recordId, 'DIRECTOR')
      return success({ cancelled: true })
    }
    if (method === 'DELETE' && resource === 'networks' && section === 'directors' && path.length === 4) {
      return success(await revokeDirector(id, recordId))
    }
    if (method === 'PUT' && resource === 'plans' && path.length === 2) {
      const tier = planTierSchema.parse(id)
      return success(await updatePlan(tier, planSchema.parse(await request.json()).maxAdvisors))
    }
    throw new ApiError(404, 'NOT_FOUND', 'Operación no encontrada.')
  } catch (error) { return errorResponse(error) }
}

export { platformRoute as GET, platformRoute as POST, platformRoute as PUT, platformRoute as DELETE }
