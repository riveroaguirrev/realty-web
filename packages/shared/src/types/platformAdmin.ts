import type { z } from 'zod'
import type { createNetworkSchema, planTierSchema, updateNetworkSchema } from '../validation/platformAdmin'

export type PlanTier = z.infer<typeof planTierSchema>
export type CreateNetwork = z.infer<typeof createNetworkSchema>
export type UpdateNetwork = z.infer<typeof updateNetworkSchema>

export interface NetworkPlan {
  tier: PlanTier
  maxAdvisors: number
}

export interface DirectorInvite {
  id: string
  email: string
  expiresAt: string
  inviteLink: string
}

export interface ManagedNetwork extends NetworkPlan {
  id: string
  name: string
  city: string
  region: string
  seats: { limit: number; occupied: number; reserved: number; available: number }
  directors: { id: string; email: string }[]
  directorInvites: DirectorInvite[]
}

export interface PlatformOverview {
  networks: ManagedNetwork[]
  plans: NetworkPlan[]
}
