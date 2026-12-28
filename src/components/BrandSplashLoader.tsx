import React, { useEffect, useState } from 'react';
import { useApp } from '@/context/AppContext';

const PARTICLES = [
  { left: '12%', top: '24%', size: 3, delay: '0s', dur: '5.5s' },
  { left: '22%', top: '62%', size: 2.5, delay: '1.1s', dur: '6.2s' },
  { left: '34%', top: '18%', size: 2, delay: '0.6s', dur: '4.8s' },
  { left: '68%', top: '21%', size: 3.5, delay: '0.4s', dur: '6.0s' },
  { left: '78%', top: '34%', size: 2.5, delay: '1.5s', dur: '5.2s' },
  { left: '86%', top: '58%', size: 3, delay: '0.9s', dur: '6.5s' },
  { left: '18%', top: '78%', size: 2, delay: '1.8s', dur: '5.0s' },
  { left: '74%', top: '74%', size: 2.5, delay: '0.3s', dur: '5.8s' },
  { left: '54%', top: '14%', size: 2, delay: '1.2s', dur: '4.9s' },
  { left: '42%', top: '82%', size: 3, delay: '0.7s', dur: '6.1s' },
];

const RING_RADIUS = 56;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export const BrandSplashLoader: React.FC<{ onComplete: () => void }> = ({ onComplete }) => {
  const { syncState } = useApp();
  const [progress, setProgress] = useState(0);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    // Smooth cinematic ramp 0% -> 100% (~1.85s total)
    const start = performance.now();
    const duration = 1850;
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / duration);
      // Ease-out cubic for silky luxury feel
      const eased = 1 - Math.pow(1 - t, 2.3);
      const pct = Math.min(100, Math.round(eased * 100));
      setProgress(pct);

      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setExiting(true);
        window.setTimeout(() => onComplete(), 450);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [onComplete]);

  const strokeOffset = RING_CIRCUMFERENCE * (1 - progress / 100);

  const statusText =
    progress < 32
      ? 'INITIALIZING PRODUCTION PORTAL'
      : progress < 68
        ? syncState.status === 'live'
          ? 'FIREBASE CLOUD SYNC CONNECTED'
          : 'CONNECTING LIVE PRODUCTION DATA'
        : progress < 95
          ? 'PREPARING ZONES & HOURLY TARGETS'
          : 'PORTAL READY';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Loading ${progress}%`}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-between overflow-hidden select-none transition-opacity duration-500 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background:
          'radial-gradient(ellipse at 50% 38%, #6B1410 0%, #3E0808 48%, #160304 100%)',
      }}
    >
      {/* Geometric Aditya Birla Sunburst Background Rays */}
      <svg
        viewBox="0 0 800 1000"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full opacity-55 pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="ab-ray-gold" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#7F1D1D" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="ab-ray-red" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#B91C1C" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#1A0304" stopOpacity="0.05" />
          </linearGradient>
          <radialGradient id="ab-center-halo" cx="50%" cy="40%" r="42%">
            <stop offset="0%" stopColor="#FCD34D" stopOpacity="0.26" />
            <stop offset="60%" stopColor="#DC2626" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </radialGradient>
        </defs>
        <polygon points="400,0 180,460 620,460" fill="url(#ab-ray-red)" />
        <polygon points="400,460 0,60 0,460" fill="url(#ab-ray-gold)" />
        <polygon points="400,460 800,60 800,460" fill="url(#ab-ray-gold)" />
        <polygon points="400,460 90,1000 340,1000" fill="url(#ab-ray-red)" />
        <polygon points="400,460 460,1000 710,1000" fill="url(#ab-ray-gold)" />
        <circle cx="400" cy="400" r="280" fill="url(#ab-center-halo)" />
      </svg>

      {/* Ambient Floating Golden Spark Particles */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {PARTICLES.map((p, idx) => (
          <span
            key={idx}
            className="absolute rounded-full bg-amber-300/80 splash-particle"
            style={{
              left: p.left,
              top: p.top,
              width: `${p.size}px`,
              height: `${p.size}px`,
              boxShadow: '0 0 10px 2px rgba(251, 191, 36, 0.75)',
              animationDelay: p.delay,
              animationDuration: p.dur,
            }}
          />
        ))}
      </div>

      {/* Top Spacer for Safe Area */}
      <div className="h-8 sm:h-12 shrink-0" />

      {/* Centerpiece: Official Logo + Golden Progress Ring + Bar */}
      <div className="relative z-10 flex flex-col items-center px-6 w-full max-w-md">
        {/* Official Logo Frame with Warm Golden Back-Glow */}
        <div className="relative mb-8 sm:mb-10">
          <div
            className="absolute -inset-4 rounded-3xl blur-2xl opacity-65 pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(251,191,36,0.55) 0%, rgba(185,28,28,0.35) 60%, transparent 100%)',
            }}
          />
          <div className="relative rounded-2xl bg-white px-5 py-4 sm:px-7 sm:py-5 shadow-[0_22px_60px_-10px_rgba(0,0,0,0.65)] ring-2 ring-amber-300/50">
            <img
              src="/logo.png"
              alt="Aditya Birla Lifestyle Brands"
              className="h-28 sm:h-36 w-auto max-w-[72vw] object-contain"
            />
          </div>
        </div>

        {/* Concentric Golden Glowing Progress Ring */}
        <div className="relative h-36 w-36 sm:h-40 sm:w-40 flex items-center justify-center mb-7">
          {/* Outer slow-rotating dotted halo */}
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
              stroke="rgba(253, 224, 71, 0.42)"
              strokeWidth="1.2"
              strokeDasharray="2 7"
            />
            <circle cx="70" cy="5" r="2.8" fill="#FDE68A" />
            <circle cx="135" cy="70" r="2.2" fill="#F59E0B" />
            <circle cx="5" cy="70" r="2.2" fill="#F59E0B" />
          </svg>

          {/* Main glowing progress SVG ring */}
          <svg
            viewBox="0 0 140 140"
            className="absolute inset-0 w-full h-full -rotate-90"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="ab-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FEF08A" />
                <stop offset="50%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#FB923C" />
              </linearGradient>
              <filter id="ab-gold-glow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="3.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            {/* Background track */}
            <circle
              cx="70"
              cy="70"
              r={RING_RADIUS}
              fill="none"
              stroke="rgba(251, 191, 36, 0.16)"
              strokeWidth="3.5"
            />
            {/* Animated progress arc */}
            <circle
              cx="70"
              cy="70"
              r={RING_RADIUS}
              fill="none"
              stroke="url(#ab-ring-grad)"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={strokeOffset}
              filter="url(#ab-gold-glow)"
            />
          </svg>

          {/* Inner counter */}
          <div className="relative text-center">
            <p className="text-[11px] sm:text-xs font-bold tracking-[0.22em] text-amber-100/95">
              LOADING...
            </p>
            <p className="mt-1 text-2xl sm:text-3xl font-extrabold text-amber-200 tabular-nums drop-shadow">
              {progress}%
            </p>
          </div>
        </div>

        {/* Glowing Horizontal Metallic Progress Bar */}
        <div className="w-full max-w-[300px] sm:max-w-[340px]">
          <div className="relative h-2.5 w-full rounded-full bg-[#240506]/90 ring-1 ring-amber-300/45 overflow-visible shadow-inner">
            <div
              className="relative h-full rounded-full transition-[width] duration-75 ease-out"
              style={{
                width: `${progress}%`,
                background:
                  'linear-gradient(90deg, #991B1B 0%, #EA580C 40%, #FBBF24 85%, #FEF9C3 100%)',
                boxShadow: '0 0 16px rgba(251, 191, 36, 0.7)',
              }}
            >
              {/* Leading golden spark flare */}
              {progress > 2 && (
                <span
                  className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 h-4 w-4 rounded-full bg-amber-100 pointer-events-none"
                  style={{
                    boxShadow:
                      '0 0 14px 4px rgba(253, 224, 71, 0.95), 0 0 28px 8px rgba(245, 158, 11, 0.55)',
                  }}
                />
              )}
            </div>
          </div>

          <p className="mt-3.5 text-center text-[11px] sm:text-xs font-semibold tracking-[0.16em] text-amber-100/90">
            {statusText}
          </p>
        </div>
      </div>

      {/* Bottom Luxury Brand Lockup */}
      <div className="relative z-10 pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-6 text-center px-4">
        <p className="text-xs sm:text-sm font-semibold tracking-[0.26em] text-amber-100/90">
          PRODUCTION • PRECISION • EXCELLENCE
        </p>
        <div className="mt-2 flex items-center justify-center gap-3">
          <span className="h-px w-10 bg-gradient-to-r from-transparent to-amber-300/60" />
          <span className="text-[10px] sm:text-[11px] font-bold tracking-[0.28em] text-amber-200/80">
            ADITYA BIRLA GROUP
          </span>
          <span className="h-px w-10 bg-gradient-to-l from-transparent to-amber-300/60" />
        </div>
      </div>
    </div>
  );
};
