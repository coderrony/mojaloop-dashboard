import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { fetchFromCentralLedger } from '@/lib/central-ledger'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ name: string; id: string }> }
) {
  const auth = await requireAuth('deposit')
  if (!auth.ok) return auth.response
  const { name, id } = await params
  const accountId = Number(id)

  if (!Number.isInteger(accountId) || accountId <= 0) {
    return NextResponse.json({ error: 'Account ID must be a positive integer.' }, { status: 400 })
  }

  try {
    const body = await request.json()
    const amount = Number(body?.amount)
    const currency = typeof body?.currency === 'string' ? body.currency.trim().toUpperCase() : ''
    const externalReference =
      typeof body?.externalReference === 'string' && body.externalReference.trim()
        ? body.externalReference.trim()
        : `DASHBOARD-${Date.now()}`
    const reason =
      typeof body?.reason === 'string' && body.reason.trim()
        ? body.reason.trim()
        : 'Liquidity deposit via Hub Dashboard'
    const transferId =
      typeof body?.transferId === 'string' && body.transferId.trim()
        ? body.transferId.trim()
        : randomUUID()

    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: 'Amount must be greater than 0.' }, { status: 400 })
    }
    if (!currency) {
      return NextResponse.json({ error: 'Currency is required.' }, { status: 400 })
    }

    return fetchFromCentralLedger(
      `/participants/${encodeURIComponent(name)}/accounts/${accountId}`,
      {
        method: 'POST',
        body: {
          transferId,
          externalReference,
          action: 'recordFundsIn',
          reason,
          amount: {
            amount: Number(amount.toFixed(4)),
            currency,
          },
        },
      }
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON payload'
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
