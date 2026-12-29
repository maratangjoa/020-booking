import { Suspense } from 'react'
import { SessionBootstrap } from '@/components/auth/SessionBootstrap'
import { AppBanner } from '@/components/layout/AppBanner'
import { AppHeader } from '@/components/layout/AppHeader'
import { BottomNav } from '@/components/layout/BottomNav'
import { Footer } from '@/components/layout/Footer'
import { Splash } from '@/components/layout/Splash'
import { Toaster } from '@/components/ui/toast'
import s from '@/components/layout/layout.module.css'

export default function SiteLayout({ children }: LayoutProps<'/'>) {
  return (
    <div className={s.shell}>
      <Splash />
      {/* Hide a dismissed app banner before first paint. */}
      <script dangerouslySetInnerHTML={{ __html: "try{if(localStorage.getItem('o2o.appbanner.off'))document.documentElement.dataset.appbannerOff='1'}catch(e){}" }} />
      <AppBanner />
      <a href="#main" className="skip-link">본문으로 건너뛰기</a>
      {/* Header and tab bar read the URL path, which is runtime data on dynamic routes. */}
      <Suspense fallback={<div className={`${s.header} ${s.headerFallback}`} aria-hidden="true" />}><AppHeader /></Suspense>
      <main id="main" className={s.main}>{children}</main>
      <Footer />
      <Suspense><BottomNav /></Suspense>
      <Toaster />
      {/* Reads the URL path, so it sits behind Suspense like the header. */}
      <Suspense><SessionBootstrap /></Suspense>
    </div>
  )
}
