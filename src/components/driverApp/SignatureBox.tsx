// Signature pad: the customer signs with a finger. The drawing is kept as a small PNG.
import { useEffect, useRef } from "react";

export function SignatureBox({ value, onChange, label }: { value: string | null; onChange: (dataUrl: string | null) => void; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const drawn = useRef(false);

  useEffect(() => {
    const c = ref.current!;
    const ratio = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * ratio; c.height = c.offsetHeight * ratio;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.5; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.strokeStyle = getComputedStyle(c).color;
    if (value) {
      // Show a signature made before the screen was closed.
      const img = new Image();
      img.onload = () => { ctx.drawImage(img, 0, 0, c.offsetWidth, c.offsetHeight); drawn.current = true; };
      img.src = value;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pt = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
  const ctx = () => ref.current!.getContext("2d")!;
  return (
    <div>
      <div className="relative">
        <canvas ref={ref} role="img" aria-label={label}
          className="h-40 w-full touch-none rounded-xl border-2 border-dashed border-foreground/40 bg-card text-foreground"
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drawing.current = true; const [x, y] = pt(e); ctx().beginPath(); ctx().moveTo(x, y); }}
          onPointerMove={(e) => { if (!drawing.current) return; const [x, y] = pt(e); ctx().lineTo(x, y); ctx().stroke(); drawn.current = true; }}
          onPointerUp={() => { drawing.current = false; if (drawn.current) onChange(ref.current!.toDataURL("image/png")); }}
          onPointerCancel={() => { drawing.current = false; }} />
        {!value && <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-lg font-semibold text-muted-foreground">Sign here</p>}
      </div>
      {value && (
        <button type="button" className="mt-1 min-h-11 text-base font-bold underline" onClick={() => {
          const c = ref.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); drawn.current = false; onChange(null);
        }}>Clear and sign again</button>
      )}
    </div>
  );
}
