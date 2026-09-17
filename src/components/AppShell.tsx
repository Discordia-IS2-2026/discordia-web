import { useState } from 'react';
import { Outlet, useMatch, useNavigate } from 'react-router-dom';

import { serversApi } from '../api/servers';
import type { AppShellContextValue } from '../hooks/useAppShell';
import type { Server } from '../types/server';
import { CreateServerModal } from './CreateServerModal';
import { ServerRail } from './ServerRail';
import { ServerSidebar } from './ServerSidebar';
import { TopNavigation } from './TopNavigation';

export function AppShell() {
  const [servers, setServers] = useState<Server[]>([]);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const serverRoute = useMatch('/servers/:serverId');
  const serverId = serverRoute?.params.serverId;
  const navigate = useNavigate();
  const currentServer = servers.find((server) => server.id === serverId);
  const displayedServer = currentServer ?? (serverId ? { name: 'Discordia Server' } : undefined);

  const shellContext: AppShellContextValue = {
    servers,
    openCreateServer: () => setIsCreateModalOpen(true),
  };

  return (
    <div className="app-shell">
      <ServerRail servers={servers} onCreateServer={() => setIsCreateModalOpen(true)} />
      <ServerSidebar server={displayedServer} />
      <TopNavigation serverName={displayedServer?.name} />
      <main className="app-content">
        <Outlet context={shellContext} />
      </main>

      {isCreateModalOpen && (
        <CreateServerModal
          onClose={() => setIsCreateModalOpen(false)}
          onCreate={(name) => serversApi.create({ name })}
          onCreated={(server) => {
            setServers((currentServers) => [...currentServers, server]);
            setIsCreateModalOpen(false);
            navigate(`/servers/${server.id}`);
          }}
        />
      )}
    </div>
  );
}
