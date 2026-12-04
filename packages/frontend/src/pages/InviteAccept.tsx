import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { inviteCodeSchema } from '@shared/validation/auth'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { useAuth } from '@/hooks/useAuth'
import { useOrganization } from '@/hooks/useOrganization'
import { authLink, formErrors } from '@/utils/authFlow'

export function InviteAccept() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { isAuthenticated, isReady, isLoading: authLoading, logout, user } = useAuth()
  const { acceptInvite, isLoading } = useOrganization()
  const [error, setError] = useState('')
  const code = inviteCodeSchema.safeParse(params.get('code'))
  const next = '/invite?' + params.toString()

  const join = async () => {
    if (!code.success) return
    setError('')
    try {
      await acceptInvite(code.data)
      navigate('/organization/dashboard', { replace: true })
    } catch (failure) { setError(Object.values(formErrors(failure)).flat().join(' ')) }
  }
  const switchAccount = async () => {
    setError('')
    try { await logout() } catch (failure) { setError(Object.values(formErrors(failure)).flat().join(' ')) }
  }

  if (!code.success) return <AuthLayout title="Invitación incompleta" description="Pide a tu inmobiliaria que te comparta el enlace completo.">
    <Link to="/" className="button button-secondary w-full">Volver a Realty</Link>
  </AuthLayout>
  return <AuthLayout title="Únete a tu inmobiliaria" description="Confirma con el correo al que se dirigió la invitación.">
    {!isReady ? <p role="status">Comprobando tu sesión…</p> : (
      <div className="space-y-4">
        {error && <p role="alert" className="form-error">{error}</p>}
        {isAuthenticated ? <>
          <p>Sesión iniciada con <strong>{user?.email}</strong></p>
          <button type="button" onClick={() => void join()} disabled={isLoading || authLoading} className="button button-primary w-full">
            {isLoading ? 'Aceptando…' : 'Aceptar invitación'}
          </button>
          <button type="button" onClick={() => void switchAccount()} disabled={isLoading || authLoading} className="button button-secondary w-full">Usar otra cuenta</button>
        </> : <>
          <Link to={'/auth/register?code=' + encodeURIComponent(code.data)} className="button button-primary w-full">Crear cuenta</Link>
          <Link to={authLink('/auth/login', next)} className="button button-secondary w-full">Iniciar sesión con mi cuenta</Link>
        </>}
      </div>
    )}
  </AuthLayout>
}
