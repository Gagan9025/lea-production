import React from 'react';
import { AlertTriangle, RefreshCw, Trash2 } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/**
 * Top-level safety net so an installed PWA never shows a blank/frozen screen
 * on unexpected runtime errors, stale caches, or malformed local storage.
 */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[ABLB Prod ErrorBoundary]', error, info.componentStack);
  }

  handleReload = (): void => {
    window.location.reload();
  };

  handleResetCacheAndReload = async (): Promise<void> => {
    try {
      sessionStorage.clear();
      localStorage.removeItem('prodtrack_industrial_db_v8');
      localStorage.removeItem('prodtrack_industrial_db_v9');
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
    } catch {
      // Ignore cleanup errors
    }
    window.location.href = '/';
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="min-h-[100dvh] bg-[#090807] text-[#F5DEB3] flex items-center justify-center p-5">
        <div className="w-full max-w-md rounded-2xl border border-amber-300/30 bg-[#141210] p-6 shadow-2xl text-center">
          <div className="mx-auto mb-4 inline-flex rounded-xl bg-white px-4 py-2.5 shadow">
            <img
              src="/logo.png"
              alt="Aditya Birla Lifestyle Brands"
              className="h-12 w-auto object-contain"
            />
          </div>
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-amber-500/15 text-amber-300">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <h1 className="text-lg font-bold text-white">App Recovery Needed</h1>
          <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
            The app hit a temporary error. Reload to resume, or reset cached files if the issue
            repeats after an update.
          </p>
          <p className="mt-3 rounded-lg bg-black/40 border border-white/10 px-3 py-2 text-[11px] font-mono text-amber-200/90 break-words">
            {this.state.message}
          </p>
          <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={this.handleReload}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 px-4 py-2.5 text-xs font-bold text-black hover:brightness-110"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reload App
            </button>
            <button
              type="button"
              onClick={() => void this.handleResetCacheAndReload()}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Reset Cache & Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}
