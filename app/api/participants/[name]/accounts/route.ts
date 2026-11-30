import { fetchFromCentralLedger } from '@/lib/central-ledger'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ name: string }> }
) {
  const { name } = await params
  return fetchFromCentralLedger(`/participants/${encodeURIComponent(name)}/accounts`)
}
