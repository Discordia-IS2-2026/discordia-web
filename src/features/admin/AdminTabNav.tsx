import { SettingsTabNav } from '../settings/SettingsTabNav';
import { ADMIN_TABS } from './adminTabs';
import type { AdminTab } from './adminTabs';

interface AdminTabNavProps {
  tabs: AdminTab[];
  active: AdminTab;
  onSelect: (tab: AdminTab) => void;
  /** Lista vertical (escritorio) o fila desplazable (móvil). */
  orientation: 'vertical' | 'horizontal';
  panelId: string;
}

/** Pestañas del panel de administración (SettingsTabNav con las del servidor). */
export function AdminTabNav({ tabs, active, onSelect, orientation, panelId }: AdminTabNavProps) {
  return (
    <SettingsTabNav
      active={active}
      idPrefix="admin-tab-"
      items={ADMIN_TABS.filter((tab) => tabs.includes(tab.id))}
      label="Secciones de administración"
      onSelect={onSelect}
      orientation={orientation}
      panelId={panelId}
    />
  );
}
