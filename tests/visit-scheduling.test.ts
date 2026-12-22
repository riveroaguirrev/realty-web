import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { createVisit, listPropertyVisits, listVisitDirectory, listVisits } from '@/services/visit.service'
import { visitDayKey, visitInstant } from '@shared/types/visits'

const user = { id: 'owner', organizationId: 'office' }
const future = visitDayKey(new Date(Date.now() + 2 * 86400_000))
const input = { propertyId: 'house', date: future, time: '17:00' }

test('scheduling uses Bolivia time across midnight and rejects impossible dates', () => {
  const instant = visitInstant('2028-02-29', '23:30')
  assert.equal(instant?.toISOString(), '2028-03-01T03:30:00.000Z')
  assert.equal(visitDayKey(instant!), '2028-02-29')
  assert.equal(visitInstant('2027-02-29', '09:30'), null)
  assert.equal(visitInstant('2028-02-29', '24:00'), null)
})

test('the calendar queries the Bolivian month and scopes assigned visits to the current office', async context => {
  const delegate = prisma.propertyVisit
  const findMany = context.mock.fn(async (_query: Prisma.PropertyVisitFindManyArgs) => [])
  Object.defineProperty(prisma, 'propertyVisit', { value: { findMany }, configurable: true })
  context.after(() => Object.defineProperty(prisma, 'propertyVisit', { value: delegate, configurable: true }))
  await listVisits(user, '2026-12')
  const where = findMany.mock.calls[0].arguments[0].where!
  assert.ok(Array.isArray(where.OR))
  assert.deepEqual(where.startsAt, {
    gte: new Date('2026-12-01T04:00:00Z'),
    lt: new Date('2027-01-01T04:00:00Z'),
  })
  assert.deepEqual(where.OR[0], { createdById: 'owner' })
  assert.equal(where.OR[1].advisorId, 'owner')
  assert.equal(where.OR[1].createdBy.organizationId, 'office')
  await assert.rejects(listVisits(user, '2026-13'), { statusCode: 400 })
})

test('creating a visit accepts an empty advisor and enforces property ownership and advisor membership', async context => {
  const tx = {
    property: { findFirst: context.mock.fn(async () => ({ visibility: 'PUBLIC', organizationId: null })) },
    advisor: { findFirst: context.mock.fn(async () => null) },
    propertyVisit: { create: context.mock.fn(async () => ({ id: 'visit' })) },
  }
  context.mock.method(prisma, '$transaction', async work => work(tx))
  await createVisit(user, input)
  assert.deepEqual(tx.property.findFirst.mock.calls[0].arguments[0].where, { id: 'house', advisorId: 'owner' })
  assert.equal(tx.propertyVisit.create.mock.calls[0].arguments[0].data.advisorId, undefined)
  assert.equal(tx.advisor.findFirst.mock.callCount(), 0)

  await assert.rejects(createVisit(user, { ...input, advisorId: 'external' }), { code: 'VISIT_ADVISOR_UNAVAILABLE' })
  assert.deepEqual(tx.advisor.findFirst.mock.calls[0].arguments[0].where, { id: 'external', status: 'ACTIVE', userRole: 'ADVISOR', organizationId: 'office' })
  assert.equal(tx.propertyVisit.create.mock.callCount(), 1)

  tx.property.findFirst.mock.mockImplementation(async () => null)
  await assert.rejects(createVisit(user, input), { code: 'VISIT_PROPERTY_NOT_FOUND' })
})

test('a database scheduling collision results in a conflict response', async context => {
  context.mock.method(prisma, '$transaction', async () => {
    throw new Prisma.PrismaClientKnownRequestError('Unique constraint', {
      code: 'P2002', clientVersion: 'test', meta: { target: ['advisorId', 'startsAt'] },
    })
  })
  await assert.rejects(createVisit(user, input), {
    statusCode: 409,
    message: 'El asesor ya tiene una visita a esa hora.',
  })
})

test('a typed visiting advisor name is trimmed and saved without linking an advisor account', async context => {
  const tx = {
    property: { findFirst: async () => ({ visibility: 'PUBLIC', organizationId: null }) },
    propertyVisit: { create: context.mock.fn(async (_query: Prisma.PropertyVisitCreateArgs) => ({ id: 'visit' })) },
  }
  context.mock.method(prisma, '$transaction', async work => work(tx))
  await createVisit(user, { ...input, visitingAdvisorName: '  Ana Pérez  ' })
  const data = tx.propertyVisit.create.mock.calls[0].arguments[0].data
  assert.equal(data.visitingAdvisorName, 'Ana Pérez')
  assert.equal('advisorId' in data ? data.advisorId : undefined, undefined)

  await assert.rejects(createVisit(user, { ...input, advisorId: 'advisor', visitingAdvisorName: 'Ana Pérez' }), {
    name: 'ZodError',
  })
  assert.equal(tx.propertyVisit.create.mock.callCount(), 1)
})

test('property visit history scopes results to the selected property and the advisor’s calendar', async context => {
  const delegate = prisma.propertyVisit
  const count = context.mock.fn(async (_query: Prisma.PropertyVisitCountArgs) => 0)
  const findMany = context.mock.fn(async (_query: Prisma.PropertyVisitFindManyArgs) => [])
  Object.defineProperty(prisma, 'propertyVisit', { value: { count, findMany }, configurable: true })
  context.after(() => Object.defineProperty(prisma, 'propertyVisit', { value: delegate, configurable: true }))
  context.mock.method(prisma, '$transaction', (queries: Promise<unknown>[]) => Promise.all(queries))

  const result = await listPropertyVisits(user, 'house', 'past', { page: 2, pageSize: 6 })
  const query = findMany.mock.calls[0].arguments[0]
  assert.deepEqual(result, { total: 0, visits: [] })
  assert.deepEqual(query.where, count.mock.calls[0].arguments[0].where)
  assert.equal(query.where?.propertyId, 'house')
  assert.ok(query.where?.startsAt && typeof query.where.startsAt === 'object' && 'lt' in query.where.startsAt)
  assert.deepEqual(query.where?.OR, [
    { createdById: 'owner' },
    { advisorId: 'owner', createdBy: { organizationId: 'office' }, property: { OR: [{ visibility: 'PUBLIC' }, { organizationId: 'office' }] } },
  ])
  assert.deepEqual(query.orderBy, [{ startsAt: 'desc' }, { id: 'asc' }])
  assert.equal(query.skip, 6)
  assert.equal(query.take, 6)
})

test('only a director with an organization can request the team calendar and advisor directory', async () => {
  const agents = [
    { ...user, roleInOrganization: 'AGENT' },
    { ...user, roleInOrganization: 'ADMIN' },
    { ...user, roleInOrganization: 'DIRECTOR', organizationId: null },
  ]
  const filter = { scope: 'organization' } as const
  for (const agent of agents) {
    await assert.rejects(listVisits(agent, '2026-12', filter), { statusCode: 403 })
    await assert.rejects(listPropertyVisits(agent, 'house', 'upcoming', { page: 1, pageSize: 6 }, filter), { statusCode: 403 })
    assert.throws(() => listVisitDirectory(agent), { statusCode: 403 })
  }
})

test('a director can filter by one advisor, with both visit creation and property scoped to the same organization', async context => {
  const delegate = prisma.propertyVisit
  const findMany = context.mock.fn(async (_query: Prisma.PropertyVisitFindManyArgs) => [])
  Object.defineProperty(prisma, 'propertyVisit', { value: { findMany }, configurable: true })
  context.after(() => Object.defineProperty(prisma, 'propertyVisit', { value: delegate, configurable: true }))

  const director = { ...user, roleInOrganization: 'DIRECTOR' }
  await listVisits(director, '2026-12', { scope: 'organization', advisorId: 'teammate' })
  const where = findMany.mock.calls[0].arguments[0].where
  assert.deepEqual(where?.createdBy, { organizationId: 'office' })
  assert.deepEqual(where?.property, { organizationId: 'office' })
  assert.deepEqual(where?.OR, [
    { createdById: 'teammate' },
    { advisorId: 'teammate', advisor: { organizationId: 'office' } },
  ])

  await listVisits(director, '2026-12', { scope: 'organization' })
  const team = findMany.mock.calls[1].arguments[0].where
  assert.deepEqual(team?.createdBy, { organizationId: 'office' })
  assert.deepEqual(team?.property, { organizationId: 'office' })
  assert.equal(team?.OR, undefined)
})
