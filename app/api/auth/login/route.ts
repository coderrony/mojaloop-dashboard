import { NextResponse, connection } from 'next/server'
import {
  TX_COOKIE,
  encryptPayload,
  generateRandomBase64Url,
  getKeycloakConfig,
  getOrigin,
  sha256Base64Url,
} from '@/lib/auth'

export async function GET(request: Request) {
  await connection()
  const { issuer, clientId, clientSecret } = getKeycloakConfig()
  const origin = getOrigin(request)

  if (!clientSecret) {
    return NextResponse.redirect(
      new URL('/?authError=Missing+server+KC_CLIENT_SECRET+configuration', origin),
      302
    )
  }

  const state = generateRandomBase64Url(24)
  const nonce = generateRandomBase64Url(24)
  const codeVerifier = generateRandomBase64Url(32)
  const codeChallenge = sha256Base64Url(codeVerifier)
  const redirectUri = `${origin}/api/auth/callback/keycloak`

  const txToken = await encryptPayload(
    { state, nonce, codeVerifier, redirectUri },
    600
  )

  const authUrl = new URL(`${issuer}/protocol/openid-connect/auth`)
  authUrl.searchParams.set('client_id', clientId)
  authUrl.searchParams.set('redirect_uri', redirectUri)
  authUrl.searchParams.set('response_type', 'code')
  authUrl.searchParams.set('scope', 'openid profile email roles')
  authUrl.searchParams.set('state', state)
  authUrl.searchParams.set('nonce', nonce)
  authUrl.searchParams.set('code_challenge', codeChallenge)
  authUrl.searchParams.set('code_challenge_method', 'S256')

  const response = NextResponse.redirect(authUrl, 302)
  response.cookies.set(TX_COOKIE, txToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: origin.startsWith('https://'),
    path: '/',
    maxAge: 600,
  })
  return response
}
