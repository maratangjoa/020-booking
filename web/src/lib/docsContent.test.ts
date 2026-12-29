import { describe, expect, test } from 'vitest'
import { bulletGroups, codeBlocks, flowToMermaid, section, titledParagraphs } from './docsContent'

const md = [
  '# Title',
  '## 1. Intro',
  'intro text',
  '## 2. ERD',
  '### 2.1 Core',
  '```mermaid',
  'erDiagram',
  '  a ||--o{ b : has',
  '```',
  '### 2.2 Text',
  '```text',
  'tree',
  '```',
  '## 3. Next',
  'after',
].join('\n')

describe('section', () => {
  test('returns body until the next heading of the same or higher level', () => {
    const body = section(md, '## 2. ERD')
    expect(body).toContain('### 2.1 Core')
    expect(body).toContain('tree')
    expect(body).not.toContain('after')
  })

  test('throws when the heading is missing so a renamed doc fails the build', () => {
    expect(() => section(md, '## 9. Missing')).toThrow(/## 9\. Missing/)
  })
})

describe('codeBlocks', () => {
  test('returns only blocks of the given language with their subheading', () => {
    expect(codeBlocks(md, 'mermaid')).toEqual([{ title: '2.1 Core', code: 'erDiagram\n  a ||--o{ b : has' }])
    expect(codeBlocks(md, 'text')).toEqual([{ title: '2.2 Text', code: 'tree' }])
  })
})

describe('flowToMermaid', () => {
  test('chains steps left to right and drops trailing notes', () => {
    expect(flowToMermaid('홈 → 검색 → 결제. 메모는 버린다')).toBe(
      'flowchart LR\n  n0["홈"] --> n1["검색"]\n  n1 --> n2["결제"]',
    )
  })

  test('escapes quotes so labels cannot break the diagram syntax', () => {
    expect(flowToMermaid('a "b" → c')).toContain('n0["a #quot;b#quot;"]')
  })
})

describe('bulletGroups', () => {
  test('groups dash bullets under their ### heading', () => {
    const nav = '### 데스크톱\n\n- 홈\n- 숙소\n\n### 모바일\n- 마이'
    expect(bulletGroups(nav)).toEqual([
      { title: '데스크톱', items: ['홈', '숙소'] },
      { title: '모바일', items: ['마이'] },
    ])
  })
})

describe('titledParagraphs', () => {
  test('pairs each ### heading with its first paragraph', () => {
    expect(titledParagraphs('### A. 예약\n\n홈 → 결제\n\n### B. 취소\n마이 → 취소')).toEqual([
      { title: 'A. 예약', text: '홈 → 결제' },
      { title: 'B. 취소', text: '마이 → 취소' },
    ])
  })
})
