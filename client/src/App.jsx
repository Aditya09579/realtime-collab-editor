import React, { useState } from "react";
import Editor from "./Editor";

export default function App(){
  const [docId, setDocId] = useState("");
  const [joined, setJoined] = useState(false);
  const [username, setUsername] = useState("You" + Math.floor(Math.random()*900 + 100));

  const start = () => {
    if(!docId) setDocId(Math.random().toString(36).slice(2,9));
    setJoined(true);
  };

  const handleBack = () => setJoined(false);

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="logo-noimg">
          <div className="logo-dot" />
          <div>
            <h1 className="brand">Collab Editor</h1>
            <p className="tagline">Realtime docs — unique CSS theme</p>
          </div>
        </div>

        <div className="section">
          <div className="section-title">Create or Join</div>
          <div style={{display:'flex', gap:8}}>
            <input className="input" placeholder="document id (leave empty to create)" value={docId} onChange={e=>setDocId(e.target.value)} />
          </div>
          <div style={{marginTop:8}}>
            <input className="input" placeholder="your name" value={username} onChange={e=>setUsername(e.target.value)} />
          </div>
          <div style={{marginTop:12}} className="controls">
            <button className="btn" onClick={start}>Open Document</button>
          </div>
        </div>

        <div className="section-title">About</div>
        <div className="small">
          • Clean CSS-driven theme (no images).<br/>
          • Auto-save + manual Save + Back behavior.<br/>
          • Later: add comments or CRDT merging.
        </div>

        <div style={{height:18}} />
        <div style={{fontSize:12,color:'#99a3b2'}}>Tip</div>
        <div className="small" style={{marginTop:6}}>Open the same doc in two windows to test live updates.</div>
      </aside>

      <main className="editor-card">
        { !joined ? (
          <div style={{padding:22}}>
            <h2 style={{marginTop:0}}>Welcome 👋</h2>
            <p className="small">Create or join a document to start collaborating in real time.</p>
          </div>
        ) : (
          <Editor docId={docId} username={username} onBack={handleBack} />
        )}
      </main>
    </div>
  );
}
