import Link from 'next/link'
import ui from '@/components/ui/ui.module.css'

export default function NotFound() {
  return (
    <div className={`${ui.page} ${ui.empty}`} style={{ minHeight: '60vh' }}>
      <p className={ui.title}>페이지를 찾을 수 없어요</p>
      <p className={ui.sub}>주소가 바뀌었거나 없어진 페이지예요.</p>
      <Link href="/" className={`${ui.btn} ${ui.primary}`}>홈으로 가기</Link>
    </div>
  )
}
