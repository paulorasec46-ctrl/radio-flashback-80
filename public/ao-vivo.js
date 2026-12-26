(() => {
  const brandTitle = document.getElementById("solo-brand-title");
  const brandSub = document.getElementById("solo-brand-sub");
  const listenersText = document.getElementById("solo-listeners-text");
  const signalPill = document.getElementById("solo-signal-pill");
  const signalLabel = document.getElementById("solo-signal-label");
  const hostBadge = document.getElementById("solo-host-badge");
  const frequencyEl = document.getElementById("solo-frequency");
  const stationNameEl = document.getElementById("solo-station-name");
  const taglineEl = document.getElementById("solo-tagline");
  const nowPlayingEl = document.getElementById("solo-now-playing");
  const voiceBanner = document.getElementById("solo-voice-banner");
  const voiceText = document.getElementById("solo-voice-text");
  const vuMeter = document.getElementById("solo-vu-meter");
  const playBtn = document.getElementById("solo-play-btn");
  const playIcon = document.getElementById("solo-play-icon");
  const pauseIcon = document.getElementById("solo-pause-icon");
  const playLabel = document.getElementById("solo-play-label");
  const muteBtn = document.getElementById("solo-mute-btn");
  const volIcon = document.getElementById("solo-vol-icon");
  const muteIcon = document.getElementById("solo-mute-icon");
  const volumeSlider = document.getElementById("solo-volume-slider");
  const sleepSelect = document.getElementById("solo-sleep-select");
  const sleepCountdown = document.getElementById("solo-sleep-countdown");
  const feedbackEl = document.getElementById("solo-feedback");
  const whatsappBtn = document.getElementById("solo-whatsapp-btn");
  const copyBtn = document.getElementById("solo-copy-btn");
  const toastEl = document.getElementById("solo-toast");

  const audio = new Audio();
  audio.preload = "none";
  const jingleAudio = new Audio();

  const state = {
    isPlaying: false,
    isLoading: false,
    volume: 0.85,
    muted: false,
    stationName: "Rádio 80 hits",
    frequency: "89.9 FM",
    hostName: "Paulo",
    duckLevel: 0.18,
    micLive: false,
    activeMicHost: "",
    activeJingleName: "",
    jingleDucked: false,
    currentTrackId: null,
    listenersCount: 0,
    jingles: [],
    jingleEveryN: 0,
    tracksSinceJingle: 0,
    autoJingleIdx: 0,
    sleepEndsAt: null,
    sleepInterval: null,
  };

  let studioListener = null;
  let jingleRestoreTimer = null;
  let toastTimer = null;

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 3200);
  }

  function showFeedback(msg) {
    if (!msg) {
      feedbackEl.classList.add("hidden");
      feedbackEl.textContent = "";
      return;
    }
    feedbackEl.textContent = msg;
    feedbackEl.classList.remove("hidden");
  }

  function setSignalState(mode, label) {
    signalPill.classList.remove("is-playing", "is-loading", "is-error");
    if (mode === "playing") signalPill.classList.add("is-playing");
    else if (mode === "loading") signalPill.classList.add("is-loading");
    else if (mode === "error") signalPill.classList.add("is-error");
    signalLabel.textContent = label;
    vuMeter.classList.toggle("active", mode === "playing");
  }

  function updatePlayBtn() {
    playIcon.classList.toggle("hidden", state.isPlaying);
    pauseIcon.classList.toggle("hidden", !state.isPlaying);
    playLabel.textContent = state.isLoading ? "Sintonizando..." : state.isPlaying ? "Pausar rádio" : "Ouvir agora";
  }

  function notifyAndroidPlayback(playing, label) {
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.onPlaybackStateChanged === "function") {
        window.AndroidBridge.onPlaybackStateChanged(Boolean(playing), String(label || state.stationName));
      }
    } catch {
      // ignore outside Android app
    }
  }

  function applyEffectiveVolume() {
    if (studioListener) {
      studioListener.setVolume(state.volume, state.muted);
    }
    if (state.muted) {
      audio.volume = 0;
      jingleAudio.volume = 0;
      return;
    }
    jingleAudio.volume = state.volume;
    const ducked = state.micLive || state.jingleDucked;
    audio.volume = ducked ? Math.max(0, Math.min(1, state.volume * state.duckLevel)) : state.volume;
  }

  function refreshBanner(audioConfirmed) {
    if (state.micLive) {
      voiceBanner.classList.remove("is-jingle");
      const suffix = audioConfirmed ? " • Áudio OK" : "";
      voiceText.textContent = `AO VIVO NO MICROFONE — ${state.activeMicHost || state.hostName} falando agora${suffix}`;
      voiceBanner.classList.remove("hidden");
    } else if (state.activeJingleName) {
      voiceBanner.classList.add("is-jingle");
      voiceText.textContent = `VINHETA NO AR — ${state.activeJingleName}`;
      voiceBanner.classList.remove("hidden");
    } else {
      voiceBanner.classList.remove("is-jingle");
      voiceBanner.classList.add("hidden");
    }
  }

  function setLiveVoiceUI(isLive, hostName, duckLevel) {
    state.micLive = Boolean(isLive);
    state.activeMicHost = isLive ? hostName || state.hostName : "";
    if (typeof duckLevel === "number") state.duckLevel = duckLevel;
    applyEffectiveVolume();
    refreshBanner(false);
    if (state.isPlaying) {
      setSignalState("playing", state.micLive ? "AO VIVO • LOCUÇÃO" : "AO VIVO • NO AR");
    }
  }

  function stopJingleOverlay() {
    clearTimeout(jingleRestoreTimer);
    jingleAudio.pause();
    jingleAudio.removeAttribute("src");
    state.jingleDucked = false;
    state.activeJingleName = "";
    applyEffectiveVolume();
    refreshBanner(false);
  }

  function playJingleOverlay(jingleMsg, onFinished) {
    if (!jingleMsg || !jingleMsg.audioUrl) {
      if (onFinished) onFinished();
      return;
    }
    clearTimeout(jingleRestoreTimer);
    state.jingleDucked = true;
    state.activeJingleName = jingleMsg.name || "Vinheta da Rádio";
    if (typeof jingleMsg.duckLevel === "number") state.duckLevel = jingleMsg.duckLevel;
    applyEffectiveVolume();
    refreshBanner(false);

    const finish = () => {
      clearTimeout(jingleRestoreTimer);
      state.jingleDucked = false;
      state.activeJingleName = "";
      applyEffectiveVolume();
      refreshBanner(false);
      if (onFinished) onFinished();
    };

    jingleAudio.onended = finish;
    jingleAudio.onerror = finish;
    jingleAudio.src = jingleMsg.audioUrl;
    jingleAudio.volume = state.muted ? 0 : state.volume;
    jingleAudio.load();
    jingleAudio.play().catch(finish);

    const maxMs = Math.max(4000, Math.min(70000, Math.round((Number(jingleMsg.durationSec) || 12) * 1000 + 3000)));
    jingleRestoreTimer = setTimeout(finish, maxMs);
  }

  function updateShareLinks() {
    const shareUrl = `${window.location.origin}/ao-vivo`;
    const msg = `Vem ouvir a ${state.stationName} (${state.frequency}) ao vivo agora! ${shareUrl}`;
    whatsappBtn.href = `https://wa.me/?text=${encodeURIComponent(msg)}`;
  }

  function updateListenersUI(count) {
    state.listenersCount = count || 0;
    listenersText.textContent =
      state.listenersCount === 1
        ? "1 ouvindo agora"
        : state.listenersCount > 1
          ? `${state.listenersCount} ouvindo agora`
          : "Ao vivo 24h";
  }

  function applyStationMeta(data) {
    if (!data || !data.config) return;
    const cfg = data.config;
    state.stationName = cfg.stationName || "Rádio 80 hits";
    state.frequency = cfg.frequency || "89.9 FM";
    state.hostName = cfg.hostName || "Paulo";
    state.jingleEveryN = cfg.jingleEveryN || 0;
    state.jingles = data.jingles || [];

    brandTitle.textContent = state.stationName;
    brandSub.textContent = `${state.frequency} • Transmissão Ao Vivo 24h`;
    frequencyEl.textContent = state.frequency;
    stationNameEl.textContent = state.stationName;
    taglineEl.textContent = cfg.tagline || "Programação própria e locução ao vivo direto do estúdio";
    hostBadge.textContent = `Locução: ${state.hostName}`;
    document.title = `${state.stationName} — Ao Vivo 24h`;
    updateShareLinks();

    if (data.live) {
      updateListenersUI(data.live.listenersCount || 0);
    }

    if (data.nowPlaying && data.nowPlaying.track && cfg.isPlaying) {
      nowPlayingEl.textContent = `Tocando agora: ${data.nowPlaying.track.title} — ${data.nowPlaying.track.artist}`;
      nowPlayingEl.classList.remove("hidden");
    } else if (data.tracks && data.tracks.length === 0) {
      nowPlayingEl.textContent = "Estúdio conectado • Aguardando programação";
      nowPlayingEl.classList.remove("hidden");
    }
  }

  async function applyPlaybackData(data, justEndedTrackId = null) {
    applyStationMeta(data);

    if (data.live) {
      setLiveVoiceUI(data.live.micLive, data.live.hostName, data.live.duckLevel);
    }

    if (!state.isPlaying && !state.isLoading) return;

    if (!data.config?.isPlaying || !data.nowPlaying) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      state.currentTrackId = null;
      state.isLoading = false;
      state.isPlaying = true;
      setSignalState("playing", data.live?.micLive ? "AO VIVO • LOCUÇÃO" : "AO VIVO • NO AR");
      updatePlayBtn();
      notifyAndroidPlayback(true, state.stationName);
      return;
    }

    let { track, offsetSec } = data.nowPlaying;

    if (justEndedTrackId && track.id === justEndedTrackId) {
      const activeList = (data.tracks || []).filter((t) => t.inRotation !== false);
      if (activeList.length > 1) {
        const curIdx = activeList.findIndex((t) => t.id === justEndedTrackId);
        if (curIdx !== -1) {
          track = activeList[(curIdx + 1) % activeList.length];
          offsetSec = 0;
        }
      }
    }

    nowPlayingEl.textContent = `Tocando agora: ${track.title} — ${track.artist}`;
    nowPlayingEl.classList.remove("hidden");

    const needsLoad = state.currentTrackId !== track.id || !audio.getAttribute("src") || audio.paused;
    if (needsLoad) {
      state.currentTrackId = track.id;
      audio.pause();
      audio.src = track.audioUrl;
      applyEffectiveVolume();

      const seekTarget = Math.max(0, Number(offsetSec) || 0);
      const metaTrackId = track.id;
      const onMeta = () => {
        if (!Number.isFinite(audio.duration) || audio.duration <= 2) return;
        if (seekTarget >= audio.duration - 2 && !justEndedTrackId) {
          notifyTrackEnded(metaTrackId, audio.duration).catch(() => {});
          return;
        }
        if (seekTarget > 1 && seekTarget < audio.duration - 2) {
          try {
            audio.currentTime = seekTarget;
          } catch {
            // ignore seek error
          }
        }
      };
      audio.addEventListener("loadedmetadata", onMeta, { once: true });
      audio.load();
      await audio.play();
    }
  }

  async function syncStudio() {
    const res = await fetch("/api/studio/state", { cache: "no-store" });
    const data = await res.json();
    await applyPlaybackData(data, null);
  }

  async function notifyTrackEnded(finishedId, actualDurationSec) {
    if (!state.isPlaying) return;
    const res = await fetch("/api/studio/track-ended", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        trackId: finishedId || "",
        actualDurationSec:
          typeof actualDurationSec === "number" && Number.isFinite(actualDurationSec)
            ? actualDurationSec
            : undefined,
      }),
    });
    const data = await res.json();
    await applyPlaybackData(data, finishedId);
  }

  function disconnectListener() {
    if (studioListener) {
      studioListener.disconnect();
      studioListener = null;
    }
    stopJingleOverlay();
    state.currentTrackId = null;
    setLiveVoiceUI(false, "", state.duckLevel);
  }

  async function startRadio() {
    showFeedback("");
    state.isLoading = true;
    state.isPlaying = false;
    setSignalState("loading", "SINTONIZANDO...");
    updatePlayBtn();

    try {
      disconnectListener();
      state.tracksSinceJingle = 0;

      if (window.RF80Studio) {
        studioListener = new window.RF80Studio.StudioListenerClient({
          onStudioState: (liveState) => {
            setLiveVoiceUI(liveState.micLive, liveState.hostName, liveState.duckLevel);
            updateListenersUI(liveState.listenersCount || 0);
            if (liveState.currentTrackId !== state.currentTrackId || !liveState.isPlaying) {
              syncStudio().catch(() => {});
            }
          },
          onMicChange: (live, hostName, duckLevel) => {
            setLiveVoiceUI(live, hostName, duckLevel);
          },
          onDuckChange: (duckLevel) => {
            state.duckLevel = duckLevel;
            applyEffectiveVolume();
          },
          onJinglePlay: (jingleMsg) => {
            playJingleOverlay(jingleMsg);
          },
          onListenersCount: (count) => {
            updateListenersUI(count);
          },
          onVoiceActivity: ({ framesReceived }) => {
            if (state.micLive && framesReceived > 0) {
              refreshBanner(true);
            }
          },
        });
        studioListener.connect();
        studioListener.setVolume(state.volume, state.muted);
      }

      await syncStudio();
    } catch (err) {
      disconnectListener();
      state.isLoading = false;
      state.isPlaying = false;
      setSignalState("error", "SINAL INDISPONÍVEL");
      updatePlayBtn();
      showFeedback(err.message || "Não foi possível conectar agora. Tente novamente.");
    }
  }

  function stopRadio(label = "EM PAUSA") {
    disconnectListener();
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    state.isPlaying = false;
    state.isLoading = false;
    setSignalState("idle", label);
    updatePlayBtn();
    notifyAndroidPlayback(false, "");
  }

  audio.addEventListener("playing", () => {
    state.isLoading = false;
    state.isPlaying = true;
    setSignalState("playing", state.micLive ? "AO VIVO • LOCUÇÃO" : "AO VIVO • NO AR");
    updatePlayBtn();
    notifyAndroidPlayback(true, state.stationName);
  });

  audio.addEventListener("waiting", () => {
    if (state.isPlaying) {
      setSignalState("loading", "CARREGANDO ÁUDIO...");
    }
  });

  audio.addEventListener("ended", () => {
    if (!state.isPlaying) return;
    const finishedId = state.currentTrackId;
    const actualDurationSec = Number.isFinite(audio.duration) && audio.duration >= 5 ? audio.duration : undefined;
    state.currentTrackId = null;
    state.tracksSinceJingle++;

    if (state.jingleEveryN > 0 && state.jingles.length > 0 && state.tracksSinceJingle >= state.jingleEveryN) {
      state.tracksSinceJingle = 0;
      const nextJingle = state.jingles[state.autoJingleIdx % state.jingles.length];
      state.autoJingleIdx++;
      playJingleOverlay(nextJingle, () => {
        if (state.isPlaying) notifyTrackEnded(finishedId, actualDurationSec).catch(() => {});
      });
      return;
    }
    notifyTrackEnded(finishedId, actualDurationSec).catch(() => {});
  });

  window.__rf80StopFromNative = () => stopRadio("PAUSADO");

  playBtn.addEventListener("click", () => {
    if (state.isPlaying || state.isLoading) {
      stopRadio("EM PAUSA");
    } else {
      startRadio();
    }
  });

  function updateMuteIcons() {
    const isMuted = state.muted || state.volume === 0;
    volIcon.classList.toggle("hidden", isMuted);
    muteIcon.classList.toggle("hidden", !isMuted);
  }

  volumeSlider.addEventListener("input", () => {
    state.volume = Number(volumeSlider.value) / 100;
    if (state.volume > 0 && state.muted) state.muted = false;
    localStorage.setItem("rf80_volume", String(volumeSlider.value));
    applyEffectiveVolume();
    updateMuteIcons();
  });

  muteBtn.addEventListener("click", () => {
    state.muted = !state.muted;
    applyEffectiveVolume();
    updateMuteIcons();
  });

  function clearSleepTimer() {
    clearInterval(state.sleepInterval);
    state.sleepEndsAt = null;
    sleepCountdown.classList.add("hidden");
    sleepCountdown.textContent = "";
  }

  sleepSelect.addEventListener("change", () => {
    clearSleepTimer();
    const mins = Number(sleepSelect.value);
    if (!mins) return;
    state.sleepEndsAt = Date.now() + mins * 60_000;
    sleepCountdown.classList.remove("hidden");
    const tick = () => {
      const rem = Math.max(0, state.sleepEndsAt - Date.now());
      if (rem <= 0) {
        clearSleepTimer();
        sleepSelect.value = "0";
        stopRadio("TIMER ENCERRADO");
        showToast("Timer encerrado. Bons sonhos!");
        return;
      }
      const m = Math.floor(rem / 60_000);
      const s = String(Math.floor((rem % 60_000) / 1000)).padStart(2, "0");
      sleepCountdown.textContent = `${m}:${s}`;
    };
    tick();
    state.sleepInterval = setInterval(tick, 1000);
    showToast(`A rádio vai desligar em ${mins} minutos.`);
  });

  copyBtn.addEventListener("click", async () => {
    const url = `${window.location.origin}/ao-vivo`;
    try {
      await navigator.clipboard.writeText(url);
      showToast("Link exclusivo da rádio copiado!");
    } catch {
      showToast(url);
    }
  });

  // Initial load of station metadata
  const savedVol = localStorage.getItem("rf80_volume");
  if (savedVol !== null) {
    volumeSlider.value = savedVol;
    state.volume = Number(savedVol) / 100;
  }
  updateMuteIcons();
  updatePlayBtn();
  fetch("/api/studio/state", { cache: "no-store" })
    .then((r) => r.json())
    .then((data) => applyStationMeta(data))
    .catch(() => {});
})();
