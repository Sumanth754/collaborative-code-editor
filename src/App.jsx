import React, { useState, useEffect, useRef } from 'react';
import Editor from 'react-simple-code-editor';
import { highlight, languages } from 'prismjs/components/prism-core';
import 'prismjs/components/prism-markup';
import 'prismjs/components/prism-clike';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-jsx';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-java';
import 'prismjs/components/prism-c';
import 'prismjs/components/prism-cpp';
import 'prismjs/components/prism-css';
import 'prismjs/components/prism-json';
import 'prismjs/themes/prism-okaidia.css';
import { diff_match_patch } from 'diff-match-patch';

// Prefer an explicit env URL; otherwise derive the same origin as the page
// (localhost in dev, the deployed domain in production), and append /ws.
const WS_URL = (import.meta.env.VITE_WS_URL || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`).replace(/\/+$/, '');
const WS_PATH = (import.meta.env.VITE_WS_PATH || '/ws').replace(/^\/+/, '');
const WS_FULL = `${WS_URL}/${WS_PATH}`;

// A random client id lets each browser ignore its own edits (the server
// does not echo them back, but this is also a safety net for reconnects).
const clientId =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

const LANGUAGES = [
  { id: 'javascript', label: 'JavaScript' },
  { id: 'jsx', label: 'JSX / React' },
  { id: 'typescript', label: 'TypeScript' },
  { id: 'python', label: 'Python' },
  { id: 'java', label: 'Java' },
  { id: 'c', label: 'C' },
  { id: 'cpp', label: 'C++' },
  { id: 'css', label: 'CSS' },
  { id: 'json', label: 'JSON' },
];

function App() {
  const [code, setCode] = useState('');
  const [status, setStatus] = useState('Connecting...');
  const [name, setName] = useState(() => localStorage.getItem('cce-name') || '');
  const [users, setUsers] = useState([]);
  const [language, setLanguage] = useState('javascript');

  // Refs hold state that event callbacks need to read without re-rendering.
  const wsRef = useRef(null);
  const codeRef = useRef('');
  const dmpRef = useRef(new diff_match_patch());

  function applyRemotePatch(patchText) {
    try {
      const patches = dmpRef.current.patch_fromText(patchText);
      const [next, results] = dmpRef.current.patch_apply(patches, codeRef.current);
      if (results.every((ok) => ok === true)) {
        setCode(next);
        codeRef.current = next;
      } else {
        // Our document drifted from the master — ask the server to resync us.
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'sync-request' }));
        }
      }
    } catch (error) {
      console.error('Failed to apply incoming patch:', error);
    }
  }

  // Connect exactly ONCE (no `code` dependency — that was the reconnection bug).
  useEffect(() => {
    const ws = new WebSocket(WS_FULL);
    wsRef.current = ws;

    ws.onopen = () => {
      setStatus('Connected');
      const savedName = localStorage.getItem('cce-name');
      if (savedName) ws.send(JSON.stringify({ type: 'join', name: savedName }));
    };
    ws.onclose = () => setStatus('Disconnected');
    ws.onerror = () => setStatus('Connection error');

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === 'full-document') {
        codeRef.current = data.content;
        setCode(data.content);
      } else if (data.type === 'patch') {
        // Ignore our own echo path (reconnect safety net).
        if (data.clientId !== clientId) applyRemotePatch(data.patch);
      } else if (data.type === 'resync') {
        ws.send(JSON.stringify({ type: 'sync-request' }));
      } else if (data.type === 'presence') {
        setUsers(data.users || []);
      }
    };

    return () => ws.close();
  }, []);

  // Local edit: apply immediately (fast UI), then patch the server.
  const handleCodeChange = (newCode) => {
    const previous = codeRef.current;
    if (newCode === previous) return;
    const patch = dmpRef.current.patch_toText(dmpRef.current.patch_make(previous, newCode));
    setCode(newCode);
    codeRef.current = newCode;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'patch', patch, clientId }));
    }
  };

  const handleNameChange = (event) => {
    const value = event.target.value;
    setName(value);
    localStorage.setItem('cce-name', value);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'join', name: value }));
    }
  };

  const statusColor =
    status === 'Connected' ? '#3fb950' : status === 'Disconnected' ? '#f85149' : '#d29922';

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-dot" />
          <h1>Collaborative Code Editor</h1>
        </div>
        <div className="topbar-controls">
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            aria-label="Language"
            className="lang-select"
          >
            {LANGUAGES.map((lang) => (
              <option key={lang.id} value={lang.id}>{lang.label}</option>
            ))}
          </select>
          <input
            className="name-input"
            type="text"
            placeholder="Your name..."
            value={name}
            onChange={handleNameChange}
            maxLength={30}
          />
          <div className="status">
            <span className="status-dot" style={{ background: statusColor }} />
            {status}
          </div>
        </div>
      </header>

      <div className="presence">
        <span className="presence-label">Online:</span>
        {users.length === 0 && <span className="presence-empty">just you</span>}
        {users.map((user) => (
          <span key={user.id} className={`user-chip ${user.id === clientId ? 'user-self' : ''}`}>
            {user.name}
          </span>
        ))}
      </div>

      <div className="editor-card">
        <Editor
          value={code}
          onValueChange={handleCodeChange}
          highlight={(value) => highlight(value, languages[language])}
          padding={16}
          textareaClassName="code-textarea"
          className="editor"
          style={{
            fontFamily: '"Fira Code", "Cascadia Code", "JetBrains Mono", Consolas, monospace',
            fontSize: 14,
          }}
        />
      </div>
    </div>
  );
}

export default App;