// Configuración platform-agnostic (web: import.meta.env; mobile: constants/AsyncStorage).
export { configureDiscordia, getDiscordiaConfig } from './config';
export type { ApiRoute, DiscordiaConfig } from './config';

// Storage inyectable (web: localStorage; mobile: AsyncStorage).
export { createWebStorage, createMemoryStorage } from './storage';
export type { StorageAdapter } from './storage';

// Utilidades compartidas.
export { newUUID } from './uuid';

// Tipos compartidos.
export * from './types/api';
export * from './types/auth';
export * from './types/invite';
export * from './types/media';
export * from './types/message';
export * from './types/ownershipTransfer';
export * from './types/profile';
export * from './types/server';
export * from './types/user';
export * from './types/direct';

// Sesión persistida de auth.
export {
  AUTH_SESSION_KEY,
  getStoredSession,
  getStoredUser,
  storeSession,
  removeStoredSession,
} from './auth/authStorage';

// Auth: contexto, provider y hook.
export { AuthContext } from './auth/AuthContext';
export { AuthProvider } from './auth/AuthProvider';
export { useAuth } from './auth/useAuth';

// Cliente HTTP + APIs.
export { apiClient, ApiError, setUnauthorizedHandler } from './api/client';
export { authApi } from './api/auth';
export { getAuthHeaders } from './api/authHeaders';
export { usersApi, MAX_USER_IDS_PER_REQUEST } from './api/users';
export { clearUserProfilesCache, useUserProfiles } from './users/useUserProfiles';
export { ownershipTransfersApi } from './api/ownershipTransfers';
export { messagesApi } from './api/messages';
export { useMessageSearch, useSearchMembers } from './search/useMessageSearch';
export { directMessagesApi } from './api/directMessages';
export { mediaApi } from './api/media';
export type { RemoteFileInput } from './api/media';
export { profileApi } from './api/profile';
export { serversApi } from './api/servers';
export { invitesApi } from './api/invites';
export { getUserErrorMessage } from './api/userError';

// Mensajería en tiempo real (REST + Socket.IO).
export { useChannelConversation } from './realtime/useChannelConversation';
export { useDirectConversation } from './realtime/useDirectConversation';
export { useDirectBlock } from './realtime/useDirectBlock';
export { useDirectMessagesRealtime } from './realtime/useDirectMessagesRealtime';
export type { DirectMessagesRealtime } from './realtime/useDirectMessagesRealtime';
export type { ConversationView } from './realtime/useDirectConversation';
export type { UseChannelConversationResult } from './realtime/useChannelConversation';
export { useChannelRealtime } from './realtime/useChannelRealtime';
export { useServerOrderRealtime } from './realtime/useServerOrderRealtime';
export type { UseChannelRealtimeResult } from './realtime/useChannelRealtime';
export { conversationReducer, initialConversationState, mergeMessages } from './realtime/conversationReducer';
export type { ConversationAction, ConversationState, PendingMessage } from './realtime/conversationReducer';
