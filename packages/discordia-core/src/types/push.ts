// Contrato: discordia-notifications docs/contracts/push-notifications.md y openapi (tag Push).

/** GET /push/vapid-public-key. */
export interface VapidPublicKeyResponse {
  /** Clave pública VAPID (base64url) para `pushManager.subscribe`. */
  publicKey: string;
}

/** Body de POST /push/subscriptions: la forma de `PushSubscription.toJSON()`. */
export interface PushSubscriptionBody {
  endpoint: string;
  /** El backend lo acepta y lo ignora. */
  expirationTime?: number | null;
  keys: { p256dh: string; auth: string };
}

/** GET y PUT /push/preferences. */
export interface PushPreferences {
  enabled: boolean;
}

/** Lo que recibe el Service Worker en el evento `push` (`event.data.json()`). */
export type PushPayload =
  | {
      type: 'mention';
      title: string;
      body: string;
      tag: string;
      url: string;
      serverId: string;
      channelId: string;
      messageId: string;
      mentionCount: number;
    }
  | {
      type: 'dm';
      title: string;
      body: string;
      tag: string;
      url: string;
      conversationId: string;
      messageId: string;
      unreadCount: number;
    };
