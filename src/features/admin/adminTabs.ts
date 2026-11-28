export const ADMIN_TABS = [
  { id: 'general', label: 'General' },
  { id: 'members', label: 'Miembros' },
  { id: 'roles', label: 'Roles' },
  { id: 'bans', label: 'Baneados' },
  { id: 'ownership', label: 'Ownership' },
  { id: 'reports', label: 'Reportes' },
  { id: 'audit-log', label: 'Registro de auditoría' },
  { id: 'words', label: 'Palabras prohibidas' },
  { id: 'activity', label: 'Actividad' },
] as const;

export type AdminTab = (typeof ADMIN_TABS)[number]['id'];

export const isAdminTab = (value: string | undefined): value is AdminTab =>
  ADMIN_TABS.some((tab) => tab.id === value);

/** Qué puede ver quien abre el panel (lo decide el backend; esto solo oculta). */
export interface AdminCapabilities {
  isOwner: boolean;
  /** Owner o rol con ADMINISTRATOR: banear, ver baneados y reportes, palabras prohibidas. */
  canModerate: boolean;
}

export function visibleTabs({ canModerate }: AdminCapabilities): AdminTab[] {
  return ADMIN_TABS.filter(
    (tab) =>
      canModerate ||
      !['members', 'bans', 'reports', 'audit-log', 'words', 'activity'].includes(tab.id),
  ).map((tab) => tab.id);
}

/** Pestaña con la que abre el escudo del sidebar: la de moderación si corresponde. */
export const defaultAdminTab = (capabilities: AdminCapabilities): AdminTab =>
  capabilities.canModerate ? 'members' : 'general';

export const adminPath = (serverId: string, tab: AdminTab) =>
  `/servers/${encodeURIComponent(serverId)}/settings/${tab}`;
