import { useEffect, useRef, type ReactNode } from "react";
import { toast } from "sonner";
import { useRearCamera } from "@/hooks/useRearCamera";
import { CameraControls } from "./CameraControls";

// The barcodes printed on parts packets. Square label codes stay with QrScanView.
const NATIVE_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf"];
type Read = (video: HTMLVideoElement) => Promise<string | null>;

/** The phone's own reader where it has one (Android); otherwise ZXing, loaded only when a scan starts (iPhone). */
async function makeReader(): Promise<Read> {
  if ("BarcodeDetector" in window) {
    try {
      const BD = (window as any).BarcodeDetector;
      const supported: string[] = BD.getSupportedFormats ? await BD.getSupportedFormats() : NATIVE_FORMATS;
      const use = NATIVE_FORMATS.filter((f) => supported.includes(f));
      if (use.length) {
        const detector = new BD({ formats: use });
        return async (v) => (await detector.detect(v))[0]?.rawValue ?? null;
      }
    } catch { /* fall through to ZXing */ }
  }
  const zx = await import("@zxing/library");
  const reader = new zx.MultiFormatReader();
  reader.setHints(new Map<any, any>([
    [zx.DecodeHintType.POSSIBLE_FORMATS, [zx.BarcodeFormat.EAN_13, zx.BarcodeFormat.EAN_8, zx.BarcodeFormat.UPC_A, zx.BarcodeFormat.UPC_E, zx.BarcodeFormat.CODE_128, zx.BarcodeFormat.CODE_39, zx.BarcodeFormat.ITF]],
    [zx.DecodeHintType.TRY_HARDER, true],
  ]));
  const canvas = document.createElement("canvas"); const ctx = canvas.getContext("2d", { willReadFrequently: true });
  return async (v) => {
    if (!ctx || !v.videoWidth) return null;
    // the middle band of the picture, no wider than 1000px: enough for a packet barcode and quick on a phone
    const sw = v.videoWidth, sh = Math.round(v.videoHeight * 0.6), sy = Math.round((v.videoHeight - sh) / 2);
    const scale = Math.min(1, 1000 / sw), w = Math.round(sw * scale), h = Math.round(sh * scale);
    canvas.width = w; canvas.height = h; ctx.drawImage(v, 0, sy, sw, sh, 0, 0, w, h);
    const rgba = ctx.getImageData(0, 0, w, h).data; const grey = new Uint8ClampedArray(w * h);
    for (let i = 0, p = 0; i < grey.length; i++, p += 4) grey[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
    try { return reader.decodeWithState(new zx.BinaryBitmap(new zx.HybridBinarizer(new zx.RGBLuminanceSource(grey, w, h)))).getText(); }
    catch { return null; } finally { reader.reset(); }
  };
}

/** Live camera reader for packet barcodes. Mount it to scan; calls onCode for each read. */
export default function BarcodeScanView({ onCode, onFail, className = "", children }: {
  onCode: (text: string) => void; onFail?: () => void; className?: string; children?: ReactNode;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const cb = useRef(onCode); cb.current = onCode;
  const camera = useRearCamera(true, video, { hd: true, onFail: () => { toast.error("Camera not available — type the barcode number instead."); onFail?.(); } });

  useEffect(() => {
    if (!camera.ready) return;
    let timer = 0; let stopped = false; let read: Read | null = null;
    const tick = async () => {
      const v = video.current;
      if (stopped || !v) return;
      try {
        read ??= await makeReader();
        if (v.readyState >= 2) { const code = await read(v); if (code && !stopped) cb.current(code); }
      } catch { /* keep scanning */ }
      if (!stopped) timer = window.setTimeout(tick, 200);
    };
    tick();
    return () => { stopped = true; clearTimeout(timer); };
  }, [camera.ready]);

  return (
    <div className={`relative overflow-hidden rounded-md bg-muted ${className}`}>
      <video ref={video} playsInline muted className="aspect-[4/3] w-full object-cover" aria-label="Camera" />
      <span aria-hidden className="pointer-events-none absolute inset-x-6 top-1/2 h-0.5 -translate-y-1/2 bg-destructive/70" />
      <CameraControls camera={camera}>{children}</CameraControls>
    </div>
  );
}
