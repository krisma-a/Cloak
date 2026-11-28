import { DraftingMode } from './DraftingMode.tsx'
import { formatUsd, plainCost } from './draftCost.ts'
import type { DraftCost } from './draftCost.ts'
import { PAUSED_NOTICE } from '../ai/cloudPause.ts'
import { InfoTip } from './InfoTip.tsx'
import { accommodationBlockReason } from '../ai/restrictionPrompt.ts'
import { TEMPLATES } from '../ai/templates.ts'
import { AlertIcon, TrashIcon, WhereChip } from './icons.tsx'
import { buildSegments, employeeOptions } from './review.ts'
import type { RedactionResult, TemplateId } from './types.ts'

interface StepGenerateProps {
  /** Exactly what would be sent: kept details written in, hidden ones still placeholders. */
  result: RedactionResult
  label: (placeholder: string) => string
  templateId: TemplateId
  keptCount: number
  employee: string
  onEmployeeChange: (value: string) => void
  restrictionsText: string
  onRestrictionsChange: (value: string) => void
  onSuggest: () => void
  suggesting: boolean
  suggestNote: string | null
  confirmed: boolean
  onConfirmedChange: (value: boolean) => void
  /** Set when the guard refused to send. The message says why. */
  blockedMessage: string | null
  error: string | null
  onBack: () => void
  onWrite: () => void
  /** About what this draft will cost, shown next to the button. Null when it can't be worked out yet. */
  estimate?: DraftCost | null
  /** Real AI sends the text to the cloud; Demo doesn't, and says so. */
  realAi?: boolean
  /** Switches between Demo and Real AI drafting (shown here, because this is where the draft is sent). */
  onRealAiChange?: (on: boolean) => void
  onShowCost?: () => void
  /** The Remote Config kill switch is off: no cloud call can be made, so the button is off and a calm notice says why. */
  paused?: boolean
}

export function StepGenerate({
  result,
  label,
  templateId,
  keptCount,
  employee,
  onEmployeeChange,
  restrictionsText,
  onRestrictionsChange,
  onSuggest,
  suggesting,
  suggestNote,
  confirmed,
  onConfirmedChange,
  blockedMessage,
  error,
  onBack,
  onWrite,
  estimate = null,
  realAi = false,
  onRealAiChange,
  onShowCost,
  paused = false,
}: StepGenerateProps) {
  const template = TEMPLATES[templateId]
  const sendsRestrictions = template.input === 'restrictions'
  const restrictions = restrictionsText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const employees = employeeOptions(result.map, label)
  const hiddenCount = Object.keys(result.map.originals).length
  const planProblem = sendsRestrictions
    ? accommodationBlockReason({ employee, restrictions }, result.map, result.redactedText)
    : null
  // With no names to pick from, the notice below already explains it, so don't also say "choose which employee".
  const noEmployees = sendsRestrictions && employees.length === 0
  const planHint = planProblem && !(noEmployees && restrictions.length > 0) ? planProblem : null
  const needsConfirm = result.needsCarefulReview
  const canWrite = planProblem === null && (!needsConfirm || confirmed) && !paused

  return (
    <section className="card">
      <h2>Write the draft</h2>
      <p className="muted">
        This is what will be sent to the cloud. You’ll get: <strong>{template.label}</strong>.
        <InfoTip label="What does the cloud see?">
          Real names and private details stay on this laptop. The cloud only sees the labels.
        </InfoTip>
      </p>

      {onRealAiChange && <DraftingMode realAi={realAi} onChange={onRealAiChange} />}

      {paused && (
        <p id="paused-notice" className="notice info" role="status">
          {PAUSED_NOTICE}
        </p>
      )}

      {sendsRestrictions ? (
        <>
          <p className="notice info">
            A manager email sends only the work restrictions below.
            <InfoTip label="What does a manager email send?">
              No case notes and no health details leave this laptop. Only the restrictions you approve are sent.
            </InfoTip>
          </p>

          {noEmployees ? (
            <div className="notice warn">
              <p>
                <strong>Hide the employee’s name first.</strong> Go back to “Check private details” and hide it.
                <InfoTip label="Why hide the name first?">
                  Cloak needs the employee’s name hidden so the cloud never sees it. If you chose to keep it visible,
                  switch it back to hidden.
                </InfoTip>
              </p>
              <button type="button" className="btn btn-quiet" onClick={onBack}>
                Go back and check
              </button>
            </div>
          ) : (
            <>
              <label className="field-label spaced" htmlFor="employee">
                Who is this for?
              </label>
              <select
                id="employee"
                className="select-input wide"
                value={employee}
                onChange={(event) => onEmployeeChange(event.target.value)}
              >
                <option value="">Choose…</option>
                {/* The text is for the person reading. The value is the placeholder, and only that is used. */}
                {employees.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.text}
                  </option>
                ))}
              </select>
            </>
          )}

          <label className="field-label spaced" htmlFor="restrictions">
            Work restrictions (one per line)
          </label>
          <textarea
            id="restrictions"
            className="notes-input"
            rows={4}
            value={restrictionsText}
            onChange={(event) => onRestrictionsChange(event.target.value)}
            placeholder="For example: a short break every 2 hours"
            spellCheck={false}
            autoComplete="off"
          />
          <div className="row">
            <button type="button" className="btn btn-quiet" onClick={onSuggest} disabled={suggesting}>
              {suggesting ? 'Looking…' : 'Suggest from the notes'}
            </button>
            <button
              type="button"
              className="clear-btn"
              onClick={() => onRestrictionsChange('')}
              disabled={restrictionsText === ''}
            >
              <TrashIcon size={15} />
              Clear restrictions
            </button>
            {suggestNote && <span className="hint">{suggestNote}</span>}
          </div>
          {planHint && <p className="hint">{planHint}</p>}
        </>
      ) : (
        <>
          <div className="field-head">
            <span className="field-label" id="outbound-label">
              What will be sent to the cloud
            </span>
            <WhereChip where="cloud">Sent to the cloud</WhereChip>
          </div>
          <div className="notes-view is-outbound" tabIndex={0} role="region" aria-labelledby="outbound-label">
            {buildSegments(result, []).map((segment, index) =>
              segment.kind === 'text' ? (
                <span key={index}>{segment.text}</span>
              ) : (
                <span key={index} className="label static">
                  {label(segment.placeholder)}
                </span>
              ),
            )}
          </div>
          {hiddenCount > 0 && (
            <p className="hint">
              {hiddenCount} private {hiddenCount === 1 ? 'detail is' : 'details are'} hidden.
            </p>
          )}
        </>
      )}

      {!sendsRestrictions && keptCount > 0 && (
        <p className="notice warn">
          You kept {keptCount} private {keptCount === 1 ? 'detail' : 'details'} visible. {keptCount === 1 ? 'It' : 'They'} will be sent as written.
        </p>
      )}

      {needsConfirm && (
        <div className="notice warn">
          <p>Basic checks were used. Read what will be sent first.</p>
          <label className="check-row">
            <input type="checkbox" checked={confirmed} onChange={(event) => onConfirmedChange(event.target.checked)} />
            <span>I’ve read it, and no private details are left.</span>
          </label>
        </div>
      )}

      {blockedMessage && (
        <div className="notice warn" role="alert">
          <p>
            <strong>We stopped it before sending.</strong> {blockedMessage}
          </p>
          <button type="button" className="btn btn-quiet" onClick={onBack}>
            Go back and check
          </button>
        </div>
      )}

      {error && (
        <div className="notice error" role="alert">
          <AlertIcon size={20} />
          <p>{error}</p>
        </div>
      )}

      {estimate && (
        <p className="cost-line">
          {realAi ? (
            <>
              Estimated cost: <strong>{plainCost(estimate.costUsd)}</strong>.
            </>
          ) : (
            <>Demo draft: nothing is sent.</>
          )}
          <InfoTip label="About the cost">
            {realAi ? 'About ' : 'A real draft would cost about '}
            {formatUsd(estimate.costUsd)} on a paid plan, and $0.00 on the free tier.
          </InfoTip>
          {onShowCost && (
            <>
              {' '}
              <button type="button" className="link-btn" onClick={onShowCost}>
                See usage
              </button>
            </>
          )}
        </p>
      )}

      <div className="actions">
        <button type="button" className="btn btn-quiet" onClick={onBack}>
          Back
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={onWrite}
          disabled={!canWrite}
          aria-describedby={paused ? 'paused-notice' : undefined}
          title={paused ? PAUSED_NOTICE : undefined}
        >
          Write the draft
        </button>
      </div>
    </section>
  )
}
