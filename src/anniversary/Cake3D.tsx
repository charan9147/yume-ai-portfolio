import { cx } from './utils';

/**
 * A two-tier anniversary cake drawn in SVG so it stays crisp at any size and
 * can be split cleanly down the middle. Each half renders the full cake behind
 * a clip-path; when `cut` is set the halves drift apart, the candles go out,
 * smoke curls up and a knife sweeps through once (`animate`).
 */
export default function Cake3D({
  cut,
  animate,
  crown = false,
}: {
  cut: boolean;
  animate: boolean;
  crown?: boolean;
}) {
  return (
    <div className={cx('lv-cake-stage', cut && 'is-cut', animate && 'is-animating', crown && 'has-crown')}>
      <CakeDefs />
      <div className="lv-cake-halo" aria-hidden="true" />
      <div className="lv-cake-plate" aria-hidden="true" />

      <div
        className="lv-cake-svg-wrap"
        role="img"
        aria-label={
          cut
            ? 'Our two-tier anniversary cake, cut in two, with the candles blown out'
            : 'Our two-tier anniversary cake with two lit candles, waiting for both partners to cut it'
        }
      >
        <div className="lv-cake-half lv-cake-half--left">
          <CakeArt crown={crown} />
        </div>
        <div className="lv-cake-half lv-cake-half--right">
          <CakeArt crown={crown} />
        </div>
        <div className="lv-cake-seam" aria-hidden="true" />
        <div className="lv-knife" aria-hidden="true">
          <span className="lv-knife-handle" />
          <span className="lv-knife-bolster" />
          <span className="lv-knife-blade" />
        </div>
      </div>
    </div>
  );
}

function CakeDefs() {
  return (
    <svg className="lv-cake-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="lv-g-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff3cc" />
          <stop offset="0.35" stopColor="#ecc56f" />
          <stop offset="0.66" stopColor="#c48f3a" />
          <stop offset="1" stopColor="#f6dd9a" />
        </linearGradient>

        <linearGradient id="lv-rose-tier" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#bf6f86" />
          <stop offset="0.08" stopColor="#e39dad" />
          <stop offset="0.3" stopColor="#f9cfd8" />
          <stop offset="0.48" stopColor="#fff0ef" />
          <stop offset="0.62" stopColor="#fbdde2" />
          <stop offset="0.84" stopColor="#eba9b8" />
          <stop offset="1" stopColor="#b9667e" />
        </linearGradient>

        <linearGradient id="lv-ivory-tier" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#cfab92" />
          <stop offset="0.1" stopColor="#efd7c1" />
          <stop offset="0.34" stopColor="#fff8ee" />
          <stop offset="0.52" stopColor="#fffdf8" />
          <stop offset="0.72" stopColor="#f8e6d5" />
          <stop offset="0.9" stopColor="#e8cab4" />
          <stop offset="1" stopColor="#c69f85" />
        </linearGradient>

        <radialGradient id="lv-top-rose" cx="0.42" cy="0.36" r="0.75">
          <stop offset="0" stopColor="#ffe9ed" />
          <stop offset="0.55" stopColor="#f9c3ce" />
          <stop offset="1" stopColor="#ee9db0" />
        </radialGradient>

        <linearGradient id="lv-flame-outer" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff7cf" />
          <stop offset="0.42" stopColor="#ffc44d" />
          <stop offset="1" stopColor="#ff6a2b" />
        </linearGradient>

        <radialGradient id="lv-flame-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffd27a" stopOpacity="0.7" />
          <stop offset="0.55" stopColor="#ffb04a" stopOpacity="0.28" />
          <stop offset="1" stopColor="#ffb04a" stopOpacity="0" />
        </radialGradient>

        <linearGradient id="lv-candle-shade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#b86a80" stopOpacity="0.45" />
          <stop offset="0.35" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="0.7" stopColor="#ffffff" stopOpacity="0.18" />
          <stop offset="1" stopColor="#a85b72" stopOpacity="0.5" />
        </linearGradient>

        <pattern id="lv-candle-pattern" width="11" height="11" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
          <rect width="11" height="11" fill="#fff7f0" />
          <rect width="4.6" height="11" fill="#ee8fa5" />
        </pattern>

        <filter id="lv-cake-shadow" x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0" dy="4" stdDeviation="3" floodColor="#7d0b28" floodOpacity="0.16" />
        </filter>
      </defs>
    </svg>
  );
}

function Star({ x, y, s = 1, delay = 0 }: { x: number; y: number; s?: number; delay?: number }) {
  return (
    <path
      d="M0 -9 L2.2 -2.2 L9 0 L2.2 2.2 L0 9 L-2.2 2.2 L-9 0 L-2.2 -2.2 Z"
      transform={`translate(${x} ${y}) scale(${s})`}
      fill="#f3d27f"
      className="lv-cake-sparkle"
      style={{ animationDelay: `${delay}s` }}
    />
  );
}

function Flame({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <g className="lv-flame">
        <circle cx="0" cy="122" r="30" fill="url(#lv-flame-glow)" />
        <path
          d="M0 103 C 7.5 114, 12.5 124, 4.2 133 C 2 136, -2 136, -4.2 133 C -12.5 124, -7.5 114, 0 103 Z"
          fill="url(#lv-flame-outer)"
        />
        <path
          d="M0 114 C 3.6 120, 5.6 126, 1.8 131 C 0.8 132.6, -0.8 132.6, -1.8 131 C -5.6 126, -3.6 120, 0 114 Z"
          fill="#fff7cf"
        />
      </g>
      <g className="lv-smoke">
        <circle cx="0" cy="128" r="3.4" />
        <circle cx="3.2" cy="115" r="4.4" />
        <circle cx="-2.4" cy="101" r="5.2" />
        <circle cx="3.8" cy="86" r="5.8" />
        <circle cx="-2.6" cy="71" r="6.4" />
      </g>
    </g>
  );
}

function CakeArt({ crown }: { crown: boolean }) {
  return (
    <svg viewBox="0 0 360 360" className="lv-cake-svg" aria-hidden="true" focusable="false">
      <g filter="url(#lv-cake-shadow)">
        {/* ---------------- Bottom tier (blush) ---------------- */}
        <path d="M58 232 L58 318 A122 16 0 0 0 302 318 L302 232 Z" fill="url(#lv-rose-tier)" />

        {/* Soft inner shading at the base */}
        <path
          d="M62 300 A120 15 0 0 0 298 316 L298 318 A122 16 0 0 1 62 318 Z"
          fill="#8f2a45"
          opacity="0.18"
        />

        {/* Gold ribbon around the bottom tier */}
        <path
          d="M58 292 A122 16 0 0 0 302 292 L302 303 A122 16 0 0 1 58 303 Z"
          fill="url(#lv-gold)"
        />
        <path
          d="M58 292 A122 16 0 0 0 302 292"
          fill="none"
          stroke="#fff3cc"
          strokeOpacity="0.7"
          strokeWidth="1.4"
        />
        {[92, 130, 180, 230, 268].map((px) => {
          const y = 292 + 16 * Math.sqrt(Math.max(0, 1 - ((px - 180) / 122) ** 2)) + 5.4;
          return <circle key={px} cx={px} cy={y} r="2.3" fill="#fff6da" fillOpacity="0.9" />;
        })}

        {/* Ivory glaze drips */}
        {(
          [
            [72, 14],
            [88, 26],
            [106, 18],
            [124, 34],
            [142, 16],
            [160, 28],
            [180, 20],
            [198, 32],
            [216, 16],
            [234, 26],
            [252, 18],
            [270, 30],
            [286, 14],
          ] as Array<[number, number]>
        ).map(([x, len]) => {
          const arc = 228 + 19 * Math.sqrt(Math.max(0, 1 - ((x - 180) / 121) ** 2));
          return (
            <line
              key={x}
              x1={x}
              y1={arc - 8}
              x2={x}
              y2={arc + len}
              stroke="#fffaf5"
              strokeWidth="15"
              strokeLinecap="round"
            />
          );
        })}
        <ellipse cx="180" cy="228" rx="123" ry="19" fill="#fffaf5" />
        <ellipse cx="168" cy="223" rx="76" ry="8" fill="#ffffff" opacity="0.55" />

        {/* Shadow cast by the top tier */}
        <ellipse cx="180" cy="231" rx="97" ry="13" fill="#7d0b28" opacity="0.14" />

        {/* ---------------- Top tier (vanilla) ---------------- */}
        <path d="M92 180 L92 222 A88 12 0 0 0 268 222 L268 180 Z" fill="url(#lv-ivory-tier)" />
        <path
          d="M95 212 A86 11 0 0 0 265 223 L265 224 A88 12 0 0 1 95 222 Z"
          fill="#8f2a45"
          opacity="0.12"
        />

        {/* Gold ribbon around the top tier */}
        <path
          d="M92 205 A88 12 0 0 0 268 205 L268 213 A88 12 0 0 1 92 213 Z"
          fill="url(#lv-gold)"
        />
        <path
          d="M92 205 A88 12 0 0 0 268 205"
          fill="none"
          stroke="#fff3cc"
          strokeOpacity="0.75"
          strokeWidth="1.2"
        />
        {[122, 151, 180, 209, 238].map((px) => {
          const y = 205 + 12 * Math.sqrt(Math.max(0, 1 - ((px - 180) / 88) ** 2)) + 4;
          return <circle key={px} cx={px} cy={y} r="2" fill="#fff6da" fillOpacity="0.92" />;
        })}

        {/* Rose glaze drips */}
        {(
          [
            [104, 12],
            [118, 22],
            [134, 14],
            [150, 26],
            [166, 12],
            [182, 20],
            [198, 14],
            [214, 24],
            [230, 12],
            [244, 20],
            [256, 10],
          ] as Array<[number, number]>
        ).map(([x, len]) => {
          const arc = 179 + 15 * Math.sqrt(Math.max(0, 1 - ((x - 180) / 87) ** 2));
          return (
            <line
              key={x}
              x1={x}
              y1={arc - 7}
              x2={x}
              y2={arc + len}
              stroke="#f497ad"
              strokeWidth="12"
              strokeLinecap="round"
            />
          );
        })}
        <ellipse cx="180" cy="178" rx="88" ry="15" fill="#f7a9bb" />
        <ellipse cx="180" cy="178" rx="88" ry="15" fill="url(#lv-top-rose)" opacity="0.92" />
        <ellipse cx="164" cy="173" rx="52" ry="6" fill="#ffffff" opacity="0.38" />

        {/* ---------------- Candles ---------------- */}
        {[140, 220].map((cxCandle) => (
          <g key={cxCandle}>
            <rect
              x={cxCandle - 5}
              y="142"
              width="10"
              height="43"
              rx="5"
              fill="url(#lv-candle-pattern)"
              stroke="#d98096"
              strokeWidth="0.9"
            />
            <rect x={cxCandle - 5} y="142" width="10" height="43" rx="5" fill="url(#lv-candle-shade)" />
            <line x1={cxCandle} y1="143" x2={cxCandle} y2="135" stroke="#7b4b3a" strokeWidth="1.6" strokeLinecap="round" />
          </g>
        ))}
        <Flame x={140} />
        <Flame x={220} />

        {/* ---------------- "2" topper ---------------- */}
        <rect x="178.6" y="124" width="2.8" height="48" rx="1.4" fill="url(#lv-gold)" />
        <text
          x="180"
          y="134"
          textAnchor="middle"
          fontFamily="'Great Vibes', 'Brush Script MT', cursive"
          fontSize="94"
          fill="url(#lv-gold)"
          stroke="#9a6a24"
          strokeWidth="0.7"
          paintOrder="stroke"
        >
          2
        </text>

        {crown ? (
          <g transform="translate(180 44)" className="lv-cake-crown">
            <path
              d="M-26 12 L-32 -14 L-13 0 L0 -26 L13 0 L32 -14 L26 12 Z"
              fill="url(#lv-gold)"
              stroke="#9c6a1f"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <rect x="-27" y="10" width="54" height="10" rx="4" fill="url(#lv-gold)" stroke="#9c6a1f" strokeWidth="1.8" />
            <circle cx="0" cy="4" r="3.2" fill="#e2557a" stroke="#fff3c9" strokeWidth="1.2" />
            <circle cx="-15" cy="6" r="2" fill="#b3123c" />
            <circle cx="15" cy="6" r="2" fill="#b3123c" />
            <circle cx="0" cy="-27" r="3" fill="#fff3c9" stroke="#c99a4b" strokeWidth="1.2" />
          </g>
        ) : null}
      </g>

      {/* Twinkling gold stars around the cake */}
      <Star x={58} y={96} s={0.9} delay={0} />
      <Star x={310} y={118} s={0.7} delay={0.6} />
      <Star x={44} y={196} s={0.65} delay={1.1} />
      <Star x={322} y={214} s={0.85} delay={0.3} />
      <Star x={294} y={70} s={0.55} delay={0.9} />
    </svg>
  );
}
