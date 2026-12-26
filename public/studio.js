(() => {
  const TARGET_SAMPLE_RATE = 16000;
  const CHUNK_SIZE = 256 * 1024; // 256 KB matches Worker STUDIO_CHUNK_SIZE

  function downsampleToInt16(float32Buffer, inputSampleRate, outputSampleRate) {
    if (outputSampleRate === inputSampleRate) {
      const out = new Int16Array(float32Buffer.length);
      for (let i = 0; i < float32Buffer.length; i++) {
        const s = Math.max(-1, Math.min(1, float32Buffer[i]));
        out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      return out;
    }
    const ratio = inputSampleRate / outputSampleRate;
    const newLength = Math.max(1, Math.round(float32Buffer.length / ratio));
    const result = new Int16Array(newLength);
    let offsetResult = 0;
    let offsetBuffer = 0;
    while (offsetResult < result.length) {
      const nextOffsetBuffer = Math.min(
        float32Buffer.length,
        Math.round((offsetResult + 1) * ratio),
      );
      let accum = 0;
      let count = 0;
      for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
        accum += float32Buffer[i];
        count++;
      }
      const sample = count > 0 ? Math.max(-1, Math.min(1, accum / count)) : 0;
      result[offsetResult] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      offsetResult++;
      offsetBuffer = nextOffsetBuffer;
    }
    return result;
  }

  function unlockAudioContext(audioCtx) {
    if (!audioCtx) return;
    try {
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      const silentBuf = audioCtx.createBuffer(1, 1, 22050);
      const src = audioCtx.createBufferSource();
      src.buffer = silentBuf;
      src.connect(audioCtx.destination);
      src.start(0);
    } catch {
      // ignore unlock errors
    }
  }

  function makeWsUrl(role) {
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${proto}//${window.location.host}/api/studio/ws?role=${encodeURIComponent(role)}`;
  }

  function encodeWavBlob(int16Samples, sampleRate) {
    const dataLength = int16Samples.length * 2;
    const buffer = new ArrayBuffer(44 + dataLength);
    const view = new DataView(buffer);

    function writeStr(offset, str) {
      for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    }

    writeStr(0, "RIFF");
    view.setUint32(4, 36 + dataLength, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, dataLength, true);

    let offset = 44;
    for (let i = 0; i < int16Samples.length; i++) {
      view.setInt16(offset, int16Samples[i], true);
      offset += 2;
    }
    return new Blob([buffer], { type: "audio/wav" });
  }

  const MIC_WORKLET_CODE = `
    class Rf80MicProcessor extends AudioWorkletProcessor {
      process(inputs, outputs) {
        const input = inputs[0] && inputs[0][0];
        if (input && input.length > 0) {
          const out = outputs[0] && outputs[0][0];
          if (out) {
            for (let i = 0; i < input.length; i++) out[i] = input[i];
          }
          const copy = new Float32Array(input.length);
          copy.set(input);
          this.port.postMessage(copy, [copy.buffer]);
        }
        return true;
      }
    }
    registerProcessor("rf80-mic-processor", Rf80MicProcessor);
  `;

  // Listener-side WebSocket + Dual-Engine (Web Audio + HTML <audio> WAV fallback) voice receiver
  class StudioListenerClient {
    constructor(callbacks) {
      this.callbacks = callbacks || {};
      this.ws = null;
      this.audioCtx = null;
      this.voiceGain = null;
      this.compressor = null;
      this.volume = 1.0;
      this.muted = false;
      this.nextPlayTime = 0;
      this.pingInterval = null;
      this.reconnectTimeout = null;
      this.active = false;
      this.micLive = false;
      this.duckLevel = 0.18;
      this.framesReceived = 0;
      this.fallbackChunks = [];
      this.fallbackSamples = 0;
      this.fallbackUrls = [];
      this.fallbackAudio = new Audio();
      this.fallbackAudio.preload = "auto";
      this.fallbackPlaying = false;
      this.unlockBound = () => this.ensureAudioContext();
    }

    ensureAudioContext() {
      if (!this.audioCtx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.audioCtx = new AudioCtx();
          // Broadcast voice chain: soft compressor + 2.4x voice boost for clear FM speech
          this.compressor = this.audioCtx.createDynamicsCompressor();
          this.compressor.threshold.value = -24;
          this.compressor.knee.value = 18;
          this.compressor.ratio.value = 6;
          this.compressor.attack.value = 0.005;
          this.compressor.release.value = 0.15;

          this.voiceGain = this.audioCtx.createGain();
          this.updateGain();

          this.voiceGain.connect(this.compressor);
          this.compressor.connect(this.audioCtx.destination);
        }
      }
      if (this.audioCtx && this.audioCtx.state !== "running") {
        unlockAudioContext(this.audioCtx);
      }
    }

    setVolume(vol, muted) {
      this.volume = typeof vol === "number" ? Math.max(0, Math.min(1, vol)) : 1.0;
      this.muted = Boolean(muted);
      this.updateGain();
    }

    updateGain() {
      if (this.voiceGain) {
        this.voiceGain.gain.value = this.muted ? 0 : this.volume * 2.4;
      }
      if (this.fallbackAudio) {
        this.fallbackAudio.volume = this.muted ? 0 : this.volume;
      }
    }

    connect() {
      this.active = true;
      this.framesReceived = 0;
      this.ensureAudioContext();
      window.addEventListener("pointerdown", this.unlockBound, { passive: true });
      window.addEventListener("touchstart", this.unlockBound, { passive: true });
      window.addEventListener("click", this.unlockBound, { passive: true });
      this.openSocket();
    }

    openSocket() {
      if (!this.active) return;
      this.cleanupSocket();

      const ws = new WebSocket(makeWsUrl("listener"));
      ws.binaryType = "arraybuffer";
      this.ws = ws;

      ws.addEventListener("open", () => {
        clearInterval(this.pingInterval);
        this.pingInterval = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send("ping");
          }
        }, 25000);
      });

      ws.addEventListener("message", (event) => {
        if (event.data instanceof ArrayBuffer) {
          this.playPcmChunk(event.data);
          return;
        }
        if (typeof Blob !== "undefined" && event.data instanceof Blob) {
          event.data.arrayBuffer().then((buf) => this.playPcmChunk(buf)).catch(() => {});
          return;
        }
        if (event.data === "pong") return;

        let msg = null;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (!msg || !msg.type) return;

        if (msg.type === "studio_state" && msg.state) {
          this.micLive = Boolean(msg.state.micLive);
          this.duckLevel = typeof msg.state.duckLevel === "number" ? msg.state.duckLevel : 0.18;
          if (this.callbacks.onStudioState) this.callbacks.onStudioState(msg.state);
        } else if (msg.type === "mic_start") {
          this.micLive = true;
          this.framesReceived = 0;
          this.duckLevel = typeof msg.duckLevel === "number" ? msg.duckLevel : 0.18;
          this.nextPlayTime = 0;
          this.clearFallbackQueue();
          this.ensureAudioContext();
          if (this.callbacks.onMicChange) {
            this.callbacks.onMicChange(true, msg.hostName || "Locutor", this.duckLevel);
          }
        } else if (msg.type === "mic_stop") {
          this.micLive = false;
          this.nextPlayTime = 0;
          this.clearFallbackQueue();
          if (this.callbacks.onMicChange) {
            this.callbacks.onMicChange(false, "", this.duckLevel);
          }
        } else if (msg.type === "duck_level") {
          this.duckLevel = typeof msg.duckLevel === "number" ? msg.duckLevel : 0.18;
          if (this.micLive && this.callbacks.onDuckChange) {
            this.callbacks.onDuckChange(this.duckLevel);
          }
        } else if (msg.type === "listeners_count") {
          if (this.callbacks.onListenersCount) {
            this.callbacks.onListenersCount(msg.listenersCount || 0);
          }
        } else if (msg.type === "jingle_play") {
          if (this.callbacks.onJinglePlay) {
            this.callbacks.onJinglePlay(msg);
          }
        }
      });

      ws.addEventListener("close", () => {
        clearInterval(this.pingInterval);
        if (this.active) {
          clearTimeout(this.reconnectTimeout);
          this.reconnectTimeout = setTimeout(() => this.openSocket(), 2500);
        }
      });
    }

    clearFallbackQueue() {
      this.fallbackChunks = [];
      this.fallbackSamples = 0;
      for (const u of this.fallbackUrls) {
        try { URL.revokeObjectURL(u); } catch {}
      }
      this.fallbackUrls = [];
      this.fallbackPlaying = false;
      try {
        this.fallbackAudio.pause();
        this.fallbackAudio.removeAttribute("src");
      } catch {
        // ignore
      }
    }

    drainFallbackAudio() {
      if (this.fallbackPlaying || this.fallbackUrls.length === 0) return;
      const nextUrl = this.fallbackUrls.shift();
      this.fallbackPlaying = true;
      this.fallbackAudio.volume = this.muted ? 0 : this.volume;
      this.fallbackAudio.src = nextUrl;
      const done = () => {
        try { URL.revokeObjectURL(nextUrl); } catch {}
        this.fallbackPlaying = false;
        this.drainFallbackAudio();
      };
      this.fallbackAudio.onended = done;
      this.fallbackAudio.onerror = done;
      this.fallbackAudio.play().catch(done);
    }

    queueFallbackWav(int16) {
      // Boost Int16 samples slightly for HTML <audio> fallback
      const boosted = new Int16Array(int16.length);
      for (let i = 0; i < int16.length; i++) {
        const v = Math.round(int16[i] * 1.8);
        boosted[i] = Math.max(-32768, Math.min(32767, v));
      }
      this.fallbackChunks.push(boosted);
      this.fallbackSamples += boosted.length;
      // Flush every ~550ms (8800 samples @ 16kHz) so playback is smooth
      if (this.fallbackSamples >= 8800) {
        const merged = new Int16Array(this.fallbackSamples);
        let offset = 0;
        for (const c of this.fallbackChunks) {
          merged.set(c, offset);
          offset += c.length;
        }
        this.fallbackChunks = [];
        this.fallbackSamples = 0;
        const blob = encodeWavBlob(merged, TARGET_SAMPLE_RATE);
        const url = URL.createObjectURL(blob);
        if (this.fallbackUrls.length > 4) {
          const old = this.fallbackUrls.shift();
          try { URL.revokeObjectURL(old); } catch {}
        }
        this.fallbackUrls.push(url);
        this.drainFallbackAudio();
      }
    }

    playPcmChunk(arrayBuffer) {
      this.ensureAudioContext();
      const validBytes = arrayBuffer.byteLength - (arrayBuffer.byteLength % 2);
      if (validBytes < 2) return;

      this.framesReceived++;
      const int16 = new Int16Array(arrayBuffer, 0, validBytes / 2);

      if (this.callbacks.onVoiceActivity && (this.framesReceived === 1 || this.framesReceived % 10 === 0)) {
        this.callbacks.onVoiceActivity({
          framesReceived: this.framesReceived,
          audioState: this.audioCtx ? this.audioCtx.state : "none",
        });
      }

      // If Web AudioContext is running, use ultra-low-latency Web Audio buffer scheduling
      if (this.audioCtx && this.audioCtx.state === "running") {
        const float32 = new Float32Array(int16.length);
        for (let i = 0; i < int16.length; i++) {
          float32[i] = int16[i] / 32768;
        }

        const audioBuffer = this.audioCtx.createBuffer(1, float32.length, TARGET_SAMPLE_RATE);
        audioBuffer.getChannelData(0).set(float32);

        const source = this.audioCtx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(this.voiceGain || this.audioCtx.destination);

        const now = this.audioCtx.currentTime;
        if (this.nextPlayTime < now + 0.02 || this.nextPlayTime > now + 1.0) {
          this.nextPlayTime = now + 0.14;
        }
        source.start(this.nextPlayTime);
        this.nextPlayTime += audioBuffer.duration;
        return;
      }

      // Otherwise fall back to WAV Blob over HTML <audio> so mobile browsers still hear the voice!
      this.queueFallbackWav(int16);
    }

    cleanupSocket() {
      clearInterval(this.pingInterval);
      clearTimeout(this.reconnectTimeout);
      if (this.ws) {
        try {
          this.ws.close();
        } catch {
          // ignore
        }
        this.ws = null;
      }
    }

    disconnect() {
      this.active = false;
      this.micLive = false;
      this.nextPlayTime = 0;
      this.framesReceived = 0;
      this.clearFallbackQueue();
      window.removeEventListener("pointerdown", this.unlockBound);
      window.removeEventListener("touchstart", this.unlockBound);
      window.removeEventListener("click", this.unlockBound);
      this.cleanupSocket();
    }
  }

  // Broadcast FM Studio Voice Processor Chain (Shure SM7B / FM console emulation)
  function createStudioVoiceChain(audioCtx, enabled = true) {
    const input = audioCtx.createGain();
    const output = audioCtx.createGain();

    // 1. High-pass rumble / pop filter (85 Hz)
    const highpass = audioCtx.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = 85;
    highpass.Q.value = 0.7;

    // 2. Warm announcer chest bass (165 Hz)
    const lowShelf = audioCtx.createBiquadFilter();
    lowShelf.type = "lowshelf";
    lowShelf.frequency.value = 165;

    // 3. Boxy room-mud cut (420 Hz)
    const midCut = audioCtx.createBiquadFilter();
    midCut.type = "peaking";
    midCut.frequency.value = 420;
    midCut.Q.value = 1.2;

    // 4. Broadcast presence & intelligibility boost (3.2 kHz)
    const presence = audioCtx.createBiquadFilter();
    presence.type = "peaking";
    presence.frequency.value = 3200;
    presence.Q.value = 1.0;

    // 5. Gentle top-end sibilance tamer (6.8 kHz)
    const lowpass = audioCtx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.value = 6800;
    lowpass.Q.value = 0.6;

    // 6. Broadcast vocal compressor
    const compressor = audioCtx.createDynamicsCompressor();
    compressor.threshold.value = -24;
    compressor.knee.value = 12;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.14;

    // 7. Subtle treated studio-booth warmth (short 0.16s damped impulse)
    const dryGain = audioCtx.createGain();
    const wetGain = audioCtx.createGain();
    let convolver = null;
    try {
      const irLen = Math.floor(audioCtx.sampleRate * 0.16);
      const irBuf = audioCtx.createBuffer(1, irLen, audioCtx.sampleRate);
      const irData = irBuf.getChannelData(0);
      let lp = 0;
      for (let i = 0; i < irLen; i++) {
        const decay = Math.pow(1 - i / irLen, 3.2);
        const white = (Math.random() * 2 - 1) * decay;
        lp = lp * 0.68 + white * 0.32; // warm damped studio reflections
        irData[i] = lp;
      }
      convolver = audioCtx.createConvolver();
      convolver.buffer = irBuf;
    } catch {
      convolver = null;
    }

    const makeupGain = audioCtx.createGain();

    // Wire series EQ -> compressor -> parallel dry/booth -> makeup -> output
    input.connect(highpass);
    highpass.connect(lowShelf);
    lowShelf.connect(midCut);
    midCut.connect(presence);
    presence.connect(lowpass);
    lowpass.connect(compressor);

    compressor.connect(dryGain);
    dryGain.connect(makeupGain);

    if (convolver) {
      compressor.connect(convolver);
      convolver.connect(wetGain);
      wetGain.connect(makeupGain);
    }
    makeupGain.connect(output);

    const setEnabled = (isOn) => {
      const active = Boolean(isOn);
      highpass.frequency.value = active ? 85 : 20;
      lowShelf.gain.value = active ? 4.5 : 0;
      midCut.gain.value = active ? -2.5 : 0;
      presence.gain.value = active ? 4.2 : 0;
      lowpass.frequency.value = active ? 6800 : 18000;
      compressor.ratio.value = active ? 6 : 1.5;
      compressor.threshold.value = active ? -24 : -10;
      dryGain.gain.value = active ? 0.96 : 1.0;
      wetGain.gain.value = active ? 0.09 : 0;
      makeupGain.gain.value = active ? 1.32 : 1.0;
    };

    setEnabled(enabled);

    const disconnect = () => {
      for (const n of [input, highpass, lowShelf, midCut, presence, lowpass, compressor, dryGain, wetGain, convolver, makeupGain, output]) {
        if (n) {
          try { n.disconnect(); } catch {}
        }
      }
    };

    return { input, output, setEnabled, disconnect };
  }

  // Admin-side live microphone broadcaster (AudioWorklet-first + ScriptProcessor fallback)
  class StudioHostBroadcaster {
    constructor(callbacks) {
      this.callbacks = callbacks || {};
      this.ws = null;
      this.mediaStream = null;
      this.audioCtx = null;
      this.sourceNode = null;
      this.voiceChain = null;
      this.workletNode = null;
      this.workletUrl = null;
      this.processorNode = null;
      this.monitorGain = null;
      this.pingInterval = null;
      this.resumeWatchdog = null;
      this.isLive = false;
      this.duckLevel = 0.18;
      this.monitorEnabled = false;
      this.studioFxEnabled = true;
      this.pcmQueue = [];
      this.queuedSamples = 0;
      this.packetsSent = 0;
      this.serverAcks = 0;
      this.deliveredListeners = 0;
      this.engineName = "AudioWorklet";
    }

    handleCapturedFloat32(input, sampleRate) {
      if (!this.isLive || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;

      // Apply gentle broadcast voice preamp (1.8x) with soft limiter so phone/notebook mics sound loud and clear
      const boosted = new Float32Array(input.length);
      let sumSq = 0;
      for (let i = 0; i < input.length; i++) {
        const raw = input[i];
        sumSq += raw * raw;
        boosted[i] = Math.tanh(raw * 1.8);
      }

      const rms = Math.sqrt(sumSq / input.length);
      const level = Math.min(100, Math.round(rms * 420));
      if (this.callbacks.onMicLevel) {
        this.callbacks.onMicLevel(level);
      }

      const pcm16 = downsampleToInt16(boosted, sampleRate, TARGET_SAMPLE_RATE);
      this.pcmQueue.push(pcm16);
      this.queuedSamples += pcm16.length;

      // Flush ~200ms frames (3200 samples @ 16kHz = 6.4 KB)
      if (this.queuedSamples >= 3200) {
        const merged = new Int16Array(this.queuedSamples);
        let offset = 0;
        for (const part of this.pcmQueue) {
          merged.set(part, offset);
          offset += part.length;
        }
        this.pcmQueue = [];
        this.queuedSamples = 0;
        try {
          this.ws.send(merged.buffer);
          this.packetsSent++;
          if (this.callbacks.onPacketsSent) {
            this.callbacks.onPacketsSent(this.packetsSent, {
              serverAcks: this.serverAcks,
              deliveredListeners: this.deliveredListeners,
              audioState: this.audioCtx ? this.audioCtx.state : "unknown",
              engine: this.engineName,
            });
          }
        } catch {
          // ignore transient send error
        }
      }
    }

    async start({ hostName, duckLevel, monitorEnabled, studioFxEnabled }) {
      if (this.isLive) return;
      this.duckLevel = typeof duckLevel === "number" ? duckLevel : 0.18;
      this.monitorEnabled = Boolean(monitorEnabled);
      this.studioFxEnabled = studioFxEnabled !== false;
      this.packetsSent = 0;
      this.serverAcks = 0;
      this.deliveredListeners = 0;

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("Seu navegador não suporta acesso ao microfone neste ambiente.");
      }

      // IMPORTANT: Create and unlock AudioContext SYNCHRONOUSLY inside user click gesture!
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const audioCtx = new AudioCtx();
      this.audioCtx = audioCtx;
      unlockAudioContext(audioCtx);

      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
      } catch (firstErr) {
        // Fallback to simplest possible audio constraint on picky Android/USB mics
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        } catch {
          this.stop();
          throw firstErr;
        }
      }
      this.mediaStream = stream;

      const ws = new WebSocket(makeWsUrl("host"));
      ws.binaryType = "arraybuffer";
      this.ws = ws;

      try {
        await new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error("Tempo esgotado ao conectar no estúdio.")), 8000);
          ws.addEventListener("open", () => {
            clearTimeout(timeout);
            resolve();
          });
          ws.addEventListener("error", () => {
            clearTimeout(timeout);
            reject(new Error("Não foi possível conectar ao servidor de transmissão ao vivo."));
          });
        });
      } catch (err) {
        this.stop();
        throw err;
      }

      ws.addEventListener("message", (event) => {
        if (typeof event.data !== "string" || event.data === "pong") return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "listeners_count" && this.callbacks.onListenersCount) {
            this.callbacks.onListenersCount(msg.listenersCount || 0);
          } else if (msg.type === "studio_state" && msg.state && this.callbacks.onListenersCount) {
            this.callbacks.onListenersCount(msg.state.listenersCount || 0);
          } else if (msg.type === "voice_ack") {
            this.serverAcks++;
            this.deliveredListeners = msg.delivered || 0;
            if (this.callbacks.onPacketsSent && (this.serverAcks === 1 || this.serverAcks % 5 === 0)) {
              this.callbacks.onPacketsSent(this.packetsSent, {
                serverAcks: this.serverAcks,
                deliveredListeners: this.deliveredListeners,
                audioState: this.audioCtx ? this.audioCtx.state : "unknown",
                engine: this.engineName,
              });
            }
          }
        } catch {
          // ignore
        }
      });

      ws.addEventListener("close", () => {
        if (this.isLive) {
          this.stop();
        }
      });

      // NEVER block indefinitely on await audioCtx.resume()! Race with a 350ms timeout.
      if (audioCtx.state !== "running") {
        await Promise.race([
          audioCtx.resume().catch(() => {}),
          new Promise((r) => setTimeout(r, 350)),
        ]);
      }

      const source = audioCtx.createMediaStreamSource(stream);
      const voiceChain = createStudioVoiceChain(audioCtx, this.studioFxEnabled);
      const monitorGain = audioCtx.createGain();
      monitorGain.gain.value = this.monitorEnabled ? 0.8 : 0.00001;

      source.connect(voiceChain.input);

      this.sourceNode = source;
      this.voiceChain = voiceChain;
      this.monitorGain = monitorGain;
      this.pcmQueue = [];
      this.queuedSamples = 0;

      // Try modern AudioWorkletNode first (reliable on Chrome & Android WebView), fallback to ScriptProcessorNode
      let workletReady = false;
      if (audioCtx.audioWorklet && typeof AudioWorkletNode !== "undefined") {
        try {
          const blob = new Blob([MIC_WORKLET_CODE], { type: "application/javascript" });
          const workletUrl = URL.createObjectURL(blob);
          this.workletUrl = workletUrl;
          await audioCtx.audioWorklet.addModule(workletUrl);
          const workletNode = new AudioWorkletNode(audioCtx, "rf80-mic-processor", {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            outputChannelCount: [1],
          });
          workletNode.port.onmessage = (ev) => {
            if (ev.data && ev.data.length) {
              this.handleCapturedFloat32(ev.data, audioCtx.sampleRate);
            }
          };
          voiceChain.output.connect(workletNode);
          workletNode.connect(monitorGain);
          monitorGain.connect(audioCtx.destination);
          this.workletNode = workletNode;
          this.engineName = "AudioWorklet";
          workletReady = true;
        } catch {
          workletReady = false;
        }
      }

      if (!workletReady) {
        const processor = audioCtx.createScriptProcessor(4096, 1, 1);
        this.processorNode = processor;
        this.engineName = "ScriptProcessor";
        processor.onaudioprocess = (event) => {
          const input = event.inputBuffer.getChannelData(0);
          const output = event.outputBuffer.getChannelData(0);
          for (let i = 0; i < input.length; i++) output[i] = input[i];
          this.handleCapturedFloat32(input, audioCtx.sampleRate);
        };
        voiceChain.output.connect(processor);
        processor.connect(monitorGain);
        monitorGain.connect(audioCtx.destination);
      }

      // Mark live and announce mic_start ONLY AFTER the capture graph is wired!
      this.isLive = true;
      ws.send(
        JSON.stringify({
          type: "mic_start",
          hostName: hostName || "Locutor",
          duckLevel: this.duckLevel,
        }),
      );

      this.pingInterval = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send("ping");
        }
      }, 20000);

      // Watchdog: keep trying to resume AudioContext if mobile OS suspended it during permission prompt
      this.resumeWatchdog = setInterval(() => {
        if (this.audioCtx && this.audioCtx.state !== "running") {
          this.audioCtx.resume().catch(() => {});
        }
      }, 700);

      if (this.callbacks.onStateChange) this.callbacks.onStateChange(true);
    }

    setStudioFxEnabled(enabled) {
      this.studioFxEnabled = Boolean(enabled);
      if (this.voiceChain) {
        this.voiceChain.setEnabled(this.studioFxEnabled);
      }
    }

    setMonitorEnabled(enabled) {
      this.monitorEnabled = Boolean(enabled);
      if (this.monitorGain) {
        this.monitorGain.gain.value = this.monitorEnabled ? 0.8 : 0.00001;
      }
    }

    setDuckLevel(duckLevel) {
      this.duckLevel = duckLevel;
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: "duck_level", duckLevel }));
      }
    }

    stop() {
      const wasLive = this.isLive;
      this.isLive = false;
      clearInterval(this.pingInterval);
      clearInterval(this.resumeWatchdog);

      if (this.ws) {
        try {
          if (this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({ type: "mic_stop" }));
          }
          this.ws.close();
        } catch {
          // ignore
        }
        this.ws = null;
      }

      if (this.workletNode) {
        try {
          this.workletNode.port.onmessage = null;
          this.workletNode.disconnect();
        } catch {
          // ignore
        }
        this.workletNode = null;
      }
      if (this.workletUrl) {
        try { URL.revokeObjectURL(this.workletUrl); } catch {}
        this.workletUrl = null;
      }
      if (this.processorNode) {
        try {
          this.processorNode.disconnect();
        } catch {
          // ignore
        }
        this.processorNode = null;
      }
      if (this.voiceChain) {
        try {
          this.voiceChain.disconnect();
        } catch {
          // ignore
        }
        this.voiceChain = null;
      }
      if (this.sourceNode) {
        try {
          this.sourceNode.disconnect();
        } catch {
          // ignore
        }
        this.sourceNode = null;
      }
      if (this.monitorGain) {
        try {
          this.monitorGain.disconnect();
        } catch {
          // ignore
        }
        this.monitorGain = null;
      }
      if (this.audioCtx) {
        try {
          this.audioCtx.close();
        } catch {
          // ignore
        }
        this.audioCtx = null;
      }
      if (this.mediaStream) {
        for (const track of this.mediaStream.getTracks()) {
          track.stop();
        }
        this.mediaStream = null;
      }

      if (this.callbacks.onMicLevel) this.callbacks.onMicLevel(0);
      if (wasLive && this.callbacks.onStateChange) this.callbacks.onStateChange(false);
    }
  }

  function parseFilenameMeta(filename) {
    const clean = filename.replace(/\.[^.]+$/, "").replace(/_/g, " ").trim();
    const parts = clean.split(/\s+[-–—]\s+/);
    if (parts.length >= 2) {
      return {
        artist: parts[0].trim().slice(0, 60) || "Anos 80",
        title: parts.slice(1).join(" - ").trim().slice(0, 80) || clean.slice(0, 80),
      };
    }
    return {
      artist: "Acervo da Rádio",
      title: clean.slice(0, 80) || "Música sem título",
    };
  }

  function detectAudioDuration(file) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const probe = new Audio();
      const done = (val) => {
        URL.revokeObjectURL(url);
        resolve(val);
      };
      const timer = setTimeout(() => done(180), 5000);
      probe.preload = "metadata";
      probe.onloadedmetadata = () => {
        clearTimeout(timer);
        const dur = Number.isFinite(probe.duration) && probe.duration >= 2 ? probe.duration : 180;
        done(Math.round(dur));
      };
      probe.onerror = () => {
        clearTimeout(timer);
        done(180);
      };
      probe.src = url;
    });
  }

  function inferAudioMimeType(file) {
    const raw = (file.type || "").trim().toLowerCase();
    if (raw && raw.startsWith("audio/")) return raw;
    const ext = (file.name || "").split(".").pop()?.toLowerCase() || "";
    const byExt = {
      mp3: "audio/mpeg",
      m4a: "audio/mp4",
      aac: "audio/aac",
      ogg: "audio/ogg",
      opus: "audio/ogg",
      wav: "audio/wav",
      flac: "audio/flac",
      webm: "audio/webm",
      wma: "audio/x-ms-wma",
    };
    return byExt[ext] || (raw === "video/mp4" ? "audio/mp4" : "audio/mpeg");
  }

  async function fetchWithRetry(url, options, maxRetries = 4, onRetry) {
    let lastError = null;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000);
      try {
        const res = await fetch(url, { ...options, signal: controller.signal });
        clearTimeout(timeoutId);
        // Retry on transient server/rate-limit errors; return immediately on 2xx or permanent 4xx (e.g. 400/409)
        if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429)) {
          return res;
        }
        const errBody = await res.json().catch(() => ({}));
        lastError = new Error(errBody.error || `Servidor ocupado (HTTP ${res.status}).`);
        if (attempt === maxRetries) {
          throw lastError;
        }
      } catch (err) {
        clearTimeout(timeoutId);
        lastError =
          err && err.name === "AbortError"
            ? new Error("Conexão lenta ao enviar parte da música (tempo esgotado).")
            : err;
        if (attempt === maxRetries) {
          throw lastError;
        }
      }
      const delayMs = [700, 1500, 3000, 5000][attempt] || 5000;
      if (onRetry) onRetry(attempt + 1, maxRetries);
      await new Promise((r) => setTimeout(r, delayMs));
    }
    throw lastError || new Error("Falha de rede durante o envio.");
  }

  async function uploadTrackInChunks(file, customMeta, onProgress) {
    const inferred = parseFilenameMeta(file.name);
    const title = (customMeta?.title || inferred.title).trim();
    const artist = (customMeta?.artist || inferred.artist).trim();
    const durationSec = await detectAudioDuration(file);
    const mimeType = inferAudioMimeType(file);
    const chunkCount = Math.ceil(file.size / CHUNK_SIZE);

    const initRes = await fetchWithRetry(
      "/api/admin/studio/tracks/init",
      {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          artist,
          durationSec,
          mimeType,
          fileSize: file.size,
          chunkCount,
        }),
      },
      3,
    );

    const initData = await initRes.json().catch(() => ({}));
    if (!initRes.ok) {
      const err = new Error(initData.error || "Não foi possível iniciar o envio da música.");
      if (initRes.status === 409 || initData.duplicate) {
        err.isDuplicate = true;
      }
      throw err;
    }

    const trackId = initData.trackId;
    try {
      for (let i = 0; i < chunkCount; i++) {
        const start = i * CHUNK_SIZE;
        const end = Math.min(file.size, start + CHUNK_SIZE);
        const slice = file.slice(start, end);
        const buf = await slice.arrayBuffer();

        const chunkRes = await fetchWithRetry(
          `/api/admin/studio/tracks/${encodeURIComponent(trackId)}/chunk/${i}`,
          {
            method: "PUT",
            credentials: "same-origin",
            headers: { "Content-Type": "application/octet-stream" },
            body: buf,
          },
          4,
          (attempt, max) => {
            if (onProgress) {
              onProgress(
                Math.round((i / chunkCount) * 100),
                `${title} (reconectando ${attempt}/${max}...)`,
              );
            }
          },
        );
        if (!chunkRes.ok) {
          const err = await chunkRes.json().catch(() => ({}));
          throw new Error(err.error || `Erro ao enviar parte ${i + 1} de ${chunkCount}.`);
        }

        if (onProgress) {
          onProgress(Math.round(((i + 1) / chunkCount) * 100), title);
        }
      }

      const finRes = await fetchWithRetry(
        `/api/admin/studio/tracks/${encodeURIComponent(trackId)}/finalize`,
        {
          method: "POST",
          credentials: "same-origin",
        },
        3,
      );
      const finData = await finRes.json().catch(() => ({}));
      if (!finRes.ok) {
        throw new Error(finData.error || "Não foi possível concluir o envio da música.");
      }
      return finData.track;
    } catch (err) {
      // Clean up abandoned partial upload on the server so it never wastes shard space
      fetch(`/api/admin/studio/tracks/${encodeURIComponent(trackId)}`, {
        method: "DELETE",
        credentials: "same-origin",
      }).catch(() => {});
      throw err;
    }
  }

  class JingleMicRecorder {
    constructor(callbacks) {
      this.callbacks = callbacks || {};
      this.isRecording = false;
      this.mediaStream = null;
      this.audioCtx = null;
      this.sourceNode = null;
      this.voiceChain = null;
      this.processorNode = null;
      this.silentGain = null;
      this.chunks = [];
      this.totalSamples = 0;
      this.sampleRate = 22050;
      this.startedAt = 0;
      this.timerInterval = null;
    }

    async start(options) {
      if (this.isRecording) return;
      const studioFxEnabled = !options || options.studioFxEnabled !== false;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("Seu navegador não permite gravar pelo microfone aqui.");
      }

      // Create and unlock AudioContext synchronously inside user click gesture
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const audioCtx = new AudioCtx();
      this.audioCtx = audioCtx;
      unlockAudioContext(audioCtx);

      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
      } catch (err) {
        try { audioCtx.close(); } catch {}
        this.audioCtx = null;
        throw err;
      }
      this.mediaStream = stream;

      if (audioCtx.state !== "running") {
        await Promise.race([
          audioCtx.resume().catch(() => {}),
          new Promise((r) => setTimeout(r, 350)),
        ]);
      }

      const source = audioCtx.createMediaStreamSource(stream);
      const voiceChain = createStudioVoiceChain(audioCtx, studioFxEnabled);
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      // Non-zero gain prevents Chromium/Android WebView from optimizing out the ScriptProcessorNode
      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0.00001;

      this.sourceNode = source;
      this.voiceChain = voiceChain;
      this.processorNode = processor;
      this.silentGain = silentGain;
      this.chunks = [];
      this.totalSamples = 0;
      this.startedAt = Date.now();
      this.isRecording = true;

      processor.onaudioprocess = (event) => {
        if (!this.isRecording) return;
        const input = event.inputBuffer.getChannelData(0);
        const output = event.outputBuffer.getChannelData(0);
        const shaped = new Float32Array(input.length);
        let sumSq = 0;
        for (let i = 0; i < input.length; i++) {
          const s = Math.tanh(input[i] * 1.45);
          shaped[i] = s;
          output[i] = s;
          sumSq += s * s;
        }
        const level = Math.min(100, Math.round(Math.sqrt(sumSq / input.length) * 320));
        if (this.callbacks.onLevel) this.callbacks.onLevel(level);

        const pcm = downsampleToInt16(shaped, audioCtx.sampleRate, this.sampleRate);
        this.chunks.push(pcm);
        this.totalSamples += pcm.length;

        // Safety cap at 45 seconds (matches server jingle limit)
        if (this.totalSamples >= this.sampleRate * 45) {
          const result = this.stop();
          if (this.callbacks.onAutoStop) this.callbacks.onAutoStop(result);
        }
      };

      source.connect(voiceChain.input);
      voiceChain.output.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(audioCtx.destination);

      this.timerInterval = setInterval(() => {
        if (this.callbacks.onTick) {
          this.callbacks.onTick(Math.floor((Date.now() - this.startedAt) / 1000));
        }
      }, 250);
    }

    stop() {
      if (!this.isRecording) return null;
      this.isRecording = false;
      clearInterval(this.timerInterval);

      if (this.processorNode) {
        try { this.processorNode.disconnect(); } catch {}
        this.processorNode = null;
      }
      if (this.voiceChain) {
        try { this.voiceChain.disconnect(); } catch {}
        this.voiceChain = null;
      }
      if (this.sourceNode) {
        try { this.sourceNode.disconnect(); } catch {}
        this.sourceNode = null;
      }
      if (this.silentGain) {
        try { this.silentGain.disconnect(); } catch {}
        this.silentGain = null;
      }
      if (this.audioCtx) {
        try { this.audioCtx.close(); } catch {}
        this.audioCtx = null;
      }
      if (this.mediaStream) {
        for (const t of this.mediaStream.getTracks()) t.stop();
        this.mediaStream = null;
      }
      if (this.callbacks.onLevel) this.callbacks.onLevel(0);

      const merged = new Int16Array(this.totalSamples);
      let offset = 0;
      for (const c of this.chunks) {
        merged.set(c, offset);
        offset += c.length;
      }
      const durationSec = Number((this.totalSamples / this.sampleRate).toFixed(1));
      const blob = encodeWavBlob(merged, this.sampleRate);
      return { blob, durationSec };
    }
  }

  async function uploadJingleInChunks(blobOrFile, customName, knownDurationSec, onProgress) {
    const rawName = customName || (blobOrFile.name ? blobOrFile.name.replace(/\.[^.]+$/, "") : "Vinheta da Rádio");
    const name = rawName.trim().slice(0, 60) || "Vinheta da Rádio";
    const durationSec =
      typeof knownDurationSec === "number" && knownDurationSec >= 0.5
        ? knownDurationSec
        : await detectAudioDuration(blobOrFile);
    const mimeType = blobOrFile.type || "audio/wav";
    const chunkCount = Math.ceil(blobOrFile.size / CHUNK_SIZE);

    const initRes = await fetch("/api/admin/studio/jingles/init", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        durationSec,
        mimeType,
        fileSize: blobOrFile.size,
        chunkCount,
      }),
    });

    const initData = await initRes.json().catch(() => ({}));
    if (!initRes.ok) {
      throw new Error(initData.error || "Não foi possível iniciar o envio da vinheta.");
    }

    const jingleId = initData.jingleId;
    for (let i = 0; i < chunkCount; i++) {
      const start = i * CHUNK_SIZE;
      const end = Math.min(blobOrFile.size, start + CHUNK_SIZE);
      const buf = await blobOrFile.slice(start, end).arrayBuffer();

      const chunkRes = await fetch(
        `/api/admin/studio/jingles/${encodeURIComponent(jingleId)}/chunk/${i}`,
        {
          method: "PUT",
          credentials: "same-origin",
          headers: { "Content-Type": "application/octet-stream" },
          body: buf,
        },
      );
      if (!chunkRes.ok) {
        const err = await chunkRes.json().catch(() => ({}));
        throw new Error(err.error || `Erro ao enviar parte ${i + 1} da vinheta.`);
      }
      if (onProgress) onProgress(Math.round(((i + 1) / chunkCount) * 100), name);
    }

    const finRes = await fetch(`/api/admin/studio/jingles/${encodeURIComponent(jingleId)}/finalize`, {
      method: "POST",
      credentials: "same-origin",
    });
    const finData = await finRes.json().catch(() => ({}));
    if (!finRes.ok) {
      throw new Error(finData.error || "Não foi possível finalizar o envio da vinheta.");
    }
    return finData.jingle;
  }

  window.RF80Studio = {
    STUDIO_STATION_ID: "studio-live",
    StudioListenerClient,
    StudioHostBroadcaster,
    JingleMicRecorder,
    uploadTrackInChunks,
    uploadJingleInChunks,
  };
})();
