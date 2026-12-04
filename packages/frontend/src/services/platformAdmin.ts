import type { CreateNetwork, PlanTier, PlatformOverview, UpdateNetwork } from '@shared/types/platformAdmin'
import { apiClient } from './api'

export function platformAdminAPI(token: string) {
  const config = { headers: { Authorization: 'Bearer ' + token } }
  return {
    overview: () => apiClient.get<PlatformOverview>('/platform', config).then(result => result.data),
    createNetwork: (input: CreateNetwork) => apiClient.post<{ id: string }>('/platform/networks', input, config),
    updateNetwork: (id: string, input: UpdateNetwork) => apiClient.put('/platform/networks/' + id, input, config),
    assignDirector: (id: string, email: string) => apiClient.post<{ assigned: boolean }>('/platform/networks/' + id + '/directors', { email }, config),
    revokeDirector: (id: string, advisorId: string) => apiClient.delete('/platform/networks/' + id + '/directors/' + advisorId, config),
    cancelDirectorInvite: (id: string, inviteId: string) => apiClient.delete('/platform/networks/' + id + '/director-invites/' + inviteId, config),
    updatePlan: (tier: PlanTier, maxAdvisors: number) => apiClient.put('/platform/plans/' + tier, { maxAdvisors }, config),
  }
}
