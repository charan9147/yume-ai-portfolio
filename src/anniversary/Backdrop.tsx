import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from './utils';

/** Unit heart outline (x right, y down) sampled from the classic heart curve. */
const HEART_POINTS: Array<[number, number]> = (() => {
  const pts: Array<[number, number]> = [];
  const steps = 52;
  for (let i = 0; i < steps; i += 1) {
    const t = (i / steps) * Math.PI * 2;
    const x = (16 * Math.sin(t) ** 3) / 16;
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16;
    pts.push([x, y]);
  }
  return pts;
})();

type Heart = {
  x: number;
  y: number;
  size: number;
  speed: number;
  sway: number;
  swaySpeed: number;
  phase: number;
  rot: number;
  rotSpeed: number;
  alpha: number;
  color: string;
  depth: number;
};

type Petal = {
  x: number;
  y: number;
  size: number;
  vy: number;
  vx: number;
  rot: number;
  vr: number;
  flip: number;
  flipSpeed: number;
  alpha: number;
  color: [number, number, number];
};

type Sparkle = {
  x: number;
  y: number;
  size: number;
  phase: number;
  speed: number;
  drift: number;
  color: string;
};

const HEART_COLORS = ['232, 72, 109', '190, 24, 62', '247, 168, 186', '212, 162, 76', '255, 150, 170'];
const PETAL_COLORS: Array<[number, number, number]> = [
  [236, 120, 148],
  [214, 66, 104],
  [250, 186, 196],
  [226, 158, 106],
];

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pick<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

function drawHeart(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, rot: number, fill: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(size, size);
  ctx.beginPath();
  for (let i = 0; i < HEART_POINTS.length; i += 1) {
    const [px, py] = HEART_POINTS[i];
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

function drawPetal(ctx: CanvasRenderingContext2D, p: Petal) {
  const flipScale = 0.35 + 0.65 * Math.abs(Math.cos(p.flip));
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rot);
  ctx.scale(flipScale, 1);
  const [r, g, b] = p.color;
  ctx.beginPath();
  ctx.moveTo(0, -p.size);
  ctx.bezierCurveTo(p.size * 0.95, -p.size * 0.3, p.size * 0.72, p.size * 0.75, 0, p.size);
  ctx.bezierCurveTo(-p.size * 0.72, p.size * 0.75, -p.size * 0.95, -p.size * 0.3, 0, -p.size);
  ctx.closePath();
  ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${p.alpha})`;
  ctx.fill();
  ctx.restore();
}

/**
 * Ambient romantic backdrop: floating hearts, drifting rose petals, golden
 * sparkles and soft bokeh. Renders a still frame under prefers-reduced-motion
 * and pauses when the tab is hidden.
 */
export default function RomanticBackdrop({ intensity = 1 }: { intensity?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduce = prefersReducedMotion();
    let width = 0;
    let height = 0;
    let dpr = 1;
    let raf = 0;
    let running = true;
    let last = 0;
    let time = 0;

    let hearts: Heart[] = [];
    let petals: Petal[] = [];
    let sparkles: Sparkle[] = [];

    const populate = () => {
      const small = width < 640;
      const heartCount = Math.round((small ? 10 : 17) * Math.min(1.5, Math.max(0.6, intensity)));
      const petalCount = Math.round((small ? 9 : 15) * Math.min(1.5, Math.max(0.6, intensity)));
      const sparkleCount = Math.round((small ? 10 : 18) * Math.min(1.6, Math.max(0.5, intensity)));

      hearts = Array.from({ length: heartCount }, () => {
        const depth = Math.random();
        return {
          x: rand(0, 1),
          y: rand(0, 1),
          size: 9 + depth * 22,
          speed: (10 + depth * 20) * (0.75 + Math.random() * 0.5),
          sway: 10 + depth * 26,
          swaySpeed: rand(0.3, 0.8),
          phase: rand(0, Math.PI * 2),
          rot: rand(-0.5, 0.5),
          rotSpeed: rand(-0.35, 0.35),
          alpha: 0.12 + depth * 0.2,
          color: pick(HEART_COLORS),
          depth,
        };
      });

      petals = Array.from({ length: petalCount }, () => ({
        x: rand(0, 1),
        y: rand(0, 1),
        size: rand(7, 15),
        vy: rand(16, 36),
        vx: rand(-14, 14),
        rot: rand(0, Math.PI * 2),
        vr: rand(-1.1, 1.1),
        flip: rand(0, Math.PI * 2),
        flipSpeed: rand(0.8, 2.2),
        alpha: rand(0.22, 0.46),
        color: pick(PETAL_COLORS),
      }));

      sparkles = Array.from({ length: sparkleCount }, () => ({
        x: rand(0, 1),
        y: rand(0, 1),
        size: rand(1.2, 2.8),
        phase: rand(0, Math.PI * 2),
        speed: rand(0.4, 1.1),
        drift: rand(-5, 5),
        color: Math.random() > 0.4 ? '231, 196, 130' : '255, 240, 214',
      }));
    };

    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      populate();
      drawFrame(0);
    };

    const step = (dt: number) => {
      time += dt;
      for (const h of hearts) {
        h.y -= (h.speed * dt) / Math.max(height, 1);
        if (h.y < -0.1) {
          h.y = 1.08;
          h.x = rand(0, 1);
        }
        h.rot += h.rotSpeed * dt;
      }
      for (const p of petals) {
        p.y += (p.vy * dt) / Math.max(height, 1);
        p.x += (p.vx * dt) / Math.max(width, 1);
        p.rot += p.vr * dt;
        p.flip += p.flipSpeed * dt;
        if (p.y > 1.08) {
          p.y = -0.08;
          p.x = rand(0, 1);
        }
        if (p.x > 1.08) p.x = -0.08;
        if (p.x < -0.08) p.x = 1.08;
      }
      for (const s of sparkles) {
        s.y -= (s.speed * dt) / Math.max(height, 1);
        s.x += (s.drift * dt) / Math.max(width, 1);
        if (s.y < -0.05) {
          s.y = 1.05;
          s.x = rand(0, 1);
        }
      }
    };

    const drawFrame = (dt: number) => {
      if (dt > 0) step(dt);
      ctx.clearRect(0, 0, width, height);

      // Soft bokeh glow.
      for (let i = 0; i < 7; i += 1) {
        const bx = ((i * 0.173 + 0.08 + Math.sin(time * 0.12 + i) * 0.02) % 1) * width;
        const by = ((i * 0.287 + 0.12 + Math.cos(time * 0.1 + i * 1.7) * 0.02) % 1) * height;
        const radius = Math.max(width, height) * (0.07 + (i % 3) * 0.035);
        const gradient = ctx.createRadialGradient(bx, by, 0, bx, by, radius);
        gradient.addColorStop(0, i % 2 === 0 ? 'rgba(255, 214, 222, 0.20)' : 'rgba(255, 232, 196, 0.18)');
        gradient.addColorStop(1, 'rgba(255, 240, 230, 0)');
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(bx, by, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const s of sparkles) {
        const twinkle = 0.3 + 0.7 * Math.abs(Math.sin(time * s.speed + s.phase));
        ctx.fillStyle = `rgba(${s.color}, ${0.55 * twinkle})`;
        ctx.beginPath();
        ctx.arc(s.x * width, s.y * height, s.size * (0.6 + twinkle * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }

      for (const p of petals) {
        drawPetal(ctx, { ...p, x: p.x * width, y: p.y * height });
      }

      for (const h of hearts) {
        const px = h.x * width + Math.sin(time * h.swaySpeed + h.phase) * h.sway;
        const py = h.y * height + Math.cos(time * h.swaySpeed * 0.7 + h.phase) * 10;
        drawHeart(ctx, px, py, h.size, h.rot + Math.sin(time * 0.6 + h.phase) * 0.25, `rgba(${h.color}, ${h.alpha})`);
      }
    };

    const loop = (now: number) => {
      if (!running) return;
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      drawFrame(dt);
      raf = window.requestAnimationFrame(loop);
    };

    resize();

    if (!reduce) {
      window.addEventListener('resize', resize);
      raf = window.requestAnimationFrame((now) => {
        last = now;
        raf = window.requestAnimationFrame(loop);
      });
    }

    const onVisibility = () => {
      if (reduce) return;
      if (document.hidden) {
        running = false;
        window.cancelAnimationFrame(raf);
      } else if (!running) {
        running = true;
        last = 0;
        raf = window.requestAnimationFrame(loop);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      running = false;
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [intensity]);

  return <canvas ref={ref} className="lv-backdrop-canvas" aria-hidden="true" />;
}
