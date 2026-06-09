# Swivel Gaming acceptance criteria

Full-stack TypeScript app for storing frontend acceptance criteria by `Epic -> Level -> Task`, with task states for:

- manual frontend verification
- merged to `develop`

## Stack

- React + Vite
- Express + TypeScript
- SQLite via Node's built-in `node:sqlite`

## Local development

Use two terminals:

```bash
npm install
npm run dev:server
```

```bash
npm run dev:client
```

Frontend runs on `http://127.0.0.1:4173`.
Backend runs on `http://127.0.0.1:4000`.

## Production build

```bash
npm install
npm run build
npm start
```

`npm start` serves both the API and the built frontend from the Express server.

If you want to force a specific bind address locally, use:

```bash
LISTEN_HOST=127.0.0.1 npm start
```

## Data

The SQLite database lives at:

```text
data/swivel-gaming-acceptance-criteria.sqlite
```

It is created automatically and seeded with sample Swivel Gaming epics/tasks on first boot.

## Hosting

This app is ready for typical Node hosting targets such as Render, Railway, Fly.io, or a VPS.

Requirements:

- Node 24+
- persistent disk for the SQLite file
- optional `LISTEN_HOST` override when the platform expects a custom bind address
- command: `npm run build && npm start`
