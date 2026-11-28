"use client";

// ============= OrnamentFrame — LUXURY GEOMETRIC =============
// Royal certificate / banknote-grade geometric frame for official A4 PDFs.
// Explicit SVG width/height attributes in px are required for html2canvas-pro.

const GOLD = "#D4AF37";
const BRONZE = "#0D1117";
const CHAMPAGNE = "#F5C542";
const PX = 96 / 25.4; // mm -> px @ 96dpi

interface OrnamentFrameProps {
  isLandscape?: boolean;
}

function KhatimStar({
  cx,
  cy,
  r,
  fill,
  fill2,
}: {
  cx: number;
  cy: number;
  r: number;
  fill: string;
  fill2?: string;
}) {
  const a = r * Math.SQRT2;
  return (
    <g>
      <rect
        x={cx - a / 2}
        y={cy - a / 2}
        width={a}
        height={a}
        fill={fill}
        transform={`rotate(45 ${cx} ${cy})`}
      />
      {fill2 ? <rect x={cx - a / 2} y={cy - a / 2} width={a} height={a} fill={fill2} /> : null}
    </g>
  );
}

function Diamond({
  cx,
  cy,
  r,
  fill,
}: {
  cx: number;
  cy: number;
  r: number;
  fill: string;
}) {
  return (
    <rect
      x={cx - r}
      y={cy - r}
      width={r * 2}
      height={r * 2}
      fill={fill}
      transform={`rotate(45 ${cx} ${cy})`}
    />
  );
}

function DiamondCrest({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  return (
    <g>
      <Diamond cx={cx} cy={cy} r={r} fill="url(#gold-metallic)" />
      <Diamond cx={cx} cy={cy} r={r * 0.72} fill="#FFFFFF" />
      <Diamond cx={cx} cy={cy} r={r * 0.5} fill={BRONZE} />
      <KhatimStar cx={cx} cy={cy} r={r * 0.34} fill={CHAMPAGNE} />
      <circle cx={cx + r * 0.86} cy={cy - r * 0.86} r={r * 0.09} fill={BRONZE} />
      <circle cx={cx - r * 0.86} cy={cy - r * 0.86} r={r * 0.09} fill={BRONZE} />
      <circle cx={cx + r * 0.86} cy={cy + r * 0.86} r={r * 0.09} fill={BRONZE} />
      <circle cx={cx - r * 0.86} cy={cy + r * 0.86} r={r * 0.09} fill={BRONZE} />
    </g>
  );
}

function CornerCrest({ cx, cy }: { cx: number; cy: number }) {
  const L = 4.1;
  const arm = 1.9;
  return (
    <g>
      <path
        d={`M ${cx - 3.4} ${cy + L} L ${cx - 3.4} ${cy - 3.4} L ${cx + L} ${cy - 3.4}`}
        fill="none"
        stroke="url(#gold-metallic)"
        strokeWidth={arm}
        strokeLinecap="square"
      />
      <path
        d={`M ${cx - 4.9} ${cy + L + 0.6} L ${cx - 4.9} ${cy - 4.9} L ${cx + L + 0.6} ${cy - 4.9}`}
        fill="none"
        stroke={BRONZE}
        strokeWidth={0.45}
      />
      <rect x={cx + L - 0.5} y={cy - 3.4 - 0.75} width={1.5} height={1.5} fill={BRONZE} />
      <rect x={cx - 3.4 - 0.75} y={cy + L - 0.5} width={1.5} height={1.5} fill={BRONZE} />
      <DiamondCrest cx={cx} cy={cy} r={3.1} />
    </g>
  );
}

function StarMedallion({ cx, cy }: { cx: number; cy: number }) {
  return (
    <g>
      <KhatimStar cx={cx} cy={cy} r={3.2} fill={GOLD} />
      <Diamond cx={cx} cy={cy} r={1.75} fill="#FFFFFF" />
      <Diamond cx={cx} cy={cy} r={1.0} fill={BRONZE} />
      <Diamond cx={cx - 6.2} cy={cy} r={1.5} fill={CHAMPAGNE} />
      <Diamond cx={cx + 6.2} cy={cy} r={1.5} fill={CHAMPAGNE} />
      <circle cx={cx - 9.0} cy={cy} r={0.6} fill={BRONZE} />
      <circle cx={cx + 9.0} cy={cy} r={0.6} fill={BRONZE} />
      <line x1={cx - 10.4} y1={cy} x2={cx - 14.5} y2={cy} stroke={GOLD} strokeWidth={1.1} />
      <line x1={cx + 10.4} y1={cy} x2={cx + 14.5} y2={cy} stroke={GOLD} strokeWidth={1.1} />
    </g>
  );
}

function DiamondStack({ cx, cy }: { cx: number; cy: number }) {
  return (
    <g>
      <DiamondCrest cx={cx} cy={cy} r={2.5} />
      <Diamond cx={cx} cy={cy - 4.6} r={1.3} fill={CHAMPAGNE} />
      <Diamond cx={cx} cy={cy + 4.6} r={1.3} fill={CHAMPAGNE} />
      <circle cx={cx} cy={cy - 7.0} r={0.55} fill={BRONZE} />
      <circle cx={cx} cy={cy + 7.0} r={0.55} fill={BRONZE} />
      <line x1={cx} y1={cy - 8.4} x2={cx} y2={cy - 12} stroke={GOLD} strokeWidth={1.0} />
      <line x1={cx} y1={cy + 8.4} x2={cx} y2={cy + 12} stroke={GOLD} strokeWidth={1.0} />
    </g>
  );
}

export function OrnamentFrame({ isLandscape = false }: OrnamentFrameProps) {
  const W = isLandscape ? 297 : 210;
  const H = isLandscape ? 210 : 297;

  const midX = W / 2;
  const midY = H / 2;
  const C = 10.1;

  const R1 = 8.6;
  const R2 = 11.7;

  const CORNER_ZONE = 20;
  const CENTER_ZONE_X = 17;
  const CENTER_ZONE_Y = 14;
  const STEP = 16.5;

  type ChainPos = { x: number; y: number };
  const chain: ChainPos[] = [];

  const chainAlong = (from: number, to: number, fixed: number, axis: "x" | "y") => {
    if (to - from < STEP) return;
    const n = Math.floor((to - from) / STEP);
    const start = from + (to - from - (n - 1) * STEP) / 2;
    for (let i = 0; i < n; i++) {
      const p = start + i * STEP;
      chain.push(axis === "x" ? { x: p, y: fixed } : { x: fixed, y: p });
    }
  };

  for (const y of [C, H - C]) {
    chainAlong(CORNER_ZONE, midX - CENTER_ZONE_X, y, "x");
    chainAlong(midX + CENTER_ZONE_X, W - CORNER_ZONE, y, "x");
  }
  for (const x of [C, W - C]) {
    chainAlong(CORNER_ZONE, midY - CENTER_ZONE_Y, x, "y");
    chainAlong(midY + CENTER_ZONE_Y, H - CORNER_ZONE, x, "y");
  }

  return (
    <svg
      width={Math.round(W * PX)}
      height={Math.round(H * PX)}
      viewBox={`0 0 ${W} ${H}`}
      style={{ position: "absolute", top: 0, left: 0, pointerEvents: "none", display: "block" }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="gold-metallic" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#7A4E0B" />
          <stop offset="18%" stopColor="#B8860B" />
          <stop offset="35%" stopColor="#D4AF37" />
          <stop offset="50%" stopColor="#FFF6BF" />
          <stop offset="65%" stopColor="#F5C542" />
          <stop offset="82%" stopColor="#B8860B" />
          <stop offset="100%" stopColor="#7A4E0B" />
        </linearGradient>
        <linearGradient id="gold-h" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#7A4E0B" />
          <stop offset="25%" stopColor="#D4AF37" />
          <stop offset="50%" stopColor="#FFF6BF" />
          <stop offset="75%" stopColor="#D4AF37" />
          <stop offset="100%" stopColor="#7A4E0B" />
        </linearGradient>
      </defs>

      <rect
        x={R1}
        y={R1}
        width={W - 2 * R1}
        height={H - 2 * R1}
        fill="none"
        stroke="url(#gold-metallic)"
        strokeWidth={1.4}
      />
      <rect
        x={R2}
        y={R2}
        width={W - 2 * R2}
        height={H - 2 * R2}
        fill="none"
        stroke={BRONZE}
        strokeWidth={0.45}
      />

      <CornerCrest cx={C} cy={C} />
      <g transform={`translate(${W} 0) scale(-1 1)`}>
        <CornerCrest cx={C} cy={C} />
      </g>
      <g transform={`translate(0 ${H}) scale(1 -1)`}>
        <CornerCrest cx={C} cy={C} />
      </g>
      <g transform={`translate(${W} ${H}) scale(-1 -1)`}>
        <CornerCrest cx={C} cy={C} />
      </g>

      {chain.map((p, i) => (
        <g key={`ch-${i}`}>
          <Diamond cx={p.x} cy={p.y} r={1.15} fill="url(#gold-metallic)" />
          <Diamond cx={p.x} cy={p.y} r={0.45} fill="#FFFFFF" />
        </g>
      ))}

      <StarMedallion cx={midX} cy={C} />
      <StarMedallion cx={midX} cy={H - C} />
      <DiamondStack cx={C} cy={midY} />
      <DiamondStack cx={W - C} cy={midY} />
    </svg>
  );
}

export function OrnamentDivider({ widthMm = 64, tone = GOLD }: { widthMm?: number; tone?: string }) {
  const h = 7.5;
  const w = widthMm;
  const cx = w / 2;
  const cy = h / 2;
  const isDefaultGold = tone === GOLD;
  const activeTone = isDefaultGold ? "url(#divider-gold)" : tone;

  const CHAIN_FROM = 5.5;
  const CHAIN_TO = cx - 9.5;
  const STEP = 5.2;
  type Motif = { x: number; r: number; kind: "diamond" | "dot" };
  const leftMotifs: Motif[] = [];
  const span = CHAIN_TO - CHAIN_FROM;
  if (span >= STEP) {
    const n = Math.floor(span / STEP);
    const start = CHAIN_FROM + (span - (n - 1) * STEP) / 2;
    for (let i = 0; i < n; i++) {
      const isDiamond = i % 2 === 0;
      leftMotifs.push({
        x: start + i * STEP,
        r: isDiamond ? 0.85 : 0.42,
        kind: isDiamond ? "diamond" : "dot",
      });
    }
  }
  const motifs: Motif[] = [
    ...leftMotifs,
    ...leftMotifs
      .slice()
      .reverse()
      .map((m) => ({ ...m, x: w - m.x })),
  ];

  return (
    <svg
      width={Math.round(w * PX)}
      height={Math.round(h * PX)}
      viewBox={`0 0 ${w} ${h}`}
      style={{ display: "block", margin: "0 auto" }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="divider-gold" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#7A4E0B" />
          <stop offset="18%" stopColor="#B8860B" />
          <stop offset="35%" stopColor="#D4AF37" />
          <stop offset="50%" stopColor="#FFF6BF" />
          <stop offset="65%" stopColor="#F5C542" />
          <stop offset="82%" stopColor="#B8860B" />
          <stop offset="100%" stopColor="#7A4E0B" />
        </linearGradient>
      </defs>

      <line x1={2.5} y1={cy - 1.1} x2={w - 2.5} y2={cy - 1.1} stroke={activeTone} strokeWidth={1.2} />
      <line x1={2.5} y1={cy + 1.1} x2={w - 2.5} y2={cy + 1.1} stroke={activeTone} strokeWidth={0.65} />
      <rect x={2.5 - 0.7} y={cy - 0.7} width={1.4} height={1.4} fill={activeTone} />
      <rect x={w - 2.5 - 0.7} y={cy - 0.7} width={1.4} height={1.4} fill={activeTone} />
      <KhatimStar cx={cx} cy={cy} r={2.5} fill={activeTone} />
      <Diamond cx={cx} cy={cy} r={1.3} fill="#FFFFFF" />
      <Diamond cx={cx} cy={cy} r={0.75} fill={activeTone} />
      <Diamond cx={cx - 4.3} cy={cy} r={1.15} fill={activeTone} />
      <Diamond cx={cx + 4.3} cy={cy} r={1.15} fill={activeTone} />
      <circle cx={cx - 6.5} cy={cy} r={0.5} fill={activeTone} />
      <circle cx={cx + 6.5} cy={cy} r={0.5} fill={activeTone} />
      {motifs.map((m, i) =>
        m.kind === "diamond" ? (
          <Diamond key={`dc-${i}`} cx={m.x} cy={cy} r={m.r} fill={activeTone} />
        ) : (
          <circle key={`dt-${i}`} cx={m.x} cy={cy} r={m.r} fill={activeTone} />
        )
      )}
    </svg>
  );
}

export const ScrollDivider = OrnamentDivider;
