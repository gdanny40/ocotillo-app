/** The dusk sky and mountain ranges on their own, so other screens can reuse them. */
export function DesertSky({ className, id = 'dusk' }: { className?: string; id?: string }) {
  return (
    <svg className={className} viewBox="0 0 400 260" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#100f10" />
          <stop offset=".55" stopColor="#3a1219" />
          <stop offset="1" stopColor="#641b25" />
        </linearGradient>
      </defs>
      <rect width="400" height="260" fill={`url(#${id})`} />
      <circle cx="300" cy="118" r="34" fill="none" stroke="#c6a15b" strokeWidth="1" opacity=".75" />
      <circle cx="300" cy="118" r="26" fill="#c6a15b" opacity=".12" />
      {/* far range */}
      <path d="M0 170 L40 150 L70 158 L110 128 L150 146 L190 112 L222 132 L262 104 L300 136 L340 120 L400 146 V260 H0 Z" fill="#4a141c" />
      <path d="M0 170 L40 150 L70 158 L110 128 L150 146 L190 112 L222 132 L262 104 L300 136 L340 120 L400 146" fill="none" stroke="#c6a15b" strokeWidth=".8" opacity=".55" />
      {/* middle range */}
      <path d="M0 196 L54 172 L96 186 L150 160 L204 184 L250 166 L306 190 L356 172 L400 184 V260 H0 Z" fill="#2b292b" />
      {/* desert floor */}
      <path d="M0 222 C90 210 180 216 260 212 C320 209 370 214 400 210 V260 H0 Z" fill="#100f10" />
    </svg>
  )
}

/**
 * Brand hero: the Brand Book v4 cover photo (Franklin Mountains at dusk with a blooming ocotillo).
 * Text sits in the dark sky at the top of the photo.
 */
export function DesertBloom({ children }: { children?: React.ReactNode }) {
  return (
    <div className="desert">
      <picture>
        <source srcSet="/brand/desert-cover.webp" type="image/webp" />
        <img className="desert-photo" src="/brand/desert-cover.jpg" alt="Desert mountains at dusk with a blooming ocotillo" />
      </picture>
      <div className="desert-copy">{children}</div>
    </div>
  )
}
