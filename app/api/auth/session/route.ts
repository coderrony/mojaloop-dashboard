import { NextResponse } from 'next/server'
import { getPermissions, getSession } from '@/lib/auth'

export async function GET() {
  const session = await getSession()
  if (!session) {
    return NextResponse.json(
      { authenticated: false, user: null, permissions: null },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  }

  return NextResponse.json(
    {
      authenticated: true,
      user: {
        sub: session.sub,
        username: session.username,
        name: session.name,
        email: session.email,
        roles: session.roles,
        primaryRole: session.primaryRole,
      },
      permissions: getPermissions(session.roles),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
