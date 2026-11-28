import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'

interface InfoTipProps {
  /** The button's name for screen readers, like "What does Basic checks mean?". */
  label: string
  /** The short explanation. Keep it to a sentence or two. */
  children: ReactNode
}

/**
 * A small "?" that holds the extra detail so the screen can stay short.
 * Opens on tap or click (a second one closes it), on mouse hover, and on keyboard focus. Escape closes it and
 * so does a tap outside. The text is always in the page and linked with aria-describedby, so a screen reader
 * gets it with the button even while it is hidden.
 */
export function InfoTip({ label, children }: InfoTipProps) {
  const id = useId()
  const wrap = useRef<HTMLSpanElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const tip = useRef<HTMLSpanElement>(null)
  const pinned = useRef(false) // opened by a click or tap, so hover leaving must not close it
  const [open, setOpen] = useState(false)
  const [shift, setShift] = useState(0)

  function close(returnFocus = false) {
    pinned.current = false
    setOpen(false)
    if (returnFocus) button.current?.focus()
  }

  // Keep the bubble in view: slide it sideways if it runs past the window or past the card it sits in
  // (the card scrolls, so it would otherwise cut the bubble off).
  useEffect(() => {
    if (!open) return
    const element = tip.current
    if (!element) return
    element.style.transform = '' // measure where it sits with no sideways shift
    const rect = element.getBoundingClientRect()
    const zoom = Number.parseFloat(getComputedStyle(document.querySelector('.cloak-app') ?? document.body).getPropertyValue('--ui-zoom')) || 1
    const margin = 8
    const box = wrap.current?.closest('.card, dialog')?.getBoundingClientRect()
    const left = Math.max(margin, box ? box.left + margin : 0)
    const right = Math.min(window.innerWidth - margin, box ? box.right - margin : window.innerWidth)
    let move = 0
    if (rect.left < left) move = left - rect.left
    else if (rect.right > right) move = right - rect.right
    element.style.transform = ''
    setShift(move / zoom)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        close(true)
      }
    }
    const onOutside = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) close()
    }
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('pointerdown', onOutside)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('pointerdown', onOutside)
    }
  }, [open])

  return (
    <span
      ref={wrap}
      className="info-tip"
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') setOpen(true)
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse' && !pinned.current) setOpen(false)
      }}
    >
      <button
        ref={button}
        type="button"
        className="info-tip-btn"
        aria-label={label}
        aria-describedby={id}
        aria-expanded={open}
        onClick={() => {
          if (open && pinned.current) close()
          else {
            pinned.current = true
            setOpen(true)
          }
        }}
        onFocus={(event) => {
          // Keyboard focus opens it; a mouse click is handled by onClick, so it doesn't open and close at once.
          if (event.currentTarget.matches(':focus-visible')) setOpen(true)
        }}
        onBlur={() => close()}
      >
        <span aria-hidden="true">?</span>
      </button>
      <span
        ref={tip}
        id={id}
        role="tooltip"
        className={`info-tip-bubble${open ? ' is-open' : ''}`}
        style={shift ? { transform: `translateX(calc(-50% + ${shift}px))` } : undefined}
      >
        {children}
      </span>
    </span>
  )
}
