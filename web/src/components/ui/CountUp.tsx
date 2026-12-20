'use client'

import { useEffect, useRef, useState } from 'react'

type Props = { value: number; suffix?: string; durationMs?: number; className?: string }

/** Animates to a new number; screen readers get the final value only. */
export function CountUp({ value, suffix = '원', durationMs = 600, className }: Props) {
  const [shown, setShown] = useState(value)
  const from = useRef(value)

  useEffect(() => {
    const start = from.current
    if (start === value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      from.current = value
      const id = requestAnimationFrame(() => setShown(value))
      return () => cancelAnimationFrame(id)
    }
    let raf = 0
    const t0 = performance.now()
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / durationMs)
      const eased = 1 - (1 - p) ** 3
      setShown(Math.round(start + (value - start) * eased))
      if (p < 1) raf = requestAnimationFrame(tick)
      else from.current = value
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, durationMs])

  return (
    <span className={className}>
      <span aria-hidden="true">{shown.toLocaleString('ko-KR')}{suffix}</span>
      <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)' }}>{value.toLocaleString('ko-KR')}{suffix}</span>
    </span>
  )
}
