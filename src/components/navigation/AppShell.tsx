'use client';

import { Suspense, type ReactNode } from 'react';
import { ChromeProvider } from './ChromeContext';
import SideDrawer from '../layout/SideDrawer';
import { DemographicsModal } from '../onboarding/DemographicsModal';
import { NavigationProgress } from './NavigationProgress';

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ChromeProvider>
      <Suspense fallback={null}>
        <NavigationProgress />
      </Suspense>
      <div className="app-shell relative min-h-dvh">{children}</div>
      <Suspense fallback={null}>
        <SideDrawer />
      </Suspense>
      <DemographicsModal />
    </ChromeProvider>
  );
}

export default AppShell;
