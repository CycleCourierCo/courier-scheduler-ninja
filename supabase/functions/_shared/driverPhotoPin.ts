// A driver's photo PIN is stored only as a keyed hash, so it can be matched but never read back.
export async function pinHash(pin: string): Promise<string> {
  const secret = Deno.env.get("DRIVER_PHOTO_PIN_SECRET");
  if (!secret) throw new Error("DRIVER_PHOTO_PIN_SECRET is not set");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(pin));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
