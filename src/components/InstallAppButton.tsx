import React, { useEffect, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Download, Smartphone } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * Clean cross-platform PWA install control:
 * - Installed (standalone): displays a subtle confirmed badge.
 * - Android/Desktop with native prompt: 1-tap "Install App on Device".
 * - iOS / Android browsers without deferred prompt: compact 2-step install guide.
 */
export const InstallAppButton: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  const isIOS =
    typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent);

  useEffect(() => {
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;
    if (isStandalone) {
      setInstalled(true);
      return;
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setShowGuide(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  if (installed) {
    return (
      <div
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-[11px] font-semibold text-emerald-700 ${className}`}
      >
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        Running in Installed App Mode
      </div>
    );
  }

  if (deferredPrompt) {
    const handleInstallClick = async () => {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setInstalled(true);
      }
      setDeferredPrompt(null);
    };

    return (
      <button
        type="button"
        onClick={handleInstallClick}
        className={`inline-flex items-center justify-center gap-2 rounded-xl border border-amber-300/60 bg-gradient-to-r from-[#0B1F3A] to-[#1A3A5C] px-4 py-2.5 text-xs font-bold text-amber-200 shadow-sm transition-all hover:brightness-110 active:scale-[0.99] ${className}`}
      >
        <Download className="h-4 w-4" />
        Install App on Device
      </button>
    );
  }

  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => setShowGuide((v) => !v)}
        className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
      >
        <Smartphone className="h-3.5 w-3.5 text-navy-700" />
        How to Install as App
        {showGuide ? (
          <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
        )}
      </button>
      {showGuide && (
        <div className="mt-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[11px] text-slate-600 leading-relaxed space-y-1">
          {isIOS ? (
            <>
              <p className="font-semibold text-navy-900">iPhone / iPad (Safari):</p>
              <p>1. Tap the <strong>Share</strong> icon in Safari.</p>
              <p>2. Select <strong>Add to Home Screen</strong> → <strong>Add</strong>.</p>
            </>
          ) : (
            <>
              <p className="font-semibold text-navy-900">Android / Desktop (Chrome or Edge):</p>
              <p>1. Tap the browser menu <strong>⋮</strong> (or address-bar install icon).</p>
              <p>2. Tap <strong>Install app</strong> / <strong>Add to Home screen</strong>.</p>
            </>
          )}
        </div>
      )}
    </div>
  );
};
