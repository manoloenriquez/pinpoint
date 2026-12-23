/** 32-bit string/number hash (FNV-1a), used to derive independent streams from one seed. */
export function hashSeed(...parts: (string | number)[]): number {
  let h = 0x811c9dc5;
  for (const ch of parts.join('|')) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: small, fast, deterministic. Uniform on [0, 1). Not cryptographic. */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One pair of independent standard normals (Box-Muller). Always consumes exactly two uniforms. */
export function normalPair(rng: () => number): [number, number] {
  const r = Math.sqrt(-2 * Math.log(1 - rng()));
  const t = 2 * Math.PI * rng();
  return [r * Math.cos(t), r * Math.sin(t)];
}
