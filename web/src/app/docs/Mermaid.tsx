'use client'

import { useEffect, useState } from 'react'
import type { Mermaid as MermaidApi } from 'mermaid'
import styles from './docs.module.css'

interface MermaidProps { code: string; label: string }

let mermaidReady: Promise<MermaidApi> | null = null
let renderCount = 0

/** Loads and configures mermaid once for the whole page. */
function loadMermaid(): Promise<MermaidApi> {
  mermaidReady ??= import('mermaid').then(({ default: mermaid }) => {
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'neutral', fontFamily: 'inherit' })
    return mermaid
  })
  return mermaidReady
}

/** Renders one mermaid diagram in the browser; falls back to the source text if it fails. */
export function Mermaid({ code, label }: MermaidProps) {
  const [result, setResult] = useState<{ code: string; svg: string | null }>({ code: '', svg: null })

  useEffect(() => {
    let alive = true
    // Unique id per render call so StrictMode's double effect never reuses mermaid's temp node.
    const id = `mermaid-${++renderCount}`
    loadMermaid()
      .then((mermaid) => mermaid.render(id, code))
      .then(({ svg }) => { if (alive) setResult({ code, svg }) })
      .catch(() => { if (alive) setResult({ code, svg: null }) })
    return () => { alive = false }
  }, [code])

  // Ignore a result left over from a previous `code`.
  if (result.code !== code) return <div className={styles.loading} aria-busy="true">다이어그램 그리는 중…</div>
  if (!result.svg) return <pre className={styles.pre}>{code}</pre>
  // svg comes from mermaid with securityLevel 'strict' (sanitised) and our own repo docs.
  return <div className={styles.diagram} role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: result.svg }} />
}
