import Link from 'next/link'
import ui from '../ui/ui.module.css'

type Chip = { label: string; key: string; value: string; exclusive?: boolean }

/** Filter/sort state lives in the URL so it survives back/forward and sharing (IA 4.2). */
export function FilterChips({ base, params, chips, label }: { base: string; params: URLSearchParams; chips: Chip[]; label: string }) {
  const hrefFor = (c: Chip) => {
    const next = new URLSearchParams(params)
    next.delete('page') // a new filter or sort starts again from the first page
    const isOn = params.get(c.key) === c.value
    if (isOn && !c.exclusive) next.delete(c.key)
    else next.set(c.key, c.value)
    return `${base}?${next.toString()}`
  }
  return (
    <div className={ui.chipScroller} role="group" aria-label={label}>
      {chips.map((c) => (
        <Link key={`${c.key}-${c.value}`} href={hrefFor(c)} scroll={false} replace className={ui.chip}
          aria-pressed={params.get(c.key) === c.value || (c.exclusive && !params.get(c.key) && c.value === 'recommended')}>
          {c.label}
        </Link>
      ))}
    </div>
  )
}
