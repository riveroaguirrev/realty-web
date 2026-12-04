import { OrganizationTier, Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { ApiError, Errors } from '@/utils/errors'
import type { CreateNetwork, UpdateNetwork } from '@shared/types/platformAdmin'
import { invitationDetails, reserveInvite } from './advisor.service'
import { availableSeats, lockOrganizationSeats, pendingInviteWhere, seatUsage } from './seats.service'

const defaultPlanLimit = 10

export async function platformOverview() {
  const pending = pendingInviteWhere()
  const [organizations, plans] = await Promise.all([
    prisma.organization.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true, name: true, city: true, region: true, tier: true, maxAdvisors: true,
        advisors: { where: { role: 'DIRECTOR', status: 'ACTIVE' }, select: { id: true, email: true } },
        inviteCodes: { where: { role: 'DIRECTOR', ...pending } },
        _count: { select: { advisors: true, inviteCodes: { where: pending } } },
      },
    }),
    prisma.organizationPlan.findMany({ orderBy: { tier: 'asc' } }),
  ])
  return {
    plans: Object.values(OrganizationTier).map(tier => ({
      tier, maxAdvisors: plans.find(plan => plan.tier === tier)?.maxAdvisors ?? defaultPlanLimit,
    })),
    networks: organizations.map(({ advisors, inviteCodes, _count, ...org }) => ({
      ...org,
      directors: advisors,
      directorInvites: inviteCodes.map(invitationDetails),
      seats: {
        limit: org.maxAdvisors, occupied: _count.advisors, reserved: _count.inviteCodes,
        available: availableSeats(org.maxAdvisors, _count.advisors, _count.inviteCodes),
      },
    })),
  }
}

function organizationConflict(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    throw new ApiError(409, 'ORGANIZATION_EXISTS', 'Ya existe una inmobiliaria con ese nombre.')
  }
  throw error
}

export async function createNetwork(createdById: string, input: CreateNetwork) {
  const { directorEmail, maxAdvisors, ...data } = input
  try {
    return await prisma.$transaction(async tx => {
      const plan = await tx.organizationPlan.findUnique({ where: { tier: data.tier } })
      await checkDirector(tx, directorEmail)
      const organization = await tx.organization.create({
        data: { ...data, slug: data.name.toLowerCase().replace(/\s+/g, '-'), maxAdvisors: maxAdvisors ?? plan?.maxAdvisors ?? defaultPlanLimit, createdById },
      })
      await reserveInvite(tx, organization.id, directorEmail, 'DIRECTOR')
      return { id: organization.id }
    }, { isolationLevel: 'ReadCommitted' })
  } catch (error) { organizationConflict(error) }
}

export async function updateNetwork(id: string, input: UpdateNetwork) {
  try {
    return await prisma.$transaction(async tx => {
      await lockOrganizationSeats(tx, id)
      const plan = await tx.organizationPlan.findUnique({ where: { tier: input.tier } })
      const limit = input.maxAdvisors ?? plan?.maxAdvisors ?? defaultPlanLimit
      const seats = await seatUsage(tx, id)
      if (limit < seats.occupied + seats.reserved) {
        throw new ApiError(409, 'LIMIT_BELOW_USAGE', 'El límite debe cubrir las cuentas y las invitaciones pendientes.')
      }
      return tx.organization.update({ where: { id }, data: { ...input, maxAdvisors: limit }, select: { id: true } })
    }, { isolationLevel: 'ReadCommitted' })
  } catch (error) { organizationConflict(error) }
}

async function checkDirector(tx: Prisma.TransactionClient, email: string, organizationId?: string) {
  const advisor = await tx.advisor.findFirst({ where: { email: { equals: email, mode: 'insensitive' } } })
  if (advisor && (advisor.userRole !== 'ADVISOR' || advisor.status !== 'ACTIVE' ||
      (advisor.organizationId && advisor.organizationId !== organizationId))) {
    throw new ApiError(409, 'DIRECTOR_UNAVAILABLE', 'El correo debe corresponder a un asesor activo de esta inmobiliaria o sin inmobiliaria.')
  }
  return advisor
}

export async function assignDirector(organizationId: string, email: string) {
  return prisma.$transaction(async tx => {
    await lockOrganizationSeats(tx, organizationId)
    const organization = await tx.organization.findUniqueOrThrow({ where: { id: organizationId } })
    if (organization.status !== 'ACTIVE') throw Errors.FORBIDDEN
    const advisor = await checkDirector(tx, email, organizationId)
    if (advisor?.organizationId === organizationId) {
      const result = await tx.advisor.updateMany({
        where: { id: advisor.id, email: advisor.email, status: 'ACTIVE', organizationId },
        data: { role: 'DIRECTOR' },
      })
      if (result.count !== 1) throw Errors.USER_NOT_FOUND
      return { assigned: true }
    }
    await reserveInvite(tx, organizationId, email, 'DIRECTOR')
    return { assigned: false }
  }, { isolationLevel: 'ReadCommitted' })
}

export async function revokeDirector(organizationId: string, advisorId: string) {
  return prisma.$transaction(async tx => {
    await lockOrganizationSeats(tx, organizationId)
    const advisor = await tx.advisor.findFirst({
      where: { id: advisorId, organizationId, role: 'DIRECTOR' },
      select: { id: true },
    })
    if (!advisor) throw Errors.USER_NOT_FOUND
    const replacement = await tx.advisor.findFirst({
      where: { id: { not: advisorId }, organizationId, role: 'DIRECTOR', status: 'ACTIVE' },
      select: { id: true },
    })
    if (!replacement) throw new ApiError(409, 'LAST_DIRECTOR', 'Asigna primero a otro administrador activo.')
    const { activeSessionId } = await tx.advisor.update({
      where: { id: advisorId }, data: { role: 'AGENT' }, select: { activeSessionId: true },
    })
    await tx.accountSession.updateMany({
      where: { advisorId, revokedAt: null, ...(activeSessionId ? { id: { not: activeSessionId } } : {}) },
      data: { revokedAt: new Date() },
    })
    return { revoked: true }
  }, { isolationLevel: 'ReadCommitted' })
}

export function updatePlan(tier: OrganizationTier, maxAdvisors: number) {
  return prisma.organizationPlan.upsert({ where: { tier }, create: { tier, maxAdvisors }, update: { maxAdvisors } })
}
