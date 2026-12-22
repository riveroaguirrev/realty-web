import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { VISIT_TIME_ZONE, visitDayKey, type VisitPeriod } from '@shared/types/visits'
import { Icon } from '@/components/ui/Icon'
import { Pagination } from '@/components/ui/Pagination'
import { getErrorMessage } from '@/utils/errorMessage'
import { visitsAPI, visitsKey } from '@/services/visits'
import './PropertyVisits.css'

const pageSize = 6
const visitDate = new Intl.DateTimeFormat('es-BO', {
  timeZone: VISIT_TIME_ZONE, dateStyle: 'medium', timeStyle: 'short',
})

export function PropertyVisits({ propertyId, token }: { propertyId: string; token: string }) {
  const [open, setOpen] = useState(false)
  const [period, setPeriod] = useState<VisitPeriod>('upcoming')
  const [page, setPage] = useState(1)
  const { data, error, isPending, isError, isFetching, refetch } = useQuery({
    queryKey: [...visitsKey(token), 'property', propertyId, period, page],
    queryFn: ({ signal }) => visitsAPI.listForProperty(token, propertyId, period, page, pageSize, signal),
    enabled: open,
  })

  const totalPages = Math.ceil((data?.total ?? 0) / pageSize)

  function changePeriod(next: VisitPeriod) {
    if (next === period) return
    setPeriod(next)
    setPage(1)
  }

  return <details className="property-visits" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><Icon name="calendar" /><span>Mis visitas</span><Icon name="chevronRight" className="property-visits-chevron" /></summary>
    {open && <div className="property-visits-content">
      <div className="property-visits-toolbar">
        <div role="group" aria-label="Período de visitas">
          <button type="button" aria-pressed={period === 'upcoming'} onClick={() => changePeriod('upcoming')}>Próximas</button>
          <button type="button" aria-pressed={period === 'past'} onClick={() => changePeriod('past')}>Pasadas</button>
        </div>
        <Link to="/visits">Ver agenda</Link>
      </div>
      {isPending && <p role="status" className="property-visits-message">Cargando visitas…</p>}
      {isError && <div className="form-error" role="alert">
        <p>{getErrorMessage(error, 'No pudimos cargar las visitas de esta propiedad.')}</p>
        <button type="button" className="button button-secondary" onClick={() => void refetch()}>Reintentar</button>
      </div>}
      {data && !data.visits.length && <p className="property-visits-message">
        {period === 'upcoming' ? 'No tienes próximas visitas en esta propiedad.' : 'No tienes visitas pasadas en esta propiedad.'}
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
              <Link to={`/visits?date=${visitDayKey(startsAt)}`}>Ver en calendario</Link>
            </div>
            <p><Icon name="team" width="16" height="16" />{advisor ? `Asesor visitante: ${advisor}` : 'Sin asesor visitante'}</p>
            {visit.visitorName && <p><Icon name="user" width="16" height="16" />Visitante: {visit.visitorName}</p>}
            {visit.notes && <p className="property-visit-notes">{visit.notes}</p>}
          </li>
        })}
      </ul>}
      <Pagination page={page} totalPages={totalPages} onChange={setPage} disabled={isFetching} />
    </div>}
  </details>
}
