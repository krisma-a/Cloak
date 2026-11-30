import { useEffect, useMemo, useRef, useState } from 'react'
import { fixEntities } from '../ai/entityFixes.ts'
import { applyEntities, type Entity } from '../ai/placeholders.ts'
import type { RedactionResult } from '../ai/redact.ts'
import { ruleEntities } from '../ai/ruleEntities.ts'
import { buildDraftPrompt } from '../ai/templates.ts'
import logo from '../assets/logo.png'
import { buildComparison, type ComparePiece } from '../workspace/compare.ts'
import { makeLabeler } from '../workspace/review.ts'
import { CheckIcon, DocumentIcon, DownloadIcon, EyeOffIcon, LockIcon, WhereChip, WriteIcon } from '../workspace/icons.tsx'
import {
  APP_URL,
  BUILDERS,
  BUILT_WITH,
  CAMERA_TEST,
  DEVPOST_URL,
  FAQ,
  GITHUB_URL,
  KNOWN_LIMITS_URL,
  RESULTS,
  RESULTS_URL,
  SAMPLE,
  TEST_PDFS,
  TEASER_NOTE,
  TESTIMONIAL,
  VIDEO_ID,
} from './content.ts'

/** A headline in two short parts; the second is in the app's teal. */
function Headline({ as: Tag = 'h2', first, second, id }: { as?: 'h1' | 'h2'; first: string; second?: string; id?: string }) {
  return (
    <Tag className={Tag === 'h1' ? 'l-h1' : 'l-h2'} id={id} data-sweep={Tag === 'h2' ? '' : undefined}>
      {first}
      {second && (
        <>
          {' '}
          <span className="l-accent">{second}</span>
        </>
      )}
    </Tag>
  )
}

// The results animate like the gallery GIF: when the table comes into view, each bar grows from zero and its number
// counts up with it, one row after another. Screen readers get the final number straight away.
const GROW_MS = 1400
const ROW_DELAY_MS = 180
const easeOut = (t: number): number => 1 - Math.pow(1 - t, 3)

/** A percentage that counts up from 0 to `rate` ("89.0%") once `run` is true. */
function CountUp({ rate, run, delay }: { rate: string; run: boolean; delay: number }) {
  const target = Number.parseFloat(rate)
  const [shown, setShown] = useState<number | null>(null)
  useEffect(() => {
    if (!run) return
    let frame = 0
    const start = performance.now() + delay
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / GROW_MS))
      setShown(target * easeOut(t))
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [run, target, delay])
  return (
    <>
      <span className="sr-only">{rate}</span>
      <span aria-hidden="true">{`${(shown ?? 0).toFixed(1)}%`}</span>
    </>
  )
}

function TryButton({ className = '' }: { className?: string }) {
  return (
    <a className={`btn btn-primary l-btn ${className}`} href={APP_URL}>
      Try it live <span aria-hidden="true">→</span>
    </a>
  )
}

/** The fictional note, hidden by the app's own code, so the panels show exactly what Cloak would send. */
function useSample() {
  return useMemo(() => {
    const found: Entity[] = [
      ...SAMPLE.people.map((text) => ({ text, category: 'PERSON' as const })),
      ...SAMPLE.medical.map((text) => ({ text, category: 'MEDICAL' as const })),
      ...ruleEntities(SAMPLE.notes),
    ]
    const { text, map } = applyEntities(SAMPLE.notes, fixEntities(SAMPLE.notes, found))
    const base: RedactionResult = {
      status: 'ok',
      engine: 'nano',
      needsCarefulReview: false,
      names: 'model',
      redactedText: text,
      map,
      leaks: [],
      attempts: 1,
      ranOn: 'on_device',
      counts: {},
    }
    const id = (original: string) => Object.entries(map.originals).find(([, v]) => v === original)?.[0] ?? original
    const back = `A coworker reports that ${id('Brian Kowalski')} grabbed ${id('Tasha Greene')} by the arm near the loading dock.`
    const comparison = buildComparison({
      notes: SAMPLE.notes,
      base,
      kept: [],
      sentText: buildDraftPrompt(text, 'investigation'),
      draftWithPlaceholders: back,
      templateId: 'investigation',
    })
    return { comparison, back, label: makeLabeler(map), restored: back.replace(/\[[A-Z_]+_\d+\]/g, (p) => map.originals[p] ?? p) }
  }, [])
}

function Pieces({ pieces, side }: { pieces: ComparePiece[]; side: 'typed' | 'sent' }) {
  return (
    <>
      {pieces.map((piece, index) => {
        if (piece.kind === 'text') return <span key={index}>{piece.text}</span>
        if (piece.kind === 'kept') return <mark key={index} className="hl is-kept">{piece.text}</mark>
        const name = piece.label.toLowerCase()
        return side === 'typed' ? (
          <mark key={index} className="hl">
            {piece.text}
            <span className="sr-only"> (hidden: {name})</span>
          </mark>
        ) : (
          <span key={index} className="tag">
            <span aria-hidden="true">{piece.label}</span>
            <span className="sr-only">hidden: {name}</span>
          </span>
        )
      })}
    </>
  )
}

const STEPS = [
  {
    icon: <EyeOffIcon size={22} />,
    where: 'laptop' as const,
    chip: 'Stays on this laptop',
    title: 'Hidden on your laptop.',
    text: 'Gemini Nano in Chrome finds names, health details, pay and ID numbers, and swaps each one for a label like NAME 1. Fixed rules and a name model check again. You review every label.',
    image: { src: '/landing/hidden-on-device.gif', alt: 'Animation: a note on the left, and the same note on the right with every name and phone number blacked out.' },
  },
  {
    icon: <WriteIcon size={22} />,
    where: 'cloud' as const,
    chip: 'Sent to the cloud',
    title: 'Gemini writes the draft.',
    text: 'Only the hidden text goes to Gemini in the cloud, and only after you approve it. A send guard refuses to send if a known detail is still visible.',
    image: { src: '/landing/four-checks.gif', alt: 'Animation: four checks in a row. Three run on your device, then Gemini drafts in the cloud.' },
  },
  {
    icon: <DocumentIcon size={22} />,
    where: 'laptop' as const,
    chip: 'Stays on this laptop',
    title: 'Names come back on your laptop.',
    text: 'Cloak puts the real names back into the draft on this laptop. The list of labels and names stays in memory and is never sent.',
    image: null,
  },
]

const PRIVACY = [
  {
    title: 'Hidden on your device',
    text: 'Names, health details, pay and IDs are hidden on this laptop before anything is sent.',
  },
  {
    title: 'You review every draft',
    text: 'You check every hidden detail before sending, approve what goes to the cloud, and read the draft before you use it.',
  },
  {
    title: 'Medical details withheld from HR drafts',
    text: 'Health details show as [withheld] in every draft and can’t be shown to the AI. A manager email gets only the work restrictions you approve.',
  },
  {
    title: 'Camera is best effort, with a review step',
    text: 'Photos and PDFs are read on this laptop. Reading isn’t perfect, so every page is rechecked, unclear pages are flagged, and you review before drafting.',
  },
]

export function LandingPage() {
  const sample = useSample()
  // Text sweeps in from left to right the first time it scrolls into view (headlines and the testimonial). Text is
  // only hidden once this has armed it, so without JavaScript or with reduced motion it is simply there.
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const page = root.current
    if (!page || typeof IntersectionObserver === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const targets = [...page.querySelectorAll<HTMLElement>('[data-sweep]')].filter((el) => el.getBoundingClientRect().top > innerHeight)
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          entry.target.classList.add('is-in')
          observer.unobserve(entry.target)
        }
      },
      // Start just before the text comes up from the bottom of the screen, so it is in before you reach it.
      { threshold: 0, rootMargin: '0px 0px 10% 0px' },
    )
    // Once a sweep is done, drop the mask, so the text is never left part-hidden.
    const done = (event: TransitionEvent) => {
      const el = event.target as HTMLElement
      if (el.classList.contains('is-in') && event.propertyName === 'opacity') el.classList.remove('is-armed', 'is-in')
    }
    for (const el of targets) {
      el.classList.add('is-armed')
      el.addEventListener('transitionend', done)
      observer.observe(el)
    }
    return () => observer.disconnect()
  }, [])

  // The results table: armed (bars at zero) once JavaScript runs, then grown when it scrolls into view. Reduced motion
  // or no observer: it simply shows the numbers.
  const results = useRef<HTMLDivElement>(null)
  const [resultsState, setResultsState] = useState<'still' | 'armed' | 'grown'>('still')
  useEffect(() => {
    const target = results.current
    if (!target || typeof IntersectionObserver === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let frame = 0
    // Bars at zero first, then grown a frame later, so they animate even when the table is already on screen.
    setResultsState('armed')
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return
        observer.disconnect()
        frame = requestAnimationFrame(() => (frame = requestAnimationFrame(() => setResultsState('grown'))))
      },
      { threshold: 0.35 },
    )
    observer.observe(target)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [])

  // The top bar stays on screen; once the page has scrolled it gets a hairline so it reads as above the content.
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // The sticky Try-it button (phones only) shows once the hero's own buttons have scrolled out of view.
  const heroActions = useRef<HTMLDivElement>(null)
  const [heroVisible, setHeroVisible] = useState(true)
  useEffect(() => {
    const target = heroActions.current
    if (!target || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setHeroVisible(entry?.isIntersecting ?? false))
    observer.observe(target)
    return () => observer.disconnect()
  }, [])
  const faq = FAQ.filter((item): item is { question: string; answer: string } => item.answer !== null)

  return (
    <div className="cloak-app landing" ref={root}>
      <a className="l-skip" href="#main">
        Skip to content
      </a>
      <header className={`l-topbar${scrolled ? ' is-scrolled' : ''}`} id="top">
        <div className="l-wrap l-nav">
          <a className="l-brand" href="/" aria-label="Cloak home">
            <img src={logo} alt="" width={40} height={40} />
            <span>Cloak</span>
          </a>
          <nav aria-label="Sections" className="l-links">
            <a href="#how">How it works</a>
            <a href="#results">Results</a>
            <a href="#privacy">Privacy</a>
            <a href="#faq">FAQ</a>
          </nav>
          <a className="btn btn-primary l-nav-cta" href={APP_URL}>
            Try it live
          </a>
        </div>
      </header>

      <main id="main">
        <section className="l-wrap l-hero" aria-labelledby="hero-title">
          <Headline as="h1" id="hero-title" first="Private notes in." second="Finished drafts out." />
          <p className="l-lead">Cloak hides names on your laptop, lets Gemini write the draft, then puts the names back.</p>
          <div className="l-actions" ref={heroActions}>
            <TryButton />
            <a className="btn btn-quiet l-btn" href="#demo">
              Watch the demo
            </a>
          </div>
          <p className="l-trust">Free · No sign-up · Names never leave your device</p>
        </section>

        <section className="l-wrap l-demo" id="demo" aria-label="Demo video">
          <div className="l-video">
            {VIDEO_ID ? (
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${VIDEO_ID}`}
                title="Cloak demo video"
                loading="lazy"
                allow="encrypted-media; picture-in-picture"
                allowFullScreen
              />
            ) : (
              <video controls preload="none" playsInline poster="/landing/teaser-poster.jpg" width={1200} height={800}>
                <source src="/landing/teaser.mp4" type="video/mp4" />
                <a href="/landing/teaser.mp4">Download the teaser video</a>
              </video>
            )}
          </div>
          {!VIDEO_ID && <p className="l-note l-video-note">{TEASER_NOTE}</p>}
        </section>

        <section className="l-wrap l-section" id="how" aria-labelledby="how-title">
          <Headline id="how-title" first="You paste." second="Cloak gets it done." />
          <ol className="l-steps">
            {STEPS.map((step, index) => (
              <li key={step.title} className={`l-step${index % 2 === 1 ? ' is-flip' : ''}`}>
                <div className="l-step-text">
                  <p className="l-step-num">
                    <span className="l-step-icon" aria-hidden="true">
                      {step.icon}
                    </span>
                    Step {index + 1} of 3
                  </p>
                  <h3 className="l-h3">{step.title}</h3>
                  <p>{step.text}</p>
                  <WhereChip where={step.where}>{step.chip}</WhereChip>
                </div>
                <div className="l-step-media">
                  {step.image ? (
                    <img src={step.image.src} alt={step.image.alt} width={1200} height={800} loading="lazy" decoding="async" />
                  ) : (
                    <div className="l-restore">
                      <section className="panel is-sent">
                        <div className="panel-head">
                          <p className="panel-title">What the cloud wrote back</p>
                          <WhereChip where="cloud">Came back from the cloud</WhereChip>
                        </div>
                        <p className="panel-text">
                          {sample.back.split(/(\[[A-Z_]+_\d+\])/).map((part, i) =>
                            i % 2 === 1 ? (
                              <span key={i} className="tag">
                                {sample.label(part)}
                              </span>
                            ) : (
                              <span key={i}>{part}</span>
                            ),
                          )}
                        </p>
                      </section>
                      <section className="panel">
                        <div className="panel-head">
                          <p className="panel-title">Your draft</p>
                          <WhereChip where="laptop">Stays on this laptop</WhereChip>
                        </div>
                        <p className="panel-text">
                          {sample.restored.split(new RegExp(`(${SAMPLE.people.join('|')})`)).map((part, i) =>
                            SAMPLE.people.includes(part) ? (
                              <mark key={i} className="hl">
                                {part}
                              </mark>
                            ) : (
                              <span key={i}>{part}</span>
                            ),
                          )}
                        </p>
                      </section>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="l-wrap l-section" aria-labelledby="compare-title">
          <Headline id="compare-title" first="Never paste a name into AI again." />
          <div className="l-stage">
            <div className="compare">
              <section className="panel is-typed" aria-labelledby="l-typed">
                <div className="panel-head">
                  <h3 id="l-typed" className="panel-title">
                    What you typed
                  </h3>
                  <WhereChip where="laptop">Stayed on this laptop</WhereChip>
                </div>
                <p className="panel-text">
                  <Pieces pieces={sample.comparison.typed} side="typed" />
                </p>
              </section>
              <div className="seam">
                <div className="seam-core">
                  <span className="seam-badge" aria-hidden="true">
                    <LockIcon size={24} />
                  </span>
                  <p className="seam-text">
                    <span className="only-wide">Only the right side was sent.</span>
                    <span className="only-narrow">Only the box below was sent.</span>
                  </p>
                </div>
              </div>
              <section className="panel is-sent" aria-labelledby="l-sent">
                <div className="panel-head">
                  <h3 id="l-sent" className="panel-title">
                    What the cloud saw
                  </h3>
                  <WhereChip where="cloud">Sent to the cloud</WhereChip>
                </div>
                <p className="panel-text">
                  <Pieces pieces={sample.comparison.sent} side="sent" />
                </p>
              </section>
            </div>
          </div>
          <p className="l-note">A fictional note. Hidden with Cloak’s own code, as in the app.</p>
        </section>

        <section className="l-wrap l-section" id="results" aria-labelledby="results-title">
          <Headline id="results-title" first="Measured." second="Not guessed." />
          <p className="l-sub">
            Share of planted private details hidden, on {RESULTS.set}: {RESULTS.notes} fake notes, {RESULTS.details} details.
          </p>
          <div className={`l-card l-results is-${resultsState}`} ref={results}>
            <table>
              <caption className="sr-only">Results on {RESULTS.set}</caption>
              <thead>
                <tr>
                  <th scope="col">Method</th>
                  <th scope="col">Hidden</th>
                </tr>
              </thead>
              <tbody>
                {RESULTS.rows.map((row, index) => (
                  <tr key={row.method} className={row.method === 'Full Cloak' ? 'is-best' : undefined}>
                    <th scope="row">
                      {row.method}
                      <span className="l-row-detail">{row.detail}</span>
                    </th>
                    <td>
                      <div className="l-meter">
                        <span className="l-track" aria-hidden="true">
                          <span
                            className="l-bar"
                            style={{ width: resultsState === 'armed' ? '0%' : row.rate, transitionDelay: `${index * ROW_DELAY_MS}ms` }}
                          />
                        </span>
                        <span className="l-rate">
                          {resultsState === 'still' ? row.rate : <CountUp rate={row.rate} run={resultsState === 'grown'} delay={index * ROW_DELAY_MS} />}
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="l-note">
              Set B was held out; the guard was tuned on Set A. Gemini Nano in Chrome, measured {RESULTS.measured}.{' '}
              <a href={RESULTS_URL}>Full results</a>
            </p>
          </div>
          <p className="l-honest">
            Both sets come from the same generator and real notes are messier, so 99.0% is a best case.{' '}
            <a href={KNOWN_LIMITS_URL}>Read the known limits</a>.
          </p>

          {CAMERA_TEST.length > 0 && (
            <div className="l-card l-camera">
              <table>
                <caption>Reached the cloud</caption>
                <tbody>
                  {CAMERA_TEST.map((row) => (
                    <tr key={row.label}>
                      <th scope="row">{row.label}</th>
                      <td>
                        {row.reached} of {row.total}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="l-note">5 photos Cloak had never seen. Best effort, with a review step.</p>
            </div>
          )}
        </section>

        <section className="l-wrap l-section" aria-label="What a tester said">
          <figure className="l-card l-quote">
            <blockquote>
              <p data-sweep="">“{TESTIMONIAL.quote}”</p>
            </blockquote>
            <figcaption data-sweep="" className="l-sweep-late">
              <strong>{TESTIMONIAL.name}</strong>
              {TESTIMONIAL.roles.map((role) => (
                <span key={role}>{role}</span>
              ))}
              <span className="l-note">{TESTIMONIAL.caption}</span>
            </figcaption>
          </figure>
        </section>

        <section className="l-wrap l-section" id="privacy" aria-labelledby="privacy-title">
          <Headline id="privacy-title" first="You stay in control." />
          <ul className="l-grid">
            {PRIVACY.map((card) => (
              <li key={card.title} className="l-card">
                <span className="l-check" aria-hidden="true">
                  <CheckIcon size={18} />
                </span>
                <h3 className="l-h3">{card.title}</h3>
                <p>{card.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="l-wrap l-section" id="try" aria-labelledby="try-title">
          <Headline id="try-title" first="Try it." second="In 2 minutes." />
          <div className="l-card l-try">
            <ol className="l-try-steps">
              <li>
                Open <a href={APP_URL}>Cloak</a> in desktop Chrome. Other browsers work too, with basic checks.
              </li>
              <li>Paste a note or press “Try a sample case”. Or choose “Scan a document” and upload one of the test PDFs.</li>
              <li>Check the hidden details, then write the draft. Demo mode sends nothing; Real AI uses Gemini.</li>
            </ol>
            <div className="l-download">
              <a className="btn btn-quiet l-btn" href={TEST_PDFS.href} download>
                <DownloadIcon size={18} />
                Download {TEST_PDFS.count} test PDFs (zip)
              </a>
              <p className="l-note">
                Fictional documents only. Locked files use the password <strong>{TEST_PDFS.password}</strong>.
              </p>
            </div>
          </div>
        </section>

        <section className="l-wrap l-section" id="faq" aria-labelledby="faq-title">
          <Headline id="faq-title" first="Questions," second="answered." />
          <div className="l-faq">
            {faq.map((item) => (
              <details key={item.question} className="l-card">
                <summary>{item.question}</summary>
                <p>{item.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="l-wrap l-section" id="built" aria-labelledby="built-title">
          <Headline id="built-title" first="Built with Firebase." second="On device and in the cloud." />
          <div className="l-built">
            {BUILT_WITH.map((group) => (
              <div key={group.group} className="l-card">
                <h3 className="l-h3">{group.group}</h3>
                <ul>
                  {group.items.map((item) => (
                    <li key={item.name}>
                      <strong>{item.name}</strong>
                      <span>{item.does}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="l-sub">Each step shows where it ran (on-device or cloud), so you can check it yourself.</p>
          <p className="l-note">Stack: Vite + React + TypeScript.</p>
        </section>

        <section className="l-wrap l-end" aria-label="Try Cloak">
          <TryButton />
        </section>
      </main>

      <footer className="l-wrap l-footer">
        <span>
          Built by {BUILDERS.join(' and ')}
        </span>
        <a href={GITHUB_URL}>GitHub</a>
        {DEVPOST_URL && <a href={DEVPOST_URL}>Devpost</a>}
        <span>Built for #BuildHybridAI 2026</span>
      </footer>

      <div className={`l-sticky${heroVisible ? '' : ' is-on'}`} aria-hidden={heroVisible}>
        <TryButton />
      </div>
    </div>
  )
}
