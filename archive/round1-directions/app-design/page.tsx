import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = { title: '디자인 방향 비교 · Round 1' }

const DIRECTIONS = [
  { slug: 'a', name: 'A · Boarding', idea: '검색 카드를 탑승권으로. 노선 코드와 점선 절취선으로 “어디서 어디로”를 가장 먼저 보여줘요.', serves: '검색 시작률 · 항공/패키지 이해도', tradeoff: '숙소만 찾는 사람에게는 항공 은유가 조금 과할 수 있어요.' },
  { slug: 'b', name: 'B · Horizon', idea: '여행지 사진이 화면을 채우고, 반투명 카드가 수평선 위에 떠 있어요. 설렘으로 검색을 유도해요.', serves: '감성 · 브랜드 첫인상', tradeoff: '사진 품질에 크게 의존하고, 사진 위 글자 대비를 계속 관리해야 해요.' },
  { slug: 'c', name: 'C · Ledger', idea: '잡지·명세서 같은 그리드. 가격과 조건을 숫자와 문장으로 투명하게 보여줘요.', serves: '신뢰 · 가격 투명성(세금 포함 최종가)', tradeoff: '차분한 대신 화려함은 덜해서 프로모션 존재감이 약할 수 있어요.' },
] as const

export default function DesignBoard() {
  return (
    <main style={{ padding: '32px clamp(16px, 4vw, 48px) 64px', fontFamily: 'system-ui, sans-serif', background: '#ecebe7', minHeight: '100dvh' }}>
      <h1 style={{ fontSize: 28, letterSpacing: '-0.02em' }}>메인 페이지 · 디자인 방향 Round 1</h1>
      <p style={{ color: '#555', margin: '6px 0 28px' }}>세 방향 모두 같은 검색 기능·데이터예요. 모바일(390×844) 미리보기이고, 제목을 누르면 데스크톱 전체 화면으로 열려요.</p>
      <ul style={{ listStyle: 'none', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: 32 }}>
        {DIRECTIONS.map((d) => (
          <li key={d.slug} style={{ display: 'grid', gap: 12, justifyItems: 'center' }}>
            <iframe src={`/design/${d.slug}`} title={`${d.name} 모바일 미리보기`} width={390} height={844} loading="lazy"
              style={{ border: 0, borderRadius: 28, boxShadow: '0 20px 50px -20px rgb(0 0 0 / .45)', background: '#fff' }} />
            <div style={{ maxWidth: 390 }}>
              <h2 style={{ fontSize: 20 }}><Link href={`/design/${d.slug}`}>{d.name} ↗</Link></h2>
              <p style={{ margin: '6px 0' }}>{d.idea}</p>
              <p style={{ fontSize: 14, color: '#333' }}><b>강점</b> {d.serves}</p>
              <p style={{ fontSize: 14, color: '#333' }}><b>트레이드오프</b> {d.tradeoff}</p>
            </div>
          </li>
        ))}
      </ul>
    </main>
  )
}
