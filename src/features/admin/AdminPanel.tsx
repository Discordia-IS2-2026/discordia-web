import { useCallback, useRef, useState } from 'react';

import type { Server, ServerSummary } from '@discordia/core';

import { ServerRolesSettings } from '../../components/roles/ServerRolesSettings';
import { ServerActivityMetricsPanel } from '../../components/ServerActivityMetricsPanel';
import { Icon } from '../../ui/Icon';
import { IconButton } from '../../ui/IconButton';
import { Modal } from '../../ui/Modal';
import { DESKTOP_QUERY, useMediaQuery } from '../../ui/useMediaQuery';
import { AdminTabNav } from './AdminTabNav';
import { visibleTabs } from './adminTabs';
import type { AdminCapabilities, AdminTab } from './adminTabs';
import { BansTab } from './BansTab';
import { AuditLogTab } from './AuditLogTab';
import { GeneralTab } from './GeneralTab';
import { MembersTab } from './MembersTab';
import { OwnershipTab } from './OwnershipTab';
import { ReportsTab } from './ReportsTab';
import { WordFilterTab } from './WordFilterTab';

const PANEL_ID = 'admin-panel-content';

interface AdminPanelProps {
  server: ServerSummary;
  tab: AdminTab;
  capabilities: AdminCapabilities;
  currentUserId: string | undefined;
  channelNames: Record<string, string>;
  onSelectTab: (tab: AdminTab) => void;
  onClose: () => void;
  onServerSaved: (server: Server) => void;
  onMembersChanged: () => void;
  onOwnershipChanged: () => void;
  onDelete: () => void;
  onLeave: () => void;
}

/**
 * Administración del servidor a pantalla completa. Cada pestaña tiene su URL
 * (/servers/:id/settings/:tab), así el botón atrás vuelve a la anterior.
 */
export function AdminPanel({
  server,
  tab,
  capabilities,
  currentUserId,
  channelNames,
  onSelectTab,
  onClose,
  onServerSaved,
  onMembersChanged,
  onOwnershipChanged,
  onDelete,
  onLeave,
}: AdminPanelProps) {
  const tabs = visibleTabs(capabilities);
  // Una sola lista de pestañas en el árbol: lateral en escritorio, fila en móvil.
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const activeTab = tabs.includes(tab) ? tab : tabs[0];
  const [isBusy, setIsBusy] = useState(false);
  // Roles avisa si hay un orden sin guardar antes de salir de la pestaña.
  const rolesLeaveGuard = useRef<() => boolean>(() => true);
  const canLeaveTab = () => activeTab !== 'roles' || rolesLeaveGuard.current();

  const select = (next: AdminTab) => {
    if (next !== activeTab && canLeaveTab()) onSelectTab(next);
  };
  const requestClose = () => {
    if (!isBusy && canLeaveTab()) onClose();
  };
  const onBusyChange = useCallback((busy: boolean) => setIsBusy(busy), []);

  return (
    <Modal
      busy={isBusy}
      dismissible={false}
      label="Administrar servidor"
      onClose={requestClose}
      variant="fullscreen"
    >
      <div className="flex h-full">
        {isDesktop && (
          <aside className="w-sidebar shrink-0 border-r border-white/5 p-6">
            <div className="mb-8 flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-danger-500/10 text-danger-400">
                <Icon name="shield" />
              </span>
              <div className="min-w-0">
                <p className="truncate font-bold">{server.name}</p>
                <p className="text-xs text-fg-subtle">Administrar servidor</p>
              </div>
            </div>
            <AdminTabNav
              active={activeTab}
              onSelect={select}
              orientation="vertical"
              panelId={PANEL_ID}
              tabs={tabs}
            />
          </aside>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-header shrink-0 items-center gap-3 border-b border-white/5 px-4 md:px-8">
            {isDesktop ? (
              <h1 className="flex-1 text-lg font-bold">Administrar servidor</h1>
            ) : (
              <div className="min-w-0">
                <AdminTabNav
                  active={activeTab}
                  onSelect={select}
                  orientation="horizontal"
                  panelId={PANEL_ID}
                  tabs={tabs}
                />
              </div>
            )}
            <IconButton
              className="ml-auto"
              disabled={isBusy}
              icon="x"
              label="Cerrar administración"
              onClick={requestClose}
              variant="round"
            />
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-8">
            <div
              aria-labelledby={`admin-tab-${activeTab}`}
              className="mx-auto max-w-[900px] animate-enter"
              id={PANEL_ID}
              key={activeTab}
              role="tabpanel"
            >
              {tab === 'audit-log' && !capabilities.canModerate && (
                <p
                  role="alert"
                  className="mb-6 rounded-xl border border-danger-400/20 bg-danger-500/5 p-4 text-sm text-danger-300"
                >
                  No tenés permiso para consultar el registro de auditoría.
                </p>
              )}
              {activeTab === 'general' && (
                <GeneralTab
                  isOwner={capabilities.isOwner}
                  onBusyChange={onBusyChange}
                  onDelete={onDelete}
                  onLeave={onLeave}
                  onServerSaved={onServerSaved}
                  server={server}
                />
              )}
              {activeTab === 'members' && (
                <MembersTab
                  currentUserId={currentUserId}
                  onMembersChanged={onMembersChanged}
                  server={server}
                />
              )}
              {activeTab === 'roles' && (
                <ServerRolesSettings leaveGuard={rolesLeaveGuard} serverId={server.id} />
              )}
              {activeTab === 'bans' && <BansTab server={server} />}
              {activeTab === 'audit-log' && capabilities.canModerate && (
                <AuditLogTab serverId={server.id} />
              )}
              {activeTab === 'ownership' && (
                <OwnershipTab
                  currentUserId={currentUserId}
                  onOwnershipChanged={onOwnershipChanged}
                  server={server}
                />
              )}
              {activeTab === 'reports' && (
                <ReportsTab
                  channelNames={channelNames}
                  onMembersChanged={onMembersChanged}
                  server={server}
                />
              )}
              {activeTab === 'words' && capabilities.canModerate && (
                <WordFilterTab server={server} />
              )}
              {activeTab === 'activity' && capabilities.canModerate && (
                <ServerActivityMetricsPanel serverId={server.id} serverName={server.name} />
              )}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
