import { NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { fetchFromCentralLedger } from '@/lib/central-ledger'

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ name: string }> }
) {
  const auth = await requireAuth('limits')
  if (!auth.ok) return auth.response
  const { name } = await params
  try {
    const body = await request.json()
    const currency = typeof body?.currency === 'string' ? body.currency.trim().toUpperCase() : ''
    const value = Number(body?.value)
    const alarmPercentage = Number(body?.alarmPercentage)

    if (!currency) {
      return NextResponse.json({ error: 'Currency is required.' }, { status: 400 })
    }
    if (!Number.isFinite(value) || value < 0) {
      return NextResponse.json({ error: 'Limit value must be a valid non-negative number.' }, { status: 400 })
    }
    if (!Number.isFinite(alarmPercentage) || alarmPercentage < 0 || alarmPercentage > 100) {
      return NextResponse.json(
        { error: 'Alarm percentage must be between 0 and 100.' },
        { status: 400 }
      )
    }

    return fetchFromCentralLedger(`/participants/${encodeURIComponent(name)}/limits`, {
      method: 'PUT',
      body: {
        currency,
        limit: {
          type: 'NET_DEBIT_CAP',
          value,
          alarmPercentage,
        },
      },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON payload'
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
