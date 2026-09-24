const path = require('path');
const crypto = require('crypto');
const express = require('express');
const http = require('http');
const { WebSocketServer, WebSocket } = require('ws');
const { diff_match_patch } = require('diff-match-patch');

const PORT = Number(process.env.PORT) || 8088;
const WS_PATH = process.env.WS_PATH || '/ws';
const dmp = new diff_match_patch();

// The server is the single source of truth for the document.
let masterDocument = 'Welcome to the Collaborative Code Editor!\n\nStart typing here...';

const app = express();
app.use(express.static(path.join(__dirname, 'dist')));

app.get('/health', (req, res) => {
  res.json({ ok: true, clients: wss.clients.size, documentLength: masterDocument.length });
});

// SPA fallback: serve index.html for any route once the frontend is built.
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'), (err) => {
    if (err) {
      res.status(404).send(
        'Frontend not built yet. Run `npm install` then `npm run dev` (for development) or `npm run build && npm start` (for production).'
      );
    }
  });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: WS_PATH });

// ws -> { id, name }
const clients = new Map();

function sendToOthers(payload, exceptWs) {
  const message = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN && client !== exceptWs) {
      client.send(message);
    }
  });
}

function broadcastAll(payload) {
  const message = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}

function broadcastPresence() {
  const users = Array.from(clients.values());
  broadcastAll({ type: 'presence', users });
}

wss.on('connection', (ws) => {
  const info = { id: crypto.randomUUID(), name: 'Anonymous' };
  clients.set(ws, info);

  ws.send(JSON.stringify({ type: 'full-document', content: masterDocument, clientId: info.id }));
  broadcastPresence();
  console.log(`[+] ${info.name} connected (${clients.size} online)`);

  ws.on('message', (raw) => {
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      console.error('Invalid JSON received:', raw);
      return;
    }

    if (data.type === 'join') {
      info.name = String(data.name || 'Anonymous').slice(0, 30);
      broadcastPresence();
    } else if (data.type === 'patch') {
      try {
        const patches = dmp.patch_fromText(data.patch);
        const [next, results] = dmp.patch_apply(patches, masterDocument);
        if (results.every((ok) => ok === true)) {
          masterDocument = next;
          // Send to the OTHER clients only — the sender already applied the
          // change locally, so echoing it back would double-apply it.
          sendToOthers({ type: 'patch', patch: data.patch, clientId: data.clientId }, ws);
        } else {
          // The sender's document drifted from the master — ask it to resync.
          ws.send(JSON.stringify({ type: 'resync' }));
        }
      } catch (error) {
        console.error('Could not apply patch:', error.message);
      }
    } else if (data.type === 'sync-request') {
      // A client that got confused asks for the authoritative document.
      ws.send(JSON.stringify({ type: 'full-document', content: masterDocument }));
    }
  });

  ws.on('close', () => {
    clients.delete(ws);
    broadcastPresence();
    console.log(`[-] disconnected (${clients.size} online)`);
  });

  ws.on('error', (error) => {
    console.error('WebSocket error:', error.message);
  });
});

server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT} (WebSocket path: ${WS_PATH})`);
});