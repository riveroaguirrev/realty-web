export const MAX_PARKING_COUNT = 2_147_483_647

export function isParkingCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_PARKING_COUNT
}
