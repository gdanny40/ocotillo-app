import { levelFor, type Level } from '../lib/points'

function Star() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" /></svg>
  )
}

function Trophy() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 3h10v5a5 5 0 0 1-10 0zM7 5H4v1.5A3.5 3.5 0 0 0 7.5 10M17 5h3v1.5A3.5 3.5 0 0 1 16.5 10M12 13v4M8.5 21h7l-1-4h-5z" />
    </svg>
  )
}

export function LevelIcon({ level, size = 'md' }: { level: Level; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span className={`lvl lvl-${size} ${level.kind === 'trophy' ? `trophy ${level.metal}` : 'stars'}`} aria-label={level.name} role="img">
      {level.kind === 'trophy' ? <Trophy /> : Array.from({ length: level.count }, (_, i) => <Star key={i} />)}
    </span>
  )
}

export function LevelBadge({ points, size }: { points: number; size?: 'sm' | 'md' | 'lg' }) {
  return <LevelIcon level={levelFor(points).level} size={size} />
}
