import { useCallback, useEffect, useRef, useState } from 'react';

interface Props {
  onClose: () => void;
}

const CANVAS_W = 280;
const CANVAS_H = 180;
const ROLL_DURATION = 1200;
const DICE_DELAY = 130;

const LAYOUTS: Record<number, { cx: number[]; r: number }> = {
  1: { cx: [140],       r: 50 },
  2: { cx: [82, 198],   r: 38 },
};

// Dot positions [col, row] in a 3×2 grid (col 0-1, row 0-2), center=0.5
const DOTS: Record<number, [number, number][]> = {
  1: [[0.5, 1]],
  2: [[1, 0],   [0, 2]],
  3: [[1, 0],   [0.5, 1], [0, 2]],
  4: [[0, 0],   [1, 0],   [0, 2],  [1, 2]],
  5: [[0, 0],   [1, 0],   [0.5, 1],[0, 2],  [1, 2]],
  6: [[0, 0],   [1, 0],   [0, 1],  [1, 1],  [0, 2],  [1, 2]],
};

interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; decay: number; color: string; size: number;
}

const DIE_THEMES = [
  { body: ['#2a4a8e', '#1a3068', '#0e1e44'], border: '#3a60bb' }, // blue
  { body: ['#7a2a3e', '#5a1828', '#3a0e18'], border: '#bb3a5a' }, // crimson
];

function drawDie(
  ctx: CanvasRenderingContext2D,
  cx: number, groundY: number, size: number,
  arcY: number,
  rotZ: number, // roll angle for spinning
  face: number, // 1-6 currently showing
  done: boolean,
  dieIndex = 0,
) {
  const cy = groundY + arcY;
  const r = size / 2;
  const cornerR = size * 0.18;

  // Ground shadow
  const shadowH = 1 - Math.abs(arcY) / 80;
  ctx.save();
  ctx.translate(cx, groundY + 5);
  ctx.scale(0.5 + 0.5 * shadowH, 0.18);
  const sg = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.2);
  sg.addColorStop(0, `rgba(0,0,0,${0.05 + 0.35 * shadowH})`);
  sg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.2, 0, Math.PI * 2);
  ctx.fillStyle = sg;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(cx, cy);
  if (!done) ctx.rotate(rotZ);

  // Die body — rounded rect
  const roundRect = (w: number, h: number, cr: number) => {
    ctx.beginPath();
    ctx.moveTo(-w / 2 + cr, -h / 2);
    ctx.lineTo(w / 2 - cr, -h / 2);
    ctx.arcTo(w / 2, -h / 2, w / 2, -h / 2 + cr, cr);
    ctx.lineTo(w / 2, h / 2 - cr);
    ctx.arcTo(w / 2, h / 2, w / 2 - cr, h / 2, cr);
    ctx.lineTo(-w / 2 + cr, h / 2);
    ctx.arcTo(-w / 2, h / 2, -w / 2, h / 2 - cr, cr);
    ctx.lineTo(-w / 2, -h / 2 + cr);
    ctx.arcTo(-w / 2, -h / 2, -w / 2 + cr, -h / 2, cr);
    ctx.closePath();
  };

  const theme = DIE_THEMES[dieIndex % DIE_THEMES.length];
  roundRect(size, size, cornerR);
  const bg = ctx.createLinearGradient(-r, -r, r * 0.5, r * 0.5);
  bg.addColorStop(0, theme.body[0]);
  bg.addColorStop(0.5, theme.body[1]);
  bg.addColorStop(1, theme.body[2]);
  ctx.fillStyle = bg;
  ctx.fill();

  // Border
  roundRect(size, size, cornerR);
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Done glow
  if (done) {
    roundRect(size, size, cornerR);
    ctx.strokeStyle = 'rgba(255,215,0,0.55)';
    ctx.lineWidth = 2.5;
    ctx.shadowColor = '#ffd700';
    ctx.shadowBlur = 10;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // Dots
  const dotPositions = DOTS[face] ?? [];
  const pad = size * 0.18;
  const cellW = (size - pad * 2) / 2;
  const cellH = (size - pad * 2) / 3;
  const dotR = size * 0.082;

  for (const [col, row] of dotPositions) {
    const dx = -r + pad + col * cellW + cellW / 2;
    const dy = -r + pad + row * cellH + cellH / 2;
    const dg = ctx.createRadialGradient(dx - dotR * 0.3, dy - dotR * 0.3, 0, dx, dy, dotR);
    dg.addColorStop(0, 'rgba(255,255,255,1)');
    dg.addColorStop(1, 'rgba(200,210,255,0.85)');
    ctx.beginPath();
    ctx.arc(dx, dy, dotR, 0, Math.PI * 2);
    ctx.fillStyle = dg;
    ctx.fill();
  }

  // Specular highlight
  const hl = ctx.createRadialGradient(-r * 0.4, -r * 0.45, 0, -r * 0.1, -r * 0.15, r * 0.9);
  hl.addColorStop(0, 'rgba(255,255,255,0.35)');
  hl.addColorStop(0.6, 'rgba(255,255,255,0.06)');
  hl.addColorStop(1, 'rgba(255,255,255,0)');
  roundRect(size, size, cornerR);
  ctx.fillStyle = hl;
  ctx.fill();

  ctx.restore();
}

function spawnParticles(cx: number, cy: number, out: Particle[]) {
  const colors = ['#ffd700', '#4488ff', '#88aaff', '#ffffff', '#aaccff'];
  for (let i = 0; i < 20; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 1.0 + Math.random() * 2.5;
    out.push({
      x: cx, y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 1.2,
      life: 1, decay: 0.026 + Math.random() * 0.018,
      color: colors[Math.floor(Math.random() * colors.length)],
      size: 2 + Math.random() * 3,
    });
  }
}

export function DiceRoll({ onClose }: Props) {
  const [diceCount, setDiceCount] = useState(1);
  const [results, setResults] = useState<number[] | null>(null);
  const [isRolling, setIsRolling] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const startTimeRef = useRef<number>(0);
  const preResults = useRef<number[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const firedRef = useRef<boolean[]>([]);
  const diceCountRef = useRef(diceCount);
  useEffect(() => { diceCountRef.current = diceCount; }, [diceCount]);

  const drawFrame = useCallback((now: number) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const count = diceCountRef.current;
    const layout = LAYOUTS[count];
    const groundY = CANVAS_H - layout.r - 8;

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    let allDone = true;

    for (let i = 0; i < count; i++) {
      const dieStart = startTimeRef.current + i * DICE_DELAY;
      const elapsed = now - dieStart;
      const progress = Math.max(0, Math.min(1, elapsed / ROLL_DURATION));
      if (progress < 1) allDone = false;

      // Roll in from the right: ease-out horizontal slide
      const eased = 1 - Math.pow(1 - progress, 3);
      const offsetX = (1 - eased) * (CANVAS_W * 0.5 + layout.r * 2);

      // Damped 3-bounce: height decays as (1-t), frequency = 3 bumps
      const arcY = progress < 1
        ? -68 * Math.abs(Math.sin(progress * Math.PI * 3)) * Math.pow(1 - progress, 1.0)
        : 0;

      // Clockwise spin that eases out (~3.5 rotations)
      const rotZ = eased * Math.PI * 7;

      // Cycle through faces while rolling fast, snap to result before slowdown
      const face = progress > 0.55
        ? preResults.current[i] ?? 1
        : (Math.floor(rotZ / (Math.PI / 2)) % 6) + 1;

      if (progress === 1 && !firedRef.current[i]) {
        firedRef.current[i] = true;
        spawnParticles(layout.cx[i], groundY, particlesRef.current);
      }

      ctx.save();
      ctx.translate(offsetX, 0);
      drawDie(ctx, layout.cx[i], groundY, layout.r * 2, arcY, rotZ, face, progress === 1, i);
      ctx.restore();
    }

    // Update → filter → draw（filterより先にlifeを減らすことで負の半径を防ぐ）
    for (const p of particlesRef.current) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.12; p.life -= p.decay;
    }
    particlesRef.current = particlesRef.current.filter((p) => p.life > 0);
    for (const p of particlesRef.current) {
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (!allDone || particlesRef.current.length > 0) {
      rafRef.current = requestAnimationFrame(drawFrame);
    } else {
      setIsRolling(false);
      setResults([...preResults.current]);
    }
  }, []);

  const roll = useCallback(() => {
    if (isRolling) return;
    const count = diceCountRef.current;
    preResults.current = Array.from({ length: count }, () => Math.floor(Math.random() * 6) + 1);
    firedRef.current = Array(count).fill(false);
    particlesRef.current = [];
    setResults(null);
    setIsRolling(true);
    startTimeRef.current = performance.now();
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(drawFrame);
  }, [isRolling, drawFrame]);

  // Idle draw
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || isRolling) return;

    const count = diceCountRef.current;
    const layout = LAYOUTS[count];
    const groundY = CANVAS_H - layout.r - 8;
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    for (let i = 0; i < count; i++) {
      const result = results?.[i] ?? null;
      if (result) {
        drawDie(ctx, layout.cx[i], groundY, layout.r * 2, 0, 0, result, true, i);
      } else {
        // Placeholder
        const size = layout.r * 2;
        const r = size / 2;
        const cr = size * 0.18;
        ctx.save();
        ctx.translate(layout.cx[i], groundY);
        ctx.beginPath();
        ctx.moveTo(-r + cr, -r);
        ctx.lineTo(r - cr, -r); ctx.arcTo(r, -r, r, -r + cr, cr);
        ctx.lineTo(r, r - cr);  ctx.arcTo(r, r, r - cr, r, cr);
        ctx.lineTo(-r + cr, r); ctx.arcTo(-r, r, -r, r - cr, cr);
        ctx.lineTo(-r, -r + cr);ctx.arcTo(-r, -r, -r + cr, -r, cr);
        ctx.closePath();
        ctx.fillStyle = '#12122a';
        ctx.fill();
        ctx.strokeStyle = '#2d2d4e';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.font = `900 ${Math.round(r * 0.7)}px 'Segoe UI', sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('？', 0, 1);
        ctx.restore();
      }
    }
  }, [diceCount, results, isRolling]);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const total = results?.reduce((a, b) => a + b, 0) ?? null;

  return (
    <div style={s.overlay} onClick={onClose}>
      <div style={s.dialog} onClick={(e) => e.stopPropagation()}>
        <button style={s.closeX} onClick={onClose}>✕</button>
        <div style={s.title}>ダイスロール</div>

        <div style={s.countSelector}>
          {[1, 2].map((n) => (
            <button
              key={n}
              style={{ ...s.countBtn, ...(diceCount === n ? s.countBtnActive : {}) }}
              onClick={() => { if (!isRolling) { setDiceCount(n); setResults(null); } }}
            >
              {n}個
            </button>
          ))}
        </div>

        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          style={{ display: 'block', maxWidth: '100%', maxHeight: '38dvh', aspectRatio: `${CANVAS_W} / ${CANVAS_H}`, width: 'auto', height: 'auto' }}
        />

        <div style={s.resultRow}>
          {results && !isRolling ? (
            <div style={s.resultSummary}>
              <span style={s.resultValues}>{results.join('  +  ')}</span>
              {diceCount > 1 && <span style={s.resultTotal}>＝ {total}</span>}
            </div>
          ) : (
            <span style={s.resultPlaceholder}>
              {isRolling ? '…' : 'ダイスを振ってください'}
            </span>
          )}
        </div>

        <div style={s.actions}>
          <button style={s.rollBtn} onClick={roll} disabled={isRolling}>
            {isRolling ? '振り中…' : results ? 'もう一度' : `${diceCount}個振る`}
          </button>
        </div>
      </div>
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  overlay: {
    position: 'fixed', inset: 0,
    backgroundColor: 'rgba(0,0,0,0.65)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    zIndex: 200,
  },
  dialog: {
    position: 'relative',
    backgroundColor: '#1a1a2e',
    border: '1px solid #2d2d4e',
    borderRadius: 20,
    padding: '8px 16px 10px',
    width: '92%', maxWidth: 460,
    display: 'flex', flexDirection: 'column', alignItems: 'center',
    gap: 6,
  },
  closeX: {
    position: 'absolute', top: 8, right: 10,
    background: 'none', border: 'none',
    color: '#555', fontSize: 16, cursor: 'pointer', lineHeight: 1, padding: '2px 4px',
  },
  title: { fontSize: 15, fontWeight: 700, color: '#eee', letterSpacing: 1 },
  countSelector: { display: 'flex', gap: 8 },
  countBtn: {
    padding: '5px 20px', borderRadius: 20,
    border: '1px solid #2d2d4e', backgroundColor: 'transparent',
    color: '#666', fontSize: 13, cursor: 'pointer', fontWeight: 600,
  },
  countBtnActive: { border: '1px solid #ffd700', backgroundColor: '#ffd70022', color: '#ffd700' },
  resultRow: { minHeight: 20, display: 'flex', alignItems: 'center', justifyContent: 'center' },
  resultSummary: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' as const, justifyContent: 'center' },
  resultValues: { fontSize: 22, fontWeight: 900, color: '#ffd700', fontVariantNumeric: 'tabular-nums', letterSpacing: 2 },
  resultTotal: { fontSize: 16, fontWeight: 700, color: '#aaa', fontVariantNumeric: 'tabular-nums' },
  resultPlaceholder: { fontSize: 12, color: '#444' },
  actions: { display: 'flex', flexDirection: 'column', gap: 8, width: '100%' },
  rollBtn: {
    padding: '7px 0', borderRadius: 12, border: 'none',
    backgroundColor: '#ffd700', color: '#000',
    fontSize: 14, fontWeight: 700, cursor: 'pointer', width: '100%',
  },
};
