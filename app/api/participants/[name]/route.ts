import { NextResponse } from 'next/server'
import { fetchFromCentralLedger } from '@/lib/central-ledger'

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ name: string }> }
) {
  const { name } = await params
  try {
    const body = await request.json()
    if (typeof body?.isActive !== 'boolean') {
      return NextResponse.json(
        { error: 'Payload must include boolean "isActive".' },
        { status: 400 }
      )
    }

    return fetchFromCentralLedger(`/participants/${encodeURIComponent(name)}`, {
      method: 'PUT',
      body: { isActive: body.isActive },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON payload'
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
