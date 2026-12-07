// WebSocket client: logs in with the account token, resumes the room seat, reconnects automatically.
import { auth } from "./api.js";
import { wsUrl } from "./backend.js";

const STORE = "ludo.session";

export function savedSession() {
  try { return JSON.parse(localStorage.getItem(STORE)); } catch { return null; }
}
export function saveSession(s) {
  if (s) localStorage.setItem(STORE, JSON.stringify(s));
  else localStorage.removeItem(STORE);
}

export class Net {
  constructor(onMessage, onStatus) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.retry = 0;
    this.closed = false;
    this.ready = false;          // authenticated
    this.pending = [];
    this.connect();
    this.ping = setInterval(() => this.send({ type: "ping" }, false), 25000);
  }

  url() {
    return wsUrl();
  }

  connect() {
    this.onStatus("connecting");
    this.ready = false;
    const ws = new WebSocket(this.url());
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      ws.send(JSON.stringify({ type: "auth", token: auth.token }));
    };
    ws.onmessage = (ev) => {
      let m;
      try { m = JSON.parse(ev.data); } catch { return; }
      if (m.type === "authed") {
        this.ready = true;
        this.onStatus("online");
        const s = savedSession();
        if (s) ws.send(JSON.stringify({ type: "rejoin", ...s }));
        this.pending.splice(0).forEach((x) => ws.send(JSON.stringify(x)));
      }
      try { this.onMessage(m); } catch (e) { console.error(e); }
    };
    ws.onclose = () => {
      if (this.closed) return;
      this.onStatus("offline");
      const wait = Math.min(8000, 500 * 2 ** this.retry++);
      setTimeout(() => this.connect(), wait);
    };
  }

  send(msg, queue = true) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.ready) this.ws.send(JSON.stringify(msg));
    else if (queue) this.pending.push(msg);
  }

  close() {
    this.closed = true;
    clearInterval(this.ping);
    this.ws?.close();
  }
}
