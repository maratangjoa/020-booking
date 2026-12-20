import type { Metadata } from 'next'
import { Nanum_Myeongjo, Noto_Sans_KR } from 'next/font/google'
import { HomePage } from '@/components/home/HomePage'
import styles from './b.module.css'

const serif = Nanum_Myeongjo({ weight: ['700', '800'], preload: false, display: 'swap', variable: '--font-b-serif' })
const sans = Noto_Sans_KR({ preload: false, display: 'swap', variable: '--font-b-sans' })

export const metadata: Metadata = { title: 'B · Horizon — O2O Travel (가칭)' }

export default function DirectionB() {
  return (
    <HomePage styles={styles} fontClass={`${serif.variable} ${sans.variable}`}
      heroImage={{ src: 'https://picsum.photos/id/176/1920/1080', alt: '하늘과 맞닿은 바다 수평선' }}
      eyebrow="이번 겨울, 어디로 떠나세요?"
      title="수평선 너머의 다음 여행"
      lede="숙소와 항공권을 한 번에. 보이는 가격이 결제하는 가격이에요." />
  )
}
