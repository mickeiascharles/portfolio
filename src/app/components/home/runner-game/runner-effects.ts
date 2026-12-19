export const EFFECT_INK = '#1E1B22';

export type Debris = { vx: number; vy: number; rot: number; spin: number; size: number; color: string };

const PUFFS: Array<[number, number, number, number]> = [
  [0, -26, 13, 0],
  [-14, -14, 11, 0.04],
  [14, -16, 12, 0.02],
  [-10, 2, 10, 0.08],
  [12, 0, 11, 0.06],
  [0, -40, 9, 0.1],
  [-20, -32, 8, 0.12],
  [20, -34, 8, 0.1],
];

export const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

export function traceStar(ctx: CanvasRenderingContext2D, x: number, y: number, outer: number, inner: number, points: number) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = (Math.PI * i) / points - Math.PI / 2;
    ctx.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
  }
  ctx.closePath();
}

export function drawSmoke(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, night: boolean) {
  if (t < 0 || t >= 1) return;
  ctx.save();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = EFFECT_INK;
  for (const [dx, dy, r, delay] of PUFFS) {
    const local = clamp01((t - delay) / (1 - delay));
    if (local <= 0) continue;
    const grow = local < 0.35 ? local / 0.35 : 1 + (local - 0.35) * 0.4;
    const fade = local < 0.6 ? 1 : 1 - (local - 0.6) / 0.4;
    ctx.globalAlpha = fade;
    ctx.fillStyle = night ? '#C9CEDD' : '#F4F1EA';
    ctx.beginPath();
    ctx.arc(x + dx * (0.6 + 0.4 * grow), y + dy - local * 6, r * grow, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = night ? '#9EA4B8' : '#D9D3C7';
    ctx.beginPath();
    ctx.arc(x + dx * (0.6 + 0.4 * grow) + r * 0.25, y + dy - local * 6 + r * 0.3, r * grow * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function createDebris(count: number, random = Math.random): Debris[] {
  const colors = ['#6A7082', '#535868', '#F2B33D', '#3A3E4A', '#FF3B30'];
  return Array.from({ length: count }, (_, index) => {
    const angle = -Math.PI / 2 + (index / count - 0.5) * Math.PI * 1.6 + (random() - 0.5) * 0.4;
    const speed = 90 + random() * 120;
    return {
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      rot: random() * Math.PI,
      spin: (random() - 0.5) * 14,
      size: 3 + random() * 4,
      color: colors[index % colors.length],
    };
  });
}

export function drawExplosion(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, debris: Debris[], reduced: boolean) {
  if (t < 0 || t >= 1) return;
  ctx.save();
  ctx.strokeStyle = EFFECT_INK;
  ctx.lineJoin = 'round';
  const burst = reduced ? 1 : Math.min(1, t / 0.18);
  const fade = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;
  ctx.globalAlpha = fade;
  ctx.lineWidth = 2;
  ctx.fillStyle = '#FFD447';
  traceStar(ctx, x, y, 14 + 34 * burst, 8 + 16 * burst, 9);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#FF7A2F';
  traceStar(ctx, x, y, 8 + 20 * burst, 5 + 9 * burst, 7);
  ctx.fill();
  ctx.fillStyle = '#FFF6D6';
  ctx.beginPath();
  ctx.arc(x, y, 3 + 8 * burst * (1 - t), 0, Math.PI * 2);
  ctx.fill();
  if (!reduced) {
    ctx.lineWidth = 1;
    for (const piece of debris) {
      const px = x + piece.vx * t;
      const py = y + piece.vy * t + 160 * t * t;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(piece.rot + piece.spin * t);
      ctx.fillStyle = piece.color;
      ctx.fillRect(-piece.size / 2, -piece.size / 3, piece.size, (piece.size * 2) / 3);
      ctx.strokeRect(-piece.size / 2, -piece.size / 3, piece.size, (piece.size * 2) / 3);
      ctx.restore();
    }
  }
  ctx.restore();
  drawSmoke(ctx, x, y + 20, (t - 0.25) / 0.75, false);
}
