import { STATUS } from '@/lib/booking/status'
import type { BookingStatus } from '@/lib/booking/types'
import ui from '../ui/ui.module.css'

export function StatusBadge({ status }: { status: BookingStatus }) {
  const s = STATUS[status]
  return <span className={ui.badge} data-tone={s.tone === 'neutral' ? undefined : s.tone}>{s.label}</span>
}
