import { requireAuth } from '@/lib/auth'
import { fetchFromCentralLedger } from '@/lib/central-ledger'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ name: string }> }
) {
  const auth = await requireAuth('view')
  if (!auth.ok) return auth.response
  const { name } = await params
  console.log(`Fetching accounts for participant: ${name}`)
  return fetchFromCentralLedger(`/participants/${encodeURIComponent(name)}/accounts`)
}
