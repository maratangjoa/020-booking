// Pulls diagrams and lists out of the repo's markdown docs so /docs stays in sync with them.

export interface CodeBlock { title: string; code: string }
export interface BulletGroup { title: string; items: string[] }
export interface TitledText { title: string; text: string }

const headingLevel = (line: string): number => /^(#{1,6}) /.exec(line)?.[1].length ?? 0

/** Body under an exact heading line, up to the next heading of the same or higher level. */
export function section(md: string, heading: string): string {
  const lines = md.split('\n')
  const start = lines.findIndex((l) => l.trim() === heading)
  if (start < 0) throw new Error(`docs heading not found: ${heading}`)
  const level = headingLevel(heading)
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((l) => { const n = headingLevel(l); return n > 0 && n <= level })
  return (end < 0 ? rest : rest.slice(0, end)).join('\n')
}

/** Fenced blocks of one language, each titled by the nearest heading above it. */
export function codeBlocks(md: string, lang: string): CodeBlock[] {
  const blocks: CodeBlock[] = []
  let title = ''
  let body: string[] | null = null
  for (const line of md.split('\n')) {
    if (body) {
      if (line.startsWith('```')) { blocks.push({ title, code: body.join('\n') }); body = null }
      else body.push(line)
    } else if (headingLevel(line)) title = line.replace(/^#+ /, '').trim()
    else if (line.trim() === '```' + lang) body = []
  }
  return blocks
}

/** "A → B → C. note" becomes a left-to-right mermaid flowchart; text after the first ". " is dropped. */
export function flowToMermaid(flow: string): string {
  const steps = flow.split('. ')[0].split('→').map((s) => s.trim().replace(/"/g, '#quot;'))
  const edges = steps.slice(1).map((s, i) =>
    `  ${i === 0 ? `n0["${steps[0]}"]` : `n${i}`} --> n${i + 1}["${s}"]`)
  return ['flowchart LR', ...edges].join('\n')
}

/** "- item" bullets grouped under their ### headings. */
export function bulletGroups(md: string): BulletGroup[] {
  const groups: BulletGroup[] = []
  for (const line of md.split('\n')) {
    if (line.startsWith('### ')) groups.push({ title: line.slice(4).trim(), items: [] })
    else if (line.startsWith('- ') && groups.length) groups[groups.length - 1].items.push(line.slice(2).trim())
  }
  return groups
}

/** Each ### heading paired with the first non-empty line after it. */
export function titledParagraphs(md: string): TitledText[] {
  return md.split(/^### /m).slice(1).map((chunk) => {
    const [title, ...rest] = chunk.split('\n')
    return { title: title.trim(), text: rest.find((l) => l.trim())?.trim() ?? '' }
  })
}
