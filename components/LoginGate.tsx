'use client'

type LoginGateProps = {
  authError?: string | null
}

const ROLE_GUIDE = [
  {
    role: 'SUPER_ADMIN',
    description: 'Full access: onboard DFSPs, deposit funds, adjust NDC limits, enable/disable participants.',
  },
  {
    role: 'DFSP_ADMIN',
    description: 'Treasury access: view overview, deposit funds (recordFundsIn), and adjust NDC limits.',
  },
  {
    role: 'VIEWER',
    description: 'Read-only access: monitor participants, live balances, NDC limits, and settlement models.',
  },
]

export function LoginGate({ authError }: LoginGateProps) {
  return (
    <main
      style={{
        minBlockSize: '100dvh',
        display: 'grid',
        placeItems: 'center',
        padding: '1.5rem',
        background: 'var(--bg-canvas, #f8fafc)',
      }}
    >
      <section
        className="surface-card"
        style={{
          inlineSize: 'min(100%, 460px)',
          padding: '2rem',
          display: 'grid',
          gap: '1.25rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
          <div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--brand-primary)', letterSpacing: '-0.02em' }}>
              MOJALOOP
            </div>
            <div style={{ fontSize: '0.6875rem', fontWeight: 600, color: 'var(--text-muted)', letterSpacing: '0.08em', marginBlockStart: '2px' }}>
              CENTRAL HUB ADMINISTRATION
            </div>
          </div>
          <span className="pill pill-sandbox">Keycloak OIDC</span>
        </div>

        <div>
          <h1 style={{ margin: 0, fontSize: '1.375rem', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
            Sign in to Hub Dashboard
          </h1>
          <p style={{ margin: '0.4rem 0 0', fontSize: '0.875rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Authenticate with your institutional Keycloak account to access Mojaloop APIs through the secured HTTPS gateway.
          </p>
        </div>

        {authError && (
          <div
            role="alert"
            style={{
              padding: '0.75rem 0.9rem',
              borderRadius: '0.5rem',
              border: '1px solid #fecaca',
              background: '#fef2f2',
              color: '#991b1b',
              fontSize: '0.8125rem',
            }}
          >
            {authError}
          </div>
        )}

        <a
          href="/api/auth/login"
          className="btn-primary"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            textDecoration: 'none',
            paddingBlock: '0.7rem',
            fontWeight: 600,
          }}
        >
          Sign in with Keycloak
        </a>

        <div
          style={{
            borderBlockStart: '1px solid var(--border-light)',
            paddingBlockStart: '1rem',
            display: 'grid',
            gap: '0.6rem',
          }}
        >
          <div style={{ fontSize: '0.6875rem', fontWeight: 600, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>
            ROLE-BASED ACCESS CONTROL (RBAC)
          </div>
          {ROLE_GUIDE.map((item) => (
            <div
              key={item.role}
              style={{
                display: 'grid',
                gap: '2px',
                padding: '0.55rem 0.7rem',
                borderRadius: '0.45rem',
                background: 'var(--bg-subtle, #f8fafc)',
                border: '1px solid var(--border-subtle, #e2e8f0)',
              }}
            >
              <strong style={{ fontSize: '0.75rem', color: 'var(--brand-primary)' }}>{item.role}</strong>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                {item.description}
              </span>
            </div>
          ))}
        </div>
      </section>
    </main>
  )
}
