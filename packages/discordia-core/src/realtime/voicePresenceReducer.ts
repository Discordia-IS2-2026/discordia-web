import type { VoiceParticipant, VoicePresenceEvent, VoiceSubscribeAck } from '../types/voice';

// Estado de presencia: para cada canal, quien esta conectado.
// Protocolo "snapshot + deltas": el snapshot REEMPLAZA el estado del canal (es la verdad
// actual) y los deltas (joined/left/streaming) lo van ajustando. Todas las acciones son
// idempotentes: aplicar dos veces el mismo delta deja el mismo resultado, asi un evento
// duplicado o fuera de orden no corrompe la lista.
export type VoicePresenceState = Record<string, VoiceParticipant[]>;

export type VoicePresenceAction =
  | { type: 'snapshot'; ack: VoiceSubscribeAck }
  | { type: 'joined'; event: VoicePresenceEvent }
  | { type: 'left'; event: VoicePresenceEvent }
  | { type: 'streaming'; event: VoicePresenceEvent; streaming: boolean }
  | { type: 'reset' };

export const initialVoicePresence: VoicePresenceState = {};

export function voicePresenceReducer(
  state: VoicePresenceState,
  action: VoicePresenceAction,
): VoicePresenceState {
  switch (action.type) {
    case 'snapshot': {
      // Los canales denegados se quitan (perdio acceso); los no verificables se conservan
      // tal como estaban para no "vaciar" la lista por un fallo transitorio.
      const next: VoicePresenceState = { ...state };
      for (const id of action.ack.denied) delete next[id];
      for (const [id, participants] of Object.entries(action.ack.channels)) next[id] = participants;
      return next;
    }
    case 'joined': {
      const { event } = action;
      const current = state[event.channelId] ?? [];
      // Ya estaba (evento duplicado o llego tambien en el snapshot): no se duplica.
      if (current.some((p) => p.userId === event.userId)) return state;
      const participant: VoiceParticipant = {
        userId: event.userId,
        name: event.name,
        avatarUrl: event.avatarUrl,
        // El delta no trae el estado del microfono: se asume activo hasta el proximo snapshot.
        muted: false,
        streaming: false,
        joinedAt: event.occurredAt,
      };
      return { ...state, [event.channelId]: [...current, participant] };
    }
    case 'left': {
      const { event } = action;
      const current = state[event.channelId];
      if (!current || !current.some((p) => p.userId === event.userId)) return state;
      return { ...state, [event.channelId]: current.filter((p) => p.userId !== event.userId) };
    }
    case 'streaming': {
      const { event, streaming } = action;
      const current = state[event.channelId];
      // Si todavia no esta en la lista (el delta gano la carrera al joined) se ignora:
      // el proximo snapshot trae el valor real.
      const participant = current?.find((p) => p.userId === event.userId);
      if (!current || !participant || (participant.streaming ?? false) === streaming) return state;
      return {
        ...state,
        [event.channelId]: current.map((p) =>
          p.userId === event.userId ? { ...p, streaming } : p,
        ),
      };
    }
    case 'reset':
      return initialVoicePresence;
  }
}
