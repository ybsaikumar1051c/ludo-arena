import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { api } from "../lib/api.js";
import { CLASSIC, COLOURS, LADDER_STYLES, SNAKE_STYLES, THEMES, cell, numberAt } from "../lib/snakesBoard.js";
import { Icon } from "./Art.jsx";
import { LEVELS, Level } from "./BoardLibrary.jsx";
import ConfirmModal from "./ConfirmModal.jsx";
import { screenAnim } from "./Screens.jsx";
import { SnakesArt } from "./SnakesBoard.jsx";
import "./boards.css";

const SIZES = [5, 6, 8, 10, 12, 15];
const COUNTS = [3, 5, 8, 10, 15];
const LENGTHS = ["mixed", "short", "medium", "long", "random"];
const KINDS = ["snakes", "ladders"];
const STYLES = { snakes: SNAKE_STYLES, ladders: LADDER_STYLES };
const CORNERS = [["tl", "↖"], ["tr", "↗"], ["bl", "↙"], ["br", "↘"]];
const BLANK = { w: 10, h: 10, numbering: "zigzag", corner: "bl", theme: "classic", snakes: [], ladders: [] };
const one = (kind) => (kind === "snakes" ? "Snake" : "Ladder");

/** The same checks as check_board in backend/app/snakes.py: [{text, kind?, index?}], empty when all is well. */
export function boardProblems(b) {
  const goal = b.w * b.h;
  const out = [];
  const starts = new Map();
  for (const kind of KINDS) {
    if (b[kind].length > Math.floor(goal / 5)) out.push({ text: `Too many ${kind}: this board fits ${Math.floor(goal / 5)}` });
    b[kind].forEach((p, index) => {
      const bad = (text) => out.push({ text, kind, index });
      const name = `${one(kind)} ${index + 1}`;
      if (kind === "snakes" && p.from <= p.to) bad(`${name}: the head must be above the tail`);
      if (kind === "ladders" && p.from >= p.to) bad(`${name}: the top must be above the bottom`);
      if (p.from === goal) bad("The finish square can't have a snake on it");
      if (starts.has(p.from)) bad(`Two snakes or ladders start on square ${p.from}`);
      starts.set(p.from, p.to);
    });
  }
  for (const kind of KINDS) {
    b[kind].forEach((p, index) => {
      if (starts.has(p.to)) out.push({ text: `Square ${p.to} ends one snake or ladder and starts another`, kind, index });
    });
  }
  if (!out.length && !winnable(goal, starts)) out.push({ text: "Players could get stuck on this board. Remove some snakes near each other." });
  return out;
}

function winnable(goal, jump) {
  const nexts = new Map();
  const todo = [0];
  const seen = new Set(todo);
  while (todo.length) {
    const at = todo.pop();
    const to = [];
    for (let d = 1; d <= 6 && at + d <= goal; d++) to.push(jump.get(at + d) ?? at + d);
    nexts.set(at, to);
    for (const n of to) if (!seen.has(n)) { seen.add(n); todo.push(n); }
  }
  const ok = new Set([goal]);
  for (let grew = true; grew;) {
    grew = false;
    for (const [at, to] of nexts) if (!ok.has(at) && to.some((n) => ok.has(n))) { ok.add(at); grew = true; }
  }
  return [...seen].every((n) => ok.has(n));
}

const fits = (kind, p, goal) => p.from <= goal && p.to <= goal && !(kind === "snakes" && p.from === goal);

/** A number box that only changes the board once a whole, allowed number has been typed. */
function Num({ value, min, max, onChange, label, className = "" }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const done = () => {
    const n = Math.round(Number(text));
    if (text.trim() === "" || !Number.isFinite(n)) { setText(String(value)); return; }
    const v = Math.min(max, Math.max(min, n));
    setText(String(v));
    if (v !== value) onChange(v);
  };
  return <input className={`bc-num ${className}`} inputMode="numeric" aria-label={label} value={text} maxLength={4}
    onChange={(e) => setText(e.target.value.replace(/\D/g, ""))} onBlur={done}
    onKeyDown={(e) => { if (e.key === "Enter") done(); }} />;
}

function Chips({ options, value, onChange, label, render = (o) => o }) {
  return (
    <div className="bc-chips" role="group" aria-label={label}>
      {options.map((o) => <button key={o} type="button" className={o === value ? "on" : ""} aria-pressed={o === value} onClick={() => onChange(o)}>{render(o)}</button>)}
    </div>
  );
}

export default function BoardCreator({ initial, onBack, onPlay, onSaved, toast }) {
  const first = useMemo(() => ({ ...BLANK, ...(initial?.data || {}) }), []);   // eslint-disable-line
  const [hist, setHist] = useState({ past: [], now: first, next: [] });
  const [drag, setDrag] = useState(null);               // {kind, index, end, at}: an end being moved right now
  const [name, setName] = useState(initial?.name || "");
  const [seen, setSeen] = useState(initial?.visibility || "private");
  const [code, setCode] = useState(initial?.mine ? initial.code : null);
  const [savedAs, setSavedAs] = useState(initial?.mine ? first : null);   // the exact board the code stands for
  const [advanced, setAdvanced] = useState(false);
  const [tool, setTool] = useState("ladders");
  const [start, setStart] = useState(null);
  const [pick, setPick] = useState(null);               // {kind, index}
  const [info, setInfo] = useState(null);               // {id, difficulty} from the server
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [gen, setGen] = useState({ snakes: 8, ladders: 8, snake_len: "mixed", ladder_len: "mixed", level: "balanced", no_cross: true, seed: "" });

  const now = hist.now;
  const board = useMemo(() => {
    if (!drag) return now;
    const list = [...now[drag.kind]];
    list[drag.index] = { ...list[drag.index], [drag.end]: drag.at };
    return { ...now, [drag.kind]: list };
  }, [now, drag]);
  const goal = board.w * board.h;
  const most = Math.floor(goal / 5);
  const problems = useMemo(() => boardProblems(board), [board]);
  const valid = !problems.length;
  const say = (text, tone = "info") => { if (toast && tone !== "info") toast(text, tone); else setNote({ text, tone }); };

  const change = (next) => {
    setHist((h) => ({ past: [...h.past.slice(-79), h.now], now: next, next: [] }));
    setNote(null);
  };
  const jump = (back) => {
    setPick(null); setStart(null); setNote(null);
    setHist((h) => {
      const from = back ? h.past : h.next;
      if (!from.length) return h;
      const to = from[from.length - 1];
      return back ? { past: h.past.slice(0, -1), now: to, next: [...h.next, h.now] }
        : { past: [...h.past, h.now], now: to, next: h.next.slice(0, -1) };
    });
  };
  const set = (patch) => change({ ...now, ...patch });
  const patchPiece = (kind, index, patch) => set({ [kind]: now[kind].map((p, i) => (i === index ? { ...p, ...patch } : p)) });
  const removePiece = (kind, index) => { setPick(null); set({ [kind]: now[kind].filter((_, i) => i !== index) }); };
  const addPiece = (kind, a, b) => {
    const [from, to] = kind === "snakes" ? [Math.max(a, b), Math.min(a, b)] : [Math.min(a, b), Math.max(a, b)];
    const i = now[kind].length;
    set({ [kind]: [...now[kind], { from, to, color: COLOURS[i % COLOURS.length], style: STYLES[kind][kind === "snakes" ? i % 4 : 0] }] });
    setPick({ kind, index: i });
  };

  const resize = (w, h) => {
    const size = w * h;
    const cut = {};
    let gone = 0;
    for (const kind of KINDS) {
      cut[kind] = now[kind].filter((p) => fits(kind, p, size)).slice(0, Math.floor(size / 5));
      gone += now[kind].length - cut[kind].length;
    }
    setPick(null); setStart(null);
    change({ ...now, w, h, ...cut });
    if (gone) say(`${gone} snake${gone > 1 ? "s or ladders" : " or ladder"} didn't fit and ${gone > 1 ? "were" : "was"} removed. Undo brings ${gone > 1 ? "them" : "it"} back.`);
  };

  // ---- the server's opinion: difficulty and the board's id
  useEffect(() => {
    if (!valid || drag) { setInfo(null); return undefined; }
    let live = true;
    const t = setTimeout(() => {
      api("/boards/check", { method: "POST", body: now }).then((r) => live && setInfo(r)).catch(() => {});
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [now, valid, !!drag]);                             // eslint-disable-line

  // ---- touching the board
  const svgAt = (e) => {
    const svg = e.currentTarget.ownerSVGElement || e.currentTarget;
    const m = svg.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const col = Math.floor(p.x);
    const row = Math.floor(p.y);
    if (col < 0 || row < 0 || col >= board.w || row >= board.h) return null;
    return numberAt(board, col, row);
  };
  const tap = (e) => {
    if (advanced) return;
    const n = svgAt(e);
    if (!n) return;
    if (start) {
      setStart(null);
      if (start === n) return;
      if (now[tool].length >= most) { say(`This board fits ${most} ${tool}`, "bad"); return; }
      addPiece(tool, start, n);
      return;
    }
    for (const kind of KINDS) {
      const index = now[kind].findIndex((p) => p.from === n);
      if (index >= 0) { setPick({ kind, index }); return; }
    }
    setPick(null);
    setStart(n);
  };
  // `live` always has the newest position: a quick release comes before React has drawn the last move
  const live = useRef(null);
  const move = (d) => { live.current = d; setDrag(d); };
  const grab = (kind, index, end) => (e) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setPick({ kind, index });
    move({ kind, index, end, at: now[kind][index][end] });
  };
  const pull = (e) => {
    const d = live.current;
    const n = d && svgAt(e);
    if (n && n !== d.at) move({ ...d, at: n });
  };
  const drop = () => {
    const d = live.current;
    if (!d) return;
    move(null);
    if (d.at !== now[d.kind][d.index][d.end]) patchPiece(d.kind, d.index, { [d.end]: d.at });
  };

  const generate = async () => {
    setBusy("random");
    try {
      const keep = Object.fromEntries(KINDS.map((k) => [k, now[k].filter((p) => p.locked)]));
      const r = await api("/boards/random", { method: "POST", body: {
        ...gen, seed: gen.seed.trim() || undefined, snakes: Math.min(gen.snakes, most), ladders: Math.min(gen.ladders, most),
        w: now.w, h: now.h, numbering: now.numbering, corner: now.corner, theme: now.theme, keep } });
      const { seed, missed, ...data } = r.board;
      const same = (a) => (b) => a.from === b.from && a.to === b.to;
      for (const k of KINDS) data[k] = data[k].map((p) => (keep[k].some(same(p)) ? { ...p, locked: true } : p));
      setPick(null); setStart(null);
      change(data);
      setNote({ tone: "info", text: `Seed ${seed}. Use it with the same settings to get this board again.${missed ? ` ${missed} piece${missed > 1 ? "s" : ""} didn't fit.` : ""}` });
    } catch (e) { say(e.message, "bad"); } finally { setBusy(""); }
  };

  const title = name.trim() || "My board";
  const save = async () => {
    setBusy("save");
    const sent = now;
    try {
      const body = { name: title, data: sent, visibility: seen };
      const b = await api(code ? `/boards/${code}` : "/boards", { method: code ? "PUT" : "POST", body });
      setCode(b.code); setSavedAs(sent); setName(b.name);
      say("Board saved", "good");
      onSaved?.(b);
    } catch (e) { say(e.message, "bad"); } finally { setBusy(""); }
  };
  const dirty = now !== (savedAs || first);
  const play = () => {
    const data = { ...now };
    for (const k of KINDS) data[k] = now[k].map(({ locked, ...p }) => p);
    onPlay({ name: title, data, ...(code && now === savedAs ? { code } : {}) });
  };

  // Never reorder these while dragging: moving the node in the page makes phones cancel the touch.
  const handles = advanced && KINDS.flatMap((kind) => board[kind].map((p, index) => ({ kind, index, p })));
  const mark = start && cell(board, start);
  const chosen = pick && board[pick.kind][pick.index];
  const hint = advanced ? "Drag the round handles. They snap to squares."
    : start ? `From ${start}: now tap where the ${one(tool).toLowerCase()} ends` : `Tap two squares to add a ${one(tool).toLowerCase()}, or tap a start to edit it`;

  const row = (kind, p, index) => {
    const on = pick?.kind === kind && pick.index === index;
    const bad = problems.some((x) => x.kind === kind && x.index === index);
    return (
      <li key={`${kind}${index}`} className={`${on ? "on" : ""} ${bad ? "bad" : ""}`}>
        <div className="bc-line">
          <button type="button" className="bc-who" style={{ "--c": p.color }} onClick={() => setPick(on ? null : { kind, index })}
            aria-expanded={on} aria-label={`${one(kind)} ${index + 1}`}><i />{kind === "snakes" ? "🐍" : "🪜"}</button>
          <Num value={p.from} min={1} max={goal} label={kind === "snakes" ? "Head" : "Bottom"} onChange={(v) => patchPiece(kind, index, { from: v })} />
          <span className="muted">→</span>
          <Num value={p.to} min={1} max={goal} label={kind === "snakes" ? "Tail" : "Top"} onChange={(v) => patchPiece(kind, index, { to: v })} />
          <button type="button" className={`bc-ic ${p.locked ? "on" : ""}`} aria-pressed={!!p.locked} aria-label="Keep when generating"
            title="Keep when generating" onClick={() => patchPiece(kind, index, { locked: !p.locked })}>{p.locked ? "🔒" : "🔓"}</button>
          <button type="button" className="bc-ic" aria-label="Delete" onClick={() => removePiece(kind, index)}><Icon name="close" /></button>
        </div>
        {on && (
          <div className="bc-look">
            <div className="bc-colours">
              {COLOURS.map((c) => <button key={c} type="button" className={c === p.color ? "on" : ""} style={{ background: c }} aria-label={`Colour ${c}`} onClick={() => patchPiece(kind, index, { color: c })} />)}
              <label style={{ background: p.color }} title="Any colour"><input type="color" value={p.color} aria-label="Any colour"
                onChange={(e) => setHist((h) => ({ ...h, now: { ...h.now, [kind]: h.now[kind].map((x, i) => (i === index ? { ...x, color: e.target.value } : x)) } }))} />+</label>
            </div>
            <Chips label="Style" options={STYLES[kind]} value={p.style} onChange={(style) => patchPiece(kind, index, { style })} />
          </div>
        )}
      </li>
    );
  };

  return (
    <motion.section className="screen setup" {...screenAnim}>
      <div className="card bc">
        <div className="card-head">
          <button className="back" onClick={() => (dirty ? setLeaving(true) : onBack())} aria-label="Back"><Icon name="back" /></button>
          <h2>Board creator</h2>
        </div>
        <div className="bc-cols">
          <div className="bc-stage">
            <div className="bc-tools">
              <button type="button" className={!advanced ? "on" : ""} onClick={() => setAdvanced(false)}>Tap</button>
              <button type="button" className={advanced ? "on" : ""} onClick={() => { setAdvanced(true); setStart(null); }}>Drag</button>
              <span />
              <button type="button" disabled={!hist.past.length} onClick={() => jump(true)} aria-label="Undo">↶</button>
              <button type="button" disabled={!hist.next.length} onClick={() => jump(false)} aria-label="Redo">↷</button>
              <button type="button" disabled={now === first} onClick={() => { setPick(null); setStart(null); change(first); }}>Reset</button>
            </div>
            {!advanced && (
              <div className="seg bc-tool">
                {KINDS.map((k) => <button key={k} type="button" className={tool === k ? "on" : ""} onClick={() => setTool(k)}>
                  {tool === k && <motion.span layoutId="bc-pill" className="pill" />}<span>{k === "snakes" ? "🐍 Snake" : "🪜 Ladder"}</span></button>)}
              </div>
            )}
            <div className="bc-board" style={{ "--ratio": board.w / board.h, background: THEMES[board.theme]?.bg }}>
              <SnakesArt board={board} selected={pick} showNumbers
                svgProps={{ onClick: tap, onPointerMove: pull, onPointerUp: drop, onPointerCancel: () => move(null), style: { touchAction: advanced ? "none" : "manipulation" } }}>
                {mark && <rect className="bc-start" x={mark.col + 0.04} y={mark.row + 0.04} width=".92" height=".92" rx=".16" />}
                {handles && handles.map(({ kind, index, p }) => ["from", "to"].map((end) => {
                  const c = cell(board, p[end]);
                  return (
                    <g key={`${kind}${index}${end}`} className="bc-handle" data-handle={`${kind}-${index}-${end}`} transform={`translate(${c.x} ${c.y})`} onPointerDown={grab(kind, index, end)}>
                      <circle r=".5" fill="transparent" />
                      <circle r=".24" fill="#fff" stroke={p.color} strokeWidth=".09" />
                      {end === "from" && <circle r=".09" fill={p.color} />}
                    </g>
                  );
                }))}
              </SnakesArt>
            </div>
            <p className="bc-hint" aria-live="polite">{hint}</p>
            {problems.length ? (
              <ul className="bc-problems" role="alert">{[...new Set(problems.map((p) => p.text))].slice(0, 3).map((t) => <li key={t}>{t}</li>)}</ul>
            ) : (
              <p className="bc-ok"><Level value={info?.difficulty.label} /> {info ? <span>about {info.difficulty.rolls} rolls · ID {info.id}</span> : <span>Checking…</span>}</p>
            )}
            {note && <p className={`bl-note ${note.tone}`} role="status">{note.text}</p>}
          </div>

          <div className="bc-side">
            <details open>
              <summary>Random board</summary>
              {KINDS.map((k) => (
                <div className="bc-field" key={k}>
                  <b>{k === "snakes" ? "🐍 Snakes" : "🪜 Ladders"}</b>
                  <div className="bc-count">
                    <Chips label={k} options={COUNTS.filter((n) => n <= most)} value={gen[k]} onChange={(v) => setGen({ ...gen, [k]: v })} />
                    <Num value={Math.min(gen[k], most)} min={0} max={most} label={`Number of ${k}`} onChange={(v) => setGen({ ...gen, [k]: v })} />
                    <select value={gen[`${one(k).toLowerCase()}_len`]} aria-label={`${one(k)} length`} onChange={(e) => setGen({ ...gen, [`${one(k).toLowerCase()}_len`]: e.target.value })}>
                      {LENGTHS.map((l) => <option key={l} value={l}>{l}</option>)}
                    </select>
                  </div>
                </div>
              ))}
              <div className="bc-field"><b>Difficulty</b>
                <Chips label="Difficulty" options={["balanced", ...LEVELS.filter((l) => l !== "medium"), "random"]} value={gen.level} onChange={(level) => setGen({ ...gen, level })} />
              </div>
              <div className="bc-two">
                <label className="bc-check"><input type="checkbox" checked={gen.no_cross} onChange={(e) => setGen({ ...gen, no_cross: e.target.checked })} /> Avoid crossings</label>
                <input className="bc-seed" value={gen.seed} maxLength={40} placeholder="Seed (optional)" aria-label="Seed" onChange={(e) => setGen({ ...gen, seed: e.target.value })} />
              </div>
              <button type="button" className="btn blue bc-wide" disabled={!!busy} onClick={generate}>{busy === "random" ? "Generating…" : "Generate New Board"}</button>
              <small className="muted">Locked 🔒 pieces stay where they are.</small>
            </details>

            <details open>
              <summary>Size &amp; look</summary>
              <div className="bc-count">
                <Chips label="Size" options={SIZES} value={board.w === board.h ? board.w : null} onChange={(n) => resize(n, n)} render={(n) => `${n}×${n}`} />
                <span className="bc-wh"><Num value={board.w} min={5} max={15} label="Width" onChange={(w) => resize(w, now.h)} /> × <Num value={board.h} min={5} max={15} label="Height" onChange={(h) => resize(now.w, h)} /></span>
              </div>
              <div className="bc-two">
                <div className="bc-field"><b>Numbering</b><Chips label="Numbering" options={["zigzag", "straight"]} value={board.numbering} onChange={(numbering) => set({ numbering })} /></div>
                <div className="bc-field"><b>Square 1</b><Chips label="Start corner" options={CORNERS.map(([c]) => c)} value={board.corner} onChange={(corner) => set({ corner })} render={(c) => CORNERS.find(([x]) => x === c)[1]} /></div>
              </div>
              <div className="bc-themes">
                {Object.entries(THEMES).map(([id, t]) => (
                  <button key={id} type="button" className={board.theme === id ? "on" : ""} aria-pressed={board.theme === id} onClick={() => set({ theme: id })}>
                    <i style={{ background: `linear-gradient(90deg, ${t.squares.slice(0, 4).map((c, i) => `${c} ${i * 25}% ${i * 25 + 25}%`).join(",")})`, borderColor: t.bg }} />{t.label}
                  </button>
                ))}
              </div>
            </details>

            <details open>
              <summary>Snakes &amp; ladders ({board.snakes.length} + {board.ladders.length})</summary>
              {!board.snakes.length && !board.ladders.length && (
                <p className="muted small-note">Nothing here yet. Tap the board, generate one, or <button type="button" className="bc-link" onClick={() => change({ ...CLASSIC, theme: now.theme })}>start from the classic board</button>.</p>
              )}
              <ul className="bc-list">{KINDS.map((k) => board[k].map((p, i) => row(k, p, i)))}</ul>
              <div className="row">
                {KINDS.map((k) => (
                  <button key={k} type="button" className="mini ghost" disabled={board[k].length >= most}
                    onClick={() => {
                      const used = new Set(KINDS.flatMap((x) => now[x].flatMap((p) => [p.from, p.to])));
                      const free = Array.from({ length: goal - 2 }, (_, i) => i + 2).filter((n) => !used.has(n));
                      const low = free[Math.floor(free.length * 0.3)];
                      const high = free[Math.floor(free.length * 0.75)];
                      if (low && high && low !== high) addPiece(k, low, high); else say("No free squares left", "bad");
                    }}>+ {one(k)}</button>
                ))}
              </div>
            </details>

            <details open>
              <summary>Save</summary>
              <input className="bc-name" value={name} maxLength={40} placeholder="Board name" aria-label="Board name" onChange={(e) => setName(e.target.value)} />
              <Chips label="Who can see it" options={["private", "unlisted", "public"]} value={seen} onChange={setSeen} />
              <small className="muted">{{ private: "Only you can see it.", unlisted: "Anyone with the link can play it.", public: "Everyone can find and play it." }[seen]}</small>
            </details>
          </div>
        </div>
        <div className="bc-foot">
          <button type="button" className="btn dark" disabled={!valid || !!busy} onClick={save}>{busy === "save" ? "Saving…" : "Save"}</button>
          <button type="button" className="btn primary" disabled={!valid || !!busy} onClick={play}>Play</button>
        </div>
      </div>
      <ConfirmModal open={leaving} title="Leave without saving?" text="Your changes to this board will be lost." confirmLabel="Leave"
        cancelLabel="Keep editing" onConfirm={onBack} onCancel={() => setLeaving(false)} />
    </motion.section>
  );
}
