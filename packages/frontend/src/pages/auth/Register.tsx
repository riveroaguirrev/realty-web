import { FormEvent, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { UserRole } from '@shared/types'
import { inviteCodeSchema, registrationFormSchema } from '@shared/validation/auth'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { AuthField, FormError } from '@/components/ui/AuthField'
import { useAuth } from '@/hooks/useAuth'
import { authLink, formErrors, safeNext, savePending } from '@/utils/authFlow'
export function Register() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const code = inviteCodeSchema.safeParse(params.get('code'))
  const next = safeNext(params.get('next'), '/auth/profile')
  const loginNext = code.success ? '/invite?code=' + encodeURIComponent(code.data) : '/dashboard'
  const { register, isLoading } = useAuth()
  const [data, setData] = useState({ firstName: '', lastName: '', email: '', phone: '+591 ', password: '', confirmPassword: '' })
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const change = (event: React.ChangeEvent<HTMLInputElement>) => {
    setData({ ...data, [event.target.name]: event.target.value })
    setErrors({ ...errors, [event.target.name]: [], _form: [] })
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      const { confirmPassword: _confirm, ...payload } = registrationFormSchema.parse({ ...data, role: UserRole.ADVISOR, inviteCode: code.data })
      const result = await register(payload)
      savePending(result, next)
      navigate(authLink('/auth/verify', next))
    } catch (error) { setErrors(formErrors(error)) }
  }
  if (!code.success) return <AuthLayout title="Registro por invitación" description="Pide al administrador de tu inmobiliaria un enlace para crear tu cuenta.">
    <Link to="/auth/login" className="button button-primary w-full">Inicia sesión</Link>
  </AuthLayout>
  return <AuthLayout title="Crea tu cuenta" description="Usa el correo al que se dirigió tu invitación.">
    <form noValidate onSubmit={submit} className="space-y-5">
      <FormError errors={errors} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <AuthField label="Nombres" name="firstName" autoComplete="given-name" required value={data.firstName} onChange={change} error={errors.firstName} disabled={isLoading} />
        <AuthField label="Apellidos" name="lastName" autoComplete="family-name" required value={data.lastName} onChange={change} error={errors.lastName} disabled={isLoading} />
      </div>
      <AuthField label="Correo electrónico" name="email" type="email" autoComplete="email" required value={data.email} onChange={change} error={errors.email} disabled={isLoading} />
      <AuthField label="Celular con WhatsApp" name="phone" type="tel" autoComplete="tel" hint="Otros usuarios podrán contactarte a este número desde Realty." required value={data.phone} onChange={change} error={errors.phone} disabled={isLoading} />
      <AuthField label="Contraseña" name="password" type="password" autoComplete="new-password" hint="Usa al menos 12 caracteres. Puedes usar una frase." required value={data.password} onChange={change} error={errors.password} disabled={isLoading} />
      <AuthField label="Confirmar contraseña" name="confirmPassword" type="password" autoComplete="new-password" required value={data.confirmPassword} onChange={change} error={errors.confirmPassword} disabled={isLoading} />
      <button className="button button-primary w-full" disabled={isLoading}>{isLoading ? 'Creando cuenta…' : 'Crear cuenta'}</button>
    </form>
    <p className="mt-6 text-center">¿Ya tienes cuenta? <Link to={authLink('/auth/login', loginNext)} className="text-green-700 font-semibold">Inicia sesión para unirte</Link></p>
  </AuthLayout>
}
