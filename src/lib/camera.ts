/** Picks and tunes the phone's rear camera for scanning and photos (main lens, autofocus, zoom). */
export type CameraInfo = { deviceId: string; label: string };

const FRONT = /front|user|selfie|facetime/i;
const REAR = /back|rear|environment/i;
const ODD_LENS = /ultra|wide.?angle|0\.5|tele|macro|depth|infrared|mono/i;
const MULTI_LENS = /dual|triple|quad/i;
const KEY = "ccc.rearCamera";

/** 0 = main lens, 1 = combined multi-lens camera, 2 = ultra-wide / telephoto / other special lens. */
export function lensRank(label: string): number {
  if (ODD_LENS.test(label)) return 2;
  if (MULTI_LENS.test(label)) return 1;
  return 0;
}

/** Rear cameras, best for close-up scanning first: main lens, then multi-lens, then special lenses. */
export function rearCameras(devices: Array<{ kind?: string; deviceId: string; label: string }>): CameraInfo[] {
  const cams = devices.filter((d) => (d.kind ?? "videoinput") === "videoinput" && !FRONT.test(d.label));
  const rear = cams.some((d) => REAR.test(d.label)) ? cams.filter((d) => REAR.test(d.label)) : cams;
  const num = (l: string) => { const m = l.match(/\d+/g); return m ? Number(m[m.length - 1]) : 0; };
  return rear
    .map((d, i) => ({ deviceId: d.deviceId, label: d.label, i }))
    .sort((a, b) => lensRank(a.label) - lensRank(b.label) || num(a.label) - num(b.label) || a.i - b.i)
    .map(({ deviceId, label }) => ({ deviceId, label }));
}

export const savedCameraId = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const saveCameraId = (id: string) => { try { localStorage.setItem(KEY, id); } catch { /* private mode */ } };

const stop = (s: MediaStream) => s.getTracks().forEach((t) => t.stop());

/** Opens the rear camera on the main lens (or the one the person chose) with continuous autofocus. */
export async function openRearCamera(opts: { deviceId?: string | null; hd?: boolean } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera");
  const size = opts.hd ? { width: { ideal: 1920 }, height: { ideal: 1080 } } : {};
  const open = (video: MediaTrackConstraints) => navigator.mediaDevices.getUserMedia({ audio: false, video: { ...video, ...size } });
  const byDefault = () => open({ facingMode: { ideal: "environment" } });
  let stream: MediaStream;
  let chosen = !!opts.deviceId;
  try { stream = opts.deviceId ? await open({ deviceId: { exact: opts.deviceId } }) : await byDefault(); }
  catch (e) { if (!opts.deviceId) throw e; chosen = false; stream = await byDefault(); }

  let cameras: CameraInfo[] = [];
  try { cameras = rearCameras(await navigator.mediaDevices.enumerateDevices()).filter((c) => c.deviceId); } catch { /* keep default */ }
  let deviceId = stream.getVideoTracks()[0]?.getSettings().deviceId ?? null;
  const best = cameras[0];
  if (!chosen && best && deviceId && best.deviceId !== deviceId) {
    stop(stream);
    try { stream = await open({ deviceId: { exact: best.deviceId } }); deviceId = best.deviceId; }
    catch { stream = await byDefault(); deviceId = stream.getVideoTracks()[0]?.getSettings().deviceId ?? null; }
  }
  const track = stream.getVideoTracks()[0];
  const caps: any = track?.getCapabilities?.() ?? {};
  if (caps.focusMode?.includes?.("continuous")) await track.applyConstraints({ advanced: [{ focusMode: "continuous" } as any] }).catch(() => {});
  return { stream, track, caps, cameras, deviceId };
}
