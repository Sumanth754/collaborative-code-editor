// Integration tests for the collaborative editor server.
// They spin up a real server instance on a scratch port and talk to it over
// WebSockets, exactly like a browser would.
//
// Run with:  npm test

const { test } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const path = require('node:path');

const { diff_match_patch } = require('diff-match-patch');
const WebSocket = require('ws');

const PORT = 18080;
const BASE = `http://localhost:${PORT}`;
const WS_URL = `ws://localhost:${PORT}/ws`;

function startServer() {
  return spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function waitForHealth(timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE}/health`);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Server did not become healthy in time');
}

async function waitUntil(predicate, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('Condition not met in time');
}

function openSocket() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(WS_URL);
    const messages = [];
    ws.on('message', (raw) => messages.push(JSON.parse(raw.toString())));
    ws.once('open', () => resolve({ ws, messages }));
    ws.once('error', reject);
  });
}

test('server boots, exposes /health', async () => {
  const child = startServer();
  try {
    await waitForHealth();
    const res = await fetch(`${BASE}/health`);
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.ok, true);
    assert.ok(typeof body.clients === 'number');
  } finally {
    child.kill();
  }
});

test('two clients sync edits and see each other in presence', async () => {
  const child = startServer();
  try {
    await waitForHealth();
    const a = await openSocket();
    const b = await openSocket();

    await waitUntil(() => a.messages.some((m) => m.type === 'full-document'));
    await waitUntil(() => b.messages.some((m) => m.type === 'full-document'));

    // Presence is announced to everyone including the newcomer.
    const aPresence = a.messages.find((m) => m.type === 'presence');
    assert.ok(aPresence && aPresence.users.length >= 1);

    const base = a.messages.find((m) => m.type === 'full-document').content;
    const dmp = new diff_match_patch();
    const patch = dmp.patch_toText(dmp.patch_make(base, 'Hello collaborative world!'));

    a.ws.send(JSON.stringify({ type: 'patch', patch, clientId: 'client-A' }));

    // B receives A's patch...
    await waitUntil(() => b.messages.some((m) => m.type === 'patch'));
    const bPatch = b.messages.find((m) => m.type === 'patch');
    assert.strictEqual(bPatch.clientId, 'client-A');
    assert.strictEqual(bPatch.patch, patch);

    // ...but A never gets its own patch echoed back.
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(!a.messages.some((m) => m.type === 'patch'));

    a.ws.close();
    b.ws.close();
  } finally {
    child.kill();
  }
});

test('resync request returns the authoritative full document', async () => {
  const child = startServer();
  try {
    await waitForHealth();
    const a = await openSocket();
    await waitUntil(() => a.messages.some((m) => m.type === 'full-document'));

    a.ws.send(JSON.stringify({ type: 'sync-request' }));
    await waitUntil(() => a.messages.filter((m) => m.type === 'full-document').length >= 2);

    const docs = a.messages.filter((m) => m.type === 'full-document');
    assert.strictEqual(docs[1].content, docs[0].content);
    a.ws.close();
  } finally {
    child.kill();
  }
});

test('malformed patches and joins do not crash the server', async () => {
  const child = startServer();
  try {
    await waitForHealth();
    const a = await openSocket();
    a.ws.send(JSON.stringify({ type: 'patch', patch: '@@@ not a real patch @@@', clientId: 'x' }));
    a.ws.send(JSON.stringify({ type: 'join', name: 'x'.repeat(500) }));
    a.ws.send('this is not json at all');
    await new Promise((r) => setTimeout(r, 300));

    const res = await fetch(`${BASE}/health`);
    assert.strictEqual(res.status, 200);
    a.ws.close();
  } finally {
    child.kill();
  }
});