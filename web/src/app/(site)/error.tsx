'use client'

import Link from 'next/link'
import ui from '@/components/ui/ui.module.css'

/** A page whose data could not load (e.g. the api is down). retry() re-fetches the server content. The cause stays in the server log. */
export default function SiteError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <div className={`${ui.page} ${ui.empty}`} style={{ minHeight: '60vh' }} role="alert">
      <p className={ui.title}>잠시 정보를 불러오지 못했어요</p>
      <p className={ui.sub}>연결이 원활하지 않아요. 잠시 후 다시 시도해 주세요.</p>
      <div className={ui.cluster}>
        <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={() => retry()}>다시 시도</button>
        <Link href="/" className={`${ui.btn} ${ui.secondary}`}>홈으로 가기</Link>
      </div>
    </div>
  )
}
