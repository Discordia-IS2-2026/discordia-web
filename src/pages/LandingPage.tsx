import { Navigate } from 'react-router-dom';

import { useAuth } from '@discordia/core';

import { FeatureGrid } from '../features/landing/FeatureGrid';
import { LandingFooter } from '../features/landing/LandingFooter';
import { LandingHero } from '../features/landing/LandingHero';
import { HOME_PATH } from '../routes/paths';

/** Presentación en `/`. Con sesión iniciada se va directo a los mensajes directos. */
export function LandingPage() {
  const { isAuthenticated } = useAuth();

  if (isAuthenticated) {
    return <Navigate to={HOME_PATH} replace />;
  }

  return (
    <div className="flex min-h-dvh flex-col overflow-x-hidden bg-surface-base">
      <main className="flex-1">
        <LandingHero />
        <FeatureGrid />
      </main>
      <LandingFooter />
    </div>
  );
}
