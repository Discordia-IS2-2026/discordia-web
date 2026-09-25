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
