/**
 * Safely parses a fetch response as JSON, producing a readable error if the
 * server returned an HTML error page or non-JSON body.
 */
export async function readJsonResponse<T>(res: Response): Promise<T> {
  const raw = await res.text()
  let parsed: unknown = null

  if (raw) {
    try {
      parsed = JSON.parse(raw)
    } catch {
      const snippet = raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
      throw new Error(`HTTP ${res.status}: ${snippet || 'Non-JSON server response'}`)
    }
  }

  if (!res.ok) {
    const errMsg =
      typeof parsed === 'object' && parsed !== null && 'error' in parsed
        ? String((parsed as { error: unknown }).error)
        : `HTTP ${res.status}`
    throw new Error(errMsg)
  }

  return parsed as T
}
