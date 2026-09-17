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

## Scripts

- `npm run dev` starts the Vite development server.
- `npm run build` type-checks and creates a production build.
- `npm run lint` runs ESLint.
- `npm run format` formats the project with Prettier.
- `npm run format:check` checks formatting without modifying files.
