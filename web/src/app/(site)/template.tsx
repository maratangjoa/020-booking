import s from '@/components/layout/layout.module.css'

// template re-mounts on every navigation, so each page gets the same gentle rise-in.
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className={s.pageEnter}>{children}</div>
}
