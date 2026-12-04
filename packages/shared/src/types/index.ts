// ============================================================================
// AUTH TYPES
// ============================================================================

export enum UserRole {
  ADVISOR = 'ADVISOR',
  BUYER = 'BUYER',
}

export enum AdvisorRole {
  AGENT = 'AGENT',
  MANAGER = 'MANAGER',
  DIRECTOR = 'DIRECTOR',
}

export enum Permission {
  PLATFORM_ADMIN = 'platform:admin',
  ORG_ADMIN = 'org:admin',
  PROPERTY_LIST = 'property:list',
  PROPERTY_CREATE = 'property:create',
  PROPERTY_DELETE = 'property:delete',
  ADVISOR_MANAGE = 'advisor:manage',
}

export interface User {
  id: string
  email: string
  role: UserRole
  firstName: string
  lastName: string
  profileImage?: string
  bio?: string
  phone?: string
  organizationId?: string
  organizationName?: string
  requiresOrganization?: boolean
  roleInOrganization?: AdvisorRole
  permissions?: Permission[]
  createdAt: Date
  updatedAt: Date
}

export interface AuthPayload {
  email: string
  password: string
}

export interface SignUpPayload extends AuthPayload {
  inviteCode: string
  firstName: string
  lastName: string
  phone: string
  role: UserRole.ADVISOR
}

export interface SignupPendingAuth {
  status: 'EMAIL_VERIFICATION_REQUIRED'
  email: string
}

export interface AuthResponse {
  status: 'AUTHENTICATED'
  user: User
  accessToken: string
  refreshToken: string
}

export interface PendingAuth {
  status: 'EMAIL_VERIFICATION_REQUIRED' | 'DEVICE_VERIFICATION_REQUIRED'
  email: string
  challengeId?: string
  sessionLimit?: 1 | 2
}
export type LoginResult = AuthResponse | PendingAuth
export interface RecoveryGrant {
  challengeId: string
  recoveryToken: string
}

// ============================================================================
// PROPERTY TYPES
// ============================================================================

export enum PropertyType {
  RESIDENTIAL = 'RESIDENTIAL',
  COMMERCIAL = 'COMMERCIAL',
  LAND = 'LAND',
  APARTMENT = 'APARTMENT',
  HOUSE = 'HOUSE',
  OFFICE = 'OFFICE',
  INDUSTRIAL = 'INDUSTRIAL',
}

export enum PropertyStatus {
  AVAILABLE = 'AVAILABLE',
  UNDER_OFFER = 'UNDER_OFFER',
  SOLD = 'SOLD',
  RENT = 'RENT',
  ARCHIVED = 'ARCHIVED',
}

export interface Property {
  id: string
  title: string
  description?: string
  type: PropertyType
  operation?: 'SALE' | 'RENTAL' | 'ANTICRETIC'
  price: number
  currency: string
  furnished?: string
  petsAllowed?: boolean
  expensesIncluded?: boolean
  wifiIncluded?: boolean
  commissionPercentage?: number
  address: string
  city: string
  region: string
  latitude?: number
  longitude?: number
  isExclusive: boolean
  locationMode: 'EXACT' | 'RADIUS'
  locationRadiusMeters: number
  bedrooms?: number
  bathrooms?: number
  areaSquareMeters?: number
  images: string[]
  status: PropertyStatus
  advisorId: string
  organizationId?: string
  createdAt: Date
  updatedAt: Date
}

// ============================================================================
// ADVISOR TYPES
// ============================================================================

export interface Advisor {
  id: string
  firstName: string
  lastName: string
  email: string
  phone?: string
  profileImage?: string
  bio?: string
  organizationId?: string
  specializations: string[]
  rating: number
  isVerified: boolean
  isActive: boolean
  createdAt: Date
  updatedAt: Date
}

// ============================================================================
// ORGANIZATION TYPES
// ============================================================================

export interface Organization {
  id: string
  name: string
  slug: string
  city: string
  region: string
  phone?: string
  email?: string
  website?: string
  logo?: string
  createdAt: Date
  updatedAt: Date
}

// ============================================================================
// REQUIREMENT TYPES
// ============================================================================

export enum Priority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  URGENT = 'URGENT',
}

export interface Requirement {
  id: string
  title: string
  description?: string
  buyerId: string
  propertyType: PropertyType[]
  priceMin?: number
  priceMax?: number
  cities: string[]
  regions: string[]
  bedroomsMin?: number
  bedroomsMax?: number
  bathroomsMin?: number
  bathroomsMax?: number
  priority: Priority
  isActive: boolean
  createdAt: Date
  updatedAt: Date
}

// ============================================================================
// MATCH TYPES
// ============================================================================

export enum MatchStatus {
  SUGGESTED = 'SUGGESTED',
  VIEWED = 'VIEWED',
  CONTACTED = 'CONTACTED',
  ACCEPTED = 'ACCEPTED',
  REJECTED = 'REJECTED',
}

export interface Match {
  id: string
  requirementId: string
  propertyId: string
  advisorId: string
  matchScore: number
  reason?: string
  status: MatchStatus
  createdAt: Date
  updatedAt: Date
  viewedAt?: Date
  contactedAt?: Date
}

// ============================================================================
// API RESPONSE TYPES
// ============================================================================

export interface ApiResponse<T> {
  success: boolean
  data?: T
  error?: {
    message: string
    code?: string
    fieldErrors?: Record<string, string[]>
  }
  meta?: {
    page?: number
    pageSize?: number
    total?: number
  }
}

export interface PaginationParams {
  page?: number
  pageSize?: number
  sort?: string
  order?: 'asc' | 'desc'
}
