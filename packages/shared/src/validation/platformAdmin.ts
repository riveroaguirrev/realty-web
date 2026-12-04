import { z } from 'zod'
import { emailSchema, organizationSchema } from './auth'

export const planTierSchema = z.enum(['FREE', 'PREMIUM', 'ENTERPRISE'])
export const seatLimitSchema = z.number().int('El cupo debe ser un número entero.')
  .min(1, 'El límite debe ser de al menos una cuenta.').max(2_147_483_647)
export const directorSchema = z.object({ email: emailSchema }).strict()
export const planSchema = z.object({ maxAdvisors: seatLimitSchema }).strict()
const organizationSettings = organizationSchema.pick({ name: true, city: true, region: true }).extend({
  tier: planTierSchema,
  maxAdvisors: seatLimitSchema.optional(),
})
export const createNetworkSchema = organizationSettings.extend({ directorEmail: emailSchema }).strict()
export const updateNetworkSchema = organizationSettings.extend({
  city: organizationSchema.shape.city.or(z.literal('')),
  region: organizationSchema.shape.region.or(z.literal('')),
}).strict()
