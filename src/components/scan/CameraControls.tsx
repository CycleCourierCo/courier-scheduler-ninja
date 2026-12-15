import { useState, type MouseEvent, type ReactNode } from "react";
import { Flashlight, FlashlightOff, SwitchCamera } from "lucide-react";
import type { RearCamera } from "@/hooks/useRearCamera";

const btn = "pointer-events-auto flex h-12 min-w-12 items-center justify-center rounded-full bg-foreground/70 px-3 text-sm font-semibold text-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background";

/** Tap-to-focus surface plus zoom and switch-lens buttons, laid over a camera view. */
export function CameraControls({ camera, children }: { camera: RearCamera; children?: ReactNode }) {
  const [ring, setRing] = useState<{ x: number; y: number; key: number } | null>(null);
  const tap = (e: MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    camera.focusAt(x, y);
    const key = Date.now(); setRing({ x, y, key });
    window.setTimeout(() => setRing((c) => (c?.key === key ? null : c)), 800);
  };
  return (
    <div className="absolute inset-0">
      <button type="button" className="absolute inset-0 h-full w-full cursor-crosshair focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-background disabled:cursor-default"
        onClick={tap} disabled={!camera.canTapFocus} aria-label="Focus camera at a point" />
      {children}
      {ring && <span aria-hidden className="pointer-events-none absolute h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background" style={{ left: `${ring.x * 100}%`, top: `${ring.y * 100}%` }} />}
      {(camera.canZoom || camera.canSwitch || camera.canTorch) && (
        <div className="pointer-events-none absolute bottom-2 right-2 flex gap-2">
          {camera.canTorch && (
            <button type="button" className={btn} onClick={camera.toggleTorch} aria-pressed={camera.torchOn} aria-label={camera.torchOn ? "Turn torch off" : "Turn torch on"}>
              {camera.torchOn ? <FlashlightOff className="h-5 w-5" aria-hidden /> : <Flashlight className="h-5 w-5" aria-hidden />}
            </button>
          )}
          {camera.canZoom && (
            <button type="button" className={btn} onClick={camera.toggleZoom} aria-pressed={camera.zoomed} aria-label={camera.zoomed ? "Zoom out" : "Zoom in"}>
              {camera.zoomed ? "1×" : "2×"}
            </button>
          )}
          {camera.canSwitch && (
            <button type="button" className={btn} onClick={camera.switchCamera} aria-label="Switch camera">
              <SwitchCamera className="h-5 w-5" aria-hidden />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
