import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import type { PropertyVisit, VisitFilter } from '@shared/types/visits'
import { visitDayKey, visitInstant, VISIT_TIME_ZONE } from '@shared/types/visits'
import { Icon } from '@/components/ui/Icon'
import { VisitDialog } from '@/components/visits/VisitDialog'
import { VisitScopeFilter } from '@/components/visits/VisitScopeFilter'
import { useAuth } from '@/hooks/useAuth'
import { visitsAPI, visitsKey } from '@/services/visits'
import { getErrorMessage } from '@/utils/errorMessage'
import './VisitCalendar.css'

const weekdays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const monthLabel = new Intl.DateTimeFormat('es-BO', { timeZone: 'UTC', month: 'long', year: 'numeric' })
const dayLabel = new Intl.DateTimeFormat('es-BO', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
const visitTime = new Intl.DateTimeFormat('es-BO', { timeZone: VISIT_TIME_ZONE, hour: '2-digit', minute: '2-digit' })

function calendarDays(month: string) {
  const date = new Date(`${month}-01T00:00:00Z`)
  const offset = (date.getUTCDay() + 6) % 7
  date.setUTCMonth(date.getUTCMonth() + 1, 0)
  const count = date.getUTCDate()
  const days = Array.from({ length: Math.ceil((offset + count) / 7) * 7 }, (_, index) => {
    const day = index - offset + 1
    return day > 0 && day <= count ? `${month}-${String(day).padStart(2, '0')}` : null
  })
  return days
}

export function VisitCalendar() {
  const { accessToken, user } = useAuth()
  const queryClient = useQueryClient()
  const today = visitDayKey(new Date())
  const [searchParams] = useSearchParams()
  const requestedDate = searchParams.get('date')
  const directorOrganizationId = user?.roleInOrganization === 'DIRECTOR' ? user.organizationId : undefined
  const [selectedFilter, setSelectedFilter] = useState<VisitFilter>(() => {
    if (searchParams.get('scope') !== 'organization') return { scope: 'mine' }
    const advisorId = searchParams.get('advisorId')
    return { scope: 'organization', advisorId: advisorId && advisorId.length <= 100 ? advisorId : undefined }
  })
  const filter: VisitFilter = directorOrganizationId ? selectedFilter : { scope: 'mine' }
  const [selectedDay, setSelectedDay] = useState(() => (
    requestedDate && visitInstant(requestedDate, '00:00') ? requestedDate : today
  ))
  const [creating, setCreating] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState<string | null>(null)
  const [feedback, setFeedback] = useState('')
  const month = selectedDay.slice(0, 7)
  const key = visitsKey(accessToken ?? '')
  const visits = useQuery({
    queryKey: [...key, 'month', month, directorOrganizationId, filter],
    queryFn: ({ signal }) => visitsAPI.list(accessToken!, month, filter, signal),
    enabled: !!accessToken,
  })
  const cancel = useMutation({
    mutationFn: (visit: PropertyVisit) => visitsAPI.cancel(accessToken!, visit.id),
    onSuccess: (_, visit) => {
      const visitMonth = visitDayKey(new Date(visit.startsAt)).slice(0, 7)
      queryClient.setQueriesData<PropertyVisit[]>({ queryKey: [...key, 'month', visitMonth] },
        current => current?.filter(item => item.id !== visit.id))
      void queryClient.invalidateQueries({ queryKey: key })
      setConfirmCancel(null)
      setFeedback('Visita cancelada.')
    },
  })

  function selectDay(day: string) {
    setSelectedDay(day)
    setConfirmCancel(null)
    setFeedback('')
    cancel.reset()
  }

  function moveMonth(direction: number) {
    const next = new Date(`${month}-01T00:00:00Z`)
    next.setUTCMonth(next.getUTCMonth() + direction)
    const first = next.toISOString().slice(0, 10)
    selectDay(first.slice(0, 7) === today.slice(0, 7) ? today : first)
  }

  const byDay = new Map<string, PropertyVisit[]>()
  for (const visit of visits.data ?? []) {
    const day = visitDayKey(new Date(visit.startsAt))
    const existing = byDay.get(day) ?? []
    existing.push(visit)
    byDay.set(day, existing)
  }
  const selectedVisits = byDay.get(selectedDay) ?? []

  return <div className="visit-calendar-page">
    <header className="visit-page-heading">
      <div><span className="visit-heading-icon"><Icon name="calendar" width="25" height="25" /></span><h1>Agenda de visitas</h1></div>
      <button type="button" className="button button-primary" onClick={() => setCreating(true)}><Icon name="plus" /> Nueva visita</button>
    </header>
    {directorOrganizationId && accessToken && <VisitScopeFilter token={accessToken} organizationId={directorOrganizationId}
      value={filter} onChange={next => { setSelectedFilter(next); setConfirmCancel(null); cancel.reset() }} />}
    {feedback && <p className="visit-feedback" role="status"><Icon name="check" />{feedback}</p>}
    <div className="visit-calendar-layout">
      <section className="visit-month" aria-labelledby="visit-month-label">
        <header className="visit-month-header">
          <h2 id="visit-month-label" aria-live="polite">{monthLabel.format(new Date(`${month}-01T00:00:00Z`))}</h2>
          <div className="visit-month-nav">
            <button type="button" className="button button-secondary" onClick={() => selectDay(today)}>Hoy</button>
            <button type="button" aria-label="Mes anterior" onClick={() => moveMonth(-1)}><Icon name="chevronLeft" /></button>
            <button type="button" aria-label="Mes siguiente" onClick={() => moveMonth(1)}><Icon name="chevronRight" /></button>
          </div>
        </header>
        <div className="visit-calendar-grid">
          {weekdays.map(day => <span className="visit-weekday" key={day}>{day}</span>)}
          {calendarDays(month).map((day, index) => {
            if (!day) return <span key={index} className="visit-day-empty" aria-hidden="true" />
            const events = byDay.get(day) ?? []
            const count = events.length ? `, ${events.length} ${events.length === 1 ? 'visita' : 'visitas'}` : ''
            return <button type="button" key={day} className="visit-calendar-day" onClick={() => { selectDay(day); setCreating(true) }}
              aria-pressed={day === selectedDay} aria-current={day === today ? 'date' : undefined}
              aria-label={dayLabel.format(new Date(`${day}T00:00:00Z`)) + count}>
              <span>{Number(day.slice(8))}</span>
              {events.length > 0 && <span className="visit-day-count" aria-hidden="true">{events.length}</span>}
            </button>
          })}
        </div>
      </section>
      <section className="visit-day-agenda" aria-labelledby="visit-day-label">
        <header><h2 id="visit-day-label">{dayLabel.format(new Date(`${selectedDay}T00:00:00Z`))}</h2><span>Hora de Bolivia</span></header>
        {visits.isLoading && <p role="status">Cargando visitas…</p>}
        {visits.isError && <div className="form-error" role="alert">
          {getErrorMessage(visits.error, 'No pudimos cargar las visitas.')}
          <button type="button" className="button button-secondary" onClick={() => visits.refetch()}>Reintentar</button>
        </div>}
        {visits.isSuccess && !selectedVisits.length && <p className="visit-empty">No hay visitas para este día.</p>}
        {selectedVisits.map(visit => (
          <article className="visit-event" key={visit.id}>
            <time dateTime={visit.startsAt}>{visitTime.format(new Date(visit.startsAt))}</time>
            <h3><Link to={`/properties/${visit.property.id}`}>{visit.property.title}</Link></h3>
            <p><Icon name="team" width="16" height="16" />{visit.advisor ? `${visit.advisor.firstName} ${visit.advisor.lastName}` : visit.visitingAdvisorName || 'Sin asesor visitante'}</p>
            {visit.visitorName && <p><Icon name="user" width="16" height="16" />{visit.visitorName}</p>}
            {visit.notes && <p className="visit-event-notes">{visit.notes}</p>}
            {visit.createdById === user?.id && new Date(visit.startsAt).getTime() > Date.now() &&
              (confirmCancel === visit.id ? <div className="visit-cancel-confirm">
                <p>¿Cancelar esta visita?</p>
                {cancel.isError && <p role="alert">{getErrorMessage(cancel.error, 'No pudimos cancelar la visita.')}</p>}
                <button type="button" className="button button-secondary" disabled={cancel.isPending} onClick={() => setConfirmCancel(null)}>Volver</button>
                <button type="button" className="visit-cancel" disabled={cancel.isPending} onClick={() => cancel.mutate(visit)}>{cancel.isPending ? 'Cancelando…' : 'Sí, cancelar'}</button>
              </div> : <button type="button" className="visit-cancel" disabled={cancel.isPending} onClick={() => { cancel.reset(); setConfirmCancel(visit.id) }}>Cancelar visita</button>)}
          </article>
        ))}
      </section>
    </div>
    {creating && accessToken && <VisitDialog token={accessToken} date={selectedDay} onClose={() => setCreating(false)} onSaved={visit => {
      setCreating(false)
      selectDay(visitDayKey(new Date(visit.startsAt)))
      setFeedback('Visita agendada.')
    }} />}
  </div>
}
