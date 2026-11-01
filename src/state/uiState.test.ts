import { describe, expect, it } from 'vitest';

import type { ServerSummary } from '@discordia/core';

import { findModal, initialUiState, uiReducer } from './uiState';
import type { UiState } from './uiState';

const server = { id: 's1', name: 'Night Coders', ownerId: 'u1' } as ServerSummary;

const withModals = (...modals: UiState['modals']): UiState => ({ ...initialUiState, modals });

describe('uiReducer', () => {
  it('open reemplaza la pila y push apila encima', () => {
    let state = uiReducer(initialUiState, {
      type: 'open',
      modal: { type: 'serverSettings', section: 'general' },
    });
    state = uiReducer(state, { type: 'push', modal: { type: 'deleteServer', server } });
    expect(state.modals.map((modal) => modal.type)).toEqual(['serverSettings', 'deleteServer']);

    state = uiReducer(state, { type: 'open', modal: { type: 'bans' } });
    expect(state.modals.map((modal) => modal.type)).toEqual(['bans']);
  });

  it('close vuelve al modal de abajo: cancelar eliminar regresa a los ajustes', () => {
    const state = uiReducer(
      withModals({ type: 'serverSettings', section: 'general' }, { type: 'deleteServer', server }),
      { type: 'close' },
    );
    expect(findModal(state, 'serverSettings')).toBeDefined();
    expect(findModal(state, 'deleteServer')).toBeUndefined();
  });

  it('al cambiar de servidor cierra los modales del anterior salvo los globales', () => {
    const state = uiReducer(
      withModals(
        { type: 'createServer' },
        { type: 'reports', serverId: 's2' },
        { type: 'bans' },
        { type: 'serverSettings', section: 'roles' },
      ),
      { type: 'serverChanged', serverId: 's2' },
    );
    expect(state.modals.map((modal) => modal.type)).toEqual(['createServer', 'reports']);
  });

  it('al cambiar de canal cierra la edición y el borrado de canales', () => {
    const channel = { id: 'c1', serverId: 's1' } as never;
    const state = uiReducer(
      withModals({ type: 'editChannel', channel, section: 'general' }, { type: 'bans' }),
      { type: 'channelChanged' },
    );
    expect(state.modals.map((modal) => modal.type)).toEqual(['bans']);
  });

  it('update solo toca el modal de arriba si es del mismo tipo', () => {
    const state = withModals({ type: 'reports', serverId: 's1' });
    expect(
      uiReducer(state, { type: 'update', modal: { type: 'ownershipTransfers', serverId: 's1' } }),
    ).toBe(state);
  });

  it('el panel de miembros se abre, se cierra y alterna', () => {
    let state = uiReducer(initialUiState, { type: 'setMembersOpen', open: false });
    expect(state.isMembersOpen).toBe(false);
    state = uiReducer(state, { type: 'toggleMembers' });
    expect(state.isMembersOpen).toBe(true);
  });
});
