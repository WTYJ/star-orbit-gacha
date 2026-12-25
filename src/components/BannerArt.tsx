interface BannerArtProps {
  accent: string;
  seedText: string;
}

export function BannerArt({ accent, seedText }: BannerArtProps) {
  let hash = 0;
  for (let i = 0; i < seedText.length; i += 1) hash = (hash * 31 + seedText.charCodeAt(i)) >>> 0;
  const tilt = (hash % 35) - 17;
  return (
    <svg className="banner-art" viewBox="0 0 640 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id={`bg-${hash}`} cx="62%" cy="42%" r="68%">
          <stop offset="0%" stopColor={accent} stopOpacity="0.42" />
          <stop offset="55%" stopColor={accent} stopOpacity="0.12" />
          <stop offset="100%" stopColor="#090e19" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`planet-${hash}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={accent} stopOpacity="0.9" />
          <stop offset="100%" stopColor="#16223b" stopOpacity="0.8" />
        </linearGradient>
      </defs>
      <rect width="640" height="360" fill={`url(#bg-${hash})`} />
      <g transform={`rotate(${tilt} 430 180)`} fill="none" stroke={accent}>
        <ellipse cx="430" cy="180" rx="250" ry="72" strokeOpacity="0.28" strokeWidth="1.4" />
        <ellipse cx="430" cy="180" rx="205" ry="48" strokeOpacity="0.2" strokeDasharray="5 8" />
        <ellipse cx="430" cy="180" rx="150" ry="150" strokeOpacity="0.14" />
        <circle cx="430" cy="180" r="92" fill={`url(#planet-${hash})`} fillOpacity="0.5" strokeOpacity="0.5" strokeWidth="1.5" />
        <path d="M355 152 Q430 188 505 150 M348 186 Q430 222 512 183 M370 220 Q430 240 490 218" strokeOpacity="0.24" />
        <circle cx="224" cy="147" r="7" fill={accent} fillOpacity="0.9" />
        <circle cx="578" cy="125" r="4" fill="#ffffff" fillOpacity="0.85" />
      </g>
      {Array.from({ length: 32 }, (_, i) => {
        const x = (hash + i * 83) % 640;
        const y = (hash * 3 + i * 47) % 360;
        const r = i % 5 === 0 ? 1.8 : 0.9;
        return <circle key={i} cx={x} cy={y} r={r} fill="#ffffff" opacity={0.18 + (i % 4) * 0.12} />;
      })}
    </svg>
  );
}
