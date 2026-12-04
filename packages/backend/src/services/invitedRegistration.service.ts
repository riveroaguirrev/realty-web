import { Prisma, type InviteCode } from '@prisma/client'
import type { User as SupabaseUser } from '@supabase/supabase-js'
import { prisma } from '@/lib/prisma'
import { getSupabaseClient, supabase } from '@/lib/supabase'
import type { SignUpPayload, SignupPendingAuth } from '@shared/types'
import { advisorIdentitySchema } from '@shared/validation/auth'
import { ApiError, Errors } from '@/utils/errors'
import { rateLimit } from './session.service'
import { lockOrganizationSeats, pendingInviteWhere, seatUsage } from './seats.service'

function requirePending(invite: InviteCode | null, email: string) {
  if (!invite || invite.usedAt || invite.cancelledAt || invite.expiresAt <= new Date()) throw Errors.INVITE_REQUIRED
  if (invite.email.toLowerCase() !== email) {
    throw new ApiError(403, 'INVITE_EMAIL_MISMATCH', 'Usa el correo al que se dirigió la invitación.')
  }
  return invite
}

async function activeInvite(tx: Prisma.TransactionClient, id: string, email: string) {
  const invite = requirePending(await tx.inviteCode.findUnique({ where: { id } }), email)
  const org = await tx.organization.findUniqueOrThrow({ where: { id: invite.organizationId }, select: { status: true } })
  if (org.status !== 'ACTIVE') throw Errors.INVITE_REQUIRED
  const seats = await seatUsage(tx, invite.organizationId)
  if (seats.occupied + seats.reserved > seats.limit) throw Errors.SEAT_LIMIT_REACHED
  return invite
}

async function authIdentity(email: string) {
  // Supabase owns these identities. Read the ID to resume interrupted registrations without changing credentials.
  const [user] = await prisma.$queryRaw<{ id: string; confirmed: boolean }[]>`
    SELECT id::text, email_confirmed_at IS NOT NULL AS confirmed
    FROM auth.users WHERE lower(email) = ${email} AND NOT is_sso_user AND deleted_at IS NULL
  `
  return user
}

export async function registerInvitedAdvisor(payload: SignUpPayload): Promise<SignupPendingAuth> {
  const { email, inviteCode, password, ...metadata } = payload
  const target = requirePending(await prisma.inviteCode.findUnique({ where: { code: inviteCode } }), email)
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: target.organizationId }, select: { status: true } })
  if (org.status !== 'ACTIVE') throw Errors.INVITE_REQUIRED
  const existing = await prisma.advisor.findFirst({ where: { email: { equals: email, mode: 'insensitive' } }, select: { id: true } })
  if (existing) throw Errors.USER_ALREADY_EXISTS
  let identity = await authIdentity(email)
  if (!identity?.confirmed) await rateLimit('mail:' + email, 1, 60)
  if (!identity) {
    const { data, error } = await supabase.auth.admin.createUser({
      email, password, email_confirm: false, user_metadata: metadata,
    })
    if (data.user) identity = { id: data.user.id, confirmed: Boolean(data.user.email_confirmed_at) }
    if (error && ['email_exists', 'user_already_exists'].includes(error.code ?? '')) identity = await authIdentity(email)
  }
  if (!identity) throw new ApiError(503, 'SIGNUP_UNAVAILABLE', 'No pudimos preparar la cuenta. Inténtalo de nuevo más tarde.')
  const signupUserId = identity.id

  try {
    await prisma.$transaction(async tx => {
      await lockOrganizationSeats(tx, target.organizationId)
      const invite = await activeInvite(tx, target.id, email)
      if (invite.signupUserId && invite.signupUserId !== signupUserId) throw Errors.INVITE_REQUIRED
      const previous = await tx.inviteCode.findUnique({ where: { signupUserId } })
      if (previous && previous.id !== invite.id) {
        if (previous.usedAt) throw Errors.USER_ALREADY_EXISTS
        if (!previous.cancelledAt && previous.expiresAt > new Date()) {
          throw new ApiError(409, 'REGISTRATION_IN_PROGRESS', 'Ya empezaste a registrarte con otra invitación vigente.')
        }
        await tx.inviteCode.update({ where: { id: previous.id }, data: { signupUserId: null } })
      }
      await tx.inviteCode.update({ where: { id: invite.id }, data: { signupUserId } })
    }, { isolationLevel: 'ReadCommitted' })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ApiError(409, 'REGISTRATION_IN_PROGRESS', 'Ya empezaste a registrarte con otra invitación vigente.')
    }
    throw error
  }
  if (identity.confirmed) throw Errors.USER_ALREADY_EXISTS
  const sent = await getSupabaseClient().auth.resend({ type: 'signup', email })
  if (sent.error) throw new ApiError(503, 'EMAIL_DELIVERY_FAILED', 'No pudimos enviar el correo. Puedes volver a intentarlo con el mismo enlace.')
  return { status: 'EMAIL_VERIFICATION_REQUIRED', email }
}

export async function activateInvitedAdvisor(authUser: SupabaseUser) {
  if (!authUser.email_confirmed_at || !authUser.email) throw Errors.EMAIL_NOT_VERIFIED
  const email = authUser.email.toLowerCase()
  const target = await prisma.inviteCode.findUnique({ where: { signupUserId: authUser.id } })
  if (!target) throw Errors.INVITE_REQUIRED

  return prisma.$transaction(async tx => {
    await lockOrganizationSeats(tx, target.organizationId)
    const existing = await tx.advisor.findUnique({ where: { id: authUser.id }, include: { organization: true } })
    if (existing) return existing
    const invite = await activeInvite(tx, target.id, email)
    if (invite.signupUserId !== authUser.id) throw Errors.INVITE_REQUIRED
    const metadata = authUser.user_metadata
    const parsed = advisorIdentitySchema.safeParse({
      email, firstName: metadata.firstName, lastName: metadata.lastName, role: 'ADVISOR', phone: metadata.phone,
    })
    if (!parsed.success) throw new ApiError(409, 'PROFILE_INCOMPLETE', 'Tu perfil está incompleto. Contacta a soporte.')
    const { role: userRole, ...profile } = parsed.data
    const claimed = await tx.inviteCode.updateMany({
      where: { id: invite.id, signupUserId: authUser.id, ...pendingInviteWhere() },
      data: { usedAt: new Date(), usedById: authUser.id },
    })
    if (claimed.count !== 1) throw Errors.INVITE_REQUIRED
    return tx.advisor.create({
      data: {
        ...profile, id: authUser.id, userRole, role: invite.role,
        organizationId: invite.organizationId, requiresOrganization: true, specializations: [],
      },
      include: { organization: true },
    })
  }, { isolationLevel: 'ReadCommitted' })
}

export async function mayResendRegistration(email: string) {
  const identity = await authIdentity(email)
  if (!identity || identity.confirmed) return false
  const [invite, advisor] = await Promise.all([
    prisma.inviteCode.findFirst({
      where: { signupUserId: identity.id, email: { equals: email, mode: 'insensitive' }, ...pendingInviteWhere(), organization: { status: 'ACTIVE' } },
      select: { id: true },
    }),
    prisma.advisor.findUnique({ where: { id: identity.id }, select: { id: true } }),
  ])
  return Boolean(invite || advisor)
}
