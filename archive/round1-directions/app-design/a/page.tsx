import type { Metadata } from 'next'
import { Gothic_A1, Space_Mono } from 'next/font/google'
import { HomePage } from '@/components/home/HomePage'
import styles from './a.module.css'

const sans = Gothic_A1({ weight: ['400', '600', '800'], preload: false, display: 'swap', variable: '--font-a-sans' })
const mono = Space_Mono({ weight: ['400', '700'], subsets: ['latin'], display: 'swap', variable: '--font-a-mono' })

export const metadata: Metadata = { title: 'A · Boarding — O2O Travel (가칭)' }

export default function DirectionA() {
  return (
    <HomePage styles={styles} fontClass={`${sans.variable} ${mono.variable}`} summary="route"
      eyebrow="BOARDING · 숙소 · 항공 · 숙소+항공"
      title="떠날 곳만 정하세요. 나머지는 한 장에."
      lede="출발지부터 객실까지, 탑승권처럼 한눈에 확인하고 바로 검색해요." />
  )
}
