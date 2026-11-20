import type {
  MemberTimeout,
  OwnershipTransfer,
  ReportClosingStatus,
  ReportStatus,
  ServerBan,
  ServerMember,
  ServerReport,
  ServerRole,
  SetMemberTimeoutInput,
  UserOwnershipTransfer,
} from '@discordia/core';

/** Página de un listado paginado por cursor, como lo devuelve discordia-servers. */
export interface Page<T> {
  data: T[];
  nextCursor: string | null;
}

/**
 * Moderación de un servidor. Cada acción la autoriza discordia-servers (owner o
 * rol con ADMINISTRATOR, y jerarquía de roles): la UI solo muestra lo que el
 * backend permite y traduce sus errores.
 */
export interface ModerationService {
  listMembers(serverId: string, cursor?: string, signal?: AbortSignal): Promise<Page<ServerMember>>;
  /** Roles del servidor, del más alto al más bajo. */
  listRoles(serverId: string, signal?: AbortSignal): Promise<ServerRole[]>;
  listRoleMembers(
    serverId: string,
    roleId: string,
    signal?: AbortSignal,
  ): Promise<Page<ServerMember>>;
  listBans(serverId: string, cursor?: string, signal?: AbortSignal): Promise<Page<ServerBan>>;
  ban(serverId: string, userId: string, reason?: string): Promise<ServerBan>;
  unban(serverId: string, userId: string): Promise<void>;
  /** Removes this membership without banning; a later rejoin has another ID. */
  kick(serverId: string, membershipId: string): Promise<void>;
  /** Aísla temporalmente (o reemplaza el aislamiento). */
  timeoutMember(
    serverId: string,
    membershipId: string,
    input: SetMemberTimeoutInput,
  ): Promise<MemberTimeout>;
  /** Levanta el aislamiento; idempotente. */
  liftMemberTimeout(serverId: string, membershipId: string): Promise<void>;
  /** La transferencia es una solicitud: el destinatario la acepta o la rechaza. */
  requestOwnershipTransfer(serverId: string, recipientId: string): Promise<OwnershipTransfer>;
  cancelOwnershipTransfer(serverId: string, transferId: string): Promise<OwnershipTransfer>;
  acceptOwnershipTransfer(serverId: string, transferId: string): Promise<OwnershipTransfer>;
  rejectOwnershipTransfer(serverId: string, transferId: string): Promise<OwnershipTransfer>;
  listMyOwnershipTransfers(signal?: AbortSignal): Promise<UserOwnershipTransfer[]>;
  listReports(
    serverId: string,
    status?: ReportStatus,
    cursor?: string,
    signal?: AbortSignal,
  ): Promise<Page<ServerReport>>;
  resolveReport(
    serverId: string,
    reportId: string,
    status: ReportClosingStatus,
  ): Promise<ServerReport>;
  /** Palabras prohibidas del servidor (filtro automático de mensajes). */
  getBlockedWords(serverId: string, signal?: AbortSignal): Promise<string[]>;
  /** Reemplaza la lista; aplica a los mensajes enviados desde ese momento. */
  updateBlockedWords(serverId: string, words: string[]): Promise<string[]>;
}

/** Plan del catálogo de discordia-billing. */
export interface PremiumPlan {
  id: string;
  code: string;
  name: string;
  /** Importe en centavos, como string decimal entero (p. ej. "999999" = 9.999,99). */
  amountMinor: string;
  currency: string;
  /** Cada cuántos `interval` se cobra (1 MONTHS = mensual, 12 MONTHS = anual). */
  frequency: number;
  interval: 'MONTHS' | 'DAYS';
}

/** Estados de PremiumSubscription en billing. */
export type PremiumSubscriptionStatus =
  | 'CREATING'
  | 'PENDING'
  | 'RECONCILIATION_REQUIRED'
  | 'ACTIVE'
  | 'PAUSED'
  | 'CANCELED'
  | 'EXPIRED'
  | 'FAILED';

/** Intento de contratación (GET /billing/me/premium/subscription). */
export interface PremiumSubscription {
  id: string;
  planId: string;
  status: PremiumSubscriptionStatus;
  providerStatus: string | null;
  /** init_point de Mercado Pago; null mientras billing no lo confirmó (202). */
  checkoutUrl: string | null;
  amountMinor: string;
  currency: string;
  frequency: number;
  interval: PremiumPlan['interval'];
  lastErrorCode: string | null;
  createdAt: string;
  renewalStatus?: 'ENABLED' | 'PAUSED' | 'CANCELED' | 'UNKNOWN';
  cancellation?: PremiumCancellation | null;
}

export interface PremiumCancellation {
  id: string;
  status: 'PENDING_VERIFICATION' | 'CONFIRMED' | 'FAILED' | 'REVIEW_REQUIRED';
  requestedAt: string;
  confirmedAt: string | null;
  lastErrorCode: string | null;
}

export interface PremiumCancellationResult {
  subscriptionId: string;
  renewalStatus: 'ENABLED' | 'PAUSED' | 'CANCELED' | 'UNKNOWN';
  cancellation: PremiumCancellation;
  premiumActive: boolean;
  validUntil: string | null;
}

/** Cobertura actual, calculada por billing con los cobros que confirmó el webhook. */
export interface PremiumBenefits {
  active: boolean;
  validUntil: string | null;
}

/** Public badge only; no subscription or payment data. */
export interface PublicPremiumBadge {
  userId: string;
  premium: boolean;
}

export interface StartCheckoutInput {
  planId: string;
  /** Email de la cuenta de MP. No da ownership: el dueño es el usuario del gateway. */
  payerEmail: string;
}

/**
 * Premium contra discordia-billing. El front nunca ve el access token de MP ni
 * arma la preferencia: billing crea el checkout y devuelve la URL de pago.
 */
export interface PremiumService {
  listPlans(signal?: AbortSignal): Promise<PremiumPlan[]>;
  getSubscription(signal?: AbortSignal): Promise<PremiumSubscription | null>;
  getBenefits(signal?: AbortSignal): Promise<PremiumBenefits>;
  getPublicBadge(userId: string, signal?: AbortSignal): Promise<PublicPremiumBadge>;
  getPublicBadges(userIds: string[], signal?: AbortSignal): Promise<PublicPremiumBadge[]>;
  /**
   * La misma `idempotencyKey` devuelve el mismo intento: un doble clic o un
   * reintento no crean dos checkouts.
   */
  startCheckout(input: StartCheckoutInput, idempotencyKey: string): Promise<PremiumSubscription>;
  cancelRenewal(idempotencyKey: string): Promise<PremiumCancellationResult>;
}

export interface Services {
  moderation: ModerationService;
  premium: PremiumService;
}
