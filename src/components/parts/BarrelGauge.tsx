import { useId } from "react";
import { barrelLevel, formatQty, type PartItem } from "@/lib/partsInventory";

const TONE_VAR = { ok: "--status-done", low: "--status-waiting", critical: "--status-failed" } as const;
const TONE_TEXT = { ok: "Plenty left", low: "Getting low", critical: "Reorder now" } as const;

/** A drawn barrel that fills to the real level and changes colour as it runs down. */
export function BarrelGauge({ item, className }: { item: PartItem; className?: string }) {
  const id = useId().replace(/:/g, "");
  const { fraction, tone } = barrelLevel(item);
  const pct = Math.round(fraction * 100);
  const top = 14, bottom = 146, h = bottom - top;
  const y = bottom - h * fraction;
  const colour = `hsl(var(${TONE_VAR[tone]}))`;
  const wave = `M -60 ${y} q 15 -5 30 0 t 30 0 t 30 0 t 30 0 t 30 0 t 30 0 t 30 0 t 30 0 V 160 H -60 Z`;
  return (
    <svg viewBox="0 0 120 160" role="img" className={className}
      aria-label={`${item.name}: ${pct}% full, ${formatQty(item.quantity, true)} of ${formatQty(item.capacity_litres ?? 0, true)} left. ${TONE_TEXT[tone]}.`}>
      <defs>
        <clipPath id={`b-${id}`}><path d="M18 14 Q60 4 102 14 Q112 80 102 146 Q60 156 18 146 Q8 80 18 14 Z" /></clipPath>
        <linearGradient id={`g-${id}`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="hsl(var(--foreground))" stopOpacity="0.18" />
          <stop offset="0.35" stopColor="hsl(var(--background))" stopOpacity="0.25" />
          <stop offset="1" stopColor="hsl(var(--foreground))" stopOpacity="0.22" />
        </linearGradient>
        <style>{`.bw-${id}{animation:bw-${id} 4s linear infinite}@keyframes bw-${id}{to{transform:translateX(60px)}}@media (prefers-reduced-motion:reduce){.bw-${id}{animation:none}}`}</style>
      </defs>
      <g clipPath={`url(#b-${id})`}>
        <rect x="0" y="0" width="120" height="160" fill="hsl(var(--muted))" />
        {fraction > 0 && <path className={`bw-${id}`} d={wave} fill={colour} style={{ transition: "d 600ms ease" }} />}
        {fraction > 0 && <path className={`bw-${id}`} d={wave} fill="hsl(var(--background))" opacity="0.18" transform="translate(-22 3)" />}
        <rect x="0" y="0" width="120" height="160" fill={`url(#g-${id})`} />
      </g>
      <path d="M18 14 Q60 4 102 14 Q112 80 102 146 Q60 156 18 146 Q8 80 18 14 Z" fill="none" stroke="hsl(var(--foreground))" strokeOpacity="0.55" strokeWidth="2.5" />
      {[48, 112].map((ry) => <path key={ry} d={`M11 ${ry} Q60 ${ry + 8} 109 ${ry}`} fill="none" stroke="hsl(var(--foreground))" strokeOpacity="0.45" strokeWidth="3" />)}
      {[0.25, 0.5, 0.75].map((t) => <line key={t} x1="100" x2="108" y1={bottom - h * t} y2={bottom - h * t} stroke="hsl(var(--foreground))" strokeOpacity="0.5" strokeWidth="1.5" />)}
      <rect x="34" y="66" width="52" height="28" rx="6" fill="hsl(var(--background))" fillOpacity="0.92" stroke="hsl(var(--border))" />
      <text x="60" y="86" textAnchor="middle" fontSize="17" fontWeight="700" fill="hsl(var(--foreground))" style={{ fontVariantNumeric: "tabular-nums" }}>{pct}%</text>
    </svg>
  );
}
export const BARREL_TONE_TEXT = TONE_TEXT;
