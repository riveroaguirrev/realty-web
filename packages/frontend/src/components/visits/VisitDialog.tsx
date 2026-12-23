import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { PropertyVisit, VisitInput } from '@shared/types/visits'
import { visitDayKey } from '@shared/types/visits'
import { Icon } from '@/components/ui/Icon'
import { visitsAPI, visitsKey } from '@/services/visits'
import { getErrorMessage } from '@/utils/errorMessage'
import { VisitDatePicker } from './VisitDatePicker'
import { VisitPropertyPicker } from './VisitPropertyPicker'
import { FilterSelect } from '@/components/ui/FilterSelect'
import './VisitDialog.css'

const MANUAL_ADVISOR = 'manual-advisor-name'

interface VisitDialogProps {
  token: string
  property?: { id: string; title: string }
  date?: string
  onClose: () => void
  onSaved: (visit: PropertyVisit) => void
}

export function VisitDialog({ token, property, date, onClose, onSaved }: VisitDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [advisorChoice, setAdvisorChoice] = useState('')
  const [selectedPropertyId, setSelectedPropertyId] = useState('')
  const [propertyError, setPropertyError] = useState(false)
  const propertyFieldId = useId()
  const advisorFieldId = useId()
  const queryClient = useQueryClient()
  const today = visitDayKey(new Date())
  const options = useQuery({
    queryKey: ['visit-options', token],
    queryFn: ({ signal }) => visitsAPI.options(token, signal),
  })
  const create = useMutation({
    mutationFn: (input: VisitInput) => visitsAPI.create(token, input),
    onSuccess: visit => {
      void queryClient.invalidateQueries({ queryKey: visitsKey(token) })
      onSaved(visit)
    },
  })

  useEffect(() => {
    const modal = dialog.current
    modal?.showModal()
    return () => modal?.close()
  }, [])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (create.isPending || !options.data) return
    if (!property && !selectedPropertyId) {
      setPropertyError(true)
      document.getElementById(propertyFieldId)?.focus()
      return
    }
    const fields = new FormData(event.currentTarget)
    create.mutate({
      propertyId: property?.id ?? selectedPropertyId,
      date: String(fields.get('date')),
      time: String(fields.get('time')),
      advisorId: advisorChoice && advisorChoice !== MANUAL_ADVISOR ? advisorChoice : undefined,
      visitingAdvisorName: advisorChoice === MANUAL_ADVISOR ? String(fields.get('visitingAdvisorName') ?? '').trim() : undefined,
      visitorName: String(fields.get('visitorName') ?? ''),
      notes: String(fields.get('notes') ?? ''),
    })
  }

  const hasProperty = Boolean(property || options.data?.properties.length)

  return createPortal(
    <dialog ref={dialog} className="visit-dialog" aria-labelledby="visit-dialog-title" onCancel={event => {
      event.preventDefault()
      if (!create.isPending) onClose()
    }}>
      <header className="visit-dialog-header">
        <span className="visit-dialog-icon"><Icon name="calendar" width="24" height="24" /></span>
        <h2 id="visit-dialog-title">Agendar visita</h2>
        <button type="button" className="visit-dialog-close" aria-label="Cerrar" onClick={onClose} disabled={create.isPending}><Icon name="close" /></button>
      </header>
      <form onSubmit={submit} aria-busy={create.isPending}>
        {options.isPending && <p role="status">Cargando opciones…</p>}
        {options.isError && <div className="form-error" role="alert">
          {getErrorMessage(options.error, 'No pudimos cargar las opciones.')}
          <button type="button" className="button button-secondary" onClick={() => options.refetch()}>Reintentar</button>
        </div>}
        {options.isSuccess && !hasProperty && <p>Publica una propiedad para poder agendar una visita.</p>}
        <fieldset disabled={create.isPending || !options.data || !hasProperty}>
          <div className="visit-property-field">
            <label htmlFor={property ? undefined : propertyFieldId}>Propiedad</label>
            {property ? <div className="visit-property-fixed">
              <span className="visit-property-symbol"><Icon name="home" width="22" height="22" /></span>
              <strong>{property.title}</strong>
            </div> : <VisitPropertyPicker id={propertyFieldId} properties={options.data?.properties ?? []}
              value={selectedPropertyId} onChange={id => { setSelectedPropertyId(id); setPropertyError(false) }}
              disabled={create.isPending || !options.data || !hasProperty} invalid={propertyError} />}
          </div>
          <div className="visit-fields-row">
            <VisitDatePicker defaultValue={date || today} minDate={today} />
            <label className="visit-time-field">Hora de Bolivia<input name="time" type="time" required /></label>
          </div>
          <div className="visit-people-fields">
            <div className="visit-advisor-field">
              <label htmlFor={advisorFieldId}>Asesor visitante <span>(opcional)</span></label>
              <FilterSelect id={advisorFieldId} label="Asesor visitante" value={advisorChoice}
                options={[
                  ['', 'Sin asesor visitante'],
                  ...(options.data?.advisors ?? []).map(advisor => [advisor.id, `${advisor.firstName} ${advisor.lastName}`] as [string, string]),
                  [MANUAL_ADVISOR, 'Otro'],
                ]}
                onChange={setAdvisorChoice} disabled={create.isPending || !options.data || !hasProperty} />
            </div>
            <label>Nombre del visitante <span>(opcional)</span><input name="visitorName" maxLength={100} autoComplete="off" /></label>
            {advisorChoice === MANUAL_ADVISOR && <label className="visit-manual-advisor">Nombre del asesor visitante
              <input name="visitingAdvisorName" type="text" maxLength={100} required />
            </label>}
          </div>
          <details className="visit-notes">
            <summary><Icon name="file" width="17" height="17" />Notas <span>(opcional)</span><Icon name="chevronRight" width="16" height="16" /></summary>
            <label className="sr-only" htmlFor={`${propertyFieldId}-notes`}>Notas de la visita</label>
            <textarea id={`${propertyFieldId}-notes`} name="notes" rows={2} maxLength={500} />
          </details>
        </fieldset>
        {create.isError && <p className="form-error" role="alert">{getErrorMessage(create.error, 'No pudimos agendar la visita.')}</p>}
        <footer className="visit-dialog-actions">
          <button type="button" className="button button-secondary" onClick={onClose} disabled={create.isPending}>Cerrar</button>
          <button type="submit" className="button button-primary" disabled={create.isPending || !options.data || !hasProperty}>{create.isPending ? 'Guardando…' : 'Agendar visita'}</button>
        </footer>
      </form>
    </dialog>, document.body,
  )
}
