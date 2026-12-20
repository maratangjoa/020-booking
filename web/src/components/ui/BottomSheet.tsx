'use client'

import { useEffect, useId, useRef, type ReactNode } from 'react'
import { Icon } from './Icon'
import ui from './ui.module.css'

type Props = { open: boolean; title: string; onClose: () => void; children: ReactNode }

/** Native <dialog>: focus trap, Escape and inert background come from the browser. */
export function BottomSheet({ open, title, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog ref={ref} className={ui.sheet} aria-labelledby={titleId} onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className={ui.sheetHandle} aria-hidden="true" />
      <div className={ui.sheetHead}>
        <h2 className={ui.sectionTitle} id={titleId}>{title}</h2>
        <button type="button" className={ui.iconBtn} aria-label="닫기" onClick={onClose}><Icon name="close" /></button>
      </div>
      <div className={ui.sheetBody}>{open && children}</div>
    </dialog>
  )
}
