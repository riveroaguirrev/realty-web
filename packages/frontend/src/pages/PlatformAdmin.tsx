import { useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import type { ManagedNetwork, NetworkPlan, PlanTier } from '@shared/types/platformAdmin'
import { createNetworkSchema, directorSchema, seatLimitSchema, updateNetworkSchema } from '@shared/validation/platformAdmin'
import { CopyableCode } from '@/components/ui/CopyableCode'
import { Icon } from '@/components/ui/Icon'
import { useAuth } from '@/hooks/useAuth'
import { platformAdminAPI } from '@/services/platformAdmin'
import { formErrors } from '@/utils/authFlow'
import './OrganizationDashboard.css'
import './PlatformAdmin.css'

const planLabel: Record<PlanTier, string> = { FREE: 'Gratis', PREMIUM: 'Premium', ENTERPRISE: 'Empresarial' }
type AdminAPI = ReturnType<typeof platformAdminAPI>

const requestError = (error: unknown) => Object.values(formErrors(error)).flat().join(' ')

function usePanelAction(refresh: () => Promise<unknown>) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const run = async (work: () => Promise<string>) => {
    if (pending) return
    setPending(true)
    setError('')
    setMessage('')
    try {
      setMessage(await work())
      await refresh()
    } catch (failure) { setError(requestError(failure)) }
    finally { setPending(false) }
  }
  const feedback = <>
    {error && <p role="alert" className="form-error">{error}</p>}
    {message && <p role="status" className="platform-success">{message}</p>}
  </>
  return { pending, run, feedback }
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="platform-field"><span>{label}</span>{children}</label>
}

function PlanSelect({ tier, plans, onChange }: { tier: PlanTier; plans: NetworkPlan[]; onChange: (tier: PlanTier) => void }) {
  return <Field label="Plan">
    <select value={tier} onChange={event => onChange(event.target.value as PlanTier)}>
      {plans.map(plan => <option key={plan.tier} value={plan.tier}>{planLabel[plan.tier]}</option>)}
    </select>
  </Field>
}

function NetworkForm({ api, plans, network, refresh }: {
  api: AdminAPI; plans: NetworkPlan[]; network?: ManagedNetwork; refresh: () => Promise<unknown>
}) {
  const { pending, run, feedback } = usePanelAction(refresh)
  const [tier, setTier] = useState<PlanTier>(network?.tier ?? 'FREE')
  const [limit, setLimit] = useState(String(network?.maxAdvisors ?? plans.find(plan => plan.tier === tier)?.maxAdvisors ?? ''))
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const fields = Object.fromEntries(new FormData(form))
    const data = { ...fields, tier, maxAdvisors: Number(limit) }
    void run(async () => {
      if (network) {
        await api.updateNetwork(network.id, updateNetworkSchema.parse(data))
        return 'Cambios guardados.'
      }
      await api.createNetwork(createNetworkSchema.parse(data))
      form.reset()
      return 'Inmobiliaria creada. Su enlace de administrador está en la lista.'
    })
  }
  const applyPlanLimit = (selected: PlanTier) => {
    setTier(selected)
    setLimit(String(plans.find(plan => plan.tier === selected)?.maxAdvisors ?? ''))
  }
  return <form onSubmit={submit} className="platform-form">
    <fieldset className="platform-form-grid" disabled={pending}>
      <Field label="Nombre de la inmobiliaria"><input name="name" required maxLength={100} defaultValue={network?.name} /></Field>
      <Field label="Ciudad"><input name="city" required={!network} maxLength={100} defaultValue={network?.city} /></Field>
      <Field label="Departamento o región"><input name="region" required={!network} maxLength={100} defaultValue={network?.region} /></Field>
      {!network && <Field label="Correo del administrador"><input name="directorEmail" type="email" required maxLength={254} /></Field>}
      <PlanSelect tier={tier} plans={plans} onChange={applyPlanLimit} />
      <Field label="Límite de cuentas"><input name="maxAdvisors" type="number" required min="1" max="2147483647" value={limit} onChange={event => setLimit(event.target.value)} /></Field>
      <button type="button" className="platform-text-button" onClick={() => applyPlanLimit(tier)}>Usar cupo predeterminado del plan</button>
    </fieldset>
    {feedback}
    <button type="submit" className="button button-primary" disabled={pending}>{pending ? 'Guardando…' : network ? 'Guardar cambios' : 'Crear inmobiliaria'}</button>
  </form>
}

function NetworkCard({ network, ...props }: { network: ManagedNetwork; plans: NetworkPlan[]; api: AdminAPI; refresh: () => Promise<unknown> }) {
  const { api, refresh } = props
  const { pending, run, feedback } = usePanelAction(refresh)
  const assign = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const email = new FormData(form).get('email')
    void run(async () => {
      const result = await api.assignDirector(network.id, directorSchema.parse({ email }).email)
      form.reset()
      return result.data.assigned ? 'Administrador asignado.' : 'Enlace de administrador creado.'
    })
  }
  return <article className="platform-card">
    <header className="platform-card-heading">
      <div><h3>{network.name}</h3><p>{[network.city, network.region === network.city ? '' : network.region].filter(Boolean).join(', ')}</p></div>
      <span className="platform-plan-name">{planLabel[network.tier]}</span>
    </header>
    <dl className="platform-stats">
      <div><dt>Límite</dt><dd>{network.seats.limit}</dd></div>
      <div><dt>Cuentas</dt><dd>{network.seats.occupied}</dd></div>
      <div><dt>Reservados</dt><dd>{network.seats.reserved}</dd></div>
      <div><dt>Disponibles</dt><dd>{network.seats.available}</dd></div>
    </dl>
    <section className="platform-directors" aria-label="Administradores">
      <h4>Administradores</h4>
      {network.directors.length ? <ul>{network.directors.map(director => <li key={director.id}>
        <span>{director.email}</span>
        {network.directors.length > 1 && <button type="button" className="platform-text-button" disabled={pending} aria-label={`Quitar permiso de administrador a ${director.email}`} onClick={() => void run(async () => {
          await api.revokeDirector(network.id, director.id)
          return 'Permiso de administrador retirado.'
        })}>Quitar permiso</button>}
      </li>)}</ul> : <p>Sin administrador activo.</p>}
      {network.directorInvites.map(invite => <div className="platform-invite" key={invite.id}>
        <div><strong>{invite.email}</strong><p>Invitación pendiente · vence el {new Date(invite.expiresAt).toLocaleDateString()}</p></div>
        <CopyableCode code={invite.inviteLink} contentLabel="enlace" />
        <button type="button" className="platform-text-button" disabled={pending} onClick={() => void run(async () => {
          await api.cancelDirectorInvite(network.id, invite.id)
          return 'Invitación cancelada.'
        })}>Cancelar invitación</button>
      </div>)}
      <details>
        <summary>Asignar administrador</summary>
        <form onSubmit={assign} className="platform-inline-form">
          <Field label="Correo del administrador"><input name="email" type="email" required maxLength={254} disabled={pending} /></Field>
          <button type="submit" className="button button-secondary" disabled={pending}>Asignar</button>
        </form>
      </details>
      {feedback}
    </section>
    <details className="platform-edit">
      <summary>Editar inmobiliaria y cupos</summary>
      <NetworkForm network={network} {...props} />
    </details>
  </article>
}

function PlanForm({ plan, api, refresh }: { plan: NetworkPlan; api: AdminAPI; refresh: () => Promise<unknown> }) {
  const { pending, run, feedback } = usePanelAction(refresh)
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const limit = new FormData(event.currentTarget).get('limit')
    void run(async () => {
      await api.updatePlan(plan.tier, seatLimitSchema.parse(Number(limit)))
      return 'Cupo predeterminado guardado.'
    })
  }
  return <form className="platform-card platform-form" onSubmit={submit}>
    <h3>{planLabel[plan.tier]}</h3>
    <Field label="Cupo predeterminado"><input name="limit" type="number" required min="1" max="2147483647" defaultValue={plan.maxAdvisors} disabled={pending} /></Field>
    <button className="button button-secondary" type="submit" disabled={pending}>Guardar</button>
    {feedback}
  </form>
}

export function PlatformAdmin() {
  const { accessToken, user } = useAuth()
  const [section, setSection] = useState<'networks' | 'plans'>('networks')
  const [search, setSearch] = useState('')
  const api = platformAdminAPI(accessToken!)
  const overview = useQuery({ queryKey: ['platform-overview', user?.id], queryFn: api.overview, enabled: Boolean(accessToken), staleTime: 0 })
  const filtered = overview.data?.networks.filter(network =>
    [network.name, network.city, network.region].some(value => value.toLowerCase().includes(search.trim().toLowerCase())))

  return <main className="platform-admin">
    <header className="platform-header">
      <div><span>Realty</span><h1>Panel de superadmin</h1></div>
      <Link to="/dashboard" className="button button-secondary">Volver a mi espacio</Link>
    </header>
    <nav className="platform-nav" aria-label="Secciones de administración">
      <button type="button" aria-pressed={section === 'networks'} onClick={() => setSection('networks')}><Icon name="building" /> Inmobiliarias</button>
      <button type="button" aria-pressed={section === 'plans'} onClick={() => setSection('plans')}><Icon name="check" /> Planes</button>
    </nav>
    {overview.isPending && <p role="status">Cargando administración…</p>}
    {overview.isError && <div role="alert"><p>{requestError(overview.error)}</p><button className="button button-secondary" onClick={() => void overview.refetch()}>Reintentar</button></div>}
    {overview.data && section === 'networks' && <section>
      <div className="platform-section-heading"><h2>Inmobiliarias</h2><Field label="Buscar inmobiliaria"><input type="search" value={search} onChange={event => setSearch(event.target.value)} /></Field></div>
      <details className="platform-card platform-create">
        <summary>Crear inmobiliaria</summary>
        <NetworkForm api={api} plans={overview.data.plans} refresh={overview.refetch} />
      </details>
      <div className="platform-grid">
        {filtered?.map(network => <NetworkCard key={network.id} network={network} plans={overview.data.plans} api={api} refresh={overview.refetch} />)}
      </div>
      {!filtered?.length && <p>{search ? 'No hay inmobiliarias con esa búsqueda.' : 'Todavía no hay inmobiliarias.'}</p>}
    </section>}
    {overview.data && section === 'plans' && <section>
      <h2>Planes</h2>
      <p>El cupo predeterminado se usa al crear una inmobiliaria o al aplicarlo desde su configuración.</p>
      <div className="platform-grid platform-plans">
        {overview.data.plans.map(plan => <PlanForm key={plan.tier} plan={plan} api={api} refresh={overview.refetch} />)}
      </div>
    </section>}
  </main>
}
