import { randomBytes } from 'node:crypto'
import type { InviteCode, Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { ApiError, Errors } from '@/utils/errors'
import { emailSchema } from '@shared/validation/auth'
import { lockOrganizationSeats, pendingInviteWhere, seatUsage } from './seats.service'

const alreadyMember = () => new ApiError(409, 'ALREADY_MEMBER', 'Tu cuenta ya pertenece a una sucursal.')

export async function reserveInvite(tx: Prisma.TransactionClient, organizationId: string, email: string, role: 'AGENT' | 'DIRECTOR') {
  const pending = await tx.inviteCode.findFirst({ where: { organizationId, email, ...pendingInviteWhere() } })
  if (pending?.role === role) return pending
  if (pending && role === 'DIRECTOR') {
    return tx.inviteCode.update({ where: { id: pending.id }, data: { role } })
  }
  if (pending) throw new ApiError(409, 'INVITE_EXISTS', 'Ya hay una invitación para ese correo.')
  if ((await seatUsage(tx, organizationId)).available === 0) throw Errors.SEAT_LIMIT_REACHED
  return tx.inviteCode.create({ data: { code: randomBytes(24).toString('hex'), email, organizationId, role } })
}

export function invitationDetails(invite: InviteCode) {
  return {
    id: invite.id, inviteCode: invite.code, email: invite.email, organizationId: invite.organizationId,
    expiresAt: invite.expiresAt, inviteLink: new URL('/invite?code=' + encodeURIComponent(invite.code), process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:5173').href,
  }
}

export class AdvisorService {
  async sendInvite(orgId: string, input: string, actorId?: string) {
    const email = emailSchema.parse(input)
    const invite = await prisma.$transaction(async (tx) => {
      await lockOrganizationSeats(tx, orgId)
      if (actorId && !await tx.advisor.findFirst({
        where: { id: actorId, organizationId: orgId, role: 'DIRECTOR', status: 'ACTIVE' }, select: { id: true },
      })) throw Errors.FORBIDDEN
      const org = await tx.organization.findUniqueOrThrow({ where: { id: orgId } })
      if (org.status !== 'ACTIVE') throw Errors.FORBIDDEN
      const existing = await tx.advisor.findFirst({ where: { email: { equals: email, mode: 'insensitive' } } })
      if (existing?.organizationId || existing?.userRole === 'BUYER') {
        throw new ApiError(409, 'ALREADY_MEMBER', 'Esta cuenta ya pertenece a una sucursal o es una cuenta de comprador.')
      }
      return reserveInvite(tx, orgId, email, 'AGENT')
    }, { isolationLevel: 'ReadCommitted' })
    return invitationDetails(invite)
  }
  async acceptInvite(code: string, advisorId: string) {
    return prisma.$transaction(async (tx) => {
      const target = await tx.inviteCode.findUnique({ where: { code }, select: { organizationId: true } })
      if (!target) throw Errors.INVALID_CODE
      await lockOrganizationSeats(tx, target.organizationId)
      const invite = await tx.inviteCode.findUnique({ where: { code } })
      if (!invite || invite.cancelledAt || invite.expiresAt <= new Date()) throw Errors.INVALID_CODE
      const advisor = await tx.advisor.findUniqueOrThrow({ where: { id: advisorId } })
      if (advisor.userRole !== 'ADVISOR' || advisor.email.toLowerCase() !== invite.email.toLowerCase()) {
        throw new ApiError(403, 'INVITE_EMAIL_MISMATCH', 'Inicia sesión con el correo de asesor al que se dirigió la invitación.')
      }
      // A retry by its original recipient returns the committed result.
      if (invite.usedAt) {
        if (invite.usedById === advisorId && advisor.organizationId === invite.organizationId) {
          return tx.advisor.findUniqueOrThrow({ where: { id: advisorId }, include: { organization: true } })
        }
        throw Errors.INVALID_CODE
      }
      if (advisor.organizationId) throw alreadyMember()
      const org = await tx.organization.findUniqueOrThrow({ where: { id: invite.organizationId } })
      if (org.status !== 'ACTIVE') throw Errors.FORBIDDEN
      const seats = await seatUsage(tx, invite.organizationId)
      if (seats.occupied + seats.reserved > seats.limit) throw Errors.SEAT_LIMIT_REACHED
      const claimed = await tx.inviteCode.updateMany({
        where: { id: invite.id, ...pendingInviteWhere() },
        data: { usedAt: new Date(), usedById: advisorId },
      })
      if (claimed.count !== 1) throw Errors.INVALID_CODE
      const joined = await tx.advisor.updateMany({
        where: { id: advisorId, organizationId: null, email: advisor.email },
        data: { organizationId: invite.organizationId, role: invite.role },
      })
      if (joined.count !== 1) {
        const current = await tx.advisor.findUnique({ where: { id: advisorId } })
        if (current?.organizationId) throw alreadyMember()
        throw Errors.INVALID_CODE
      }
      return tx.advisor.findUniqueOrThrow({ where: { id: advisorId }, include: { organization: true } })
    }, { isolationLevel: 'ReadCommitted' })
  }
  async cancelInvite(orgId: string, inviteId: string, role: 'AGENT' | 'DIRECTOR' = 'AGENT') {
    return prisma.$transaction(async (tx) => {
      await lockOrganizationSeats(tx, orgId)
      const invite = await tx.inviteCode.findUnique({ where: { id: inviteId } })
      if (!invite || invite.organizationId !== orgId || invite.role !== role) throw Errors.USER_NOT_FOUND
      if (invite.usedAt) throw new ApiError(409, 'INVITE_USED', 'La invitación ya fue aceptada.')
      return tx.inviteCode.update({ where: { id: inviteId }, data: { cancelledAt: new Date() } })
    }, { isolationLevel: 'ReadCommitted' })
  }
  async removeAdvisor(orgId: string, advisorId: string) {
    return prisma.$transaction(async (tx) => {
      await lockOrganizationSeats(tx, orgId)
      const advisor = await tx.advisor.findUnique({ where: { id: advisorId } })
      if (!advisor || advisor.organizationId !== orgId) throw Errors.USER_NOT_FOUND
      if (advisor.role === 'DIRECTOR') throw Errors.FORBIDDEN
      const updated = await tx.advisor.update({ where: { id: advisorId }, data: { organizationId: null, role: 'AGENT' } })
      return updated
    }, { isolationLevel: 'ReadCommitted' })
  }
  listInvites(orgId: string) {
    return prisma.inviteCode.findMany({
      where: { organizationId: orgId, role: 'AGENT', ...pendingInviteWhere() },
      select: { id: true, email: true, code: true, expiresAt: true },
      orderBy: { createdAt: 'desc' },
    })
  }
}
export const advisorService = new AdvisorService()
