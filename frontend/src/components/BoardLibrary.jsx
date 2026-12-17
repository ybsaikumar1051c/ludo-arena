import { memo, useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { api } from "../lib/api.js";
import { CLASSIC, THEMES } from "../lib/snakesBoard.js";
import { Icon } from "./Art.jsx";
import ConfirmModal from "./ConfirmModal.jsx";
import { screenAnim } from "./Screens.jsx";
import { SnakesArt } from "./SnakesBoard.jsx";
import "./boards.css";

export const LEVELS = ["easy", "medium", "hard", "very hard"];
const TABS = [["mine", "My boards"], ["public", "Public"], ["favourites", "Favourites"]];
const EMPTY = {
  mine: "You haven't made a board yet. Tap “Create a board” to draw your first one.",
  public: "No public board matches. Be the first to publish one!",
  favourites: "Boards you mark with a heart show up here.",
};

export const Level = ({ value }) => (value ? <span className={`lvl lvl-${value.replace(" ", "-")}`}>{value}</span> : null);
export const boardLink = (code) => `${location.origin}/?board=${code}`;
/** What a game needs to know about a board. */
export const playable = (b) => ({ name: b.name, code: b.code, data: b.data });

const Thumb = memo(function Thumb({ data }) {
  return <div className="bl-thumb" style={{ background: THEMES[data.theme]?.bg }}><SnakesArt board={data} showNumbers={false} /></div>;
});

function Stars({ board, onRate }) {
  const [over, setOver] = useState(0);
  const shown = over || board.my_stars || Math.round(board.rating || 0);
  return (
    <span className="bl-stars" onPointerLeave={() => setOver(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" className={n <= shown ? "on" : ""} disabled={board.mine} aria-label={`${n} stars`}
          onPointerEnter={() => setOver(n)} onClick={() => onRate(n)}>★</button>
      ))}
      <small>{board.ratings ? `${board.rating} (${board.ratings})` : "new"}</small>
    </span>
  );
}

function BoardCard({ board, shared, busy, act }) {
  return (
    <motion.article className={`bl-card ${shared ? "shared" : ""}`} layout="position" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
      <Thumb data={board.data} />
      <div className="bl-info">
        <b className="bl-name">{board.name}</b>
        <small className="muted">
          {board.data.w}×{board.data.h} · 🐍 {board.data.snakes.length} · 🪜 {board.data.ladders.length}
          {board.code && <> · {board.plays} plays</>}
        </small>
        <div className="bl-tags">
          <Level value={board.difficulty?.label} />
          {board.mine ? <span className="bl-vis">{board.visibility}</span> : board.owner && <span className="bl-vis">by {board.owner}</span>}
        </div>
        {board.code && <Stars board={board} onRate={(n) => act("rate", board, n)} />}
        <div className="bl-acts">
          <button className="mini bl-play" disabled={busy} onClick={() => act("play", board)}>Play</button>
          {board.code && (
            <button className={`mini ghost bl-heart ${board.favourite ? "on" : ""}`} aria-pressed={board.favourite} aria-label="Favourite"
              onClick={() => act("favourite", board)}>{board.favourite ? "♥" : "♡"}</button>
          )}
          {board.mine && <button className="mini ghost" onClick={() => act("edit", board)}>Edit</button>}
          <details className="bl-more">
            <summary className="mini ghost" aria-label="More">⋯</summary>
            <div onClick={(e) => e.currentTarget.parentElement.removeAttribute("open")}>
              {board.code && <button onClick={() => act("share", board)}>Share link</button>}
              <button onClick={() => act("copy", board)}>Duplicate</button>
              <button onClick={() => act("export", board)}>Export file</button>
              {board.mine && <button className="danger" onClick={() => act("delete", board)}>Delete</button>}
            </div>
          </details>
        </div>
      </div>
    </motion.article>
  );
}

const CLASSIC_CARD = { name: "Classic", data: CLASSIC, difficulty: { label: "hard" } };

export default function BoardLibrary({ onBack, onPlay, onCreate, onEdit, initialCode, toast }) {
  const [tab, setTab] = useState(initialCode ? "public" : "mine");
  const [q, setQ] = useState("");
  const [theme, setTheme] = useState("");
  const [level, setLevel] = useState("");
  const [list, setList] = useState(null);
  const [shared, setShared] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(null);                 // {kind: "delete" | "share", board}
  const file = useRef(null);
  const turn = useRef(0);

  const say = useCallback((text, tone = "info") => (toast ? toast(text, tone) : setNote({ text, tone })), [toast]);

  const load = useCallback(async () => {
    const mine = ++turn.current;                        // an older, slower answer must not replace a newer one
    try {
      const params = new URLSearchParams({ scope: tab, q: q.trim(), theme, difficulty: level });
      const rows = await api(`/boards?${params}`);
      if (mine === turn.current) setList(rows);
    } catch (e) {
      if (mine === turn.current) { setList([]); say(e.message, "bad"); }
    }
  }, [tab, q, theme, level, say]);

  useEffect(() => { const t = setTimeout(load, q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);
  useEffect(() => {
    if (!initialCode) return;
    api(`/boards/${encodeURIComponent(initialCode)}`).then(setShared).catch((e) => say(e.message, "bad"));
  }, [initialCode, say]);

  const swap = (b) => {
    setList((l) => l?.map((x) => (x.code === b.code ? b : x)));
    setShared((s) => (s?.code === b.code ? b : s));
  };
  const guard = async (fn) => {
    setBusy(true);
    try { await fn(); } catch (e) { say(e.message, "bad"); } finally { setBusy(false); }
  };
  const send = async (board) => {
    const url = boardLink(board.code);
    if (navigator.share) {
      try { await navigator.share({ title: board.name, text: `Play my Snakes & Ladders board “${board.name}”`, url }); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(url); say("Link copied!", "good"); } catch { say(url); }
  };

  const act = (what, board, value) => {
    if (what === "play") onPlay(playable(board));
    else if (what === "edit") onEdit(board);
    else if (what === "delete") setAsk({ kind: "delete", board });
    else if (what === "share") { if (board.visibility === "private") setAsk({ kind: "share", board }); else send(board); }
    else if (what === "rate") guard(async () => swap(await api(`/boards/${board.code}/rate`, { method: "POST", body: { stars: value } })));
    else if (what === "favourite") guard(async () => swap(await api(`/boards/${board.code}/favourite`, { method: "POST", body: { on: !board.favourite } })));
    else if (what === "copy") guard(async () => {
      const made = await api("/boards", { method: "POST", body: { name: `${board.name.slice(0, 35)} copy`, data: board.data, visibility: "private" } });
      say(`Saved “${made.name}” in My boards`, "good");
      if (tab === "mine") load(); else setTab("mine");
    });
    else if (what === "export") {
      const blob = new Blob([JSON.stringify({ name: board.name, data: board.data }, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${board.name.replace(/[^\w-]+/g, "_") || "board"}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  };
  const confirmed = () => {
    const { kind, board } = ask;
    setAsk(null);
    guard(async () => {
      if (kind === "delete") {
        await api(`/boards/${board.code}`, { method: "DELETE" });
        setList((l) => l?.filter((x) => x.code !== board.code));
        setShared((s) => (s?.code === board.code ? null : s));
        say("Board deleted");
      } else {
        const open = await api(`/boards/${board.code}`, { method: "PUT", body: { name: board.name, data: board.data, visibility: "unlisted" } });
        swap(open);
        await send(open);
      }
    });
  };
  const read = (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    guard(async () => {
      let raw = null;
      try { raw = JSON.parse(await f.text()); } catch { /* reported below */ }
      const data = raw?.data || raw;
      if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("That file is not a board");
      const { board } = await api("/boards/check", { method: "POST", body: data });
      onEdit({ name: String(raw.name || "Imported board").slice(0, 40), data: board });
    });
  };

  const rows = (list || []).filter((b) => b.code !== shared?.code);
  return (
    <motion.section className="screen setup" {...screenAnim}>
      <div className="card bl">
        <div className="card-head">
          <button className="back" onClick={onBack} aria-label="Back"><Icon name="back" /></button>
          <h2>Boards</h2>
        </div>
        <div className="bl-top">
          <button className="btn primary" onClick={onCreate}>+ Create a board</button>
          <button className="btn dark" disabled={busy} onClick={() => file.current.click()}>Import</button>
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={read} />
        </div>
        <div className="seg">
          {TABS.map(([id, label]) => (
            <button key={id} className={tab === id ? "on" : ""} onClick={() => { if (id !== tab) { setList(null); setTab(id); } }}>
              {tab === id && <motion.span layoutId="bl-pill" className="pill" />}
              <span>{label}</span>
            </button>
          ))}
        </div>
        <div className="bl-filter">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or maker" aria-label="Search boards" maxLength={40} />
          <select value={theme} onChange={(e) => setTheme(e.target.value)} aria-label="Theme">
            <option value="">All themes</option>
            {Object.entries(THEMES).map(([id, t]) => <option key={id} value={id}>{t.label}</option>)}
          </select>
          <select value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Difficulty">
            <option value="">Any level</option>
            {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </div>
        {note && <p className={`bl-note ${note.tone}`} role="status">{note.text}</p>}
        <div className="bl-grid">
          {shared && <BoardCard board={shared} shared busy={busy} act={act} />}
          {tab !== "favourites" && !q && !theme && !level && <BoardCard board={CLASSIC_CARD} busy={busy} act={act} />}
          {rows.map((b) => <BoardCard key={b.code} board={b} busy={busy} act={act} />)}
        </div>
        {!list && <p className="muted center">Loading…</p>}
        {list && !rows.length && <p className="muted center small-note">{q || theme || level ? "Nothing matches your search." : EMPTY[tab]}</p>}
      </div>
      <ConfirmModal open={!!ask} onCancel={() => setAsk(null)} onConfirm={confirmed}
        title={ask?.kind === "delete" ? "Delete this board?" : "Share this board?"}
        text={ask?.kind === "delete" ? `“${ask?.board.name}” will be gone for everyone.`
          : "It is private now. Sharing lets anyone with the link see and play it."}
        confirmLabel={ask?.kind === "delete" ? "Delete" : "Share"} cancelLabel={ask?.kind === "delete" ? "Keep it" : "Cancel"} />
    </motion.section>
  );
}
