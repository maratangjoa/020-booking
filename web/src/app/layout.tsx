import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import './globals.css'

const pretendard = localFont({
  src: '../../node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2',
  weight: '45 920',
  display: 'swap',
  variable: '--font-pretendard',
})

export const metadata: Metadata = {
  title: { default: 'O2O Travel (가칭) · 숙소·항공·기차 예약', template: '%s · O2O Travel' },
  description: '숙소, 항공권, 기차, 숙소+항공을 세금 포함 총액으로 비교하고 예약하는 여행 플랫폼 포트폴리오',
}

export const viewport: Viewport = { themeColor: '#ffffff', width: 'device-width', initialScale: 1 }

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ko" className={pretendard.variable} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  )
}
