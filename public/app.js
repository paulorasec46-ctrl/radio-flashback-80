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

  // DOM references
  const audio = document.getElementById("radio-audio");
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

  async function localApiFetch(path, options = {}) {
    const method = (options.method || "GET").toUpperCase();
    const body = options.body ? JSON.parse(options.body) : {};
    const store = readLocalStore();
    const currentUser = store.users.find((u) => u.id === store.currentUserId) || null;

    if (path === "/api/auth/me" && method === "GET") {
      return {
        user: currentUser
          ? {
              id: currentUser.id,
              name: currentUser.name,
              email: currentUser.email,
              lastStationId: currentUser.lastStationId || null,
              createdAt: currentUser.createdAt,
            }
          : null,
      };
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
      return {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          lastStationId: null,
          createdAt: user.createdAt,
        },
      };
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
      return {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          lastStationId: user.lastStationId || null,
          createdAt: user.createdAt,
        },
      };
    }

    if (path === "/api/auth/logout" && method === "POST") {
      store.currentUserId = null;
      writeLocalStore(store);
      return { ok: true };
    }

    if (path === "/api/stations" && method === "GET") {
      const favorites = currentUser ? store.favoritesByUser[currentUser.id] || [] : [];
      const customStations = currentUser ? store.customByUser[currentUser.id] || [] : [];
      return {
        stations: [...FALLBACK_STATIONS, ...customStations],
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
        (m) => !(m.id === messageId && m.userId === currentUser.id),
      );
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

  function renderAccountArea() {
    if (state.user) {
      const initial = (state.user.name || "?").trim().charAt(0).toUpperCase();
      accountArea.innerHTML = "";

      const pill = document.createElement("div");
      pill.className = "user-pill";

      const avatar = document.createElement("span");
      avatar.className = "user-avatar";
      avatar.textContent = initial;

      const nameEl = document.createElement("span");
      nameEl.textContent = state.user.name;

      pill.append(avatar, nameEl);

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

      if (state.user && state.user.id === msg.userId) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "card-action-btn danger";
        delBtn.title = "Apagar meu recado";
        delBtn.setAttribute("aria-label", "Apagar meu recado");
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

  async function startPlayback() {
    const station = getCurrentStation();
    if (!station) return;

    showPlayerFeedback("");
    state.isLoading = true;
    state.isPlaying = false;
    setSignalState("loading", "SINTONIZANDO...");
    updatePlayButtonUI();

    try {
      audio.pause();
      audio.src = station.streamUrl;
      audio.volume = state.muted ? 0 : state.volume;
      audio.load();
      await audio.play();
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

  function stopPlayback(statusLabel = "EM PAUSA") {
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    state.isPlaying = false;
    state.isLoading = false;
    setSignalState("idle", statusLabel);
    updatePlayButtonUI();
  }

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
    state.stations = data.stations || [];
    state.favorites = new Set(data.favorites || []);

    const preferredId =
      state.currentStationId ||
      data.lastStationId ||
      localStorage.getItem("rf80_last_station") ||
      state.stations[0]?.id;

    const validPreferred = state.stations.some((s) => s.id === preferredId);
    state.currentStationId = validPreferred ? preferredId : state.stations[0]?.id || null;

    renderReceiver();
    renderStations();
  }

  async function loadMessages() {
    const data = await apiFetch("/api/messages");
    state.messages = data.messages || [];
    state.listenersCount = data.listenersCount || 0;
    renderMessages();
  }

  // Audio events
  audio.addEventListener("playing", () => {
    state.isLoading = false;
    state.isPlaying = true;
    showPlayerFeedback("");
    setSignalState("playing", "AO VIVO • ESTÉREO");
    updatePlayButtonUI();
  });

  audio.addEventListener("waiting", () => {
    if (audio.src) {
      state.isLoading = true;
      setSignalState("loading", "CARREGANDO ÁUDIO...");
      updatePlayButtonUI();
    }
  });

  audio.addEventListener("error", () => {
    if (!audio.getAttribute("src")) return;
    state.isLoading = false;
    state.isPlaying = false;
    setSignalState("error", "SINAL INDISPONÍVEL");
    updatePlayButtonUI();
    showPlayerFeedback(
      "Esta estação parece estar temporariamente fora do ar. Escolha outra frequência abaixo.",
    );
  });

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
    audio.volume = state.volume;
    localStorage.setItem("rf80_volume", String(volumeSlider.value));
  });

  muteBtn.addEventListener("click", () => {
    state.muted = !state.muted;
    audio.volume = state.muted ? 0 : state.volume;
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

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeAuthModal();
      closeCustomStationModal();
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
