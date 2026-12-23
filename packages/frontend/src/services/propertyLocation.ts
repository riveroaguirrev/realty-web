import { apiClient } from './api'

export interface SavedPropertyZone {
  city: string
  zone: string
}

const authorization = (token: string) => ({ Authorization: `Bearer ${token}` })

export async function searchPropertyZones(token: string, query: string, city: string | undefined, signal: AbortSignal) {
  const response = await apiClient.get<SavedPropertyZone[]>('/properties/zones', {
    params: { q: query, city },
    headers: authorization(token),
    signal,
  })
  return response.data
}

export async function suggestPropertyZone(
  token: string,
  coordinates: { latitude: number; longitude: number },
  signal: AbortSignal,
) {
  const response = await apiClient.post<{ neighborhood: string | null }>('/properties/reverse-zone', coordinates, {
    headers: authorization(token),
    signal,
  })
  return response.data.neighborhood
}
