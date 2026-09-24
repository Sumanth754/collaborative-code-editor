# Real-time Collaborative Code Editor

A full-stack collaborative code editor where multiple people edit the same
text **at the same time**, with every keystroke synced instantly over
WebSockets — like Google Docs for code.

- **Backend:** Node.js + Express + `ws` (WebSockets) + Google `diff-match-patch`
- **Frontend:** React (Vite) + `react-simple-code-editor` + Prism syntax highlighting
- **Sync engine:** the server keeps the authoritative copy of the document and
  broadcasts patch diffs to every connected client

Try it locally:

```sh
git clone https://github.com/Sumanth754/collaborative-code-editor
cd collaborative-code-editor
npm install
npm run dev
```

Open **http://localhost:5173** in two browser windows side by side and start
typing — changes appear in both in real time.

## Demo / screenshots

_(Add a GIF or screenshot of two editors syncing here — it makes the repo,
and your resume link, dramatically more credible.)_

## How the sync works

```
[Browser A] --edits--> computes patch -->  |                     | --broadcast--> [Browser B]
                                          |  Node.js server     |
[Browser A] <--ignores own echo----------  |  (master document)  | <--apply patch-- [Browser B]
                                          |_ _ _ _ _ _ _ _ _ _ _ |
```

1. When you type, your browser **applies the change instantly** (fast UI) and
   sends a small "patch" (text diff) to the server.
2. The server validates the patch against its master copy, and if it applies
   cleanly, **forwards it to everyone else** — never back to you.
3. If the server can't apply a patch (your local copy drifted), it tells you
   to **resync**, and you fetch the authoritative document.
4. Every client carries a random `clientId`, so nobody double-applies their
   own edits. This design removes the classic echo/reconnect problems.
5. A live **presence list** shows who is online.

> Note on concurrency: patches are merged server-side in arrival order. This
> is the same model many small real-time apps use. For last-writer-wins rather
> than merge-based collaboration, a library such as Yjs/CRDT could be adopted
> later — the architecture (client sends diff, server merges) stays the same.

## Tech stack

| Layer       | Technology                                                        |
|-------------|-------------------------------------------------------------------|
| Frontend    | React 18, Vite 5, react-simple-code-editor, Prism.js              |
| Backend     | Node.js, Express, ws                                              |
| Sync        | Google diff-match-patch (difference patches)                      |
| Deploy      | Render (web service), see `render.yaml`                           |

## Project structure

```
.
├── index.html          Vite entry HTML
├── server.js           Express + WebSocket server (serves dist/, /health, /ws)
├── src/
│   ├── App.jsx         Editor UI, connection logic, patch handling
│   ├── main.jsx        React bootstrap
│   └── styles.css      UI styling
├── public/favicon.svg  Site icon
├── test/editor.test.js Integration tests (node --test)
├── vite.config.js      Dev server + WebSocket proxy
├── package.json        Dependencies + scripts
└── render.yaml         Render.com deploy blueprint
```

## Commands

| Command            | What it does                                          |
|--------------------|-------------------------------------------------------|
| `npm run dev`      | Runs backend (:8088) + Vite dev server (:5173)        |
| `npm run build`    | Compiles the React frontend into `dist/`              |
| `npm start`        | Serves the built app + WebSocket from one port (:8088)|
| `npm test`         | Runs the integration test suite                       |

## Environment variables

| Variable      | Default        | Purpose                                        |
|---------------|----------------|------------------------------------------------|
| `PORT`        | `8088`         | HTTP + WebSocket port (production)             |
| `WS_PATH`     | `/ws`          | WebSocket path on the server                   |
| `VITE_WS_URL` | derived from page origin | WS server URL for the frontend (set at build time) |
| `VITE_WS_PATH`| `/ws`          | WS path the frontend connects to               |

In production the frontend connects to the same origin it was served from
(`wss://your-app.onrender.com/ws`), so no extra config is normally needed.

## Tests

```sh
npm test
```

The suite boots a real server on a scratch port and verifies: health checks,
two-client edit sync over WebSockets, presence delivery, resync behavior, and
resilience to malformed input.

## Deploying

### Render (recommended, free tier)

1. Push this repo to GitHub.
2. In Render, choose **New → Blueprint** and point it at your repo.
   It reads `render.yaml`, builds, and starts the app automatically.
3. Done — you get a public URL like `https://collaborative-code-editor.onrender.com`.

### Any Node host (Railway, Fly.io, a VPS)

```sh
npm install && npm run build && npm start
```

The app serves its own frontend from the same port, so only **one** service
is needed (no separate static hosting required).

## Roadmap

- Cursor / selection presence (whose caret is where)
- Yjs CRDT sync for bulletproof concurrent merging
- Per-room documents and shareable links
- Chat / comments alongside the code