// Configuración platform-agnostic (web: import.meta.env; mobile: constants/AsyncStorage).
export { configureDiscordia, getDiscordiaConfig } from './config';
export { auditActionLabel, useServerAuditLog } from './servers/useServerAuditLog';
export type {
  AuditLogEntry,
  AuditLogPage,
  AuditLogFilters,
  AuditLogParticipants,
} from './types/auditLog';
export {
  notifyChannelAccessChanged,
  subscribeChannelAccessChanges,
} from './servers/channelAccessChanges';
export {
  MEMBER_TIMED_OUT_CODE,
  MEMBER_TIMEOUT_DURATIONS,
  MEMBER_TIMEOUT_REASON_MAX_LENGTH,
  formatTimeoutUntil,
  getLiftMemberTimeoutErrorMessage,
  getMemberTimeoutErrorMessage,
  isTimeoutActive,
  memberTimedOutMessage,
  memberTimedOutUntil,
  memberTimeoutActions,
  memberTimeoutDialogCopy,
  memberTimeoutMenuLabel,
  memberTimeoutLabel,
  myTimeoutBlockedAttemptNotice,
  myTimeoutComposerNotice,
  myTimeoutNotice,
  timeoutUntilPhrase,
} from './servers/memberTimeout';
export {
  MAX_TIMER_DELAY_MS,
  MEMBER_TIMEOUT_EXPIRY_MARGIN_MS,
  clearMyMemberTimeoutCache,
  refreshMyMemberTimeout,
  reportMemberTimedOut,
  useMyMemberTimeout,
} from './servers/useMyMemberTimeout';
export type { MyMemberTimeoutState, UseMyMemberTimeoutResult } from './servers/useMyMemberTimeout';
export type {
  MemberTimeoutActions,
  MemberTimeoutActionsInput,
  MemberTimeoutDialogCopy,
  MemberTimeoutRole,
} from './servers/memberTimeout';
export type { ApiRoute, DiscordiaConfig } from './config';

// Storage inyectable (web: localStorage; mobile: AsyncStorage).
export { createWebStorage, createMemoryStorage } from './storage';
export type { StorageAdapter } from './storage';

// Utilidades compartidas.
export { newUUID } from './uuid';

// Menciones: parseo/render de `<@userId>` y `<@&roleId>`, resaltado y autocompletado.
export {
  activeMentionQuery,
  applyMention,
  applyRoleMention,
  buildMentionToken,
  buildRoleMentionToken,
  extractMentionedRoleIds,
  extractMentionedUserIds,
  filterMentionCandidates,
  filterRoleCandidates,
  isEveryoneMentionQuery,
  isMentioned,
  mentionLabel,
  mentionsUser,
  roleMentionLabel,
  splitMessageContent,
} from './mentions/mentions';
export type { MentionCandidate, MessageSegment, RoleMentionCandidate } from './mentions/mentions';
export { splitLinks } from './links/links';
export type { LinkPart } from './links/links';
// Markdown de los mensajes (negrita, cursiva, código, citas, spoilers) y resaltado de código.
export {
  hasMarkdown,
  markdownInlineText,
  parseMarkdown,
  parseMarkdownInline,
} from './markdown/markdown';
export type { MarkdownBlock, MarkdownInline, MarkdownStyle } from './markdown/markdown';
export { highlightCode, isHighlightedLanguage } from './markdown/highlight';
export type { CodeToken, CodeTokenType } from './markdown/highlight';
export {
  BOT_COMMAND_PREFIX,
  filterBotCommands,
  findBotMember,
  MUSIC_BOT_COMMANDS,
  readCommandQuery,
} from './commands/botCommands';
export type { BotCommand } from './commands/botCommands';
export { replyExcerpt } from './replies/replyExcerpt';
export {
  buildPollInput,
  DEFAULT_POLL_DURATION,
  isPollEnded,
  myPollVotes,
  pollDurationLabel,
  pollErrorMessage,
  pollPercentages,
  pollTimeLeftLabel,
  pollVoterCount,
  pollVotesLabel,
  pollWinners,
} from './polls/pollState';
export { pinErrorMessage } from './pins/pinErrors';
export * from './boosts';
export {
  FORWARDED_LABEL,
  buildForwardInput,
  canForwardMessage,
  canShowForwardSource,
  filterForwardTargets,
  forwardErrorMessage,
  forwardMessage,
  forwardTargetKey,
  forwardedSourceLabel,
} from './forward/forward';
export type { ForwardOrigin, ForwardTarget } from './forward/forward';
export { useForwardTargets, writableChannels } from './forward/useForwardTargets';
export {
  EMOJI_RULES,
  customEmojisAsText,
  emojiCapacityProblem,
  emojiErrorMessage,
  emojiFileProblem,
  emojiNameProblem,
  extractCustomEmojiIds,
  formatCustomEmojiToken,
  parseCustomEmojiToken,
  splitCustomEmojiText,
  suggestEmojiName,
  uploadServerEmoji,
} from './emojis/customEmojis';
export type { CustomEmojiToken, EmojiTextSegment } from './emojis/customEmojis';
export {
  forgetDeletedEmoji,
  getCachedEmoji,
  getCachedServerEmojis,
  loadServerEmojis,
  rememberCreatedEmoji,
  requestEmojis,
  resetEmojiCache,
  subscribeEmojiCache,
  useResolvedEmojis,
  useServerEmojiLists,
} from './emojis/emojiCache';

// Tonos de llamada y sonidos de mensaje.
export * from './sounds';

// Tipos compartidos.
export * from './types/api';
export * from './types/auth';
export * from './types/call';
export * from './types/invite';
export * from './types/media';
export * from './types/message';
export * from './types/music';
export * from './types/ownershipTransfer';
export * from './types/profile';
export * from './types/membershipEvents';
export * from './types/memberTimeout';
export * from './types/readState';
export * from './types/report';
export * from './types/notificationSettings';
export * from './types/push';
export * from './types/server';
export * from './types/serverActivity';
export { serverActivityCsv, serverActivityCsvFilename } from './metrics/serverActivityCsv';
export * from './types/memberGrowth';
export * from './types/user';
export * from './types/friends';
export * from './types/direct';
export * from './types/voice';
export * from './types/presence';
export * from './types/connections';
export * from './types/platformStatus';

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
export { useTwoFactorLogin } from './auth/useTwoFactorLogin';
export { classifyTwoFactorLoginError, looksLikeRecoveryCode } from './auth/twoFactorErrors';
export type { TwoFactorLoginError } from './auth/twoFactorErrors';
export {
  GOOGLE_LOGIN_FAILED_MESSAGE,
  GOOGLE_UNAVAILABLE_MESSAGE,
  googleAuthErrorMessage,
  isIdentityProviderUnavailable,
} from './auth/googleAuth';
export { useUsernameAvailability } from './auth/useUsernameAvailability';
export type { UsernameAvailabilityState } from './auth/useUsernameAvailability';

// Cliente HTTP + APIs.
export { apiClient, ApiError, setUnauthorizedHandler } from './api/client';
export { authApi, isMfaChallenge, MfaRequiredError, MFA_REQUIRED_MESSAGE } from './api/auth';
export { twoFactorApi } from './api/twoFactor';
export {
  connectionsApi,
  parseSpotifyCallbackResult,
  spotifyCallbackMessage,
} from './api/connections';
export { getAuthHeaders } from './api/authHeaders';
export { usersApi, MAX_USER_IDS_PER_REQUEST } from './api/users';
// Amigos (US Amigos): API de users, provider compartido y mensajes de error.
export { friendsApi } from './api/friends';
export { friendInvitesApi } from './api/friendInvites';
export {
  FRIEND_INVITE_PATH,
  friendInviteCodeFrom,
  friendInviteUrl,
} from './friends/friendInviteLink';
export { FriendsContext, FriendsProvider, useFriends } from './friends/FriendsProvider';
export type { FriendsContextValue, FriendsProviderProps } from './friends/FriendsProvider';
export {
  OwnershipTransfersContext,
  OwnershipTransfersProvider,
  useOwnershipTransfers,
} from './ownershipTransfers/OwnershipTransfersProvider';
export type {
  OwnershipTransfersContextValue,
  OwnershipTransfersProviderProps,
} from './ownershipTransfers/OwnershipTransfersProvider';
export { useUnreadOwnershipNotices } from './ownershipTransfers/useUnreadOwnershipNotices';
export type {
  UnreadOwnershipNoticesOptions,
  UnreadOwnershipNoticesState,
} from './ownershipTransfers/useUnreadOwnershipNotices';
export { friendErrorMessage } from './friends/friendErrors';
export {
  clearUserProfilesCache,
  updateCachedUserProfile,
  useUserProfiles,
} from './users/useUserProfiles';
export { formatCustomStatus, hasCustomStatus } from './users/customStatus';
export type { CustomStatusLike } from './users/customStatus';
export { usePublicProfile } from './users/usePublicProfile';
export type { UsePublicProfileResult } from './users/usePublicProfile';
export { defaultServerChannel } from './servers/defaultChannel';
export {
  FALLBACK_SERVER_TEMPLATES,
  clearServerTemplatesCache,
  findServerTemplate,
  hasTemplateStructure,
  suggestedServerName,
  useServerTemplates,
} from './servers/templates';
export type { ServerAudience, UseServerTemplatesResult } from './servers/templates';
export { useCommonServers } from './servers/useCommonServers';
export type { UseCommonServersResult } from './servers/useCommonServers';
export {
  DEFAULT_NOTIFICATIONS_SOCKET_PATH,
  getNotificationsSocketPath,
  getNotificationsSocketUrl,
} from './api/notificationsClient';
export { clearServerMembersCache, useServerMembers } from './servers/useServerMembers';
export type { UseServerMembersResult } from './servers/useServerMembers';
export { clearServerRolesCache, useServerRoles } from './servers/useServerRoles';
export type { UseServerRolesResult } from './servers/useServerRoles';
export { useRoleManagement, getRoleManagementErrorMessage } from './servers/useRoleManagement';
export { useMemberRoles } from './servers/useMemberRoles';
export { useRoleMembers } from './servers/useRoleMembers';
export {
  isRoleOrderAllowed,
  moveRoleInAllowedSlots,
  roleManagementRevision,
} from './servers/roleOrder';
export {
  clearServerPermissionsCache,
  refreshServerPermissions,
  useServerPermissions,
} from './servers/useServerPermissions';
export type { UseServerPermissionsResult } from './servers/useServerPermissions';
export { useServerOrderAccess } from './servers/useServerOrderAccess';
export { ownershipTransfersApi } from './api/ownershipTransfers';
export { messagesApi } from './api/messages';
export { pressComponentErrorMessage } from './components/messageComponents';
export { useMessageSearch, useSearchMembers } from './search/useMessageSearch';
export { useServerMedia } from './gallery/useServerMedia';
export { directMessagesApi } from './api/directMessages';
export { readStatesApi } from './api/readStates';
export { useNotificationHistory } from './notifications/useNotificationHistory';
export {
  clearThreadCache,
  formatChannelPlace,
  getThreadCached,
  peekThread,
  useChannelPlaces,
  useThreadLookup,
} from './notifications/channelPlaces';
export type { ChannelPlace, ChannelRef, ThreadLookupStatus } from './notifications/channelPlaces';
export type { NotificationHistoryState } from './notifications/useNotificationHistory';
export { pushApi } from './api/push';
export { notificationSettingsApi } from './api/notificationSettings';
export {
  MEDIA_IMAGE_RULES,
  MediaUploadRejectedError,
  mediaApi,
  mediaUploadProblem,
} from './api/media';
export type { ImagePurpose, RemoteFileInput } from './api/media';
export {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_RULES,
  AttachmentRejectedError,
  attachmentErrorFromApi,
  attachmentNeedsPremium,
  attachmentProblem,
  attachmentSendFailure,
  createAttachmentUploader,
  formatFileSize,
  isImageAttachment,
  isVideoAttachment,
  normalizeAttachmentType,
  tooManyAttachmentsMessage,
  uploadAttachment,
} from './attachments/attachments';
export type { AttachmentFile } from './attachments/attachments';
export {
  GIF_PAGE_SIZE,
  attachmentsLabel,
  gifAsAttachment,
  gifErrorFromApi,
  gifsApi,
  isGifAttachment,
} from './gifs/gifs';
export { profileApi } from './api/profile';
export { serversApi } from './api/servers';
export { invitesApi } from './api/invites';
export { musicApi } from './api/music';
export { voiceApi } from './api/voice';
export { callsApi } from './api/calls';
export { getUserErrorMessage, isServerSuspendedError } from './api/userError';
export {
  BLOCKED_WORDS_CODE,
  MAX_BLOCKED_WORD_LENGTH,
  MAX_BLOCKED_WORDS,
  blockedWordProblem,
  blockedWordsFromError,
  blockedWordsMessage,
  foldBlockedWord,
  normalizeBlockedWord,
} from './moderation/blockedWords';
export { canManageMessages, deletedMessageText } from './moderation/messageModeration';
export { getPlatformStatus } from './api/platformStatus';

// Mensajería en tiempo real (REST + Socket.IO).
export { useChannelConversation } from './realtime/useChannelConversation';
export { useDirectConversation } from './realtime/useDirectConversation';
export { useDirectBlock } from './realtime/useDirectBlock';
export { useDirectMessagesRealtime } from './realtime/useDirectMessagesRealtime';
export type {
  DirectMessagesRealtime,
  DirectTypingEvent,
} from './realtime/useDirectMessagesRealtime';
export { useDirectTyping } from './realtime/useDirectTyping';
export type { DirectTyping } from './realtime/useDirectTyping';
export {
  TYPING_NOTIFY_INTERVAL_MS,
  TYPING_TTL_MS,
  createTypingNotifier,
  formatTypingText,
  useTypingUsers,
} from './realtime/typing';
export type { TypingUsers } from './realtime/typing';
export type { ConversationView } from './realtime/useDirectConversation';
export type {
  ChannelConversationOptions,
  SendOptions,
  UseChannelConversationResult,
} from './realtime/useChannelConversation';
export { useChannelRealtime } from './realtime/useChannelRealtime';
export { useServerOrderRealtime } from './realtime/useServerOrderRealtime';
export type { UseChannelRealtimeResult } from './realtime/useChannelRealtime';
export { useMentionNotifications } from './realtime/useMentionNotifications';
export type {
  MentionNotification,
  UseMentionNotificationsResult,
} from './realtime/useMentionNotifications';
export { MentionEventsContext } from './realtime/MentionEventsContext';
export { useChannelNotifications } from './realtime/useChannelNotifications';
export type {
  ChannelNotification,
  UseChannelNotificationsResult,
} from './realtime/useChannelNotifications';
export { NotificationEventsContext } from './realtime/NotificationEventsContext';
export type {
  MessageAlert,
  NotificationEventListeners,
  NotificationEventsContextValue,
} from './realtime/NotificationEventsContext';

// Preferencias de notificación por canal y servidor (#64/#65).
export { NotificationSettingsProvider } from './notificationSettings/NotificationSettingsProvider';
export type { NotificationSettingsProviderProps } from './notificationSettings/NotificationSettingsProvider';
export { NotificationSettingsContext } from './notificationSettings/NotificationSettingsContext';
export type { NotificationSettingsContextValue } from './notificationSettings/NotificationSettingsContext';
export { useNotificationSettings } from './notificationSettings/useNotificationSettings';
export {
  DEFAULT_NOTIFICATION_LEVEL,
  resolveNotificationLevel,
} from './notificationSettings/resolveNotificationLevel';
export type { MentionEventsContextValue, MentionListener } from './realtime/MentionEventsContext';
export {
  conversationReducer,
  initialConversationState,
  mergeMessages,
} from './realtime/conversationReducer';
export type {
  ConversationAction,
  ConversationState,
  PendingMessage,
  PendingReply,
} from './realtime/conversationReducer';

// Voz: presencia en tiempo real (SCRUM-24). La conexion de AUDIO es especifica de cada
// plataforma (livekit-client en web, @livekit/react-native en mobile) y vive en cada app.
export { useVoicePresence, VOICE_SOCKET_PATH } from './realtime/useVoicePresence';
export type { UseVoicePresenceResult } from './realtime/useVoicePresence';
export { useCallSignals } from './realtime/useCallSignals';
export { voicePresenceReducer, initialVoicePresence } from './realtime/voicePresenceReducer';
export type { VoicePresenceAction, VoicePresenceState } from './realtime/voicePresenceReducer';

// Presencia en tiempo real (CA1: en línea / desconectado). Un PresenceProvider por sesión
// en la raíz de la app; cada componente usa useUserPresence(ids) para mirar a otros.
export { PresenceProvider, PRESENCE_SOCKET_PATH } from './realtime/PresenceProvider';
export type { PresenceProviderProps } from './realtime/PresenceProvider';
export { PresenceContext } from './realtime/PresenceContext';
export type { PresenceContextValue } from './realtime/PresenceContext';
export { useUserPresence } from './realtime/useUserPresence';
export type { UseUserPresenceResult } from './realtime/useUserPresence';
export { usePresenceControls } from './realtime/usePresenceControls';
export type { UsePresenceControlsResult } from './realtime/usePresenceControls';
export { userPresenceReducer, initialUserPresence } from './realtime/presenceReducer';
export type { UserPresenceAction, UserPresenceState } from './realtime/presenceReducer';
export {
  activityLabel,
  formatActivityTrack,
  initialUserActivity,
  userActivityReducer,
} from './realtime/activityReducer';
export type { UserActivityAction, UserActivityState } from './realtime/activityReducer';

// No leídos (discordia-notifications: REST + Socket.IO).
export { UnreadProvider } from './realtime/UnreadProvider';
export type { UnreadProviderProps } from './realtime/UnreadProvider';
export { UnreadContext } from './realtime/UnreadContext';
export type { UnreadContextValue } from './realtime/UnreadContext';
export { useUnread } from './realtime/useUnread';
export { useThreadUnread } from './realtime/useThreadUnread';
export { useChannelUnreadWithThreads } from './realtime/useChannelUnreadWithThreads';
export type {
  ChannelUnreadWithThreads,
  UnreadSummary,
} from './realtime/useChannelUnreadWithThreads';
export { useMembershipEvents } from './realtime/useMembershipEvents';
export { applyServerUpdate, serverUpdateFrom, useServerUpdates } from './servers/serverUpdates';
export {
  getReportErrorMessage,
  getReviewErrorMessage,
  isReportAlreadyPending,
  useReportNotifications,
  useServerReports,
} from './servers/reports';
export type { ReportNotification, ServerReportsState } from './servers/reports';
export { MembershipEventsContext } from './realtime/MembershipEventsContext';
export type {
  MembershipEventListeners,
  MembershipEventsContextValue,
} from './realtime/MembershipEventsContext';
export {
  NOTIFICATIONS_SOCKET_PATH,
  createNotificationsSocket,
} from './realtime/notificationsSocket';
export type {
  NotificationsSocket,
  NotificationsSocketFactory,
} from './realtime/notificationsSocket';
export {
  ackAllWatermark,
  ackDirectWatermark,
  ackWatermark,
  channelMentionCount,
  directUnreadCount,
  groupUnread,
  initialUnreadState,
  isUnread,
  serverMentionCounts,
  totalDirectUnread,
  unreadDirects,
  unreadReducer,
  unreadServerIds,
} from './realtime/unreadReducer';
export type {
  ActivityContext,
  DirectActivityContext,
  UnreadAction,
  UnreadState,
} from './realtime/unreadReducer';
export { timeuuidToMillis } from './realtime/timeuuid';
export { useChannelPermissions } from './servers/useChannelPermissions';
export {
  permissionDecision,
  changePermissionDecision,
  draftOverride,
  channelPermissionChanges,
  channelPermissionsValidation,
  hasUnknownChannelPermissions,
} from './servers/channelPermissionDrafts';
export type {
  PermissionDecision,
  ChannelPermissionDraft,
  ChannelPermissionDrafts,
} from './servers/channelPermissionDrafts';
export type {
  ChannelRoleOverride,
  ChannelPermissionsSnapshot,
  ChannelPermissionChange,
  BatchChannelPermissionsInput,
} from './types/server';
export { usePlatformStatusUpdates } from './realtime/usePlatformStatusUpdates';

// Premium contracts shared by native and browser clients; Billing owns coverage.
export { billingApi, isPremiumCheckoutUrl } from './billing/api';
export type {
  PremiumPlan,
  PremiumSubscriptionStatus,
  PremiumSubscription,
  PremiumRenewalStatus,
  PremiumCancellation,
  PremiumCancellationResult,
  PremiumBenefits,
  PublicPremiumBadge,
  StartCheckoutInput,
} from './billing/types';

export * from './emojis/reactionEmojis';
