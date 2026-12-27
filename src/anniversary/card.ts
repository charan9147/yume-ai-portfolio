import { tierForScore } from '../../shared/love-data.js';

/**
 * Anniversary keepsake card — rendered at 1080×1350 on a canvas so both
 * partners can save the exact same bespoke keepsake as a PNG.
 */

export interface CardData {
  names: { p1: string; p2: string };
  score: number;
  matchedCount: number;
  matches: boolean[];
  completedCount: number;
  dateText: string;
  roomCode: string;
}

const CARD_W = 1080;
const CARD_H = 1350;

const FONT_SCRIPT = "'Great Vibes', 'Brush Script MT', cursive";
const FONT_SERIF = "'Cormorant Garamond', Georgia, 'Times New Roman', serif";
const FONT_SANS = "'Manrope', 'Segoe UI', Arial, sans-serif";

type Ctx = CanvasRenderingContext2D;

function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

/** Classic parametric heart, centred at (cx, cy) with the given width. */
function traceHeart(ctx: Ctx, cx: number, cy: number, width: number, steps = 90): void {
  const s = width / 2;
  ctx.beginPath();
  for (let i = 0; i <= steps; i += 1) {
    const t = (i / steps) * Math.PI * 2;
    const hx = 16 * Math.sin(t) ** 3;
    const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    const x = cx + (hx / 16) * s;
    const y = cy + ((hy / 16) - 0.16) * s;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function fillHeart(ctx: Ctx, cx: number, cy: number, width: number, fill: string | CanvasGradient): void {
  traceHeart(ctx, cx, cy, width);
  ctx.fillStyle = fill;
  ctx.fill();
}

function fitFont(
  ctx: Ctx,
  text: string,
  maxWidth: number,
  weight: number | string,
  startSize: number,
  family: string,
  style = ''
): number {
  let size = startSize;
  for (; size > 14; size -= 2) {
    ctx.font = `${style} ${weight} ${size}px ${family}`.trim();
    if (ctx.measureText(text).width <= maxWidth) break;
  }
  return size;
}

function wrapLines(ctx: Ctx, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Draw text with manual letter spacing (works in every browser). */
function spacedText(
  ctx: Ctx,
  text: string,
  cx: number,
  y: number,
  spacing: number,
  align: 'center' | 'left' = 'center'
): void {
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((sum, w) => sum + w, 0) + spacing * Math.max(0, chars.length - 1);
  let x = align === 'center' ? cx - total / 2 : cx;
  const previousAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  chars.forEach((ch, i) => {
    ctx.fillText(ch, x, y);
    x += widths[i] + spacing;
  });
  ctx.textAlign = previousAlign;
}

function drawCrown(ctx: Ctx, cx: number, top: number, w: number): void {
  const h = w * 0.62;
  const left = cx - w / 2;
  const right = cx + w / 2;
  const gold = ctx.createLinearGradient(0, top, 0, top + h);
  gold.addColorStop(0, '#fff4c9');
  gold.addColorStop(0.45, '#eec46a');
  gold.addColorStop(1, '#b37e2c');

  ctx.save();
  ctx.shadowColor = 'rgba(90, 10, 32, 0.25)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = gold;
  ctx.strokeStyle = '#8f611d';
  ctx.lineWidth = 3.5;
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(left + w * 0.1, top + h * 0.72);
  ctx.lineTo(left, top + h * 0.12);
  ctx.lineTo(cx - w * 0.18, top + h * 0.44);
  ctx.lineTo(cx, top);
  ctx.lineTo(cx + w * 0.18, top + h * 0.44);
  ctx.lineTo(right, top + h * 0.12);
  ctx.lineTo(right - w * 0.1, top + h * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  rr(ctx, left + w * 0.1, top + h * 0.68, w * 0.8, h * 0.25, h * 0.09);
  ctx.fill();
  ctx.stroke();

  ctx.shadowColor = 'transparent';
  // Jewels
  ctx.fillStyle = '#e2557a';
  ctx.beginPath();
  ctx.arc(cx, top + h * 0.79, w * 0.045, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff3c9';
  ctx.beginPath();
  ctx.arc(cx, top, w * 0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#c99a4b';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
}

async function ensureFonts(): Promise<void> {
  try {
    if (typeof document !== 'undefined' && 'fonts' in document) {
      await Promise.all([
        document.fonts.load('400 90px "Great Vibes"'),
        document.fonts.load('600 70px "Cormorant Garamond"'),
        document.fonts.load('700 100px "Cormorant Garamond"'),
        document.fonts.load('italic 500 40px "Cormorant Garamond"'),
        document.fonts.load('500 27px "Manrope"'),
        document.fonts.load('600 23px "Manrope"'),
        document.fonts.load('700 22px "Manrope"'),
        document.fonts.ready,
      ]);
    }
  } catch {
    // Fallback fonts still produce a lovely card offline.
  }
}

export async function renderAnniversaryCard(data: CardData): Promise<Blob> {
  await ensureFonts();

  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser did not allow the card to be painted.');

  const tier = tierForScore(data.score);
  const soulmate = tier.id === 'soulmate';

  /* ---------------- Background ---------------- */
  const bg = ctx.createLinearGradient(0, 0, 160, CARD_H);
  bg.addColorStop(0, '#fffaf4');
  bg.addColorStop(0.45, '#ffeeeb');
  bg.addColorStop(1, '#f8c8d3');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  const glow = (x: number, y: number, r: number, color: string) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
  };
  glow(90, 110, 560, 'rgba(247, 168, 186, 0.55)');
  glow(1000, 240, 520, 'rgba(233, 199, 126, 0.5)');
  glow(540, 1380, 720, 'rgba(179, 18, 58, 0.2)');
  glow(120, 1260, 420, 'rgba(255, 255, 255, 0.55)');

  /* ---------------- Soft floating hearts & sparkles ---------------- */
  const decorations: Array<[number, number, number, number, string]> = [
    [120, 200, 74, 0.2, '#e2557a'],
    [962, 176, 58, 0.2, '#d4a24c'],
    [86, 640, 54, 0.16, '#e2557a'],
    [996, 590, 84, 0.15, '#e2557a'],
    [120, 1010, 62, 0.14, '#c99a4b'],
    [966, 1090, 72, 0.16, '#e2557a'],
    [212, 1220, 40, 0.16, '#d4a24c'],
    [916, 268, 34, 0.22, '#f2a5b7'],
    [160, 470, 30, 0.24, '#f2a5b7'],
    [930, 770, 36, 0.2, '#d4a24c'],
    [106, 840, 34, 0.22, '#e9a0b1'],
    [978, 1218, 30, 0.26, '#e9c77e'],
  ];
  for (const [x, y, size, alpha, color] of decorations) {
    ctx.save();
    ctx.globalAlpha = alpha;
    fillHeart(ctx, x, y, size, color);
    ctx.restore();
  }
  const sparkles: Array<[number, number, number]> = [
    [180, 132, 9],
    [886, 118, 7],
    [886, 442, 10],
    [176, 478, 8],
    [948, 900, 9],
    [124, 1120, 8],
    [790, 1236, 7],
    [248, 1134, 6],
  ];
  ctx.fillStyle = '#d9ae5d';
  for (const [x, y, r] of sparkles) {
    ctx.save();
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r * 0.28, y - r * 0.28);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x + r * 0.28, y + r * 0.28);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r * 0.28, y + r * 0.28);
    ctx.lineTo(x - r, y);
    ctx.lineTo(x - r * 0.28, y - r * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* ---------------- Double gold frame ---------------- */
  const frameGradient = ctx.createLinearGradient(38, 38, CARD_W - 38, CARD_H - 38);
  frameGradient.addColorStop(0, '#f1d597');
  frameGradient.addColorStop(0.35, '#c99a4b');
  frameGradient.addColorStop(0.65, '#f6e2b3');
  frameGradient.addColorStop(1, '#b9883c');
  rr(ctx, 40, 40, CARD_W - 80, CARD_H - 80, 44);
  ctx.strokeStyle = frameGradient;
  ctx.lineWidth = 4;
  ctx.stroke();

  rr(ctx, 58, 58, CARD_W - 116, CARD_H - 116, 32);
  ctx.strokeStyle = 'rgba(179, 18, 58, 0.22)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  /* ---------------- Header ---------------- */
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';

  // Small award-seal heart with little wings of gold
  fillHeart(ctx, 540, 110, 30, frameGradient);
  ctx.strokeStyle = 'rgba(201, 154, 75, 0.7)';
  ctx.lineWidth = 1.8;
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(540 + dir * 30, 110);
    ctx.lineTo(540 + dir * 120, 110);
    ctx.stroke();
    ctx.fillStyle = '#d4a24c';
    ctx.beginPath();
    ctx.arc(540 + dir * 128, 110, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#9a6a2a';
  ctx.font = `600 20px ${FONT_SANS}`;
  spacedText(ctx, 'OUR LOVE STORY · 2ND ANNIVERSARY EDITION', 540, 154, 5.5);

  // "Happy 2nd Anniversary" — script headline
  ctx.fillStyle = '#a3143d';
  ctx.font = `400 104px ${FONT_SCRIPT}`;
  ctx.fillText('Happy 2nd Anniversary', 540, 268);

  // Names with a gold heart between them
  const drawNames = () => {
    let size = 68;
    for (; size > 26; size -= 2) {
      ctx.font = `600 ${size}px ${FONT_SERIF}`;
      const w1 = ctx.measureText(data.names.p1).width;
      const w2 = ctx.measureText(data.names.p2).width;
      if (w1 + w2 + 96 <= 860) break;
    }
    ctx.font = `600 ${size}px ${FONT_SERIF}`;
    const w1 = ctx.measureText(data.names.p1).width;
    const w2 = ctx.measureText(data.names.p2).width;
    const gap = 84;
    const startX = 540 - (w1 + gap + w2) / 2;
    const baseline = 352;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#5a0a20';
    ctx.fillText(data.names.p1, startX, baseline);
    ctx.fillText(data.names.p2, startX + w1 + gap, baseline);
    fillHeart(ctx, startX + w1 + gap / 2, baseline - size * 0.3, 34, frameGradient);
    ctx.textAlign = 'center';
  };
  drawNames();

  // Date line
  ctx.fillStyle = '#96672b';
  ctx.font = `600 21px ${FONT_SANS}`;
  spacedText(ctx, `CELEBRATED TOGETHER · ${data.dateText.toUpperCase()}`, 540, 406, 4.4);

  // Divider
  for (const dir of [-1, 1]) {
    const grad = ctx.createLinearGradient(540 + dir * 40, 0, 540 + dir * 250, 0);
    grad.addColorStop(0, 'rgba(201, 154, 75, 0.85)');
    grad.addColorStop(1, 'rgba(201, 154, 75, 0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(540 + dir * 44, 444);
    ctx.lineTo(540 + dir * 250, 444);
    ctx.stroke();
  }
  fillHeart(ctx, 540, 444, 26, '#c99a4b');

  /* ---------------- Score medallion ---------------- */
  const medalX = 540;
  const medalY = 604;
  const medalR = 140;

  const halo = ctx.createRadialGradient(medalX, medalY, medalR * 0.6, medalX, medalY, medalR * 1.65);
  halo.addColorStop(0, 'rgba(201, 154, 75, 0.32)');
  halo.addColorStop(1, 'rgba(201, 154, 75, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(medalX, medalY, medalR * 1.65, 0, Math.PI * 2);
  ctx.fill();

  // Gold ring
  const ringGrad = ctx.createLinearGradient(medalX - medalR, medalY - medalR, medalX + medalR, medalY + medalR);
  ringGrad.addColorStop(0, '#fff2c4');
  ringGrad.addColorStop(0.3, '#e2b45c');
  ringGrad.addColorStop(0.55, '#b9852f');
  ringGrad.addColorStop(0.8, '#f3d58f');
  ringGrad.addColorStop(1, '#c48f3a');
  ctx.save();
  ctx.shadowColor = 'rgba(125, 11, 40, 0.28)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = ringGrad;
  ctx.beginPath();
  ctx.arc(medalX, medalY, medalR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Wine centre
  const inner = ctx.createLinearGradient(medalX - 100, medalY - 120, medalX + 100, medalY + 120);
  inner.addColorStop(0, '#b3123c');
  inner.addColorStop(0.5, '#8a0e2d');
  inner.addColorStop(1, '#5a0a20');
  ctx.fillStyle = inner;
  ctx.beginPath();
  ctx.arc(medalX, medalY, medalR - 13, 0, Math.PI * 2);
  ctx.fill();

  const sheen = ctx.createRadialGradient(medalX - 46, medalY - 70, 6, medalX - 46, medalY - 70, 130);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.arc(medalX, medalY, medalR - 14, 0, Math.PI * 2);
  ctx.fill();

  // Score number
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff7ee';
  ctx.font = `700 108px ${FONT_SERIF}`;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.25)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 5;
  ctx.fillText(`${data.score}%`, medalX, medalY + 24);
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.fillStyle = '#f0cf85';
  ctx.font = `700 22px ${FONT_SANS}`;
  spacedText(ctx, 'MATCH', medalX, medalY + 70, 8);

  // Little stars on the ring
  for (const angle of [-Math.PI / 2, Math.PI * 0.78, Math.PI * 0.22]) {
    const sx = medalX + Math.cos(angle) * medalR;
    const sy = medalY + Math.sin(angle) * medalR;
    ctx.fillStyle = '#fff6d6';
    ctx.beginPath();
    ctx.arc(sx, sy, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  if (soulmate) drawCrown(ctx, medalX, 430, 144);

  /* ---------------- Tier pill ---------------- */
  const tierText = `${tier.emoji}  ${tier.title}`;
  ctx.font = `600 42px ${FONT_SERIF}`;
  const tierTextWidth = ctx.measureText(tierText).width;
  const pillW = Math.min(880, tierTextWidth + 92);
  const pillH = 72;
  const pillTop = 784;
  const pillGrad = ctx.createLinearGradient(540 - pillW / 2, 0, 540 + pillW / 2, 0);
  pillGrad.addColorStop(0, '#7d0b28');
  pillGrad.addColorStop(0.5, '#b3123c');
  pillGrad.addColorStop(1, '#7d0b28');
  ctx.save();
  ctx.shadowColor = 'rgba(125, 11, 40, 0.28)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 7;
  rr(ctx, 540 - pillW / 2, pillTop, pillW, pillH, pillH / 2);
  ctx.fillStyle = pillGrad;
  ctx.fill();
  ctx.restore();
  rr(ctx, 540 - pillW / 2 + 5, pillTop + 5, pillW - 10, pillH - 10, (pillH - 10) / 2);
  ctx.strokeStyle = 'rgba(243, 213, 143, 0.7)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = '#fff3d9';
  ctx.textBaseline = 'middle';
  ctx.fillText(tierText, 540, pillTop + pillH / 2 + 2);
  ctx.textBaseline = 'alphabetic';

  /* ---------------- Tagline + message ---------------- */
  const tagline = `“${tier.tagline}”`;
  const taglineSize = fitFont(ctx, tagline, 840, 500, 40, FONT_SERIF, 'italic');
  ctx.fillStyle = '#a13c58';
  ctx.font = `italic 500 ${taglineSize}px ${FONT_SERIF}`;
  ctx.fillText(tagline, 540, 912);

  ctx.fillStyle = '#52101f';
  ctx.font = `500 27px ${FONT_SANS}`;
  const lines = wrapLines(ctx, tier.message, 820).slice(0, 4);
  const lineHeight = 41;
  let cursorY = 964;
  for (const line of lines) {
    ctx.fillText(line, 540, cursorY);
    cursorY += lineHeight;
  }

  /* ---------------- 10 little hearts ---------------- */
  const heartsY = 1128;
  const heartW = 34;
  const heartGap = 13;
  const rowWidth = 10 * heartW + 9 * heartGap;
  const rowStart = 540 - rowWidth / 2;
  const heartFill = ctx.createLinearGradient(0, heartsY - 20, 0, heartsY + 20);
  heartFill.addColorStop(0, '#f0628a');
  heartFill.addColorStop(1, '#b3123c');
  for (let i = 0; i < 10; i += 1) {
    const cx = rowStart + heartW / 2 + i * (heartW + heartGap);
    if (data.matches[i]) {
      fillHeart(ctx, cx, heartsY, heartW, heartFill);
    } else {
      traceHeart(ctx, cx, heartsY, heartW);
      ctx.fillStyle = 'rgba(179, 18, 58, 0.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(179, 18, 58, 0.32)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  ctx.fillStyle = '#7c4352';
  ctx.font = `600 22px ${FONT_SANS}`;
  ctx.fillText(
    `Matched on ${data.matchedCount} of 10 answers  ·  ${data.completedCount} funny challenge${data.completedCount === 1 ? '' : 's'} completed`,
    540,
    1172
  );

  /* ---------------- Footer ---------------- */
  ctx.fillStyle = '#b3123c';
  ctx.font = `400 58px ${FONT_SCRIPT}`;
  ctx.fillText('Two hearts, one beautiful journey', 540, 1236);

  ctx.fillStyle = '#96672b';
  ctx.font = `600 18px ${FONT_SANS}`;
  spacedText(ctx, `HAPPY 2ND ANNIVERSARY  ·  ROOM ${data.roomCode}`, 540, 1278, 4.4);

  /* ---------------- Corner hearts ---------------- */
  for (const [cx, cy] of [
    [104, 104],
    [CARD_W - 104, 104],
    [104, CARD_H - 104],
    [CARD_W - 104, CARD_H - 104],
  ] as Array<[number, number]>) {
    fillHeart(ctx, cx, cy, 20, 'rgba(201, 154, 75, 0.75)');
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Could not create the card image.'));
    }, 'image/png');
  });
}

export function cardFileName(roomCode: string): string {
  return `our-2nd-anniversary-${roomCode}.png`;
}
