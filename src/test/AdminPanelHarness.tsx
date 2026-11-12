import { useState } from 'react';
import type { ComponentProps } from 'react';
import { vi } from 'vitest';

import type { ServerSummary } from '@discordia/core';

import { AdminPanel } from '../features/admin/AdminPanel';
import { ServicesProvider } from '../services/ServicesProvider';
import { apiServices } from '../services/ServicesContext';
import type { Services } from '../services/types';
import { ToastProvider } from '../state/ToastProvider';

type AdminPanelProps = ComponentProps<typeof AdminPanel>;

export interface AdminPanelOptions extends Partial<Omit<AdminPanelProps, 'capabilities'>> {
  server: ServerSummary;
  isOwner?: boolean;
  canModerate?: boolean;
  services?: Partial<Services>;
}

/** Props por defecto del panel de administración para los tests. */
function adminPanelProps({
  server,
  isOwner = false,
  canModerate = false,
  ...overrides
}: Omit<AdminPanelOptions, 'services'>): AdminPanelProps {
  return {
    server,
    tab: 'general',
    capabilities: { isOwner, canModerate },
    currentUserId: isOwner ? server.ownerId : 'member',
    channelNames: {},
    onSelectTab: vi.fn(),
    onClose: vi.fn(),
    onServerSaved: vi.fn(),
    onMembersChanged: vi.fn(),
    onOwnershipChanged: vi.fn(),
    onDelete: vi.fn(),
    onLeave: vi.fn(),
    ...overrides,
  };
}

/**
 * El panel con sus providers (toasts y servicios; la API real por defecto,
 * mockeada con vi). Cambiar de pestaña funciona como con la URL real.
 */
export function AdminPanelHarness({ services = apiServices, ...options }: AdminPanelOptions) {
  const props = adminPanelProps(options);
  const [tab, setTab] = useState(props.tab);
  return (
    <ServicesProvider services={services}>
      <ToastProvider>
        <AdminPanel
          {...props}
          onSelectTab={(next) => {
            props.onSelectTab(next);
            setTab(next);
          }}
          tab={tab}
        />
      </ToastProvider>
    </ServicesProvider>
  );
}
