import { NextResponse, connection } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { requestCentralLedger } from '@/lib/central-ledger'

type RawParticipant = {
  name: string
  id: string
  created?: string
  isActive: boolean | number
  isProxy?: boolean
  accounts?: Array<{
    id: number
    ledgerAccountType: string
    currency: string
    isActive: boolean | number
  }>
}

type RawLimit = {
  name: string
  currency: string
  limit: {
    type: string
    value: number
    alarmPercentage: number
  }
}

export async function GET() {
  await connection()
  const auth = await requireAuth('view')
  if (!auth.ok) return auth.response
  try {
    const [participantsRes, limitsRes, modelsRes] = await Promise.all([
      requestCentralLedger('/participants'),
      requestCentralLedger('/participants/limits').catch(() => null),
      requestCentralLedger('/settlementModels').catch(() => null),
    ])

    if (!participantsRes.ok || !Array.isArray(participantsRes.data)) {
      return NextResponse.json(
        {
          error: `Could not fetch participants from ${participantsRes.baseUrl} (HTTP ${participantsRes.status})`,
        },
        { status: participantsRes.ok ? 502 : participantsRes.status }
      )
    }

    const allLimits: RawLimit[] =
      limitsRes && limitsRes.ok && Array.isArray(limitsRes.data) ? limitsRes.data : []

    const settlementModels =
      modelsRes && modelsRes.ok && Array.isArray(modelsRes.data) ? modelsRes.data : []

    const dfsps = (participantsRes.data as RawParticipant[]).filter(
      (p) => p.name.toLowerCase() !== 'hub'
    )

    const participants = await Promise.all(
      dfsps.map(async (p) => {
        const pLimits = allLimits.filter((l) => l.name === p.name)
        try {
          const accRes = await requestCentralLedger(
            `/participants/${encodeURIComponent(p.name)}/accounts`
          )
          const balances = accRes.ok && Array.isArray(accRes.data) ? accRes.data : []
          return {
            ...p,
            balances,
            limits: pLimits,
          }
        } catch {
          return {
            ...p,
            balances: [],
            limits: pLimits,
          }
        }
      })
    )

    return NextResponse.json({
      participants,
      settlementModels,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    return NextResponse.json(
      { error: `Could not reach central-ledger: ${message}` },
      { status: 502 }
    )
  }
}
