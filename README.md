# discordia-web

## Registro de auditoría de moderación (CA1)

En **Administrar servidor → Registro de auditoría**, el propietario o un miembro
con `ADMINISTRATOR` ve baneos, expulsiones y aislamientos con sus levantamientos,
responsable, destinatario, fecha y motivo. Incluye miembros que ya salieron.
La lista carga 50 acciones por página y ofrece **Cargar más**. Consulta los datos
al abrir el apartado y permite reintentar si falla la carga.
Los filtros están en la primera fila de la tabla: **Acción**, **Responsable**,
**Afectado** y **Fecha y hora** (recientes o antiguos primero). Los menús de usuarios
y la selección muestran los mismos avatares cuadrados de las filas. Se pueden
combinar los filtros. Los responsables y
afectados provienen del historial completo, incluidos quienes ya no son miembros.
Cambiar un filtro reinicia la paginación; el filtrado y el orden se aplican en
Servers, no solo sobre las filas visibles.
Si un perfil no está disponible, conserva el ID para identificar a la persona.
Usa `GET /servers/:id/audit-log`; no requiere acceso al backoffice ni rol staff.

Para probar con los datos locales, entrar como Nicolás, abrir **Auditoría - Demo**
y seleccionar esa pestaña. Tiene las cinco acciones registradas contra Lucía,
quien no tiene acceso de moderación.

React + TypeScript frontend for Discordia, built with Vite.

## Public Premium badge

Public profiles reuse the small crown and accessible “Discordia Premium” tooltip.
`usePublicPremiumBadge` uses the existing Web Premium service/API adapter through
Gateway, separately from the signed-in user's benefits. Its bounded in-memory
cache is keyed by viewer and profile user ID, deduplicates concurrent reads and
expires after 30 seconds. Open profiles refresh at expiry and on foreground;
closing the profile clears its timer/listener. Loading/errors never display a
previous profile's badge. Billing errors offer a badge-only retry, without hiding
the public profile. Account existence still comes from Users. No financial data
is requested, and Core requires no changes because Premium services currently
live in Web. Messages do not display badges.

The members panel also uses the crown, via the read-only batch
`POST /billing/users/premium-badges` (`{userIds}`, at most 100 IDs per request).
`usePublicPremiumBadges` shares the individual profile cache, loads only new or
expired IDs when pages grow, and pauses when the panel is closed/hidden. It
refreshes every 30 seconds while visible and on foreground. Errors leave the
member list usable and offer a badge retry. The tooltip uses a fixed portal to
avoid clipping inside the scrolling list; its placement follows scroll/resize.

## Requirements

- Node.js 24
- npm 11

## Setup

```bash
cp .env.example .env
npm install
npm run dev
```

Set `VITE_API_URL` in `.env` to the Gateway base URL (for example
`http://localhost:3000`). The Gateway routes requests to Users, Servers,
Messaging and the other backend services.

## Interface

The UI follows the Figma Make prototype (Tailwind v4 with semantic design tokens,
DM Sans, motion taken from the username welcome screen). See
[docs/frontend.md](docs/frontend.md) for the folder structure, routes, tokens and
animation rules, and [docs/pendientes-backend.md](docs/pendientes-backend.md) for
what is still mocked and which backend endpoints are missing.

Server administration lives at `/servers/:serverId/settings/:tab` (`general`,
`members`, `roles`, `bans`, `ownership`, `reports`); every moderation action goes
through `ModerationService` with confirmation, loading and error states.

Moderators (owner or a role with `ADMINISTRATOR`) can right-click a member and
choose **Expulsar del servidor**. A sensitive confirmation calls
`DELETE /servers/:serverId/members/:membershipId` via Gateway/Core, then refreshes
the list. Self and owner are protected; Servers checks the current hierarchy.
Kick removes membership and role assignments, not a ban: a valid invitation can
admit the user again. The existing `membership.revoked` notification takes the
kicked client out of the server; broker delivery is eventually consistent.

## Role hierarchy

In **Server settings → Roles**, drag from anywhere on a movable role card, or use its labelled
**Subir/Bajar** buttons with mouse or keyboard. Pointer dragging supports mouse,
pen and touch, starts after 6 pixels of movement and suppresses the residual click
so dragging never changes role selection. A normal click still selects the role;
the Subir/Bajar controls remain independent of dragging. Higher in the list means greater
authority (`position DESC`). Movement is provisional: **Guardar orden** sends
the complete `roleIds` list to `PUT /servers/:serverId/roles/order`, which returns
`{ data: ServerRole[] }`; **Cancelar** restores the latest received order without
a write. The selected role is preserved by ID. Permission drafts are retained,
but editing/saving permissions and creating roles are paused while an order
draft is pending. Closing or navigating away uses the existing unsaved-change guard.

The floating card follows the pointer while preserving its original grab offset,
width and height. Position updates use a single pending animation frame and a CSS
transform, not per-move React state. The overlay is a non-interactive, aria-hidden
body portal in the browser top layer (manual Popover API), so it stays above the
modal and outside overflow clipping. Browsers without that API use a fixed overlay
portaled directly into the dialog, outside the scrollable list wrappers. Drop hints
remain in the list, independently of the overlay. Escape, cancellation, release,
window blur/resize, server changes and unmount clear the overlay, pending frames,
pointer capture and gesture listeners. The 6px threshold and touch-action policy
on movable cards are unchanged; unrelated page scrolling is not intercepted.

Eligibility comes only from `management-context`: `capabilities.canReorder` and
`actor.reorderablePositions`. Controls move through eligible slots, skipping
protected positions instead of shifting them. Discontinuous slots remain supported;
protected roles keep their absolute positions. Roles without eligibility are
still visible and selectable in the permissions editor.

Saving first reloads the management context and compares it with the draft's
snapshot (roles, order, permissions and capabilities). Changed snapshots block
the PUT and offer **Cargar orden actualizado**; errors preserve the draft. The
confirmed response updates the shared mention cache, then capabilities are
reloaded. No parallel role cache or optimistic permanent update is introduced.
Server changes abort pending reorder requests and discard obsolete completions.

The backend does not currently accept an expected revision/ETag for the PUT.
Preflight detects changes already visible before saving, but cannot atomically
prevent another writer between GET and PUT; concurrent authorized reorders may
still be last-write-wins. Strong optimistic concurrency requires a future backend
contract change. This delivery does not change that contract or add realtime
hierarchy invalidation.

## Member role assignments

Right-click a member (or use Shift+F10 on their focused row) to open **Dar rol**
and **Quitar rol**. Each cascading submenu lists every server role in the backend's
hierarchical order, with unavailable actions disabled and explained in Spanish.
Entries without any eligible role remain disabled. Click, Enter or ArrowRight
opens a submenu; arrows/Home/End navigate, Escape/ArrowLeft returns to the parent.
The submenu flips sides or overlays the parent on narrow viewports.

The menu loads `GET /servers/:serverId/members/:membershipId/roles` on demand.
It uses the returned recipient-specific capabilities, not client-side hierarchy
calculations. PUT/DELETE on the role assignment accept a bodyless 204. Writes are
not optimistic; after confirmation, Web reloads the recipient snapshot and the
existing current-actor permissions cache. Role definitions and the membership
list do not change, so their mention caches are preserved. Closing the menu or
changing identity/server/member aborts requests and discards obsolete responses.
Canceling a request does not guarantee server-side rollback; reopening always
loads authoritative state. Permission changes elsewhere are rechecked on reopen
and by every mutation; a 403/404/409 also refreshes the open snapshot. No realtime
assignment invalidation or new backend endpoint is introduced here.

## Direct messages

Open **Messages** in the top navigation, or the envelope on the server rail.
This area lists existing private conversations only. To start a private chat,
open a server, right-click another user in the members sidebar and select
**Mandar MD**. The same context menu offers **Transferir propiedad** only when
you own the server and select another member. Your own account offers neither
action. Selecting a user resumes their existing conversation, including one on
a later inbox page. Existing private conversations remain available independently
of shared servers.

The first send creates the conversation. Replies always use `POST /direct-messages`
with `recipientId`, `content` and a unique `clientMsgId`. Failed sends stay visible
and their retry preserves that ID. History, pagination, own-message edit/delete
and reactions use the private conversation endpoints. All REST calls go through
the authenticated Gateway configured by `VITE_API_URL`; no new frontend env is needed.

Web keeps one authenticated Socket.IO connection to the `/direct` namespace for
the session, through the existing Gateway WebSocket route. The connection remains
active when navigating between servers, channels and Messages, and closes on
logout. The Messages page subscribes to that shared connection; other session
consumers can use `useSessionDirectMessagesRealtime().subscribe` to receive events
without opening another socket. Visual notifications are not implemented here.
Messaging publishes private events
to RabbitMQ; its fanout consumer delivers them exclusively to the two participants'
user rooms, including their other tabs. New conversations, messages, edits, deletes
and reactions appear automatically, without update buttons or periodic polling.
On initial connection, reconnection and return to the tab, REST reconciles the
inbox and the open chat, including edits and deletes missed while disconnected.
History responses preserve newer events received while the request was in flight.
The shared core listens to `dm.created`, `dm.updated`, `dm.deleted`,
`dm.reaction.added` and `dm.reaction.removed`, matching Messaging's RabbitMQ and
Socket.IO event names. The RabbitMQ creation event contains no text; Messaging
loads the stored message before forwarding the full snapshot to the private chat.
Deploy Messaging and Web together and rebuild Mobile with the updated core.
Existing clients listening to `direct.*` must be updated. Web offers **Bloquear
usuario** and **Desbloquear usuario** in the private chat header and the member
context menu. Both actions require confirmation; canceling leaves the block unchanged.
The controls load the current user's block and send availability through the
authenticated Messaging endpoints. A block in either direction prevents new DMs
for both participants and preserves history. The chat shows **Bloqueaste a este
usuario** with an unblock action for your own block; otherwise it shows **No se
puede enviar el mensaje** when sending is unavailable. The composer and failed-send
retry buttons remain disabled while sending is unavailable or its state is unknown.
If a send discovers a block, Web shows the informational notice and restores the
text to the draft, without a failed-message row or an error retry button. Network
and service failures retain their existing error and idempotent retry behavior.
Unblocking removes only your block; another participant's block still prevents sending.
Status is checked when opening the chat, on socket connection/reconnection and
returning to a connected tab, and after a blocked send. No block-change RabbitMQ
event or periodic polling is added; a remote change in an already focused chat
is detected on the next send or reconciliation.
Failed changes keep the last confirmed state and can be retried. Read state and
Mobile also provides confirmed block controls and informational chat notices,
sharing `useDirectBlock` from `@discordia/core`. Read state remains a separate step.
Deploy the updated Messaging
response `{ blocked, canSend }` together with this Web version.

The member menu shows block actions only after their state is loaded. If the
lookup fails, reopening the menu retries it; lookup errors remain available in
the private chat header. After updating backend code, rebuild the local Messaging
container so the running image includes the block endpoints.

Before manual testing, apply the additive Cassandra schema and rebuild Messaging
and Gateway from their `feat/direct-messages-between-users` branches. See
`discordia-messaging/docs/contracts/direct-messages.contract.md` for setup.
With two Web sessions on Messages, send a first message: the conversation appears
in the recipient's inbox automatically. Open it and reply, then test live edits,
deletes and reactions. Disconnect a recipient, send and edit messages, then
reconnect: the history must reconcile automatically. A third user must neither
receive private events nor be allowed to open the conversation.

`npm test` includes the new UI tests with mocked HTTP responses; `npm run build`
and `npm run lint` validate the client and shared core.

## Amigos

Solicitudes de amistad, lista de amigos y avisos en vivo (US Amigos). Backend en
discordia-users (`/users/me/friends*`) y aviso por el socket de notificaciones
(`friend.updated`).

**Dónde se ve**

- `/friends`, y en escritorio también `/messages` sin conversación abierta (como la home
  de Discord): `src/features/friends/FriendsPanel.tsx`. Pestañas *En línea*, *Todos*,
  *Pendientes* (con contador) y *Agregar amigo* (por nombre de usuario exacto, sin
  distinguir mayúsculas).
- Acceso *Amigos* en la bandeja de MD (`DMList`) y contador de solicitudes sumado al
  ícono de MD del rail (`ServerRail`).
- Botones por usuario (`src/features/friends/FriendActions.tsx`):
  - en el perfil de un miembro, *Agregar*, *Cancelar*, *Aceptar*, *Rechazar* o
    *Eliminar amigo* (con confirmación);
  - en el menú contextual de miembros, los mismos salvo *Eliminar* (necesita confirmar
    y el menú se cierra);
  - en el encabezado del MD, un ícono para agregar o aceptar.
- Aviso "X te envió una solicitud" con botón *Ver*
  (`src/features/friends/FriendRequestNotices.tsx`).

**Cómo funciona** (en `@discordia/core`, compartido con mobile)

- `FriendsProvider` (`packages/discordia-core/src/friends/FriendsProvider.tsx`) va
  adentro de `UnreadProvider` en `AppShell`. Carga `GET /users/me/friends` al entrar, en
  cada reconexión del socket y con cada `friend.updated`. El evento es solo un aviso:
  la lista siempre sale del GET, porque los eventos pueden llegar fuera de orden.
- `UnreadProvider` escucha `friend.updated` y lo reparte con
  `NotificationEventsContext` (`onFriendUpdated`).
- Las acciones (`sendRequest`, `accept`, `remove`) no son optimistas: el botón queda
  ocupado (`isBusy`) hasta que users responde, y después se recarga la lista.
- Los errores se muestran con `friendErrorMessage(error)`, que decide por el `code`
  estable de la API (`friend_request_blocked`, `already_friends`, ...), nunca por el
  texto crudo.
- **Bloquear corta la amistad:** al confirmar un bloqueo, `DirectBlockControl` llama a
  `DELETE /users/me/friends/{id}`. Users no se entera del bloqueo solo; mientras dure,
  la API rechaza nuevas solicitudes (403).

Tests: `src/features/friends/friends.test.tsx`,
`packages/discordia-core/src/friends/FriendsProvider.test.tsx` y el caso de amistad en
`src/components/DirectBlockControl.test.tsx`.

### Link de invitación

En *Amigos → Agregar amigo*, debajo del formulario por nombre, está **Invitar con
link** (`src/features/friends/FriendInviteLink.tsx`):

- El link no se crea al abrir la pestaña, sino al apretar *Crear link de invitación*
  (`friendInvitesApi.mine()`). Mientras siga vigente, users devuelve el mismo.
- Se muestra `{origen}/friend-invite/{code}` con *Copiar* y *Revocar link*. Revocar
  invalida el link para todos, pero quienes ya lo aceptaron siguen siendo amigos.
- Vence a los 7 días y lo puede usar cualquier cantidad de personas.

`/friend-invite/:code` (`src/pages/FriendInvitePage.tsx`, mismo diseño que
`InvitePage`):

- Muestra quién invita y el botón *Agregar amigo*. Aceptar deja la amistad hecha, sin
  solicitud, y va a `/friends`.
- Si es tu propio link o ya son amigos, solo muestra un aviso.
- Un link vencido o revocado muestra un error sin botón de reintentar.

**Volver al link después del login** (`src/routes/returnAfterLogin.ts`). Antes, el
login siempre terminaba en `/app` y el link se perdía, igual que las invitaciones a
servidores:

- `ProtectedRoute` guarda en `sessionStorage` la ruta de una invitación (solo
  `/invite/*` y `/friend-invite/*`).
- `AppPage`, adonde llegan todos los caminos de login, la retoma una vez.
- Por eso funciona con email, 2FA, Google y registro.

Core: `friendInvitesApi`, y `friendInviteUrl` / `friendInviteCodeFrom` para armar el
link o sacar el código de un link pegado (los usa mobile). Tests:
`src/features/friends/friendInvites.test.tsx` y
`packages/discordia-core/src/friends/friendInviteLink.test.ts`.

## Server order events

Set `VITE_RABBITMQ_WS_URL=ws://localhost:15674/ws` for direct Web STOMP subscriptions.
The frontend obtains its subscription through `GET /servers/:serverId/realtime`
with its access JWT, then connects directly to RabbitMQ. Every tab has an exclusive
temporary queue bound to `server.<serverId>.order.updated` on `discordia.realtime`.
RabbitMQ authorizes the exact server and queue through Servers' private callback
port. The broker sends a copy to each client of that server; other servers do not
receive it. The client refreshes by REST once the binding is confirmed and on every
notification or reconnection. List updates do not use periodic polling.

## Bot de música

With the server open, **Invitar bot de música** in the sidebar adds the
`discordia-music` bot in one step. Web creates a normal invitation with the
signed-in user (`POST /servers/:serverId/invites`) and then calls
`POST /music/join` with `{ code }`; the Gateway validates the JWT and forwards it
to Music, which redeems the invitation with its own bot account. The bot never
receives the user's credentials, and no new Web environment variable is needed:
the request goes through `VITE_API_URL`.

The modal handles three outcomes: the bot joined, the bot was already a member,
or Music could not be reached. In the last case the invitation already exists, so
the modal shows its code and asks to configure it as `BOT_INVITE_CODE` in
`discordia-music` and restart the bot. Copying the code uses the clipboard; if it
is unavailable the code stays selectable for manual copy. Invitation creation
errors (for example, no permission) keep the modal open with the reason.

## Messaging

Channel messages and direct messages use the authenticated REST API through the
Gateway configured by `VITE_API_URL`. The Gateway forwards `/channels`,
`/messages`, `/direct-messages` and `/direct-conversations` to Messaging.

In development, Vite proxies the browser traffic so no CORS setup is needed:

- `/api/*` is forwarded to `VITE_API_URL`, with the `/api` prefix removed.
- `/socket.io/*` is forwarded to that same Gateway, with WebSocket upgrades enabled.

The Gateway authenticates the WebSocket upgrade and forwards it to Messaging.
Web uses WebSocket transport for Socket.IO. The channel view connects for the
active channel; Messages shares one connection to the `/direct` namespace across
its private conversations. If a connection drops, REST sending remains available
while the backend is reachable, and the client reconciles history on reconnection.

`VITE_MESSAGING_URL` remains in the example env and shared-core configuration,
but these message APIs use `VITE_API_URL`; Vite does not define a `/messaging`
proxy. In production, the hosting reverse proxy must forward same-origin
`/socket.io/*` WebSocket traffic to the Gateway.

## Authentication

Login uses email and password through `POST /auth/login`; registration uses
`POST /auth/register`. The Gateway forwards these requests to Users, which
returns the user profile, an access token and a refresh token. Web stores the
session in local storage and sends `Authorization: Bearer <access_token>` on
authenticated REST requests. On a `401`, the shared client attempts token renewal
through `/auth/refresh` and retries the request.

Socket.IO connections also carry the access token. The Gateway validates the
WebSocket upgrade, and Messaging authenticates the socket. Where backend routes
require `X-User-Id`, the Gateway derives it from the validated token.

To test with multiple users, open a normal browser window and an incognito
window, then sign in with different registered accounts in each session.

## Scripts

- `npm run dev` starts the Vite development server.
- `npm run build` type-checks and creates a production build.
- `npm run lint` runs ESLint.
- `npm run format` formats the project with Prettier.
- `npm run format:check` checks formatting without modifying files.

# Premium integrado

La API real mediante Gateway es el origen predeterminado de Premium. Para levantar
el entorno local, probar checkout/consulta/cancelación y configurar el retorno,
ver [Premium local](docs/premium-local.md). El mock requiere una opción explícita
en desarrollo; no sustituye beneficios reales en producción.

## Tienda de puntos

El icono de regalo junto a Premium abre `/points`: saldo, catálogo habilitado de
Billing, checkout alojado de Mercado Pago e historial paginado. `/points/return`
verifica la compra con Billing sin confiar en parámetros del navegador.
Reutiliza el Gateway autenticado y conserva la clave del intento por cuenta ante
refresh/errores. Configuración sandbox, límites y pruebas manuales:
[Tienda de puntos](docs/points-store.md). No requiere secretos MP en Web.
