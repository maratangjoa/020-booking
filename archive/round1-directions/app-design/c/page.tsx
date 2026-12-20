import type { Metadata } from 'next'
import { IBM_Plex_Mono, IBM_Plex_Sans_KR } from 'next/font/google'
import { HomePage } from '@/components/home/HomePage'
import styles from './c.module.css'

const sans = IBM_Plex_Sans_KR({ weight: ['400', '600', '700'], preload: false, display: 'swap', variable: '--font-c-sans' })
const mono = IBM_Plex_Mono({ weight: ['400', '600'], subsets: ['latin'], display: 'swap', variable: '--font-c-mono' })

export const metadata: Metadata = { title: 'C · Ledger — O2O Travel (가칭)' }

export default function DirectionC() {
  return (
    <HomePage styles={styles} fontClass={`${sans.variable} ${mono.variable}`} summary="sentence"
      eyebrow="No. 01 — 숙소 / 항공 / 숙소+항공"
      title="여행을, 명세서처럼 투명하게."
      lede="세금과 수수료까지 더한 최종가만 보여 드려요. 검색 조건은 문장으로 다시 읽어 드려요." />
  )
}
