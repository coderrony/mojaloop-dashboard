'use client'

import { useEffect, useId, useRef, useState } from 'react'

type InfoTipProps = {
  label: string
  description: string
}

/**
 * Accessible toggletip using native Popover API (`popover="hint"`) and
 * `interestfor` hover/focus invocation, with feature-detected fallbacks for
 * browsers lacking native `interestfor` or `popover="hint"` support.
 */
export function InfoTip({ label, description }: InfoTipProps) {
  const tipId = useId()
  const popoverRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [useFallbackHover, setUseFallbackHover] = useState(false)

  useEffect(() => {
    const popoverEl = popoverRef.current
    if (!popoverEl) return

    const supportsInterest = 'interestForElement' in HTMLButtonElement.prototype
    setUseFallbackHover(!supportsInterest)

    const probe = document.createElement('div')
    probe.popover = 'hint'
    const supportsHintPopover = probe.popover === 'hint'

    const handleBeforeToggle = (event: Event) => {
      const toggleEvent = event as ToggleEvent
      if (!supportsHintPopover && toggleEvent.newState === 'open') {
        popoverEl.setAttribute('popover', 'auto')
      }
    }

    const handleToggle = (event: Event) => {
      const toggleEvent = event as ToggleEvent
      setIsOpen(toggleEvent.newState === 'open')
    }

    popoverEl.addEventListener('beforetoggle', handleBeforeToggle)
    popoverEl.addEventListener('toggle', handleToggle)

    return () => {
      popoverEl.removeEventListener('beforetoggle', handleBeforeToggle)
      popoverEl.removeEventListener('toggle', handleToggle)
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current)
      }
    }
  }, [])

  const clearCloseTimer = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }

  const openPopoverFallback = () => {
    if (!useFallbackHover) return
    clearCloseTimer()
    const popoverEl = popoverRef.current
    if (!popoverEl) return
    try {
      if (!popoverEl.matches(':popover-open')) {
        const triggerEl = triggerRef.current
        if (triggerEl) {
          ;(popoverEl as HTMLElement & { showPopover: (opts?: { source?: HTMLElement }) => void }).showPopover({ source: triggerEl })
        } else {
          popoverEl.showPopover()
        }
      }
    } catch {
      try {
        popoverEl.showPopover()
      } catch {
        // Ignore if already open or unsupported
      }
    }
  }

  const scheduleCloseFallback = () => {
    if (!useFallbackHover) return
    clearCloseTimer()
    closeTimerRef.current = setTimeout(() => {
      const popoverEl = popoverRef.current
      if (!popoverEl) return
      try {
        if (popoverEl.matches(':popover-open')) {
          popoverEl.hidePopover()
        }
      } catch {
        // Ignore if already closed
      }
    }, 120)
  }

  return (
    <span className="info-tip-anchor">
      <button
        ref={triggerRef}
        type="button"
        className="info-tip-btn"
        aria-label={`More about ${label}`}
        aria-expanded={isOpen}
        onMouseEnter={openPopoverFallback}
        onMouseLeave={scheduleCloseFallback}
        onFocus={openPopoverFallback}
        onBlur={scheduleCloseFallback}
        popoverTarget={tipId}
        popoverTargetAction="show"
        {...({
          interestfor: tipId,
        } as Record<string, string>)}
      >
        i
      </button>
      <div
        ref={popoverRef}
        id={tipId}
        role="tooltip"
        className="info-tip-popover"
        onMouseEnter={clearCloseTimer}
        onMouseLeave={scheduleCloseFallback}
        {...({ popover: 'hint' } as Record<string, string>)}
      >
        {description}
      </div>
    </span>
  )
}
