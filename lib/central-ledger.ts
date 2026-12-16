import { NextResponse, connection } from 'next/server'

const DEFAULT_BASE_URL = 'https://mojaloop.spectrumbd.net/central-admin'

function getBaseUrl() {
  return (process.env.CENTRAL_LEDGER_URL || DEFAULT_BASE_URL).replace(/\/$/, '')
}

function getApiToken() {
  return process.env.CENTRAL_LEDGER_API_TOKEN?.trim() || ''
}

/**
 * Raw server-side request helper for central-ledger Admin API.
 * Safely handles empty responses such as 201/202/204 from write endpoints.
 */
export async function requestCentralLedger(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PUT'; body?: unknown } = {}
) {
  const baseUrl = getBaseUrl()
  const url = `${baseUrl}${path}`
  const method = options.method ?? 'GET'
  const apiToken = getApiToken()

  const res = await fetch(url, {
    method,
    headers: {
      Accept: 'application/json',
      ...(apiToken ? { Authorization: `Bearer ${apiToken}` } : {}),
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  })

  const rawText = await res.text()
  let parsed: unknown = null
  if (rawText) {
    try {
      parsed = JSON.parse(rawText)
    } catch {
      parsed = { message: rawText }
    }
  }

  return { ok: res.ok, status: res.status, data: parsed, baseUrl }
}

/**
 * Proxies a GET or mutation request to central-ledger and returns a NextResponse.
 */
export async function fetchFromCentralLedger(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PUT'; body?: unknown } = {}
) {
  await connection()
  try {
    const result = await requestCentralLedger(path, options)

    if (!result.ok) {
      const errorDetail =
        typeof result.data === 'object' && result.data !== null
          ? (result.data as { errorInformation?: { errorDescription?: string }; message?: string })
              .errorInformation?.errorDescription ||
            (result.data as { message?: string }).message ||
            JSON.stringify(result.data)
          : `HTTP ${result.status}`

      return NextResponse.json(
        { error: `central-ledger (${result.status}): ${errorDetail}`, details: result.data },
        { status: result.status }
      )
    }

    return NextResponse.json(result.data ?? { ok: true, status: result.status }, {
      status: result.status,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown network error'
    console.error(`[central-ledger proxy] ${path}:`, message)
    return NextResponse.json(
      { error: `Could not reach central-ledger (${getBaseUrl()}): ${message}` },
      { status: 502 }
    )
  }
}
