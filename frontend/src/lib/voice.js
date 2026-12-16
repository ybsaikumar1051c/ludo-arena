// Live voice chat: a WebRTC mesh between everyone in the room's voice channel.
// Signalling (offers, answers, ICE candidates) travels over the game WebSocket.
//
// Calls are expected to break (phones change network, lock, take phone calls), so every path
// leads back to a working call: the roster is re-joined after the game socket reconnects, broken
// links are called again, and a microphone taken by another app is reopened.

const REJOIN_MS = 2000;           // at most one "I'm in voice" announcement per this time
const CONNECT_TIMEOUT_MS = 12000; // a call that makes no progress for this long has failed
const DROPPED_MS = 3000;          // a short network blip heals by itself within this time
const TROUBLE_AFTER = 2;          // failed calls in a row before the player is told

const AUDIO = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

export class VoiceChat {
  constructor({ send, iceServers, onChange, onTrouble }) {
    this.send = send;
    this.iceServers = iceServers || [];
    this.onChange = onChange;
    this.onTrouble = onTrouble;
    this.stream = null;
    this.muted = false;
    this.deafened = false;
    this.me = null;
    this.peers = new Map();       // peer id -> { pc, call, audio, pendingIce, meter, work, timer }
    this.fails = new Map();       // peer id -> failed calls in a row
    this.retries = new Map();     // peer id -> timer of the next call
    this.levels = {};             // peer id (or "me") -> speaking bool
    this.ctx = null;
    this.timer = null;
    this.announced = 0;
    this.wake = this.wake.bind(this);
  }

  get active() { return !!this.stream; }

  emit() {
    this.onChange?.({
      active: this.active, muted: this.muted, deafened: this.deafened,
      speaking: { ...this.levels },
      connected: [...this.peers].filter(([, p]) => p.pc.connectionState === "connected").map(([id]) => id),
    });
  }

  async start(muted = false) {
    if (this.stream) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      throw new Error("Voice needs https:// or localhost (browser microphone rule)");
    }
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: AUDIO });
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.watchMic();
    this.setMuted(muted, false);
    this.announce();
    this.timer = setInterval(() => this.poll(), 150);
    document.addEventListener("pointerdown", this.wake);
    document.addEventListener("visibilitychange", this.wake);
    this.emit();
  }

  stop(notify = true) {
    for (const id of [...this.peers.keys()]) this.drop(id);
    this.retries.forEach(clearTimeout);
    this.retries.clear();
    this.fails.clear();
    const stream = this.stream;
    this.stream = null;                        // first, so a stopping mic is not reopened
    stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    clearInterval(this.timer);
    document.removeEventListener("pointerdown", this.wake);
    document.removeEventListener("visibilitychange", this.wake);
    this.ctx?.close();
    this.ctx = null;
    this.levels = {};
    if (notify) this.send({ type: "voice", on: false });
    this.emit();
  }

  announce() {
    this.announced = Date.now();
    this.send({ type: "voice", on: true, muted: this.muted });
  }

  watchMic() {
    this.meMeter = this.meter(this.stream);
    this.stream.getAudioTracks().forEach((t) => { t.onended = () => this.reopenMic(); });
  }

  /** The system took the microphone (phone call, unplugged headset): open it again. */
  async reopenMic() {
    if (!this.stream || this.reopening || document.hidden) return;      // hidden: wake() tries on return
    this.reopening = true;
    try {
      const fresh = await navigator.mediaDevices.getUserMedia({ audio: AUDIO });
      if (!this.stream) { fresh.getTracks().forEach((t) => t.stop()); return; }
      this.stream = fresh;
      const track = fresh.getAudioTracks()[0];
      track.enabled = !this.muted;
      this.watchMic();
      for (const { pc } of this.peers.values()) await pc.getSenders()[0]?.replaceTrack(track);
    } catch (e) {
      console.warn("microphone not available yet", e);                  // tried again on the next tap
    } finally {
      this.reopening = false;
    }
  }

  /** Phones pause audio until the screen is touched, and while the app is in the background. */
  wake() {
    if (!this.stream || document.hidden) return;
    if (this.ctx?.state !== "running") this.ctx?.resume().catch(() => {});
    for (const p of this.peers.values()) if (p.audio?.paused) p.audio.play().catch(() => {});
    if (this.stream.getAudioTracks().every((t) => t.readyState === "ended")) this.reopenMic();
  }

  setMuted(muted, notify = true) {
    this.muted = muted;
    this.stream?.getAudioTracks().forEach((t) => { t.enabled = !muted; });
    if (notify && this.stream) this.announce();
    this.emit();
  }

  setDeafened(d) {
    this.deafened = d;
    for (const p of this.peers.values()) if (p.audio) p.audio.muted = d;
    this.emit();
  }

  /** Called with every room state: connect to new voice members, drop departed ones. */
  sync(roster, mePeer) {
    this.me = mePeer;
    if (!this.stream) return;
    if (!roster.some((r) => r.peer === mePeer)) {
      // The game socket reconnected and the server removed us from voice, so the others have hung
      // up. Clear our side and join again; they (or we) then place fresh calls.
      for (const id of [...this.peers.keys()]) this.drop(id);
      if (Date.now() - this.announced > REJOIN_MS) this.announce();
      return;
    }
    this.others = new Set(roster.filter((r) => r.peer !== mePeer).map((r) => r.peer));
    for (const id of [...this.peers.keys()]) if (!this.others.has(id)) this.drop(id);
    for (const id of [...this.fails.keys()]) if (!this.others.has(id)) this.fails.delete(id);
    for (const id of this.others) {
      if (!this.peers.has(id) && !this.retries.has(id) && this.calls(id)) this.connect(id, true);
    }
  }

  /** The lower peer id makes the offer, so two people never call each other at once. */
  calls(id) { return this.me < id; }

  connect(id, initiator, call = Math.random().toString(36).slice(2)) {
    this.drop(id);
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const peer = { pc, call, audio: null, pendingIce: [], meter: null, work: Promise.resolve(), timer: null };
    this.peers.set(id, peer);
    const failAfter = (ms) => { clearTimeout(peer.timer); peer.timer = setTimeout(() => this.failed(id, peer), ms); };
    // slow phones and networks get more time after each failed call, and whenever the other side answers
    peer.progress = () => {
      if (pc.connectionState !== "connected") failAfter(CONNECT_TIMEOUT_MS + 8000 * Math.min(3, this.fails.get(id) || 0));
    };
    peer.progress();
    this.stream.getTracks().forEach((t) => pc.addTrack(t, this.stream));
    pc.onicecandidate = (e) => {
      if (e.candidate) this.send({ type: "rtc", to: id, data: { call, candidate: e.candidate.toJSON() } });
    };
    pc.ontrack = (e) => {
      const stream = e.streams[0] || new MediaStream([e.track]);
      const audio = peer.audio || document.createElement("audio");
      audio.autoplay = true;
      audio.setAttribute("playsinline", "");
      audio.muted = this.deafened;
      audio.srcObject = stream;
      if (!peer.audio) document.body.appendChild(audio);
      peer.audio = audio;
      audio.play().catch(() => {});            // blocked until a tap: see wake()
      peer.meter = this.meter(stream);
      this.emit();
    };
    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      if (state === "connected") {
        clearTimeout(peer.timer);
        this.fails.delete(id);
        this.emit();
      } else if (state === "disconnected") failAfter(DROPPED_MS);
      else if (state === "failed") this.failed(id, peer);
    };
    if (initiator) {
      pc.onnegotiationneeded = async () => {
        try {
          await pc.setLocalDescription(await pc.createOffer());
          this.send({ type: "rtc", to: id, data: { call, sdp: pc.localDescription.toJSON() } });
        } catch (e) { console.warn("offer failed", e); }
      };
    }
    this.emit();
    return peer;
  }

  /** A link broke or never connected: call again, waiting a little longer each time. */
  failed(id, peer) {
    if (!this.stream || this.peers.get(id) !== peer) return;
    this.drop(id);
    this.emit();
    const n = (this.fails.get(id) || 0) + 1;
    this.fails.set(id, n);
    if (n === TROUBLE_AFTER) this.onTrouble?.(id);
    if (this.calls(id)) this.callLater(id, Math.min(15000, 500 * 2 ** n));
    else this.send({ type: "rtc", to: id, data: { recall: peer.call } });      // ask the caller to try again
  }

  callLater(id, ms) {
    clearTimeout(this.retries.get(id));
    this.retries.set(id, setTimeout(() => {
      this.retries.delete(id);
      if (this.stream && this.others?.has(id)) this.connect(id, true);
    }, ms));
  }

  signal(from, data) {
    if (!this.stream || !data) return;
    let peer = this.peers.get(from);
    if (data.recall) {
      // ignored if we already replaced that call
      if (this.calls(from) && peer?.call === data.recall) this.failed(from, peer);
      return;
    }
    if (data.sdp?.type === "offer" && (!peer || peer.call !== data.call)) peer = this.connect(from, false, data.call);
    if (!peer || peer.call !== data.call) return;                  // leftovers of an earlier call
    // one message at a time, in order
    if (data.sdp) peer.progress();
    peer.work = peer.work.then(() => this.handle(from, peer, data)).catch((e) => console.warn("voice signalling error", e));
  }

  async handle(from, { pc, call, pendingIce }, data) {
    if (pc.signalingState === "closed") return;
    if (data.sdp) {
      await pc.setRemoteDescription(data.sdp);
      if (data.sdp.type === "offer") {
        await pc.setLocalDescription(await pc.createAnswer());
        this.send({ type: "rtc", to: from, data: { call, sdp: pc.localDescription.toJSON() } });
      }
      for (const c of pendingIce.splice(0)) await pc.addIceCandidate(c);
    } else if (data.candidate) {
      if (pc.remoteDescription) await pc.addIceCandidate(data.candidate);
      else pendingIce.push(data.candidate);
    }
  }

  drop(id) {
    const peer = this.peers.get(id);
    if (!peer) return;
    clearTimeout(peer.timer);
    peer.pc.close();
    peer.audio?.remove();
    this.peers.delete(id);
    delete this.levels[id];
  }

  meter(stream) {
    try {
      const src = this.ctx.createMediaStreamSource(stream);
      const an = this.ctx.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      return { an, buf: new Uint8Array(an.fftSize) };
    } catch {
      return null;
    }
  }

  level(m) {
    if (!m) return 0;
    m.an.getByteTimeDomainData(m.buf);
    let sum = 0;
    for (const v of m.buf) sum += (v - 128) ** 2;
    return Math.sqrt(sum / m.buf.length);
  }

  poll() {
    const next = { me: !this.muted && this.level(this.meMeter) > 6 };
    for (const [id, p] of this.peers) next[id] = this.level(p.meter) > 6;
    const changed = Object.keys(next).some((k) => next[k] !== !!this.levels[k]);
    this.levels = next;
    if (changed) this.emit();
  }
}
