import React, { useEffect, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';

export type LoaderMode = 'startup' | 'login' | 'page' | 'upload' | 'network' | 'sync';

export interface BrandLoaderProps {
  mode: LoaderMode;
  message?: string;
  /** Real progress (0-100) for uploads; otherwise smoothly animated */
  progressOverride?: number | null;
  durationMs?: number;
  onComplete?: () => void;
  onRetry?: () => void;
  onDismiss?: () => void;
}

const PARTICLES = [
  { left: '10%', top: '26%', size: 2.5, delay: '0s', dur: '5.5s' },
  { left: '20%', top: '60%', size: 2, delay: '1.1s', dur: '6.2s' },
  { left: '32%', top: '16%', size: 2, delay: '0.6s', dur: '4.8s' },
  { left: '70%', top: '19%', size: 3, delay: '0.4s', dur: '6.0s' },
  { left: '80%', top: '36%', size: 2, delay: '1.5s', dur: '5.2s' },
  { left: '88%', top: '62%', size: 2.5, delay: '0.9s', dur: '6.5s' },
  { left: '16%', top: '79%', size: 2, delay: '1.8s', dur: '5.0s' },
  { left: '76%', top: '76%', size: 2.5, delay: '0.3s', dur: '5.8s' },
  { left: '54%', top: '12%', size: 2, delay: '1.2s', dur: '4.9s' },
  { left: '40%', top: '83%', size: 2.5, delay: '0.7s', dur: '6.1s' },
];

const DEFAULT_MESSAGES: Record<LoaderMode, string> = {
  startup: 'PREPARING YOUR PRODUCTION EXPERIENCE',
  login: 'VERIFYING AUTHORIZED ACCESS',
  page: 'LOADING WORKSPACE VIEW',
  upload: 'UPLOADING & SYNCING MEDIA',
  network: 'NETWORK CONNECTION LOST — RECONNECTING',
  sync: 'SYNCING LIVE CLOUD DATABASE',
};

const DEFAULT_DURATIONS: Record<LoaderMode, number> = {
  startup: 1650,
  login: 650,
  page: 380,
  upload: 0,
  network: 0,
  sync: 900,
};

const RING_RADIUS = 50;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

// Precompute 48 precision watch-dial tick marks around the circular gauge
const DIAL_TICKS = Array.from({ length: 48 }, (_, i) => {
  const angle = (i * 360) / 48;
  const isMajor = i % 4 === 0;
  return { angle, isMajor };
});

// 12-point geometric metallic champagne-gold star wireframe around center emblem
function buildStarPoints(cx: number, cy: number, outerR: number, innerR: number, points: number): string {
  const coords: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI / points) * i - Math.PI / 2;
    coords.push(`${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`);
  }
  return coords.join(' ');
}

export const BrandSplashLoader: React.FC<BrandLoaderProps> = ({
  mode,
  message,
  progressOverride = null,
  durationMs,
  onComplete,
  onRetry,
  onDismiss,
}) => {
  const [animProgress, setAnimProgress] = useState(mode === 'network' ? 35 : 0);
  const [exiting, setExiting] = useState(false);

  const isIndefinite = mode === 'network' || (mode === 'upload' && progressOverride === null);
  const effectiveDuration = durationMs ?? DEFAULT_DURATIONS[mode];

  useEffect(() => {
    setExiting(false);
    if (isIndefinite || progressOverride !== null) return;

    const start = performance.now();
    let rafId = 0;
    let doneTimer = 0;
    let finished = false;

    const finish = () => {
      if (finished) return;
      finished = true;
      setAnimProgress(100);
      setExiting(true);
      doneTimer = window.setTimeout(() => {
        onComplete?.();
      }, 280);
    };

    const tick = (now: number) => {
      if (finished) return;
      const t = Math.min(1, (now - start) / Math.max(180, effectiveDuration));
      const eased = 1 - Math.pow(1 - t, 2.2);
      const pct = Math.min(100, Math.round(eased * 100));
      setAnimProgress(pct);

      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        finish();
      }
    };

    // Wall-clock safety fallback so throttled mobile WebAPK frames never freeze the splash
    const safetyTimer = window.setTimeout(finish, Math.max(400, effectiveDuration) + 700);

    rafId = requestAnimationFrame(tick);
    return () => {
      finished = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(doneTimer);
      window.clearTimeout(safetyTimer);
    };
  }, [mode, effectiveDuration, isIndefinite, progressOverride, onComplete]);

  // Pulse softly around 42%–82% while waiting on network reconnect
  useEffect(() => {
    if (mode !== 'network') return;
    let up = true;
    const id = window.setInterval(() => {
      setAnimProgress((prev) => {
        if (prev >= 82) up = false;
        if (prev <= 24) up = true;
        return up ? prev + 3 : prev - 2;
      });
    }, 120);
    return () => window.clearInterval(id);
  }, [mode]);

  const progress =
    progressOverride !== null
      ? Math.max(0, Math.min(100, Math.round(progressOverride)))
      : animProgress;

  const strokeOffset = RING_CIRCUMFERENCE * (1 - progress / 100);
  const statusLabel = (message || DEFAULT_MESSAGES[mode]).toUpperCase();

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={mode === 'network' ? 'Network issue reconnecting' : `Loading ${progress}%`}
      className={`fixed inset-0 z-[120] h-[100dvh] w-full flex flex-col items-center justify-between overflow-hidden select-none transition-opacity duration-300 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background:
          'radial-gradient(ellipse at 50% 38%, #2E261A 0%, #16130E 48%, #090807 100%)',
      }}
    >
      {/* Metallic Champagne-Gold Geometric Wireframe Sunburst */}
      <svg
        viewBox="0 0 1200 900"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="gold-core-glow" cx="50%" cy="42%" r="36%">
            <stop offset="0%" stopColor="#FDE68A" stopOpacity="0.22" />
            <stop offset="55%" stopColor="#B45309" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="wire-gold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FDE68A" stopOpacity="0.55" />
            <stop offset="50%" stopColor="#D4A857" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#FEF08A" stopOpacity="0.5" />
          </linearGradient>
        </defs>

        <circle cx="600" cy="360" r="340" fill="url(#gold-core-glow)" />

        {/* Subtle fine radiating lines edge-to-edge */}
        {Array.from({ length: 16 }, (_, i) => {
          const angle = (Math.PI * 2 * i) / 16;
          const x2 = 600 + Math.cos(angle) * 760;
          const y2 = 360 + Math.sin(angle) * 760;
          return (
            <line
              key={i}
              x1="600"
              y1="360"
              x2={x2.toFixed(1)}
              y2={y2.toFixed(1)}
              stroke="#D4A857"
              strokeOpacity="0.16"
              strokeWidth="1"
            />
          );
        })}

        {/* Outer & inner crisp metallic wireframe stars */}
        <polygon
          points={buildStarPoints(600, 360, 295, 165, 12)}
          fill="none"
          stroke="url(#wire-gold)"
          strokeWidth="1.4"
        />
        <polygon
          points={buildStarPoints(600, 360, 235, 130, 12)}
          fill="none"
          stroke="#E5C07B"
          strokeOpacity="0.35"
          strokeWidth="1"
        />
        <polygon
          points={buildStarPoints(600, 360, 330, 195, 6)}
          fill="none"
          stroke="#FDE68A"
          strokeOpacity="0.2"
          strokeWidth="1"
        />
      </svg>

      {/* Ambient Floating Golden Particles */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {PARTICLES.map((p, idx) => (
          <span
            key={idx}
            className="absolute rounded-full bg-amber-200/80 splash-particle"
            style={{
              left: p.left,
              top: p.top,
              width: `${p.size}px`,
              height: `${p.size}px`,
              boxShadow: '0 0 10px 2px rgba(234, 179, 8, 0.7)',
              animationDelay: p.delay,
              animationDuration: p.dur,
            }}
          />
        ))}
      </div>

      {/* Top Spacer */}
      <div className="h-4 sm:h-8 lg:h-10 shrink-0" />

      {/* Centerpiece: Platinum-Beveled Logo + Dial Progress Ring + Metallic Bar */}
      <div className="relative z-10 flex flex-col items-center px-6 w-full max-w-lg">
        {/* Official Logo Frame (Platinum/Silver Metallic Bevel matching reference) */}
        <div className="relative mb-6 sm:mb-7 lg:mb-8">
          <div
            className="absolute -inset-3 rounded-3xl blur-2xl opacity-45 pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(253,224,71,0.45) 0%, rgba(217,119,6,0.22) 60%, transparent 100%)',
            }}
          />
          <div
            className="relative rounded-2xl p-2 sm:p-2.5 shadow-[0_24px_60px_-10px_rgba(0,0,0,0.85)] ring-1 ring-amber-200/50"
            style={{
              background:
                'linear-gradient(145deg, #F5F2EC 0%, #D6CEC1 45%, #A89F91 100%)',
            }}
          >
            <div className="rounded-xl bg-white px-4 py-3 sm:px-6 sm:py-4 flex items-center justify-center shadow-inner">
              <img
                src="/logo.png"
                alt="Aditya Birla Lifestyle Brands"
                className="h-24 sm:h-28 lg:h-32 w-auto max-w-[68vw] object-contain"
              />
            </div>
          </div>
        </div>

        {/* Precision Champagne-Gold Watch-Dial Progress Ring */}
        <div className="relative h-32 w-32 sm:h-36 sm:w-36 lg:h-40 lg:w-40 flex items-center justify-center mb-5 sm:mb-6">
          {/* Outer slow-rotating orbiting light arcs */}
          <svg
            viewBox="0 0 140 140"
            className="absolute inset-0 w-full h-full splash-spin-slow pointer-events-none"
            aria-hidden="true"
          >
            <circle
              cx="70"
              cy="70"
              r="65"
              fill="none"
              stroke="rgba(253, 230, 138, 0.4)"
              strokeWidth="1"
              strokeDasharray="60 55"
            />
            <circle cx="70" cy="5" r="2.6" fill="#FEF08A" />
            <circle cx="70" cy="135" r="2.2" fill="#E5C07B" />
          </svg>

          {/* Precision Dial Tick Marks */}
          <svg
            viewBox="0 0 140 140"
            className="absolute inset-0 w-full h-full pointer-events-none"
            aria-hidden="true"
          >
            <circle
              cx="70"
              cy="70"
              r="60"
              fill="none"
              stroke="rgba(212, 168, 87, 0.28)"
              strokeWidth="0.9"
            />
            {DIAL_TICKS.map((tick, i) => (
              <line
                key={i}
                x1="70"
                y1={tick.isMajor ? 10 : 12.5}
                x2="70"
                y2={tick.isMajor ? 15.5 : 15}
                stroke="#FDE68A"
                strokeOpacity={tick.isMajor ? 0.6 : 0.28}
                strokeWidth={tick.isMajor ? 1.2 : 0.8}
                transform={`rotate(${tick.angle} 70 70)`}
              />
            ))}
          </svg>

          {/* Glowing Champagne-Gold Progress Arc */}
          <svg
            viewBox="0 0 140 140"
            className="absolute inset-0 w-full h-full -rotate-90"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="champagne-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FEF9C3" />
                <stop offset="50%" stopColor="#E5C07B" />
                <stop offset="100%" stopColor="#B45309" />
              </linearGradient>
              <filter id="champagne-glow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="3" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            <circle
              cx="70"
              cy="70"
              r={RING_RADIUS}
              fill="none"
              stroke="rgba(229, 192, 123, 0.14)"
              strokeWidth="3.5"
            />
            <circle
              cx="70"
              cy="70"
              r={RING_RADIUS}
              fill="none"
              stroke="url(#champagne-ring-grad)"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={strokeOffset}
              filter="url(#champagne-glow)"
            />
          </svg>

          {/* Center Numeric Display */}
          <div className="relative text-center">
            {mode === 'network' ? (
              <>
                <WifiOff className="h-5 w-5 text-amber-300 mx-auto mb-1 animate-pulse" />
                <p className="text-[10px] font-bold tracking-[0.18em] text-amber-100/95">
                  OFFLINE
                </p>
              </>
            ) : (
              <>
                <p className="text-[10px] sm:text-[11px] font-semibold tracking-[0.22em] text-amber-100/80">
                  {mode === 'upload' ? 'UPLOADING...' : 'LOADING...'}
                </p>
                <p className="mt-0.5 text-2xl sm:text-3xl font-extrabold text-[#F5DEB3] tabular-nums drop-shadow">
                  {progress}%
                </p>
              </>
            )}
          </div>
        </div>

        {/* Sleek Metallic Horizontal Progress Bar */}
        <div className="w-full max-w-[290px] sm:max-w-[360px] lg:max-w-[420px]">
          <div className="relative h-2.5 w-full rounded-full bg-black/75 ring-1 ring-amber-200/40 overflow-visible shadow-inner">
            <div
              className="relative h-full rounded-full transition-[width] duration-100 ease-out"
              style={{
                width: `${progress}%`,
                background:
                  'linear-gradient(90deg, #92400E 0%, #D4A857 50%, #FEF3C7 100%)',
                boxShadow: '0 0 14px rgba(245, 208, 122, 0.65)',
              }}
            >
              {progress > 2 && (
                <span
                  className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 h-3.5 w-3.5 rounded-full bg-amber-100 pointer-events-none"
                  style={{
                    boxShadow:
                      '0 0 12px 3px rgba(254, 240, 138, 0.95), 0 0 24px 6px rgba(217, 119, 6, 0.45)',
                  }}
                />
              )}
            </div>
          </div>

          <p className="mt-3.5 text-center text-[10px] sm:text-xs font-medium tracking-[0.18em] text-[#E8D5B0]">
            {statusLabel}
          </p>

          {mode === 'network' && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-2 rounded-full border border-amber-300/50 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-500/25 transition-colors"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Connection
              </button>
              {onDismiss && (
                <button
                  type="button"
                  onClick={onDismiss}
                  className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/20 transition-colors"
                >
                  Continue Offline
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Luxury Brand Lockup */}
      <div className="relative z-10 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5 text-center px-4">
        <p className="text-xs sm:text-sm font-medium tracking-[0.26em] text-[#E8D5B0]">
          PRODUCTION • PRECISION • EXCELLENCE
        </p>
        <div className="mt-2 flex items-center justify-center gap-3">
          <span className="h-px w-10 bg-gradient-to-r from-transparent to-amber-300/50" />
          <span className="text-[10px] sm:text-[11px] font-semibold tracking-[0.28em] text-amber-200/75">
            ADITYA BIRLA GROUP
          </span>
          <span className="h-px w-10 bg-gradient-to-l from-transparent to-amber-300/50" />
        </div>
      </div>
    </div>
  );
};
