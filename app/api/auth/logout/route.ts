import { NextResponse } from 'next/server'
import { SESSION_COOKIE, getKeycloakConfig, getOrigin, getSession } from '@/lib/auth'

export async function GET(request: Request) {
  const session = await getSession()
  const origin = getOrigin(request)
  const { issuer, clientId } = getKeycloakConfig()

  const logoutUrl = new URL(`${issuer}/protocol/openid-connect/logout`)
  logoutUrl.searchParams.set('client_id', clientId)
  logoutUrl.searchParams.set('post_logout_redirect_uri', `${origin}/`)
  if (session?.idToken) {
    logoutUrl.searchParams.set('id_token_hint', session.idToken)
  }

  const res = NextResponse.redirect(logoutUrl, 302)
  res.cookies.delete(SESSION_COOKIE)
  return res
}
