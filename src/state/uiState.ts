import type { Channel, CreatableChannelType, ServerMember, ServerSummary } from '@discordia/core';

import type { ChannelSettingsSection } from '../components/ChannelContextMenu';

/** Cada modal de la app, con los datos que necesita para abrirse. */
export type ModalState =
  | { type: 'createServer' }
  /** fromCreateServer: se abrió desde "Crear servidor" y muestra la flecha para volver. */
  | { type: 'joinServer'; fromCreateServer?: boolean }
  | { type: 'deleteServer'; server: ServerSummary }
  | { type: 'leaveServer'; server: ServerSummary }
  | { type: 'editChannel'; channel: Channel; section: ChannelSettingsSection }
  | { type: 'deleteChannel'; channel: Channel }
  | { type: 'createCategory' }
  | { type: 'createChannel'; channelType: CreatableChannelType; categoryId: string | null }
  | { type: 'invite'; serverId: string; serverName: string }
  | { type: 'inviteBot'; serverId: string; serverName: string }
  | { type: 'serverBoosts'; serverId: string; serverName: string }
  | { type: 'transferOwnership'; recipient: ServerMember }
  | { type: 'banMember'; member: ServerMember }
  | { type: 'kickMember'; member: ServerMember }
  | { type: 'timeoutMember'; member: ServerMember }
  | { type: 'liftMemberTimeout'; member: ServerMember }
  | { type: 'reportMember'; member: ServerMember }
  | { type: 'ownershipTransfers'; serverId?: string }
  | { type: 'profile'; member: ServerMember }
  | { type: 'myProfile' }
  | { type: 'premium' };

export type ModalType = ModalState['type'];
export type ModalOf<T extends ModalType> = Extract<ModalState, { type: T }>;

export interface UiState {
  /**
   * Pila de modales: el último es el que se ve. Casi siempre hay uno solo; se
   * apilan las confirmaciones que se abren desde otro modal para volver a él
   * al cancelar. La administración del servidor no está acá: es una ruta.
   */
  modals: ModalState[];
  /** Miembros a la derecha en escritorio (se puede ocultar). */
  isMembersOpen: boolean;
  /** Paneles desplegables de pantallas chicas. */
  isChannelsDrawerOpen: boolean;
  isMembersDrawerOpen: boolean;
}

export type UiAction =
  /** Abre un modal reemplazando lo que hubiera. */
  | { type: 'open'; modal: ModalState }
  /** Abre un modal encima del actual. */
  | { type: 'push'; modal: ModalState }
  /** Cierra el modal de arriba. */
  | { type: 'close' }
  /** Cierra todos los modales de ese tipo. */
  | { type: 'closeType'; modal: ModalType }
  | { type: 'closeAll' }
  /** Reemplaza los datos del modal de arriba si sigue siendo del mismo tipo. */
  | { type: 'update'; modal: ModalState }
  | { type: 'serverChanged' }
  | { type: 'channelChanged' }
  | { type: 'setMembersOpen'; open: boolean }
  | { type: 'toggleMembers' }
  | { type: 'setChannelsDrawer'; open: boolean }
  | { type: 'setMembersDrawer'; open: boolean };

export const initialUiState: UiState = {
  modals: [],
  isMembersOpen: true,
  isChannelsDrawerOpen: false,
  isMembersDrawerOpen: false,
};

/** Modales que sobreviven al cambio de servidor (navegan ellos mismos o son globales). */
const keepsAcrossServers = (modal: ModalState) =>
  modal.type === 'createServer' || modal.type === 'joinServer' || modal.type === 'myProfile';

export function uiReducer(state: UiState, action: UiAction): UiState {
  switch (action.type) {
    case 'open':
      return { ...state, modals: [action.modal] };
    case 'push':
      return { ...state, modals: [...state.modals, action.modal] };
    case 'close':
      return state.modals.length ? { ...state, modals: state.modals.slice(0, -1) } : state;
    case 'closeType': {
      const modals = state.modals.filter((modal) => modal.type !== action.modal);
      return modals.length === state.modals.length ? state : { ...state, modals };
    }
    case 'closeAll':
      return state.modals.length ? { ...state, modals: [] } : state;
    case 'update': {
      const top = state.modals.at(-1);
      if (top?.type !== action.modal.type) return state;
      return { ...state, modals: [...state.modals.slice(0, -1), action.modal] };
    }
    case 'serverChanged': {
      const modals = state.modals.filter(keepsAcrossServers);
      return modals.length === state.modals.length && !state.isMembersDrawerOpen
        ? state
        : { ...state, modals, isMembersDrawerOpen: false };
    }
    case 'channelChanged': {
      const modals = state.modals.filter(
        (modal) => modal.type !== 'editChannel' && modal.type !== 'deleteChannel',
      );
      return modals.length === state.modals.length ? state : { ...state, modals };
    }
    case 'setMembersOpen':
      return state.isMembersOpen === action.open ? state : { ...state, isMembersOpen: action.open };
    case 'toggleMembers':
      return { ...state, isMembersOpen: !state.isMembersOpen };
    case 'setChannelsDrawer':
      return state.isChannelsDrawerOpen === action.open
        ? state
        : { ...state, isChannelsDrawerOpen: action.open, isMembersDrawerOpen: false };
    case 'setMembersDrawer':
      return state.isMembersDrawerOpen === action.open
        ? state
        : { ...state, isMembersDrawerOpen: action.open, isChannelsDrawerOpen: false };
  }
}

/** El modal de ese tipo si está abierto (en cualquier nivel de la pila). */
export function findModal<T extends ModalType>(state: UiState, type: T): ModalOf<T> | undefined {
  return state.modals.find((modal): modal is ModalOf<T> => modal.type === type);
}
