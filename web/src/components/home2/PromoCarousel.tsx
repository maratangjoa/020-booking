'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useRef, useState, type FocusEvent, type PointerEvent } from 'react'
import type { Promo } from '@/mocks/content'
import { Icon } from '../ui/Icon'
import s from './home.module.css'

const AUTOPLAY_MS = 5000

/** Event banners: swipe or arrow through; auto-advances only while nobody is reading or touching it. */
export function PromoCarousel({ promos }: { promos: readonly Promo[] }) {
  const track = useRef<HTMLUListElement>(null)
  const [idx, setIdx] = useState(0)
  const [isPaused, setIsPaused] = useState(false) // hover, focus or touch: someone is reading
  const [isStopped, setIsStopped] = useState(false) // the user pressed pause (WCAG 2.2.2)

  const go = (next: number) => {
    const el = track.current
    const slide = el?.children[0] as HTMLElement | undefined
    if (!el || !slide) return
    const target = (next + promos.length) % promos.length
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({ left: target * (slide.offsetWidth + 12), behavior: reduce ? 'auto' : 'smooth' })
  }

  const onScroll = () => {
    const el = track.current
    const slide = el?.children[0] as HTMLElement | undefined
    if (el && slide) setIdx(Math.round(el.scrollLeft / (slide.offsetWidth + 12)))
  }

  // Restarts on every slide change so each banner gets the full 5 s; go() only reads the ref and length.
  useEffect(() => {
    if (promos.length < 2 || isPaused || isStopped || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = window.setInterval(() => { if (!document.hidden) go(idx + 1) }, AUTOPLAY_MS)
    return () => window.clearInterval(t)
  }, [idx, isPaused, isStopped, promos.length]) // eslint-disable-line react-hooks/exhaustive-deps

  // Touch has no mouseleave: resume when the finger lifts. Focus moving between children is still "inside".
  const resumeAfterTouch = (e: PointerEvent) => { if (e.pointerType !== 'mouse') setIsPaused(false) }
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsPaused(false)
  }

  if (promos.length === 0) return null

  return (
    <div className={s.carousel} role="region" aria-roledescription="carousel" aria-label="이벤트 배너"
      onMouseEnter={() => setIsPaused(true)} onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)} onBlurCapture={onBlur}
      onPointerDown={() => setIsPaused(true)} onPointerUp={resumeAfterTouch} onPointerCancel={resumeAfterTouch}>
      <ul ref={track} className={s.banners} onScroll={onScroll}>
        {promos.map((p, i) => (
          <li key={p.id} aria-roledescription="slide" aria-label={`${i + 1} / ${promos.length}`}>
            <Link href={p.href} className={s.banner} data-tone={p.tone}>
              <Image src={p.image} alt="" fill sizes="(min-width: 1080px) 1040px, 100vw" priority={i === 0} />
              <span className={s.bannerText}>
                <span className={s.bannerEyebrow}>{p.eyebrow}</span>
                <span className={s.bannerTitle}>{p.title}</span>
                <span className={s.bannerDesc}>{p.description}</span>
                <span className={s.bannerMeta}>{p.period}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div className={s.carouselBar}>
        <span className={s.counter} aria-live={isStopped ? 'polite' : 'off'}><b>{idx + 1}</b> / {promos.length}</span>
        <button type="button" className={s.pause} onClick={() => setIsStopped((v) => !v)} aria-label={isStopped ? '자동 넘김 재생' : '자동 넘김 일시정지'}>
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" fill="currentColor">
            {isStopped ? <path d="M3 1.5v9l7.5-4.5z" /> : <path d="M2.5 1.5h2.5v9H2.5zM7 1.5h2.5v9H7z" />}
          </svg>
        </button>
      </div>
      <button type="button" className={`${s.arrow} ${s.arrowPrev}`} onClick={() => go(idx - 1)} aria-label="이전 배너"><Icon name="back" size={18} /></button>
      <button type="button" className={`${s.arrow} ${s.arrowNext}`} onClick={() => go(idx + 1)} aria-label="다음 배너"><Icon name="chevron" size={18} /></button>
    </div>
  )
}
