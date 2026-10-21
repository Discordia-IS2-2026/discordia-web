import { useEffect, useRef, useState } from 'react';
import {
  getRoleManagementErrorMessage,
  moveRoleInAllowedSlots,
  roleManagementRevision,
} from '@discordia/core';
import type { RoleManagementContext, ServerRole, ServerRolesResponse } from '@discordia/core';

export function useRoleOrder(
  serverId: string,
  context: RoleManagementContext | null,
  roles: ServerRole[],
  blocked: boolean,
  persist: (ids: string[], revision: string) => Promise<ServerRolesResponse>,
  reload: () => Promise<RoleManagementContext | null>,
  clearSuccess: () => void,
  onSuccess: (message: string) => void,
) {
  const [draft, setDraft] = useState<{
    serverId: string;
    base: RoleManagementContext;
    ids: string[];
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const lock = useRef(false);
  const scope = useRef(serverId);
  const generation = useRef(0);
  useEffect(() => {
    const version = ++generation.current;
    scope.current = serverId;
    lock.current = false;
    setDraft(null);
    setSaving(false);
    setError(null);
    setAnnouncement('');
    return () => {
      scope.current = '';
      generation.current = version + 1;
    };
  }, [serverId]);
  const current = draft?.serverId === serverId ? draft : null;
  const base = current?.base ?? context;
  const ids =
    current?.ids ??
    [...roles]
      .sort((a, b) => b.position - a.position || a.id.localeCompare(b.id))
      .map((role) => role.id);
  const dirty = current !== null;
  const stale =
    dirty && (!context || roleManagementRevision(context) !== roleManagementRevision(current.base));
  const canMove = (from: string, to: string) =>
    !!base && !blocked && !saving && !stale && moveRoleInAllowedSlots(base, ids, from, to) !== null;
  const move = (from: string, to: string) => {
    if (!base || !canMove(from, to) || lock.current) return;
    const next = moveRoleInAllowedSlots(base, ids, from, to)!;
    const original = [...base.roles]
      .sort((a, b) => b.position - a.position || a.id.localeCompare(b.id))
      .map((role) => role.id);
    const restored = next.every((id, index) => id === original[index]);
    setDraft(restored ? null : { serverId, base, ids: next });
    setError(null);
    clearSuccess();
    const role = base.roles.find((role) => role.id === from)!;
    setAnnouncement(
      restored
        ? 'Orden restaurado.'
        : `${role.name}: posición ${next.indexOf(from) + 1} de ${next.length}, de mayor a menor jerarquía. Orden sin guardar.`,
    );
  };
  const cancel = () => {
    if (lock.current) return;
    setDraft(null);
    setError(null);
    setAnnouncement('Orden restaurado.');
    clearSuccess();
  };
  const recover = async () => {
    if (
      lock.current ||
      !window.confirm('¿Descartar el orden provisional y cargar el orden actual del servidor?')
    )
      return;
    const version = generation.current;
    const fresh = await reload();
    if (scope.current === serverId && generation.current === version && fresh) cancel();
  };
  const save = async () => {
    if (!current || blocked || saving || lock.current || stale) return;
    lock.current = true;
    const version = generation.current;
    setSaving(true);
    setError(null);
    clearSuccess();
    setAnnouncement('');
    try {
      await persist([...current.ids], roleManagementRevision(current.base));
      if (scope.current !== serverId || generation.current !== version) return;
      setDraft(null);
      onSuccess('Orden de roles guardado');
    } catch (caught) {
      if (scope.current === serverId && generation.current === version)
        setError(
          getRoleManagementErrorMessage(
            caught,
            'No pudimos guardar el orden. Tu borrador se conserva.',
          ),
        );
    } finally {
      if (scope.current === serverId && generation.current === version) {
        lock.current = false;
        setSaving(false);
      }
    }
  };
  return {
    ids,
    base,
    dirty,
    stale,
    saving,
    error,
    announcement,
    canMove,
    move,
    cancel,
    recover,
    save,
  };
}
