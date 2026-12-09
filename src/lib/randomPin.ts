const RANGE = 1_000_000;
// Largest multiple of RANGE that fits in 32 bits; values at or above it are redrawn so every PIN is equally likely.
const LIMIT = Math.floor(0x1_0000_0000 / RANGE) * RANGE;

/** A random six-digit PIN (leading zeros kept), with every PIN equally likely. */
export function randomPin(): string {
  const buf = new Uint32Array(1);
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= LIMIT);
  return String(buf[0] % RANGE).padStart(6, "0");
}
