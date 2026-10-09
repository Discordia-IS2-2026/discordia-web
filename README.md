# discordia-web

React + TypeScript frontend for Discordia, built with Vite.

## Requirements

- Node.js 24
- npm 11

## Setup

```bash
cp .env.example .env
npm install
npm run dev
```

Set `VITE_API_URL` in `.env` to the base URL of the Discordia API.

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

Messages uses one authenticated Socket.IO connection to the `/direct` namespace,
through the existing Gateway WebSocket route. Messaging publishes private events
to RabbitMQ; its fanout consumer delivers them exclusively to the two participants'
user rooms, including their other tabs. New conversations, messages, edits, deletes
and reactions appear automatically, without update buttons or periodic polling.
On initial connection, reconnection and return to the tab, REST reconciles the
inbox and the open chat, including edits and deletes missed while disconnected.
History responses preserve newer events received while the request was in flight.
Blocking, read state and the Mobile private-chat screen remain separate steps.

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

## Server order events

Set `VITE_RABBITMQ_WS_URL=ws://localhost:15674/ws` for direct Web STOMP subscriptions.
The frontend obtains its subscription through `GET /servers/:serverId/realtime`
with its access JWT, then connects directly to RabbitMQ. Every tab has an exclusive
temporary queue bound to `server.<serverId>.order.updated` on `discordia.realtime`.
RabbitMQ authorizes the exact server and queue through Servers' private callback
port. The broker sends a copy to each client of that server; other servers do not
receive it. The client refreshes by REST once the binding is confirmed and on every
notification or reconnection. List updates do not use periodic polling.

## Messaging

The channel view talks to the Discordia Messaging service. Set `VITE_MESSAGING_URL` in `.env` to its
base URL (for example `http://localhost:4030`).

In development, Vite proxies the browser traffic so no CORS setup is needed:

- `/messaging/*` is rewritten to the Messaging REST API (`VITE_MESSAGING_URL`).
- `/socket.io/*` (WebSocket upgrade included) is forwarded to the same service for realtime events.

Realtime uses one Socket.IO connection per channel. If the connection drops, the UI shows a
"reconnecting" banner while REST sending keeps working, and catches up missed messages once the
socket is back.

## Temporary demo authentication

Until the Users service, JWT authentication, and API Gateway are available, the login screen
accepts a user UUID and stores it in the browser's local storage. Requests to the Servers service
automatically send that UUID through the temporary `X-User-Id` contract.

To test with multiple users, open one normal browser window and one incognito window, then enter a
different valid UUID in each session. This flow is development-only and must not be treated as real
authentication.

## Scripts

- `npm run dev` starts the Vite development server.
- `npm run build` type-checks and creates a production build.
- `npm run lint` runs ESLint.
- `npm run format` formats the project with Prettier.
- `npm run format:check` checks formatting without modifying files.
