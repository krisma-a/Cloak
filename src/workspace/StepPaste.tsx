import { useRef, useState } from 'react'
import { TEMPLATES } from '../ai/templates.ts'
import type { CheckMode } from './checkMode.ts'
import { AlertIcon, TrashIcon, WhereChip } from './icons.tsx'
import { CASE_TYPES } from './caseTypes.ts'
import { InfoTip } from './InfoTip.tsx'
import { SAMPLE_NOTE } from './sampleNote.ts'
import type { TemplateId } from './types.ts'


interface StepPasteProps {
  notes: string
  onNotesChange: (value: string) => void
  templateId: TemplateId
  onTemplateChange: (value: TemplateId) => void
  onContinue: () => void
  onBack: () => void
  error: string | null
  /** Full Cloak or basic checks. Null when this browser can't run the private AI (basic is then the only way). */
  checkMode: CheckMode | null
  onCheckModeChange: (mode: CheckMode) => void
}

const CHECK_MODES: { id: CheckMode; label: string; detail: string }[] = [
  {
    id: 'full',
    label: 'Full Cloak',
    detail: 'Best at finding private details. The first time, it downloads about 4 GB.',
  },
  {
    id: 'basic',
    label: 'Basic checks only',
    detail: 'Faster on slower laptops. Finds fewer private details.',
  },
]

/** How the notes are checked. Full Cloak is the default and the recommendation; basic checks come with a warning. */
function CheckModeChoice({ mode, onChange }: { mode: CheckMode; onChange: (mode: CheckMode) => void }) {
  return (
    <fieldset className="check-mode">
      <legend>
        How should Cloak check your notes?
        <InfoTip label="About the two ways to check">
          Full Cloak uses the private AI on this laptop to find names, health details and more. Basic checks use simple
          pattern rules and a small name finder instead, so they work on slower laptops.
        </InfoTip>
      </legend>
      <div className="check-mode-options">
        {CHECK_MODES.map(({ id, label, detail }) => (
          <label key={id} className={`check-mode-option${id === 'basic' ? ' is-basic' : ''}`}>
            <input type="radio" name="check-mode" value={id} checked={mode === id} onChange={() => onChange(id)} />
            <span className="check-mode-text">
              <span className="check-mode-title">
                {label}
                {id === 'full' && <span className="recommended">Recommended</span>}
              </span>
              <span className="check-mode-detail">{detail}</span>
            </span>
          </label>
        ))}
      </div>
      {mode === 'basic' && (
        <div className="notice warn check-mode-warning" role="note">
          <p>
            <strong>Basic checks catch fewer private details.</strong> Read every line on the next screen.
            <InfoTip label="Why basic checks are riskier">
              They can miss unusual names, health details and anything written in an unexpected way, so more can reach the
              cloud if you don’t spot it. Full Cloak is best whenever this laptop can run it.
            </InfoTip>
          </p>
          <button type="button" className="link-button" onClick={() => onChange('full')}>
            Switch to Full Cloak
          </button>
        </div>
      )}
    </fieldset>
  )
}

export function StepPaste({
  notes,
  onNotesChange,
  templateId,
  onTemplateChange,
  onContinue,
  onBack,
  error,
  checkMode,
  onCheckModeChange,
}: StepPasteProps) {
  const selectedCase = CASE_TYPES.find((c) => c.id === templateId) ?? CASE_TYPES[0]
  // What "Clear" removed, kept in this tab's memory only so "Undo" can put it back. Gone when you type or leave.
  const [cleared, setCleared] = useState<string | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)

  function clearNotes() {
    setCleared(notes)
    onNotesChange('')
    box.current?.focus()
  }

  function undoClear() {
    if (cleared !== null) onNotesChange(cleared)
    setCleared(null)
    box.current?.focus()
  }

  return (
    <section className="card">
      <h2>Paste your case notes</h2>
      <p className="muted">
        Private details are hidden on this laptop first.
        <InfoTip label="What happens to my notes?">
          Nothing goes to the cloud until you choose to write the draft, and then only the hidden version is sent.
        </InfoTip>
      </p>

      <fieldset className="pills">
        <legend>
          What kind of case is this?
          <InfoTip label="How to pick a kind of case">
            Pick the closest match. It decides which kind of draft you get, and you can still change it before you write
            the draft.
          </InfoTip>
        </legend>
        <div className="case-types">
          {CASE_TYPES.map(({ id, label, description }) => (
            <label key={id} className="case-option">
              <input
                type="radio"
                name="case-type"
                value={id}
                checked={templateId === id}
                onChange={() => onTemplateChange(id)}
              />
              <span className="case-option-box">
                <span className="case-option-dot" aria-hidden="true" />
                <span className="case-option-text">
                  <span className="case-option-name">{label}</span>
                  <span className="case-option-desc">{description}</span>
                </span>
              </span>
            </label>
          ))}
        </div>
        {/* What Cloak does differently for the chosen kind of case, from templates.ts. Read out when it changes. */}
        <div className="case-detail" aria-live="polite">
          <p className="case-detail-title">
            You’ll get: <strong>{TEMPLATES[templateId].label}</strong>
          </p>
          <ul className="case-detail-list">
            <li>
              <span className="case-detail-key">Sent to the cloud:</span> {selectedCase.sent}
            </li>
            {selectedCase.differences.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      </fieldset>

      <div className="field-head">
        <label className="field-label" htmlFor="case-notes">
          Case notes
        </label>
        <div className="field-tools">
          <button type="button" className="clear-btn" onClick={clearNotes} disabled={notes === ''}>
            <TrashIcon size={15} />
            Clear
          </button>
          <WhereChip where="laptop">Stays on this laptop</WhereChip>
        </div>
      </div>
      {/* spellCheck is off on purpose: Chrome's "enhanced spell check" can send typed text to Google. */}
      <textarea
        id="case-notes"
        ref={box}
        className="notes-input"
        value={notes}
        onChange={(event) => {
          setCleared(null)
          onNotesChange(event.target.value)
        }}
        placeholder="Paste or type your notes here…"
        rows={12}
        spellCheck={false}
        autoComplete="off"
      />

      <p className="sr-only" role="status">
        {cleared !== null && notes === '' ? 'Notes cleared.' : ''}
      </p>
      {cleared !== null && notes === '' && cleared.trim() !== '' && (
        <p className="hint">
          Notes cleared.{' '}
          <button type="button" className="link-btn" onClick={undoClear}>
            Undo
          </button>
        </p>
      )}

      {notes.trim() === '' && (
        <button
          type="button"
          className="link-button"
          onClick={() => {
            setCleared(null)
            onNotesChange(SAMPLE_NOTE)
          }}
        >
          Try a sample case
        </button>
      )}

      {checkMode !== null && <CheckModeChoice mode={checkMode} onChange={onCheckModeChange} />}

      {error && (
        <div className="notice error" role="alert">
          <AlertIcon size={20} />
          <p>{error}</p>
        </div>
      )}

      <div className="actions">
        <button type="button" className="btn btn-quiet" onClick={onBack}>
          Back
        </button>
        <button type="button" className="btn btn-primary" onClick={onContinue} disabled={notes.trim() === ''}>
          Hide private details
        </button>
      </div>
    </section>
  )
}
