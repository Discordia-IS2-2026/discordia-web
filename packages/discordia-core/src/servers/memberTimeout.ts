import { ApiError } from '../api/client';
import { isServerSuspendedError } from '../api/userError';
import type { MemberTimeoutDurationSeconds } from '../types/memberTimeout';

/** Opciones del modal "Aislar temporalmente", en el orden en que se muestran. */
export const MEMBER_TIMEOUT_DURATIONS: readonly {
  seconds: MemberTimeoutDurationSeconds;
  label: string;
}[] = Object.freeze([
  { seconds: 60, label: '60 segundos' },
  { seconds: 300, label: '5 minutos' },
  { seconds: 600, label: '10 minutos' },
  { seconds: 3600, label: '1 hora' },
  { seconds: 86400, label: '1 día' },
  { seconds: 604800, label: '1 semana' },
]);

export const MEMBER_TIMEOUT_REASON_MAX_LENGTH = 512;

/** Código de error de discordia-messaging al crear, editar o reaccionar estando aislado. */
export const MEMBER_TIMED_OUT_CODE = 'member_timed_out';

/** detail de servers cuando el destino tiene un rol igual o superior al del moderador. */
const TARGET_ROLE_TOO_HIGH_DETAIL = 'target has an equal or higher role';

/** true si `until` (ISO 8601) sigue en el futuro. */
export function isTimeoutActive(
  until: string | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!until) return false;
  const end = Date.parse(until);
  return Number.isFinite(end) && end > now;
}

const pad = (value: number) => String(value).padStart(2, '0');
const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

/** Hora local del fin: "18:30" si es hoy; "15/11 18:30" si es otro día. */
export function formatTimeoutUntil(until: string, now: Date = new Date()): string {
  const end = new Date(until);
  if (Number.isNaN(end.getTime())) return '';
  const time = `${pad(end.getHours())}:${pad(end.getMinutes())}`;
  return sameDay(end, now) ? time : `${pad(end.getDate())}/${pad(end.getMonth() + 1)} ${time}`;
}

/** "hasta las 18:30" si es hoy; "hasta el 15/11 a las 18:30" si es otro día. */
export function timeoutUntilPhrase(until: string, now: Date = new Date()): string {
  const end = new Date(until);
  if (Number.isNaN(end.getTime())) return 'por un tiempo';
  const time = `${pad(end.getHours())}:${pad(end.getMinutes())}`;
  return sameDay(end, now)
    ? `hasta las ${time}`
    : `hasta el ${pad(end.getDate())}/${pad(end.getMonth() + 1)} a las ${time}`;
}

/** Cartel del propio aislado (input de mensajes, voz). Distinto del de canal de solo lectura. */
export function myTimeoutNotice(until: string, now: Date = new Date()): string {
  return `Estás aislado ${timeoutUntilPhrase(until, now)}. No podés enviar mensajes ni hablar por voz.`;
}

/**
 * Barra de mensajes del aislado (placeholder en amarillo): solo lo de escribir, la voz
 * tiene su propio cartel. "Estás aislado hasta las 01:11. No podés enviar mensajes."
 */
export function myTimeoutComposerNotice(until: string, now: Date = new Date()): string {
  return `Estás aislado ${timeoutUntilPhrase(until, now)}. No podés enviar mensajes.`;
}

/**
 * Aviso al intentar escribir, enviar o abrir regalo o emoji estando aislado.
 * "No podés enviar mensajes: estás aislado hasta las 01:11."
 */
export function myTimeoutBlockedAttemptNotice(until: string, now: Date = new Date()): string {
  return `No podés enviar mensajes: estás aislado ${timeoutUntilPhrase(until, now)}.`;
}

/** Tooltip de la marca en la lista de miembros. */
export function memberTimeoutLabel(until: string, now: Date = new Date()): string {
  return `Aislado ${timeoutUntilPhrase(until, now)}`;
}

/**
 * `until` del 403 member_timed_out de messaging (crear, editar o reaccionar estando
 * aislado), o null si el error es otro.
 */
export function memberTimedOutUntil(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.status !== 403) return null;
  const body = error.body?.error;
  if (typeof body !== 'object' || body === null) return null;
  const { code, until } = body as { code?: unknown; until?: unknown };
  return code === MEMBER_TIMED_OUT_CODE && typeof until === 'string' ? until : null;
}

/** Mensaje para el usuario si el error es el 403 member_timed_out; si no, null. */
export function memberTimedOutMessage(error: unknown, now: Date = new Date()): string | null {
  const until = memberTimedOutUntil(error);
  return until ? myTimeoutNotice(until, now) : null;
}

const commonModerationMessage = (error: ApiError): string | null => {
  if (isServerSuspendedError(error))
    return 'Este servidor está suspendido por el staff de Discordia.';
  switch (error.status) {
    case 401:
      return 'Tu sesión venció. Volvé a iniciar sesión para continuar.';
    case 403:
      return error.body?.detail === TARGET_ROLE_TOO_HIGH_DETAIL
        ? 'No podés moderar a alguien con un rol igual o superior al tuyo.'
        : 'No tenés permiso para aislar miembros de este servidor.';
    case 404:
      return 'El miembro ya no pertenece al servidor. Actualizá la lista.';
    case 429:
      return 'Esperá un momento antes de volver a intentarlo.';
    default:
      return null;
  }
};

/** Errores de PUT .../timeout (aislar). */
export function getMemberTimeoutErrorMessage(error: unknown): string {
  const fallback = 'No se pudo aislar al miembro. Probá de nuevo.';
  if (!(error instanceof ApiError)) return fallback;
  const code = error.body?.code;
  if (error.status === 409 && code === 'OWNER_CANNOT_BE_TIMED_OUT')
    return 'No se puede aislar al propietario del servidor.';
  if (error.status === 409 && code === 'ADMINISTRATOR_CANNOT_BE_TIMED_OUT')
    return 'No se puede aislar a un administrador.';
  if (error.status === 400)
    return error.body?.detail === 'users cannot time out themselves'
      ? 'No podés aislarte a vos mismo.'
      : 'Elegí una de las duraciones disponibles.';
  return commonModerationMessage(error) ?? fallback;
}

/** Errores de DELETE .../timeout (quitar aislamiento). */
export function getLiftMemberTimeoutErrorMessage(error: unknown): string {
  const fallback = 'No se pudo quitar el aislamiento. Probá de nuevo.';
  if (!(error instanceof ApiError)) return fallback;
  if (error.status === 409) return 'No se puede modificar el aislamiento del propietario.';
  if (error.status === 400) return 'No podés quitarte el aislamiento a vos mismo.';
  return commonModerationMessage(error) ?? fallback;
}

/**
 * Opción del menú del miembro. Aislar a alguien que ya está aislado reemplaza su
 * aislamiento (servers hace upsert): por eso se llama "Cambiar aislamiento".
 */
export function memberTimeoutMenuLabel(isTimedOut: boolean): string {
  return isTimedOut ? 'Cambiar aislamiento' : 'Aislar temporalmente';
}

export interface MemberTimeoutDialogCopy {
  title: string;
  confirmLabel: string;
  pendingLabel: string;
  /** Solo si ya está aislado: cuándo termina el actual y que la nueva duración lo reemplaza. */
  currentNotice: string | null;
}

/**
 * Textos del modal de aislar. `timedOutUntil`: el aislamiento vigente del miembro (o
 * null); si ya venció se trata como no aislado.
 */
export function memberTimeoutDialogCopy(
  name: string,
  timedOutUntil: string | null | undefined,
  now: Date = new Date(),
): MemberTimeoutDialogCopy {
  if (!timedOutUntil || !isTimeoutActive(timedOutUntil, now.getTime())) {
    return {
      title: `Aislar temporalmente a ${name}`,
      confirmLabel: 'Aislar',
      pendingLabel: 'Aislando...',
      currentNotice: null,
    };
  }
  return {
    title: `Cambiar aislamiento de ${name}`,
    confirmLabel: 'Cambiar',
    pendingLabel: 'Cambiando...',
    currentNotice: `Ahora está aislado ${timeoutUntilPhrase(timedOutUntil, now)}. La nueva duración reemplaza a la actual y empieza a contar desde ahora.`,
  };
}

/** Rol más alto de un miembro: alcanza con su posición y sus permisos. */
export interface MemberTimeoutRole {
  position: number;
  permissions: readonly string[];
}

export interface MemberTimeoutActionsInput {
  actorId: string | null | undefined;
  targetUserId: string;
  ownerId: string;
  /** El actor modera el servidor (owner o un rol con ADMINISTRATOR). */
  canModerate: boolean;
  /** Rol más alto del actor y del miembro (null o ausente = sin roles). */
  actorRole?: MemberTimeoutRole | null;
  targetRole?: MemberTimeoutRole | null;
  timedOutUntil?: string | null;
  /** Para tests; por defecto Date.now(). */
  now?: number;
}

export interface MemberTimeoutActions {
  /** "Aislar temporalmente" o "Cambiar aislamiento" (ver menuLabel). */
  canTimeout: boolean;
  /** "Quitar aislamiento": solo con uno vigente. */
  canLiftTimeout: boolean;
  isTimedOut: boolean;
  menuLabel: string;
}

/**
 * Qué opciones de aislamiento ve quien mira sobre un miembro (web y mobile). Oculta
 * lo que servers rechazaría seguro, con el rol más alto de cada uno: el owner modera
 * a cualquiera; un administrador, solo a roles estrictamente menores. Nunca sobre uno
 * mismo ni el owner, y nunca se aísla a un ADMINISTRATOR. Servers vuelve a validar todo.
 */
export function memberTimeoutActions({
  actorId,
  targetUserId,
  ownerId,
  canModerate,
  actorRole,
  targetRole,
  timedOutUntil,
  now = Date.now(),
}: MemberTimeoutActionsInput): MemberTimeoutActions {
  const actor = actorId?.toLowerCase();
  const target = targetUserId.toLowerCase();
  const owner = ownerId.toLowerCase();
  const isOther = Boolean(actor && actor !== target);
  const isOwnerActing = isOther && actor === owner;
  const moderatesTarget =
    canModerate &&
    isOther &&
    target !== owner &&
    (isOwnerActing || (targetRole?.position ?? -1) < (actorRole?.position ?? -1));
  const targetIsAdministrator = Boolean(targetRole?.permissions.includes('ADMINISTRATOR'));
  const isTimedOut = isTimeoutActive(timedOutUntil, now);
  return {
    canTimeout: moderatesTarget && !targetIsAdministrator,
    canLiftTimeout: moderatesTarget && isTimedOut,
    isTimedOut,
    menuLabel: memberTimeoutMenuLabel(isTimedOut),
  };
}
