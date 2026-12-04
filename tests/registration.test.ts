import './setup'
import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { authService } from '../packages/backend/src/services/auth.service'
import { prisma } from '../packages/backend/src/lib/prisma'
import { supabase } from '../packages/backend/src/lib/supabase'
import { UserRole } from '../packages/shared/src/types'

const payload = {
  email: 'registration@example.com', password: 'Una frase segura para registro 2026',
  firstName: 'Valeria', lastName: 'Prueba', role: UserRole.ADVISOR as const, phone: '+59171234567', inviteCode: 'test-invite',
}
const { email, inviteCode, password, ...metadata } = payload
const user = {
  id: '00000000-0000-4000-8000-000000000001', email,
  confirmation_sent_at: '2026-01-01T12:00:00.000Z', email_confirmed_at: '2026-01-01T12:01:00.000Z',
  identities: [{ id: 'email' }], user_metadata: metadata,
}

function mockRateLimit(t: TestContext) {
  t.mock.method(prisma, '$transaction', async (work: (tx: unknown) => unknown) => work({
    authRateLimit: { findUnique: async () => null, upsert: async () => ({}) },
  }))
}

function mockDelegate(t: TestContext, name: 'advisor' | 'authChallenge', delegate: object) {
  Object.defineProperty(prisma, name, { value: delegate, configurable: true })
  t.after(() => Reflect.deleteProperty(prisma, name))
}

test('a missing, canceled or foreign invitation never creates a provider identity', async t => {
  const invite = { email, expiresAt: new Date(Date.now() + 60_000), usedAt: null, cancelledAt: null }
  const lookup = t.mock.fn(async (): Promise<object | null> => null)
  Object.defineProperty(prisma, 'inviteCode', { value: { findUnique: lookup }, configurable: true })
  t.after(() => Reflect.deleteProperty(prisma, 'inviteCode'))
  const create = t.mock.method(supabase.auth.admin, 'createUser', async () => { throw new Error('Unexpected provider signup') })
  await assert.rejects(authService.signUp(payload), { code: 'INVITE_REQUIRED' })
  lookup.mock.mockImplementationOnce(async () => ({ ...invite, cancelledAt: new Date() }))
  await assert.rejects(authService.signUp(payload), { code: 'INVITE_REQUIRED' })
  lookup.mock.mockImplementationOnce(async () => ({ ...invite, email: 'someone-else@example.com' }))
  await assert.rejects(authService.signUp(payload), { code: 'INVITE_EMAIL_MISMATCH' })
  assert.equal(create.mock.callCount(), 0)
})

test('a confirmed provider identity without a bound invitation cannot create an advisor profile', async t => {
  const stored = { id: user.id, email, phone: null }
  const lookup = t.mock.fn(async (): Promise<typeof stored | null> => null)
  mockDelegate(t, 'advisor', { findUnique: lookup })
  Object.defineProperty(prisma, 'inviteCode', { value: { findUnique: async () => null }, configurable: true })
  t.after(() => Reflect.deleteProperty(prisma, 'inviteCode'))
  const providerUser = user as Parameters<typeof authService.ensureProfile>[0]
  await assert.rejects(authService.ensureProfile(providerUser), { code: 'INVITE_REQUIRED' })
  await assert.rejects(authService.ensureProfile({ ...providerUser, email_confirmed_at: undefined }), { code: 'EMAIL_NOT_VERIFIED' })
  lookup.mock.mockImplementation(async () => stored)
  assert.deepEqual(await authService.ensureProfile(providerUser), stored)
})

test('resending a device code checks browser and account and only extends a pending challenge', async t => {
  mockRateLimit(t)
  const challenge = {
    id: '00000000-0000-4000-8000-000000000002', email, purpose: 'device',
    browserHash: 'registered-browser', userId: user.id, expiresAt: new Date(Date.now() + 30_000),
    credentialsVersion: 2, consumedAt: null,
  }
  const updateMany = t.mock.fn(async (_args: { where: object }) => ({ count: 1 }))
  mockDelegate(t, 'authChallenge', { findUnique: async () => challenge, updateMany })
  const lookup = t.mock.fn(async () => ({ credentialsVersion: 2, status: 'ACTIVE' }))
  mockDelegate(t, 'advisor', { findUnique: lookup })
  const send = t.mock.method(globalThis, 'fetch', async (input: string) => {
    assert.equal(new URL(input).pathname, '/auth/v1/otp')
    return Response.json({})
  })
  const input = { purpose: 'device' as const, email, challengeId: challenge.id }
  await assert.rejects(authService.resend(input, 'wrong-browser'), { code: 'INVALID_CODE' })
  lookup.mock.mockImplementationOnce(async () => ({ credentialsVersion: 3, status: 'ACTIVE' }))
  await assert.rejects(authService.resend(input, challenge.browserHash), { code: 'INVALID_CODE' })
  assert.equal(send.mock.callCount(), 0)
  await authService.resend(input, challenge.browserHash)
  assert.equal(send.mock.callCount(), 1)
  const { where } = updateMany.mock.calls[0].arguments[0]
  assert.deepEqual(where, {
    id: challenge.id, userId: user.id, purpose: 'device', browserHash: challenge.browserHash,
    credentialsVersion: 2, consumedAt: null, expiresAt: { gt: (where as { expiresAt: { gt: Date } }).expiresAt.gt },
  })
  updateMany.mock.mockImplementationOnce(async () => ({ count: 0 }))
  await assert.rejects(authService.resend(input, challenge.browserHash), { code: 'INVALID_CODE' })
})
