import type { CSSProperties, ReactNode } from 'react'
import { CheckIcon, DocumentIcon, EyeOffIcon, NotesIcon, WhereChip, WriteIcon } from './icons.tsx'
import type { StepId } from './types.ts'

export interface StepInfo {
  id: StepId
  label: string
}

interface StepperProps {
  steps: StepInfo[]
  current: StepId
  onGo: (id: StepId) => void
  /** True while something is running, so nobody jumps away mid-way. */
  locked: boolean
}

// Each step has its own picture, so the bar reads without the numbers: notes, hide, write, document.
const STEP_ICONS: Partial<Record<StepId, ReactNode>> = {
  paste: <NotesIcon size={18} />,
  review: <EyeOffIcon size={18} />,
  generate: <WriteIcon size={18} />,
  result: <DocumentIcon size={18} />,
}

/** The progress bar at the top. Finished steps are buttons, so you can go back. */
export function Stepper({ steps, current, onGo, locked }: StepperProps) {
  const currentIndex = steps.findIndex((step) => step.id === current)

  return (
    <nav aria-label="Case progress">
      <ol className="stepper">
        {steps.map((step, index) => {
          const state = index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'todo'
          // State is shown three ways, never by color alone: a check mark for done, a filled circle plus a bar under
          // the name for the current step, and a plain outline for the ones still to come.
          const name = `Step ${index + 1} of ${steps.length}, ${state === 'current' ? 'current' : state === 'done' ? 'done' : 'to do'}: ${step.label}`
          const content = (
            <>
              <span className="stepper-dot" aria-hidden="true">
                {state === 'done' ? <CheckIcon size={16} /> : STEP_ICONS[step.id]}
              </span>
              <span className="stepper-label">{step.label}</span>
            </>
          )

          return (
            <li
              key={step.id}
              className={`stepper-item is-${state}`}
              aria-current={state === 'current' ? 'step' : undefined}
            >
              {state === 'done' ? (
                <button
                  type="button"
                  className="stepper-link"
                  onClick={() => onGo(step.id)}
                  disabled={locked}
                  aria-label={`${name}. Press to go back.`}
                >
                  {content}
                </button>
              ) : (
                <span className="stepper-link" role="img" aria-label={name}>
                  {content}
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

interface LoadingCardProps {
  title: string
  note: string
  checks: string[]
  /** Where this step runs, shown as the same chip used on every screen. */
  where: 'laptop' | 'cloud'
  /** The chip's words, when "Stays on this laptop" / "Sent to the cloud" doesn't fit (the scan screen also runs on phones). */
  whereText?: string
  /** 0..1 while a model downloads (the first time only). Leave out to hide the bar. */
  progress?: number | null
  /** What the download is, shown before the percentage: "Downloading the private AI (first time only)…". */
  progressLabel?: string
  /** A way out of a long download: a button and a line explaining what happens. Shown only while downloading. */
  skip?: { label: string; hint: string; onClick: () => void }
}

/** Shown while hiding details (on this laptop) and while writing the draft (in the cloud). */
export function LoadingCard({
  title,
  note,
  checks,
  where,
  whereText,
  progress = null,
  progressLabel = 'Getting ready…',
  skip,
}: LoadingCardProps) {
  const percent = progress === null ? null : Math.round(progress * 100)
  const downloading = percent !== null && percent > 0 && percent < 100

  return (
    <section className="card loading" role="status" aria-live="polite">
      <WhereChip where={where}>{whereText ?? (where === 'cloud' ? 'Sent to the cloud' : 'Stays on this laptop')}</WhereChip>
      <div className="loading-ring" aria-hidden="true" />
      <h2>{title}</h2>
      <p className="muted">{note}</p>
      {downloading && (
        <div className="progress">
          <div className="progress-bar" aria-hidden="true">
            <div className="progress-fill" style={{ width: `${percent}%` }} />
          </div>
          {/* Seen on screen at every percent, but announced only every 10%, so a screen reader is not read 100 updates. */}
          <span aria-hidden="true">
            {progressLabel} {percent}%
          </span>
          <span className="sr-only">
            {progressLabel} {Math.floor(percent / 10) * 10}%
          </span>
        </div>
      )}
      {downloading && skip && (
        <div className="skip">
          <button type="button" className="btn btn-quiet" onClick={skip.onClick}>
            {skip.label}
          </button>
          <p className="hint">{skip.hint}</p>
        </div>
      )}
      {/* The ticks are for the work itself, so they wait until the one-time download is over. */}
      {!downloading && (
        <ul className="loading-checks">
          {checks.map((text, index) => (
            <li key={text} style={{ '--i': index } as CSSProperties}>
              <span className="check-icon" aria-hidden="true">
                <span className="check-spin" />
                <span className="check-tick">✓</span>
              </span>
              {text}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
