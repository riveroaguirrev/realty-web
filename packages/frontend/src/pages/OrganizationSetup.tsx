import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { inviteCodeSchema } from '@shared/validation/auth'
import { useAuth } from '@/hooks/useAuth'
import { AuthLayout } from '@/components/layout/AuthLayout'

export function OrganizationSetup() {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const [code, setCode] = useState('')

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const result = inviteCodeSchema.safeParse(code)
    if (result.success) navigate('/invite?code=' + encodeURIComponent(result.data))
  }

  return <AuthLayout title="Únete a una inmobiliaria" description="Abre el enlace que te envió tu administrador o ingresa el código de invitación.">
    <form onSubmit={submit} className="space-y-4">
      <label htmlFor="organization-invite-code" className="block font-semibold">Código de invitación</label>
      <input id="organization-invite-code" value={code} onChange={event => setCode(event.target.value)} maxLength={128} required className="w-full border rounded-lg p-3" />
      <button type="submit" disabled={!code.trim()} className="button button-primary">Continuar</button>
    </form>
    {user?.requiresOrganization && !user.organizationId
      ? <button type="button" className="button button-secondary mt-4" onClick={() => void logout()}>Cerrar sesión</button>
      : <Link to="/organization/dashboard" className="button button-secondary mt-4">Volver a mi inmobiliaria</Link>}
  </AuthLayout>
}
