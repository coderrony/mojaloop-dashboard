'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { readJsonResponse } from '@/lib/client-api'

export type ModalAccount = {
  id: number
  ledgerAccountType: string
  currency: string
  isActive: boolean | number
  value: number
}

export type ModalLimit = {
  name: string
  currency: string
  limit: {
    type: string
    value: number
    alarmPercentage: number
  }
}

export type ModalParticipant = {
  name: string
  isActive: boolean | number
  balances: ModalAccount[]
  limits: ModalLimit[]
}

/**
 * Shared accessible native <dialog> shell following modern-web-guidance:
 * - Opened with showModal() so browser provides inert background, Esc dismissal, and focus return.
 * - Includes light-dismiss fallback when `closedBy` is unsupported.
 */
function HubDialog({
  open,
  titleId,
  title,
  onClose,
  children,
}: {
  open: boolean
  titleId: string
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const pressedOutsideRef = useRef(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (open && !dialog.open) {
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    const handleClose = () => {
      dialog.returnValue = ''
      onClose()
    }
    dialog.addEventListener('close', handleClose)

    // Light-dismiss fallback for browsers without native closedby support
    const supportsClosedBy = 'closedBy' in HTMLDialogElement.prototype
    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect()
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      )
    }

    const onPointerDown = (e: PointerEvent) => {
      if (!supportsClosedBy) {
        pressedOutsideRef.current = isOutside(e)
      }
    }
    const onPointerUp = (e: PointerEvent) => {
      if (!supportsClosedBy && pressedOutsideRef.current && isOutside(e)) {
        dialog.close()
      }
      pressedOutsideRef.current = false
    }

    dialog.addEventListener('pointerdown', onPointerDown)
    dialog.addEventListener('pointerup', onPointerUp)

    return () => {
      dialog.removeEventListener('close', handleClose)
      dialog.removeEventListener('pointerdown', onPointerDown)
      dialog.removeEventListener('pointerup', onPointerUp)
    }
  }, [onClose])

  return (
    <dialog
      ref={dialogRef}
      className="hub-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <h1 id={titleId} className="dialog-title">
          {title}
        </h1>
        <button
          type="button"
          className="dialog-close-btn"
          aria-label="Close dialog"
          onClick={onClose}
        >
          ×
        </button>
      </div>
      {children}
    </dialog>
  )
}

// ── 1. Add New DFSP Modal (POST /participants + /initialPositionAndLimits) ──
export function AddParticipantModal({
  open,
  availableCurrencies,
  onClose,
  onSuccess,
}: {
  open: boolean
  availableCurrencies: string[]
  onClose: () => void
  onSuccess: (message: string) => void
}) {
  const titleId = useId()
  const formId = useId()
  const currencies = availableCurrencies.length > 0 ? availableCurrencies : ['XTS', 'XXX']

  const [name, setName] = useState('')
  const [currency, setCurrency] = useState(currencies[0])
  const [ndcLimit, setNdcLimit] = useState('1000000')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setName('')
      setCurrency(currencies[0])
      setNdcLimit('1000000')
      setError(null)
    }
  }, [open, currencies])

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)

    try {
      const res = await fetch('/api/participants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          currency,
          ndcLimit: Number(ndcLimit),
        }),
      })
      await readJsonResponse(res)
      onSuccess(`Added DFSP "${name.trim()}" with ${currency} accounts and NDC limit ${Number(ndcLimit).toLocaleString()}.`)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create participant')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <HubDialog open={open} titleId={titleId} title="Add New DFSP Participant" onClose={onClose}>
      <form aria-labelledby={titleId} id={formId} method="post" onSubmit={handleSubmit}>
        <div className="dialog-body">
          {error && (
            <div role="alert" aria-live="polite" className="form-error">
              {error}
            </div>
          )}

          <div className="form-field">
            <label htmlFor={`${formId}-name`} className="form-label">
              Participant ID <span aria-hidden="true">*</span>
            </label>
            <input
              id={`${formId}-name`}
              name="name"
              type="text"
              className="form-input"
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                if (error) setError(null)
              }}
              required
              minLength={2}
              maxLength={30}
              pattern="[a-zA-Z0-9_-]+"
              autoFocus
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-describedby={`${formId}-name-help`}
              placeholder="e.g. sonalibankfsp"
            />
            <span id={`${formId}-name-help`} className="form-hint">
              2–30 characters (letters, numbers, hyphens, or underscores).
            </span>
          </div>

          <fieldset className="radio-fieldset">
            <legend>Initial Currency</legend>
            {currencies.map((cur) => (
              <label key={cur} className="radio-option">
                <input
                  type="radio"
                  name="currency"
                  value={cur}
                  checked={currency === cur}
                  onChange={() => setCurrency(cur)}
                />
                <span>{cur}</span>
              </label>
            ))}
          </fieldset>

          <div className="form-field">
            <label htmlFor={`${formId}-ndc`} className="form-label">
              Initial NDC Limit (NET_DEBIT_CAP) <span aria-hidden="true">*</span>
            </label>
            <input
              id={`${formId}-ndc`}
              name="ndcLimit"
              type="number"
              className="form-input"
              value={ndcLimit}
              onChange={(e) => setNdcLimit(e.target.value)}
              min={0}
              step="1"
              required
            />
            <span className="form-hint">
              Activates POSITION &amp; SETTLEMENT accounts with initial position 0.
            </span>
          </div>
        </div>

        <div className="dialog-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? 'Creating…' : 'Create DFSP'}
          </button>
        </div>
      </form>
    </HubDialog>
  )
}

// ── 2. Deposit Funds (Funds In) Modal ──────────────────────────────────────
export function DepositFundsModal({
  participant,
  onClose,
  onSuccess,
}: {
  participant: ModalParticipant | null
  onClose: () => void
  onSuccess: (message: string) => void
}) {
  const titleId = useId()
  const formId = useId()
  const settlementAccounts =
    participant?.balances.filter((b) => b.ledgerAccountType === 'SETTLEMENT') ?? []

  const [selectedAccountId, setSelectedAccountId] = useState<number>(0)
  const [amount, setAmount] = useState('1000')
  const [externalReference, setExternalReference] = useState('DASHBOARD-FUNDS-IN')
  const [reason, setReason] = useState('Liquidity deposit via Hub Dashboard')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (participant) {
      const firstActive =
        settlementAccounts.find((a) => Boolean(a.isActive)) ?? settlementAccounts[0]
      setSelectedAccountId(firstActive?.id ?? 0)
      setAmount('1000')
      setExternalReference(`DASHBOARD-${Date.now().toString().slice(-6)}`)
      setReason('Liquidity deposit via Hub Dashboard')
      setError(null)
    }
  }, [participant])

  const selectedAccount = settlementAccounts.find((a) => a.id === selectedAccountId)

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!participant || !selectedAccount) return

    setError(null)
    setSubmitting(true)

    try {
      const res = await fetch(
        `/api/participants/${encodeURIComponent(participant.name)}/accounts/${selectedAccount.id}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            amount: Number(amount),
            currency: selectedAccount.currency,
            externalReference: externalReference.trim(),
            reason: reason.trim(),
          }),
        }
      )
      await readJsonResponse(res)
      onSuccess(
        `Submitted ${Number(amount).toLocaleString()} ${selectedAccount.currency} Funds In deposit for "${participant.name}".`
      )
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record funds in')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <HubDialog
      open={Boolean(participant)}
      titleId={titleId}
      title={`Deposit Funds — ${participant?.name ?? ''}`}
      onClose={onClose}
    >
      <form aria-labelledby={titleId} id={formId} method="post" onSubmit={handleSubmit}>
        <div className="dialog-body">
          {error && (
            <div role="alert" aria-live="polite" className="form-error">
              {error}
            </div>
          )}

          {settlementAccounts.length === 0 ? (
            <div role="alert" className="form-error">
              No active SETTLEMENT accounts found for this participant.
            </div>
          ) : (
            <fieldset className="radio-fieldset">
              <legend>Target Settlement Account</legend>
              {settlementAccounts.map((acc) => (
                <label key={acc.id} className="radio-option">
                  <input
                    type="radio"
                    name="accountId"
                    value={acc.id}
                    checked={selectedAccountId === acc.id}
                    onChange={() => setSelectedAccountId(acc.id)}
                  />
                  <span>
                    {acc.currency} (ID #{acc.id} · Bal: {Number(acc.value).toLocaleString()})
                  </span>
                </label>
              ))}
            </fieldset>
          )}

          <div className="form-field">
            <label htmlFor={`${formId}-amount`} className="form-label">
              Amount ({selectedAccount?.currency ?? 'Currency'}) <span aria-hidden="true">*</span>
            </label>
            <input
              id={`${formId}-amount`}
              name="amount"
              type="number"
              className="form-input"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              min={0.01}
              step="any"
              required
              autoFocus
            />
          </div>

          <div className="form-field">
            <label htmlFor={`${formId}-ref`} className="form-label">
              External Reference <span aria-hidden="true">*</span>
            </label>
            <input
              id={`${formId}-ref`}
              name="externalReference"
              type="text"
              className="form-input"
              value={externalReference}
              onChange={(e) => setExternalReference(e.target.value)}
              required
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          </div>

          <div className="form-field">
            <label htmlFor={`${formId}-reason`} className="form-label">
              Reason <span aria-hidden="true">*</span>
            </label>
            <input
              id={`${formId}-reason`}
              name="reason"
              type="text"
              className="form-input"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="dialog-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn-primary"
            disabled={submitting || settlementAccounts.length === 0}
          >
            {submitting ? 'Submitting…' : 'Deposit Funds'}
          </button>
        </div>
      </form>
    </HubDialog>
  )
}

// ── 3. Adjust NDC Limit Modal ──────────────────────────────────────────────
export function AdjustLimitModal({
  participant,
  onClose,
  onSuccess,
}: {
  participant: ModalParticipant | null
  onClose: () => void
  onSuccess: (message: string) => void
}) {
  const titleId = useId()
  const formId = useId()
  const limits = participant?.limits ?? []

  const [currency, setCurrency] = useState('')
  const [value, setValue] = useState('1000000')
  const [alarmPercentage, setAlarmPercentage] = useState('10')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (participant) {
      const first = limits[0]
      setCurrency(first?.currency ?? 'XTS')
      setValue(String(first?.limit.value ?? 1000000))
      setAlarmPercentage(String(first?.limit.alarmPercentage ?? 10))
      setError(null)
    }
  }, [participant])

  const handleCurrencyChange = (nextCurrency: string) => {
    setCurrency(nextCurrency)
    const found = limits.find((l) => l.currency === nextCurrency)
    if (found) {
      setValue(String(found.limit.value))
      setAlarmPercentage(String(found.limit.alarmPercentage))
    }
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!participant) return

    setError(null)
    setSubmitting(true)

    try {
      const res = await fetch(
        `/api/participants/${encodeURIComponent(participant.name)}/limits`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            currency,
            value: Number(value),
            alarmPercentage: Number(alarmPercentage),
          }),
        }
      )
      await readJsonResponse(res)
      onSuccess(
        `Updated ${currency} NDC limit for "${participant.name}" to ${Number(value).toLocaleString()} (${alarmPercentage}% alarm).`
      )
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to adjust NDC limit')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <HubDialog
      open={Boolean(participant)}
      titleId={titleId}
      title={`Adjust NDC Limit — ${participant?.name ?? ''}`}
      onClose={onClose}
    >
      <form aria-labelledby={titleId} id={formId} method="post" onSubmit={handleSubmit}>
        <div className="dialog-body">
          {error && (
            <div role="alert" aria-live="polite" className="form-error">
              {error}
            </div>
          )}

          <fieldset className="radio-fieldset">
            <legend>Currency</legend>
            {(limits.length > 0 ? limits.map((l) => l.currency) : ['XTS', 'XXX']).map((cur) => (
              <label key={cur} className="radio-option">
                <input
                  type="radio"
                  name="currency"
                  value={cur}
                  checked={currency === cur}
                  onChange={() => handleCurrencyChange(cur)}
                />
                <span>{cur}</span>
              </label>
            ))}
          </fieldset>

          <div className="form-field">
            <label htmlFor={`${formId}-value`} className="form-label">
              Net Debit Cap ({currency}) <span aria-hidden="true">*</span>
            </label>
            <input
              id={`${formId}-value`}
              name="value"
              type="number"
              className="form-input"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              min={0}
              step="any"
              required
              autoFocus
            />
          </div>

          <div className="form-field">
            <label htmlFor={`${formId}-alarm`} className="form-label">
              Alarm Threshold (%) <span aria-hidden="true">*</span>
            </label>
            <input
              id={`${formId}-alarm`}
              name="alarmPercentage"
              type="number"
              className="form-input"
              value={alarmPercentage}
              onChange={(e) => setAlarmPercentage(e.target.value)}
              min={0}
              max={100}
              step="1"
              required
            />
            <span className="form-hint">
              Percentage threshold (0–100) for NDC breach warning alerts.
            </span>
          </div>
        </div>

        <div className="dialog-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? 'Saving…' : 'Save Limit'}
          </button>
        </div>
      </form>
    </HubDialog>
  )
}

// ── 4. Confirm Activate / Deactivate Participant Modal ─────────────────────
export function ToggleStatusModal({
  participant,
  onClose,
  onSuccess,
}: {
  participant: ModalParticipant | null
  onClose: () => void
  onSuccess: (message: string) => void
}) {
  const titleId = useId()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const currentlyActive = Boolean(participant?.isActive)
  const nextActive = !currentlyActive

  useEffect(() => {
    if (participant) setError(null)
  }, [participant])

  const handleConfirm = async () => {
    if (!participant) return
    setError(null)
    setSubmitting(true)

    try {
      const res = await fetch(`/api/participants/${encodeURIComponent(participant.name)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: nextActive }),
      })
      await readJsonResponse(res)
      onSuccess(
        `Participant "${participant.name}" is now ${nextActive ? 'Active' : 'Inactive'}.`
      )
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <HubDialog
      open={Boolean(participant)}
      titleId={titleId}
      title={`${nextActive ? 'Activate' : 'Deactivate'} ${participant?.name ?? ''}?`}
      onClose={onClose}
    >
      <div className="dialog-body">
        {error && (
          <div role="alert" aria-live="polite" className="form-error">
            {error}
          </div>
        )}
        <p style={{ margin: 0, fontSize: '0.875rem', lineHeight: 1.55, color: 'var(--text-secondary)' }}>
          {currentlyActive
            ? `Deactivating "${participant?.name}" will block it from sending or receiving transfers on the Mojaloop switch until re-activated.`
            : `Activating "${participant?.name}" will re-enable it to process transfers on the Mojaloop switch.`}
        </p>
      </div>
      <div className="dialog-footer">
        <button type="button" className="btn-secondary" autoFocus onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className={currentlyActive ? 'btn-danger' : 'btn-primary'}
          disabled={submitting}
          onClick={handleConfirm}
        >
          {submitting
            ? 'Updating…'
            : currentlyActive
              ? 'Deactivate DFSP'
              : 'Activate DFSP'}
        </button>
      </div>
    </HubDialog>
  )
}
