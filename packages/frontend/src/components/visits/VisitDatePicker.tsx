import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { visitInstant } from '@shared/types/visits'
import { Icon } from '@/components/ui/Icon'
import './VisitDatePicker.css'

const weekdays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const fullDate = new Intl.DateTimeFormat('es-BO', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })
const fullMonth = new Intl.DateTimeFormat('es-BO', { timeZone: 'UTC', month: 'long', year: 'numeric' })
const accessibleDate = new Intl.DateTimeFormat('es-BO', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

function moveDate(day: string, amount: number) {
  const date = new Date(`${day}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

export function VisitDatePicker({ defaultValue, minDate }: { defaultValue: string; minDate: string }) {
  const initial = visitInstant(defaultValue, '00:00') && defaultValue >= minDate ? defaultValue : minDate
  const [value, setValue] = useState(initial)
  const [month, setMonth] = useState(initial.slice(0, 7))
  const [focusedDay, setFocusedDay] = useState(initial)
  const [open, setOpen] = useState(false)
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const calendar = useRef<HTMLDivElement>(null)
  const first = new Date(`${month}-01T12:00:00Z`)
  const offset = (first.getUTCDay() + 6) % 7
  const last = new Date(first)
  last.setUTCMonth(last.getUTCMonth() + 1, 0)
  const days = Array.from({ length: Math.ceil((offset + last.getUTCDate()) / 7) * 7 }, (_, index) => {
    const day = index - offset + 1
    return day > 0 && day <= last.getUTCDate() ? `${month}-${String(day).padStart(2, '0')}` : null
  })

  function focusDate(day: string) {
    setFocusedDay(day)
    setMonth(day.slice(0, 7))
    const target = calendar.current?.querySelector<HTMLButtonElement>(`[data-day="${day}"]`)
    if (target) target.focus()
    else window.requestAnimationFrame(() => calendar.current?.querySelector<HTMLButtonElement>(`[data-day="${day}"]`)?.focus())
  }

  function choose(day: string) {
    setValue(day)
    setFocusedDay(day)
    setOpen(false)
    trigger.current?.focus()
  }

  function navigateDay(event: KeyboardEvent<HTMLButtonElement>, day: string) {
    const amounts: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    if (!(event.key in amounts)) return
    event.preventDefault()
    const next = moveDate(day, amounts[event.key])
    if (next >= minDate) focusDate(next)
  }

  function changeMonth(direction: number) {
    const next = new Date(first)
    next.setUTCMonth(next.getUTCMonth() + direction)
    const day = next.toISOString().slice(0, 10)
    const firstAvailable = day < minDate ? minDate : day
    setMonth(day.slice(0, 7))
    setFocusedDay(firstAvailable)
  }

  return <div className="visit-date-picker">
    <div className="visit-date-control">
      <label htmlFor={`${id}-trigger`}>Fecha</label>
      <input name="date" type="hidden" value={value} />
      <button ref={trigger} id={`${id}-trigger`} type="button" className="visit-date-trigger"
        aria-expanded={open} aria-controls={`${id}-calendar`} aria-describedby={`${id}-value`}
        onClick={() => {
          if (open) setOpen(false)
          else {
            setOpen(true)
            focusDate(value)
          }
        }}>
        <span id={`${id}-value`}>{fullDate.format(new Date(`${value}T12:00:00Z`))}</span><Icon name="calendar" />
      </button>
    </div>
    {open && <div ref={calendar} className="visit-date-calendar" id={`${id}-calendar`} role="group" aria-label="Elegir fecha de la visita"
      onKeyDown={event => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        setOpen(false)
        trigger.current?.focus()
      }}>
      <header>
        <h3 aria-live="polite">{fullMonth.format(first)}</h3>
        <div>
          <button type="button" aria-label="Mes anterior" disabled={month <= minDate.slice(0, 7)} onClick={() => changeMonth(-1)}><Icon name="chevronLeft" /></button>
          <button type="button" aria-label="Mes siguiente" onClick={() => changeMonth(1)}><Icon name="chevronRight" /></button>
        </div>
      </header>
      <div className="visit-date-days">
        {weekdays.map(day => <span key={day} className="visit-date-weekday">{day}</span>)}
        {days.map((day, index) => day ? <button key={day} type="button" data-day={day}
          disabled={day < minDate} tabIndex={day === focusedDay ? 0 : -1}
          aria-label={accessibleDate.format(new Date(`${day}T12:00:00Z`))}
          aria-pressed={day === value} aria-current={day === minDate ? 'date' : undefined}
          onClick={() => choose(day)} onKeyDown={event => navigateDay(event, day)}>{Number(day.slice(8))}</button>
          : <span key={index} aria-hidden="true" />)}
      </div>
      <footer><button type="button" onClick={() => choose(minDate)}>Hoy</button><button type="button" onClick={() => { setOpen(false); trigger.current?.focus() }}>Cerrar calendario</button></footer>
    </div>}
  </div>
}
