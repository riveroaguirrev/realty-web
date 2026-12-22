import type { PropertyVisit, VisitAdvisor, VisitFilter, VisitInput, VisitOptions, VisitPeriod } from '@shared/types/visits'
import { apiClient } from './api'

export const visitsKey = (token: string) => ['property-visits', token]

const auth = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } })

export const visitsAPI = {
  async list(token: string, month: string, filter: VisitFilter, signal: AbortSignal) {
    const { data } = await apiClient.get<PropertyVisit[]>('/visits', { ...auth(token), params: { month, ...filter }, signal })
    return data
  },
  async listForProperty(token: string, propertyId: string, period: VisitPeriod, page: number, pageSize: number, filter: VisitFilter, signal: AbortSignal) {
    const { data } = await apiClient.get<{ visits: PropertyVisit[]; total: number }>('/visits', {
      ...auth(token), params: { propertyId, period, page, pageSize, ...filter }, signal,
    })
    return data
  },
  async directory(token: string, signal: AbortSignal) {
    const { data } = await apiClient.get<VisitAdvisor[]>('/visits/advisors', { ...auth(token), signal })
    return data
  },
  async options(token: string, signal: AbortSignal) {
    const { data } = await apiClient.get<VisitOptions>('/visits/options', { ...auth(token), signal })
    return data
  },
  async create(token: string, input: VisitInput) {
    const { data } = await apiClient.post<PropertyVisit>('/visits', input, auth(token))
    return data
  },
  async cancel(token: string, id: string) {
    await apiClient.delete(`/visits/${id}`, auth(token))
  },
}

export function visitFilterParams(filter: VisitFilter) {
  const params = new URLSearchParams()
  if (filter.scope === 'organization') {
    params.set('scope', filter.scope)
    if (filter.advisorId) params.set('advisorId', filter.advisorId)
  }
  return params
}
