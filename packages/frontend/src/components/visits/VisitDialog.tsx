import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { PropertyVisit, VisitInput } from '@shared/types/visits'
import { visitDayKey } from '@shared/types/visits'
import { Icon } from '@/components/ui/Icon'
import { visitsAPI, visitsKey } from '@/services/visits'
import { getErrorMessage } from '@/utils/errorMessage'
import { VisitDatePicker } from './VisitDatePicker'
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
    const fields = new FormData(event.currentTarget)
    create.mutate({
      propertyId: property?.id ?? String(fields.get('propertyId')),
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
          <label>Propiedad
            {property ? <input value={property.title} readOnly /> :
              <select name="propertyId" defaultValue="" required>
                <option value="" disabled>Seleccionar propiedad</option>
                {options.data?.properties.map(item => <option key={item.id} value={item.id}>{item.title} · {item.city}</option>)}
              </select>}
          </label>
          <div className="visit-fields-row">
            <VisitDatePicker defaultValue={date || today} minDate={today} />
            <label className="visit-time-field">Hora de Bolivia<input name="time" type="time" required /></label>
          </div>
          <label>Asesor visitante <span>(opcional)</span>
            <select name="advisorChoice" value={advisorChoice} onChange={event => setAdvisorChoice(event.target.value)}>
              <option value="">Sin asesor visitante</option>
              {!!options.data?.advisors.length && <optgroup label="Asesores de tu organización">
                {options.data.advisors.map(advisor => <option key={advisor.id} value={advisor.id}>{advisor.firstName} {advisor.lastName}</option>)}
              </optgroup>}
              <option value={MANUAL_ADVISOR}>Otro</option>
            </select>
          </label>
          {advisorChoice === MANUAL_ADVISOR && <label>Nombre del asesor visitante
            <input name="visitingAdvisorName" type="text" maxLength={100} required />
          </label>}
          <label>Nombre del visitante <span>(opcional)</span><input name="visitorName" maxLength={100} /></label>
          <label>Notas <span>(opcional)</span><textarea name="notes" rows={2} maxLength={500} /></label>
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
