import { createContext, useContext } from 'react';

import { apiModerationService } from './api/moderation';
import { apiPremiumService } from './api/premium';
import { MOCK_LATENCY_MS } from './mock/delay';
import { createMockPremiumService } from './mock/premium';
import type { MockPremiumOutcome } from './mock/premium';
import type { PremiumService, Services } from './types';

const browserStorage = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/**
 * Billing se consume siempre a través del Gateway. El mock requiere una opción
 * explícita en desarrollo; nunca concede cobertura simulada en producción.
 */
function premiumService(): PremiumService {
  if (!import.meta.env.DEV || import.meta.env.VITE_PREMIUM_SOURCE !== 'mock')
    return apiPremiumService;
  return createMockPremiumService({
    latencyMs: MOCK_LATENCY_MS,
    outcome: (import.meta.env.VITE_PREMIUM_MOCK_OUTCOME as MockPremiumOutcome) || 'approve',
    // Como el webhook real: el retorno de MP llega antes que la confirmación.
    webhookDelayMs: 4000,
    storage: import.meta.env.MODE === 'test' ? null : browserStorage(),
  });
}

export const apiServices: Services = {
  moderation: apiModerationService,
  premium: premiumService(),
};

/** Por defecto, la API real. Los tests y el desarrollo sin backend inyectan mocks. */
export const ServicesContext = createContext<Services>(apiServices);

export function useServices(): Services {
  return useContext(ServicesContext);
}
