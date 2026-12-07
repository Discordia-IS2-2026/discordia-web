# Frontend web: estructura, estilos y movimiento

La UI sigue el prototipo de Figma Make ("App móvil tipo Discord"): paleta oscura,
DM Sans, radios grandes y acento indigo. Las animaciones salen de la pantalla de
elección de username, para que registro → username → app se sienta como un
solo recorrido.

## Carpetas

```
src/
  styles/     tokens.css (colores, radios, medidas) · motion.css (duraciones, curvas,
              animaciones y utilidades field/button-cta/stagger/press) · global.css
              (clases compartidas de los componentes que todavía arman su markup
              con clases) · index.css (capas y preflight)
  ui/         primitivos: Avatar, Badge, Button, IconButton (aria-label obligatorio),
              Icon, Modal (<dialog> con foco atrapado y Esc), ConfirmDialog, TextField,
              EmptyState, Spinner, useMediaQuery, useReducedMotion, arrowNavigation
  state/      UiProvider (modales y paneles, reducer), ToastProvider, hooks de datos
              del shell (useServerList, useServerChannels), ServerDirectoryContext
  services/   interfaces (types.ts), implementación api/ (sobre @discordia/core),
              mock/ (en memoria, para tests) y ServicesProvider
  features/
    layout/   ServerRail, sidebar/ (ChannelSidebar en piezas), AppHeader, UserPanel
    chat/     ChannelView, MessageList, MessageItem, MessageToolbar, ReactionChip,
              MessageContent, MessageEditor, composer/ (MessageInput, DirectMessageInput)
    search/   SearchPanel (panel derecho, estado en la URL), AuthorPicker
    members/  MemberList agrupada por rol, MemberRow, MemberContextMenu
    dms/      DMList, DMChat, DMConversation, useDirectInbox
    profile/  ProfileModal (propio), MemberProfileModal (de otros), useMyProfile
    voice/    VoiceStatusBar, VoiceStatusCard (móvil), ScreenShareStage, VoiceRoom
    admin/    AdminPanel y pestañas (General, Miembros, Roles, Baneados, Ownership,
              Reportes, Registro de auditoría), useModerationAction, moderationErrors
    auth/     Aurora y AnimatedTitle (login, registro y username)
  components/ piezas que todavía no se movieron a features (modales de canales,
              invitaciones, 2FA, editor de roles y permisos, notificaciones)
  pages/      entrada de cada ruta
```

## Rutas

| URL                                                                     | Qué muestra                                                                    |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `/servers/:serverId/channels/:channelId`                                | canal (lo usan también los links de push)                                      |
| `/servers/:serverId/channels/:channelId?search=messages&q=…&authorId=…` | búsqueda en el panel derecho                                                   |
| `/servers/:serverId/settings/:tab`                                      | administración (`general`, `members`, `roles`, `bans`, `ownership`, `reports`, `audit-log`) |
| `/messages/:conversationId` · `/messages/new/:userId`                   | mensajes directos                                                              |
| `/`                                                                     | landing de presentación (con sesión, redirige a `/app`)                        |
| `/app`                                                                  | Explorar: crear o unirse a un servidor                                         |

El botón atrás recorre todo esto. Al cerrar la administración se vuelve a donde se estaba.

## Reglas de estilo

- **Solo tokens.** La paleta por defecto de Tailwind está vaciada: `bg-zinc-500` o un
  hex no compilan. Se usan `bg-surface`, `text-fg-subtle`, `bg-primary-500/15`, etc.
  `src/test/designTokens.test.ts` falla si aparece un hex en `ui`, `features`, `state`
  o `services`, y `src/test/tokenContrast.test.ts` verifica el contraste WCAG.
- **Superficies**, de la más profunda a la más alta: `surface-base` (fondo),
  `surface-sunken` (rail, panel de usuario), `surface` (sidebar, chat), `surface-header`,
  `surface-raised` (popovers, diálogos), `field` (campos).
- **Acentos:** `primary` (indigo), `secondary` (violeta), `success`, `danger`, `warning`.
- **Estados** con atributos, no con clases: `data-unread`, `data-mentioned`,
  `aria-current`, `aria-pressed`, `data-state="valid|invalid"`.

## Movimiento

| Dónde                                  | Cómo                                                                                                               |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Cambio de canal, servidor, DM, pestaña | `animate-enter` (150 ms, 4 px)                                                                                     |
| Mensaje nuevo en vivo                  | `animate-message-in` (180 ms); el historial no se anima                                                            |
| Reacciones                             | el contador hace `animate-pop`; los botones usan `press`                                                           |
| Modales, perfil, confirmaciones        | `animate-card-in` (300 ms, resorte) y fondo con blur                                                               |
| Administración                         | `animate-panel-in`                                                                                                 |
| Paneles móviles                        | `animate-drawer-left/right`                                                                                        |
| Toasts, voz en móvil                   | `animate-toast-in`                                                                                                 |
| Campos                                 | `field` / `field-compact`: foco indigo con anillo, válido en verde, error en rojo con `animate-shake`              |
| Bienvenida (login, registro, username) | aurora (`animate-drift`), tarjeta (`animate-card-in-slow`), título palabra por palabra (`AnimatedTitle`), confetti |

Con `prefers-reduced-motion` todas las animaciones y transiciones se apagan
(motion.css) y la celebración del username no espera.

## Moderación

Cada acción (banear, desbanear, expulsar, transferir, aceptar o rechazar una
transferencia, resolver reportes) pasa por `ModerationService` y por
`useModerationAction`: pide confirmación, muestra la carga, traduce el error del
backend y permite reintentar sin mandar dos veces. En los tests se inyecta
`createMockModerationService` con `ServicesProvider`.

### Registro de auditoría

En **Administrar servidor → Registro de auditoría**, el propietario o un miembro
con `ADMINISTRATOR` consulta baneos, expulsiones y aislamientos, incluidos sus
levantamientos, con responsable, usuario afectado, fecha y motivo. La tabla usa
avatares cuadrados e iconos de acción como los otros apartados administrativos.
La primera fila permite combinar filtros por acción, responsable y afectado,
y ordenar por fecha. La lista carga 50 acciones por página con **Cargar más**;
cambiar filtros u orden reinicia la paginación.

`useServerAuditLog` de Core consulta `/servers/:serverId/audit-log`. Los filtros
se aplican en Servers. `/audit-log/participants` aporta las opciones del historial
completo, incluidos antiguos miembros. Los perfiles públicos resuelven nombres y
avatares; si no están disponibles, se conserva el ID como identificación.

Sin permisos se oculta la pestaña y el acceso directo a la ruta muestra un aviso
de acceso denegado sin consultar historial ni participantes. Si una consulta
posterior recibe 401 o 403, se retiran los datos, filtros y menús y se dejan de
solicitar perfiles. Al deshabilitar el hook se cancelan las peticiones en curso.
La API vuelve a validar identidad y permisos en cada consulta.


## Llamadas de voz privadas y silenciar localmente
- `@discordia/core`: `callsApi` (REST `/voice/calls`), `useCallSignals` (socket `/voice-socket`: `call:incoming|accepted|ended`) y los tipos de `types/call.ts`.
- `VoiceProvider` guarda `activeCall`, `incomingCall` y `callNotice`, y expone `startCall`, `acceptCall`, `rejectCall`. Colgar es `leave()`: en una llamada llama a `POST /voice/calls/:id/end`.
- La llamada reutiliza la `Room` de LiveKit y el estado de voz (`activeChannel.callId`), así que la barra, la sala y el silenciado funcionan igual.
- UI: botón «Llamar» en `DMConversation`, `IncomingCallDialog` (aviso y tono) montado en `AppShell`, estado en `VoiceStatusBar`.
- Silenciar localmente: `toggleLocalMute(userId)` apaga solo los `<audio>` de esa persona en este navegador (`element.muted`); no toca lo que transmite ni lo que oyen los demás. Botón en `VoiceParticipantList` y en `RoomParticipantTile`; se reaplica a pistas nuevas y se olvida al salir.
