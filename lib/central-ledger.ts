import { NextResponse, connection } from 'next/server'

const DEFAULT_BASE_URL = 'http://36.255.69.107:3001'

/**
 * Proxies a GET request to the Mojaloop central-ledger Admin API.
 * Runs server-side inside Next.js API routes to avoid browser CORS blocks.
 */
export async function fetchFromCentralLedger(path: string) {
  await connection()
  const baseUrl = (process.env.CENTRAL_LEDGER_URL || DEFAULT_BASE_URL).replace(/\/$/, '')
  const url = `${baseUrl}${path}`

  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })

    if (!res.ok) {
      return NextResponse.json(
        { error: `central-ledger returned HTTP ${res.status} for ${path}` },
        { status: res.status }
      )
    }

    const data = await res.json()
    return NextResponse.json(data)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown network error'
    console.error(`[central-ledger proxy] ${url}:`, message)
    return NextResponse.json(
      { error: `Could not reach central-ledger (${baseUrl}): ${message}` },
      { status: 502 }
    )
  }
}
