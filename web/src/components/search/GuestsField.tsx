'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { messages } from '@/i18n/ko'
import type { Guests, TripType } from '@/lib/search/types'
import { LIMITS } from '@/lib/search/types'

const t = messages.search
type CountKey = keyof Guests

type Props = {
  type: TripType
  guests: Guests
  error?: string
  errorId: string
  cx: (key: string) => string
  buttonRef: (el: HTMLElement | null) => void
  onChange: (guests: Guests) => void
}

const ROWS: Record<TripType, readonly CountKey[]> = {
  stay: ['rooms', 'adults', 'children'],
  flight: ['adults', 'children', 'infants'],
  train: ['adults', 'children'],
  package: ['adults', 'children', 'infants'],
}
const HINTS: Partial<Record<CountKey, string>> = { adults: t.adultsHint, children: t.childrenHint, infants: t.infantsHint }
const MIN: Record<CountKey, number> = { rooms: 1, adults: 1, children: 0, infants: 0 }

function summary(type: TripType, g: Guests): string {
  const people = `${t.adults} ${g.adults}${g.children ? ` · ${t.children} ${g.children}` : ''}`
  if (type === 'stay') return `${t.rooms} ${g.rooms} · ${people}`
  return `${people}${g.infants ? ` · ${t.infants} ${g.infants}` : ''}`
}

/** Disclosure button + stepper panel; Escape or a click outside closes it and returns focus. */
export function GuestsField({ type, guests, error, errorId, cx, buttonRef, onChange }: Props) {
  const [isOpen, setIsOpen] = useState(false)
  const panelId = useId()
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!isOpen) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== 'Escape') return
      if (e instanceof PointerEvent && root.current?.contains(e.target as Node)) return
      setIsOpen(false)
      if (e instanceof KeyboardEvent) button.current?.focus()
    }
    document.addEventListener('keydown', close)
    document.addEventListener('pointerdown', close)
    return () => {
      document.removeEventListener('keydown', close)
      document.removeEventListener('pointerdown', close)
    }
  }, [isOpen])

  const max = (key: CountKey) => (key === 'rooms' ? LIMITS.maxRooms : LIMITS.maxPassengers)
  const step = (key: CountKey, delta: number) => onChange({ ...guests, [key]: guests[key] + delta })

  return (
    <div className={cx('field')} data-field="guests" data-invalid={Boolean(error)} ref={root}>
      <span className={cx('label')} id={`${panelId}-label`}>{t.guests[type]}</span>
      <button
        type="button"
        className={cx('guestsButton')}
        aria-expanded={isOpen}
        aria-controls={panelId}
        aria-labelledby={`${panelId}-label ${panelId}-value`}
        aria-describedby={error ? errorId : undefined}
        ref={(el) => { button.current = el; buttonRef(el) }}
        onClick={() => setIsOpen((o) => !o)}
      >
        <span id={`${panelId}-value`}>{summary(type, guests)}</span>
      </button>
      {error && <p className={cx('error')} id={errorId}>{error}</p>}
      <div className={cx('popover')} id={panelId} hidden={!isOpen} role="group" aria-label={t.guests[type]}>
        {ROWS[type].map((key) => (
          <div className={cx('stepperRow')} key={key}>
            <span className={cx('stepperLabel')}>
              {t[key]}
              {HINTS[key] && <small className={cx('stepperHint')}>{HINTS[key]}</small>}
            </span>
            <span className={cx('stepperControls')}>
              <button type="button" className={cx('stepperBtn')} aria-label={t.decrease(t[key])}
                disabled={guests[key] <= MIN[key]} onClick={() => step(key, -1)}>−</button>
              <output className={cx('stepperValue')} aria-live="polite">{guests[key]}</output>
              <button type="button" className={cx('stepperBtn')} aria-label={t.increase(t[key])}
                disabled={guests[key] >= max(key)} onClick={() => step(key, 1)}>+</button>
            </span>
          </div>
        ))}
        <button type="button" className={cx('popoverDone')} onClick={() => { setIsOpen(false); button.current?.focus() }}>
          {t.done}
        </button>
      </div>
    </div>
  )
}
