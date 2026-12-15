// Lets the driver screens open with no signal: the only place the app's service worker is registered.
// It covers /driver/ pages only, so the office and customer pages always load fresh from the network.
const SW_URL = "/sw.js", SCOPE = "/driver/", PAGES = "driver-pages", PROJECT_ID = "252363c3-e673-4761-adce-5be670d61f60";
const LOVABLE_HOSTS = [".lovable.app", ".gpt-eng.com", ".gptengineer.run"];

/** Never in development, inside the editor's preview frame, on a preview address, or with ?sw=off. */
export function offlineShellAllowed(o: { prod: boolean; framed: boolean; hostname: string; search: string }): boolean {
  if (!o.prod || o.framed) return false;
  if (new URLSearchParams(o.search).get("sw") === "off") return false;
  const host = o.hostname.toLowerCase();
  const label = host.split(".")[0];
  if (LOVABLE_HOSTS.some((h) => host.endsWith(h)) && (/^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(label) || label === `project--${PROJECT_ID}-dev`)) return false;
  for (const d of ["lovableproject.com", "lovableproject-dev.com", "beta.lovable.dev"]) if (host === d || host.endsWith(`.${d}`)) return false;
  return true;
}

async function removeShell() {
  const regs = await navigator.serviceWorker.getRegistrations();
  await Promise.all(regs.filter((r) => [r.active, r.waiting, r.installing].some((w) => w && new URL(w.scriptURL).pathname === SW_URL)).map((r) => r.unregister()));
}

let done = false;
/** Called once from the driver's page. Failing here never stops the app: it only means a reload needs signal. */
export async function setUpOfflineShell(): Promise<void> {
  if (done || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  done = true;
  try {
    let framed = true;
    try { framed = window.self !== window.top; } catch { /* cross-origin frame */ }
    if (!offlineShellAllowed({ prod: import.meta.env.PROD, framed, hostname: window.location.hostname, search: window.location.search })) { await removeShell(); return; }
    await navigator.serviceWorker.register(SW_URL, { scope: SCOPE });
    await navigator.serviceWorker.ready;
    // The page itself is only kept once it has been fetched under the worker, so fetch it once now.
    const cache = await caches.open(PAGES);
    if (!(await cache.match("/driver/today"))) await cache.add("/driver/today");
  } catch { /* offline opening unavailable on this phone */ }
}
