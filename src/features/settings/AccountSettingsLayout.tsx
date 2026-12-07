import { Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom';

import type { AppShellContextValue } from '../../hooks/useAppShell';
import { ACCOUNT_SETTINGS_SECTIONS, HOME_PATH, accountSettingsSection } from '../../routes/paths';
import type { AccountSettingsSection } from '../../routes/paths';
import { Avatar } from '../../ui/Avatar';
import { useCurrentUser } from '../profile/useCurrentUser';
import { SettingsLayout } from './SettingsLayout';
import { SettingsTabNav } from './SettingsTabNav';

const PANEL_ID = 'account-settings-content';
const TAB_PREFIX = 'account-settings-tab-';

/**
 * Ajustes de la cuenta (Seguridad, Apariencia, Sonidos, Puntos) a pantalla completa,
 * como Administrar servidor. Cada sección es su propia ruta hija; la X y Esc vuelven a
 * donde estaba el usuario antes de entrar (o a /messages si entró directo por URL).
 */
export function AccountSettingsLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const shell = useOutletContext<AppShellContextValue>();
  const { user, avatarUrl } = useCurrentUser();
  const active: AccountSettingsSection = accountSettingsSection(location.pathname) ?? 'security';

  const select = (id: AccountSettingsSection) => {
    if (id === active) return;
    const section = ACCOUNT_SETTINGS_SECTIONS.find((candidate) => candidate.id === id);
    if (section) navigate(section.path);
  };
  const close = () => navigate(shell?.accountSettingsReturnPath ?? HOME_PATH);

  return (
    <SettingsLayout
      activeTabId={`${TAB_PREFIX}${active}`}
      closeLabel="Cerrar ajustes de la cuenta"
      identityIcon={
        user ? (
          <Avatar
            className="rounded-avatar-sm"
            id={user.id}
            name={user.name}
            size="sm"
            src={avatarUrl}
            tone="tone-self"
          />
        ) : null
      }
      identitySubtitle="Ajustes de la cuenta"
      identityTitle={user?.name ?? ''}
      label="Ajustes de la cuenta"
      nav={(orientation) => (
        <SettingsTabNav
          active={active}
          idPrefix={TAB_PREFIX}
          items={ACCOUNT_SETTINGS_SECTIONS}
          label="Secciones de ajustes de la cuenta"
          onSelect={select}
          orientation={orientation}
          panelId={PANEL_ID}
        />
      )}
      onClose={close}
      padded={false}
      panelId={PANEL_ID}
    >
      {/* Las páginas siguen viendo el contexto del shell. */}
      <Outlet context={shell} />
    </SettingsLayout>
  );
}
