import { createRng } from '@/lib/rng';

/** Small procedural textures and tree sprites, drawn once per page load. */
export interface Sprites {
  grass: HTMLCanvasElement;
  sand: HTMLCanvasElement;
  broadleaf: HTMLCanvasElement[];
  conifer: HTMLCanvasElement[];
  shadow: HTMLCanvasElement;
  /** Seamless canopy seen from above, for everything past the property line. */
  woods: HTMLCanvasElement;
}

const canvas = (size: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')!];
};

function grass(): HTMLCanvasElement {
  const S = 256;
  const [c, g] = canvas(S);
  const rng = createRng(77);
  g.lineCap = 'round';
  for (let i = 0; i < 2600; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const len = 3 + rng() * 6;
    const lean = (rng() - 0.5) * 4;
    g.strokeStyle = rng() > 0.52 ? `rgba(206,226,140,${0.05 + rng() * 0.11})` : `rgba(8,34,18,${0.07 + rng() * 0.14})`;
    g.lineWidth = 0.8 + rng() * 1.1;
    // Draw across the seams so the tile repeats cleanly.
    for (const ox of [0, x > S - 12 ? -S : x < 12 ? S : 0])
      for (const oy of [0, y > S - 12 ? -S : y < 12 ? S : 0]) {
        g.beginPath();
        g.moveTo(x + ox, y + oy);
        g.lineTo(x + ox + lean, y + oy + len);
        g.stroke();
      }
  }
  return c;
}

function sand(): HTMLCanvasElement {
  const S = 128;
  const [c, g] = canvas(S);
  const rng = createRng(78);
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = rng() > 0.5 ? `rgba(255,250,230,${rng() * 0.4})` : `rgba(128,92,40,${rng() * 0.24})`;
    g.fillRect(rng() * S, rng() * S, 1.3, 1.3);
  }
  return c;
}

function broadleaf(seed: number): HTMLCanvasElement {
  const S = 160;
  const [c, g] = canvas(S);
  const rng = createRng(seed);
  const hue = 92 + rng() * 34;
  const m = S / 2;
  const clumps = Array.from({ length: 34 }, () => {
    const a = rng() * 6.283;
    const d = Math.sqrt(rng()) * 0.62;
    return { x: Math.cos(a) * d, y: Math.sin(a) * d, r: 0.2 + rng() * 0.17 };
  }).sort((a, b) => b.x + b.y - (a.x + a.y)); // shaded side first, lit side on top
  for (const k of clumps) {
    const lit = 0.5 - (k.x + k.y) * 0.42;
    const x = m + k.x * m;
    const y = m + k.y * m;
    const r = k.r * m;
    const grad = g.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.05, x, y, r);
    grad.addColorStop(0, `hsl(${hue - 14} ${38 + lit * 10}% ${27 + lit * 24}%)`);
    grad.addColorStop(0.65, `hsl(${hue} ${36 + lit * 6}% ${18 + lit * 15}%)`);
    grad.addColorStop(1, `hsl(${hue + 16} 40% ${11 + lit * 9}%)`);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, 6.283);
    g.fill();
  }
  // Leaf flecks
  for (let i = 0; i < 260; i++) {
    const a = rng() * 6.283;
    const d = Math.sqrt(rng()) * 0.76;
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d;
    g.fillStyle = x + y < 0.1 ? `hsl(${hue - 20} 48% 62% / ${0.12 + rng() * 0.2})` : `hsl(${hue + 20} 40% 8% / ${0.12 + rng() * 0.2})`;
    g.beginPath();
    g.arc(m + x * m, m + y * m, 0.8 + rng() * 1.7, 0, 6.283);
    g.fill();
  }
  return c;
}

function conifer(seed: number): HTMLCanvasElement {
  const S = 160;
  const [c, g] = canvas(S);
  const rng = createRng(seed);
  const m = S / 2;
  const hue = 142 + rng() * 18;
  // Tiers of needled spokes seen from above, brightest at the crown.
  for (let tier = 0; tier < 5; tier++) {
    const R = m * (0.94 - tier * 0.175);
    const spokes = 15 - tier;
    const off = rng() * 6.283;
    for (let i = 0; i < spokes; i++) {
      const a = off + (i / spokes) * 6.283 + (rng() - 0.5) * 0.16;
      const len = R * (0.84 + rng() * 0.18);
      const lit = 0.5 - (Math.cos(a) + Math.sin(a)) * 0.34;
      g.fillStyle = `hsl(${hue - tier * 3} ${26 + tier * 3}% ${11 + tier * 3.6 + lit * 11}%)`;
      g.beginPath();
      g.moveTo(m + Math.cos(a - 0.27) * len * 0.35, m + Math.sin(a - 0.27) * len * 0.35);
      g.quadraticCurveTo(m + Math.cos(a - 0.16) * len * 0.9, m + Math.sin(a - 0.16) * len * 0.9, m + Math.cos(a) * len, m + Math.sin(a) * len);
      g.quadraticCurveTo(m + Math.cos(a + 0.16) * len * 0.9, m + Math.sin(a + 0.16) * len * 0.9, m + Math.cos(a + 0.27) * len * 0.35, m + Math.sin(a + 0.27) * len * 0.35);
      g.lineTo(m, m);
      g.fill();
    }
  }
  g.fillStyle = `hsl(${hue - 20} 30% 48%)`;
  g.beginPath();
  g.arc(m - 1.5, m - 1.5, 2.6, 0, 6.283);
  g.fill();
  return c;
}

function shadow(): HTMLCanvasElement {
  const [c, g] = canvas(96);
  const r = g.createRadialGradient(48, 48, 14, 48, 48, 47);
  r.addColorStop(0, 'rgba(6,24,16,.62)');
  r.addColorStop(0.68, 'rgba(6,24,16,.42)');
  r.addColorStop(1, 'rgba(6,24,16,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 96, 96);
  return c;
}

function woods(leafy: HTMLCanvasElement[], needled: HTMLCanvasElement[], shade: HTMLCanvasElement): HTMLCanvasElement {
  const S = 1024;
  const [c, g] = canvas(S);
  g.fillStyle = '#10291c';
  g.fillRect(0, 0, S, S);
  const rng = createRng(91);
  const cell = 50;
  const n = Math.floor(S / cell);
  const trees = Array.from({ length: n * n }, (_, i) => ({
    x: ((i % n) + 0.5 + (rng() - 0.5) * 0.95) * (S / n),
    y: (Math.floor(i / n) + 0.5 + (rng() - 0.5) * 0.95) * (S / n),
    r: 25 + rng() * 17,
    img: rng() < 0.42 ? needled[Math.floor(rng() * needled.length)] : leafy[Math.floor(rng() * leafy.length)],
  }));
  // Every tree is also drawn across the seams, so the tile repeats without a grid.
  const each = (f: (x: number, y: number, t: (typeof trees)[number]) => void) => {
    for (const t of trees)
      for (const ox of [-S, 0, S])
        for (const oy of [-S, 0, S]) {
          const x = t.x + ox;
          const y = t.y + oy;
          if (x > -80 && x < S + 80 && y > -80 && y < S + 80) f(x, y, t);
        }
  };
  each((x, y, t) => g.drawImage(shade, x + t.r * 0.35 - t.r * 1.2, y + t.r * 0.4 - t.r * 1.2, t.r * 2.4, t.r * 2.4));
  each((x, y, t) => g.drawImage(t.img, x - t.r, y - t.r, t.r * 2, t.r * 2));
  // Set the woods back so the hole itself carries the light.
  g.fillStyle = 'rgba(12,36,25,.42)';
  g.fillRect(0, 0, S, S);
  return c;
}

let cached: Sprites | null = null;
export function sprites(): Sprites {
  if (cached) return cached;
  const leafy = [11, 12, 13, 14, 15, 16].map(broadleaf);
  const needled = [21, 22, 23, 24].map(conifer);
  const shade = shadow();
  return (cached = { grass: grass(), sand: sand(), broadleaf: leafy, conifer: needled, shadow: shade, woods: woods(leafy, needled, shade) });
}
