import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { EVAL_CLAIM } from './aboutFacts.ts'
import { ArrowLeftIcon, LockIcon, WhereChip } from './icons.tsx'
import { InfoTip } from './InfoTip.tsx'

interface AboutPageProps {
  onBack: () => void
}

/** What happens to a case, in order. Where each step runs uses the same two chips as every other screen. */
const JOURNEY: { where: 'laptop' | 'cloud'; title: string; text: string }[] = [
  { where: 'laptop', title: 'Your notes are checked', text: 'Names, health details, pay, ID numbers and dates are found and hidden.' },
  { where: 'laptop', title: 'You review them', text: 'You see every label, and you decide what stays hidden.' },
  { where: 'cloud', title: 'The AI writes from labels', text: 'Only the hidden version is sent, and only after you approve it.' },
  { where: 'laptop', title: 'Real names come back', text: 'Cloak puts them back into the draft on this laptop.' },
]

/**
 * Only protections that exist in the code. If one changes, change this list too.
 * Each has a short line and, where it helps, a detail in a (?).
 */
const STEPS: { name: string; text: string; detail?: string }[] = [
  {
    name: 'Hiding on this laptop',
    text: 'An AI model and fixed rules on this laptop find and hide private details before anything is sent.',
    detail: 'In Chrome that is Gemini Nano. Other browsers use basic checks, which find fewer private details.',
  },
  {
    name: 'A send guard',
    text: 'Cloak refuses to send if a private detail is still visible, and you approve what will be sent.',
  },
  {
    name: 'Nothing saved',
    text: 'Your notes, names and draft stay in this tab’s memory only.',
    detail: 'They are gone when you close the tab, press Clear and exit, or leave Cloak idle for a while.',
  },
  {
    name: 'Counts-only logs',
    text: 'Logs count things, like how many details were hidden. They never hold your text.',
  },
  {
    name: 'App Check',
    text: 'Firebase App Check helps make sure requests to the cloud come from the real Cloak app.',
  },
  {
    name: 'Proof of what was sent',
    text: 'A short code and the exact hidden text stay in this browser, so you can check later.',
    detail: 'The code matches exactly what left your laptop. The saved text has no real names, except any details you chose to keep visible.',
  },
]

/**
 * The journey's line fills in teal as the page scrolls, down to the point 60% of the way down the card, and each dot
 * turns teal as the fill reaches it. It is full when there is nothing to scroll, at the bottom, or with reduced motion.
 */
function useJourneyFill() {
  const list = useRef<HTMLOListElement>(null)
  const [fill, setFill] = useState({ top: 14, height: 0, reached: 0 })
  useEffect(() => {
    const ol = list.current
    if (!ol) return
    const scroller = ol.closest<HTMLElement>('.card')
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    const update = () => {
      frame = 0
      const top = ol.getBoundingClientRect().top
      // The middle of each dot (it sits 8px down its step and is 12px tall), from the top of the list.
      const dots = [...ol.children].map((li) => li.getBoundingClientRect().top - top + 14)
      const first = dots[0] ?? 14
      const last = dots[dots.length - 1] ?? first
      const view = scroller?.getBoundingClientRect() ?? { top: 0, height: innerHeight }
      const mark = view.top + view.height * 0.6 - top
      // Nothing to scroll (a tall screen), or scrolled to the bottom: the whole trip is in view, so the line is full.
      const atEnd = scroller ? scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <= 4 : innerHeight + scrollY >= document.documentElement.scrollHeight - 4
      const full = reduce || atEnd
      const height = full ? last - first : Math.min(Math.max(mark - first, 0), last - first)
      const reached = full ? dots.length : dots.filter((dot) => dot <= first + height + 1).length
      setFill((now) => (now.top === first && now.height === height && now.reached === reached ? now : { top: first, height, reached }))
    }
    const later = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    later()
    const target: HTMLElement | Window = scroller ?? window
    target.addEventListener('scroll', later, { passive: true })
    window.addEventListener('resize', later)
    return () => {
      cancelAnimationFrame(frame)
      target.removeEventListener('scroll', later)
      window.removeEventListener('resize', later)
    }
  }, [])
  return { list, fill }
}

export function AboutPage({ onBack }: AboutPageProps) {
  const { list, fill } = useJourneyFill()
  return (
    <section className="card about" aria-labelledby="about-title">
      <h2 id="about-title">About Cloak</h2>
      <p className="about-lead">Cloak helps you write HR case documents with AI, without sending private details to the cloud.</p>
      <p className="notice warn about-demo">
        <strong>This is a demo. Use made-up data only.</strong>
      </p>

      <h3>Who it’s for</h3>
      <p>HR teams who write case summaries, investigation write-ups and manager emails with AI.</p>

      <h3>What you get</h3>
      <ul className="about-gains">
        <li>
          <strong>Private details hidden first.</strong> Before anything is sent.
        </li>
        <li>
          <strong>A draft in minutes.</strong> The AI writes from labels, and Cloak puts the real names back.
        </li>
        <li>
          <strong>Proof of what was sent.</strong> A short code you can check later.
        </li>
      </ul>

      <h3>Why a person still checks</h3>
      <p>
        Cloak hides and flags private details. You review them before anything is sent.
        <InfoTip label="How well does Cloak find private details?">
          In our test, Cloak {EVAL_CLAIM}. That was Cloak with Gemini Nano in Chrome, on made-up notes. It missed some, and
          real notes can be messier, so your check matters.
        </InfoTip>
      </p>

      <h3>How your data is protected</h3>
      <ol
        className="journey"
        ref={list}
        style={{ '--fill-top': `${fill.top}px`, '--fill-height': `${fill.height}px` } as CSSProperties}
      >
        {JOURNEY.map((item, index) => (
          <li key={item.title} className={index < fill.reached ? 'is-reached' : undefined}>
            <WhereChip where={item.where}>{item.where === 'cloud' ? 'Sent to the cloud' : 'Stays on this laptop'}</WhereChip>
            <div>
              <strong>{item.title}</strong>
              <p>{item.text}</p>
            </div>
          </li>
        ))}
      </ol>

      <h3>Steps we took to keep it secure</h3>
      <dl className="about-list">
        {STEPS.map((row) => (
          <div key={row.name} className="about-row">
            <dt>{row.name}</dt>
            <dd>
              {row.text}
              {row.detail && <InfoTip label={`More about ${row.name.toLowerCase()}`}>{row.detail}</InfoTip>}
            </dd>
          </div>
        ))}
      </dl>
      <p className="notice info about-honest">
        Cloak isn’t certified for HIPAA or FERPA and hasn’t had an outside audit. Before anyone uses it with real records,
        your privacy officer or lawyer should review it.
      </p>

      <p className="start-note about-foot">
        <LockIcon size={15} />
        Nothing on this page is saved or sent.
      </p>

      <div className="actions">
        <button type="button" className="btn btn-quiet" onClick={onBack}>
          <ArrowLeftIcon size={18} />
          Back to my work
        </button>
      </div>
    </section>
  )
}
