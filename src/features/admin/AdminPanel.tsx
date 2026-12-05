import { useCallback, useRef, useState } from 'react';

import type { Server, ServerSummary } from '@discordia/core';

import { ServerRolesSettings } from '../../components/roles/ServerRolesSettings';
import { ServerActivityMetricsPanel } from '../../components/ServerActivityMetricsPanel';
import { Icon } from '../../ui/Icon';
import { SettingsLayout } from '../settings/SettingsLayout';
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
    <SettingsLayout
      activeTabId={`admin-tab-${activeTab}`}
      busy={isBusy}
      closeLabel="Cerrar administración"
      identityIcon={
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-danger-500/10 text-danger-400">
          <Icon name="shield" />
        </span>
      }
      identitySubtitle="Administrar servidor"
      identityTitle={server.name}
      label="Administrar servidor"
      nav={(orientation) => (
        <AdminTabNav
          active={activeTab}
          onSelect={select}
          orientation={orientation}
          panelId={PANEL_ID}
          tabs={tabs}
        />
      )}
      onClose={requestClose}
      panelId={PANEL_ID}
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
      {activeTab === 'words' && capabilities.canModerate && <WordFilterTab server={server} />}
      {activeTab === 'activity' && capabilities.canModerate && (
        <ServerActivityMetricsPanel serverId={server.id} serverName={server.name} />
      )}
    </SettingsLayout>
  );
}
