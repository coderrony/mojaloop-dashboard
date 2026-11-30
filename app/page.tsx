'use client'

import { useEffect, useState, useCallback } from 'react'

// ── Types matching central-ledger /participants & /accounts responses ──────
type AccountBalance = {
  id: number
  ledgerAccountType: string
  currency: string
  isActive: boolean | number
  value: number
  reservedValue?: number
  changedDate?: string
}

type ParticipantApiItem = {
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

type ParticipantRow = ParticipantApiItem & {
  balances: AccountBalance[]
  accountsLoading: boolean
}

// ── Display Helpers ────────────────────────────────────────────────────────
function getMonogramStyle(name: string): string {
  const lower = name.toLowerCase()
  if (lower.includes('pink')) return 'monogram monogram-pink'
  if (lower.includes('green')) return 'monogram monogram-green'
  if (lower.includes('payer')) return 'monogram monogram-indigo'
  if (lower.includes('payee')) return 'monogram monogram-teal'
  return 'monogram monogram-slate'
}

function getInitials(name: string): string {
  const clean = name.replace(/fsp$/i, '')
  if (clean.length >= 2) {
    return clean.slice(0, 2).toUpperCase()
  }
  return name.slice(0, 2).toUpperCase()
}

function formatDisplayName(name: string): string {
  const lower = name.toLowerCase()
  if (lower === 'pinkbankfsp') return 'Pink Bank'
  if (lower === 'greenbankfsp') return 'Green Bank'
  if (lower === 'payerfsp') return 'Payer FSP (FXP)'
  if (lower === 'payeefsp') return 'Payee FSP'
  return name
}

function formatNumber(value: number | undefined): string {
  if (value === undefined || value === null || Number.isNaN(value)) return '—'
  return Number(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

function SkeletonRow() {
  return (
    <tr>
      <th><div className="skeleton" style={{ blockSize: 20, inlineSize: 150 }} /></th>
      <td><div className="skeleton" style={{ blockSize: 18, inlineSize: 95 }} /></td>
      <td><div className="skeleton" style={{ blockSize: 18, inlineSize: 80 }} /></td>
      <td><div className="skeleton" style={{ blockSize: 22, inlineSize: 100 }} /></td>
      <td><div className="skeleton" style={{ blockSize: 22, inlineSize: 100 }} /></td>
      <td><div className="skeleton" style={{ blockSize: 22, inlineSize: 64 }} /></td>
    </tr>
  )
}

function AccountChips({
  accounts,
  type,
  loading,
}: {
  accounts: AccountBalance[]
  type: 'POSITION' | 'SETTLEMENT'
  loading: boolean
}) {
  if (loading) {
    return <div className="skeleton" style={{ blockSize: 22, inlineSize: 96 }} />
  }

  const matched = accounts.filter((a) => a.ledgerAccountType === type)
  if (matched.length === 0) {
    return <span style={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>—</span>
  }

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
      {matched.map((acc) => (
        <span key={acc.id} className="balance-chip">
          <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{acc.currency}</span>
          <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
            {formatNumber(acc.value)}
          </span>
        </span>
      ))}
    </div>
  )
}

// ── Main Dashboard ─────────────────────────────────────────────────────────
export default function OverviewPage() {
  const [participants, setParticipants] = useState<ParticipantRow[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastUpdated, setLastUpdated] = useState<string | null>(null)

  const loadData = useCallback(async (isManualRefresh = false) => {
    try {
      setError(null)
      if (isManualRefresh) setRefreshing(true)

      const res = await fetch('/api/participants')
      const payload = await res.json()

      if (!res.ok) {
        throw new Error(payload?.error || `HTTP ${res.status}`)
      }

      if (!Array.isArray(payload)) {
        throw new Error('Unexpected response format from /api/participants')
      }

      // Exclude Hub operator account from the participating institutions table
      const dfsps = (payload as ParticipantApiItem[]).filter(
        (p) => p.name.toLowerCase() !== 'hub'
      )

      setParticipants(
        dfsps.map((p) => ({
          ...p,
          balances: [],
          accountsLoading: true,
        }))
      )
      setLoading(false)
      setLastUpdated(new Date().toLocaleTimeString())

      // Fetch live account balances per participant in parallel
      const enriched = await Promise.all(
        dfsps.map(async (p) => {
          try {
            const accRes = await fetch(`/api/participants/${encodeURIComponent(p.name)}/accounts`)
            const balances = accRes.ok ? await accRes.json() : []
            return {
              ...p,
              balances: Array.isArray(balances) ? balances : [],
              accountsLoading: false,
            }
          } catch {
            return { ...p, balances: [], accountsLoading: false }
          }
        })
      )

      setParticipants(enriched)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect to Mojaloop API')
      setLoading(false)
    } finally {
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  // Derived KPI metrics
  const activeCount = participants.filter((p) => Boolean(p.isActive)).length
  const uniqueCurrencies = Array.from(
    new Set(
      participants.flatMap((p) => {
        if (p.balances.length > 0) return p.balances.map((b) => b.currency)
        return (p.accounts ?? []).map((a) => a.currency)
      })
    )
  )
  const totalAccounts = participants.reduce(
    (sum, p) => sum + (p.balances.length || p.accounts?.length || 0),
    0
  )

  return (
    <div className="app-shell">
      {/* ── Left Sidebar (Figma Central Bank Shell) ── */}
      <aside className="sidebar" aria-label="Primary navigation">
        <div style={{ paddingInline: '0.5rem' }}>
          <div style={{ fontSize: '1.125rem', fontWeight: 700, color: 'var(--brand-primary)', letterSpacing: '-0.02em' }}>
            MOJALOOP
          </div>
          <div style={{ fontSize: '0.6875rem', fontWeight: 600, color: 'var(--text-muted)', letterSpacing: '0.08em', marginBlockStart: '2px' }}>
            CENTRAL HUB
          </div>
        </div>

        <div style={{ flex: 1 }}>
          <div style={{
            fontSize: '0.6875rem',
            fontWeight: 600,
            color: 'var(--text-muted)',
            letterSpacing: '0.08em',
            paddingInline: '0.85rem',
            marginBlockEnd: '0.5rem',
          }}>
            WORKSPACE
          </div>
          <ul className="nav-list">
            <li>
              <button type="button" className="nav-item nav-item-active">
                <span>Overview</span>
              </button>
            </li>
            <li>
              <button type="button" className="nav-item" disabled title="Coming in Phase 2">
                <span>Participants</span>
                <span className="pill-soon">Phase 2</span>
              </button>
            </li>
            <li>
              <button type="button" className="nav-item" disabled title="Coming in Phase 3">
                <span>Send Transfer</span>
                <span className="pill-soon">Phase 3</span>
              </button>
            </li>
            <li>
              <button type="button" className="nav-item" disabled title="Coming in Phase 4">
                <span>Settlements</span>
                <span className="pill-soon">Phase 4</span>
              </button>
            </li>
          </ul>
        </div>

        <div style={{ borderBlockStart: '1px solid var(--border-light)', paddingBlockStart: '0.85rem', paddingInline: '0.5rem' }}>
          <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-primary)' }}>
            Hub Admin
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBlockStart: '2px' }}>
            central-ledger:3001
          </div>
        </div>
      </aside>

      {/* ── Main Content Column ── */}
      <div className="main-column">
        {/* Top Bar */}
        <header className="topbar">
          <div style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
            Administration <span style={{ marginInline: '0.35rem' }}>/</span>{' '}
            <strong style={{ color: 'var(--text-primary)', fontWeight: 600 }}>Overview</strong>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            {lastUpdated && (
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Synced {lastUpdated}
              </span>
            )}
            <button
              type="button"
              className="btn-secondary"
              onClick={() => loadData(true)}
              disabled={refreshing}
            >
              {refreshing ? 'Refreshing…' : '↻ Refresh'}
            </button>
            <span className="pill pill-sandbox">Sandbox</span>
            <div
              aria-label="Hub Admin profile"
              style={{
                inlineSize: 32,
                blockSize: 32,
                borderRadius: '9999px',
                background: 'var(--brand-tint)',
                color: 'var(--brand-primary)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '0.75rem',
                fontWeight: 700,
              }}
            >
              HA
            </div>
          </div>
        </header>

        {/* Main Body */}
        <main className="content-container">
          {/* Page Header */}
          <div style={{ marginBlockEnd: '1.5rem' }}>
            <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
              Overview
            </h1>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.875rem', color: 'var(--text-muted)' }}>
              Manage and monitor the Mojaloop participant ecosystem.
            </p>
          </div>

          {/* Connection Error Alert */}
          {error && (
            <div
              role="alert"
              className="surface-card"
              style={{
                padding: '1rem 1.25rem',
                marginBlockEnd: '1.5rem',
                borderColor: '#fecaca',
                background: '#fef2f2',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
              }}
            >
              <div>
                <div style={{ fontSize: '0.875rem', fontWeight: 600, color: '#991b1b' }}>
                  Unable to reach central-ledger API
                </div>
                <div style={{ fontSize: '0.8125rem', color: '#b91c1c', marginBlockStart: '2px' }}>
                  {error}
                </div>
              </div>
              <button type="button" className="btn-secondary" onClick={() => loadData(true)}>
                Retry Connection
              </button>
            </div>
          )}

          {/* 3 KPI Summary Cards */}
          <section aria-label="Network summary" className="kpi-grid">
            <div className="surface-card kpi-card">
              <div style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)' }}>
                Active participants
              </div>
              <div className="kpi-value">{loading ? '—' : activeCount}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Across the Mojaloop network
              </div>
            </div>

            <div className="surface-card kpi-card">
              <div style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)' }}>
                Active currencies
              </div>
              <div className="kpi-value">{loading ? '—' : uniqueCurrencies.length}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {uniqueCurrencies.length > 0 ? uniqueCurrencies.join(' · ') : 'From participant ledgers'}
              </div>
            </div>

            <div className="surface-card kpi-card">
              <div style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)' }}>
                Ledger accounts
              </div>
              <div className="kpi-value">{loading ? '—' : totalAccounts}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Position &amp; Settlement accounts
              </div>
            </div>
          </section>

          {/* Participating Institutions Table Card */}
          <section className="surface-card" style={{ overflow: 'clip' }}>
            <div style={{
              padding: '1.25rem 1.5rem',
              borderBlockEnd: '1px solid var(--border-subtle)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
            }}>
              <h2
                id="institutions-heading"
                style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)' }}
              >
                Participating institutions
              </h2>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Source: <code style={{ fontSize: '0.75rem' }}>GET /participants</code>
              </span>
            </div>

            <div
              tabIndex={0}
              role="region"
              aria-labelledby="institutions-heading"
              className="table-wrapper"
            >
              <table className="data-table">
                <caption>Live Mojaloop DFSP participants and ledger account balances</caption>
                <thead>
                  <tr>
                    <th scope="col">Institution</th>
                    <th scope="col">Participant ID</th>
                    <th scope="col">Currencies</th>
                    <th scope="col">Position</th>
                    <th scope="col">Settlement</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <>
                      <SkeletonRow />
                      <SkeletonRow />
                      <SkeletonRow />
                    </>
                  ) : participants.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                        {error
                          ? 'No data loaded — verify central-ledger port 3001 is accessible from this machine.'
                          : 'No participating institutions found.'}
                      </td>
                    </tr>
                  ) : (
                    participants.map((p) => {
                      const dfspCurrencies = Array.from(
                        new Set(
                          (p.balances.length > 0 ? p.balances : p.accounts ?? []).map(
                            (a) => a.currency
                          )
                        )
                      )
                      const isActive = Boolean(p.isActive)

                      return (
                        <tr key={p.name}>
                          <th scope="row">
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                              <span className={getMonogramStyle(p.name)}>
                                {getInitials(p.name)}
                              </span>
                              <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                                {formatDisplayName(p.name)}
                              </span>
                            </div>
                          </th>
                          <td>
                            <code style={{
                              fontSize: '0.8125rem',
                              color: 'var(--text-secondary)',
                              background: 'var(--bg-subtle)',
                              padding: '0.15rem 0.45rem',
                              borderRadius: '4px',
                            }}>
                              {p.name}
                            </code>
                          </td>
                          <td>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                              {dfspCurrencies.length > 0 ? (
                                dfspCurrencies.map((cur) => (
                                  <span
                                    key={cur}
                                    style={{
                                      fontSize: '0.75rem',
                                      fontWeight: 600,
                                      color: 'var(--text-secondary)',
                                      background: 'var(--bg-hover)',
                                      padding: '0.15rem 0.45rem',
                                      borderRadius: '4px',
                                    }}
                                  >
                                    {cur}
                                  </span>
                                ))
                              ) : (
                                <span style={{ color: 'var(--text-muted)' }}>—</span>
                              )}
                            </div>
                          </td>
                          <td>
                            <AccountChips
                              accounts={p.balances}
                              type="POSITION"
                              loading={p.accountsLoading}
                            />
                          </td>
                          <td>
                            <AccountChips
                              accounts={p.balances}
                              type="SETTLEMENT"
                              loading={p.accountsLoading}
                            />
                          </td>
                          <td>
                            <span className={isActive ? 'pill pill-active' : 'pill pill-inactive'}>
                              {isActive ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </main>
      </div>
    </div>
  )
}
