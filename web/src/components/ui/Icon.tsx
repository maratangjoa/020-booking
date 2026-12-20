// Simple stroke icons drawn for this project (24px grid).
const PATHS = {
  home: ['M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],
  search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M16.5 16.5 21 21'],
  ticket: ['M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4z', 'M14 6v12'],
  gift: ['M3 8h18v5H3z', 'M5 13h14v8H5z', 'M12 8v13', 'M12 8C10 4 6 4 6 6.5S12 8 12 8zm0 0c2-4 6-4 6-1.5S12 8 12 8z'],
  user: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21c1.5-4 5-6 8-6s6.5 2 8 6'],
  heart: ['M12 20s-7-4.4-9-9a4.6 4.6 0 0 1 9-2.6A4.6 4.6 0 0 1 21 11c-2 4.6-9 9-9 9z'],
  back: ['M15 5l-7 7 7 7'],
  chevron: ['M9 5l7 7-7 7'],
  close: ['M6 6l12 12M18 6 6 18'],
  check: ['M5 12.5l4.5 4.5L19 7'],
  flight: ['M3 13.5 21 6l-6.5 15-2.8-6.2z', 'M11.7 14.8 21 6'],
  train: ['M8 3h8a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z', 'M5 10h14', 'M9 14h.01M15 14h.01', 'M8 21l2-4M16 21l-2-4'],
  stay: ['M3 19V6', 'M3 14h18v5', 'M21 19v-3a3 3 0 0 0-3-3h-8v1', 'M6.5 12a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z'],
  package: ['M5 8h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z', 'M9 8V6a3 3 0 0 1 6 0v2'],
  swap: ['M7 4 3 8l4 4', 'M3 8h14', 'M17 20l4-4-4-4', 'M21 16H7'],
  pin: ['M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z', 'M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'],
  bell: ['M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z', 'M10 21h4'],
  info: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 11v5M12 8h.01'],
} as const

export type IconName = keyof typeof PATHS | 'star'

type Props = { name: IconName; size?: number; className?: string; filled?: boolean }

export function Icon({ name, size = 24, className, filled = false }: Props) {
  if (name === 'star') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
        <path d="m12 3 2.7 5.6 6.3.8-4.6 4.3 1.2 6.3L12 16.9 6.4 20l1.2-6.3L3 9.4l6.3-.8z" />
      </svg>
    )
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={className}
      fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
      {PATHS[name].map((d) => <path key={d} d={d} />)}
    </svg>
  )
}
