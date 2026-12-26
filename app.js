(() => {
  const state = {
    user: null,
    stations: [],
    favorites: new Set(),
    currentStationId: null,
    filter: "all",
    isPlaying: false,
    isLoading: false,
    volume: 0.8,
    muted: false,
    authMode: "login",
    sleepTimerEnd: null,
    sleepInterval: null,
    messages: [],
    listenersCount: 0,
  };

  // DOM references & Dual-Deck FM Broadcast Mixer
  const deckA = document.getElementById("radio-audio");
  const deckB = new Audio();
  deckB.preload = "auto";
  let activeDeck = deckA;
  let standbyDeck = deckB;
  const accountArea = document.getElementById("account-area");
  const signalIndicator = document.getElementById("signal-indicator");
  const statusText = document.getElementById("status-text");
  const scaleNeedle = document.getElementById("scale-needle");
  const currentFrequency = document.getElementById("current-frequency");
  const currentGenre = document.getElementById("current-genre");
  const currentStationName = document.getElementById("current-station-name");
  const currentStationTagline = document.getElementById("current-station-tagline");
  const vuMeter = document.getElementById("vu-meter");
  const playToggleBtn = document.getElementById("play-toggle-btn");
  const playIcon = document.getElementById("play-icon");
  const playLabel = document.getElementById("play-label");
  const prevStationBtn = document.getElementById("prev-station-btn");
  const nextStationBtn = document.getElementById("next-station-btn");
  const muteBtn = document.getElementById("mute-btn");
  const volumeSlider = document.getElementById("volume-slider");
  const favoriteCurrentBtn = document.getElementById("favorite-current-btn");
  const favoriteCurrentLabel = document.getElementById("favorite-current-label");
  const sleepTimerSelect = document.getElementById("sleep-timer-select");
  const sleepCountdown = document.getElementById("sleep-countdown");
  const playerFeedback = document.getElementById("player-feedback");
  const stationsGrid = document.getElementById("stations-grid");
  const filterAllBtn = document.getElementById("filter-all-btn");
  const filterFavBtn = document.getElementById("filter-fav-btn");
  const openCustomStationBtn = document.getElementById("open-custom-station-btn");

  const listenersSubtitle = document.getElementById("listeners-subtitle");
  const wallForm = document.getElementById("wall-form");
  const wallInput = document.getElementById("wall-input");
  const wallGuestNote = document.getElementById("wall-guest-note");
  const wallLoginLink = document.getElementById("wall-login-link");
  const messagesList = document.getElementById("messages-list");

  const authModal = document.getElementById("auth-modal");
  const closeAuthModalBtn = document.getElementById("close-auth-modal");
  const tabLogin = document.getElementById("tab-login");
  const tabRegister = document.getElementById("tab-register");
  const authForm = document.getElementById("auth-form");
  const authNameField = document.getElementById("auth-name-field");
  const authNameInput = document.getElementById("auth-name");
  const authEmailInput = document.getElementById("auth-email");
  const authPasswordInput = document.getElementById("auth-password");
  const authError = document.getElementById("auth-error");
  const authSubmitBtn = document.getElementById("auth-submit-btn");

  const customStationModal = document.getElementById("custom-station-modal");
  const closeCustomModalBtn = document.getElementById("close-custom-modal");
  const customStationForm = document.getElementById("custom-station-form");
  const customNameInput = document.getElementById("custom-name");
  const customFrequencyInput = document.getElementById("custom-frequency");
  const customTaglineInput = document.getElementById("custom-tagline");
  const customUrlInput = document.getElementById("custom-url");
  const customStationError = document.getElementById("custom-station-error");
  const toastEl = document.getElementById("toast");

  let toastTimeout = null;

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.remove("hidden");
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      toastEl.classList.add("hidden");
    }, 3000);
  }

  const FALLBACK_STATIONS = [
    {
      id: "antena1-br",
      name: "Antena 1 Flashback",
      frequency: "94.7 FM",
      genre: "Clássicos & Internacional",
      tagline: "Sucessos internacionais e nostalgia suave direto do Brasil",
      streamUrl: "https://antenaone.crossradio.com.br/stream/1;",
      origin: "Brasil",
    },
    {
      id: "80s80s-hits",
      name: "80s80s Hits",
      frequency: "88.5 FM",
      genre: "Pop & Clássicos 80",
      tagline: "Os maiores sucessos que marcaram a década de 1980",
      streamUrl: "https://streams.80s80s.de/web/mp3-192/streams.80s80s.de/",
      origin: "Alemanha",
    },
    {
      id: "80s80s-love",
      name: "80s80s Love",
      frequency: "91.3 FM",
      genre: "Românticas & Baladas",
      tagline: "Baladas lentas e trilhas apaixonantes para relaxar",
      streamUrl: "https://streams.80s80s.de/love/mp3-192/streams.80s80s.de/",
      origin: "Alemanha",
    },
    {
      id: "181-lite80s",
      name: "Lite 80s Suave",
      frequency: "96.9 FM",
      genre: "Soft Pop & Tranquila",
      tagline: "Som calmo e aconchegante dos anos 80 sem pressa",
      streamUrl: "https://listen.181fm.com/181-lite80s_128k.mp3",
      origin: "EUA",
    },
    {
      id: "80s80s-rock",
      name: "80s80s Classic Rock",
      frequency: "101.7 FM",
      genre: "Rock Anos 80",
      tagline: "Guitarras clássicas, arena rock e hinos inesquecíveis",
      streamUrl: "https://streams.80s80s.de/rock/mp3-192/streams.80s80s.de/",
      origin: "Alemanha",
    },
    {
      id: "80s80s-wave",
      name: "80s80s New Wave",
      frequency: "104.3 FM",
      genre: "New Wave & Synthpop",
      tagline: "Sintetizadores analógicos, pós-punk e eletropop vintage",
      streamUrl: "https://streams.80s80s.de/wave/mp3-192/streams.80s80s.de/",
      origin: "Alemanha",
    },
    {
      id: "80s80s-italo",
      name: "80s80s Italo Disco",
      frequency: "106.1 FM",
      genre: "Disco & Pista 80",
      tagline: "Batidas retrô dançantes das discotecas europeias",
      streamUrl: "https://streams.80s80s.de/italodisco/mp3-192/streams.80s80s.de/",
      origin: "Alemanha",
    },
    {
      id: "181-awesome80s",
      name: "Awesome 80s FM",
      frequency: "107.9 FM",
      genre: "Flashback Total",
      tagline: "Seleção contínua de pop, rock e clássicos das rádios FM",
      streamUrl: "https://listen.181fm.com/181-awesome80s_128k.mp3",
      origin: "EUA",
    },
  ];

  const LOCAL_STORE_KEY = "rf80_standalone_store_v1";
  let useLocalBackend = false;

  function readLocalStore() {
    try {
      const raw = localStorage.getItem(LOCAL_STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          users: Array.isArray(parsed.users) ? parsed.users : [],
          currentUserId: parsed.currentUserId || null,
          favoritesByUser: parsed.favoritesByUser || {},
          customByUser: parsed.customByUser || {},
          globalStations: Array.isArray(parsed.globalStations) ? parsed.globalStations : [],
          hiddenStations: Array.isArray(parsed.hiddenStations) ? parsed.hiddenStations : [],
          messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        };
      }
    } catch {
      // ignore corrupted storage
    }
    return {
      users: [],
      currentUserId: null,
      favoritesByUser: {},
      customByUser: {},
      globalStations: [],
      hiddenStations: [],
      messages: [],
    };
  }

  function writeLocalStore(store) {
    localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(store));
  }

  async function hashLocalPassword(password, salt) {
    const data = new TextEncoder().encode(`${salt}:${password}`);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  function makeLocalId() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  const LOCAL_ADMIN_EMAIL = "paulorasec46@gmail.com";

  function toLocalUserDto(u) {
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      lastStationId: u.lastStationId || null,
      createdAt: u.createdAt,
      isAdmin: (u.email || "").toLowerCase() === LOCAL_ADMIN_EMAIL,
    };
  }

  async function localApiFetch(path, options = {}) {
    const method = (options.method || "GET").toUpperCase();
    const body = options.body ? JSON.parse(options.body) : {};
    const store = readLocalStore();
    if (!Array.isArray(store.globalStations)) store.globalStations = [];
    if (!Array.isArray(store.hiddenStations)) store.hiddenStations = [];
    const currentUser = store.users.find((u) => u.id === store.currentUserId) || null;
    const isAdmin = currentUser ? toLocalUserDto(currentUser).isAdmin : false;

    if (path === "/api/auth/me" && method === "GET") {
      return { user: currentUser ? toLocalUserDto(currentUser) : null };
    }

    if (path === "/api/auth/register" && method === "POST") {
      const name = (body.name || "").trim();
      const email = (body.email || "").trim().toLowerCase();
      const password = body.password || "";

      if (name.length < 2 || name.length > 40) {
        throw new Error("Informe seu nome (entre 2 e 40 caracteres).");
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new Error("Informe um e-mail válido.");
      }
      if (password.length < 6) {
        throw new Error("A senha precisa ter pelo menos 6 caracteres.");
      }
      if (store.users.some((u) => u.email === email)) {
        throw new Error("Já existe uma conta cadastrada com este e-mail.");
      }

      const salt = makeLocalId();
      const passwordHash = await hashLocalPassword(password, salt);
      const user = {
        id: makeLocalId(),
        name,
        email,
        salt,
        passwordHash,
        lastStationId: null,
        createdAt: new Date().toISOString(),
      };
      store.users.push(user);
      store.currentUserId = user.id;
      writeLocalStore(store);
      return { user: toLocalUserDto(user) };
    }

    if (path === "/api/auth/login" && method === "POST") {
      const email = (body.email || "").trim().toLowerCase();
      const password = body.password || "";
      const user = store.users.find((u) => u.email === email);
      if (!user) {
        throw new Error("E-mail ou senha incorretos.");
      }
      const providedHash = await hashLocalPassword(password, user.salt);
      if (providedHash !== user.passwordHash) {
        throw new Error("E-mail ou senha incorretos.");
      }
      store.currentUserId = user.id;
      writeLocalStore(store);
      return { user: toLocalUserDto(user) };
    }

    if (path === "/api/auth/logout" && method === "POST") {
      store.currentUserId = null;
      writeLocalStore(store);
      return { ok: true };
    }

    if (path === "/api/stations" && method === "GET") {
      const favorites = currentUser ? store.favoritesByUser[currentUser.id] || [] : [];
      const customStations = currentUser ? store.customByUser[currentUser.id] || [] : [];
      const hiddenSet = new Set(store.hiddenStations);
      const visibleCurated = FALLBACK_STATIONS.filter((s) => !hiddenSet.has(s.id));
      return {
        stations: [...store.globalStations, ...visibleCurated, ...customStations],
        favorites,
        lastStationId: currentUser ? currentUser.lastStationId || null : null,
      };
    }

    if (path === "/api/me/last-station" && method === "PUT") {
      if (!currentUser) throw new Error("Faça login para salvar sua estação.");
      currentUser.lastStationId = body.stationId || null;
      writeLocalStore(store);
      return { ok: true, lastStationId: currentUser.lastStationId };
    }

    if (path === "/api/favorites/toggle" && method === "POST") {
      if (!currentUser) throw new Error("Entre na sua conta para salvar favoritas.");
      const stationId = (body.stationId || "").trim();
      const list = new Set(store.favoritesByUser[currentUser.id] || []);
      let favorited = false;
      if (list.has(stationId)) {
        list.delete(stationId);
      } else {
        list.add(stationId);
        favorited = true;
      }
      store.favoritesByUser[currentUser.id] = Array.from(list);
      writeLocalStore(store);
      return { favorited, favorites: store.favoritesByUser[currentUser.id] };
    }

    if (path === "/api/stations/custom" && method === "POST") {
      if (!currentUser) throw new Error("Entre na sua conta para adicionar uma estação.");
      const name = (body.name || "").trim();
      const streamUrl = (body.streamUrl || "").trim();
      if (name.length < 2 || name.length > 48) {
        throw new Error("O nome da rádio precisa ter entre 2 e 48 caracteres.");
      }
      if (!/^https?:\/\//i.test(streamUrl)) {
        throw new Error("Informe um link de streaming válido começando com https:// ou http://.");
      }
      const station = {
        id: `custom-${makeLocalId()}`,
        name,
        tagline: (body.tagline || "Estação adicionada pelo ouvinte").trim().slice(0, 90),
        frequency: (body.frequency || "WEB FM").trim().slice(0, 12) || "WEB FM",
        genre: "Minha Estação",
        streamUrl,
        origin: "Personalizada",
        isCustom: true,
      };
      const existing = store.customByUser[currentUser.id] || [];
      store.customByUser[currentUser.id] = [station, ...existing];
      writeLocalStore(store);
      return { station };
    }

    if (path.startsWith("/api/stations/custom/") && method === "DELETE") {
      if (!currentUser) throw new Error("Não autenticado.");
      const stationId = decodeURIComponent(path.slice("/api/stations/custom/".length));
      store.customByUser[currentUser.id] = (store.customByUser[currentUser.id] || []).filter(
        (s) => s.id !== stationId,
      );
      store.favoritesByUser[currentUser.id] = (store.favoritesByUser[currentUser.id] || []).filter(
        (id) => id !== stationId,
      );
      writeLocalStore(store);
      return { ok: true };
    }

    if (path === "/api/messages" && method === "GET") {
      return {
        messages: store.messages.slice(0, 25),
        listenersCount: store.users.length,
      };
    }

    if (path === "/api/messages" && method === "POST") {
      if (!currentUser) throw new Error("Entre na sua conta para deixar um recado no mural.");
      const content = (body.content || "").trim();
      if (content.length < 2 || content.length > 220) {
        throw new Error("O recado precisa ter entre 2 e 220 caracteres.");
      }
      const message = {
        id: makeLocalId(),
        userId: currentUser.id,
        userName: currentUser.name,
        stationName: (body.stationName || "").trim().slice(0, 48),
        content,
        createdAt: new Date().toISOString(),
      };
      store.messages.unshift(message);
      writeLocalStore(store);
      return { message };
    }

    if (path.startsWith("/api/messages/") && method === "DELETE") {
      if (!currentUser) throw new Error("Não autenticado.");
      const messageId = decodeURIComponent(path.slice("/api/messages/".length));
      store.messages = store.messages.filter(
        (m) => !(m.id === messageId && (isAdmin || m.userId === currentUser.id)),
      );
      writeLocalStore(store);
      return { ok: true };
    }

    if (path === "/api/admin/overview" && method === "GET") {
      if (!isAdmin) throw new Error("Acesso restrito ao administrador da rádio.");
      const hiddenSet = new Set(store.hiddenStations);
      const curatedStations = FALLBACK_STATIONS.map((s) => ({ ...s, hidden: hiddenSet.has(s.id) }));
      return {
        stats: {
          totalUsers: store.users.length,
          totalMessages: store.messages.length,
          totalActiveStations:
            store.globalStations.length + curatedStations.filter((s) => !s.hidden).length,
        },
        users: store.users.map(toLocalUserDto),
        globalStations: store.globalStations,
        curatedStations,
        messages: store.messages.slice(0, 50),
      };
    }

    if (path === "/api/admin/stations" && method === "POST") {
      if (!isAdmin) throw new Error("Acesso restrito ao administrador da rádio.");
      const name = (body.name || "").trim();
      const streamUrl = (body.streamUrl || "").trim();
      if (name.length < 2) throw new Error("Informe um nome válido.");
      if (!/^https?:\/\//i.test(streamUrl)) throw new Error("Link de streaming inválido.");
      const station = {
        id: `global-${makeLocalId()}`,
        name,
        frequency: (body.frequency || "WEB FM").trim().slice(0, 12) || "WEB FM",
        genre: (body.genre || "Anos 80").trim().slice(0, 32) || "Anos 80",
        tagline: (body.tagline || "Estação oficial da rádio").trim().slice(0, 90),
        origin: (body.origin || "Brasil").trim().slice(0, 24) || "Brasil",
        streamUrl,
        createdAt: new Date().toISOString(),
      };
      store.globalStations.unshift(station);
      writeLocalStore(store);
      return { station };
    }

    if (path.startsWith("/api/admin/stations/") && method === "DELETE") {
      if (!isAdmin) throw new Error("Acesso restrito ao administrador da rádio.");
      const stationId = decodeURIComponent(path.slice("/api/admin/stations/".length));
      store.globalStations = store.globalStations.filter((s) => s.id !== stationId);
      writeLocalStore(store);
      return { ok: true };
    }

    if (path === "/api/admin/stations/toggle-curated" && method === "POST") {
      if (!isAdmin) throw new Error("Acesso restrito ao administrador da rádio.");
      const stationId = (body.stationId || "").trim();
      const set = new Set(store.hiddenStations);
      let hidden = false;
      if (set.has(stationId)) {
        set.delete(stationId);
      } else {
        set.add(stationId);
        hidden = true;
      }
      store.hiddenStations = Array.from(set);
      writeLocalStore(store);
      return { ok: true, hidden };
    }

    if (path.startsWith("/api/admin/users/") && method === "DELETE") {
      if (!isAdmin) throw new Error("Acesso restrito ao administrador da rádio.");
      const targetId = decodeURIComponent(path.slice("/api/admin/users/".length));
      if (targetId === currentUser.id) throw new Error("Não é possível remover sua própria conta.");
      store.users = store.users.filter((u) => u.id !== targetId);
      store.messages = store.messages.filter((m) => m.userId !== targetId);
      writeLocalStore(store);
      return { ok: true };
    }

    if (path.startsWith("/api/admin/messages/") && method === "DELETE") {
      if (!isAdmin) throw new Error("Acesso restrito ao administrador da rádio.");
      const messageId = decodeURIComponent(path.slice("/api/admin/messages/".length));
      store.messages = store.messages.filter((m) => m.id !== messageId);
      writeLocalStore(store);
      return { ok: true };
    }

    throw new Error("Rota não encontrada.");
  }

  async function detectBackend() {
    try {
      const response = await fetch("/api/health", { credentials: "same-origin" });
      if (response.ok) {
        const data = await response.json().catch(() => null);
        if (data && data.ok === true) {
          useLocalBackend = false;
          return;
        }
      }
    } catch {
      // fall back to local standalone mode
    }
    useLocalBackend = true;
  }

  async function apiFetch(path, options = {}) {
    if (useLocalBackend) {
      return localApiFetch(path, options);
    }

    const response = await fetch(path, {
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      ...options,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || "Não foi possível completar a ação.");
    }
    return data;
  }

  function getCurrentStation() {
    return state.stations.find((s) => s.id === state.currentStationId) || state.stations[0] || null;
  }

  function computeNeedlePercent(frequencyStr, index) {
    const match = String(frequencyStr || "").match(/(\d+(?:\.\d+)?)/);
    if (match) {
      const mhz = parseFloat(match[1]);
      if (mhz >= 88 && mhz <= 108) {
        return Math.min(97, Math.max(3, ((mhz - 88) / 20) * 100));
      }
    }
    const total = Math.max(1, state.stations.length - 1);
    return Math.min(95, Math.max(5, (index / total) * 90 + 5));
  }

  function setSignalState(mode, label) {
    signalIndicator.dataset.state = mode;
    statusText.textContent = label;
    vuMeter.classList.toggle("playing", mode === "playing");
  }

  function updatePlayButtonUI() {
    if (state.isLoading) {
      playLabel.textContent = "Sintonizando...";
      playToggleBtn.setAttribute("aria-label", "Pausar rádio");
      playIcon.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`;
    } else if (state.isPlaying) {
      playLabel.textContent = "Pausar";
      playToggleBtn.setAttribute("aria-label", "Pausar rádio");
      playIcon.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`;
    } else {
      playLabel.textContent = "Ouvir agora";
      playToggleBtn.setAttribute("aria-label", "Tocar rádio");
      playIcon.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>`;
    }
  }

  const isExclusiveMode =
    window.location.pathname.startsWith("/ao-vivo") ||
    new URLSearchParams(window.location.search).get("exclusivo") === "1";
  const stationsSectionEl = document.getElementById("stations-section");
  const adminQuickBar = document.getElementById("admin-quick-bar");
  const quickStudioBtn = document.getElementById("quick-studio-btn");
  const quickUploadBtn = document.getElementById("quick-upload-btn");
  const quickAdminBtn = document.getElementById("quick-admin-btn");

  if (isExclusiveMode) {
    if (stationsSectionEl) stationsSectionEl.classList.add("hidden");
    if (prevStationBtn) prevStationBtn.classList.add("hidden");
    if (nextStationBtn) nextStationBtn.classList.add("hidden");
    if (favoriteCurrentBtn) favoriteCurrentBtn.classList.add("hidden");
  }

  function renderAccountArea() {
    if (adminQuickBar) {
      adminQuickBar.classList.toggle("hidden", !(state.user && state.user.isAdmin));
    }

    if (state.user) {
      const initial = (state.user.name || "?").trim().charAt(0).toUpperCase();
      accountArea.innerHTML = "";

      if (state.user.isAdmin) {
        const adminBtn = document.createElement("button");
        adminBtn.type = "button";
        adminBtn.className = "btn btn-admin";
        adminBtn.id = "open-admin-btn";
        adminBtn.textContent = "Painel Admin";
        adminBtn.addEventListener("click", openAdminModal);
        accountArea.append(adminBtn);
      }

      const pill = document.createElement("div");
      pill.className = "user-pill";

      const avatar = document.createElement("span");
      avatar.className = "user-avatar";
      avatar.textContent = initial;

      const nameEl = document.createElement("span");
      nameEl.textContent = state.user.name;

      pill.append(avatar, nameEl);

      if (state.user.isAdmin) {
        const badge = document.createElement("span");
        badge.className = "admin-badge";
        badge.textContent = "Admin";
        pill.append(badge);
      }

      const logoutBtn = document.createElement("button");
      logoutBtn.type = "button";
      logoutBtn.className = "btn btn-ghost";
      logoutBtn.id = "logout-btn";
      logoutBtn.textContent = "Sair";
      logoutBtn.addEventListener("click", handleLogout);

      accountArea.append(pill, logoutBtn);
      wallForm.classList.remove("hidden");
      wallGuestNote.classList.add("hidden");
    } else {
      accountArea.innerHTML = "";
      const loginBtn = document.createElement("button");
      loginBtn.type = "button";
      loginBtn.className = "btn btn-secondary";
      loginBtn.id = "open-auth-btn";
      loginBtn.textContent = "Entrar / Criar conta";
      loginBtn.addEventListener("click", () => openAuthModal("login"));
      accountArea.append(loginBtn);

      wallForm.classList.add("hidden");
      wallGuestNote.classList.remove("hidden");
    }
  }

  function renderReceiver() {
    const station = getCurrentStation();
    if (!station) return;

    const index = state.stations.findIndex((s) => s.id === station.id);
    scaleNeedle.style.left = `${computeNeedlePercent(station.frequency, index)}%`;
    currentFrequency.textContent = station.frequency;
    currentGenre.textContent = `${station.genre} • ${station.origin}`;
    currentStationName.textContent = station.name;
    currentStationTagline.textContent = station.tagline;

    const isFav = state.favorites.has(station.id);
    favoriteCurrentBtn.classList.toggle("favorited", isFav);
    favoriteCurrentLabel.textContent = isFav ? "Favoritada" : "Favoritar";

    if ("mediaSession" in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: station.name,
        artist: `${station.frequency} • Rádio Flashback 80`,
        album: station.genre,
      });
    }
  }

  function renderStations() {
    const visibleStations =
      state.filter === "favorites"
        ? state.stations.filter((s) => state.favorites.has(s.id))
        : state.stations;

    stationsGrid.innerHTML = "";

    if (visibleStations.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = state.user
        ? "Você ainda não favoritou nenhuma rádio. Clique no coração em qualquer estação para guardar aqui."
        : "Entre na sua conta para salvar e acessar suas estações favoritas.";
      stationsGrid.append(empty);
      return;
    }

    for (const station of visibleStations) {
      const isActive = station.id === state.currentStationId;
      const isFav = state.favorites.has(station.id);

      const card = document.createElement("div");
      card.className = `station-card${isActive ? " active" : ""}`;
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");
      card.setAttribute("aria-pressed", String(isActive));

      const main = document.createElement("div");
      main.className = "station-card-main";

      const freq = document.createElement("div");
      freq.className = "station-freq-pill";
      freq.textContent = station.frequency;

      const info = document.createElement("div");
      info.className = "station-card-info";

      const name = document.createElement("div");
      name.className = "station-card-name";
      name.textContent = station.name;
      if (station.isStudio) {
        const tag = document.createElement("span");
        tag.className = "station-studio-tag";
        tag.textContent = "Estúdio";
        name.append(tag);
      }

      const meta = document.createElement("div");
      meta.className = "station-card-meta";
      meta.textContent = `${station.genre} • ${station.origin}`;

      info.append(name, meta);
      main.append(freq, info);

      const actions = document.createElement("div");
      actions.className = "station-card-actions";

      const favBtn = document.createElement("button");
      favBtn.type = "button";
      favBtn.className = `card-action-btn${isFav ? " favorited" : ""}`;
      favBtn.title = isFav ? "Remover dos favoritos" : "Favoritar estação";
      favBtn.setAttribute("aria-label", favBtn.title);
      favBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`;
      favBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleFavorite(station.id);
      });
      actions.append(favBtn);

      if (station.isCustom) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "card-action-btn danger";
        delBtn.title = "Remover estação personalizada";
        delBtn.setAttribute("aria-label", "Remover estação personalizada");
        delBtn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>`;
        delBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          deleteCustomStation(station.id);
        });
        actions.append(delBtn);
      }

      card.append(main, actions);

      const activate = () => selectStation(station.id, true);
      card.addEventListener("click", activate);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          activate();
        }
      });

      stationsGrid.append(card);
    }
  }

  function formatTimeAgo(iso) {
    const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diffSec < 60) return "agora";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `há ${diffMin} min`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `há ${diffHours}h`;
    return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
  }

  function renderMessages() {
    const countLabel =
      state.listenersCount === 1
        ? "1 ouvinte cadastrado"
        : `${state.listenersCount} ouvintes cadastrados`;
    listenersSubtitle.textContent = `${countLabel} • Deixe um bom dia ou uma saudação para a turma.`;

    messagesList.innerHTML = "";

    if (state.messages.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "Ainda não há recados no mural. Seja o primeiro a deixar um olá!";
      messagesList.append(empty);
      return;
    }

    for (const msg of state.messages) {
      const item = document.createElement("article");
      item.className = "message-item";

      const contentWrap = document.createElement("div");

      const meta = document.createElement("div");
      meta.className = "message-meta";

      const author = document.createElement("span");
      author.className = "message-author";
      author.textContent = msg.userName;
      meta.append(author);

      if (msg.stationName) {
        const badge = document.createElement("span");
        badge.className = "message-station";
        badge.textContent = `Ouvindo ${msg.stationName}`;
        meta.append(badge);
      }

      const time = document.createElement("span");
      time.className = "message-time";
      time.textContent = formatTimeAgo(msg.createdAt);
      meta.append(time);

      const text = document.createElement("p");
      text.className = "message-text";
      text.textContent = msg.content;

      contentWrap.append(meta, text);
      item.append(contentWrap);

      if (state.user && (state.user.id === msg.userId || state.user.isAdmin)) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "card-action-btn danger";
        delBtn.title = state.user.id === msg.userId ? "Apagar meu recado" : "Remover recado (Admin)";
        delBtn.setAttribute("aria-label", delBtn.title);
        delBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
        delBtn.addEventListener("click", () => deleteMessage(msg.id));
        item.append(delBtn);
      }

      messagesList.append(item);
    }
  }

  function showPlayerFeedback(msg) {
    if (!msg) {
      playerFeedback.classList.add("hidden");
      playerFeedback.textContent = "";
      return;
    }
    playerFeedback.textContent = msg;
    playerFeedback.classList.remove("hidden");
  }

  const brandTitleEl = document.getElementById("brand-title");
  const brandSubtitleEl = document.getElementById("brand-subtitle");
  const studioNowPlayingEl = document.getElementById("studio-now-playing");
  const liveVoiceBanner = document.getElementById("live-voice-banner");
  const liveVoiceText = document.getElementById("live-voice-text");

  let appBrandName = "Rádio Flashback 80";
  function applyAppBranding(branding) {
    if (!branding) return;
    if (branding.appName) {
      appBrandName = branding.appName;
      if (brandTitleEl) brandTitleEl.textContent = branding.appName;
      document.title = `${branding.appName} — Web Rádio`;
    }
    if (branding.appSubtitle && brandSubtitleEl) {
      brandSubtitleEl.textContent = branding.appSubtitle;
    }
  }

  const jingleAudio = new Audio();
  const CROSSFADE_SEC = 4.2; // Start 4.2s before song end for seamless zero-gap FM mix
  const PRELOAD_LEAD_SEC = 14; // Silently buffer next song 14s before transition
  const deckRampRafs = new WeakMap();

  let studioListener = null;
  let studioIsDucked = false;
  let jingleIsDucked = false;
  let studioDuckLevel = 0.18;
  let studioCurrentTrackId = null;
  let studioNextTrack = null;
  let preloadedTrackId = null;
  let crossfadeInProgress = false;
  let crossfadeRafId = null;
  let crossfadeOutgoingDeck = null;
  let studioListenerCount = 0;
  let studioJinglesCache = [];
  let studioJingleEveryN = 0;
  let tracksSinceLastJingle = 0;
  let autoJingleIndex = 0;
  let jingleRestoreTimer = null;

  function getTargetMusicVolume() {
    if (state.muted) return 0;
    const ducked = studioIsDucked || jingleIsDucked;
    return ducked ? Math.max(0, Math.min(1, state.volume * studioDuckLevel)) : state.volume;
  }

  function cancelDeckRamp(el) {
    const id = deckRampRafs.get(el);
    if (id) {
      cancelAnimationFrame(id);
      deckRampRafs.delete(el);
    }
  }

  function rampDeckVolume(el, targetVol, durationMs) {
    if (!el) return;
    cancelDeckRamp(el);
    const clampedTarget = Math.max(0, Math.min(1, targetVol));
    if (!durationMs || durationMs <= 16) {
      el.volume = clampedTarget;
      return;
    }
    const startVol = el.volume;
    const startTs = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - startTs) / durationMs);
      const eased = 0.5 - 0.5 * Math.cos(Math.PI * t);
      el.volume = Math.max(0, Math.min(1, startVol + (clampedTarget - startVol) * eased));
      if (t < 1) {
        deckRampRafs.set(el, requestAnimationFrame(step));
      } else {
        deckRampRafs.delete(el);
      }
    };
    deckRampRafs.set(el, requestAnimationFrame(step));
  }

  function cancelCrossfade() {
    if (crossfadeRafId) {
      cancelAnimationFrame(crossfadeRafId);
      crossfadeRafId = null;
    }
    if (crossfadeOutgoingDeck) {
      try {
        crossfadeOutgoingDeck.pause();
        crossfadeOutgoingDeck.removeAttribute("src");
        crossfadeOutgoingDeck.load();
      } catch {
        // ignore
      }
      crossfadeOutgoingDeck = null;
    }
    crossfadeInProgress = false;
  }

  function resetStandbyDeck() {
    preloadedTrackId = null;
    cancelDeckRamp(standbyDeck);
    try {
      standbyDeck.pause();
      standbyDeck.removeAttribute("src");
      standbyDeck.load();
    } catch {
      // ignore
    }
  }

  function applyEffectiveVolume(smoothMs = 0) {
    if (studioListener) {
      studioListener.setVolume(state.volume, state.muted);
    }
    jingleAudio.volume = state.muted ? 0 : state.volume;
    if (crossfadeInProgress) return; // Active crossfade loop dynamically tracks getTargetMusicVolume()
    const target = getTargetMusicVolume();
    if (smoothMs > 0) {
      rampDeckVolume(activeDeck, target, smoothMs);
    } else {
      cancelDeckRamp(activeDeck);
      activeDeck.volume = target;
    }
  }

  function refreshLiveBannerUI(micLive, hostName, jingleName) {
    if (micLive) {
      liveVoiceBanner.classList.remove("is-jingle");
      liveVoiceText.textContent = `AO VIVO NO MICROFONE — ${hostName || "Locutor"} falando agora`;
      liveVoiceBanner.classList.remove("hidden");
    } else if (jingleName) {
      liveVoiceBanner.classList.add("is-jingle");
      liveVoiceText.textContent = `VINHETA NO AR — ${jingleName}`;
      liveVoiceBanner.classList.remove("hidden");
    } else {
      liveVoiceBanner.classList.remove("is-jingle");
      liveVoiceBanner.classList.add("hidden");
    }
  }

  let activeMicHostName = "";
  let activeJingleName = "";

  function setLiveVoiceUI(isLive, hostName, duckLevel) {
    const wasDucked = studioIsDucked;
    studioIsDucked = Boolean(isLive);
    activeMicHostName = isLive ? hostName || "Locutor" : "";
    if (typeof duckLevel === "number") studioDuckLevel = duckLevel;
    // Broadcast console smooth fade: quick 320ms dip down, gentle 550ms rise back up
    const fadeMs = wasDucked !== studioIsDucked ? (studioIsDucked ? 320 : 550) : 0;
    applyEffectiveVolume(fadeMs);
    refreshLiveBannerUI(studioIsDucked, activeMicHostName, activeJingleName);
    const station = getCurrentStation();
    if (station && station.isStudio && state.isPlaying) {
      setSignalState("playing", studioIsDucked ? "AO VIVO • LOCUÇÃO" : "AO VIVO • ESTÚDIO");
    }
  }

  function stopJingleOverlay() {
    clearTimeout(jingleRestoreTimer);
    jingleAudio.pause();
    jingleAudio.removeAttribute("src");
    jingleIsDucked = false;
    activeJingleName = "";
    applyEffectiveVolume(400);
    refreshLiveBannerUI(studioIsDucked, activeMicHostName, "");
  }

  function playJingleOverlay(jingleMsg, onFinished) {
    if (!jingleMsg || !jingleMsg.audioUrl) {
      if (onFinished) onFinished();
      return;
    }
    clearTimeout(jingleRestoreTimer);
    jingleIsDucked = true;
    activeJingleName = jingleMsg.name || "Vinheta da Rádio";
    if (typeof jingleMsg.duckLevel === "number") studioDuckLevel = jingleMsg.duckLevel;
    applyEffectiveVolume(280);
    refreshLiveBannerUI(studioIsDucked, activeMicHostName, activeJingleName);

    const finish = () => {
      clearTimeout(jingleRestoreTimer);
      jingleIsDucked = false;
      activeJingleName = "";
      applyEffectiveVolume(520);
      refreshLiveBannerUI(studioIsDucked, activeMicHostName, "");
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

  function updateStudioNowPlayingLine(track, listenersCount) {
    if (typeof listenersCount === "number") {
      studioListenerCount = listenersCount;
    }
    const parts = [];
    if (track) {
      parts.push(`Tocando agora: ${track.title} — ${track.artist}`);
    } else {
      parts.push("Estúdio ao vivo conectado • Aguardando música ou locução");
    }
    if (studioListenerCount > 0) {
      parts.push(
        studioListenerCount === 1 ? "1 ouvindo agora" : `${studioListenerCount} ouvindo agora`,
      );
    }
    studioNowPlayingEl.textContent = parts.join(" • ");
    studioNowPlayingEl.classList.remove("hidden");
  }

  function disconnectStudioListener() {
    cancelCrossfade();
    resetStandbyDeck();
    if (studioListener) {
      studioListener.disconnect();
      studioListener = null;
    }
    stopJingleOverlay();
    studioCurrentTrackId = null;
    studioNextTrack = null;
    setLiveVoiceUI(false, "", studioDuckLevel);
    studioNowPlayingEl.classList.add("hidden");
    studioNowPlayingEl.textContent = "";
  }

  function preloadNextStudioTrack(nextTrack) {
    if (!nextTrack || !nextTrack.audioUrl || nextTrack.id === studioCurrentTrackId) return;
    if (preloadedTrackId === nextTrack.id || crossfadeInProgress) return;
    preloadedTrackId = nextTrack.id;
    try {
      standbyDeck.pause();
      standbyDeck.src = nextTrack.audioUrl;
      standbyDeck.preload = "auto";
      standbyDeck.volume = 0;
      standbyDeck.load();
    } catch {
      preloadedTrackId = null;
    }
  }

  async function crossfadeToStudioTrack(track, { seekTarget = 0, durationMs = 4000, justEndedTrackId = null } = {}) {
    const outgoing = activeDeck;
    const incoming = standbyDeck;
    const hasOutgoingAudio = Boolean(outgoing.getAttribute("src") && !outgoing.paused && outgoing.currentTime > 0.2);

    cancelCrossfade();
    cancelDeckRamp(outgoing);
    cancelDeckRamp(incoming);

    const alreadyPreloaded = preloadedTrackId === track.id && incoming.getAttribute("src");
    if (!alreadyPreloaded) {
      incoming.pause();
      incoming.src = track.audioUrl;
      incoming.preload = "auto";
    }
    preloadedTrackId = null;
    incoming.volume = 0;

    const trackIdForMeta = track.id;
    const applySeekIfNeeded = () => {
      if (!Number.isFinite(incoming.duration) || incoming.duration <= 2) return;
      if (seekTarget >= incoming.duration - 2 && !justEndedTrackId) {
        notifyStudioTrackEnded(trackIdForMeta, incoming.duration).catch(() => {});
        return;
      }
      if (seekTarget > 1 && seekTarget < incoming.duration - 2) {
        try {
          incoming.currentTime = seekTarget;
        } catch {
          // ignore seek error
        }
      }
    };

    if (seekTarget > 0) {
      if (incoming.readyState >= 1) {
        applySeekIfNeeded();
      } else {
        incoming.addEventListener("loadedmetadata", applySeekIfNeeded, { once: true });
      }
    }

    if (!alreadyPreloaded) {
      incoming.load();
    }

    // Swap decks right before play so events from incoming are treated as active
    studioCurrentTrackId = track.id;
    activeDeck = incoming;
    standbyDeck = outgoing;
    updateStudioNowPlayingLine(track, studioListenerCount);

    await incoming.play();

    if (!hasOutgoingAudio || durationMs <= 0) {
      try {
        outgoing.pause();
        outgoing.removeAttribute("src");
        outgoing.load();
      } catch {
        // ignore
      }
      // Smooth 280ms fade-in so playback starts with zero pop/click
      rampDeckVolume(incoming, getTargetMusicVolume(), 280);
      return;
    }

    // Equal-power broadcast console crossfade (cosine fade-out + sine fade-in)
    crossfadeInProgress = true;
    crossfadeOutgoingDeck = outgoing;
    const startTs = performance.now();
    const fadeStep = (now) => {
      if (!crossfadeInProgress) return;
      const t = Math.min(1, (now - startTs) / durationMs);
      const master = getTargetMusicVolume();
      const outGain = Math.cos(t * Math.PI * 0.5);
      const inGain = Math.sin(t * Math.PI * 0.5);
      try {
        outgoing.volume = Math.max(0, Math.min(1, master * outGain));
        incoming.volume = Math.max(0, Math.min(1, master * inGain));
      } catch {
        // ignore
      }
      if (t < 1 && !outgoing.ended) {
        crossfadeRafId = requestAnimationFrame(fadeStep);
      } else {
        crossfadeRafId = null;
        crossfadeInProgress = false;
        crossfadeOutgoingDeck = null;
        try {
          outgoing.pause();
          outgoing.removeAttribute("src");
          outgoing.load();
        } catch {
          // ignore
        }
        incoming.volume = getTargetMusicVolume();
      }
    };
    crossfadeRafId = requestAnimationFrame(fadeStep);
  }

  async function triggerAutoCrossfade(finishedTrackId, nextTrack, actualDurationSec) {
    if (crossfadeInProgress || !nextTrack || !state.isPlaying) return;

    tracksSinceLastJingle++;
    const shouldPlaySweeper =
      studioJingleEveryN > 0 &&
      studioJinglesCache.length > 0 &&
      tracksSinceLastJingle >= studioJingleEveryN;

    if (shouldPlaySweeper) {
      tracksSinceLastJingle = 0;
      const nextJingle = studioJinglesCache[autoJingleIndex % studioJinglesCache.length];
      autoJingleIndex++;
      // FM Sweeper: jingle plays right over the outgoing fade while incoming track starts softly underneath!
      playJingleOverlay(nextJingle);
    }

    try {
      await crossfadeToStudioTrack(nextTrack, {
        seekTarget: 0,
        durationMs: 4000,
        justEndedTrackId: finishedTrackId,
      });
    } catch {
      // Fallback to server-driven advance if play was blocked
      notifyStudioTrackEnded(finishedTrackId, actualDurationSec).catch(() => {});
      return;
    }

    // Advance server AutoDJ clock silently in background and fetch the NEXT upcoming track
    apiFetch("/api/studio/track-ended", {
      method: "POST",
      body: JSON.stringify({
        trackId: finishedTrackId || "",
        actualDurationSec:
          typeof actualDurationSec === "number" && Number.isFinite(actualDurationSec)
            ? actualDurationSec
            : undefined,
      }),
    })
      .then((data) => {
        if (data.nextTrack) studioNextTrack = data.nextTrack;
        if (data.config) studioJingleEveryN = data.config.jingleEveryN || 0;
        if (data.jingles) studioJinglesCache = data.jingles;
        if (state.user?.isAdmin && adminModal && !adminModal.classList.contains("hidden")) {
          renderStudioAdmin(data);
        }
      })
      .catch(() => {});
  }

  async function applyStudioPlaybackState(data, justEndedTrackId = null) {
    const station = getCurrentStation();
    if (!station || !station.isStudio) return;

    if (data.config) {
      applyAppBranding(data.config);
      studioJingleEveryN = data.config.jingleEveryN || 0;
    }
    studioJinglesCache = data.jingles || [];
    studioNextTrack = data.nextTrack || null;

    if (data.live) {
      setLiveVoiceUI(data.live.micLive, data.live.hostName, data.live.duckLevel);
      studioListenerCount = data.live.listenersCount || 0;
    }

    if (!data.config.isPlaying || !data.nowPlaying) {
      cancelCrossfade();
      resetStandbyDeck();
      activeDeck.pause();
      activeDeck.removeAttribute("src");
      activeDeck.load();
      studioCurrentTrackId = null;
      state.isLoading = false;
      state.isPlaying = true;
      updateStudioNowPlayingLine(null, studioListenerCount);
      setSignalState("playing", data.live?.micLive ? "AO VIVO • LOCUÇÃO" : "AO VIVO • ESTÚDIO");
      updatePlayButtonUI();
      notifyAndroidPlayback(true, station.name);
      return;
    }

    let { track, offsetSec } = data.nowPlaying;

    // Safeguard: never immediately replay the exact track that just finished if other active tracks exist
    if (justEndedTrackId && track.id === justEndedTrackId) {
      const activeList = (data.tracks || []).filter((t) => t.inRotation !== false);
      if (activeList.length > 1) {
        const curIdx = activeList.findIndex((t) => t.id === justEndedTrackId);
        if (curIdx !== -1) {
          track = activeList[(curIdx + 1) % activeList.length];
          studioNextTrack = activeList[(curIdx + 2) % activeList.length];
          offsetSec = 0;
        }
      }
    }

    updateStudioNowPlayingLine(track, studioListenerCount);

    const needsLoad = studioCurrentTrackId !== track.id || !activeDeck.getAttribute("src") || activeDeck.paused;
    if (needsLoad) {
      const isManualSwitch = Boolean(studioCurrentTrackId && studioCurrentTrackId !== track.id && !activeDeck.paused);
      await crossfadeToStudioTrack(track, {
        seekTarget: Math.max(0, Number(offsetSec) || 0),
        durationMs: isManualSwitch ? 950 : 0,
        justEndedTrackId,
      });
    }
  }

  async function syncStudioPlayback() {
    const station = getCurrentStation();
    if (!station || !station.isStudio) return;
    const data = await apiFetch("/api/studio/state");
    await applyStudioPlaybackState(data, null);
  }

  async function notifyStudioTrackEnded(finishedTrackId, actualDurationSec) {
    const station = getCurrentStation();
    if (!station || !station.isStudio || !state.isPlaying) return;
    const data = await apiFetch("/api/studio/track-ended", {
      method: "POST",
      body: JSON.stringify({
        trackId: finishedTrackId || "",
        actualDurationSec:
          typeof actualDurationSec === "number" && Number.isFinite(actualDurationSec)
            ? actualDurationSec
            : undefined,
      }),
    });
    if (state.user?.isAdmin && adminModal && !adminModal.classList.contains("hidden")) {
      renderStudioAdmin(data);
    }
    await applyStudioPlaybackState(data, finishedTrackId);
  }

  async function startPlayback() {
    const station = getCurrentStation();
    if (!station) return;

    showPlayerFeedback("");
    state.isLoading = true;
    state.isPlaying = false;
    setSignalState("loading", "SINTONIZANDO...");
    updatePlayButtonUI();

    if (station.isStudio && !useLocalBackend && window.RF80Studio) {
      try {
        disconnectStudioListener();
        tracksSinceLastJingle = 0;
        studioListener = new window.RF80Studio.StudioListenerClient({
          onStudioState: (liveState) => {
            setLiveVoiceUI(liveState.micLive, liveState.hostName, liveState.duckLevel);
            studioListenerCount = liveState.listenersCount || 0;
            if (liveState.currentTrackId !== studioCurrentTrackId || !liveState.isPlaying) {
              syncStudioPlayback().catch(() => {});
            } else {
              const currentText = studioNowPlayingEl.textContent || "";
              const trackPart = currentText.split(" • ")[0];
              if (trackPart) {
                const countText =
                  studioListenerCount === 1 ? "1 ouvindo agora" : `${studioListenerCount} ouvindo agora`;
                studioNowPlayingEl.textContent =
                  studioListenerCount > 0 ? `${trackPart} • ${countText}` : trackPart;
              }
            }
          },
          onMicChange: (live, hostName, duckLevel) => {
            setLiveVoiceUI(live, hostName, duckLevel);
          },
          onDuckChange: (duckLevel) => {
            studioDuckLevel = duckLevel;
            applyEffectiveVolume(220);
          },
          onJinglePlay: (jingleMsg) => {
            playJingleOverlay(jingleMsg);
          },
          onListenersCount: (count) => {
            studioListenerCount = count;
            const currentText = studioNowPlayingEl.textContent || "";
            const trackPart = currentText.split(" • ")[0];
            if (trackPart) {
              const countText = count === 1 ? "1 ouvindo agora" : `${count} ouvindo agora`;
              studioNowPlayingEl.textContent = count > 0 ? `${trackPart} • ${countText}` : trackPart;
            }
          },
          onVoiceActivity: ({ framesReceived }) => {
            if (studioIsDucked && framesReceived > 0) {
              liveVoiceText.textContent = `AO VIVO NO MICROFONE — ${activeMicHostName || "Locutor"} falando agora • Áudio OK`;
            }
          },
        });
        studioListener.connect();
        studioListener.setVolume(state.volume, state.muted);
        await syncStudioPlayback();
      } catch (err) {
        disconnectStudioListener();
        state.isLoading = false;
        state.isPlaying = false;
        setSignalState("error", "SINAL INDISPONÍVEL");
        updatePlayButtonUI();
        showPlayerFeedback(err.message || "Não foi possível conectar ao estúdio ao vivo.");
      }
      return;
    }

    disconnectStudioListener();

    try {
      activeDeck.pause();
      activeDeck.src = station.streamUrl;
      activeDeck.volume = 0;
      activeDeck.load();
      await activeDeck.play();
      rampDeckVolume(activeDeck, getTargetMusicVolume(), 260);
    } catch (err) {
      state.isLoading = false;
      state.isPlaying = false;
      setSignalState("error", "SINAL INDISPONÍVEL");
      updatePlayButtonUI();
      showPlayerFeedback(
        "Não foi possível iniciar o áudio desta estação agora. Tente novamente ou escolha outra frequência.",
      );
    }
  }

  function notifyAndroidPlayback(playing, stationName) {
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.onPlaybackStateChanged === "function") {
        window.AndroidBridge.onPlaybackStateChanged(Boolean(playing), String(stationName || ""));
      }
    } catch {
      // ignore bridge errors outside Android app
    }
  }

  function stopPlayback(statusLabel = "EM PAUSA") {
    disconnectStudioListener();
    cancelDeckRamp(activeDeck);
    activeDeck.pause();
    activeDeck.removeAttribute("src");
    activeDeck.load();
    state.isPlaying = false;
    state.isLoading = false;
    setSignalState("idle", statusLabel);
    updatePlayButtonUI();
    notifyAndroidPlayback(false, "");
  }

  function attachDeckListeners(deck) {
    deck.addEventListener("timeupdate", () => {
      if (deck !== activeDeck || !state.isPlaying || crossfadeInProgress) return;
      const station = getCurrentStation();
      if (!station || !station.isStudio || !studioNextTrack) return;
      if (!Number.isFinite(deck.duration) || deck.duration < 15) return;

      const remaining = deck.duration - deck.currentTime;
      if (remaining <= PRELOAD_LEAD_SEC && remaining > CROSSFADE_SEC) {
        preloadNextStudioTrack(studioNextTrack);
      } else if (remaining <= CROSSFADE_SEC && remaining > 0.15) {
        const finishedId = studioCurrentTrackId;
        const upcoming = studioNextTrack;
        if (upcoming && upcoming.id !== finishedId) {
          triggerAutoCrossfade(finishedId, upcoming, deck.duration);
        }
      }
    });

    deck.addEventListener("ended", () => {
      if (deck !== activeDeck) return;
      const station = getCurrentStation();
      if (station && station.isStudio && state.isPlaying && !crossfadeInProgress) {
        const finishedTrackId = studioCurrentTrackId;
        const actualDurationSec =
          Number.isFinite(deck.duration) && deck.duration >= 5 ? deck.duration : undefined;
        studioCurrentTrackId = null;
        tracksSinceLastJingle++;
        if (
          studioJingleEveryN > 0 &&
          studioJinglesCache.length > 0 &&
          tracksSinceLastJingle >= studioJingleEveryN
        ) {
          tracksSinceLastJingle = 0;
          const nextJingle = studioJinglesCache[autoJingleIndex % studioJinglesCache.length];
          autoJingleIndex++;
          playJingleOverlay(nextJingle, () => {
            if (state.isPlaying) {
              notifyStudioTrackEnded(finishedTrackId, actualDurationSec).catch(() => {});
            }
          });
          return;
        }
        notifyStudioTrackEnded(finishedTrackId, actualDurationSec).catch(() => {});
      }
    });

    deck.addEventListener("playing", () => {
      if (deck !== activeDeck) return;
      state.isLoading = false;
      state.isPlaying = true;
      showPlayerFeedback("");
      const playingStation = getCurrentStation();
      const label =
        playingStation && playingStation.isStudio
          ? studioIsDucked
            ? "AO VIVO • LOCUÇÃO"
            : "AO VIVO • ESTÚDIO"
          : "AO VIVO • ESTÉREO";
      setSignalState("playing", label);
      updatePlayButtonUI();
      notifyAndroidPlayback(true, playingStation ? playingStation.name : appBrandName);
    });

    deck.addEventListener("waiting", () => {
      if (deck !== activeDeck || crossfadeInProgress) return;
      if (deck.src) {
        state.isLoading = true;
        setSignalState("loading", "CARREGANDO ÁUDIO...");
        updatePlayButtonUI();
      }
    });

    deck.addEventListener("error", () => {
      if (deck !== activeDeck) return;
      if (!deck.getAttribute("src")) return;
      state.isLoading = false;
      state.isPlaying = false;
      setSignalState("error", "SINAL INDISPONÍVEL");
      updatePlayButtonUI();
      notifyAndroidPlayback(false, "");
      showPlayerFeedback(
        "Esta estação parece estar temporariamente fora do ar. Tente novamente em instantes.",
      );
    });
  }

  attachDeckListeners(deckA);
  attachDeckListeners(deckB);

  window.__rf80StopFromNative = () => stopPlayback("PAUSADO");

  function selectStation(stationId, autoPlay) {
    const exists = state.stations.some((s) => s.id === stationId);
    if (!exists) return;

    const changed = state.currentStationId !== stationId;
    state.currentStationId = stationId;
    localStorage.setItem("rf80_last_station", stationId);

    renderReceiver();
    renderStations();

    if (state.user && changed) {
      apiFetch("/api/me/last-station", {
        method: "PUT",
        body: JSON.stringify({ stationId }),
      }).catch(() => {});
    }

    if (autoPlay) {
      startPlayback();
    } else if (state.isPlaying && changed) {
      startPlayback();
    }
  }

  function stepStation(delta) {
    if (state.stations.length === 0) return;
    const idx = state.stations.findIndex((s) => s.id === state.currentStationId);
    const nextIdx = (idx + delta + state.stations.length) % state.stations.length;
    selectStation(state.stations[nextIdx].id, state.isPlaying || state.isLoading);
  }

  async function toggleFavorite(stationId) {
    if (!state.user) {
      showToast("Entre ou crie sua conta para salvar favoritas.");
      openAuthModal("login");
      return;
    }

    try {
      const data = await apiFetch("/api/favorites/toggle", {
        method: "POST",
        body: JSON.stringify({ stationId }),
      });
      state.favorites = new Set(data.favorites || []);
      renderReceiver();
      renderStations();
      showToast(data.favorited ? "Estação salva nas favoritas." : "Removida das favoritas.");
    } catch (err) {
      showToast(err.message);
    }
  }

  async function deleteCustomStation(stationId) {
    try {
      await apiFetch(`/api/stations/custom/${encodeURIComponent(stationId)}`, {
        method: "DELETE",
      });
      state.stations = state.stations.filter((s) => s.id !== stationId);
      state.favorites.delete(stationId);
      if (state.currentStationId === stationId) {
        stopPlayback();
        state.currentStationId = state.stations[0]?.id || null;
      }
      renderReceiver();
      renderStations();
      showToast("Estação personalizada removida.");
    } catch (err) {
      showToast(err.message);
    }
  }

  async function deleteMessage(messageId) {
    try {
      await apiFetch(`/api/messages/${encodeURIComponent(messageId)}`, {
        method: "DELETE",
      });
      state.messages = state.messages.filter((m) => m.id !== messageId);
      renderMessages();
      showToast("Recado apagado.");
    } catch (err) {
      showToast(err.message);
    }
  }

  function openAuthModal(mode = "login") {
    state.authMode = mode;
    authError.classList.add("hidden");
    authForm.reset();
    updateAuthModalMode();
    authModal.classList.remove("hidden");
    setTimeout(() => {
      (mode === "register" ? authNameInput : authEmailInput).focus();
    }, 30);
  }

  function closeAuthModal() {
    authModal.classList.add("hidden");
  }

  function updateAuthModalMode() {
    const isRegister = state.authMode === "register";
    tabLogin.classList.toggle("active", !isRegister);
    tabLogin.setAttribute("aria-selected", String(!isRegister));
    tabRegister.classList.toggle("active", isRegister);
    tabRegister.setAttribute("aria-selected", String(isRegister));

    authNameField.classList.toggle("hidden", !isRegister);
    authNameInput.required = isRegister;
    authPasswordInput.autocomplete = isRegister ? "new-password" : "current-password";
    authSubmitBtn.textContent = isRegister ? "Criar conta e entrar" : "Entrar";
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    authError.classList.add("hidden");
    authSubmitBtn.disabled = true;

    try {
      const endpoint = state.authMode === "register" ? "/api/auth/register" : "/api/auth/login";
      const payload =
        state.authMode === "register"
          ? {
              name: authNameInput.value.trim(),
              email: authEmailInput.value.trim(),
              password: authPasswordInput.value,
            }
          : {
              email: authEmailInput.value.trim(),
              password: authPasswordInput.value,
            };

      const data = await apiFetch(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      state.user = data.user;
      closeAuthModal();
      renderAccountArea();
      await Promise.all([loadStations(), loadMessages()]);
      showToast(`Bem-vindo(a), ${state.user.name}!`);
    } catch (err) {
      authError.textContent = err.message;
      authError.classList.remove("hidden");
    } finally {
      authSubmitBtn.disabled = false;
    }
  }

  async function handleLogout() {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
      state.user = null;
      state.favorites = new Set();
      renderAccountArea();
      await loadStations();
      renderMessages();
      showToast("Você saiu da sua conta.");
    } catch (err) {
      showToast(err.message);
    }
  }

  function openCustomStationModal() {
    if (!state.user) {
      showToast("Entre ou crie uma conta para adicionar sua rádio.");
      openAuthModal("login");
      return;
    }
    customStationError.classList.add("hidden");
    customStationForm.reset();
    customStationModal.classList.remove("hidden");
    setTimeout(() => customNameInput.focus(), 30);
  }

  function closeCustomStationModal() {
    customStationModal.classList.add("hidden");
  }

  async function handleCustomStationSubmit(e) {
    e.preventDefault();
    customStationError.classList.add("hidden");

    try {
      const data = await apiFetch("/api/stations/custom", {
        method: "POST",
        body: JSON.stringify({
          name: customNameInput.value.trim(),
          frequency: customFrequencyInput.value.trim() || "WEB FM",
          tagline: customTaglineInput.value.trim() || "Estação adicionada pelo ouvinte",
          streamUrl: customUrlInput.value.trim(),
        }),
      });

      state.stations.push(data.station);
      closeCustomStationModal();
      selectStation(data.station.id, true);
      showToast(`Rádio "${data.station.name}" adicionada!`);
    } catch (err) {
      customStationError.textContent = err.message;
      customStationError.classList.remove("hidden");
    }
  }

  async function handleWallSubmit(e) {
    e.preventDefault();
    const content = wallInput.value.trim();
    if (!content) return;

    const current = getCurrentStation();
    try {
      const data = await apiFetch("/api/messages", {
        method: "POST",
        body: JSON.stringify({
          content,
          stationName: current ? current.name : "",
        }),
      });
      wallInput.value = "";
      state.messages.unshift(data.message);
      renderMessages();
      showToast("Recado publicado no mural!");
    } catch (err) {
      showToast(err.message);
    }
  }

  function updateSleepTimer(minutes) {
    clearInterval(state.sleepInterval);
    state.sleepInterval = null;
    state.sleepTimerEnd = null;

    if (!minutes || minutes <= 0) {
      sleepCountdown.classList.add("hidden");
      return;
    }

    state.sleepTimerEnd = Date.now() + minutes * 60 * 1000;
    sleepCountdown.classList.remove("hidden");

    const tick = () => {
      const remaining = Math.max(0, Math.ceil((state.sleepTimerEnd - Date.now()) / 1000));
      const m = String(Math.floor(remaining / 60)).padStart(2, "0");
      const s = String(remaining % 60).padStart(2, "0");
      sleepCountdown.textContent = `${m}:${s}`;

      if (remaining <= 0) {
        clearInterval(state.sleepInterval);
        state.sleepInterval = null;
        sleepTimerSelect.value = "0";
        sleepCountdown.classList.add("hidden");
        stopPlayback("DESLIGADO PELO TIMER");
        showToast("Timer encerrado. Bom descanso!");
      }
    };

    tick();
    state.sleepInterval = setInterval(tick, 1000);
    showToast(`Timer ativado para ${minutes} minutos.`);
  }

  async function loadStations() {
    const data = await apiFetch("/api/stations");
    if (data.branding) {
      applyAppBranding(data.branding);
    }
    state.stations = data.stations || [];
    state.favorites = new Set(data.favorites || []);

    if (isExclusiveMode) {
      const studioSt = state.stations.find((s) => s.isStudio || s.id === "studio-live");
      if (studioSt) {
        state.currentStationId = studioSt.id;
        appBrandName = studioSt.name;
        if (brandTitleEl) brandTitleEl.textContent = studioSt.name;
        if (brandSubtitleEl) brandSubtitleEl.textContent = `${studioSt.frequency} • Muriaé - MG • Ao Vivo 24h`;
        document.title = `${studioSt.name} — Muriaé - MG • Ao Vivo 24h`;
      } else {
        state.currentStationId = state.stations[0]?.id || null;
      }
    } else {
      const preferredId =
        state.currentStationId ||
        data.lastStationId ||
        localStorage.getItem("rf80_last_station") ||
        state.stations[0]?.id;

      const validPreferred = state.stations.some((s) => s.id === preferredId);
      state.currentStationId = validPreferred ? preferredId : state.stations[0]?.id || null;
    }

    renderReceiver();
    renderStations();
  }

  async function loadMessages() {
    const data = await apiFetch("/api/messages");
    state.messages = data.messages || [];
    state.listenersCount = data.listenersCount || 0;
    renderMessages();
  }

  // Audio events are handled per-deck inside attachDeckListeners(deckA/deckB)

  // UI event bindings
  playToggleBtn.addEventListener("click", () => {
    if (state.isPlaying || state.isLoading) {
      stopPlayback();
    } else {
      startPlayback();
    }
  });

  prevStationBtn.addEventListener("click", () => stepStation(-1));
  nextStationBtn.addEventListener("click", () => stepStation(1));

  volumeSlider.addEventListener("input", () => {
    state.volume = Number(volumeSlider.value) / 100;
    state.muted = state.volume === 0;
    applyEffectiveVolume();
    localStorage.setItem("rf80_volume", String(volumeSlider.value));
  });

  muteBtn.addEventListener("click", () => {
    state.muted = !state.muted;
    applyEffectiveVolume();
    muteBtn.style.color = state.muted ? "var(--coral)" : "";
  });

  favoriteCurrentBtn.addEventListener("click", () => {
    const current = getCurrentStation();
    if (current) toggleFavorite(current.id);
  });

  sleepTimerSelect.addEventListener("change", () => {
    updateSleepTimer(Number(sleepTimerSelect.value));
  });

  filterAllBtn.addEventListener("click", () => {
    state.filter = "all";
    filterAllBtn.classList.add("active");
    filterAllBtn.setAttribute("aria-selected", "true");
    filterFavBtn.classList.remove("active");
    filterFavBtn.setAttribute("aria-selected", "false");
    renderStations();
  });

  filterFavBtn.addEventListener("click", () => {
    state.filter = "favorites";
    filterFavBtn.classList.add("active");
    filterFavBtn.setAttribute("aria-selected", "true");
    filterAllBtn.classList.remove("active");
    filterAllBtn.setAttribute("aria-selected", "false");
    renderStations();
  });

  openCustomStationBtn.addEventListener("click", openCustomStationModal);
  closeCustomModalBtn.addEventListener("click", closeCustomStationModal);
  customStationModal.addEventListener("click", (e) => {
    if (e.target === customStationModal) closeCustomStationModal();
  });
  customStationForm.addEventListener("submit", handleCustomStationSubmit);

  closeAuthModalBtn.addEventListener("click", closeAuthModal);
  authModal.addEventListener("click", (e) => {
    if (e.target === authModal) closeAuthModal();
  });
  tabLogin.addEventListener("click", () => {
    state.authMode = "login";
    authError.classList.add("hidden");
    updateAuthModalMode();
  });
  tabRegister.addEventListener("click", () => {
    state.authMode = "register";
    authError.classList.add("hidden");
    updateAuthModalMode();
  });
  authForm.addEventListener("submit", handleAuthSubmit);

  wallLoginLink.addEventListener("click", () => openAuthModal("register"));
  wallForm.addEventListener("submit", handleWallSubmit);

  // --- Share Modal ---
  const openShareBtn = document.getElementById("open-share-btn");
  const shareModal = document.getElementById("share-modal");
  const closeShareModalBtn = document.getElementById("close-share-modal");
  const shareLinkInput = document.getElementById("share-link-input");
  const copyShareLinkBtn = document.getElementById("copy-share-link-btn");
  const whatsappShareBtn = document.getElementById("whatsapp-share-btn");
  const downloadApkBtn = document.getElementById("download-apk-btn");
  if (downloadApkBtn && window.AndroidBridge) {
    downloadApkBtn.classList.add("hidden");
  }

  function getShareUrl() {
    return `${window.location.origin}${window.location.pathname}`;
  }

  function openShareModal() {
    const shareUrl = getShareUrl();
    shareLinkInput.value = shareUrl;
    const text = `Ouça comigo a ${appBrandName} — clássicos dos anos 80 ao vivo! 📻✨ ${shareUrl}`;
    whatsappShareBtn.href = `https://wa.me/?text=${encodeURIComponent(text)}`;
    shareModal.classList.remove("hidden");
  }

  function closeShareModal() {
    shareModal.classList.add("hidden");
  }

  async function copyShareLink() {
    const shareUrl = getShareUrl();
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("Link copiado! Agora é só enviar para seus amigos.");
    } catch {
      shareLinkInput.select();
      document.execCommand("copy");
      showToast("Link copiado!");
    }
  }

  openShareBtn.addEventListener("click", openShareModal);
  closeShareModalBtn.addEventListener("click", closeShareModal);
  shareModal.addEventListener("click", (e) => {
    if (e.target === shareModal) closeShareModal();
  });
  copyShareLinkBtn.addEventListener("click", copyShareLink);

  // --- Admin Panel Modal ---
  const adminModal = document.getElementById("admin-modal");
  const closeAdminModalBtn = document.getElementById("close-admin-modal");
  const adminStatStations = document.getElementById("admin-stat-stations");
  const adminStatUsers = document.getElementById("admin-stat-users");
  const adminStatMessages = document.getElementById("admin-stat-messages");
  const adminTabButtons = Array.from(document.querySelectorAll(".admin-tab"));
  const adminPanes = {
    studio: document.getElementById("admin-pane-studio"),
    stations: document.getElementById("admin-pane-stations"),
    users: document.getElementById("admin-pane-users"),
    messages: document.getElementById("admin-pane-messages"),
  };
  const adminStationForm = document.getElementById("admin-station-form");
  const adminStFreq = document.getElementById("admin-st-freq");
  const adminStName = document.getElementById("admin-st-name");
  const adminStGenre = document.getElementById("admin-st-genre");
  const adminStOrigin = document.getElementById("admin-st-origin");
  const adminStTagline = document.getElementById("admin-st-tagline");
  const adminStUrl = document.getElementById("admin-st-url");
  const adminStationError = document.getElementById("admin-station-error");
  const adminStationsList = document.getElementById("admin-stations-list");
  const adminUsersList = document.getElementById("admin-users-list");
  const adminMessagesList = document.getElementById("admin-messages-list");

  // Studio Admin DOM
  const studioBoothStatus = document.getElementById("studio-booth-status");
  const studioLiveListeners = document.getElementById("studio-live-listeners");
  const studioMicToggleBtn = document.getElementById("studio-mic-toggle-btn");
  const studioMicLabel = document.getElementById("studio-mic-label");
  const studioMicMeterFill = document.getElementById("studio-mic-meter-fill");
  const studioDuckSlider = document.getElementById("studio-duck-slider");
  const studioDuckPct = document.getElementById("studio-duck-pct");
  const studioAutodjTrack = document.getElementById("studio-autodj-track");
  const studioPrevBtn = document.getElementById("studio-prev-btn");
  const studioPlaypauseBtn = document.getElementById("studio-playpause-btn");
  const studioNextBtn = document.getElementById("studio-next-btn");
  const studioStorageLabel = document.getElementById("studio-storage-label");
  const studioUploadInput = document.getElementById("studio-upload-input");
  const studioUploadProgress = document.getElementById("studio-upload-progress");
  const studioUploadProgressText = document.getElementById("studio-upload-progress-text");
  const studioUploadProgressBar = document.getElementById("studio-upload-progress-bar");
  const studioUploadReport = document.getElementById("studio-upload-report");
  const studioUploadReportSummary = document.getElementById("studio-upload-report-summary");
  const studioUploadReportList = document.getElementById("studio-upload-report-list");
  const studioUploadReportClose = document.getElementById("studio-upload-report-close");
  const studioFxToggle = document.getElementById("studio-fx-toggle");
  const studioMonitorToggle = document.getElementById("studio-monitor-toggle");
  const studioPlaylistToolbar = document.getElementById("studio-playlist-toolbar");
  const studioPlaylistSummary = document.getElementById("studio-playlist-summary");
  const studioPlaySelectedBtn = document.getElementById("studio-play-selected-btn");
  const studioShuffleBtn = document.getElementById("studio-shuffle-btn");
  const studioSelectAllBtn = document.getElementById("studio-select-all-btn");
  const studioSelectNoneBtn = document.getElementById("studio-select-none-btn");
  const studioTracksList = document.getElementById("studio-tracks-list");
  const studioConfigForm = document.getElementById("studio-config-form");
  const studioCfgAppName = document.getElementById("studio-cfg-app-name");
  const studioCfgAppSub = document.getElementById("studio-cfg-app-sub");
  const studioCfgFreq = document.getElementById("studio-cfg-freq");
  const studioCfgName = document.getElementById("studio-cfg-name");
  const studioCfgHost = document.getElementById("studio-cfg-host");
  const studioCfgTagline = document.getElementById("studio-cfg-tagline");

  // Cartucheira de Vinhetas DOM
  const jingleRecBtn = document.getElementById("jingle-rec-btn");
  const jingleUploadInput = document.getElementById("jingle-upload-input");
  const jingleRecorderPanel = document.getElementById("jingle-recorder-panel");
  const jingleRecTimer = document.getElementById("jingle-rec-timer");
  const jingleRecMeter = document.getElementById("jingle-rec-meter");
  const jingleRecStopBtn = document.getElementById("jingle-rec-stop-btn");
  const jinglePreviewPanel = document.getElementById("jingle-preview-panel");
  const jingleRecNameInput = document.getElementById("jingle-rec-name");
  const jinglePreviewAudio = document.getElementById("jingle-preview-audio");
  const jingleRecSaveBtn = document.getElementById("jingle-rec-save-btn");
  const jingleRecDiscardBtn = document.getElementById("jingle-rec-discard-btn");
  const studioJingleInterval = document.getElementById("studio-jingle-interval");
  const studioJinglesList = document.getElementById("studio-jingles-list");

  let studioAdminData = null;
  let hostBroadcaster = null;
  let hostPacketsSent = 0;
  let hostServerAcks = 0;
  let hostLiveListeners = 0;
  let jingleRecorder = null;
  let pendingRecordedJingle = null;
  let pendingPreviewUrl = null;
  const localPreviewAudio = new Audio();

  function formatDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = String(s % 60).padStart(2, "0");
    return `${m}:${r}`;
  }

  function formatBytes(bytes) {
    if (!bytes || bytes < 1024) return "0 KB";
    const gb = bytes / (1024 * 1024 * 1024);
    if (gb >= 1) return `${gb.toFixed(2).replace(".", ",")} GB`;
    const mb = bytes / (1024 * 1024);
    if (mb >= 1) return `${mb.toFixed(1).replace(".", ",")} MB`;
    return `${Math.round(bytes / 1024)} KB`;
  }

  function renderHostBoothStatus(isLive) {
    if (!isLive) {
      studioBoothStatus.textContent =
        "Microfone desligado • Aperte abaixo para entrar falando para quem está ouvindo sua rádio.";
      return;
    }
    const pktLabel =
      hostServerAcks > 0
        ? `NO AR • Voz confirmada pelo servidor (${hostServerAcks} pacotes)`
        : hostPacketsSent > 0
          ? `NO AR • Enviando voz (${hostPacketsSent} pacotes)`
          : "NO AR • Microfone aberto, fale agora e veja a barrinha de Voz";
    const freqLabel = studioAdminData?.config?.frequency || "89.9 FM";
    const listenerHint =
      hostLiveListeners > 0
        ? ` • ${hostLiveListeners === 1 ? "1 ouvinte recebendo" : `${hostLiveListeners} ouvintes recebendo`}`
        : ` • Nenhum ouvinte sintonizado na ${freqLabel} ainda (no outro aparelho, escolha a ${freqLabel} e aperte Ouvir agora)`;
    studioBoothStatus.textContent = `${pktLabel}${listenerHint}`;
  }

  function updateHostMicUI(isLive) {
    studioMicToggleBtn.classList.toggle("is-live", isLive);
    studioMicLabel.textContent = isLive ? "Sair do microfone (NO AR)" : "Entrar falando no ar";
    if (!isLive) {
      hostPacketsSent = 0;
      hostServerAcks = 0;
    }
    renderHostBoothStatus(isLive);

    const openAdminBtn = document.getElementById("open-admin-btn");
    if (openAdminBtn) {
      openAdminBtn.textContent = isLive ? "NO AR • Estúdio" : "Painel Admin";
      openAdminBtn.style.background = isLive ? "var(--coral)" : "";
      openAdminBtn.style.color = isLive ? "#ffffff" : "";
    }
  }

  function renderStudioJingles(jingles) {
    studioJinglesList.innerHTML = "";
    if (!jingles || jingles.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent =
        "Nenhuma vinheta salva ainda. Clique em “Gravar vinheta” ou “+ Enviar MP3/WAV” acima!";
      studioJinglesList.append(empty);
      return;
    }

    for (const jingle of jingles) {
      const pad = document.createElement("div");
      pad.className = "jingle-pad";

      const head = document.createElement("div");
      head.className = "jingle-pad-head";

      const nameEl = document.createElement("div");
      nameEl.className = "jingle-pad-name";
      nameEl.textContent = jingle.name;

      const durEl = document.createElement("span");
      durEl.className = "jingle-pad-dur";
      durEl.textContent = formatDuration(jingle.durationSec);

      head.append(nameEl, durEl);

      const actions = document.createElement("div");
      actions.className = "jingle-pad-actions";

      const fireBtn = document.createElement("button");
      fireBtn.type = "button";
      fireBtn.className = "btn btn-sm btn-primary btn-fire";
      fireBtn.textContent = "Jogar no ar";
      fireBtn.addEventListener("click", async () => {
        fireBtn.disabled = true;
        try {
          const duckLevel = Number(studioDuckSlider.value) / 100;
          const res = await apiFetch(`/api/admin/studio/jingles/${encodeURIComponent(jingle.id)}/trigger`, {
            method: "POST",
            body: JSON.stringify({ duckLevel }),
          });
          const listeners = res.listenersCount || 0;
          showToast(
            listeners > 0
              ? `Vinheta "${jingle.name}" disparada ao vivo para ${listeners} ouvinte(s)!`
              : `Vinheta "${jingle.name}" disparada no ar!`,
          );
        } catch (err) {
          showToast(err.message);
        } finally {
          setTimeout(() => {
            fireBtn.disabled = false;
          }, 1200);
        }
      });

      const previewBtn = document.createElement("button");
      previewBtn.type = "button";
      previewBtn.className = "btn btn-sm btn-secondary";
      previewBtn.textContent = "Ouvir";
      previewBtn.title = "Ouvir prévia só para você";
      previewBtn.addEventListener("click", () => {
        localPreviewAudio.pause();
        localPreviewAudio.src = jingle.audioUrl;
        localPreviewAudio.play().catch(() => {});
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-sm btn-danger-ghost";
      delBtn.textContent = "×";
      delBtn.title = "Remover vinheta";
      delBtn.setAttribute("aria-label", `Remover vinheta ${jingle.name}`);
      delBtn.addEventListener("click", async () => {
        if (!confirm(`Remover a vinheta "${jingle.name}"?`)) return;
        try {
          const updated = await apiFetch(`/api/admin/studio/jingles/${encodeURIComponent(jingle.id)}`, {
            method: "DELETE",
          });
          renderStudioAdmin(updated);
          showToast(`Vinheta "${jingle.name}" removida.`);
        } catch (err) {
          showToast(err.message);
        }
      });

      actions.append(fireBtn, previewBtn, delBtn);
      pad.append(head, actions);
      studioJinglesList.append(pad);
    }
  }

  function renderStudioAdmin(data) {
    studioAdminData = data;
    if (data.config) {
      applyAppBranding(data.config);
      studioJingleEveryN = data.config.jingleEveryN || 0;
    }
    studioJinglesCache = data.jingles || [];

    const count = data.live?.listenersCount ?? 0;
    hostLiveListeners = count;
    studioLiveListeners.textContent =
      count === 1 ? "1 ouvindo agora" : `${count} ouvindo agora`;
    if (hostBroadcaster && hostBroadcaster.isLive) {
      renderHostBoothStatus(true);
    }

    studioCfgAppName.value = data.config?.appName || "Rádio Flashback 80";
    studioCfgAppSub.value = data.config?.appSubtitle || "Sintonizador Web FM • Clássicos de 1980–1989";
    studioCfgFreq.value = data.config?.frequency || "89.9 FM";
    studioCfgName.value = data.config?.stationName || "Rádio Paulo 80 (Ao Vivo)";
    studioCfgHost.value = data.config?.hostName || "Paulo";
    studioCfgTagline.value = data.config?.tagline || "";
    studioJingleInterval.value = String(data.config?.jingleEveryN || 0);

    renderStudioJingles(data.jingles || []);

    const tracks = data.tracks || [];
    const totalTracks = tracks.length;
    const selectedCount = tracks.filter((t) => t.inRotation !== false).length;

    const isPlaying = Boolean(data.config?.isPlaying);
    studioPlaypauseBtn.textContent = isPlaying ? "Pausar" : "Tocar";
    if (data.nowPlaying && data.nowPlaying.track) {
      studioAutodjTrack.textContent = isPlaying
        ? `${data.nowPlaying.track.title} — ${data.nowPlaying.track.artist}`
        : `Pausado: ${data.nowPlaying.track.title}`;
    } else if (totalTracks > 0 && selectedCount === 0) {
      studioAutodjTrack.textContent = "Nenhuma música marcada na seleção abaixo";
    } else {
      studioAutodjTrack.textContent = "Nenhuma música no banco ainda";
    }

    const maxBytes = data.maxStorageBytes || 3.5 * 1024 * 1024 * 1024;
    studioStorageLabel.textContent =
      totalTracks > 0
        ? `${totalTracks} música(s) no banco • ${formatBytes(data.totalStorageBytes)} usados de ${formatBytes(maxBytes)} grátis`
        : `Envie arquivos MP3, M4A, OGG ou WAV (até 25 MB por música • ${formatBytes(maxBytes)} grátis).`;

    if (totalTracks > 0) {
      studioPlaylistToolbar.classList.remove("hidden");
      studioPlaylistSummary.textContent =
        selectedCount === 1
          ? `1 de ${totalTracks} selecionada para tocar direto`
          : `${selectedCount} de ${totalTracks} selecionadas para tocar direto`;
      studioPlaySelectedBtn.disabled = selectedCount === 0;
    } else {
      studioPlaylistToolbar.classList.add("hidden");
    }

    studioTracksList.innerHTML = "";
    if (totalTracks === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent =
        "Seu banco de músicas está vazio. Clique em “+ Enviar músicas” para subir seus arquivos MP3!";
      studioTracksList.append(empty);
      return;
    }

    const currentId = data.nowPlaying?.track?.id || null;
    tracks.forEach((track, idx) => {
      const inRotation = track.inRotation !== false;
      const row = document.createElement("div");
      row.className = `admin-row${inRotation ? "" : " is-excluded"}`;

      const left = document.createElement("div");
      left.className = "track-row-left";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "track-checkbox";
      checkbox.checked = inRotation;
      checkbox.title = inRotation ? "Remover da seleção contínua" : "Incluir na seleção contínua";
      checkbox.setAttribute("aria-label", `Selecionar ${track.title} para tocar direto`);
      checkbox.addEventListener("change", async () => {
        checkbox.disabled = true;
        try {
          const updated = await apiFetch(`/api/admin/studio/tracks/${encodeURIComponent(track.id)}`, {
            method: "PATCH",
            body: JSON.stringify({ inRotation: checkbox.checked }),
          });
          renderStudioAdmin(updated);
          if (state.isPlaying && getCurrentStation()?.isStudio) {
            syncStudioPlayback().catch(() => {});
          }
        } catch (err) {
          checkbox.checked = !checkbox.checked;
          checkbox.disabled = false;
          showToast(err.message);
        }
      });

      const info = document.createElement("div");
      info.className = "admin-row-info";

      const title = document.createElement("div");
      title.className = "admin-row-title";
      title.textContent = `${idx + 1}. ${track.title}`;

      if (track.id === currentId && isPlaying) {
        const badge = document.createElement("span");
        badge.className = "admin-badge";
        badge.textContent = "No ar";
        title.append(badge);
      }

      const sub = document.createElement("div");
      sub.className = "admin-row-sub";
      sub.textContent = `${track.artist} • ${formatDuration(track.durationSec)} • ${formatBytes(track.fileSize)}`;

      info.append(title, sub);
      left.append(checkbox, info);

      const actions = document.createElement("div");
      actions.className = "admin-row-actions";

      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "btn btn-sm btn-ghost btn-order";
      upBtn.textContent = "↑";
      upBtn.title = "Subir na ordem";
      upBtn.disabled = idx === 0;
      upBtn.addEventListener("click", () =>
        sendStudioPlaylist({ action: "move", trackId: track.id, direction: "up" }),
      );

      const downBtn = document.createElement("button");
      downBtn.type = "button";
      downBtn.className = "btn btn-sm btn-ghost btn-order";
      downBtn.textContent = "↓";
      downBtn.title = "Descer na ordem";
      downBtn.disabled = idx === tracks.length - 1;
      downBtn.addEventListener("click", () =>
        sendStudioPlaylist({ action: "move", trackId: track.id, direction: "down" }),
      );

      const playNowBtn = document.createElement("button");
      playNowBtn.type = "button";
      playNowBtn.className = "btn btn-sm btn-secondary";
      playNowBtn.textContent = "Tocar";
      playNowBtn.addEventListener("click", () => sendStudioControl("play_track", track.id));

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn btn-sm btn-ghost";
      editBtn.textContent = "Editar";
      editBtn.addEventListener("click", () => {
        row.innerHTML = "";
        const editForm = document.createElement("form");
        editForm.className = "track-edit-form";

        const titleInput = document.createElement("input");
        titleInput.type = "text";
        titleInput.value = track.title;
        titleInput.placeholder = "Nome da música";
        titleInput.maxLength = 80;
        titleInput.required = true;

        const artistInput = document.createElement("input");
        artistInput.type = "text";
        artistInput.value = track.artist;
        artistInput.placeholder = "Artista / Cantor";
        artistInput.maxLength = 60;

        const formActions = document.createElement("div");
        formActions.className = "admin-row-actions";

        const saveBtn = document.createElement("button");
        saveBtn.type = "submit";
        saveBtn.className = "btn btn-sm btn-primary";
        saveBtn.textContent = "Salvar";

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "btn btn-sm btn-ghost";
        cancelBtn.textContent = "Cancelar";
        cancelBtn.addEventListener("click", () => renderStudioAdmin(studioAdminData));

        formActions.append(saveBtn, cancelBtn);
        editForm.append(titleInput, artistInput, formActions);

        editForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const newTitle = titleInput.value.trim();
          const newArtist = artistInput.value.trim() || "Acervo da Rádio";
          if (!newTitle) return;
          saveBtn.disabled = true;
          try {
            const updated = await apiFetch(`/api/admin/studio/tracks/${encodeURIComponent(track.id)}`, {
              method: "PATCH",
              body: JSON.stringify({ title: newTitle, artist: newArtist }),
            });
            renderStudioAdmin(updated);
            if (state.isPlaying && getCurrentStation()?.isStudio) {
              syncStudioPlayback().catch(() => {});
            }
            showToast(`Música renomeada para "${newTitle}"!`);
          } catch (err) {
            showToast(err.message);
            saveBtn.disabled = false;
          }
        });

        row.append(editForm);
        titleInput.focus();
        titleInput.select();
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-sm btn-danger-ghost";
      delBtn.textContent = "Remover";
      delBtn.addEventListener("click", async () => {
        if (!confirm(`Remover "${track.title}" do banco de músicas?`)) return;
        try {
          const updated = await apiFetch(`/api/admin/studio/tracks/${encodeURIComponent(track.id)}`, {
            method: "DELETE",
          });
          renderStudioAdmin(updated);
          showToast(`"${track.title}" removida do banco.`);
        } catch (err) {
          showToast(err.message);
        }
      });

      actions.append(upBtn, downBtn, playNowBtn, editBtn, delBtn);
      row.append(left, actions);
      studioTracksList.append(row);
    });
  }

  async function refreshStudioAdmin() {
    if (useLocalBackend) return;
    try {
      const data = await apiFetch("/api/studio/state");
      renderStudioAdmin(data);
    } catch (err) {
      showToast(err.message);
    }
  }

  async function sendStudioPlaylist(payload, toastMessage) {
    try {
      const updated = await apiFetch("/api/admin/studio/playlist", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      renderStudioAdmin(updated);
      if (state.isPlaying && getCurrentStation()?.isStudio) {
        syncStudioPlayback().catch(() => {});
      }
      if (toastMessage) showToast(toastMessage);
    } catch (err) {
      showToast(err.message);
    }
  }

  async function sendStudioControl(action, trackId) {
    try {
      const updated = await apiFetch("/api/admin/studio/control", {
        method: "POST",
        body: JSON.stringify({ action, trackId }),
      });
      renderStudioAdmin(updated);
      showToast(
        action === "pause"
          ? "AutoDJ pausado."
          : action === "next"
            ? "Avançou para a próxima música!"
            : action === "prev"
              ? "Voltou para a música anterior."
              : "Tocando agora para todos os ouvintes!",
      );
    } catch (err) {
      showToast(err.message);
    }
  }

  studioMicToggleBtn.addEventListener("click", async () => {
    if (useLocalBackend || !window.RF80Studio) {
      showToast("A locução ao vivo funciona no link oficial do Cloudflare Workers.");
      return;
    }

    if (hostBroadcaster && hostBroadcaster.isLive) {
      hostBroadcaster.stop();
      updateHostMicUI(false);
      showToast("Microfone desligado.");
      return;
    }

    if (!hostBroadcaster) {
      hostBroadcaster = new window.RF80Studio.StudioHostBroadcaster({
        onStateChange: (isLive) => updateHostMicUI(isLive),
        onMicLevel: (lvl) => {
          studioMicMeterFill.style.width = `${lvl}%`;
        },
        onPacketsSent: (packets, info) => {
          hostPacketsSent = packets;
          if (info && typeof info.serverAcks === "number") {
            hostServerAcks = info.serverAcks;
          }
          if (packets === 1 || hostServerAcks === 1 || packets % 5 === 0) {
            renderHostBoothStatus(true);
          }
        },
        onListenersCount: (count) => {
          hostLiveListeners = count;
          studioLiveListeners.textContent =
            count === 1 ? "1 ouvindo agora" : `${count} ouvindo agora`;
          if (hostBroadcaster && hostBroadcaster.isLive) {
            renderHostBoothStatus(true);
          }
        },
      });
    }

    studioMicToggleBtn.disabled = true;
    try {
      const hostName = studioCfgHost.value.trim() || state.user?.name || "Paulo";
      const duckLevel = Number(studioDuckSlider.value) / 100;
      const monitorEnabled = Boolean(studioMonitorToggle && studioMonitorToggle.checked);
      const studioFxEnabled = studioFxToggle ? Boolean(studioFxToggle.checked) : true;
      hostPacketsSent = 0;
      hostServerAcks = 0;
      await hostBroadcaster.start({ hostName, duckLevel, monitorEnabled, studioFxEnabled });
      showToast(
        studioFxEnabled
          ? "Você está AO VIVO no microfone com Filtro de Estúdio FM!"
          : "Você está AO VIVO no microfone!",
      );
    } catch (err) {
      showToast(err.message || "Permita o acesso ao microfone para entrar ao vivo.");
      updateHostMicUI(false);
    } finally {
      studioMicToggleBtn.disabled = false;
    }
  });

  if (studioFxToggle) {
    studioFxToggle.addEventListener("change", () => {
      if (hostBroadcaster && hostBroadcaster.isLive) {
        hostBroadcaster.setStudioFxEnabled(studioFxToggle.checked);
      }
      showToast(
        studioFxToggle.checked
          ? "Filtro de Estúdio FM ativado na sua voz."
          : "Filtro de Estúdio FM desligado (voz natural).",
      );
    });
  }

  if (studioMonitorToggle) {
    studioMonitorToggle.addEventListener("change", () => {
      if (hostBroadcaster && hostBroadcaster.isLive) {
        hostBroadcaster.setMonitorEnabled(studioMonitorToggle.checked);
      }
    });
  }

  studioPlaySelectedBtn.addEventListener("click", () =>
    sendStudioPlaylist({ action: "play_selected" }, "Tocando sua seleção de músicas direto!"),
  );
  studioShuffleBtn.addEventListener("click", () =>
    sendStudioPlaylist({ action: "shuffle" }, "Ordem das músicas embaralhada!"),
  );
  studioSelectAllBtn.addEventListener("click", () =>
    sendStudioPlaylist({ action: "select_all" }, "Todas as músicas selecionadas para tocar direto."),
  );
  studioSelectNoneBtn.addEventListener("click", () =>
    sendStudioPlaylist({ action: "select_none" }, "Seleção limpa. Marque as músicas que deseja tocar."),
  );

  studioDuckSlider.addEventListener("input", () => {
    const pct = Number(studioDuckSlider.value);
    studioDuckPct.textContent = `${pct}%`;
    if (hostBroadcaster && hostBroadcaster.isLive) {
      hostBroadcaster.setDuckLevel(pct / 100);
    }
  });

  studioPrevBtn.addEventListener("click", () => sendStudioControl("prev"));
  studioNextBtn.addEventListener("click", () => sendStudioControl("next"));
  studioPlaypauseBtn.addEventListener("click", () => {
    const isPlaying = Boolean(studioAdminData?.config?.isPlaying);
    sendStudioControl(isPlaying ? "pause" : "play");
  });

  if (studioUploadReportClose && studioUploadReport) {
    studioUploadReportClose.addEventListener("click", () => {
      studioUploadReport.classList.add("hidden");
    });
  }

  studioUploadInput.addEventListener("change", async () => {
    const files = Array.from(studioUploadInput.files || []);
    studioUploadInput.value = "";
    if (files.length === 0) return;
    if (useLocalBackend || !window.RF80Studio) {
      showToast("O envio de músicas funciona no link oficial do Cloudflare Workers.");
      return;
    }

    if (studioUploadReport) {
      studioUploadReport.classList.add("hidden");
      if (studioUploadReportList) studioUploadReportList.innerHTML = "";
    }
    studioUploadProgress.classList.remove("hidden");

    // Keep mobile screen awake while uploading large batches so Android does not freeze the network
    let wakeLock = null;
    try {
      if (navigator.wakeLock && typeof navigator.wakeLock.request === "function") {
        wakeLock = await navigator.wakeLock.request("screen");
      }
    } catch {
      wakeLock = null;
    }

    let uploadedCount = 0;
    let duplicateCount = 0;
    let failedCount = 0;
    const skippedItems = [];

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        studioUploadProgressText.textContent = `Preparando "${file.name}" (${i + 1}/${files.length})...`;
        studioUploadProgressBar.style.width = "5%";
        try {
          await window.RF80Studio.uploadTrackInChunks(file, null, (pct, title) => {
            studioUploadProgressText.textContent = `Enviando "${title}" (${i + 1}/${files.length}) — ${pct}%`;
            studioUploadProgressBar.style.width = `${pct}%`;
          });
          uploadedCount++;
          // Refresh the visible track list every 10 uploaded songs so huge batches update live
          if (uploadedCount % 10 === 0 && i + 1 < files.length) {
            refreshStudioAdmin().catch(() => {});
          }
        } catch (err) {
          if (err && err.isDuplicate) {
            duplicateCount++;
            skippedItems.push({
              name: file.name,
              reason: "Já existe no banco da rádio (duplicada)",
              isError: false,
            });
            studioUploadProgressText.textContent = `Duplicada recusada: "${file.name}" (${i + 1}/${files.length})`;
          } else {
            failedCount++;
            const reason = (err && err.message) || "Erro de conexão durante o envio";
            skippedItems.push({
              name: file.name,
              reason,
              isError: true,
            });
            studioUploadProgressText.textContent = `Falha em "${file.name}" (${i + 1}/${files.length}): ${reason}`;
          }
        }
      }
    } finally {
      if (wakeLock) {
        try {
          await wakeLock.release();
        } catch {
          // ignore
        }
      }
      studioUploadProgress.classList.add("hidden");
      studioUploadProgressBar.style.width = "0%";
    }

    const parts = [];
    if (uploadedCount > 0) parts.push(`${uploadedCount} adicionada(s)`);
    if (duplicateCount > 0) parts.push(`${duplicateCount} duplicada(s)`);
    if (failedCount > 0) parts.push(`${failedCount} com erro`);
    const summaryText = parts.length > 0 ? `Resultado do envio: ${parts.join(" • ")}.` : "Envio concluído.";

    if (skippedItems.length > 0 && studioUploadReport && studioUploadReportSummary && studioUploadReportList) {
      studioUploadReportSummary.textContent = summaryText;
      studioUploadReportList.innerHTML = "";
      for (const item of skippedItems) {
        const li = document.createElement("li");
        if (item.isError) li.className = "is-error";
        li.textContent = `${item.name} — ${item.reason}`;
        studioUploadReportList.append(li);
      }
      studioUploadReport.classList.remove("hidden");
    }

    if (uploadedCount > 0) {
      showToast(summaryText);
      await Promise.all([refreshStudioAdmin(), loadStations()]);
    } else if (duplicateCount > 0 || failedCount > 0) {
      showToast(summaryText);
    }
  });

  function clearPendingJinglePreview() {
    if (pendingPreviewUrl) {
      URL.revokeObjectURL(pendingPreviewUrl);
      pendingPreviewUrl = null;
    }
    pendingRecordedJingle = null;
    jinglePreviewAudio.pause();
    jinglePreviewAudio.removeAttribute("src");
    jinglePreviewPanel.classList.add("hidden");
  }

  function showRecordedJinglePreview(result) {
    jingleRecorderPanel.classList.add("hidden");
    jingleRecBtn.disabled = false;
    if (!result || !result.blob || result.durationSec < 0.5) {
      showToast("Gravação muito curta. Tente gravar novamente.");
      return;
    }
    clearPendingJinglePreview();
    pendingRecordedJingle = result;
    pendingPreviewUrl = URL.createObjectURL(result.blob);
    jinglePreviewAudio.src = pendingPreviewUrl;
    jingleRecNameInput.value = `Vinheta ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
    jinglePreviewPanel.classList.remove("hidden");
    jingleRecNameInput.focus();
  }

  jingleRecBtn.addEventListener("click", async () => {
    if (useLocalBackend || !window.RF80Studio) {
      showToast("A gravação de vinhetas funciona no link oficial do Cloudflare Workers.");
      return;
    }
    clearPendingJinglePreview();
    jingleRecorder = new window.RF80Studio.JingleMicRecorder({
      onLevel: (lvl) => {
        jingleRecMeter.style.width = `${lvl}%`;
      },
      onTick: (sec) => {
        const m = String(Math.floor(sec / 60)).padStart(2, "0");
        const s = String(sec % 60).padStart(2, "0");
        jingleRecTimer.textContent = `${m}:${s}`;
      },
      onAutoStop: (result) => showRecordedJinglePreview(result),
    });

    try {
      jingleRecTimer.textContent = "00:00";
      jingleRecMeter.style.width = "0%";
      const studioFxEnabled = studioFxToggle ? Boolean(studioFxToggle.checked) : true;
      await jingleRecorder.start({ studioFxEnabled });
      jingleRecBtn.disabled = true;
      jingleRecorderPanel.classList.remove("hidden");
      showToast(
        studioFxEnabled
          ? "Gravando vinheta com Filtro de Estúdio FM... fale no microfone e clique em Parar."
          : "Gravando vinheta... fale no microfone e clique em Parar quando terminar.",
      );
    } catch (err) {
      showToast(err.message || "Permita o acesso ao microfone para gravar vinhetas.");
    }
  });

  jingleRecStopBtn.addEventListener("click", () => {
    if (jingleRecorder && jingleRecorder.isRecording) {
      const result = jingleRecorder.stop();
      showRecordedJinglePreview(result);
    }
  });

  jingleRecDiscardBtn.addEventListener("click", clearPendingJinglePreview);

  jingleRecSaveBtn.addEventListener("click", async () => {
    if (!pendingRecordedJingle) return;
    const name = jingleRecNameInput.value.trim() || "Vinheta da Rádio";
    jingleRecSaveBtn.disabled = true;
    try {
      await window.RF80Studio.uploadJingleInChunks(
        pendingRecordedJingle.blob,
        name,
        pendingRecordedJingle.durationSec,
      );
      clearPendingJinglePreview();
      showToast(`Vinheta "${name}" salva na cartucheira!`);
      await refreshStudioAdmin();
    } catch (err) {
      showToast(err.message);
    } finally {
      jingleRecSaveBtn.disabled = false;
    }
  });

  jingleUploadInput.addEventListener("change", async () => {
    const files = Array.from(jingleUploadInput.files || []);
    jingleUploadInput.value = "";
    if (files.length === 0) return;
    if (useLocalBackend || !window.RF80Studio) {
      showToast("O envio de vinhetas funciona no link oficial do Cloudflare Workers.");
      return;
    }

    let okCount = 0;
    for (const file of files) {
      try {
        await window.RF80Studio.uploadJingleInChunks(file, null, null);
        okCount++;
      } catch (err) {
        showToast(`Erro em "${file.name}": ${err.message}`);
      }
    }
    if (okCount > 0) {
      showToast(okCount === 1 ? "Vinheta adicionada à cartucheira!" : `${okCount} vinhetas adicionadas!`);
      await refreshStudioAdmin();
    }
  });

  studioJingleInterval.addEventListener("change", async () => {
    const val = Number(studioJingleInterval.value) || 0;
    try {
      const updated = await apiFetch("/api/admin/studio/config", {
        method: "PUT",
        body: JSON.stringify({ jingleEveryN: val }),
      });
      renderStudioAdmin(updated);
      showToast(
        val === 0
          ? "Vinheta automática desligada (somente disparo manual)."
          : `Vinheta automática ativada a cada ${val} músicas!`,
      );
    } catch (err) {
      showToast(err.message);
    }
  });

  studioConfigForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const updated = await apiFetch("/api/admin/studio/config", {
        method: "PUT",
        body: JSON.stringify({
          appName: studioCfgAppName.value.trim(),
          appSubtitle: studioCfgAppSub.value.trim(),
          frequency: studioCfgFreq.value.trim() || "89.9 FM",
          stationName: studioCfgName.value.trim(),
          hostName: studioCfgHost.value.trim() || "Paulo",
          tagline: studioCfgTagline.value.trim(),
        }),
      });
      renderStudioAdmin(updated);
      await loadStations();
      showToast("Nome e configurações da rádio salvos!");
    } catch (err) {
      showToast(err.message);
    }
  });

  function setAdminTab(tabName) {
    for (const btn of adminTabButtons) {
      const isActive = btn.dataset.tab === tabName;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", String(isActive));
    }
    for (const [key, pane] of Object.entries(adminPanes)) {
      if (pane) pane.classList.toggle("hidden", key !== tabName);
    }
  }

  function closeAdminModal() {
    adminModal.classList.add("hidden");
    if (hostBroadcaster && hostBroadcaster.isLive) {
      showToast("Microfone continua NO AR! Clique em “NO AR • Estúdio” para desligar.");
    }
  }

  function openAdminModal() {
    if (!state.user || !state.user.isAdmin) return;
    adminStationError.classList.add("hidden");
    setAdminTab("studio");
    adminModal.classList.remove("hidden");
    refreshAdminOverview();
    refreshStudioAdmin();
  }

  async function refreshAdminOverview() {
    try {
      const data = await apiFetch("/api/admin/overview");
      adminStatStations.textContent = String(data.stats?.totalActiveStations ?? 0);
      adminStatUsers.textContent = String(data.stats?.totalUsers ?? 0);
      adminStatMessages.textContent = String(data.stats?.totalMessages ?? 0);
      renderAdminStations(data.globalStations || [], data.curatedStations || []);
      renderAdminUsers(data.users || []);
      renderAdminMessages(data.messages || []);
    } catch (err) {
      showToast(err.message);
    }
  }

  function renderAdminStations(globalStations, curatedStations) {
    adminStationsList.innerHTML = "";

    for (const st of globalStations) {
      const row = document.createElement("div");
      row.className = "admin-row";

      const info = document.createElement("div");
      info.className = "admin-row-info";

      const title = document.createElement("div");
      title.className = "admin-row-title";
      title.textContent = `${st.frequency} • ${st.name}`;

      const badge = document.createElement("span");
      badge.className = "admin-badge";
      badge.textContent = "Oficial";
      title.append(badge);

      const sub = document.createElement("div");
      sub.className = "admin-row-sub";
      sub.textContent = `${st.genre} • ${st.origin}`;

      info.append(title, sub);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-sm btn-danger-ghost";
      delBtn.textContent = "Remover";
      delBtn.addEventListener("click", async () => {
        try {
          await apiFetch(`/api/admin/stations/${encodeURIComponent(st.id)}`, { method: "DELETE" });
          showToast(`Estação "${st.name}" removida para todos.`);
          await Promise.all([loadStations(), refreshAdminOverview()]);
        } catch (err) {
          showToast(err.message);
        }
      });

      row.append(info, delBtn);
      adminStationsList.append(row);
    }

    for (const st of curatedStations) {
      const row = document.createElement("div");
      row.className = `admin-row${st.hidden ? " is-hidden" : ""}`;

      const info = document.createElement("div");
      info.className = "admin-row-info";

      const title = document.createElement("div");
      title.className = "admin-row-title";
      title.textContent = `${st.frequency} • ${st.name}`;

      const sub = document.createElement("div");
      sub.className = "admin-row-sub";
      sub.textContent = st.hidden
        ? "Oculta para os ouvintes"
        : `${st.genre} • ${st.origin} (padrão)`;

      info.append(title, sub);

      const toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "btn btn-sm btn-secondary";
      toggleBtn.textContent = st.hidden ? "Mostrar" : "Ocultar";
      toggleBtn.addEventListener("click", async () => {
        try {
          const res = await apiFetch("/api/admin/stations/toggle-curated", {
            method: "POST",
            body: JSON.stringify({ stationId: st.id }),
          });
          showToast(res.hidden ? `"${st.name}" ocultada.` : `"${st.name}" reativada.`);
          await Promise.all([loadStations(), refreshAdminOverview()]);
        } catch (err) {
          showToast(err.message);
        }
      });

      row.append(info, toggleBtn);
      adminStationsList.append(row);
    }
  }

  function renderAdminUsers(users) {
    adminUsersList.innerHTML = "";
    if (users.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "Nenhum ouvinte cadastrado ainda.";
      adminUsersList.append(empty);
      return;
    }

    for (const u of users) {
      const row = document.createElement("div");
      row.className = "admin-row";

      const info = document.createElement("div");
      info.className = "admin-row-info";

      const title = document.createElement("div");
      title.className = "admin-row-title";
      title.textContent = u.name;

      if (u.isAdmin) {
        const badge = document.createElement("span");
        badge.className = "admin-badge";
        badge.textContent = "Admin";
        title.append(badge);
      }

      const sub = document.createElement("div");
      sub.className = "admin-row-sub";
      const dateStr = new Date(u.createdAt).toLocaleDateString("pt-BR");
      sub.textContent = `${u.email} • Cadastrado em ${dateStr}`;

      info.append(title, sub);
      row.append(info);

      if (!u.isAdmin) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn btn-sm btn-danger-ghost";
        delBtn.textContent = "Remover";
        delBtn.addEventListener("click", async () => {
          if (!confirm(`Remover a conta de ${u.name} (${u.email})?`)) return;
          try {
            await apiFetch(`/api/admin/users/${encodeURIComponent(u.id)}`, { method: "DELETE" });
            showToast(`Conta de ${u.name} removida.`);
            await Promise.all([loadMessages(), refreshAdminOverview()]);
          } catch (err) {
            showToast(err.message);
          }
        });
        row.append(delBtn);
      }

      adminUsersList.append(row);
    }
  }

  function renderAdminMessages(messages) {
    adminMessagesList.innerHTML = "";
    if (messages.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "Nenhum recado no mural.";
      adminMessagesList.append(empty);
      return;
    }

    for (const m of messages) {
      const row = document.createElement("div");
      row.className = "admin-row";

      const info = document.createElement("div");
      info.className = "admin-row-info";

      const title = document.createElement("div");
      title.className = "admin-row-title";
      title.textContent = `${m.userName} • ${formatTimeAgo(m.createdAt)}`;

      const sub = document.createElement("div");
      sub.className = "admin-row-sub";
      sub.textContent = m.content;

      info.append(title, sub);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-sm btn-danger-ghost";
      delBtn.textContent = "Apagar";
      delBtn.addEventListener("click", async () => {
        try {
          await apiFetch(`/api/admin/messages/${encodeURIComponent(m.id)}`, { method: "DELETE" });
          showToast("Recado apagado.");
          await Promise.all([loadMessages(), refreshAdminOverview()]);
        } catch (err) {
          showToast(err.message);
        }
      });

      row.append(info, delBtn);
      adminMessagesList.append(row);
    }
  }

  closeAdminModalBtn.addEventListener("click", closeAdminModal);
  adminModal.addEventListener("click", (e) => {
    if (e.target === adminModal) closeAdminModal();
  });
  for (const btn of adminTabButtons) {
    btn.addEventListener("click", () => setAdminTab(btn.dataset.tab));
  }

  adminStationForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    adminStationError.classList.add("hidden");
    try {
      const res = await apiFetch("/api/admin/stations", {
        method: "POST",
        body: JSON.stringify({
          frequency: adminStFreq.value.trim() || "WEB FM",
          name: adminStName.value.trim(),
          genre: adminStGenre.value.trim() || "Anos 80",
          origin: adminStOrigin.value.trim() || "Brasil",
          tagline: adminStTagline.value.trim() || "Estação oficial escolhida pelo administrador",
          streamUrl: adminStUrl.value.trim(),
        }),
      });
      adminStationForm.reset();
      showToast(`Estação "${res.station.name}" publicada para todos!`);
      await Promise.all([loadStations(), refreshAdminOverview()]);
    } catch (err) {
      adminStationError.textContent = err.message;
      adminStationError.classList.remove("hidden");
    }
  });

  if (quickStudioBtn) {
    quickStudioBtn.addEventListener("click", () => openAdminModal());
  }
  if (quickAdminBtn) {
    quickAdminBtn.addEventListener("click", () => {
      openAdminModal();
      setAdminTab("stations");
    });
  }
  if (quickUploadBtn) {
    quickUploadBtn.addEventListener("click", () => {
      openAdminModal();
      setAdminTab("studio");
      setTimeout(() => {
        const lib = document.querySelector(".studio-library");
        if (lib) lib.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 120);
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeAuthModal();
      closeCustomStationModal();
      closeShareModal();
      closeAdminModal();
    }
  });

  // Bootstrap
  async function init() {
    const savedVol = localStorage.getItem("rf80_volume");
    if (savedVol !== null) {
      volumeSlider.value = savedVol;
      state.volume = Number(savedVol) / 100;
    }

    await detectBackend();

    try {
      const me = await apiFetch("/api/auth/me");
      state.user = me.user || null;
    } catch {
      state.user = null;
    }

    renderAccountArea();
    await Promise.all([loadStations(), loadMessages()]);
    updatePlayButtonUI();
  }

  init();
})();
