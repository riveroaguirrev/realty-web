import type { PropertyVisit, VisitInput, VisitOptions } from '@shared/types/visits'
import { apiClient } from './api'

export const visitsKey = (token: string) => ['property-visits', token]

const auth = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } })

export const visitsAPI = {
  async list(token: string, month: string, signal: AbortSignal) {
    const { data } = await apiClient.get<PropertyVisit[]>('/visits', { ...auth(token), params: { month }, signal })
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
