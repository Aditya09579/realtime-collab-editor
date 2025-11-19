// client/src/Editor.jsx
import React, { useEffect, useRef, useState } from "react";
import { socket } from "./socket";

// nspell will run in the browser. We load dictionary-en dynamically.
let NSpell = null;
let DICT_LOADED = false;
async function loadDictionary() {
  if (DICT_LOADED) return;
  try {
    const [nspellModule, dictModule] = await Promise.all([
      import("nspell"),
      import("dictionary-en") // if this fails try "dictionary-en-us"
    ]);
    // dictionary-en exports a function that loads the dict asynchronously
    await new Promise((resolve, reject) => {
      dictModule.default((err, dict) => {
        if (err) return reject(err);
        NSpell = new nspellModule.default(dict);
        DICT_LOADED = true;
        resolve();
      });
    });
    console.log("Spell dictionary loaded");
  } catch (err) {
    console.warn("Failed to load spell dictionary:", err);
    DICT_LOADED = false;
  }
}

// Utility: find word at a given textarea position
function getWordAt(text, pos) {
  // based on common approach
  const left = text.slice(0, pos);
  const right = text.slice(pos);
  const leftMatch = left.match(/[\w']+$/);
  const rightMatch = right.match(/^[\w']+/);
  const start = leftMatch ? pos - leftMatch[0].length : pos;
  const end = rightMatch ? pos + rightMatch[0].length : pos;
  const word = text.slice(start, end);
  return { word, start, end };
}

export default function Editor({ docId, username, onBack }) {
  const [content, setContent] = useState("");
  const [users, setUsers] = useState([]);
  const [saving, setSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [dirty, setDirty] = useState(false);
  const textareaRef = useRef(null);

  // context menu state
  const [menuVisible, setMenuVisible] = useState(false);
  const [menuX, setMenuX] = useState(0);
  const [menuY, setMenuY] = useState(0);
  const [menuSuggestions, setMenuSuggestions] = useState([]);
  const [menuRange, setMenuRange] = useState({ start: 0, end: 0, word: "" });
  const menuRef = useRef(null);

  // Save with clear console logs and fixed toast wording
  const saveToServer = async (showToast = false) => {
    console.log("[save] starting save for doc:", docId);
    try {
      setSaving(true);
      const res = await fetch(`${import.meta.env.VITE_SOCKET_URL || "http://localhost:4000"}/api/doc/${docId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content })
      });
      if (!res.ok) throw new Error("Server responded " + res.status);
      setLastSavedAt(new Date());
      setDirty(false);
      console.log("[save] saved successfully", { docId });
      if (showToast) showSavedToast();
    } catch (err) {
      console.error("[save] failed:", err);
      alert("Failed to save. See console for details.");
    } finally {
      setSaving(false);
    }
  };

  const showSavedToast = () => {
    const prev = document.querySelector("#save-toast");
    if (prev) prev.remove();
    const el = document.createElement("div");
    el.id = "save-toast";
    el.innerText = "Saved";
    Object.assign(el.style, {
      position: "fixed",
      right: "20px",
      top: "20px",
      background: "linear-gradient(90deg,#10b981,#06b6d4)",
      color: "white",
      padding: "8px 12px",
      borderRadius: "8px",
      zIndex: 9999,
      fontSize: "13px",
      boxShadow: "0 6px 18px rgba(16,185,129,0.12)"
    });
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1200);
  };

  useEffect(() => {
    // pre-load dictionary in background (non-blocking)
    loadDictionary();

    socket.connect();
    socket.emit("joinDoc", { docId, username });

    socket.on("loadDoc", ({ content }) => {
      setContent(content || "");
      setDirty(false);
      setLastSavedAt(new Date());
    });

    socket.on("userJoined", ({ socketId, username: who }) => {
      setUsers(prev => (prev.find(u => u.socketId === socketId) ? prev : [...prev, { socketId, username: who }]));
      console.log("[presence] userJoined", who, socketId);
    });

    socket.on("remoteChange", ({ content: remote }) => {
      setContent(remote);
      setDirty(false);
      setLastSavedAt(new Date());
      console.log("[remote] remote content applied");
    });

    return () => {
      socket.off("loadDoc");
      socket.off("userJoined");
      socket.off("remoteChange");
      // leave socket disconnect to Back
    };
  }, [docId, username]);

  // typing
  const onChange = (e) => {
    const newVal = e.target.value;
    setContent(newVal);
    setDirty(true);
    socket.emit("contentChange", { docId, content: newVal });
  };

  const onCursor = (e) => {
    const pos = e.target.selectionStart;
    socket.emit("cursorChange", { docId, cursor: pos });
  };

  // Right-click handler: show custom menu with suggestions for the word under cursor
  const handleContextMenu = async (e) => {
    // if user holds ctrl or shift and wants native menu, let it pass
    // but we will prevent default to show our own menu
    e.preventDefault();

    // ensure textarea ref and value exist
    const ta = textareaRef.current;
    if (!ta) return;

    // determine caret position (works for textarea)
    // firefox may need selectionStart; assume it exists
    const pos = ta.selectionStart;
    const { word, start, end } = getWordAt(ta.value, pos);
    setMenuRange({ start, end, word });

    // position menu near mouse
    setMenuX(e.clientX);
    setMenuY(e.clientY);

    // if no word or word length 0, show simple menu with "Spell Check" option
    if (!word || word.trim().length === 0) {
      setMenuSuggestions([]);
      setMenuVisible(true);
      return;
    }

    // use nspell to get suggestions if loaded
    if (DICT_LOADED && NSpell) {
      const suggestions = NSpell.suggest(word).slice(0, 7);
      setMenuSuggestions(suggestions);
      setMenuVisible(true);
    } else {
      // not loaded yet: start loading then show "loading..."
      setMenuSuggestions([]);
      setMenuVisible(true);
      try {
        await loadDictionary();
        if (DICT_LOADED && NSpell) {
          const suggestions = NSpell.suggest(word).slice(0, 7);
          setMenuSuggestions(suggestions);
        } else {
          setMenuSuggestions([]);
        }
      } catch (err) {
        console.warn("dictionary load error", err);
        setMenuSuggestions([]);
      }
    }
  };

  // click suggestion to replace the word in textarea
  const handleSuggestionClick = (suggestion) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const { start, end } = menuRange;
    const before = content.slice(0, start);
    const after = content.slice(end);
    const updated = before + suggestion + after;
    setContent(updated);
    setDirty(true);
    // propagate to other clients immediately
    socket.emit("contentChange", { docId, content: updated });
    // hide menu
    setMenuVisible(false);
    // focus textarea and set caret after inserted word
    const newPos = start + suggestion.length;
    setTimeout(() => {
      ta.focus();
      ta.setSelectionRange(newPos, newPos);
    }, 0);
  };

  // outside clicks hide the menu
  useEffect(() => {
    const handleClickOutside = (ev) => {
      if (!menuVisible) return;
      if (menuRef.current && !menuRef.current.contains(ev.target)) {
        setMenuVisible(false);
      }
    };
    window.addEventListener("mousedown", handleClickOutside);
    return () => window.removeEventListener("mousedown", handleClickOutside);
  }, [menuVisible]);

  // Back button with save prompt
  const handleBack = async () => {
    if (dirty) {
      const shouldSave = confirm("You have unsaved changes. Save before leaving?");
      if (shouldSave) await saveToServer(true);
    }
    try { socket.disconnect(); } catch (err) {}
    if (typeof onBack === "function") onBack();
  };

  // auto-save silently every 5s
  useEffect(() => {
    const id = setInterval(() => {
      if (dirty) saveToServer(false);
    }, 5000);
    return () => clearInterval(id);
  }, [dirty, content]);

  return (
    <div>
      <div className="header-row">
        <div>
          <div className="h-title">Document: {docId}</div>
          <div className="h-sub">You: {username}</div>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <div className="presence">{users.map(u => <div className="user-pill" key={u.socketId}>{u.username}</div>)}</div>

          <button
            className="btn"
            onClick={() => saveToServer(true)}
            disabled={saving}
            title="Save document to server"
            style={{ padding: "8px 12px", fontSize: 13 }}
          >
            {saving ? "Saving..." : "Save"}
          </button>

          <button
            onClick={handleBack}
            className="btn"
            style={{ background: "transparent", border: "1px solid rgba(255,255,255,0.06)", color: "var(--white)" }}
          >
            Back
          </button>
        </div>
      </div>

      {/* textarea: enable native spellcheck too; custom context menu will also be available */}
      <textarea
        ref={textareaRef}
        className="textarea"
        value={content}
        onChange={onChange}
        onClick={onCursor}
        onKeyUp={onCursor}
        placeholder="Start typing... right-click a word to get suggestions"
        spellCheck={true}
        onContextMenu={handleContextMenu}
      />

      {/* small status row */}
      <div style={{ marginTop: 10, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div className="small">{dirty ? "Unsaved changes" : lastSavedAt ? `Saved at ${new Date(lastSavedAt).toLocaleTimeString()}` : "Not saved yet"}</div>
        <div className="small">Auto-save: every 5s when changes exist</div>
      </div>

      {/* Custom context menu */}
      {menuVisible && (
        <div
          ref={menuRef}
          style={{
            position: "fixed",
            left: menuX,
            top: menuY,
            background: "linear-gradient(180deg,rgba(10,14,20,0.95),rgba(6,10,14,0.98))",
            color: "white",
            borderRadius: 8,
            padding: 8,
            boxShadow: "0 10px 40px rgba(2,6,23,0.6)",
            zIndex: 99999,
            minWidth: 160
          }}
        >
          <div style={{ fontSize: 13, marginBottom: 8, color: "#9aa4b2" }}>
            Suggestions for <strong style={{ color: "white" }}>{menuRange.word || "(no word)"}</strong>
          </div>

          { (!menuRange.word || menuRange.word.trim().length === 0) && (
            <div style={{ padding: "6px 8px", color: "#9aa4b2" }}>Right-click a word to see suggestions</div>
          )}

          { menuRange.word && !DICT_LOADED && (
            <div style={{ padding: "6px 8px", color: "#9aa4b2" }}>Loading suggestions…</div>
          )}

          { menuRange.word && DICT_LOADED && menuSuggestions.length === 0 && (
            <div style={{ padding: "6px 8px", color: "#9aa4b2" }}>No suggestions</div>
          )}

          { menuSuggestions.map((sug, i) => (
            <div key={i}
              onClick={() => handleSuggestionClick(sug)}
              style={{
                padding: "6px 8px",
                cursor: "pointer",
                borderRadius: 6,
                marginBottom: 6,
                background: "transparent"
              }}
              onMouseEnter={(ev)=> ev.currentTarget.style.background = "rgba(255,255,255,0.03)"}
              onMouseLeave={(ev)=> ev.currentTarget.style.background = "transparent"}
            >
              {sug}
            </div>
          ))}

          {/* fallback action: toggle native browser spellcheck advice */}
          <div style={{ height: 6 }} />
          <div
            onClick={() => { setMenuVisible(false); textareaRef.current && textareaRef.current.focus(); }}
            style={{ padding: "6px 8px", color: "#9aa4b2", cursor: "pointer" }}
          >
            Close
          </div>
        </div>
      )}
    </div>
  );
}
