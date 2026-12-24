import type { Analysis, Location, Trip } from './types'
const base = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(base + path, init)
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const detail = typeof data?.detail === 'string' ? data.detail :
      data ? Object.entries(data).map(([key,value]) => `${key.replaceAll('_',' ')}: ${JSON.stringify(value)}`).join('; ') : 'Unable to reach the server.'
    throw new Error(detail)
  }
  if (!data) throw new Error('Invalid response from server.')
  return data as T
}
export const getHealth = () => request<{status: string; mode: 'live'|'demo'}>('/api/health/')
export const getLocations = (q: string, signal?: AbortSignal) => request<{results: Location[]}>(`/api/geocode/?q=${encodeURIComponent(q)}`, {signal})
export const analyzeTrip = (trip: Trip) => request<Analysis>('/api/routes/analyze/', {
  method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(trip),
})
