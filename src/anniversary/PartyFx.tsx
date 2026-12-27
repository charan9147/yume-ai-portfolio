import { useEffect, useRef } from 'react';
import { audio } from './audio';
import { prefersReducedMotion } from './utils';

type Shape = 'peony' | 'ring' | 'heart';
type Mode = 'soft' | 'party' | 'finale';

const PALETTES_HEX: string[][] = [
  ['#ff7d9c', '#ffd1dc', '#ffffff', '#ffc857', '#e2557a'],
  ['#f8d57e', '#ffe9b0', '#fff8e1', '#e2ae54', '#ff9db4'],
  ['#ff5d7e', '#ff9db0', '#ffe3e9', '#ffd166', '#ffffff'],
  ['#f9e3b0', '#e9c77e', '#ff8fab', '#fff5e1', '#d4a24c'],
];

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const PALETTES: Array<Array<[number, number, number]>> = PALETTES_HEX.map((palette) =>
  palette.map(hexToRgb)
);

const CONFETTI_RGB: Array<[number, number, number]> = [
  '#e9c77e',
  '#c99a4b',
  '#f8e3b4',
  '#ff7d9c',
  '#e2557a',
  '#b3123a',
  '#fff7f0',
  '#ffd1dc',
  '#ffbf69',
].map(hexToRgb);

/** Unit heart (y grows downward, tips around ±0.9). */
const HEART_UNIT: Array<[number, number]> = (() => {
  const pts: Array<[number, number]> = [];
  const steps = 64;
  for (let i = 0; i < steps; i += 1) {
    const t = (i / steps) * Math.PI * 2;
    const x = (16 * Math.sin(t) ** 3) / 16;
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16;
    pts.push([x, y]);
  }
  return pts;
})();

type Rgb = [number, number, number];

type Rocket = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  palette: Rgb[];
  shape: Shape;
};

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: Rgb;
  size: number;
  friction: number;
  gravity: number;
  twinkle: boolean;
  phase: number;
};

type Flash = {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  color: Rgb;
};

type Confetti = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: Rgb;
  rot: number;
  vr: number;
  flip: number;
  flipSpeed: number;
  shape: 'rect' | 'ribbon' | 'circle';
  gravity: number;
  drag: number;
  swayPhase: number;
  swaySpeed: number;
  swayAmp: number;
  life: number;
  maxLife: number;
};

type PendingLaunch = {
  at: number;
  xRatio: number;
  targetRatio: number;
  shape: Shape;
  palette: Rgb[];
};

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pick<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

function rgba(c: Rgb, alpha: number): string {
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha.toFixed(3)})`;
}

/**
 * Fireworks + confetti overlay. One canvas keeps additive firework trails,
 * the other draws crisp confetti. All effects are skipped under
 * prefers-reduced-motion; the experience itself never depends on them.
 */
export default function PartyFx({
  active,
  mode = 'party',
  eventKey = '',
}: {
  active: boolean;
  mode?: Mode;
  eventKey?: string;
}) {
  const fwRef = useRef<HTMLCanvasElement>(null);
  const cfRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!active) return;
    const fwCanvas = fwRef.current;
    const cfCanvas = cfRef.current;
    if (!fwCanvas || !cfCanvas) return;
    if (prefersReducedMotion()) return;
    const fctx = fwCanvas.getContext('2d');
    const cctx = cfCanvas.getContext('2d');
    if (!fctx || !cctx) return;

    let W = 0;
    let H = 0;
    let dpr = 1;
    let raf = 0;
    let running = true;
    let last = 0;

    const rockets: Rocket[] = [];
    const sparks: Spark[] = [];
    const flashes: Flash[] = [];
    const confetti: Confetti[] = [];
    const pending: PendingLaunch[] = [];

    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = window.innerWidth;
      H = window.innerHeight;
      for (const canvas of [fwCanvas, cfCanvas]) {
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
      }
      fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const explode = (rocket: Rocket) => {
      const [cr, cg, cb] = rocket.palette[0];
      flashes.push({ x: rocket.x, y: rocket.y, life: 16, maxLife: 16, color: [cr, cg, cb] });
      const scale = Math.min(W, H) / 760 + 0.35;

      const addSpark = (
        vx: number,
        vy: number,
        color: Rgb,
        friction: number,
        gravity: number,
        lifeMin: number,
        lifeMax: number,
        sizeMin = 1.2,
        sizeMax = 2.5
      ) => {
        const life = rand(lifeMin, lifeMax);
        sparks.push({
          x: rocket.x,
          y: rocket.y,
          vx,
          vy,
          life,
          maxLife: life,
          color,
          size: rand(sizeMin, sizeMax),
          friction,
          gravity,
          twinkle: Math.random() < 0.4,
          phase: rand(0, Math.PI * 2),
        });
      };

      if (rocket.shape === 'heart') {
        const radius = Math.min(W, H) * rand(0.19, 0.23);
        const friction = 0.972;
        const spread = radius / (1 / (1 - friction)) * 1.04; // ≈ radius * 0.029
        for (const [hx, hy] of HEART_UNIT) {
          const jitter = rand(0.92, 1.08);
          addSpark(
            hx * spread * jitter,
            hy * spread * jitter,
            pick(rocket.palette),
            friction,
            0.018,
            72,
            98,
            1.4,
            2.6
          );
        }
        for (let i = 0; i < 26; i += 1) {
          const a = rand(0, Math.PI * 2);
          const r = rand(0.1, 0.55) * spread;
          addSpark(Math.cos(a) * r, Math.sin(a) * r * 0.85, pick(rocket.palette), friction, 0.02, 45, 75, 1, 2);
        }
      } else if (rocket.shape === 'ring') {
        const count = 64;
        const speed = rand(4.4, 5.2) * scale;
        const offset = rand(0, Math.PI * 2);
        for (let i = 0; i < count; i += 1) {
          const a = offset + (i / count) * Math.PI * 2;
          const v = speed * rand(0.94, 1.06);
          addSpark(Math.cos(a) * v, Math.sin(a) * v, pick(rocket.palette), 0.975, 0.05, 52, 86);
        }
        for (let i = 0; i < 30; i += 1) {
          const a = rand(0, Math.PI * 2);
          const v = speed * rand(0.15, 0.55);
          addSpark(Math.cos(a) * v, Math.sin(a) * v, pick(rocket.palette), 0.975, 0.05, 40, 70, 1, 2);
        }
      } else {
        // Peony: bright centre + two layers of sparks.
        const count = Math.round(rand(78, 100));
        for (let i = 0; i < count; i += 1) {
          const a = (i / count) * Math.PI * 2 + rand(-0.08, 0.08);
          const v = rand(2.0, 6.3) * scale * (i % 3 === 0 ? 0.55 : 1);
          addSpark(Math.cos(a) * v, Math.sin(a) * v, pick(rocket.palette), 0.975, 0.052, 48, 92);
        }
        for (let i = 0; i < 22; i += 1) {
          const a = rand(0, Math.PI * 2);
          const v = rand(0.4, 1.6) * scale;
          addSpark(Math.cos(a) * v, Math.sin(a) * v, [255, 248, 232], 0.96, 0.04, 28, 52, 1, 2);
        }
      }
    };

    const launchRocket = (xRatio: number, targetRatio: number, shape: Shape, palette: Rgb[]) => {
      const speed = H * rand(0.0135, 0.0165);
      rockets.push({
        x: W * xRatio,
        y: H + 6,
        vx: rand(-0.45, 0.45),
        vy: -speed,
        targetY: H * targetRatio,
        palette,
        shape,
      });
      audio.play('firework');
    };

    const spawnConfetti = () => {
      const baseScale = 0.72 + 0.28 * (H / 800);
      const cannonCount = Math.round(Math.min(150, Math.max(80, W / 9)));
      const addPiece = (piece: Partial<Confetti> & Pick<Confetti, 'x' | 'y' | 'vx' | 'vy' | 'color'>) => {
        const shapeRoll = Math.random();
        const shape: Confetti['shape'] = shapeRoll < 0.62 ? 'rect' : shapeRoll < 0.85 ? 'ribbon' : 'circle';
        const maxLife = Math.round(rand(180, 300));
        confetti.push({
          w: shape === 'ribbon' ? rand(4, 6) : rand(6, 11),
          h: shape === 'ribbon' ? rand(14, 22) : shape === 'circle' ? rand(5, 8) : rand(8, 15),
          rot: rand(0, Math.PI * 2),
          vr: rand(-0.26, 0.26),
          flip: rand(0, Math.PI * 2),
          flipSpeed: rand(0.08, 0.24),
          shape,
          gravity: 0.19,
          drag: 0.991,
          swayPhase: rand(0, Math.PI * 2),
          swaySpeed: rand(0.04, 0.1),
          swayAmp: rand(0.3, 1.1),
          life: maxLife,
          maxLife,
          ...piece,
        } as Confetti);
      };

      for (let i = 0; i < cannonCount; i += 1) {
        const fromLeft = i % 2 === 0;
        addPiece({
          x: fromLeft ? -12 : W + 12,
          y: H * rand(0.9, 0.99),
          vx: (fromLeft ? 1 : -1) * rand(5.5, 14.5) * baseScale,
          vy: -rand(13, 22.5) * baseScale,
          color: pick(CONFETTI_RGB),
          gravity: 0.24,
          drag: 0.99,
        });
      }
      const rainCount = Math.round(Math.min(90, Math.max(36, W / 16)));
      for (let i = 0; i < rainCount; i += 1) {
        addPiece({
          x: rand(0, W),
          y: rand(-H * 0.3, -10),
          vx: rand(-1.2, 1.2),
          vy: rand(1.1, 2.9),
          color: pick(CONFETTI_RGB),
          gravity: 0.02,
          drag: 0.998,
          swayAmp: rand(0.5, 1.6),
          life: Math.round(rand(260, 380)),
          maxLife: 380,
        });
      }
    };

    const scheduleVolley = (now: number) => {
      const bursts = mode === 'finale' ? 7 : mode === 'soft' ? 3 : 5;
      const shapes: Shape[] = ['heart', 'peony', 'ring', 'peony', 'heart', 'peony', 'ring'];
      for (let i = 0; i < bursts; i += 1) {
        pending.push({
          at: now + 40 + i * rand(110, 170),
          xRatio: rand(0.16, 0.84),
          targetRatio: rand(0.14, 0.4),
          shape: shapes[i % shapes.length],
          palette: pick(PALETTES),
        });
      }
      spawnConfetti();
    };

    resize();
    let nextLaunch = performance.now() + 500;
    if (eventKey) scheduleVolley(performance.now());

    // ---------- rendering ----------
    const drawFireworks = () => {
      // Fade instead of clear: gives sparks their glowing trails.
      fctx.globalCompositeOperation = 'destination-out';
      fctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      fctx.fillRect(0, 0, W, H);

      fctx.globalCompositeOperation = 'lighter';

      for (const flash of flashes) {
        const k = flash.life / flash.maxLife;
        const radius = Math.min(W, H) * 0.13 * (1.25 - k * 0.6);
        const gradient = fctx.createRadialGradient(flash.x, flash.y, 0, flash.x, flash.y, radius);
        gradient.addColorStop(0, rgba(flash.color, 0.5 * k));
        gradient.addColorStop(0.35, rgba(flash.color, 0.2 * k));
        gradient.addColorStop(1, rgba(flash.color, 0));
        fctx.fillStyle = gradient;
        fctx.beginPath();
        fctx.arc(flash.x, flash.y, radius, 0, Math.PI * 2);
        fctx.fill();
      }

      for (const rocket of rockets) {
        const grad = fctx.createLinearGradient(rocket.x, rocket.y, rocket.x - rocket.vx * 6, rocket.y - rocket.vy * 6);
        grad.addColorStop(0, 'rgba(255, 236, 200, 0.95)');
        grad.addColorStop(1, 'rgba(255, 180, 150, 0)');
        fctx.strokeStyle = grad;
        fctx.lineWidth = 2.4;
        fctx.lineCap = 'round';
        fctx.beginPath();
        fctx.moveTo(rocket.x, rocket.y);
        fctx.lineTo(rocket.x - rocket.vx * 6, rocket.y - rocket.vy * 6);
        fctx.stroke();
        fctx.fillStyle = 'rgba(255, 244, 220, 0.95)';
        fctx.beginPath();
        fctx.arc(rocket.x, rocket.y, 2, 0, Math.PI * 2);
        fctx.fill();
      }

      for (const spark of sparks) {
        const k = Math.max(0, spark.life / spark.maxLife);
        let alpha = Math.pow(k, 1.25);
        if (spark.twinkle) alpha *= 0.62 + 0.38 * Math.sin(spark.life * 0.55 + spark.phase);
        if (alpha <= 0.01) continue;
        fctx.strokeStyle = rgba(spark.color, alpha);
        fctx.lineWidth = spark.size;
        fctx.lineCap = 'round';
        fctx.beginPath();
        fctx.moveTo(spark.x - spark.vx * 2.2, spark.y - spark.vy * 2.2);
        fctx.lineTo(spark.x, spark.y);
        fctx.stroke();
        fctx.fillStyle = rgba(spark.color, Math.min(1, alpha * 1.15));
        fctx.beginPath();
        fctx.arc(spark.x, spark.y, spark.size * 0.85, 0, Math.PI * 2);
        fctx.fill();
      }
      fctx.globalCompositeOperation = 'source-over';
    };

    const drawConfetti = () => {
      cctx.clearRect(0, 0, W, H);
      for (const piece of confetti) {
        const fade = Math.min(1, piece.life / 42);
        const flutter = Math.cos(piece.flip);
        cctx.save();
        cctx.translate(piece.x, piece.y);
        cctx.rotate(piece.rot);
        cctx.scale(1, Math.max(0.18, Math.abs(flutter)));
        cctx.globalAlpha = fade;
        cctx.fillStyle = rgba(piece.color, 0.95);
        if (piece.shape === 'circle') {
          cctx.beginPath();
          cctx.arc(0, 0, piece.w * 0.5, 0, Math.PI * 2);
          cctx.fill();
        } else if (piece.shape === 'ribbon') {
          cctx.beginPath();
          cctx.roundRect(-piece.w / 2, -piece.h / 2, piece.w, piece.h, piece.w / 2);
          cctx.fill();
          cctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
          cctx.beginPath();
          cctx.roundRect(-piece.w / 4, -piece.h / 2, piece.w / 4, piece.h, piece.w / 4);
          cctx.fill();
        } else {
          cctx.fillRect(-piece.w / 2, -piece.h / 2, piece.w, piece.h);
          cctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
          cctx.fillRect(-piece.w / 2, -piece.h / 2, piece.w, piece.h * 0.32);
        }
        cctx.restore();
      }
      cctx.globalAlpha = 1;
    };

    // ---------- simulation ----------
    const frame = (now: number) => {
      if (!running) return;
      const rawDt = last ? now - last : 16.667;
      last = now;
      const dt = Math.min(2.2, rawDt / 16.667);

      // Scheduled volley rockets.
      for (let i = pending.length - 1; i >= 0; i -= 1) {
        if (pending[i].at <= now) {
          const p = pending.splice(i, 1)[0];
          launchRocket(p.xRatio, p.targetRatio, p.shape, p.palette);
        }
      }

      // Ambient fireworks while the party is active.
      if (now >= nextLaunch) {
        const xRatio = rand(0.14, 0.86);
        const targetRatio = rand(0.14, 0.4);
        const shape: Shape = Math.random() < 0.3 ? 'heart' : Math.random() < 0.45 ? 'ring' : 'peony';
        launchRocket(xRatio, targetRatio, shape, pick(PALETTES));
        if (mode === 'finale' && Math.random() < 0.5) {
          launchRocket(rand(0.12, 0.88), rand(0.16, 0.42), 'peony', pick(PALETTES));
        }
        const base = mode === 'soft' ? 1900 : mode === 'party' ? 1250 : 850;
        nextLaunch = now + rand(base * 0.7, base * 1.35);
      }

      for (let i = rockets.length - 1; i >= 0; i -= 1) {
        const r = rockets[i];
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        if (r.y <= r.targetY || r.vy >= -0.4) {
          explode(r);
          rockets.splice(i, 1);
        }
      }

      for (let i = sparks.length - 1; i >= 0; i -= 1) {
        const s = sparks[i];
        s.vx *= Math.pow(s.friction, dt);
        s.vy = s.vy * Math.pow(s.friction, dt) + s.gravity * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.life -= dt;
        if (s.life <= 0 || s.y > H + 60 || s.x < -80 || s.x > W + 80) sparks.splice(i, 1);
      }

      for (let i = flashes.length - 1; i >= 0; i -= 1) {
        flashes[i].life -= dt;
        if (flashes[i].life <= 0) flashes.splice(i, 1);
      }

      for (let i = confetti.length - 1; i >= 0; i -= 1) {
        const c = confetti[i];
        c.vx *= Math.pow(c.drag, dt);
        c.vy = c.vy * Math.pow(c.drag, dt) + c.gravity * dt;
        c.swayPhase += c.swaySpeed * dt;
        c.x += c.vx * dt + Math.sin(c.swayPhase) * c.swayAmp * dt;
        c.y += c.vy * dt;
        c.rot += c.vr * dt;
        c.flip += c.flipSpeed * dt;
        c.life -= dt;
        if (c.life <= 0 || c.y > H + 40) confetti.splice(i, 1);
      }

      drawFireworks();
      drawConfetti();

      if (running && (rockets.length || sparks.length || confetti.length || pending.length)) {
        raf = window.requestAnimationFrame(frame);
      } else {
        // Idle: keep polling lightly for the next ambient launch only when active.
        raf = window.setTimeout(() => {
          if (running) raf = window.requestAnimationFrame(frame);
        }, 220) as unknown as number;
      }
    };

    const onResize = () => resize();
    const onVisibility = () => {
      if (document.hidden) {
        running = false;
        window.clearTimeout(raf);
        window.cancelAnimationFrame(raf);
      } else if (!running) {
        running = true;
        last = 0;
        raf = window.requestAnimationFrame(frame);
      }
    };

    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibility);
    raf = window.requestAnimationFrame(frame);

    return () => {
      running = false;
      window.clearTimeout(raf);
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      fctx.clearRect(0, 0, W, H);
      cctx.clearRect(0, 0, W, H);
    };
    // eventKey intentionally restarts the effect so each big moment gets its own volley.
  }, [active, mode, eventKey]);

  if (!active) return null;

  return (
    <>
      <canvas ref={fwRef} className="lv-fx-canvas lv-fx-fireworks" aria-hidden="true" />
      <canvas ref={cfRef} className="lv-fx-canvas lv-fx-confetti" aria-hidden="true" />
    </>
  );
}
