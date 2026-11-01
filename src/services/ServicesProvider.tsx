import type { ReactNode } from 'react';

import { ServicesContext } from './ServicesContext';
import type { Services } from './types';

/** Cambia la implementación de los servicios para todo lo que esté adentro. */
export function ServicesProvider({
  services,
  children,
}: {
  services: Services;
  children: ReactNode;
}) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}
