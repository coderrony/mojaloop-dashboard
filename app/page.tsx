'use client'

import { useEffect, useState, useCallback } from 'react'
import { InfoTip } from '@/components/InfoTip'
import { LoginGate } from '@/components/LoginGate'
import { readJsonResponse } from '@/lib/client-api'

type AuthRole = 'SUPER_ADMIN' | 'DFSP_ADMIN' | 'VIEWER'
type AuthSession = {
  authenticated: boolean
  user: {
    sub: string
    username: string
    name: string
    email: string
    roles: AuthRole[]
    primaryRole: AuthRole
  } | null
  permissions: {
    canView: boolean
    canDepositFunds: boolean
    canUpdateLimits: boolean
    canManageParticipants: boolean
  } | null
}
import {
  AddParticipantModal,
  AdjustLimitModal,
  DepositFundsModal,
  ToggleStatusModal,
  type ModalParticipant,
} from '@/components/ActionModals'

// ── Types matching central-ledger API responses ────────────────────────────
type AccountBalance = {
  id: number
  ledgerAccountType: string
  currency: string
  isActive: boolean | number
  value: number
  reservedValue?: number
  changedDate?: string
}

type ParticipantLimitItem = {
  name: string
  currency: string
  limit: {
    type: string
    value: number
    alarmPercentage: number
  }
}

type SettlementModelItem = {
  settlementModelId: number
  name: string
  isActive: boolean
  settlementGranularity: string
  settlementInterchange: string
  settlementDelay: string
  currency: string | null
  requireLiquidityCheck: boolean
  ledgerAccountTypeId: string
  autoPositionReset: boolean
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
  limits: ParticipantLimitItem[]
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

function formatNumber(value: number | undefined, decimals = 2): string {
  if (value === undefined || value === null || Number.isNaN(value)) return '—'
  return Number(value).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
}

function SkeletonRow() {
  return (
    <tr>
      <th><div className="skeleton" style={{ blockSize: 20, inlineSize: 130 }} /></th>
      <td><div className="skeleton" style={{ blockSize: 18, inlineSize: 85 }} /></td>
      <td><div className="skeleton" style={{ blockSize: 18, inlineSize: 60 }} /></td>
      <td><div className="skeleton" style={{ blockSize: 22, inlineSize: 90 }} /></td>
      <td><div className="skeleton" style={{ blockSize: 22, inlineSize: 90 }} /></td>
      <td><div className="skeleton" style={{ blockSize: 22, inlineSize: 110 }} /></td>
      <td><div className="skeleton" style={{ blockSize: 22, inlineSize: 58 }} /></td>
      <td><div className="skeleton" style={{ blockSize: 24, inlineSize: 145 }} /></td>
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

function LimitChips({ limits }: { limits: ParticipantLimitItem[] }) {
  if (limits.length === 0) {
    return <span style={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>—</span>
  }

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
      {limits.map((item) => (
        <span
          key={`${item.name}-${item.currency}-${item.limit.type}`}
          className="balance-chip"
          title={`Type: ${item.limit.type} | Max Debit: ${formatNumber(item.limit.value, 0)} ${item.currency} | Alert at ${item.limit.alarmPercentage}%`}
        >
          <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{item.currency}</span>
          <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
            {formatNumber(item.limit.value, 0)}
          </span>
          <span className="alarm-tag">{item.limit.alarmPercentage}% alert</span>
        </span>
      ))}
    </div>
  )
}

function HeaderWithTip({ label, description }: { label: string; description: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
      <span>{label}</span>
      <InfoTip label={label} description={description} />
    </span>
  )
}

function getUserInitials(name?: string | null, username?: string | null): string {
  const source = (name || username || 'HA').trim()
  const parts = source.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  }
  return source.slice(0, 2).toUpperCase()
}

// ── Main Dashboard ─────────────────────────────────────────────────────────
export default function OverviewPage() {
  const [authLoading, setAuthLoading] = useState(true)
  const [session, setSession] = useState<AuthSession | null>(null)
  const [authError, setAuthError] = useState<string | null>(null)
  const [participants, setParticipants] = useState<ParticipantRow[]>([])
  const [settlementModels, setSettlementModels] = useState<SettlementModelItem[]>([])
  const [modelsLoading, setModelsLoading] = useState(true)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [lastUpdated, setLastUpdated] = useState<string | null>(null)

  // Write modal states
  const [addOpen, setAddOpen] = useState(false)
  const [depositTarget, setDepositTarget] = useState<ModalParticipant | null>(null)
  const [limitTarget, setLimitTarget] = useState<ModalParticipant | null>(null)
  const [statusTarget, setStatusTarget] = useState<ModalParticipant | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const errParam = params.get('authError')
    if (errParam) {
      setAuthError(errParam)
    }

    fetch('/api/auth/session', { cache: 'no-store' })
      .then((res) => readJsonResponse<AuthSession>(res))
      .then((data) => {
        setSession(data)
        setAuthLoading(false)
      })
      .catch(() => {
        setSession({ authenticated: false, user: null, permissions: null })
        setAuthLoading(false)
      })
  }, [])

  const loadData = useCallback(async (isManualRefresh = false) => {
    try {
      setError(null)
      if (isManualRefresh) setRefreshing(true)

      const res = await fetch('/api/overview')
      if (res.status === 401) {
        setSession({ authenticated: false, user: null, permissions: null })
        setAuthError('Your session expired. Please sign in again.')
        return
      }
      const data = await readJsonResponse<{
        participants: Array<
          ParticipantApiItem & {
            balances: AccountBalance[]
            limits: ParticipantLimitItem[]
          }
        >
        settlementModels: SettlementModelItem[]
      }>(res)

      setSettlementModels(Array.isArray(data.settlementModels) ? data.settlementModels : [])
      setModelsLoading(false)

      const rows: ParticipantRow[] = (Array.isArray(data.participants) ? data.participants : []).map(
        (p) => ({
          ...p,
          balances: Array.isArray(p.balances) ? p.balances : [],
          limits: Array.isArray(p.limits) ? p.limits : [],
          accountsLoading: false,
        })
      )

      setParticipants(rows)
      setLoading(false)
      setLastUpdated(new Date().toLocaleTimeString())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect to Mojaloop API')
      setLoading(false)
      setModelsLoading(false)
    } finally {
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    if (session?.authenticated) {
      loadData()
    }
  }, [session?.authenticated, loadData])

  const handleActionSuccess = useCallback(
    (message: string, delayMs = 0) => {
      setStatusMessage(message)
      if (delayMs > 0) {
        setTimeout(() => {
          loadData(true)
        }, delayMs)
      } else {
        loadData(true)
      }
    },
    [loadData]
  )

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

  if (authLoading) {
    return (
      <main
        style={{
          minBlockSize: '100dvh',
          display: 'grid',
          placeItems: 'center',
          color: 'var(--text-muted)',
          fontSize: '0.875rem',
        }}
      >
        Verifying Keycloak session…
      </main>
    )
  }

  if (!session?.authenticated || !session.user || !session.permissions) {
    return <LoginGate authError={authError} />
  }

  const currentUser = session.user
  const perms = session.permissions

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
            {currentUser.name || currentUser.username}
          </div>
          {currentUser.email && (
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBlockStart: '2px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {currentUser.email}
            </div>
          )}
          <div style={{ fontSize: '0.6875rem', color: 'var(--text-muted)', marginBlockStart: '4px' }}>
            HTTPS Gateway · Keycloak OIDC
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
            <span className="pill pill-sandbox">{currentUser.primaryRole}</span>
            <div
              title={`${currentUser.name || currentUser.username} (${currentUser.primaryRole})`}
              aria-label={`${currentUser.name || currentUser.username} profile`}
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
              {getUserInitials(currentUser.name, currentUser.username)}
            </div>
            <a
              href="/api/auth/logout"
              className="btn-secondary"
              style={{ textDecoration: 'none' }}
            >
              Sign out
            </a>
          </div>
        </header>

        {/* Main Body */}
        <main className="content-container">
          {/* Page Header */}
          <div style={{
            marginBlockEnd: '1.5rem',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
          }}>
            <div>
              <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
                Overview
              </h1>
              <p style={{ margin: '0.25rem 0 0', fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                Manage and monitor the Mojaloop participant ecosystem. Hover over any <strong style={{ color: 'var(--text-secondary)' }}>i</strong> icon for details.
              </p>
            </div>

            {perms.canManageParticipants ? (
              <button
                type="button"
                className="btn-primary"
                onClick={() => setAddOpen(true)}
              >
                + Add DFSP
              </button>
            ) : (
              <span
                className="pill pill-inactive"
                title={`Signed in as ${currentUser.primaryRole}. Only SUPER_ADMIN can onboard DFSPs.`}
              >
                {currentUser.primaryRole === 'DFSP_ADMIN' ? 'DFSP Admin Access' : 'Read-only Viewer'}
              </span>
            )}
          </div>

          {/* Success / Status Feedback Banner */}
          {statusMessage && (
            <div role="status" aria-live="polite" className="status-banner">
              <span>{statusMessage}</span>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setStatusMessage(null)}
              >
                Dismiss
              </button>
            </div>
          )}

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
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)' }}>
                  Active participants
                </span>
                <InfoTip
                  label="Active participants"
                  description="Count of active DFSPs (banks, wallets, or FX providers) connected to the switch, excluding the Hub operator."
                />
              </div>
              <div className="kpi-value">{loading ? '—' : activeCount}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Across the Mojaloop network
              </div>
            </div>

            <div className="surface-card kpi-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)' }}>
                  Active currencies
                </span>
                <InfoTip
                  label="Active currencies"
                  description="Distinct currencies provisioned across DFSP ledger accounts for clearing and settlement."
                />
              </div>
              <div className="kpi-value">{loading ? '—' : uniqueCurrencies.length}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {uniqueCurrencies.length > 0 ? uniqueCurrencies.join(' · ') : 'From participant ledgers'}
              </div>
            </div>

            <div className="surface-card kpi-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)' }}>
                  Ledger accounts
                </span>
                <InfoTip
                  label="Ledger accounts"
                  description="Total POSITION (real-time transfer clearing) and SETTLEMENT (pre-funded liquidity) accounts across all DFSPs."
                />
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
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <h2
                  id="institutions-heading"
                  style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)' }}
                >
                  Participating institutions
                </h2>
                <InfoTip
                  label="Participating institutions"
                  description="Live ledger positions, settlement liquidity, NDC risk limits, and admin controls for every onboarded DFSP."
                />
              </div>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Source: <code style={{ fontSize: '0.75rem' }}>GET/POST/PUT /participants</code>
              </span>
            </div>

            <div
              tabIndex={0}
              role="region"
              aria-labelledby="institutions-heading"
              className="table-wrapper"
            >
              <table className="data-table">
                <caption>Live Mojaloop DFSP participants, ledger balances, NDC limits, and controls</caption>
                <thead>
                  <tr>
                    <th scope="col">
                      <HeaderWithTip
                        label="Institution"
                        description="Display name of the participating Digital Financial Service Provider (DFSP)."
                      />
                    </th>
                    <th scope="col">
                      <HeaderWithTip
                        label="Participant ID"
                        description="Unique FSP identifier used in FSPIOP headers and central-ledger API calls."
                      />
                    </th>
                    <th scope="col">
                      <HeaderWithTip
                        label="Currencies"
                        description="Currencies enabled for this DFSP to send and receive transfers."
                      />
                    </th>
                    <th scope="col">
                      <HeaderWithTip
                        label="Position"
                        description="Net transfer balance on the switch. Negative (-) = owed to the DFSP; positive (+) = owed by the DFSP."
                      />
                    </th>
                    <th scope="col">
                      <HeaderWithTip
                        label="Settlement"
                        description="Pre-funded liquidity recorded in the DFSP's settlement account to guarantee transfers."
                      />
                    </th>
                    <th scope="col">
                      <HeaderWithTip
                        label="NDC Limit"
                        description="Net Debit Cap: maximum net debit amount allowed before outgoing transfers are blocked, plus the alert threshold (%)."
                      />
                    </th>
                    <th scope="col">
                      <HeaderWithTip
                        label="Status"
                        description="Indicates whether this DFSP is currently active and permitted to transact on the hub."
                      />
                    </th>
                    <th scope="col">
                      <HeaderWithTip
                        label="Actions"
                        description="Deposit funds into settlement account, adjust NDC limits, or activate/deactivate this DFSP."
                      />
                    </th>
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
                      <td colSpan={8} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                        {error
                          ? 'No data loaded — verify the HTTPS API Gateway URL and Bearer token configuration.'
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
                      const hasSettlement = p.balances.some((b) => b.ledgerAccountType === 'SETTLEMENT')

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
                            <LimitChips limits={p.limits} />
                          </td>
                          <td>
                            <span className={isActive ? 'pill pill-active' : 'pill pill-inactive'}>
                              {isActive ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td>
                            <div className="action-group">
                              <button
                                type="button"
                                className="btn-chip"
                                disabled={!perms.canDepositFunds || !isActive || !hasSettlement || p.accountsLoading}
                                title={
                                  !perms.canDepositFunds
                                    ? 'Requires SUPER_ADMIN or DFSP_ADMIN role'
                                    : !isActive
                                      ? 'Activate DFSP before depositing funds'
                                      : 'Deposit funds into Settlement account (recordFundsIn)'
                                }
                                onClick={() => setDepositTarget(p)}
                              >
                                + Funds
                              </button>
                              <button
                                type="button"
                                className="btn-chip"
                                disabled={!perms.canUpdateLimits || !isActive || p.limits.length === 0}
                                title={
                                  !perms.canUpdateLimits
                                    ? 'Requires SUPER_ADMIN or DFSP_ADMIN role'
                                    : 'Adjust Net Debit Cap (NDC) and alarm %'
                                }
                                onClick={() => setLimitTarget(p)}
                              >
                                Limit
                              </button>
                              <button
                                type="button"
                                className={isActive ? 'btn-chip btn-chip-warn' : 'btn-chip'}
                                disabled={!perms.canManageParticipants}
                                title={
                                  !perms.canManageParticipants
                                    ? 'Requires SUPER_ADMIN role'
                                    : isActive
                                      ? 'Deactivate DFSP'
                                      : 'Activate DFSP'
                                }
                                onClick={() => setStatusTarget(p)}
                              >
                                {isActive ? 'Disable' : 'Enable'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Settlement Models Card */}
          <section className="surface-card models-section" aria-labelledby="models-heading" style={{ overflow: 'clip' }}>
            <div style={{
              padding: '1.25rem 1.5rem',
              borderBlockEnd: '1px solid var(--border-subtle)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <h2
                  id="models-heading"
                  style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)' }}
                >
                  Settlement models
                </h2>
                <InfoTip
                  label="Settlement models"
                  description="Settlement rules configured in central-ledger that define how and when DFSP transfers are netted and settled."
                />
              </div>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Source: <code style={{ fontSize: '0.75rem' }}>GET /settlementModels</code>
              </span>
            </div>

            {modelsLoading ? (
              <div className="models-grid">
                <div className="model-card"><div className="skeleton" style={{ blockSize: 90, inlineSize: '100%' }} /></div>
                <div className="model-card"><div className="skeleton" style={{ blockSize: 90, inlineSize: '100%' }} /></div>
              </div>
            ) : settlementModels.length === 0 ? (
              <div style={{ padding: '2rem', textAlign: 'center', fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                No settlement models configured.
              </div>
            ) : (
              <div className="models-grid">
                {settlementModels.map((model) => (
                  <article key={model.settlementModelId} className="model-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                      <div>
                        <div style={{ fontSize: '0.9375rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                          {model.name}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBlockStart: '2px' }}>
                          Currency: <strong>{model.currency ?? 'All currencies (Default)'}</strong>
                        </div>
                      </div>
                      <span className={model.isActive ? 'pill pill-active' : 'pill pill-inactive'}>
                        {model.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>

                    <div className="model-meta-grid">
                      <div>
                        <div className="model-meta-label">
                          <span>Granularity</span>
                          <InfoTip
                            label="Granularity"
                            description="NET batches multiple transfers into one net settlement per window; GROSS settles each transfer individually."
                          />
                        </div>
                        <div className="model-meta-value">{model.settlementGranularity}</div>
                      </div>

                      <div>
                        <div className="model-meta-label">
                          <span>Interchange</span>
                          <InfoTip
                            label="Interchange"
                            description="MULTILATERAL nets balances across all participants via the Hub; BILATERAL settles directly between pairs."
                          />
                        </div>
                        <div className="model-meta-value">{model.settlementInterchange}</div>
                      </div>

                      <div>
                        <div className="model-meta-label">
                          <span>Delay</span>
                          <InfoTip
                            label="Delay"
                            description="DEFERRED clears transfers immediately and settles later when a settlement window closes; IMMEDIATE settles per transfer."
                          />
                        </div>
                        <div className="model-meta-value">{model.settlementDelay}</div>
                      </div>

                      <div>
                        <div className="model-meta-label">
                          <span>Liquidity &amp; Reset</span>
                          <InfoTip
                            label="Liquidity and auto reset"
                            description="Liquidity Check validates funds against NDC before transfer; Auto Position Reset clears position upon settlement."
                          />
                        </div>
                        <div className="model-meta-value">
                          {model.requireLiquidityCheck ? 'Check On' : 'Check Off'} ·{' '}
                          {model.autoPositionReset ? 'Auto Reset' : 'Manual'}
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </main>
      </div>

      {/* ── Write Action Modals ── */}
      <AddParticipantModal
        open={addOpen}
        availableCurrencies={uniqueCurrencies}
        onClose={() => setAddOpen(false)}
        onSuccess={(msg) => handleActionSuccess(msg)}
      />

      <DepositFundsModal
        participant={depositTarget}
        onClose={() => setDepositTarget(null)}
        onSuccess={(msg) => handleActionSuccess(msg, 900)}
      />

      <AdjustLimitModal
        participant={limitTarget}
        onClose={() => setLimitTarget(null)}
        onSuccess={(msg) => handleActionSuccess(msg)}
      />

      <ToggleStatusModal
        participant={statusTarget}
        onClose={() => setStatusTarget(null)}
        onSuccess={(msg) => handleActionSuccess(msg)}
      />
    </div>
  )
}
