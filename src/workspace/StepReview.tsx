import { useEffect, useRef, useState } from 'react'
import { confirmNoNames, hideNames, splitNames } from '../ai/guard.ts'
import type { Category } from '../ai/placeholders.ts'
import { ConfirmDialog } from './ConfirmDialog.tsx'
import { WhereChip } from './icons.tsx'
import { InfoTip } from './InfoTip.tsx'
import {
  buildSegments,
  fixLeaks,
  customPrefix,
  hideAgain,
  hideText,
  isLocked,
  labelGivesAway,
  HIDE_CHOICES,
  makeLabeler,
  outgoing,
  reviewItems,
  showToAi,
} from './review.ts'
import type { RedactionResult } from './types.ts'

interface StepReviewProps {
  base: RedactionResult
  kept: string[]
  onChange: (next: { base: RedactionResult; kept: string[] }) => void
  onBack: () => void
  onContinue: () => void
}

interface Pending {
  text: string
  x: number
  y: number
  below: boolean
}

export function StepReview({ base, kept, onChange, onBack, onContinue }: StepReviewProps) {
  const notesRef = useRef<HTMLDivElement>(null)
  const peekTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [peeking, setPeeking] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [category, setCategory] = useState<Category>('PERSON')
  // "Other" can take the person's own label ("Client"), sent as [CLIENT_1] instead of a generic [ID_1].
  const [otherLabel, setOtherLabel] = useState('')
  const [typed, setTyped] = useState('')
  const [namesInput, setNamesInput] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  // The hidden detail the person clicked: "Show this to the AI?" waits for their yes. One item at a time.
  const [asking, setAsking] = useState<string | null>(null)

  const label = makeLabeler(base.map)
  const segments = buildSegments(base, kept)
  const items = reviewItems(segments)
  const now = outgoing(base, kept)
  const hiddenCount = items.filter((item) => item.hidden).length
  const keptCount = items.length - hiddenCount
  const isOther = category === 'OTHER_ID'
  const choiceLabel = isOther && otherLabel.trim() ? otherLabel.trim() : (HIDE_CHOICES.find((choice) => choice.category === category)?.label ?? 'Other')
  const namesUnchecked = base.names === 'unchecked'
  const canContinue = now.leaks.length === 0 && !namesUnchecked

  // Click a label to peek at what is under it. It hides itself again after a few seconds.
  function peek(placeholder: string) {
    if (peekTimer.current) clearTimeout(peekTimer.current)
    setPeeking(placeholder)
    peekTimer.current = setTimeout(() => setPeeking(null), 3000)
  }

  useEffect(() => {
    return () => {
      if (peekTimer.current) clearTimeout(peekTimer.current)
    }
  }, [])

  // Select words in the notes and a small "Hide" button appears next to them.
  useEffect(() => {
    function onSelectionChange() {
      const selection = window.getSelection()
      const root = notesRef.current
      if (!selection || !root || selection.rangeCount === 0 || selection.isCollapsed) {
        setPending(null)
        return
      }
      const range = selection.getRangeAt(0)
      const start = range.startContainer.parentElement?.closest('[data-text-segment]')
      const end = range.endContainer.parentElement?.closest('[data-text-segment]')
      if (!start || start !== end || !root.contains(start) || range.toString().trim() === '') {
        setPending(null)
        return
      }
      const box = range.getBoundingClientRect()
      const below = box.top < 64
      setPending({ text: range.toString(), x: box.left + box.width / 2, y: below ? box.bottom : box.top, below })
    }

    document.addEventListener('selectionchange', onSelectionChange)
    window.addEventListener('scroll', onSelectionChange, true)
    return () => {
      document.removeEventListener('selectionchange', onSelectionChange)
      window.removeEventListener('scroll', onSelectionChange, true)
    }
  }, [])

  function hide(text: string): boolean {
    let prefix: string | null = null
    if (isOther && otherLabel.trim()) {
      prefix = customPrefix(otherLabel)
      if (!prefix) {
        setMessage('Use a short label of plain words, like “Client” or “Project” (letters only, up to 20).')
        return false
      }
      if (labelGivesAway(otherLabel, base, text)) {
        setMessage('That label repeats a hidden detail, and labels are sent with the text. Pick a general word, like “Client”.')
        return false
      }
    }
    const next = hideText(base, text, category, prefix)
    if (next === base) {
      setMessage('We couldn’t hide that. Pick whole words that appear in the notes, outside the dark labels.')
      return false
    }
    onChange({ base: next, kept })
    setMessage(null)
    return true
  }

  function hideSelection() {
    if (!pending) return
    hide(pending.text)
    window.getSelection()?.removeAllRanges()
    setPending(null)
  }

  return (
    <section className="card">
      <h2>Check private details</h2>
      <p className="muted">
        Dark labels replaced private details. Select other words to hide them too.
        <InfoTip label="How to use this screen">
          Click a label to peek at what it hides. Use “Keep visible” in the list if you need a detail in the draft.
        </InfoTip>
      </p>

      {base.note && <p className="notice info">{base.note}</p>}
      {base.needsCarefulReview && (
        <p className="notice warn">
          Basic checks were used, so read every line.
          <InfoTip label="What are basic checks?">
            Your laptop checked the notes with simple rules and a small name finder instead of the private AI. They can miss
            things.
          </InfoTip>
        </p>
      )}

      {/* What blocks "Looks good, continue" comes first, so it is never buried below the notes. */}
      {namesUnchecked && (
        <div className="notice warn">
          <p>
            <strong>Names haven’t been checked.</strong> Type every name from the notes, or confirm there are none.
            <InfoTip label="Why names need checking">
              Basic checks can’t find names on their own, so you tell Cloak who is in the case and it hides them.
            </InfoTip>
          </p>
          <label className="field-label" htmlFor="names-input">
            Names in this case (separate with commas)
          </label>
          <input
            id="names-input"
            className="text-input"
            type="text"
            value={namesInput}
            onChange={(event) => setNamesInput(event.target.value)}
            placeholder="Daniel Reyes, Chidi Okafor"
            spellCheck={false}
            autoComplete="off"
          />
          <div className="row">
            <button
              type="button"
              className="btn btn-quiet"
              disabled={splitNames(namesInput).length === 0}
              onClick={() => {
                onChange({ base: hideNames(base, splitNames(namesInput)), kept })
                setNamesInput('')
              }}
            >
              Hide these names
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => onChange({ base: confirmNoNames(base), kept })}>
              There are no names in the text
            </button>
          </div>
        </div>
      )}

      {now.leaks.length > 0 && (
        <div className="notice warn" role="alert">
          <p>
            <strong>Something that looks private is still visible:</strong>{' '}
            {now.leaks.map((leak) => `“${leak.text}”`).join(', ')}
          </p>
          <button type="button" className="btn btn-quiet" onClick={() => onChange(fixLeaks(base, kept))}>
            Hide {now.leaks.length === 1 ? 'it' : 'them'}
          </button>
        </div>
      )}

      <div className="review-grid">
        <div className="review-main">
          <div className="field-head">
            <span className="field-label" id="review-notes-label">
              Your notes, with private details hidden
            </span>
            <WhereChip where="laptop">Stays on this laptop</WhereChip>
          </div>
          <div className="notes-view" ref={notesRef} role="region" aria-labelledby="review-notes-label">
            {segments.map((segment, index) => {
              if (segment.kind === 'text') {
                return (
                  <span key={index} data-text-segment="">
                    {segment.text}
                  </span>
                )
              }
              if (!segment.hidden) {
                return (
                  <button
                    key={index}
                    type="button"
                    className="kept"
                    title="Click to hide this again"
                    onClick={() => onChange({ base, kept: hideAgain(kept, segment.placeholder) })}
                  >
                    {segment.original}
                  </button>
                )
              }
              return (
                <button
                  key={index}
                  type="button"
                  className="label"
                  aria-haspopup="dialog"
                  aria-label={`Hidden ${label(segment.placeholder)}. ${isLocked(segment.placeholder) ? 'Health details stay hidden.' : 'Click to see it, or show it to the AI.'}`}
                  onClick={() => setAsking(segment.placeholder)}
                >
                  {label(segment.placeholder)}
                </button>
              )
            })}
          </div>

          {pending && (
            <button
              type="button"
              className={pending.below ? 'float-hide below' : 'float-hide'}
              style={{ left: pending.x, top: pending.y }}
              onMouseDown={(event) => event.preventDefault()}
              onClick={hideSelection}
            >
              Hide as {choiceLabel}
            </button>
          )}

          <form
            className="hide-more"
            onSubmit={(event) => {
              event.preventDefault()
              if (hide(typed)) setTyped('')
            }}
          >
            <div className="grow">
              <label className="field-label" htmlFor="hide-more-input">
                Hide another word or phrase
              </label>
              <input
                id="hide-more-input"
                className="text-input"
                type="text"
                value={typed}
                onChange={(event) => {
                  setTyped(event.target.value)
                  setMessage(null)
                }}
                placeholder="Type it exactly as it appears"
                spellCheck={false}
                autoComplete="off"
              />
            </div>
            <div>
              <label className="field-label" htmlFor="hide-as">
                Hide as
              </label>
              <select
                id="hide-as"
                className="select-input"
                value={category}
                onChange={(event) => {
                  setCategory(event.target.value as Category)
                  setMessage(null)
                }}
              >
                {HIDE_CHOICES.map((choice) => (
                  <option key={choice.category} value={choice.category}>
                    {choice.label}
                  </option>
                ))}
              </select>
            </div>
            {isOther && (
              <div className="hide-label">
                <label className="field-label" htmlFor="hide-label-input">
                  Label <span className="field-optional">(optional)</span>
                </label>
                <input
                  id="hide-label-input"
                  className="text-input"
                  type="text"
                  value={otherLabel}
                  onChange={(event) => {
                    setOtherLabel(event.target.value)
                    setMessage(null)
                  }}
                  placeholder="e.g. Client"
                  maxLength={20}
                  spellCheck={false}
                  autoComplete="off"
                  aria-describedby="hide-label-hint"
                />
              </div>
            )}
            <button type="submit" className="btn btn-quiet" disabled={typed.trim() === ''}>
              Hide it
            </button>
          </form>
          {isOther && (
            <p id="hide-label-hint" className="hide-label-hint">
              With a label, it’s sent as {customPrefix(otherLabel) ? `[${customPrefix(otherLabel)}_1]` : 'your label'}; without one, as [ID_1].
              The label goes with the text, so use a general word like “Client”, not the detail itself.
            </p>
          )}
          {message && (
            <p className="notice warn" role="alert">
              {message}
            </p>
          )}
        </div>

        <section className="review-side" aria-labelledby="review-hidden-title">
          <h3 id="review-hidden-title" className="side-title">
            Private details
          </h3>
          {items.length === 0 ? (
            <p className="notice warn">
              Nothing was hidden. Select any private details in the notes to hide them.
            </p>
          ) : (
            <>
              <p className="side-count">
                {hiddenCount} hidden{keptCount > 0 ? `, ${keptCount} kept visible` : ''}
              </p>
              <ul className="review-list">
                {items.map((item) => (
                  <li key={item.placeholder}>
                    <span>
                      {item.hidden ? (
                        <button
                          type="button"
                          className={peeking === item.placeholder ? 'label is-peek' : 'label'}
                          aria-label={
                            peeking === item.placeholder ? undefined : `Hidden ${label(item.placeholder)}. Click to peek.`
                          }
                          onClick={() => peek(item.placeholder)}
                        >
                          {peeking === item.placeholder ? item.original : label(item.placeholder)}
                        </button>
                      ) : (
                        <span className="kept static">{item.original}</span>
                      )}
                      {item.count > 1 && <span className="count">×{item.count}</span>}
                    </span>
                    {item.hidden && isLocked(item.placeholder) ? (
                      <span className="mini-lock">Always hidden</span>
                    ) : (
                      <button
                        type="button"
                        className="mini-btn"
                        aria-label={item.hidden ? `Show ${label(item.placeholder)} to the AI` : `Hide ${item.original} again`}
                        aria-haspopup={item.hidden ? 'dialog' : undefined}
                        onClick={() =>
                          item.hidden ? setAsking(item.placeholder) : onChange({ base, kept: hideAgain(kept, item.placeholder) })
                        }
                      >
                        {item.hidden ? 'Show to AI' : 'Hide again'}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      {asking !== null && isLocked(asking) ? (
        <ConfirmDialog
          open
          title="Health details stay hidden"
          confirmLabel="OK"
          cancelLabel="Close"
          onConfirm={() => setAsking(null)}
          onCancel={() => setAsking(null)}
        >
          <p>
            <strong>{base.map.originals[asking]}</strong> is a health detail. Cloak never shows health details to the AI, so
            it can’t be un-hidden.
          </p>
        </ConfirmDialog>
      ) : (
        <ConfirmDialog
          open={asking !== null}
          title="Show this to the AI?"
          confirmLabel="Show to the AI"
          cancelLabel="Keep hidden"
          onConfirm={() => {
            if (asking) onChange({ base, kept: showToAi(kept, asking) })
            setAsking(null)
          }}
          onCancel={() => setAsking(null)}
        >
          <p>
            <strong>{asking ? base.map.originals[asking] : ''}</strong> is hidden as {asking ? label(asking) : ''}. If you
            show it, the AI will see it as written, everywhere it appears in your notes.
          </p>
          <p>You can hide it again before you write the draft.</p>
        </ConfirmDialog>
      )}

      <div className="actions">
        <button type="button" className="btn btn-quiet" onClick={onBack}>
          Back
        </button>
        <button type="button" className="btn btn-primary" onClick={onContinue} disabled={!canContinue}>
          Looks good, continue
        </button>
      </div>
    </section>
  )
}
