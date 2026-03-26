import { useCallback, useEffect, useRef, useState } from 'react';

interface Props {
  onClose: () => void;
}

type CoinResult = 'omote' | 'ura';

const CANVAS_W = 280;
const CANVAS_H = 190;
const FLIP_DURATION = 675;
const COIN_DELAY = 65;
const MAX_ARC = 80; // px upward

const LAYOUTS: Record<number, { cx: number[]; r: number }> = {
  1: { cx: [140],           r: 52 },
  2: { cx: [82, 198],       r: 40 },
  3: { cx: [52, 140, 228],  r: 32 },
};

interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; decay: number; color: string; size: number;
}

function drawCoin(
  ctx: CanvasRenderingContext2D,
  cx: number, groundY: number, radius: number,
  arcY: number,       // negative = upward offset
  rotAngle: number,
  face: CoinResult,   // which face is currently up
  done: boolean,
) {
  const cy = groundY + arcY;
  const absScale = Math.abs(Math.cos(rotAngle));
  const scaleX = done ? 1 : absScale;
  const isGold = face === 'omote';

  // --- Ground shadow ---
  const shadowOpacity = 0.05 + 0.35 * (1 + arcY / MAX_ARC);
  const shadowScaleX = 0.5 + 0.5 * (1 + arcY / MAX_ARC);
  ctx.save();
  ctx.translate(cx, groundY + 6);
  ctx.scale(shadowScaleX, 0.22);
  const sg = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 1.1);
  sg.addColorStop(0, `rgba(0,0,0,${shadowOpacity})`);
  sg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.1, 0, Math.PI * 2);
  ctx.fillStyle = sg;
  ctx.fill();
  ctx.restore();

  // --- Coin ---
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scaleX, 1);

  // Body gradient
  const bg = ctx.createRadialGradient(-radius * 0.3, -radius * 0.35, radius * 0.05, 0, 0, radius);
  if (isGold) {
    bg.addColorStop(0,   '#fff0a0');
    bg.addColorStop(0.3, '#e8b800');
    bg.addColorStop(0.7, '#b88a00');
    bg.addColorStop(1,   '#7a5c00');
  } else {
    bg.addColorStop(0,   '#f0f0ff');
    bg.addColorStop(0.3, '#a0a0be');
    bg.addColorStop(0.7, '#707088');
    bg.addColorStop(1,   '#3c3c50');
  }
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();

  // Rim
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.strokeStyle = isGold ? '#ffd700' : '#b0b0cc';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Engraved inner ring
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.77, 0, Math.PI * 2);
  ctx.strokeStyle = isGold ? 'rgba(120,80,0,0.5)' : 'rgba(80,80,110,0.4)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Character
  if (scaleX > 0.12) {
    ctx.save();
    ctx.scale(1 / scaleX, 1); // un-squish
    ctx.fillStyle = isGold ? 'rgba(55,35,0,0.92)' : 'rgba(235,235,255,0.92)';
    ctx.font = `900 ${Math.round(radius * 0.55)}px 'Segoe UI', Helvetica, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(face === 'omote' ? '表' : '裏', 0, 1);
    ctx.restore();
  }

  // Specular highlight
  const hl = ctx.createRadialGradient(-radius * 0.38, -radius * 0.4, 0, -radius * 0.1, -radius * 0.15, radius * 0.85);
  hl.addColorStop(0, 'rgba(255,255,255,0.52)');
  hl.addColorStop(0.5, 'rgba(255,255,255,0.12)');
  hl.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = hl;
  ctx.fill();

  // Edge glow when done
  if (done) {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.strokeStyle = isGold ? 'rgba(255,215,0,0.6)' : 'rgba(180,180,255,0.5)';
    ctx.lineWidth = 3;
    ctx.shadowColor = isGold ? '#ffd700' : '#aaaaff';
    ctx.shadowBlur = 10;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  ctx.restore();
}

function spawnParticles(cx: number, cy: number, isGold: boolean, out: Particle[]) {
  const colors = isGold
    ? ['#ffd700', '#ffec60', '#ffe090', '#fff0b0', '#c8a000']
    : ['#c0c0d8', '#e0e0f8', '#aaaacc', '#ffffff', '#8888aa'];
  for (let i = 0; i < 22; i++) {
    const angle = (Math.random() * Math.PI * 2);
    const speed = 1.2 + Math.random() * 2.8;
    out.push({
      x: cx, y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 1.5,
      life: 1,
      decay: 0.025 + Math.random() * 0.02,
      color: colors[Math.floor(Math.random() * colors.length)],
      size: 2 + Math.random() * 3,
    });
  }
}

export function CoinToss({ onClose }: Props) {
  const [coinCount, setCoinCount] = useState(1);
  const [results, setResults] = useState<(CoinResult | null)[] | null>(null);
  const [isFlipping, setIsFlipping] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const coinStartTimesRef = useRef<(number | null)[]>([]);
  const preResults = useRef<CoinResult[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const firedRef = useRef<boolean[]>([]);
  const doneFaceRef = useRef<(CoinResult | null)[]>([]);
  const coinCountRef = useRef(coinCount);
  useEffect(() => { coinCountRef.current = coinCount; }, [coinCount]);

  const drawFrame = useCallback((now: number) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const count = coinCountRef.current;
    const layout = LAYOUTS[count];
    const groundY = CANVAS_H - 55;

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    let anyInFlight = false;

    for (let i = 0; i < count; i++) {
      const coinStart = coinStartTimesRef.current[i];

      if (coinStart == null) {
        // Not in-flight: show done face or placeholder
        const doneFace = doneFaceRef.current[i];
        if (doneFace != null) {
          drawCoin(ctx, layout.cx[i], groundY, layout.r, 0, doneFace === 'omote' ? 0 : Math.PI, doneFace, true);
        } else {
          ctx.save();
          ctx.translate(layout.cx[i], groundY);
          const pg = ctx.createRadialGradient(-layout.r * 0.3, -layout.r * 0.3, 0, 0, 0, layout.r);
          pg.addColorStop(0, '#3a3a5e');
          pg.addColorStop(1, '#1a1a2e');
          ctx.beginPath();
          ctx.arc(0, 0, layout.r, 0, Math.PI * 2);
          ctx.fillStyle = pg;
          ctx.fill();
          ctx.strokeStyle = '#2d2d4e';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = 'rgba(255,255,255,0.25)';
          ctx.font = `900 ${Math.round(layout.r * 0.55)}px 'Segoe UI', sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('？', 0, 1);
          ctx.restore();
        }
        continue;
      }

      const elapsed = now - coinStart;
      const progress = Math.max(0, Math.min(1, elapsed / FLIP_DURATION));
      if (progress < 1) anyInFlight = true;

      const result = preResults.current[i] ?? 'omote';
      const totalRot = result === 'omote' ? 10 * Math.PI : 9 * Math.PI;
      const rotAngle = progress * totalRot;
      const arcY = -MAX_ARC * Math.sin(progress * Math.PI);
      const cosA = Math.cos(rotAngle);
      const face: CoinResult = cosA >= 0 ? 'omote' : 'ura';

      if (progress === 1 && !firedRef.current[i]) {
        firedRef.current[i] = true;
        doneFaceRef.current[i] = result;
        coinStartTimesRef.current[i] = null; // mark as done
        spawnParticles(layout.cx[i], groundY, result === 'omote', particlesRef.current);
      }

      drawCoin(ctx, layout.cx[i], groundY, layout.r, arcY, rotAngle, face, progress === 1);
    }

    // Update → filter → draw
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

    if (anyInFlight || particlesRef.current.length > 0) {
      rafRef.current = requestAnimationFrame(drawFrame);
    } else {
      setIsFlipping(false);
      setResults([...doneFaceRef.current]);
    }
  }, []);

  const flipCoin = useCallback((i: number) => {
    const count = coinCountRef.current;
    // Ensure arrays are sized
    if (coinStartTimesRef.current.length < count) {
      coinStartTimesRef.current = Array(count).fill(null);
      doneFaceRef.current = Array(count).fill(null);
      firedRef.current = Array(count).fill(false);
    }
    // Ignore if already in-flight
    if (coinStartTimesRef.current[i] != null) return;

    preResults.current[i] = Math.random() < 0.5 ? 'omote' : 'ura';
    firedRef.current[i] = false;
    doneFaceRef.current[i] = null;
    coinStartTimesRef.current[i] = performance.now();
    setIsFlipping(true);
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(drawFrame);
  }, [drawFrame]);

  const resetAll = useCallback((count: number) => {
    cancelAnimationFrame(rafRef.current);
    coinStartTimesRef.current = Array(count).fill(null);
    doneFaceRef.current = Array(count).fill(null);
    firedRef.current = Array(count).fill(false);
    particlesRef.current = [];
    setResults(null);
    setIsFlipping(false);
  }, []);

  const flip = useCallback(() => {
    if (isFlipping) return;
    const count = coinCountRef.current;
    const now = performance.now();

    // ？状態（未開始・未着地）のコインのみ対象
    let delay = 0;
    for (let i = 0; i < count; i++) {
      if (doneFaceRef.current[i] != null || coinStartTimesRef.current[i] != null) continue;
      preResults.current[i] = Math.random() < 0.5 ? 'omote' : 'ura';
      firedRef.current[i] = false;
      coinStartTimesRef.current[i] = now + delay;
      delay += COIN_DELAY;
    }

    setResults(null);
    setIsFlipping(true);
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(drawFrame);
  }, [isFlipping, drawFrame]);

  // Draw idle state
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || isFlipping) return;

    const count = coinCountRef.current;
    const layout = LAYOUTS[count];
    const groundY = CANVAS_H - 55;
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    for (let i = 0; i < count; i++) {
      const result = results?.[i] ?? null;
      if (result) {
        drawCoin(ctx, layout.cx[i], groundY, layout.r, 0, result === 'omote' ? 0 : Math.PI, result, true);
      } else {
        // Placeholder: dark coin
        ctx.save();
        ctx.translate(layout.cx[i], groundY);
        const pg = ctx.createRadialGradient(-layout.r * 0.3, -layout.r * 0.3, 0, 0, 0, layout.r);
        pg.addColorStop(0, '#3a3a5e');
        pg.addColorStop(1, '#1a1a2e');
        ctx.beginPath();
        ctx.arc(0, 0, layout.r, 0, Math.PI * 2);
        ctx.fillStyle = pg;
        ctx.fill();
        ctx.strokeStyle = '#2d2d4e';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.font = `900 ${Math.round(layout.r * 0.55)}px 'Segoe UI', sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('？', 0, 1);
        ctx.restore();
      }
    }
  }, [coinCount, results, isFlipping]);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const omoteCount = results?.filter((r) => r === 'omote').length ?? 0;
  const uraCount = results?.filter((r) => r === 'ura').length ?? 0;
  const allDone = !isFlipping && results !== null && results.length === coinCount && results.every((r) => r !== null);

  return (
    <div style={s.overlay} onClick={onClose}>
      <div style={s.dialog} onClick={(e) => e.stopPropagation()}>
        <button style={s.closeX} onClick={onClose}>✕</button>
        <div style={s.title}>コイントス</div>

        <div style={s.countSelector}>
          {[1, 2, 3].map((n) => (
            <button
              key={n}
              style={{ ...s.countBtn, ...(coinCount === n ? s.countBtnActive : {}) }}
              onClick={() => { if (!isFlipping) { setCoinCount(n); resetAll(n); } }}
            >
              {n}枚
            </button>
          ))}
        </div>

        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          style={{ display: 'block', maxWidth: '100%', maxHeight: '38dvh', aspectRatio: `${CANVAS_W} / ${CANVAS_H}`, width: 'auto', height: 'auto', cursor: 'pointer' }}
          onClick={(e) => {
            const canvas = canvasRef.current;
            if (!canvas) return;
            const rect = canvas.getBoundingClientRect();
            const scaleX = CANVAS_W / rect.width;
            const mx = (e.clientX - rect.left) * scaleX;
            const my = (e.clientY - rect.top) * (CANVAS_H / rect.height);
            const count = coinCountRef.current;
            const layout = LAYOUTS[count];
            const groundY = CANVAS_H - 55;
            for (let i = 0; i < count; i++) {
              const dx = mx - layout.cx[i];
              const dy = my - groundY;
              if (Math.sqrt(dx * dx + dy * dy) <= layout.r) {
                // 完了済みコインはタップ無効
                if (doneFaceRef.current[i] != null) break;
                flipCoin(i);
                break;
              }
            }
          }}
        />

        <div style={s.resultRow}>
          {results && !isFlipping ? (
            <div style={s.resultSummary}>
              {omoteCount > 0 && (
                <span style={{ ...s.resultChip, color: '#ffd700', borderColor: '#ffd70055' }}>
                  🌕 オモテ{coinCount > 1 ? ` ×${omoteCount}` : ''}
                </span>
              )}
              {uraCount > 0 && (
                <span style={{ ...s.resultChip, color: '#aaaacc', borderColor: '#aaaacc55' }}>
                  🌑 ウラ{coinCount > 1 ? ` ×${uraCount}` : ''}
                </span>
              )}
            </div>
          ) : (
            <span style={s.resultPlaceholder}>コインを投げてください</span>
          )}
        </div>

        <div style={s.actions}>
          <button
            style={{ ...s.flipBtn, visibility: isFlipping ? 'hidden' : 'visible' }}
            onClick={allDone ? () => resetAll(coinCount) : flip}
          >
            {allDone ? 'リセット' : '残り全てをコイントス'}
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
    padding: '5px 14px', borderRadius: 20,
    border: '1px solid #2d2d4e', backgroundColor: 'transparent',
    color: '#666', fontSize: 13, cursor: 'pointer', fontWeight: 600,
  },
  countBtnActive: { border: '1px solid #ffd700', backgroundColor: '#ffd70022', color: '#ffd700' },
  resultRow: { minHeight: 20, display: 'flex', alignItems: 'center', justifyContent: 'center' },
  resultSummary: { display: 'flex', gap: 8, flexWrap: 'wrap' as const, justifyContent: 'center' },
  resultChip: {
    fontSize: 14, fontWeight: 700, letterSpacing: 0.5,
    border: '1px solid', borderRadius: 20, padding: '3px 12px',
  },
  resultPlaceholder: { fontSize: 12, color: '#444' },
  actions: { display: 'flex', flexDirection: 'column', gap: 8, width: '100%' },
  flipBtn: {
    padding: '7px 0', borderRadius: 12, border: 'none',
    backgroundColor: '#ffd700', color: '#000',
    fontSize: 14, fontWeight: 700, cursor: 'pointer', width: '100%',
  },
};
