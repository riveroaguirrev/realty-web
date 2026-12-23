export interface VisitInput {
  propertyId: string
  advisorId?: string
  visitingAdvisorName?: string
  date: string
  time: string
  visitorName?: string
  notes?: string
}

export interface VisitProperty {
  address?: string
  image?: string | null
  id: string
  title: string
  city: string
}

export interface VisitAdvisor {
  id: string
  firstName: string
  lastName: string
}

export interface PropertyVisit {
  id: string
  startsAt: string
  createdById: string
  property: VisitProperty
  advisor: VisitAdvisor | null
  visitingAdvisorName: string | null
  visitorName: string | null
  notes: string | null
}

export type VisitPeriod = 'upcoming' | 'past'

export interface VisitFilter {
  scope: 'mine' | 'organization'
  advisorId?: string
}

export interface VisitOptions {
  properties: VisitProperty[]
  advisors: VisitAdvisor[]
}

export const VISIT_TIME_ZONE = 'America/La_Paz'

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: VISIT_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function visitDayKey(date: Date) {
  const parts = dateFormatter.formatToParts(date)
  const part = (type: string) => parts.find(item => item.type === type)?.value
  return `${part('year')}-${part('month')}-${part('day')}`
}

export function visitInstant(date: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return null
  // Bolivia uses UTC−04:00 year-round for scheduling.
  const instant = new Date(`${date}T${time}:00-04:00`)
  return Number.isFinite(instant.getTime()) && visitDayKey(instant) === date ? instant : null
}
