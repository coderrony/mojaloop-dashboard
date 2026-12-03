import { fetchFromCentralLedger } from '@/lib/central-ledger'

export async function GET() {
  return fetchFromCentralLedger('/settlementModels')
}
