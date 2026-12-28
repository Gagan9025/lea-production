import React from 'react';
import { AppProvider, useApp } from '@/context/AppContext';
import { ToastContainer } from '@/components/ui';
import { BrandSplashLoader } from '@/components/BrandSplashLoader';
import { LoginPage } from '@/pages/LoginPage';
import { AdminDashboard } from '@/pages/AdminDashboard';
import { InChargeDashboard } from '@/pages/InChargeDashboard';
import { LineSuperiorDashboard } from '@/pages/LineSuperiorDashboard';

const RoleRouter: React.FC = () => {
  const { currentUser, toasts, dismissToast, loaderState, dismissLoader, retrySync } = useApp();

  return (
    <>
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
        />
      )}
    </>
  );
};

export function App() {
  return (
    <AppProvider>
      <RoleRouter />
    </AppProvider>
  );
}

export default App;
