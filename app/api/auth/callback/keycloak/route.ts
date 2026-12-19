import { cookies } from 'next/headers'
import { NextResponse, connection } from 'next/server'
import {
  SESSION_COOKIE,
  TX_COOKIE,
  decryptPayload,
  encryptPayload,
  getKeycloakConfig,
  getOrigin,
  verifyKeycloakTokens,
  type OidcTx,
} from '@/lib/auth'

function redirectWithError(origin: string, message: string) {
  const target = new URL('/', origin)
  target.searchParams.set('authError', message)
  const res = NextResponse.redirect(target, 302)
  res.cookies.delete(TX_COOKIE)
  return res
}

export async function GET(request: Request) {
  await connection()
  const origin = getOrigin(request)
  const isHttps = origin.startsWith('https://')
  const url = new URL(request.url)

  const kcError = url.searchParams.get('error')
  if (kcError) {
    const desc = url.searchParams.get('error_description') || kcError
    return redirectWithError(origin, desc.slice(0, 140))
  }

  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  if (!code || !state) {
    return redirectWithError(origin, 'Missing authorization code or state')
  }

  const cookieStore = await cookies()
  const txRaw = cookieStore.get(TX_COOKIE)?.value
  if (!txRaw) {
    return redirectWithError(origin, 'Login session expired. Please try again.')
  }

  const tx = await decryptPayload<OidcTx>(txRaw)
  if (!tx || tx.state !== state || !tx.codeVerifier || !tx.nonce || !tx.redirectUri) {
    return redirectWithError(origin, 'Invalid OIDC state. Please try signing in again.')
  }

  const { issuer, clientId, clientSecret } = getKeycloakConfig()
  if (!clientSecret) {
    return redirectWithError(origin, 'Server missing KC_CLIENT_SECRET')
  }

  try {
    const tokenRes = await fetch(`${issuer}/protocol/openid-connect/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: tx.redirectUri,
        code_verifier: tx.codeVerifier,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    })

    if (!tokenRes.ok) {
      return redirectWithError(origin, `Keycloak token exchange failed (HTTP ${tokenRes.status})`)
    }

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string
      id_token?: string
    }

    if (!tokenJson.access_token || !tokenJson.id_token) {
      return redirectWithError(origin, 'Keycloak response missing required tokens')
    }

    const session = await verifyKeycloakTokens({
      accessToken: tokenJson.access_token,
      idToken: tokenJson.id_token,
      expectedNonce: tx.nonce,
    })

    const now = Math.floor(Date.now() / 1000)
    const maxAge = Math.max(60, Math.min(session.exp - now, 8 * 60 * 60))
    const sessionToken = await encryptPayload(session as unknown as Record<string, unknown>, maxAge)

    const res = NextResponse.redirect(new URL('/', origin), 302)
    res.cookies.delete(TX_COOKIE)
    res.cookies.set(SESSION_COOKIE, sessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttps,
      path: '/',
      maxAge,
    })
    return res
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Authentication verification failed'
    console.error('[auth callback]', msg)
    return redirectWithError(origin, 'Authentication failed. Please sign in again.')
  }
}
