import ui from '../ui/ui.module.css'
import s from './results.module.css'

export function ResultsSkeleton() {
  return (
    <div className={ui.page} aria-busy="true" aria-label="검색 결과를 불러오는 중">
      <div className={`${ui.skeleton}`} style={{ height: 56, marginTop: 12 }} />
      <div className={s.list}>
        {[0, 1, 2, 3].map((i) => <div key={i} className={`${ui.skeleton} ${s.skelRow}`} />)}
      </div>
    </div>
  )
}
