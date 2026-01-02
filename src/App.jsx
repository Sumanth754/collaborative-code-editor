import React, { useState, useEffect, useRef } from 'react';
import Editor from 'react-simple-code-editor';
import { highlight, languages } from 'prismjs/components/prism-core';
import 'prismjs/components/prism-clike';
import 'prismjs/components/prism-javascript';
import 'prismjs/themes/prism-okaidia.css'; // Dark theme for editor
import { diff_match_patch } from 'diff-match-patch';

const WEBSOCKET_URL = 'ws://localhost:8089';

function App() {
  const [code, setCode] = useState('');
  const [connectionStatus, setConnectionStatus] = useState('Connecting...');
  
  const ws = useRef(null);
  const dmp = useRef(new diff_match_patch());

  useEffect(() => {
    ws.current = new WebSocket(WEBSOCKET_URL);

    ws.current.onopen = () => {
      setConnectionStatus('Connected');
      console.log('WebSocket connection established');
    };

    ws.current.onmessage = (event) => {
      const data = JSON.parse(event.data);

      if (data.type === 'full-document') {
        console.log('Received full document');
        setCode(data.content);
      } else if (data.type === 'patch') {
        console.log('Received patch');
        const patches = dmp.current.patch_fromText(data.patch);
        // We apply the patch to the *current* code state.
        const [newCode, results] = dmp.current.patch_apply(patches, code);
        
        if (results.every(result => result === true)) {
          setCode(newCode);
        } else {
          console.error('Failed to apply patch, results:', results);
        }
      }
    };

    ws.current.onclose = () => {
      setConnectionStatus('Disconnected');
      console.log('WebSocket connection closed');
    };

    ws.current.onerror = (error) => {
      setConnectionStatus('Error');
      console.error('WebSocket error:', error);
    };

    return () => {
      if (ws.current) {
        ws.current.close();
      }
    };
  }, [code]); // Add `code` as a dependency to ensure patch_apply has the latest state

  const handleCodeChange = (newCode) => {
    // With the new logic, we don't update the local state here.
    // We only send the patch and wait for the server to send it back.
    const patchText = dmp.current.patch_toText(dmp.current.patch_make(code, newCode));
    
    if (ws.current && ws.current.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify({ type: 'patch', patch: patchText }));
    }
  };

  return (
    <div className="main-container">
      <h1>Real-time Collaborative Editor</h1>
      <p>Connection Status: {connectionStatus}</p>
      <div className="editor-container">
        <Editor
          value={code}
          onValueChange={handleCodeChange}
          highlight={(code) => highlight(code, languages.javascript)}
          padding={10}
          style={{
            fontFamily: '"Fira code", "Fira Mono", monospace',
            fontSize: 14,
          }}
          className="_container"
        />
      </div>
    </div>
  );
}

export default App;
