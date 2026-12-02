import { useMemo } from 'react'

const PARTICLE_ANGLES = [
  { x: -130, y: -95, r: -35, c: 'var(--accent-primary)', d: 0 },
  { x: -90, y: -125, r: 42, c: 'var(--accent-secondary)', d: 30 },
  { x: -45, y: -140, r: -18, c: 'var(--accent-champagne)', d: 15 },
  { x: 0, y: -148, r: 22, c: 'var(--accent-primary)', d: 45 },
  { x: 48, y: -136, r: -44, c: 'var(--accent-secondary)', d: 20 },
  { x: 94, y: -122, r: 30, c: 'var(--accent-champagne)', d: 35 },
  { x: 132, y: -92, r: -28, c: 'var(--accent-primary)', d: 10 },
  { x: -115, y: -45, r: 50, c: 'var(--accent-secondary)', d: 40 },
  { x: 118, y: -40, r: -52, c: 'var(--accent-champagne)', d: 25 },
  { x: -68, y: -70, r: 16, c: 'var(--accent-primary)', d: 5 },
  { x: 70, y: -68, r: -19, c: 'var(--accent-secondary)', d: 18 },
]

/**
 * Brief, restrained reveal flourish disabled automatically when reduced motion is active.
 */
export function ConfettiBurst({ active, reducedMotion }) {
  const particles = useMemo(() => PARTICLE_ANGLES, [])
  if (!active || reducedMotion) return null

  return (
    <div className="confetti-burst" aria-hidden="true">
      {particles.map((p, idx) => (
        <span
          key={idx}
          className="confetti-shard"
          style={{
            '--tx': `${p.x}px`,
            '--ty': `${p.y}px`,
            '--rot': `${p.r}deg`,
            '--delay': `${p.d}ms`,
            background: p.c,
          }}
        />
      ))}
    </div>
  )
}
