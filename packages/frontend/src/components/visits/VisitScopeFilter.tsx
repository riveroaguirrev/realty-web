import { useQuery } from '@tanstack/react-query'
import type { VisitFilter } from '@shared/types/visits'
import { visitsAPI } from '@/services/visits'
import './VisitScopeFilter.css'

const all = 'organization'
const mine = 'mine'

export function VisitScopeFilter({ token, organizationId, value, onChange }: {
  token: string
  organizationId: string
  value: VisitFilter
  onChange: (value: VisitFilter) => void
}) {
  const directory = useQuery({
    queryKey: ['visit-directory', token, organizationId],
    queryFn: ({ signal }) => visitsAPI.directory(token, signal),
    staleTime: 60_000,
  })
  const selected = value.scope === 'mine' ? mine : value.advisorId ? `advisor:${value.advisorId}` : all

  return <div className="visit-scope">
    <label>
      <span>Ver visitas de</span>
      <select value={selected} onChange={event => {
        const next = event.target.value
        if (next === mine) onChange({ scope: 'mine' })
        else if (next === all) onChange({ scope: 'organization' })
        else onChange({ scope: 'organization', advisorId: next.slice('advisor:'.length) })
      }}>
        <option value={mine}>Mis visitas</option>
        <option value={all}>Toda mi inmobiliaria</option>
        {value.advisorId && !directory.data?.some(advisor => advisor.id === value.advisorId) &&
          <option value={selected}>Asesor seleccionado</option>}
        {!!directory.data?.length && <optgroup label="Asesores de mi inmobiliaria">
          {directory.data.map(advisor => <option key={advisor.id} value={`advisor:${advisor.id}`}>{advisor.firstName} {advisor.lastName}</option>)}
        </optgroup>}
      </select>
    </label>
    {directory.isPending && <span role="status">Cargando asesores…</span>}
    {directory.isError && <span role="alert">No pudimos cargar los asesores. <button type="button" onClick={() => void directory.refetch()}>Reintentar</button></span>}
  </div>
}
