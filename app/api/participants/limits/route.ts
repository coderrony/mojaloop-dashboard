import { requireAuth } from '@/lib/auth'
import { fetchFromCentralLedger } from '@/lib/central-ledger'

export async function GET() {
  const auth = await requireAuth('view')
  if (!auth.ok) return auth.response
  return fetchFromCentralLedger('/participants/limits')
}
