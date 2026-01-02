const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const { diff_match_patch } = require('diff-match-patch');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ port: 8089 });

// Initialize the diff-match-patch instance
const dmp = new diff_match_patch();

// This will be our "master" document state on the server.
let masterDocument = 'Welcome to the Collaborative Code Editor!\n\nStart typing here...';

wss.on('connection', (ws) => {
  // 1. A new client has connected.
  console.log('Client connected');

  // 2. Send the current master document to the newly connected client.
  ws.send(JSON.stringify({ type: 'full-document', content: masterDocument }));

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);

      // 3. A client has sent a patch.
      if (data.type === 'patch') {
        const patches = dmp.patch_fromText(data.patch);
        
        // 4. Apply the patch to the master document.
        const [newMasterDocument, results] = dmp.patch_apply(patches, masterDocument);

        // Check if the patch applied cleanly
        if (results.every(result => result === true)) {
          masterDocument = newMasterDocument;
          console.log('Patch applied successfully. Broadcasting to other clients.');

          // 5. Broadcast the patch to ALL connected clients.
          // The server is the single source of truth.
          wss.clients.forEach((client) => {
            if (client.readyState === ws.OPEN) {
              client.send(JSON.stringify({ type: 'patch', patch: data.patch }));
            }
          });
        } else {
          console.error('Patch application failed. Results:', results);
          // In a real-world app, you might want to send a "resync" event here.
        }
      }
    } catch (error) {
      console.error('Failed to process message:', error);
    }
  });

  ws.on('close', () => {
    console.log('Client disconnected');
  });

  ws.on('error', (error) => {
    console.error('WebSocket error:', error);
  });
});

const PORT = 8088;
server.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT} and WebSocket is on port 8089`);
});
