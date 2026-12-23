import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { ApiError } from '@/utils/errors'
import { visitInstant, type VisitFilter, type VisitPeriod } from '@shared/types/visits'

const visitInput = z.object({
  propertyId: z.string().min(1).max(100),
  advisorId: z.string().min(1).max(100).optional(),
  visitingAdvisorName: z.string().trim().max(100, 'El nombre del asesor admite hasta 100 caracteres.').optional(),
  date: z.string(),
  time: z.string(),
  visitorName: z.string().trim().max(100, 'El nombre admite hasta 100 caracteres.').optional(),
  notes: z.string().trim().max(500, 'Las notas admiten hasta 500 caracteres.').optional(),
}).refine(input => !input.advisorId || !input.visitingAdvisorName, {
  path: ['visitingAdvisorName'],
  message: 'Selecciona un asesor de tu organización o escribe un nombre.',
})

const propertySelect = { id: true, title: true, city: true } as const
const advisorSelect = { id: true, firstName: true, lastName: true } as const
const visitSelect = {
  id: true,
  startsAt: true,
  createdById: true,
  property: { select: propertySelect },
  advisor: { select: advisorSelect },
  visitingAdvisorName: true,
  visitorName: true,
  notes: true,
} satisfies Prisma.PropertyVisitSelect

function eligibleAdvisors(organizationId: string): Prisma.AdvisorWhereInput {
  return {
    status: 'ACTIVE',
    userRole: 'ADVISOR',
    organizationId,
  }
}

export async function getVisitOptions(user: { id: string; organizationId: string | null }) {
  const [properties, advisors] = await Promise.all([
    prisma.property.findMany({
      where: { advisorId: user.id }, select: { ...propertySelect, address: true, images: true }, orderBy: [{ title: 'asc' }, { id: 'asc' }],
    }),
    user.organizationId ? listActiveAdvisors(user.organizationId) : Promise.resolve([]),
  ])
  return { properties: properties.map(({ images, ...property }) => ({ ...property, image: images[0] ?? null })), advisors }
}

export type VisitViewer = { id: string; organizationId: string | null; roleInOrganization?: string }

function listActiveAdvisors(organizationId: string) {
  return prisma.advisor.findMany({
    where: eligibleAdvisors(organizationId), select: advisorSelect,
    orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }, { id: 'asc' }],
  })
}

function requireVisitDirector(user: VisitViewer) {
  if (!user.organizationId || user.roleInOrganization !== 'DIRECTOR') {
    throw new ApiError(403, 'VISIT_ORGANIZATION_FORBIDDEN', 'Solo el director puede consultar las visitas de su inmobiliaria.')
  }
  return user.organizationId
}

export function listVisitDirectory(user: VisitViewer) {
  return listActiveAdvisors(requireVisitDirector(user))
}

function visitFilterWhere(user: VisitViewer, filter: VisitFilter): Prisma.PropertyVisitWhereInput {
  if (filter.scope === 'organization') {
    const organizationId = requireVisitDirector(user)
    const advisorId = filter.advisorId
    return {
      createdBy: { organizationId },
      property: { organizationId },
      ...(advisorId ? { OR: [
        { createdById: advisorId },
        { advisorId, advisor: { organizationId } },
      ] } : {}),
    }
  }
  const visibleVisits: Prisma.PropertyVisitWhereInput[] = [{ createdById: user.id }]
  if (user.organizationId) {
    visibleVisits.push({
      advisorId: user.id,
      createdBy: { organizationId: user.organizationId },
      property: { OR: [{ visibility: 'PUBLIC' }, { organizationId: user.organizationId }] },
    })
  }

  return { OR: visibleVisits }
}

export async function listVisits(user: VisitViewer, month: string | null, filter: VisitFilter = { scope: 'mine' }) {
  const start = month && visitInstant(`${month}-01`, '00:00')
  if (!start) throw new ApiError(400, 'INVALID_MONTH', 'Selecciona un mes válido.')
  const end = new Date(start)
  end.setUTCMonth(end.getUTCMonth() + 1)
  return prisma.propertyVisit.findMany({
    where: { startsAt: { gte: start, lt: end }, ...visitFilterWhere(user, filter) },
    select: visitSelect,
    orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
  })
}

export async function listPropertyVisits(
  user: VisitViewer,
  propertyId: string,
  period: VisitPeriod,
  pagination: { page: number; pageSize: number },
  filter: VisitFilter = { scope: 'mine' },
) {
  const now = new Date()
  const where: Prisma.PropertyVisitWhereInput = {
    propertyId,
    ...visitFilterWhere(user, filter),
    startsAt: period === 'past' ? { lt: now } : { gte: now },
  }
  const { page, pageSize } = pagination
  const [total, visits] = await prisma.$transaction([
    prisma.propertyVisit.count({ where }),
    prisma.propertyVisit.findMany({
      where, select: visitSelect,
      orderBy: [{ startsAt: period === 'past' ? 'desc' : 'asc' }, { id: 'asc' }],
      skip: (page - 1) * pageSize, take: pageSize,
    }),
  ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead })
  return { visits, total }
}

export async function createVisit(user: { id: string; organizationId: string | null }, input: unknown) {
  const { propertyId, advisorId, visitingAdvisorName, date, time, visitorName, notes } = visitInput.parse(input)
  const startsAt = visitInstant(date, time)
  if (!startsAt || startsAt.getTime() <= Date.now()) {
    throw new ApiError(400, 'INVALID_VISIT_TIME', 'Elige una fecha y hora futuras.')
  }

  try {
    return await prisma.$transaction(async tx => {
      const property = await tx.property.findFirst({
        where: { id: propertyId, advisorId: user.id },
        select: { visibility: true, organizationId: true },
      })
      if (!property) throw new ApiError(404, 'VISIT_PROPERTY_NOT_FOUND', 'Elige una de tus propiedades.')

      if (advisorId) {
        if (!user.organizationId) throw new ApiError(400, 'VISIT_ADVISOR_UNAVAILABLE', 'Elige un asesor activo de tu equipo.')
        if (advisorId !== user.id && property.visibility === 'ORGANIZATION' && property.organizationId !== user.organizationId) {
          throw new ApiError(403, 'VISIT_PROPERTY_PRIVATE', 'Esta propiedad solo se puede compartir con su inmobiliaria.')
        }
        const advisor = await tx.advisor.findFirst({
          where: { id: advisorId, ...eligibleAdvisors(user.organizationId) }, select: { id: true },
        })
        if (!advisor) throw new ApiError(400, 'VISIT_ADVISOR_UNAVAILABLE', 'Elige un asesor activo de tu equipo.')
      }

      return tx.propertyVisit.create({
        data: {
          propertyId, advisorId, startsAt, createdById: user.id,
          visitingAdvisorName: visitingAdvisorName || null,
          visitorName: visitorName || null,
          notes: notes || null,
        },
        select: visitSelect,
      })
    })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const fields = error.meta?.target
      const advisorConflict = Array.isArray(fields) && fields.includes('advisorId')
      throw new ApiError(409, 'VISIT_TIME_TAKEN', advisorConflict
        ? 'El asesor ya tiene una visita a esa hora.'
        : 'Ya hay una visita para esta propiedad a esa hora.')
    }
    throw error
  }
}

export async function cancelVisit(userId: string, id: string) {
  const result = await prisma.propertyVisit.deleteMany({ where: { id, createdById: userId, startsAt: { gt: new Date() } } })
  if (!result.count) throw new ApiError(404, 'VISIT_NOT_FOUND', 'La visita ya pasó o no está disponible para cancelar.')
}
