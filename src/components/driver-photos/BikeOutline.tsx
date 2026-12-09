import { cn } from "@/lib/utils";
import type { SidePart } from "@/lib/driverPhotos";

// The bike is drawn from its drive side (facing right) in a 300 × 180 box; each part is an overlapping third.
const CROP: Record<SidePart, { x: number; width: number }> = {
  rear: { x: 0, width: 130 },
  middle: { x: 85, width: 130 },
  front: { x: 170, width: 130 },
};

/**
 * Line drawing of a bike, whole or cropped to one part, used as the framing
 * guide for side photos. `mirrored` flips it for the non-drive side.
 */
export function BikeOutline({ part, highlight, mirrored, dashed, className }: {
  part?: SidePart; highlight?: SidePart; mirrored?: boolean; dashed?: boolean; className?: string;
}) {
  const box = part ? CROP[part] : { x: 0, width: 300 };
  return (
    <svg viewBox={`${box.x} 0 ${box.width} 180`} aria-hidden fill="none" stroke="currentColor" strokeWidth={2.5}
      strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dashed ? "7 6" : undefined}
      className={cn(mirrored && "-scale-x-100", className)}>
      {highlight && <rect x={CROP[highlight].x + 2} y={4} width={CROP[highlight].width - 4} height={172} rx={8} fill="currentColor" fillOpacity={0.3} stroke="none" />}
      <g vectorEffect="non-scaling-stroke">
        {/* wheels */}
        <circle cx={60} cy={122} r={50} /><circle cx={240} cy={122} r={50} />
        <circle cx={60} cy={122} r={4} /><circle cx={240} cy={122} r={4} />
        {/* frame: seat tube, top tube, down tube, chainstay, seatstay */}
        <path d="M128 126 L108 56 L204 56 M128 126 L210 70 M60 122 L128 126 M60 122 L110 64" />
        {/* head tube and fork */}
        <path d="M202 48 L212 72 L240 122" />
        {/* handlebars */}
        <path d="M202 48 L198 34 L216 30" />
        {/* saddle and seat post */}
        <path d="M108 56 L105 46 M90 44 L122 44" />
        {/* chainring, crank and pedal */}
        <circle cx={128} cy={126} r={13} />
        <path d="M128 126 L146 142 M140 144 L152 140" />
      </g>
    </svg>
  );
}
