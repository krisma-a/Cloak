import { CheckIcon } from './icons.tsx'

interface StepClearedProps {
  onStartAgain: () => void
}

/** Shown after "Clear and exit": everything held in this tab is gone, and the only way on is to start again. */
export function StepCleared({ onStartAgain }: StepClearedProps) {
  return (
    <section className="start cleared" aria-labelledby="cleared-title">
      <div className="start-inner">
        <span className="cleared-mark" aria-hidden="true">
          <CheckIcon size={30} />
        </span>
        <h2 id="cleared-title">Everything is cleared</h2>
        <p className="start-lead">Your notes, the hidden labels and the draft are gone from this tab. Nothing was saved.</p>
        <button type="button" className="btn btn-primary" onClick={onStartAgain}>
          Start again
        </button>
      </div>
    </section>
  )
}
