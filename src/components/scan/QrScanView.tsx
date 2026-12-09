import { useEffect, useRef, type ReactNode } from "react";
import jsQR from "jsqr";
import { toast } from "sonner";
import { useRearCamera } from "@/hooks/useRearCamera";
import { CameraControls } from "./CameraControls";

/** Live camera QR reader (BarcodeDetector, jsQR fallback). Mount it to scan; calls onCode for each read. */
export default function QrScanView({ onCode, onFail, className = "", children }: {
  onCode: (text: string) => void; onFail?: () => void; className?: string; children?: ReactNode;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const cb = useRef(onCode); cb.current = onCode;
  const camera = useRearCamera(true, video, { hd: true, onFail: () => { toast.error("Camera not available — type the code instead."); onFail?.(); } });

  useEffect(() => {
    if (!camera.ready) return;
    let timer = 0; let stopped = false;
    const detector = "BarcodeDetector" in window ? new (window as any).BarcodeDetector({ formats: ["qr_code"] }) : null;
    const canvas = document.createElement("canvas"); const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const tick = async () => {
      const v = video.current;
      if (stopped || !v) return;
      if (v.readyState >= 2) {
        try {
          if (detector) { const codes = await detector.detect(v); if (codes[0] && !stopped) cb.current(codes[0].rawValue); }
          else if (ctx) {
            canvas.width = v.videoWidth; canvas.height = v.videoHeight; ctx.drawImage(v, 0, 0);
            const r = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
            if (r) cb.current(r.data);
          }
        } catch { /* keep scanning */ }
      }
      timer = window.setTimeout(tick, 250);
    };
    tick();
    return () => { stopped = true; clearTimeout(timer); };
  }, [camera.ready]);

  return (
    <div className={`relative overflow-hidden rounded-md bg-muted ${className}`}>
      <video ref={video} playsInline muted className="aspect-square w-full object-cover" aria-label="Camera" />
      <CameraControls camera={camera}>{children}</CameraControls>
    </div>
  );
}
