/** suspended: el staff bloqueó el servidor; sus endpoints responden 403 hasta que lo reactive. */
export type ServerStatus = 'active' | 'suspended';

/** Mismo límite que discordia-servers para el nombre del servidor (sin espacios externos). */
export const SERVER_NAME_MAX_LENGTH = 100;

export interface ServerSummary {
  id: string;
  name: string;
  iconUrl: string | null;
  /**
   * Banner de la cabecera (SCRUM-53). discordia-servers siempre lo manda (null = sin
   * banner); opcional para tolerar un backend anterior.
   */
  bannerUrl?: string | null;
  ownerId: string;
  /** GET /servers/me siempre lo manda; ausente (p. ej. al crear) equivale a active. */
  status?: ServerStatus;
  /**
   * Server.updatedAt de la última versión conocida. GET /servers/me no lo manda; lo
   * completan la respuesta del PATCH y el evento server.updated, y sirve para
   * descartar avisos más viejos (ver applyServerUpdate).
   */
  updatedAt?: string;
}

export interface Server extends ServerSummary {
  createdAt: string;
  updatedAt: string;
}

/**
 * PATCH /servers/{serverId}: solo los campos que cambian (al menos uno). null en
 * iconUrl o bannerUrl quita la imagen. Las URLs tienen que venir de discordia-media.
 */
export interface UpdateServerInput {
  name?: string;
  iconUrl?: string | null;
  bannerUrl?: string | null;
}

export interface ServerListResponse {
  data: ServerSummary[];
}

/** Servidor activo donde el usuario actual y otro usuario son miembros (CA1). */
export interface CommonServer {
  id: string;
  name: string;
  iconUrl: string | null;
}

export interface CommonServersResponse {
  data: CommonServer[];
}

export interface LeaveServerResponse {
  serverId: string;
  leftNow: boolean;
}

export interface ServerMember {
  membershipId: string;
  userId: string;
  joinedAt: string;
  /**
   * Fin del aislamiento temporal vigente (ISO 8601), o null si no está aislado o ya
   * venció. Solo lo trae GET /servers/{id}/members (no la lista de miembros de un rol).
   */
  timedOutUntil?: string | null;
}

export interface ServerMembersPage {
  data: ServerMember[];
  nextCursor: string | null;
}

/**
 * Rol de un servidor (`GET /servers/{serverId}/roles`). `permissions` es el
 * catálogo de servidores (ADMINISTRATOR, MANAGE_ROLES, CREATE_INVITES, VIEW_CHANNEL, SEND_MESSAGES,
 * CONNECT_VOICE, MENTION_ROLES, MENTION_EVERYONE, PIN_MESSAGES, MANAGE_MESSAGES,
 * MANAGE_EMOJIS).
 */
export interface ServerRole {
  id: string;
  serverId: string;
  name: string;
  position: number;
  permissions: string[];
  createdAt: string;
  updatedAt: string;
}

export const SERVER_PERMISSIONS = [
  'ADMINISTRATOR',
  'MANAGE_ROLES',
  'CREATE_INVITES',
  'VIEW_CHANNEL',
  'SEND_MESSAGES',
  'CONNECT_VOICE',
  'MENTION_ROLES',
  'MENTION_EVERYONE',
  'PIN_MESSAGES',
  'MANAGE_MESSAGES',
  'MANAGE_EMOJIS',
] as const;
export type ServerPermission = (typeof SERVER_PERMISSIONS)[number];

export interface RoleManagementCapabilities {
  canEditPermissions: boolean;
  selectablePermissions: string[];
  requiredPermissions: string[];
  canAssignToEligibleMembers: boolean;
  canRemoveFromEligibleMembers: boolean;
  canReorder: boolean;
}

export interface RoleManagementContext {
  serverId: string;
  defaultRoleId: string | null;
  actor: {
    isOwner: boolean;
    hasAdministratorRole: boolean;
    hasManageRolesPermission: boolean;
    highestRolePosition: number | null;
    canCreateRoles: boolean;
    grantablePermissions: string[];
    reorderablePositions: number[];
  };
  roles: (ServerRole & { assignedToActor: boolean; capabilities: RoleManagementCapabilities })[];
}

export interface ServerRolesResponse {
  data: ServerRole[];
}

export interface DefaultRoleResponse {
  serverId: string;
  defaultRoleId: string | null;
}

/** Direct MembershipRole assignments only; total is informational across pages. */
export interface RoleMembersPage extends ServerMembersPage {
  total: number;
}

export type MemberRoleUnavailableReason =
  | 'MISSING_MANAGE_ROLES_PERMISSION'
  | 'TARGET_PROTECTED'
  | 'INSUFFICIENT_ROLE_HIERARCHY'
  | 'ROLE_PERMISSIONS_OUT_OF_SCOPE'
  | 'ROLE_ALREADY_ASSIGNED'
  | 'ROLE_NOT_ASSIGNED';

export interface MemberRolesContext {
  serverId: string;
  membershipId: string;
  roles: {
    roleId: string;
    name: string;
    position: number;
    assigned: boolean;
    canAssign: boolean;
    canRemove: boolean;
    assignUnavailableReason: MemberRoleUnavailableReason | null;
    removeUnavailableReason: MemberRoleUnavailableReason | null;
  }[];
}

/**
 * `Server.defaultPermissions`: permisos que todo miembro tiene sin necesidad de
 * rol (equivalente al rol `@everyone`). `canManage` indica si el usuario actual
 * puede editarlos (owner o miembro con ADMINISTRATOR).
 */
export interface DefaultPermissions {
  serverId: string;
  permissions: string[];
  canManage: boolean;
  /**
   * Permisos efectivos del usuario actual (defaults + roles, todo el catálogo
   * para owner/ADMINISTRATOR). Puede faltar contra un servidor viejo; en ese
   * caso la UI no ofrece `@everyone`.
   */
  actorPermissions?: string[];
}

/** Palabras prohibidas del servidor (filtro automático). Solo owner o ADMINISTRATOR. */
export interface WordFilter {
  serverId: string;
  words: string[];
  canManage: boolean;
}

/** Emoji personalizado de un servidor (`GET /servers/{id}/emojis`). */
export interface ServerEmoji {
  id: string;
  serverId: string;
  /** Se escribe `:name:`; viaja como `<:name:id>` o `<a:name:id>`. */
  name: string;
  url: string;
  /** GIF: se muestra animado. */
  animated: boolean;
  createdBy: string;
  createdAt: string;
}

export interface ServerEmojiList {
  serverId: string;
  emojis: ServerEmoji[];
  /** Lugares totales del servidor (hoy 50). */
  capacity: number;
  /** Owner, MANAGE_EMOJIS o ADMINISTRATOR: puede cargar y eliminar. */
  canManage: boolean;
}

/** `GET /servers/emojis?ids=`: para dibujar mensajes y reacciones (incluye eliminados). */
export interface ResolvedEmoji {
  id: string;
  serverId: string;
  name: string;
  url: string;
  animated: boolean;
  /** false si se eliminó: se sigue viendo en lo ya enviado, pero no se puede usar. */
  available: boolean;
}

/** Plantillas de `POST /servers` (el catálogo de canales vive en discordia-servers). */
export type ServerTemplateId = 'custom' | 'gaming' | 'friends' | 'study' | 'school';

export interface ServerTemplateChannel {
  name: string;
  type: 'TEXT' | 'VOICE';
}

export interface ServerTemplateCategory {
  name: string;
  channels: ServerTemplateChannel[];
}

/** Una plantilla de `GET /servers/templates`: textos de la tarjeta y lo que crea. */
export interface ServerTemplate {
  id: ServerTemplateId;
  title: string;
  emoji: string;
  description: string;
  /** Canales sin categoría, en orden. */
  uncategorized: ServerTemplateChannel[];
  /** Categorías en orden, cada una con sus canales. */
  categories: ServerTemplateCategory[];
}

export interface CreateServerInput {
  name: string;
  /** Estructura inicial de categorías y canales. Sin valor, el backend usa `custom`. */
  template?: ServerTemplateId;
}

export type ChannelType = 'TEXT' | 'VOICE' | 'THREAD';
export type CreatableChannelType = Exclude<ChannelType, 'THREAD'>;

export interface CreateChannelInput {
  name: string;
  type: CreatableChannelType;
  categoryId: string | null;
}

export interface Channel {
  id: string;
  serverId: string;
  name: string;
  type: ChannelType;
  topic: string | null;
  categoryId: string | null;
  position: number;
  createdAt: string;
  /** Actor-specific, supplied by GET channels; create/update responses may omit it. */
  effectivePermissions?: string[];
  /** Presente solo en hilos. */
  parentChannelId?: string | null;
  ownerId?: string | null;
  archived?: boolean;
  archivedAt?: string | null;
  sourceMessageId?: string | null;
  resolved?: boolean;
  resolvedAt?: string | null;
  acceptedMessageId?: string | null;
}

export interface ThreadChannel extends Channel {
  type: 'THREAD';
  parentChannelId: string;
  ownerId: string;
  archived: boolean;
  archivedAt: string | null;
  sourceMessageId: string | null;
  /** Marcado como resuelto por quien inició el hilo (estilo Stack Overflow). */
  resolved: boolean;
  resolvedAt: string | null;
  /** Mensaje del hilo destacado como respuesta. */
  acceptedMessageId: string | null;
  effectivePermissions: string[];
  /** Cambios de nombre en orden cronológico (avisos del sistema dentro del hilo). */
  renames: ThreadRename[];
  /** Resoluciones en orden cronológico (avisos del sistema dentro del hilo). */
  resolutionEvents: ThreadResolutionEvent[];
}

export type ThreadResolutionKind = 'RESOLVED' | 'ANSWER_ACCEPTED' | 'REOPENED';

export interface ThreadResolutionEvent {
  id: string;
  actorId: string;
  kind: ThreadResolutionKind;
  /** Mensaje destacado (solo ANSWER_ACCEPTED). */
  messageId: string | null;
  createdAt: string;
}

export interface ThreadRename {
  id: string;
  actorId: string;
  name: string;
  createdAt: string;
}

export interface CreateThreadInput {
  name: string;
  sourceMessageId?: string | null;
}

export interface UpdateThreadInput {
  name?: string;
  archived?: boolean;
  /** false reabre el hilo y quita la respuesta destacada. */
  resolved?: boolean;
  /** Destacar un mensaje como respuesta deja el hilo resuelto; null quita el destacado. */
  acceptedMessageId?: string | null;
}

export interface VisibleChannel extends Channel {
  effectivePermissions: string[];
}

export interface ChannelRoleOverride {
  channelId: string;
  roleId: string;
  name: string;
  position: number;
  configured: boolean;
  allow: string[];
  deny: string[];
}

export interface ChannelPermissionsSnapshot {
  channelId: string;
  channelType: ChannelType;
  availablePermissions: string[];
  version: number;
  data: ChannelRoleOverride[];
}

export type ChannelPermissionChange =
  { roleId: string; reset: true } | { roleId: string; allow: string[]; deny: string[] };

export interface BatchChannelPermissionsInput {
  expectedVersion: number;
  changes: ChannelPermissionChange[];
}

export interface UpdateChannelInput {
  name?: string;
  topic?: string | null;
  categoryId?: string | null;
  position?: number;
}

export interface Category {
  id: string;
  serverId: string;
  name: string;
  position: number;
  createdAt: string;
}

export interface CreateCategoryInput {
  name: string;
}

export interface ServerBansPage {
  data: ServerBan[];
  nextCursor: string | null;
}

export interface ServerBan {
  id: string;
  serverId: string;
  userId: string;
  bannedBy: string;
  reason: string | null;
  createdAt: string;
}
