// Live voice chat: a WebRTC mesh between everyone in the room's voice channel.
// Signalling (offers, answers, ICE candidates) travels over the game WebSocket.

export class VoiceChat {
  constructor({ send, iceServers, onChange }) {
    this.send = send;
    this.iceServers = iceServers || [];
    this.onChange = onChange;
    this.stream = null;
    this.muted = false;
    this.deafened = false;
    this.me = null;
    this.peers = new Map();       // peer id -> { pc, audio, pendingIce, meter }
    this.levels = {};             // peer id (or "me") -> speaking bool
    this.ctx = null;
    this.timer = null;
  }

  get active() { return !!this.stream; }

  emit() {
    this.onChange?.({
      active: this.active, muted: this.muted, deafened: this.deafened,
      speaking: { ...this.levels }, connected: [...this.peers.keys()],
    });
  }

  async start(muted = false) {
    if (this.stream) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      throw new Error("Voice needs https:// or localhost (browser microphone rule)");
    }
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.meMeter = this.meter(this.stream);
    this.setMuted(muted, false);
    this.send({ type: "voice", on: true, muted });
    this.timer = setInterval(() => this.poll(), 150);
    this.emit();
  }

  stop(notify = true) {
    for (const id of [...this.peers.keys()]) this.drop(id);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    clearInterval(this.timer);
    this.ctx?.close();
    this.ctx = null;
    this.levels = {};
    if (notify) this.send({ type: "voice", on: false });
    this.emit();
  }

  setMuted(muted, notify = true) {
    this.muted = muted;
    this.stream?.getAudioTracks().forEach((t) => { t.enabled = !muted; });
    if (notify && this.stream) this.send({ type: "voice", on: true, muted });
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
    const others = new Set(roster.filter((r) => r.peer !== mePeer).map((r) => r.peer));
    for (const id of [...this.peers.keys()]) if (!others.has(id)) this.drop(id);
    for (const id of others) {
      // the lower peer id makes the offer so two people never call each other at once
      if (!this.peers.has(id) && mePeer < id) this.connect(id, true);
    }
  }

  connect(id, initiator) {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const peer = { pc, audio: null, pendingIce: [], meter: null };
    this.peers.set(id, peer);
    this.stream.getTracks().forEach((t) => pc.addTrack(t, this.stream));
    pc.onicecandidate = (e) => {
      if (e.candidate) this.send({ type: "rtc", to: id, data: { candidate: e.candidate.toJSON() } });
    };
    pc.ontrack = (e) => {
      const audio = peer.audio || document.createElement("audio");
      audio.autoplay = true;
      audio.muted = this.deafened;
      audio.srcObject = e.streams[0];
      if (!peer.audio) document.body.appendChild(audio);
      peer.audio = audio;
      audio.play().catch(() => {});
      peer.meter = this.meter(e.streams[0]);
      this.emit();
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" && initiator) {
        this.drop(id);
        this.connect(id, true);           // retry the call
      }
    };
    if (initiator) {
      pc.onnegotiationneeded = async () => {
        try {
          await pc.setLocalDescription(await pc.createOffer());
          this.send({ type: "rtc", to: id, data: { sdp: pc.localDescription.toJSON() } });
        } catch (e) { console.warn("offer failed", e); }
      };
    }
    this.emit();
    return peer;
  }

  async signal(from, data) {
    if (!this.stream || !data) return;
    let peer = this.peers.get(from);
    if (!peer) peer = this.connect(from, false);
    const { pc } = peer;
    try {
      if (data.sdp) {
        await pc.setRemoteDescription(data.sdp);
        if (data.sdp.type === "offer") {
          await pc.setLocalDescription(await pc.createAnswer());
          this.send({ type: "rtc", to: from, data: { sdp: pc.localDescription.toJSON() } });
        }
        for (const c of peer.pendingIce.splice(0)) await pc.addIceCandidate(c);
      } else if (data.candidate) {
        if (pc.remoteDescription) await pc.addIceCandidate(data.candidate);
        else peer.pendingIce.push(data.candidate);
      }
    } catch (e) {
      console.warn("voice signalling error", e);
    }
  }

  drop(id) {
    const peer = this.peers.get(id);
    if (!peer) return;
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
