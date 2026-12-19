import { NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { fetchFromCentralLedger, requestCentralLedger } from '@/lib/central-ledger'

export async function GET() {
  const auth = await requireAuth('view')
  if (!auth.ok) return auth.response
  return fetchFromCentralLedger('/participants')
}

export async function POST(request: Request) {
  const auth = await requireAuth('manage')
  if (!auth.ok) return auth.response
  try {
    const body = await request.json()
    const name = typeof body?.name === 'string' ? body.name.trim() : ''
    const currency = typeof body?.currency === 'string' ? body.currency.trim().toUpperCase() : ''
    const ndcValue = Number(body?.ndcLimit ?? 1000000)

    if (!name || name.length < 2 || name.length > 30) {
      return NextResponse.json(
        { error: 'Participant name must be between 2 and 30 characters.' },
        { status: 400 }
      )
    }
    if (!currency) {
      return NextResponse.json({ error: 'Currency code is required.' }, { status: 400 })
    }
    if (!Number.isFinite(ndcValue) || ndcValue < 0) {
      return NextResponse.json({ error: 'Initial NDC limit must be 0 or greater.' }, { status: 400 })
    }

    // Step 1: Create participant & ledger accounts in central-ledger
    const createRes = await requestCentralLedger('/participants', {
      method: 'POST',
      body: { name, currency },
    })

    if (!createRes.ok) {
      const msg =
        (createRes.data as { errorInformation?: { errorDescription?: string }; message?: string })
          ?.errorInformation?.errorDescription ||
        (createRes.data as { message?: string })?.message ||
        `HTTP ${createRes.status}`
      return NextResponse.json(
        { error: `Failed to create participant: ${msg}` },
        { status: createRes.status }
      )
    }

    // Step 2: Initialize position, activate accounts, and set initial NDC limit
    const initRes = await requestCentralLedger(
      `/participants/${encodeURIComponent(name)}/initialPositionAndLimits`,
      {
        method: 'POST',
        body: {
          currency,
          limit: {
            type: 'NET_DEBIT_CAP',
            value: ndcValue,
          },
          initialPosition: 0,
        },
      }
    )

    if (!initRes.ok) {
      const msg =
        (initRes.data as { errorInformation?: { errorDescription?: string }; message?: string })
          ?.errorInformation?.errorDescription ||
        (initRes.data as { message?: string })?.message ||
        `HTTP ${initRes.status}`
      return NextResponse.json(
        {
          error: `Participant "${name}" created, but initialPositionAndLimits failed: ${msg}`,
          participant: createRes.data,
        },
        { status: initRes.status }
      )
    }

    return NextResponse.json(
      { participant: createRes.data, initialized: true },
      { status: 201 }
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid request payload'
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
