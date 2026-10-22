import { useMemo } from 'react';
import { useRoleMembers, useUserProfiles } from '@discordia/core';

export function RoleMembersPanel({
  serverId,
  roleId,
  name,
}: {
  serverId: string;
  roleId: string;
  name: string;
}) {
  const members = useRoleMembers(serverId, roleId);
  const ids = useMemo(() => members.members.map((member) => member.userId), [members.members]);
  const profiles = useUserProfiles(ids);
  return (
    <section
      className="role-members-panel"
      aria-label={`Miembros de ${name}`}
      aria-busy={members.loading}
    >
      <h3>Miembros de {name}</h3>
      <p className="settings-hint">
        Asignaciones directas del rol.{' '}
        {members.total !== null && <strong>Total: {members.total}</strong>}
      </p>
      {members.loading && members.total === null && <p role="status">Cargando miembros…</p>}
      {members.error && (
        <div className="form-error" role="alert">
          <p>{members.error}</p>
          <button
            type="button"
            className="secondary-button"
            disabled={members.loading}
            onClick={() => void (members.nextCursor ? members.loadMore() : members.reload())}
          >
            Reintentar miembros
          </button>
        </div>
      )}
      {members.total === 0 && <p>Este rol no tiene miembros asignados.</p>}
      <ul className="role-members-list">
        {members.members.map((member) => {
          const profile = profiles[member.userId];
          const label = profile?.name ?? `Usuario ${member.userId}`;
          return (
            <li key={member.membershipId}>
              <span className="role-member-avatar" aria-hidden="true">
                {profile?.avatar_url ? (
                  <img src={profile.avatar_url} alt="" />
                ) : (
                  label.slice(0, 1).toUpperCase()
                )}
              </span>
              <span>{label}</span>
            </li>
          );
        })}
      </ul>
      {members.nextCursor && (
        <button
          className="secondary-button"
          type="button"
          disabled={members.loading}
          onClick={() => void members.loadMore()}
        >
          {members.loading ? 'Cargando…' : 'Cargar más'}
        </button>
      )}
    </section>
  );
}
