// Tipos de las llamadas de voz privadas (1 a 1), compartidos por web y mobile. Reflejan el
// contrato de discordia-voice (docs/voice-api.md, "Llamadas de voz privadas").

/** ringing: suena | active: el destinatario atendio | ended: termino. */
export type CallStatus = 'ringing' | 'active' | 'ended';

/**
 * Por que termino:
 *  - rejected: el destinatario la rechazo      - missed: nadie atendio a tiempo
 *  - cancelled: quien llamaba corto sonando    - hangup: alguien corto la llamada en curso
 *  - disconnected: se corto la conexion de alguno   - error: no se pudo armar la llamada
 */
export type CallEndReason =
  'rejected' | 'missed' | 'cancelled' | 'hangup' | 'disconnected' | 'error';

export interface VoiceCall {
  id: string;
  conversationId: string;
  callerId: string;
  calleeId: string;
  status: CallStatus;
  createdAt: string;
  /** Hasta cuando suena. */
  expiresAt: string;
  answeredAt: string | null;
  endedAt: string | null;
  endReason: CallEndReason | null;
  endedBy: string | null;
  /** Quien llama (nombre y foto para la pantalla de llamada entrante). */
  caller: { name: string; avatarUrl: string | null };
}

/** Datos para conectarse al audio de la llamada (como el join de un canal, pero sin canal). */
export interface CallAccess {
  url: string;
  token: string;
  room: string;
  identity: string;
  expiresInSeconds: number;
}

/** Respuesta de iniciar, aceptar o pedir acceso. */
export interface CallWithAccess {
  call: VoiceCall;
  access: CallAccess;
}

/** Respuesta de rechazar, cortar y de /calls/current. */
export interface CallResponse {
  call: VoiceCall;
}
export interface CurrentCallResponse {
  call: VoiceCall | null;
}

/** call:incoming, solo al destinatario. */
export interface CallIncomingEvent {
  eventId: string;
  occurredAt: string;
  callId: string;
  conversationId: string;
  callerId: string;
  calleeId: string;
  caller: { name: string; avatarUrl: string | null };
  expiresAt: string;
}

/** call:accepted, a ambos (los otros dispositivos del destinatario cierran el aviso). */
export interface CallAcceptedEvent {
  eventId: string;
  occurredAt: string;
  callId: string;
  conversationId: string;
  callerId: string;
  calleeId: string;
  answeredAt: string;
}

/** call:ended, a ambos. */
export interface CallEndedEvent {
  eventId: string;
  occurredAt: string;
  callId: string;
  conversationId: string;
  callerId: string;
  calleeId: string;
  reason: CallEndReason;
  endedBy: string | null;
  endedAt: string;
}

export interface CallSignalHandlers {
  onIncoming?: (event: CallIncomingEvent) => void;
  onAccepted?: (event: CallAcceptedEvent) => void;
  onEnded?: (event: CallEndedEvent) => void;
  /** El socket (re)conecto: conviene preguntar GET /voice/calls/current para reparar eventos perdidos. */
  onConnected?: () => void;
}
