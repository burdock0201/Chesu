import React, { useEffect, useRef, useState } from 'react';
import { sfx } from '../audio/sfx.js';
import { prefersReducedMotion } from '../motion/spring.js';

export type EndingOutcome = 'victory' | 'defeat' | 'draw';

interface MatchEndingOverlayProps {
  outcome: EndingOutcome;
  headline: string;
  reasonLabel: string;
  ratingFrom: number;
  ratingTo: number;
  showRating: boolean;
  rematchStatusText: string | null;
  onShakeTransform: (transform: string | null) => void;
  onRematch: () => void;
  onLeave: () => void;
}

function paintRedBloodSpatter(canvas: HTMLCanvasElement, dripProgress: number): void {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(320, Math.round(rect.width || window.innerWidth));
  const h = Math.max(240, Math.round(rect.height || window.innerHeight));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const targetW = Math.round(w * dpr);
  const targetH = Math.round(h * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  let seed = 884123;
  const rand = () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const originX = w * 0.5;
  const originY = Math.max(64, Math.min(130, h * 0.13));
  const minX = originX - 280;
  const maxX = originX + 280;
  const maxY = Math.min(h * 0.62, originY + 370);
  const bloodPalette = ['#4e0408', '#7d070e', '#ab0c15', '#c9141d'] as const;

  // 1. 26 thin broken directional cast-off streaks & whip flecks (NO pooled blobs)
  for (let i = 0; i < 26; i++) {
    const deg = 14 + (i / 25) * 152 + (rand() - 0.5) * 8;
    let angle = (deg * Math.PI) / 180;
    const totalLen = 28 + rand() * 117;
    let x = originX + Math.cos(angle) * (18 + rand() * 52);
    let y = originY + Math.sin(angle) * (10 + rand() * 38);
    const segments = 4 + Math.floor(rand() * 3);
    const baseW = 1.4 + rand() * 2.8;
    const shade = bloodPalette[i % bloodPalette.length]!;

    for (let s = 0; s < segments; s++) {
      const frac = s / segments;
      angle += (rand() - 0.5) * 0.14;
      const segLen = (totalLen / segments) * (0.65 + rand() * 0.55);
      const nx = Math.max(minX, Math.min(maxX, x + Math.cos(angle) * segLen));
      const ny = Math.max(originY - 46, Math.min(maxY, y + Math.sin(angle) * segLen * 0.96));

      if (s === 0 || rand() > 0.28) {
        const wStroke = Math.max(0.8, baseW * (1 - frac * 0.62));
        ctx.strokeStyle = 'rgba(22, 0, 2, 0.42)';
        ctx.lineWidth = wStroke + 0.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x + 1, y + 2);
        ctx.lineTo(nx + 1, ny + 2);
        ctx.stroke();

        ctx.strokeStyle = shade;
        ctx.lineWidth = wStroke;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(nx, ny);
        ctx.stroke();
      }
      x = nx + Math.cos(angle) * (2 + rand() * 5);
      y = ny + Math.sin(angle) * (2 + rand() * 5);
    }
  }

  // 2. 165 oriented medium & small directional teardrop spatters
  const highlightDrops: Array<{ x: number; y: number; r: number }> = [];
  for (let i = 0; i < 165; i++) {
    const fanBias = rand();
    const baseDeg = fanBias < 0.45 ? 88 + (rand() - 0.5) * 62 : 16 + rand() * 148;
    const rad = (baseDeg * Math.PI) / 180;
    const dist = 14 + Math.pow(rand(), 0.72) * 340;
    const x = Math.max(minX, Math.min(maxX, originX + Math.cos(rad) * dist * 1.02));
    const y = Math.max(originY - 44, Math.min(maxY - 4, originY + Math.sin(rad) * dist * 1.05));
    const r = 1.8 + Math.pow(rand(), 1.35) * 5.4;
    const dir = Math.atan2(y - originY, x - originX);
    const color = bloodPalette[(i + Math.floor(rand() * 2)) % bloodPalette.length]!;

    ctx.save();
    ctx.translate(x + 1, y + 2);
    ctx.rotate(dir);
    ctx.fillStyle = 'rgba(22, 0, 2, 0.48)';
    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI * 0.52, Math.PI * 0.52);
    ctx.quadraticCurveTo(-r * 1.5, r * 0.28, -r * 2.5, 0);
    ctx.quadraticCurveTo(-r * 1.5, -r * 0.28, 0, -r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(dir);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI * 0.52, Math.PI * 0.52);
    ctx.quadraticCurveTo(-r * 1.55, r * 0.28, -r * 2.55, 0);
    ctx.quadraticCurveTo(-r * 1.55, -r * 0.28, 0, -r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    if (r > 4.2) {
      highlightDrops.push({ x, y, r });
    }
  }

  // 3. 150 fine arterial mist & micro-satellite spray flecks
  for (let i = 0; i < 150; i++) {
    const deg = 12 + rand() * 156;
    const rad = (deg * Math.PI) / 180;
    const dist = 12 + Math.pow(rand(), 0.85) * 355;
    const x = Math.max(minX + 2, Math.min(maxX - 2, originX + Math.cos(rad) * dist * 1.05));
    const y = Math.max(originY - 46, Math.min(maxY - 6, originY + Math.sin(rad) * dist * 1.04));
    const r = 0.7 + rand() * 1.4;
    ctx.fillStyle = i % 2 === 0 ? '#910911' : '#bf111a';
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.35, r * 0.88, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pinpoint wet highlights on larger droplets
  ctx.save();
  for (const d of highlightDrops) {
    ctx.fillStyle = 'rgba(255, 224, 226, 0.44)';
    ctx.beginPath();
    ctx.arc(d.x - d.r * 0.26, d.y - d.r * 0.28, Math.max(0.9, d.r * 0.22), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 4. 3 thin silent vertical trickles down the upper board rim
  const easedDrip = 1 - Math.pow(1 - dripProgress, 2);
  if (easedDrip > 0.02) {
    const trickleY = originY + 72;
    const trickles = [
      { x: originX - 82, startY: trickleY, maxLen: 18, w: 1.5 },
      { x: originX + 2, startY: trickleY, maxLen: 26, w: 2.0 },
      { x: originX + 76, startY: trickleY, maxLen: 15, w: 1.4 },
    ];
    ctx.save();
    for (const tr of trickles) {
      const endY = tr.startY + 2 + tr.maxLen * easedDrip;
      ctx.strokeStyle = '#9e0a13';
      ctx.lineWidth = tr.w;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tr.x, tr.startY);
      ctx.lineTo(tr.x, endY);
      ctx.stroke();

      ctx.fillStyle = '#c9141d';
      ctx.beginPath();
      ctx.arc(tr.x, endY, tr.w * 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

export const MatchEndingOverlay: React.FC<MatchEndingOverlayProps> = ({
  outcome,
  headline,
  reasonLabel,
  ratingFrom,
  ratingTo,
  showRating,
  rematchStatusText,
  onShakeTransform,
  onRematch,
  onLeave,
}) => {
  const [veilMode, setVeilMode] = useState<'none' | 'instant-solid' | 'fast-clear'>('none');
  const [flickerOpacity, setFlickerOpacity] = useState<number>(0);
  const [showResult, setShowResult] = useState<boolean>(false);
  const [displayRating, setDisplayRating] = useState<number>(ratingFrom);
  const [barPct, setBarPct] = useState<number>(42);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const shakeCbRef = useRef(onShakeTransform);
  shakeCbRef.current = onShakeTransform;

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const rafIds: number[] = [];
    const reduced = prefersReducedMotion();

    const startRatingRoll = () => {
      if (!showRating) return;
      const diff = ratingTo - ratingFrom;
      const basePct = 42;
      const endPct = Math.max(12, Math.min(92, basePct + diff * 0.6));
      setDisplayRating(ratingFrom);
      setBarPct(basePct);

      if (diff === 0 || reduced) {
        setDisplayRating(ratingTo);
        setBarPct(endPct);
        return;
      }

      const start = performance.now();
      const dur = 940;
      let lastTickAt = 0;

      const step = (now: number) => {
        const t = Math.min(1, (now - start) / dur);
        const eased = 1 - Math.pow(1 - t, 3);
        setDisplayRating(Math.round(ratingFrom + diff * eased));
        setBarPct(basePct + (endPct - basePct) * eased);
        if (now - lastTickAt >= 68) {
          lastTickAt = now;
          sfx.playRatingTick(diff > 0);
        }
        if (t < 1) {
          rafIds.push(requestAnimationFrame(step));
        }
      };
      rafIds.push(requestAnimationFrame(step));
    };

    if (outcome === 'victory') {
      if (reduced) {
        if (canvasRef.current) paintRedBloodSpatter(canvasRef.current, 1);
        setShowResult(true);
        startRatingRoll();
        return () => {
          timers.forEach(clearTimeout);
          rafIds.forEach(cancelAnimationFrame);
          shakeCbRef.current(null);
        };
      }

      setVeilMode('instant-solid');
      setShowResult(false);

      timers.push(
        setTimeout(() => {
          sfx.playVictoryMuffledShot();
        }, 140)
      );

      timers.push(
        setTimeout(() => {
          if (canvasRef.current) {
            paintRedBloodSpatter(canvasRef.current, 0);
          }
        }, 260)
      );

      timers.push(
        setTimeout(() => {
          setVeilMode('fast-clear');
          const pulses: Array<[number, number]> = [
            [0, 0.22],
            [90, 0.08],
            [190, 0.78],
          ];
          for (const [delay, op] of pulses) {
            timers.push(setTimeout(() => setFlickerOpacity(op), delay));
          }

          const dripStart = performance.now();
          const dripDur = 1850;
          const dripStep = (now: number) => {
            const p = Math.min(1, (now - dripStart) / dripDur);
            if (canvasRef.current) {
              paintRedBloodSpatter(canvasRef.current, p);
            }
            if (p < 1) {
              rafIds.push(requestAnimationFrame(dripStep));
            }
          };
          rafIds.push(requestAnimationFrame(dripStep));
        }, 1050)
      );

      timers.push(
        setTimeout(() => {
          setShowResult(true);
          startRatingRoll();
        }, 1850)
      );
    } else if (outcome === 'defeat') {
      if (reduced) {
        setVeilMode('instant-solid');
        setShowResult(true);
        startRatingRoll();
        return () => {
          timers.forEach(clearTimeout);
          rafIds.forEach(cancelAnimationFrame);
          shakeCbRef.current(null);
        };
      }

      sfx.playDefeatTensionAndCutShot();
      const start = performance.now();
      const totalShakeMs = 1130;

      const shakeFrame = (now: number) => {
        const elapsed = now - start;
        if (elapsed >= totalShakeMs) {
          shakeCbRef.current(null);
          setVeilMode('instant-solid');
          return;
        }
        const p = elapsed / totalShakeMs;
        const amp = Math.pow(p, 2) * 14;
        const rx = (Math.random() * 2 - 1) * amp;
        const ry = (Math.random() * 2 - 1) * amp;
        const rot = (Math.random() * 2 - 1) * (p * p * 1.4);
        shakeCbRef.current(
          `translate3d(${rx.toFixed(1)}px, ${ry.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg)`
        );
        rafIds.push(requestAnimationFrame(shakeFrame));
      };
      rafIds.push(requestAnimationFrame(shakeFrame));

      timers.push(
        setTimeout(() => {
          setShowResult(true);
          startRatingRoll();
        }, 1830)
      );
    } else {
      setShowResult(true);
      startRatingRoll();
    }

    return () => {
      timers.forEach(clearTimeout);
      rafIds.forEach(cancelAnimationFrame);
      shakeCbRef.current(null);
    };
  }, [outcome, ratingFrom, ratingTo, showRating]);

  const diff = ratingTo - ratingFrom;
  const overlayTone =
    outcome === 'victory'
      ? 'is-victory-low'
      : outcome === 'defeat'
        ? 'is-pitch-black'
        : 'is-dim-veil';

  return (
    <div className="ending-layer">
      {outcome === 'victory' && (
        <div
          className="ending-flicker"
          style={{ opacity: flickerOpacity }}
          aria-hidden="true"
        />
      )}

      {outcome === 'victory' && (
        <canvas ref={canvasRef} className="splatter-canvas" aria-hidden="true" />
      )}

      <div
        className={`ending-black-veil${
          veilMode === 'instant-solid'
            ? ' is-instant is-solid'
            : veilMode === 'fast-clear'
              ? ' is-fast'
              : ''
        }`}
        aria-hidden="true"
      />

      {showResult && (
        <div
          className={`result-overlay is-visible ${overlayTone}`}
          role="dialog"
          aria-modal="true"
          aria-label={headline}
        >
          <div className="result-strip">
            <h2
              className={`result-title ${
                outcome === 'victory' ? 'is-win' : outcome === 'defeat' ? 'is-loss' : 'is-draw'
              }`}
            >
              {headline}
            </h2>
            <p className="result-reason-line">{reasonLabel}</p>

            {showRating && (
              <div className="rating-meter-strip">
                <div className="rating-numbers">
                  <span className="rating-current tnum">{displayRating}</span>
                  <span
                    className={`rating-delta tnum ${
                      diff > 0 ? 'plus' : diff < 0 ? 'minus' : 'zero'
                    }`}
                  >
                    {diff > 0 ? `+${diff}` : String(diff)}
                  </span>
                </div>
                <div className="rating-track">
                  <div
                    className={`rating-fill${diff < 0 ? ' minus' : ''}`}
                    style={{ width: `${barPct.toFixed(1)}%` }}
                  />
                </div>
              </div>
            )}

            {rematchStatusText && (
              <p className="result-rematch-note">{rematchStatusText}</p>
            )}

            <div className="result-buttons">
              <button
                type="button"
                className="result-btn rematch"
                onClick={() => {
                  sfx.playCardSelect();
                  onRematch();
                }}
              >
                재대결
              </button>
              <button
                type="button"
                className="result-btn leave"
                onClick={() => {
                  sfx.playCardSelect();
                  onLeave();
                }}
              >
                떠나기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
