// Side-on bike outline the driver taps to place damage marks. Positions are fractions (0–1) of the drawing.
export interface OutlineMark { x: number; y: number; label: string; isNew: boolean }

export function BikeOutline({ marks, onAdd }: { marks: OutlineMark[]; onAdd?: (x: number, y: number) => void }) {
  return (
    <svg viewBox="0 0 300 180" role="img" aria-label="Bike outline. Tap where the mark is."
      className={`w-full rounded-xl border bg-card ${onAdd ? "cursor-crosshair" : ""}`}
      onClick={(e) => {
        if (!onAdd) return;
        const r = e.currentTarget.getBoundingClientRect();
        onAdd(Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1), Math.min(Math.max((e.clientY - r.top) / r.height, 0), 1));
      }}>
      <g fill="none" stroke="hsl(var(--foreground))" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="70" cy="118" r="44" /><circle cx="230" cy="118" r="44" />
        <path d="M70 118 L118 56 L200 56 L150 118 Z" /><path d="M118 56 L150 118" /><path d="M200 56 L230 118" />
        <path d="M200 56 L206 36 L224 32" /><path d="M118 56 L115 44" /><path d="M100 44 L132 44" />
        <circle cx="150" cy="118" r="9" /><path d="M150 118 L162 136" />
      </g>
      {marks.map((m, i) => (
        <g key={i} aria-label={`Mark ${m.label}${m.isNew ? ", new" : ", noted earlier"}`}>
          <circle cx={m.x * 300} cy={m.y * 180} r="11" fill={m.isNew ? "hsl(var(--destructive))" : "hsl(var(--muted-foreground))"} stroke="hsl(var(--card))" strokeWidth="2" />
          <text x={m.x * 300} y={m.y * 180 + 4} textAnchor="middle" fontSize="12" fontWeight="800" fill="hsl(var(--card))">{m.label}</text>
        </g>
      ))}
    </svg>
  );
}
