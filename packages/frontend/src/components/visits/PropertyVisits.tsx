import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { VISIT_TIME_ZONE, visitDayKey, type VisitFilter, type VisitPeriod } from '@shared/types/visits'
import { Icon } from '@/components/ui/Icon'
import { Pagination } from '@/components/ui/Pagination'
import { getErrorMessage } from '@/utils/errorMessage'
import { visitFilterParams, visitsAPI, visitsKey } from '@/services/visits'
import { VisitScopeFilter } from './VisitScopeFilter'
import './PropertyVisits.css'

const pageSize = 6
const visitDate = new Intl.DateTimeFormat('es-BO', {
  timeZone: VISIT_TIME_ZONE, dateStyle: 'medium', timeStyle: 'short',
})

export function PropertyVisits({ propertyId, token, active, directorOrganizationId }: {
  propertyId: string
  token: string
  active: boolean
  directorOrganizationId?: string
}) {
  const [selectedFilter, setSelectedFilter] = useState<VisitFilter>({ scope: 'mine' })
  const filter: VisitFilter = directorOrganizationId ? selectedFilter : { scope: 'mine' }
  const [period, setPeriod] = useState<VisitPeriod>('upcoming')
  const [page, setPage] = useState(1)
  const { data, error, isPending, isError, isFetching, refetch } = useQuery({
    queryKey: [...visitsKey(token), 'property', propertyId, period, page, directorOrganizationId, filter],
    queryFn: ({ signal }) => visitsAPI.listForProperty(token, propertyId, period, page, pageSize, filter, signal),
    enabled: active,
  })

  const totalPages = Math.ceil((data?.total ?? 0) / pageSize)

  function changePeriod(next: VisitPeriod) {
    if (next === period) return
    setPeriod(next)
    setPage(1)
  }

  function calendarLink(day?: string) {
    const params = visitFilterParams(filter)
    if (day) params.set('date', day)
    const search = params.toString()
    return search ? `/visits?${search}` : '/visits'
  }

  return <div className="property-visits">
    <div className="property-visits-toolbar">
      <div role="group" aria-label="Período de visitas">
        <button type="button" aria-pressed={period === 'upcoming'} onClick={() => changePeriod('upcoming')}>Próximas</button>
        <button type="button" aria-pressed={period === 'past'} onClick={() => changePeriod('past')}>Pasadas</button>
      </div>
      <Link to={calendarLink()}>Ver agenda</Link>
      {active && directorOrganizationId && <VisitScopeFilter token={token} organizationId={directorOrganizationId}
        value={filter} onChange={next => { setSelectedFilter(next); setPage(1) }} />}
    </div>
    {isPending && <p role="status" className="property-visits-message">Cargando visitas…</p>}
    {isError && <div className="form-error" role="alert">
      <p>{getErrorMessage(error, 'No pudimos cargar las visitas de esta propiedad.')}</p>
      <button type="button" className="button button-secondary" onClick={() => void refetch()}>Reintentar</button>
    </div>}
    {data && !data.visits.length && <p className="property-visits-message">
      {period === 'upcoming' ? 'No hay próximas visitas para este filtro.' : 'No hay visitas pasadas para este filtro.'}
    </p>}
    {!!data?.visits.length && <ul className="property-visits-list" aria-busy={isFetching}>
      {data.visits.map(visit => {
        const startsAt = new Date(visit.startsAt)
        const advisor = visit.advisor
          ? `${visit.advisor.firstName} ${visit.advisor.lastName}`
          : visit.visitingAdvisorName
        return <li key={visit.id}>
          <div className="property-visit-date">
            <time dateTime={visit.startsAt}>{visitDate.format(startsAt)}</time>
            <Link to={calendarLink(visitDayKey(startsAt))}>Ver en calendario</Link>
          </div>
          <p><Icon name="team" width="16" height="16" />{advisor ? `Asesor visitante: ${advisor}` : 'Sin asesor visitante'}</p>
          {visit.visitorName && <p><Icon name="user" width="16" height="16" />Visitante: {visit.visitorName}</p>}
          {visit.notes && <p className="property-visit-notes">{visit.notes}</p>}
        </li>
      })}
    </ul>}
    <Pagination page={page} totalPages={totalPages} onChange={setPage} disabled={isFetching} />
  </div>
}
