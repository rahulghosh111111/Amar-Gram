// src/components/brand/HeroPlant.tsx
// Decorative potted-plant illustration for the home page hero, drawn in the
// brand colours (no photo needed).

const LEAF = 'M0 0 C 28 -34, 92 -36, 128 0 C 92 36, 28 34, 0 0 Z';
const LEAVES = [
  { x: 122, y: 158, r: -145, s: 1.0,  c: '#4E8C6F' },
  { x: 250, y: 104, r: -82,  s: 1.15, c: '#79AB90' },
  { x: 334, y: 188, r: -24,  s: 1.0,  c: '#4E8C6F' },
  { x: 142, y: 246, r: 172,  s: 0.8,  c: '#A8C9B5' },
  { x: 312, y: 262, r: 8,    s: 0.82, c: '#79AB90' },
  { x: 190, y: 120, r: -118, s: 0.75, c: '#2F6C53' },
];

export function HeroPlant({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 420 420" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="hp-blob" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2F6C53" />
          <stop offset="1" stopColor="#143327" />
        </linearGradient>
        <linearGradient id="hp-pot" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#D4846A" />
          <stop offset="1" stopColor="#B0583D" />
        </linearGradient>
      </defs>

      <circle cx="226" cy="196" r="172" fill="url(#hp-blob)" />
      <circle cx="226" cy="196" r="134" fill="none" stroke="#A8C9B5" strokeOpacity="0.35" strokeWidth="2" strokeDasharray="3 11" />

      <g stroke="#2F6C53" strokeWidth="5" fill="none" strokeLinecap="round">
        <path d="M210 300 C 200 240, 152 200, 122 158" />
        <path d="M216 300 C 216 230, 232 166, 250 104" />
        <path d="M222 300 C 242 250, 292 218, 334 188" />
        <path d="M212 300 C 190 262, 172 250, 142 246" />
        <path d="M220 300 C 250 272, 282 266, 312 262" />
        <path d="M214 300 C 206 220, 200 160, 190 120" />
      </g>

      {LEAVES.map((l, i) => (
        <g key={i} transform={`translate(${l.x} ${l.y}) rotate(${l.r}) scale(${l.s})`}>
          <path d={LEAF} fill={l.c} />
          <path d="M6 0 L 120 0" stroke="#143327" strokeOpacity="0.4" strokeWidth="2.5" />
          <path d="M38 0 L 56 -17 M38 0 L 56 17 M72 0 L 90 -14 M72 0 L 90 14" stroke="#143327" strokeOpacity="0.25" strokeWidth="2" />
        </g>
      ))}

      <rect x="148" y="292" width="144" height="24" rx="9" fill="#B0583D" />
      <path d="M160 314 L280 314 L264 392 Q262 402 252 402 L188 402 Q178 402 176 392 Z" fill="url(#hp-pot)" />
      <path d="M170 344 L270 344" stroke="#F6E2DA" strokeOpacity="0.45" strokeWidth="3" strokeLinecap="round" />

      <g fill="#F6E2DA">
        <circle cx="96" cy="88" r="5" opacity="0.7" />
        <circle cx="368" cy="320" r="4" opacity="0.6" />
        <circle cx="380" cy="96" r="3" opacity="0.6" />
      </g>
    </svg>
  );
}
