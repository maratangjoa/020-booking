import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { Metadata } from 'next'
import { bulletGroups, codeBlocks, flowToMermaid, section, titledParagraphs } from '@/lib/docsContent'
import { Mermaid } from './Mermaid'
import styles from './docs.module.css'

export const metadata: Metadata = { title: '설계 문서', robots: { index: false, follow: false } }

// docs/ is git-ignored (private), so it exists only on the author's machine; CI and deploys show a notice.
const DOCS_DIR = path.join(process.cwd(), '..', 'docs')
const readDoc = (name: string): string => readFileSync(path.join(DOCS_DIR, name), 'utf8')

const SECTIONS = [
  { id: 'erd', label: 'ERD' },
  { id: 'flow', label: 'Flow Chart' },
  { id: 'ia', label: 'IA' },
  { id: 'sitemap', label: '사이트맵' },
] as const

export default function DocsPage() {
  if (!existsSync(DOCS_DIR)) {
    return (
      <main className={styles.page}>
        <header className={styles.header}>
          <h1>설계 문서</h1>
          <p>설계 문서는 비공개라 작성자 컴퓨터에서만 볼 수 있습니다.</p>
        </header>
      </main>
    )
  }
  const dataDoc = readDoc('01-data-design.md')
  const iaDoc = readDoc('02-customer-web-ia.md')
  const roadmapDoc = readDoc('07-roadmap.md')

  const erds = codeBlocks(section(dataDoc, '## 2. ERD'), 'mermaid')
  const [devFlow] = codeBlocks(section(roadmapDoc, '## 1. 전체 개발 순서 (플로우차트)'), 'mermaid')
  const userFlows = titledParagraphs(section(iaDoc, '## 5. 주요 사용자 흐름'))
  const nav = bulletGroups(section(iaDoc, '## 2. 글로벌 내비게이션'))
  const [sitemap] = codeBlocks(section(iaDoc, '## 3. 사이트맵'), 'text')

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1>O2O Travel 설계 문서</h1>
        <p>저장소 docs/ 마크다운에서 바로 읽어 그립니다. 문서를 고치면 이 페이지도 바뀝니다.</p>
      </header>

      <nav className={styles.toc} aria-label="문서 목차">
        {SECTIONS.map((s) => <a key={s.id} href={`#${s.id}`}>{s.label}</a>)}
      </nav>

      <section id="erd" className={styles.section}>
        <h2>ERD</h2>
        <p className={styles.source}>docs/01-data-design.md §2</p>
        {erds.map((b) => (
          <div key={b.title}>
            <h3>{b.title}</h3>
            <div className={styles.card}><Mermaid code={b.code} label={`${b.title} ERD`} /></div>
          </div>
        ))}
      </section>

      <section id="flow" className={styles.section}>
        <h2>Flow Chart</h2>
        <p className={styles.source}>개발 순서 docs/07-roadmap.md §1 · 사용자 흐름 docs/02-customer-web-ia.md §5</p>
        <h3>전체 개발 순서</h3>
        <div className={styles.card}><Mermaid code={devFlow.code} label="전체 개발 순서 플로우차트" /></div>
        {userFlows.map((f) => (
          <div key={f.title}>
            <h3>{f.title}</h3>
            <div className={styles.card}><Mermaid code={flowToMermaid(f.text)} label={`${f.title} 흐름도`} /></div>
          </div>
        ))}
      </section>

      <section id="ia" className={styles.section}>
        <h2>IA · 글로벌 내비게이션</h2>
        <p className={styles.source}>docs/02-customer-web-ia.md §2</p>
        <div className={styles.grid}>
          {nav.map((g) => (
            <div key={g.title} className={styles.card}>
              <h3>{g.title}</h3>
              <ul>{g.items.map((item) => <li key={item}>{item}</li>)}</ul>
            </div>
          ))}
        </div>
      </section>

      <section id="sitemap" className={styles.section}>
        <h2>사이트맵</h2>
        <p className={styles.source}>docs/02-customer-web-ia.md §3</p>
        <div className={styles.card}><pre className={styles.pre}>{sitemap.code}</pre></div>
      </section>
    </main>
  )
}
