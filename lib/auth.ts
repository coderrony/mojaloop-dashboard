import { createHash, randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import { NextResponse, connection } from 'next/server'
import { EncryptJWT, createRemoteJWKSet, jwtDecrypt, jwtVerify } from 'jose'

export type AppRole = 'SUPER_ADMIN' | 'DFSP_ADMIN' | 'VIEWER'
export type PermissionKey = 'view' | 'deposit' | 'limits' | 'manage'

export type Permissions = {
  canView: boolean
  canDepositFunds: boolean
  canUpdateLimits: boolean
  canManageParticipants: boolean
}

export type SessionUser = {
  sub: string
  username: string
  name: string
  email: string
  roles: AppRole[]
  primaryRole: AppRole
}

export type SessionData = SessionUser & {
  idToken: string
  exp: number
}

export type OidcTx = {
  state: string
  nonce: string
  codeVerifier: string
  redirectUri: string
}

export const SESSION_COOKIE = 'ml_session'
export const TX_COOKIE = 'ml_oidc_tx'

const DEFAULT_ISSUER = 'https://mojaloop.spectrumbd.net/auth/realms/mojaloop'
const DEFAULT_CLIENT_ID = 'mojaloop-dashboard'
const VALID_ROLES = new Set<AppRole>(['SUPER_ADMIN', 'DFSP_ADMIN', 'VIEWER'])

let cachedJwksIssuer: string | null = null
let cachedJwks: ReturnType<typeof createRemoteJWKSet> | null = null

export function getKeycloakConfig() {
  const issuer = (process.env.KC_ISSUER || DEFAULT_ISSUER).replace(/\/$/, '')
  const clientId = (process.env.KC_CLIENT_ID || DEFAULT_CLIENT_ID).trim()
  const clientSecret = (process.env.KC_CLIENT_SECRET || '').trim()
  return { issuer, clientId, clientSecret }
}

function getEncryptionKey(): Uint8Array {
  const seed =
    process.env.AUTH_SECRET?.trim() ||
    `mojaloop-session:${process.env.KC_CLIENT_SECRET?.trim() || 'dev-fallback'}`
  return createHash('sha256').update(seed).digest()
}

function getJwks(issuer: string) {
  if (!cachedJwks || cachedJwksIssuer !== issuer) {
    cachedJwksIssuer = issuer
    cachedJwks = createRemoteJWKSet(new URL(`${issuer}/protocol/openid-connect/certs`))
  }
  return cachedJwks
}

export function getPermissions(roles: AppRole[]): Permissions {
  const isSuper = roles.includes('SUPER_ADMIN')
  const isDfsp = roles.includes('DFSP_ADMIN')
  return {
    canView: true,
    canDepositFunds: isSuper || isDfsp,
    canUpdateLimits: isSuper || isDfsp,
    canManageParticipants: isSuper,
  }
}

export function getOrigin(request: Request): string {
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  if (forwardedProto && forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`
  }
  return new URL(request.url).origin
}

export function generateRandomBase64Url(bytes = 32): string {
  return randomBytes(bytes).toString('base64url')
}

export function sha256Base64Url(input: string): string {
  return createHash('sha256').update(input).digest('base64url')
}

export async function encryptPayload(
  payload: Record<string, unknown>,
  maxAgeSeconds: number
): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  return new EncryptJWT(payload)
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setIssuedAt(now)
    .setExpirationTime(now + maxAgeSeconds)
    .encrypt(getEncryptionKey())
}

export async function decryptPayload<T>(token: string): Promise<T | null> {
  try {
    const { payload } = await jwtDecrypt(token, getEncryptionKey())
    return payload as unknown as T
  } catch {
    return null
  }
}

function extractRoles(payload: Record<string, unknown>): AppRole[] {
  const realmAccess = payload.realm_access
  if (!realmAccess || typeof realmAccess !== 'object') return []
  const rawRoles = (realmAccess as { roles?: unknown }).roles
  if (!Array.isArray(rawRoles)) return []
  return rawRoles.filter((r): r is AppRole => typeof r === 'string' && VALID_ROLES.has(r as AppRole))
}

function pickPrimaryRole(roles: AppRole[]): AppRole {
  if (roles.includes('SUPER_ADMIN')) return 'SUPER_ADMIN'
  if (roles.includes('DFSP_ADMIN')) return 'DFSP_ADMIN'
  return 'VIEWER'
}

export async function verifyKeycloakTokens(params: {
  accessToken: string
  idToken: string
  expectedNonce: string
}): Promise<SessionData> {
  const { issuer, clientId } = getKeycloakConfig()
  const jwks = getJwks(issuer)

  const [{ payload: idPayload }, { payload: accessPayload }] = await Promise.all([
    jwtVerify(params.idToken, jwks, { issuer, audience: clientId }),
    jwtVerify(params.accessToken, jwks, { issuer }),
  ])

  if (idPayload.nonce !== params.expectedNonce) {
    throw new Error('OIDC nonce validation failed')
  }

  const fromAccess = extractRoles(accessPayload as Record<string, unknown>)
  const fromId = extractRoles(idPayload as Record<string, unknown>)
  const mergedRoles = Array.from(new Set<AppRole>([...fromAccess, ...fromId]))
  const roles: AppRole[] = mergedRoles.length > 0 ? mergedRoles : ['VIEWER']

  const sub = typeof idPayload.sub === 'string' ? idPayload.sub : String(accessPayload.sub || '')
  const username =
    (typeof idPayload.preferred_username === 'string' && idPayload.preferred_username) ||
    (typeof accessPayload.preferred_username === 'string' && accessPayload.preferred_username) ||
    sub
  const name =
    (typeof idPayload.name === 'string' && idPayload.name.trim()) ||
    [idPayload.given_name, idPayload.family_name].filter((v) => typeof v === 'string' && v.trim()).join(' ') ||
    username
  const email = typeof idPayload.email === 'string' ? idPayload.email : ''

  const now = Math.floor(Date.now() / 1000)
  const expCandidates = [accessPayload.exp, idPayload.exp].filter(
    (v): v is number => typeof v === 'number' && v > now
  )
  const exp = expCandidates.length > 0 ? Math.min(...expCandidates) : now + 3600

  return {
    sub,
    username,
    name,
    email,
    roles,
    primaryRole: pickPrimaryRole(roles),
    idToken: params.idToken,
    exp,
  }
}

export async function getSession(): Promise<SessionData | null> {
  await connection()
  const cookieStore = await cookies()
  const raw = cookieStore.get(SESSION_COOKIE)?.value
  if (!raw) return null

  const session = await decryptPayload<SessionData>(raw)
  if (!session || !session.sub || !Array.isArray(session.roles)) return null

  const now = Math.floor(Date.now() / 1000)
  if (typeof session.exp !== 'number' || session.exp <= now) return null

  return session
}

export async function requireAuth(
  permission: PermissionKey = 'view'
): Promise<{ ok: true; session: SessionData } | { ok: false; response: NextResponse }> {
  const session = await getSession()
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Authentication required. Please sign in with Keycloak.' },
        { status: 401 }
      ),
    }
  }

  const perms = getPermissions(session.roles)
  const allowed =
    permission === 'view'
      ? perms.canView
      : permission === 'deposit'
        ? perms.canDepositFunds
        : permission === 'limits'
          ? perms.canUpdateLimits
          : perms.canManageParticipants

  if (!allowed) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: `Forbidden: Your role (${session.primaryRole}) does not have permission for this action.` },
        { status: 403 }
      ),
    }
  }

  return { ok: true, session }
}
