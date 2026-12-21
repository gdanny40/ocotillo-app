import type { ReactNode } from 'react'

/**
 * Plain text with two light touches, so long event details read well on a phone:
 *   "## Heading" starts a section that folds open/closed (starts closed),
 *   "### Heading" is the same but starts open (e.g. a workshop schedule),
 *   "- item" is a bullet.
 * Everything is rendered as text (no HTML), so nothing typed here can inject markup.
 */
export function RichText({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const intro: string[] = []
  const sections: { title: string; open: boolean; lines: string[] }[] = []
  for (const line of lines) {
    const h = line.match(/^(###?)\s+(.+)/)
    if (h) sections.push({ title: h[2].trim(), open: h[1] === '###', lines: [] })
    else (sections.length ? sections[sections.length - 1].lines : intro).push(line)
  }
  return (
    <div className="rich">
      {block(intro)}
      {sections.map((s, i) => (
        <details key={i} open={s.open || undefined}>
          <summary>{s.title}</summary>
          {block(s.lines)}
        </details>
      ))}
    </div>
  )
}

function block(lines: string[]): ReactNode {
  const out: ReactNode[] = []
  let para: string[] = []
  let items: string[] = []
  const flush = () => {
    if (para.length) out.push(<p key={out.length}>{para.join('\n')}</p>)
    if (items.length) out.push(<ul key={out.length}>{items.map((t, i) => <li key={i}>{t}</li>)}</ul>)
    para = []; items = []
  }
  for (const raw of lines) {
    const line = raw.trimEnd()
    const b = line.match(/^\s*[-•*]\s+(.*)/)
    if (b) { if (para.length) { const p = para; para = []; out.push(<p key={out.length}>{p.join('\n')}</p>) } items.push(b[1]) }
    else if (!line.trim()) flush()
    else { if (items.length) { const it = items; items = []; out.push(<ul key={out.length}>{it.map((t, i) => <li key={i}>{t}</li>)}</ul>) } para.push(line) }
  }
  flush()
  return out
}
