import React from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { AppProvider, useApp } from '@/context/AppContext';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { ToastContainer } from '@/components/ui';
import { BrandSplashLoader } from '@/components/BrandSplashLoader';
import { LoginPage } from '@/pages/LoginPage';
import { AdminDashboard } from '@/pages/AdminDashboard';
import { InChargeDashboard } from '@/pages/InChargeDashboard';
import { LineSuperiorDashboard } from '@/pages/LineSuperiorDashboard';

const RoleRouter: React.FC = () => {
  const {
    currentUser,
    toasts,
    dismissToast,
    loaderState,
    dismissLoader,
    forceDismissLoader,
    retrySync,
    isOnline,
  } = useApp();

  return (
    <>
      {!isOnline && !loaderState.visible && (
        <div className="fixed top-[max(0.5rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[110] flex items-center gap-2 rounded-full border border-amber-300/60 bg-[#1A1610]/95 px-3.5 py-1.5 text-[11px] font-semibold text-amber-200 shadow-lg backdrop-blur">
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>Offline mode — showing saved data</span>
          <button
            type="button"
            onClick={retrySync}
            className="ml-1 inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-100 hover:bg-amber-400/30"
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </button>
        </div>
      )}
      {!currentUser ? (
        <LoginPage />
      ) : currentUser.roleCode === 'ADMIN' ? (
        <AdminDashboard />
      ) : currentUser.roleCode === 'INCHARGE' ? (
        <InChargeDashboard />
      ) : (
        <LineSuperiorDashboard />
      )}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      {loaderState.visible && (
        <BrandSplashLoader
          key={loaderState.nonce}
          mode={loaderState.mode}
          message={loaderState.message}
          progressOverride={loaderState.progressOverride}
          durationMs={loaderState.durationMs}
          onComplete={dismissLoader}
          onRetry={retrySync}
          onDismiss={loaderState.mode === 'network' ? forceDismissLoader : undefined}
        />
      )}
    </>
  );
};

export function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <RoleRouter />
      </AppProvider>
    </ErrorBoundary>
  );
}

export default App;
