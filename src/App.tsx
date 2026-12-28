import React, { useCallback, useState } from 'react';
import { AppProvider, useApp } from '@/context/AppContext';
import { ToastContainer } from '@/components/ui';
import { BrandSplashLoader } from '@/components/BrandSplashLoader';
import { LoginPage } from '@/pages/LoginPage';
import { AdminDashboard } from '@/pages/AdminDashboard';
import { InChargeDashboard } from '@/pages/InChargeDashboard';
import { LineSuperiorDashboard } from '@/pages/LineSuperiorDashboard';

const RoleRouter: React.FC = () => {
  const { currentUser, toasts, dismissToast } = useApp();
  const [showSplash, setShowSplash] = useState(true);

  const handleSplashComplete = useCallback(() => {
    setShowSplash(false);
  }, []);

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
      {showSplash && <BrandSplashLoader onComplete={handleSplashComplete} />}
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
