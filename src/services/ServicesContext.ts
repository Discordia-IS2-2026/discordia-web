import { createContext, useContext } from 'react';

import { apiModerationService } from './api/moderation';
import type { Services } from './types';

export const apiServices: Services = {
  moderation: apiModerationService,
};

/** Por defecto, la API real. Los tests y el desarrollo sin backend inyectan mocks. */
export const ServicesContext = createContext<Services>(apiServices);

export function useServices(): Services {
  return useContext(ServicesContext);
}
