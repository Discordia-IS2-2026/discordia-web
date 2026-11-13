import { useContext, useMemo } from 'react';
import type { ReactNode } from 'react';

import { ServicesContext } from './ServicesContext';
import type { Services } from './types';

/**
 * Cambia la implementación de los servicios para todo lo que esté adentro. Los
 * que no se pasan siguen siendo los del contexto de afuera (un test de
 * moderación no necesita armar Premium).
 */
export function ServicesProvider({
  services,
  children,
}: {
  services: Partial<Services>;
  children: ReactNode;
}) {
  const outer = useContext(ServicesContext);
  const value = useMemo(() => ({ ...outer, ...services }), [outer, services]);
  return <ServicesContext.Provider value={value}>{children}</ServicesContext.Provider>;
}
