import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { openRearCamera, saveCameraId, savedCameraId, type CameraInfo } from "@/lib/camera";

export type RearCamera = {
  ready: boolean; canZoom: boolean; zoomed: boolean; toggleZoom: () => void;
  canSwitch: boolean; switchCamera: () => void; canTapFocus: boolean; focusAt: (x: number, y: number) => void;
  canTorch: boolean; torchOn: boolean; toggleTorch: () => void;
};

/** Runs the rear camera in `video` while `on`: main lens, autofocus, tap to focus, 2× zoom, lens switch. */
export function useRearCamera(on: boolean, video: RefObject<HTMLVideoElement>, opts: { hd?: boolean; onFail?: () => void } = {}): RearCamera {
  const [deviceId, setDeviceId] = useState<string | null>(savedCameraId);
  const [portrait, setPortrait] = useState(() => window.innerHeight >= window.innerWidth);
  const [ready, setReady] = useState(false);
  const [cameras, setCameras] = useState<CameraInfo[]>([]);
  const [zoom, setZoom] = useState<{ min: number; max: number } | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [canTapFocus, setCanTapFocus] = useState(false);
  const [canTorch, setCanTorch] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const track = useRef<MediaStreamTrack | null>(null);
  const current = useRef<string | null>(null);
  const fail = useRef(opts.onFail); fail.current = opts.onFail;

  useEffect(() => {
    if (!on) return;
    const resize = () => setPortrait(window.innerHeight >= window.innerWidth);
    window.addEventListener("resize", resize);
    window.addEventListener("orientationchange", resize);
    resize();
    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("orientationchange", resize);
    };
  }, [on]);

  useEffect(() => {
    if (!on) return;
    let stream: MediaStream | null = null; let stopped = false;
    setReady(false); setZoomed(false); setTorchOn(false);
    (async () => {
      try {
        const cam = await openRearCamera({ deviceId, hd: opts.hd, portrait });
        stream = cam.stream;
        if (stopped || !video.current) { stream.getTracks().forEach((t) => t.stop()); return; }
        track.current = cam.track; current.current = cam.deviceId;
        setCameras(cam.cameras);
        setZoom(cam.caps.zoom && cam.caps.zoom.max >= 2 ? { min: cam.caps.zoom.min ?? 1, max: cam.caps.zoom.max } : null);
        setCanTapFocus(!!cam.caps.focusMode?.includes?.("single-shot") || !!cam.caps.focusMode?.includes?.("manual"));
        setCanTorch(!!(cam.caps as any).torch);
        video.current.srcObject = stream; await video.current.play();
        if (!stopped) setReady(true);
      } catch { if (!stopped) fail.current?.(); }
    })();
    return () => { stopped = true; track.current = null; stream?.getTracks().forEach((t) => t.stop()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, deviceId, portrait]);

  const apply = (c: Record<string, unknown>) => track.current?.applyConstraints({ advanced: [c as any] }).catch(() => {});

  const toggleZoom = useCallback(() => {
    if (!zoom) return;
    setZoomed((z) => { apply({ zoom: z ? Math.max(zoom.min, 1) : Math.min(zoom.max, 2) }); return !z; });
  }, [zoom]);

  const toggleTorch = useCallback(() => {
    if (!canTorch) return;
    setTorchOn((on) => { apply({ torch: !on }); return !on; });
  }, [canTorch]);

  const switchCamera = useCallback(() => {
    if (cameras.length < 2) return;
    const i = cameras.findIndex((c) => c.deviceId === current.current);
    const next = cameras[(i + 1) % cameras.length].deviceId;
    saveCameraId(next); setDeviceId(next);
  }, [cameras]);

  const focusAt = useCallback((x: number, y: number) => {
    if (!canTapFocus) return;
    const t = track.current;
    apply({ pointsOfInterest: [{ x, y }], focusMode: "single-shot" });
    window.setTimeout(() => { if (track.current === t) apply({ focusMode: "continuous" }); }, 2500);
  }, [canTapFocus]);

  return { ready, canZoom: !!zoom, zoomed, toggleZoom, canSwitch: cameras.length > 1, switchCamera, canTapFocus, focusAt, canTorch, torchOn, toggleTorch };
}
