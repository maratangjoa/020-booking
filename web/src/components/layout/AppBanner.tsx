'use client'

import { Icon } from '../ui/Icon'
import { toast } from '../ui/toast'
import { BrandMark } from './BrandMark'
import s from './layout.module.css'

// Same key as the pre-paint script in (site)/layout.tsx; the home page decides visibility via CSS :has().
const KEY = 'o2o.appbanner.off'

/** Top app-install strip, as large travel OTAs show on their mobile web home. */
export function AppBanner() {
  const dismiss = () => {
    try { localStorage.setItem(KEY, '1') } catch { /* storage off: hide for this page only */ }
    document.documentElement.dataset.appbannerOff = '1'
  }
  return (
    <aside className={s.appBanner} aria-label="앱 설치 안내">
      <button type="button" className={s.appClose} onClick={dismiss} aria-label="앱 설치 안내 닫기"><Icon name="close" size={16} /></button>
      <BrandMark size={34} />
      <span className={s.appText}><b>O2O Travel 앱</b><span>앱에서 첫 예약하면 쿠폰을 하나 더 드려요 (예시)</span></span>
      <button type="button" className={s.appCta} onClick={() => toast('포트폴리오 데모라 실제 앱은 아직 없어요')}>앱 설치</button>
    </aside>
  )
}
