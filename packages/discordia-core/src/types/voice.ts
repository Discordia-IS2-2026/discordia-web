// Tipos de voz compartidos por web y mobile. Reflejan el contrato de discordia-voice
// (discordia-docs/contracts/voice-api.md): si cambia alla, cambia aca.

/** Alguien conectado a un canal de voz. */
export interface VoiceParticipant {
  userId: string;
  name: string;
  avatarUrl: string | null;
  /** Microfono silenciado. En el snapshot viene del SFU; en los deltas no viaja. */
  muted: boolean;
  /**
   * Esta compartiendo pantalla. Viene en el snapshot y lo mantienen al dia los deltas
   * voice:stream_started / voice:stream_stopped. Ausente = no comparte.
   */
  streaming?: boolean;
  joinedAt: string;
}

/**
 * Respuesta de POST /voice/channels/:id/join. Con `url` y `token` el cliente se conecta
 * al SFU por WebRTC: el AUDIO nunca pasa por nuestros servicios.
 */
export interface VoiceJoinResponse {
  url: string;
  token: string;
  room: string;
  identity: string;
  expiresInSeconds: number;
  channel: { id: string; serverId: string | null };
  /**
   * Fin del aislamiento temporal (ISO 8601) si el usuario está aislado: el token no
   * permite publicar y hay que entrar como oyente (sin activar el micrófono). null o
   * ausente (voice anterior) = puede hablar.
   */
  timedOutUntil?: string | null;
}

export interface VoiceParticipantsResponse {
  channelId: string;
  participants: VoiceParticipant[];
}

/**
 * Delta de presencia que llega por el socket: voice:joined / voice:left y
 * voice:stream_started / voice:stream_stopped (empezo o dejo de compartir pantalla).
 */
export interface VoicePresenceEvent {
  eventId: string;
  occurredAt: string;
  serverId: string | null;
  channelId: string;
  userId: string;
  name: string;
  avatarUrl: string | null;
}

/** Respuesta (ack) de presence:subscribe: el snapshot al que se aplican los deltas. */
export interface VoiceSubscribeAck {
  channels: Record<string, VoiceParticipant[]>;
  denied: string[];
  unavailable: string[];
}
