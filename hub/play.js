(() => {
  const API_BASE = "/hub-api";
  const SESSION_KEY = "party-hub-session-v1";
  const ROLE_KEY = "party-hub-role-v1";
  const SKIN_KEY = "party-hub-skin-v1";

  const GAME_META = {
    werewolf:   { name: "狼人杀（联机版）", min: 4, art: "/assets/cards/werewolf-king.jpg", tip: "4~10 人 · 6人默认2狼+预+女巫+2民 · 大屏引导+手机大按钮" },
    onuw:       { name: "极速一夜狼人（联机版）", min: 3, art: "/assets/cards/werewolf-witch.jpg", tip: "3~8 人 · 5分钟一局零淘汰 · 强盗/捣蛋鬼/预言家/失眠者" },
    undercover: { name: "谁是卧底（联机版）", min: 3, art: "/assets/cards/undercover.jpg", tip: "3~10 人 · 3D 翻牌看词 · 大按钮投票" },
    avalon:     { name: "阿瓦隆（联机版）", min: 5, art: "/assets/cards/avalon-cover.jpg", tip: "5~10 人 · 6人黄金局 · 专属视野与终局刺杀" },
    holdem:     { name: "德州扑克（联机版）", min: 2, art: "/assets/cards/holdem.jpg", tip: "2~8 人 · 大屏发公共牌 · 手机按住偷看底牌 · 自动比牌" },
    wits:       { name: "神算大富翁（联机版）", min: 2, art: "/assets/cards/wits-cover.jpg", tip: "2~10 人 · 趣味冷知识估数 + 阶梯赔率押注 · 7 题定胜负" },
    crown:      { name: "皇冠大盗（联机版）", min: 4, art: "/assets/cards/crown-cover.jpg", tip: "4~8 人 · 1~6 点掷骰同醒 · 2 分钟极速捉贼与真相时间轴" },
    taboo:      { name: "害你在心口难开（联机版）", min: 2, art: "/assets/cards/taboo.jpg", tip: "2~10 人 · 隐藏自己禁词 · 一键抓包" },
    justone:    { name: "只言片语 Just One（联机版）", min: 3, art: "/assets/cards/justone.jpg", tip: "3~10 人 · 同时写提示 · 自动消重" },
    fakeartist: { name: "假面艺术家（联机版）", min: 3, art: "/assets/cards/fakeartist.jpg", tip: "3~10 人 · 共享画布接力画一笔 · 揪出假面" },
  };

  const AVALON_ROLE_ART = {
    merlin: "/assets/cards/avalon-merlin.jpg",
    percival: "/assets/cards/avalon-percival.jpg",
    loyal: "/assets/cards/avalon-cover.jpg",
    morgana: "/assets/cards/avalon-morgana.jpg",
    assassin: "/assets/cards/avalon-assassin.jpg",
    mordred: "/assets/cards/avalon-assassin.jpg",
    oberon: "/assets/cards/avalon-morgana.jpg",
    minion: "/assets/cards/avalon-assassin.jpg",
  };
  const AVALON_ROLE_TIPS = {
    merlin: "你能看到所有红方（除莫德雷德），请暗中引导好人赢 3 轮，但切忌暴露身份以免终局被刺杀！",
    percival: "你能看到梅林与莫甘娜，请分辨谁是真梅林并帮他掩护！",
    loyal: "你没有额外视野，请通过发言和投票记录找出藏在队伍里的红方。",
    morgana: "你在派西维尔眼里像梅林，请伪装成好人先知混入任务队伍破坏任务！",
    assassin: "与红方队友配合破坏任务；若蓝方先赢 3 轮，找出并刺杀梅林即可翻盘！",
    mordred: "梅林看不到你！你是红方最隐蔽的潜伏者。",
    oberon: "你是红方孤狼，不与队友互认，自行暗中破坏任务。",
    minion: "配合红方队友混入任务队伍并投出任务失败卡！",
  };

  const WW_ROLE_ART = {
    wolf: "/assets/cards/werewolf-king.jpg",
    seer: "/assets/cards/werewolf-seer.jpg",
    witch: "/assets/cards/werewolf-witch.jpg",
    guard: "/assets/cards/werewolf-king.jpg",
    hunter: "/assets/cards/werewolf-witch.jpg",
    villager: "/assets/cards/werewolf-seer.jpg",
  };
  const WW_ROLE_GUIDES = {
    wolf: "【狼人阵营】目标：夜晚刀光所有神职或所有村民。夜晚点圆桌选 1 人袭击，白天装好人混淆视听！",
    seer: "【神职·好人】目标：帮好人找出所有狼人。每晚点圆桌验 1 人查明好/狼，白天适时带队放逐狼人！",
    witch: "【神职·好人】你有一瓶解药（首夜可自救，同守同救奶穿）和一瓶毒药，看准时机救核心或毒狼！",
    guard: "【神职·好人】每晚点圆桌守护 1 名玩家免受狼刀（不可连续两晚守同一人，注意别和女巫奶穿）。",
    hunter: "【神职·好人】被狼刀死或白天被放逐时可开枪带走 1 人（注意：被女巫毒死不能开枪）。",
    villager: "【平民·好人】虽然没有夜间技能，但你的发言和白天公投至关重要！听发言揪出隐藏的狼人。",
  };

  const AVATAR_POOL = ["🦊", "🐼", "🐯", "🐸", "🦁", "🐰", "🐙", "🦄", "🐲", "🐧", "🐨", "🐻", "🦉", "🐱", "🐶", "🦖"];

  const state = {
    targetGame: new URLSearchParams(window.location.search).get("game") || "undercover",
    role: localStorage.getItem(ROLE_KEY) || "guest",
    session: null,
    room: null,
    game: null,
    socket: null,
    flipped: false,
    marks: {},
    activeMark: "evil",
    selectedIds: new Set(),
    ucIncludeBlank: false,
    wwWithGuard: false,
    wwWithHunter: false,
    witchPoisonMode: false,
    drawing: false,
    currentStroke: [],
    lastGameVer: -1,
    lastSnapHash: "",
    isLocalPreview: false,
    error: "",
    witsInput: "",
    witsDraftBets: {},
    witsRoundKey: "",
    clockOffsetMs: 0,
    lastHudAutoRefreshAt: 0,
  };

  function esc(s) {
    return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function loadSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch { return null; }
  }
  function saveSession(s) {
    state.session = s;
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  }

  async function api(path, options = {}) {
    const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
    if (state.session?.token) headers["X-Player-Token"] = state.session.token;
    const resp = await fetch(`${API_BASE}${path}`, { ...options, headers });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error || `请求失败 (${resp.status})`);
    return data;
  }

  async function refreshGame(force = false) {
    if (!state.session?.code) return;
    const isScreen = state.role === "host";
    const data = await api(`/api/rooms/${encodeURIComponent(state.session.code)}/game${isScreen ? "?view=screen" : ""}`);
    const snapHash = JSON.stringify({ r: data.room, g: data.game, role: state.role });
    if (!force && snapHash === state.lastSnapHash) return;
    state.lastSnapHash = snapHash;
    state.room = data.room;
    state.game = data.game;
    if (state.game && state.game.serverNow) {
      state.clockOffsetMs = state.game.serverNow - Date.now();
    }
    if (state.game && state.game.type) {
      state.targetGame = state.game.type;
    } else if (state.room && state.room.selectedGame) {
      const me = myPlayer();
      if (!me || !me.isHost) state.targetGame = state.room.selectedGame;
    }
    const meNow = myPlayer();
    if (meNow && meNow.isHost && !state.game && state.room && state.room.selectedGame !== state.targetGame) {
      api(`/api/rooms/${state.session.code}/settings`, {
        method: "PATCH",
        body: JSON.stringify({ selectedGame: state.targetGame }),
      }).catch(() => {});
    }
    render();
  }

  function connectSocket(code) {
    if (typeof window.io !== "function") return;
    if (state.socket) state.socket.disconnect();
    state.socket = window.io(window.location.origin, {
      path: `${API_BASE}/socket.io`,
      transports: ["websocket", "polling"],
      reconnection: true,
    });
    state.socket.on("connect", () => state.socket.emit("joinRoom", { code }));
    state.socket.on("roomUpdated", () => refreshGame());
    state.socket.on("gamePing", () => refreshGame());
  }

  async function sendAction(payload) {
    state.error = "";
    try {
      await api(`/api/rooms/${state.session.code}/game/action`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      state.selectedIds.clear();
      await refreshGame();
    } catch (err) {
      state.error = err.message;
      render();
    }
  }

  async function startSelectedGame(options = {}) {
    state.error = "";
    try {
      await api(`/api/rooms/${state.session.code}/game/start`, {
        method: "POST",
        body: JSON.stringify({ gameType: state.targetGame, options }),
      });
      state.flipped = false;
      state.selectedIds.clear();
      state.marks = {};
      await refreshGame();
    } catch (err) {
      state.error = err.message;
      render();
    }
  }

  async function rewardWinners(winnerIds, amount, note) {
    if (!winnerIds.length) return;
    try {
      await api(`/api/rooms/${state.session.code}/transactions`, {
        method: "POST",
        body: JSON.stringify({ type: "adjust", targetIds: winnerIds, amount, note }),
      });
      alert(`已为 ${winnerIds.length} 位获胜玩家每人记入 +${amount} 全局筹码！`);
    } catch (err) {
      alert(err.message);
    }
  }

  function openQr() {
    const code = state.session?.code || "";
    const url = `${window.location.origin}/play/?game=${encodeURIComponent(state.targetGame)}${code ? `&room=${encodeURIComponent(code)}` : ""}`;
    document.getElementById("play-qr-url").textContent = url;
    document.getElementById("play-qr-title").textContent = code ? `房号 ${code} · 扫码入局` : "扫码打开联机室";
    const box = document.getElementById("play-qr-box");
    box.innerHTML = "";
    if (typeof window.QRCode === "function") {
      new window.QRCode(box, { text: url, width: 200, height: 200, colorDark: "#111111", colorLight: "#ffffff" });
    }
    document.getElementById("play-qr-modal").hidden = false;
  }

  function myPlayer() {
    if (!state.room || !state.session) return null;
    return state.room.players.find((p) => p.id === state.session.playerId) || null;
  }

  function markTagHtml(pid) {
    const m = state.marks[pid];
    if (m === "good") return `<span class="tag-pill tag-good">✅ 好人</span>`;
    if (m === "evil") return `<span class="tag-pill tag-evil">🕵️ 怀疑</span>`;
    if (m === "sus")  return `<span class="tag-pill tag-sus">❓ 存疑</span>`;
    return "";
  }

  // ==================== 渲染入口 & v2.0 舞台引擎 ====================
  function applyStageTheme() {
    const gt = state.game ? state.game.type : state.targetGame;
    const isTable = ["werewolf", "onuw", "avalon", "crown"].includes(gt);
    const isFelt = gt === "holdem" || gt === "wits";
    const ph = state.game?.phase || "";
    const isDay = ["day_speak", "day_vote", "day_reveal", "discuss", "vote", "revote", "reveal", "propose", "vote_team", "ended"].includes(ph);
    document.body.className = [
      !state.game ? "stage-pop" : isTable ? "stage-table" : isFelt ? "stage-felt" : "stage-pop",
      isTable && isDay ? "stage-day" : "",
    ].filter(Boolean).join(" ");
  }

  function formatNumberDisplay(val) {
    if (val === null || val === undefined || val === "") return "";
    const s = String(val);
    const parts = s.split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return parts.join(".");
  }

  function renderRoundHud({ phaseLabel, guide, endsAt = null, totalSec = 30, extraBadge = "" }) {
    const now = Date.now() + (state.clockOffsetMs || 0);
    const remSec = endsAt ? Math.max(0, Math.ceil((endsAt - now) / 1000)) : null;
    const pct = endsAt && totalSec > 0 ? Math.max(0, Math.min(100, ((endsAt - now) / (totalSec * 1000)) * 100)) : 100;
    const urgent = remSec !== null && remSec <= 5;
    return `
      <div class="round-hud-bar" ${endsAt ? `data-hud-ends-at="${endsAt}" data-hud-total="${totalSec}"` : ""}>
        <div class="round-hud-top">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="round-hud-phase">${esc(phaseLabel)}</span>
            ${extraBadge ? `<span class="tag-pill">${esc(extraBadge)}</span>` : ""}
          </div>
          ${remSec !== null ? `<span class="round-hud-timer ${urgent ? "urgent" : ""}" data-hud-timer>⏱ ${remSec}s</span>` : ""}
        </div>
        <div class="round-hud-guide">${esc(guide)}</div>
        ${endsAt ? `<div class="round-hud-track"><div class="round-hud-fill" data-hud-fill style="width:${pct.toFixed(1)}%"></div></div>` : ""}
      </div>
    `;
  }

  /* 通用 360° 椭圆圆桌渲染器（自己在 6 点钟 + SVG 发光指向射线） */
  function mountRoundTable(container, opts) {
    if (!container) return;
    const { players, meId, aliveSet, selectedIds, lineColor = "#FF4D5A", selClass = "sel", centerHtml = "", getBadge, onSeatClick } = opts;
    container.innerHTML = `<svg class="rt-lines"></svg><div class="rt-oval">${centerHtml}</div>`;
    const svg = container.querySelector(".rt-lines");

    // 把自己排到索引 0（6 点钟位置），其余严格顺时针保持相对顺序
    const myIdx = Math.max(0, players.findIndex((p) => p.id === meId));
    const ordered = [...players.slice(myIdx), ...players.slice(0, myIdx)];

    const layout = () => {
      container.querySelectorAll(".rt-seat").forEach((n) => n.remove());
      const W = container.clientWidth || 340;
      const H = container.clientHeight || 340;
      const isPad = state.role === "host";
      const rx = Math.min(W * 0.41, isPad ? 275 : 158);
      const ry = Math.min(H * 0.40, isPad ? 205 : 162);
      const cx = W / 2;
      const cy = H / 2;
      const coords = {};

      ordered.forEach((p, idx) => {
        const ang = Math.PI / 2 + (idx / Math.max(1, ordered.length)) * Math.PI * 2;
        const x = cx + Math.cos(ang) * rx;
        const y = cy + Math.sin(ang) * ry;
        coords[p.id] = { x, y };

        const dead = aliveSet && !aliveSet.has(p.id);
        const sel = selectedIds && selectedIds.has(p.id);
        const isMe = p.id === meId;
        const badge = getBadge ? getBadge(p) : null;
        const el = document.createElement("div");
        el.className = `rt-seat ${isMe ? "is-me" : ""} ${sel ? selClass : ""} ${dead ? "dead" : ""}`;
        el.style.left = `${x}px`;
        el.style.top = `${y}px`;
        el.innerHTML = `
          <div class="rt-ring">
            <span class="rt-no">${p.seat}</span>
            <span>${dead ? "💀" : esc(p.avatar)}</span>
            ${badge ? `<span class="rt-mark ${badge.cls || ""}">${esc(badge.text)}</span>` : ""}
          </div>
          <div class="rt-name">${esc(p.name)}</div>
        `;
        if (onSeatClick && !dead) {
          el.onclick = () => {
            if (window.PartySFX) window.PartySFX.tap();
            onSeatClick(p);
          };
        }
        container.appendChild(el);
      });

      // 绘制自己 -> 选中目标的发光射线
      const targets = selectedIds ? [...selectedIds].filter((id) => id !== meId && coords[id]) : [];
      if (coords[meId] && targets.length) {
        const a = coords[meId];
        svg.innerHTML = `
          <defs><marker id="rt-ar" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 1 L10 5 L0 9z" fill="${lineColor}"/></marker></defs>
          ${targets.map((tid) => {
            const b = coords[tid];
            return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${lineColor}" stroke-width="3" stroke-dasharray="7 6" stroke-linecap="round" opacity="0.9" marker-end="url(#rt-ar)"/>`;
          }).join("")}
        `;
      } else {
        svg.innerHTML = "";
      }
    };
    requestAnimationFrame(layout);
  }

  function render() {
    applyStageTheme();
    const pill = document.getElementById("play-room-pill");
    const realMe = myPlayer();
    const screenOnly = Boolean(state.session?.isScreenOnly || (state.role === "host" && !realMe && state.room));
    const me = realMe || (screenOnly ? { id: "__screen__", name: "大屏展示", avatar: "📺", seat: 0, isHost: false, isScreenOnly: true } : null);
    pill.textContent = state.room && me
      ? (me.isScreenOnly ? `📺 大屏观战 · #${state.room.code}` : `${me.avatar} 我是 ${me.seat || "?"}号 ${me.name} · #${state.room.code}`)
      : "未入房";

    document.querySelectorAll("#play-role-switch .role-btn").forEach((b) => b.classList.toggle("active", b.dataset.role === state.role));

    const root = document.getElementById("play-root");
    if (!state.room || !me) {
      renderJoinGate(root);
      return;
    }
    if (!state.game || state.game.type !== state.targetGame) {
      renderLobbyRoom(root, me);
      return;
    }

    const g = state.game;
    if (g.type === "werewolf") renderWerewolf(root, g, me);
    else if (g.type === "onuw") renderOnuw(root, g, me);
    else if (g.type === "undercover") renderUndercover(root, g, me);
    else if (g.type === "avalon") renderAvalon(root, g, me);
    else if (g.type === "holdem") renderHoldem(root, g, me);
    else if (g.type === "wits") renderWits(root, g, me);
    else if (g.type === "crown") renderCrown(root, g, me);
    else if (g.type === "taboo") renderTaboo(root, g, me);
    else if (g.type === "justone") renderJustOne(root, g, me);
    else if (g.type === "fakeartist") renderFakeArtist(root, g, me);
  }

  let joinDigits = null;
  function renderJoinGate(root) {
    const meta = GAME_META[state.targetGame] || GAME_META.werewolf;
    const urlRoom = (new URLSearchParams(window.location.search).get("room") || "").replace(/\D/g, "").slice(0, 4);
    if (joinDigits === null) joinDigits = urlRoom ? urlRoom.split("") : [];
    const isPad = state.role === "host";

    root.innerHTML = `
      <div class="arc-kp-wrap" style="${isPad ? "max-width:520px;margin-top:26px;" : ""}">
        <div style="text-align:center;">
          <div style="font-size:11px;font-weight:900;letter-spacing:1.5px;color:#b45309;">${isPad ? "📺 PAD 大屏模式 · 免占位只展示游戏进度" : "🎮 零表单极速入房"}</div>
          <h2 class="serif" style="font-size:${isPad ? "30px" : "24px"};font-weight:900;margin:4px 0;">${esc(meta.name)}</h2>
          <p style="font-size:12.5px;color:#52525b;">${isPad ? "输入 4 位房号直接投屏：不占用玩家座位、不发身份牌，专供全场看进度与倒计时" : `${esc(meta.tip)} · 按 4 位房号直接进桌`}</p>
        </div>
        ${state.error ? `<div class="rw-alert" style="margin-top:10px;">${esc(state.error)}</div>` : ""}
        <div class="arc-kp-slots">
          ${[0, 1, 2, 3].map((i) => `<div class="arc-kp-slot ${joinDigits[i] ? "filled" : ""}">${joinDigits[i] || ""}</div>`).join("")}
        </div>
        <div class="arc-kp-grid">
          ${["1","2","3","4","5","6","7","8","9","del","0","go"].map((k) => {
            const cls = k === "del" ? "del" : k === "go" ? "go" : "";
            const txt = k === "del" ? "⌫ 删除" : k === "go" ? (isPad ? "大屏投屏 →" : "加入 →") : k;
            return `<button class="arc-kp-key ${cls}" data-k="${k}" type="button">${txt}</button>`;
          }).join("")}
        </div>
        ${isPad
          ? `<div style="margin-top:12px;text-align:center;font-size:12px;color:#64748b;font-weight:700;">💡 先用任意一台手机点「创建新房间」，再把 4 位房号输到这里即可同步大屏</div>`
          : `<button class="arc-btn gold full" id="g-btn-create" type="button" style="margin-top:12px;">➕ 没有房号？直接创建新房间</button>`}
      </div>
    `;

    let joiningBusy = false;
    const doJoin = async () => {
      if (joiningBusy) return;
      joiningBusy = true;
      try {
        const code = joinDigits.join("");
        if (code.length < 4) throw new Error("请先按满 4 位房间号" + (isPad ? "" : "，或点下方直接开新房"));
        if (isPad) {
          // 大屏模式免占位：仅校验房间存在，不调 /join、不占座位！
          const d = await api(`/api/rooms/${encodeURIComponent(code)}`);
          if (window.PartySFX) window.PartySFX.pop();
          saveSession({ code: d.room.code, isScreenOnly: true, token: null, playerId: null });
          if (d.room.activeGameType) state.targetGame = d.room.activeGameType;
          else if (d.room.selectedGame) state.targetGame = d.room.selectedGame;
          connectSocket(d.room.code);
          await refreshGame(true);
          return;
        }
        const deviceId = window.getPartyDeviceId ? window.getPartyDeviceId() : "";
        const saved = loadSession();
        const tok = saved && saved.code === code ? saved.token : undefined;
        const d = await api(`/api/rooms/${encodeURIComponent(code)}/join`, {
          method: "POST",
          body: JSON.stringify({ token: tok, deviceId, playerName: "" }),
        });
        if (window.PartySFX) window.PartySFX.pop();
        saveSession({ code: d.room.code, token: d.me.token, playerId: d.me.id });
        if (d.room.activeGameType) state.targetGame = d.room.activeGameType;
        connectSocket(d.room.code);
        await refreshGame(true);
      } catch (e) {
        if (window.PartySFX) window.PartySFX.slam();
        state.error = e.message;
        render();
      } finally {
        joiningBusy = false;
      }
    };

    root.querySelectorAll(".arc-kp-key").forEach((b) => {
      b.onclick = () => {
        const k = b.dataset.k;
        state.error = "";
        if (k === "del") {
          if (window.PartySFX) window.PartySFX.tap();
          joinDigits.pop();
          render();
        } else if (k === "go") {
          doJoin();
        } else if (joinDigits.length < 4) {
          if (window.PartySFX) window.PartySFX.tap();
          joinDigits.push(k);
          render();
        }
      };
    });

    const btnCreate = root.querySelector("#g-btn-create");
    if (btnCreate) {
      btnCreate.onclick = async () => {
        if (joiningBusy) return;
        joiningBusy = true;
        try {
          if (window.PartySFX) window.PartySFX.pop();
          const deviceId = window.getPartyDeviceId ? window.getPartyDeviceId() : "";
          const d = await api("/api/rooms", { method: "POST", body: JSON.stringify({ playerName: "", deviceId }) });
          saveSession({ code: d.room.code, token: d.me.token, playerId: d.me.id });
          connectSocket(d.room.code);
          await refreshGame(true);
        } catch (e) { state.error = e.message; render(); } finally { joiningBusy = false; }
      };
    }
  }

  function renderLobbyRoom(root, me) {
    const meta = GAME_META[state.targetGame] || GAME_META.undercover;
    const realPlayers = state.room.players.filter((p) => !p.isVirtual).sort((a, b) => (a.seat || 99) - (b.seat || 99));
    root.innerHTML = `
      <div class="stage-hero is-day">
        <img class="stage-hero-art" src="${esc(meta.art)}" alt="" />
        <div class="stage-hero-main">
          <div class="play-kicker">ROOM #${esc(state.room.code)} · 准备入座</div>
          <div class="play-title serif">${esc(meta.name)}</div>
          <div class="play-desc">${esc(meta.tip)}（点击座位号可对齐现实顺时针位置）</div>
        </div>
        <div class="rw-row" style="flex-direction:column;align-items:flex-end;">
          ${state.isLocalPreview ? `
            <div class="rw-row">
              <button class="btn btn-sm btn-gold" id="btn-add-1-bot" type="button">🤖 +1 机器人</button>
              <button class="btn btn-sm btn-gold" id="btn-fill-bots" type="button">补满 6 人</button>
              <button class="btn btn-sm" id="btn-clear-bots" type="button">清空机器人</button>
            </div>
          ` : ""}
          <div class="rw-row">
            <button class="btn btn-sm btn-gold" id="btn-invite-play" type="button">📱 扫码拉人</button>
            <button class="btn btn-sm" id="btn-shuffle-seat" type="button">🎲 打乱座位</button>
          </div>
        </div>
      </div>

      ${state.error ? `<div class="rw-alert">${esc(state.error)}</div>` : ""}

      ${me.isScreenOnly ? `
        <div class="rw-panel" style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 18px;border:2.5px solid var(--arc-gold);background:rgba(255,210,63,0.12);">
          <div>
            <div style="font-size:12px;color:var(--arc-gold);font-weight:900;letter-spacing:1px;">📺 大屏观战中（免占位 · 不发身份牌）</div>
            <div style="font-size:22px;font-weight:900;margin-top:4px;">房号 #${esc(state.room.code)} · 等待房主手机开局</div>
          </div>
          <button class="arc-btn gold" id="btn-screen-exit" type="button">切换房号</button>
        </div>
      ` : `
        <div class="rw-panel" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;border-color:var(--arc-gold);">
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="width:44px;height:44px;border-radius:50%;background:#182034;border:2.5px solid var(--arc-gold);display:flex;align-items:center;justify-content:center;font-size:24px;">${esc(me.avatar)}</div>
            <div>
              <div style="font-size:11px;color:var(--arc-gold);font-weight:900;">你的专属席位（1人1号不重复）</div>
              <div style="font-size:17px;font-weight:900;">${me.seat} 号 · ${esc(me.name)} ${me.isHost ? "👑房主" : ""}</div>
            </div>
          </div>
          <button class="arc-btn gold sm" id="btn-edit-me" type="button">✏️ 改名 / 换头像</button>
        </div>
      `}

      <div class="rw-panel">
        <h3><span>圆桌顺时针座位（已入座 ${realPlayers.length} 人，本游戏至少需 ${meta.min} 人）</span></h3>
        <div class="seat-grid">
          ${realPlayers.map((p) => `
            <div class="seat-btn ${p.id === me.id ? "sel" : ""}" data-seat="${p.seat}" style="cursor:pointer;">
              <div class="seat-top">
                <span class="seat-no">${p.seat} 号位</span>
                <div class="rw-row" style="gap:4px;">
                  ${p.id === me.id ? `<span class="tag-pill tag-good">我</span>` : `<span class="tag-pill">换座</span>`}
                  ${me.isHost && p.id !== me.id ? `<button class="btn btn-sm btn-kick" data-kick="${p.id}" type="button" style="min-width:34px;min-height:34px;padding:4px 8px;font-size:14px;font-weight:900;background:rgba(239,68,68,0.3);color:#ff7b89;border:1.5px solid rgba(239,68,68,0.6);border-radius:9px;" title="移出房间">✕</button>` : ""}
                </div>
              </div>
              <div class="seat-name">${esc(p.avatar)} ${esc(p.name)}</div>
            </div>
          `).join("")}
        </div>
        ${state.targetGame === "undercover" ? `
          <div style="display:flex;gap:8px;margin:10px 0;">
            <button class="arc-btn sm ${state.ucIncludeBlank ? "gold" : "dark"}" id="btn-opt-blank" type="button" style="flex:1;">
              ${state.ucIncludeBlank ? "✅ 已开启：含 1 名白板（5人+生效）" : "🃏 点此开启白板（当前不含白板）"}
            </button>
          </div>
        ` : state.targetGame === "werewolf" ? `
          <div style="display:flex;gap:8px;margin:10px 0;flex-wrap:wrap;">
            <button class="arc-btn sm ${state.wwWithGuard ? "gold" : "dark"}" id="btn-opt-guard" type="button">${state.wwWithGuard ? "✅ 含守卫" : "⬜ 加守卫"}</button>
            <button class="arc-btn sm ${state.wwWithHunter ? "gold" : "dark"}" id="btn-opt-hunter" type="button">${state.wwWithHunter ? "✅ 含猎人" : "⬜ 加猎人"}</button>
          </div>
        ` : ""}
        ${me.isScreenOnly ? "" : `
          <button class="arc-btn gold full" id="btn-start-game" style="font-size:17px;padding:15px;" ${realPlayers.length < meta.min ? "disabled" : ""}>
            🚀 开始 ${esc(meta.name)}
          </button>
        `}
      </div>

      ${state.game ? `
        <div class="rw-panel" style="text-align:center;">
          <p style="font-size:13px;color:var(--text-muted);margin-bottom:10px;">房间当前正在进行：${esc(GAME_META[state.game.type]?.name || state.game.type)}</p>
          <button class="btn btn-gold" id="btn-enter-running" type="button">直接进入正在进行的游戏</button>
        </div>
      ` : ""}
    `;

    root.querySelector("#btn-invite-play").onclick = openQr;
    const btnEditMe = root.querySelector("#btn-edit-me");
    if (btnEditMe) {
      btnEditMe.onclick = () => {
        document.getElementById("play-rename-modal")?.remove();
        const takenAvatars = new Set(state.room.players.filter((p) => p.id !== me.id).map((p) => p.avatar));
        let pickedAva = me.avatar;
        const m = document.createElement("div");
        m.id = "play-rename-modal";
        m.className = "modal-backdrop";
        m.innerHTML = `
          <div class="arc-kp-wrap" style="max-width:390px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
              <strong style="font-size:16px;">✏️ 修改昵称 & 选专属头像</strong>
              <button class="arc-btn sm" id="rn-x" type="button">✕</button>
            </div>
            <input class="rw-input" id="rn-inp" maxlength="16" value="${esc(me.name)}" placeholder="输入独特昵称（不可重名）" style="background:#fff;color:#121212;border:3px solid #121212;margin-bottom:10px;" />
            <div style="font-size:11.5px;font-weight:800;color:#52525b;margin-bottom:6px;">选一只小动物（灰显=已被他人选用）：</div>
            <div id="rn-avas" style="display:grid;grid-template-columns:repeat(8,1fr);gap:5px;margin-bottom:10px;">
              ${AVATAR_POOL.map((a) => {
                const used = takenAvatars.has(a);
                const sel = a === pickedAva;
                return `<button type="button" data-ava="${a}" ${used ? "disabled" : ""} style="height:38px;border-radius:10px;border:2.5px solid ${sel ? "#121212" : "rgba(0,0,0,0.18)"};background:${sel ? "#FFD23F" : used ? "#e2e8f0" : "#fff"};opacity:${used ? "0.32" : "1"};filter:${used ? "grayscale(1)" : "none"};font-size:20px;cursor:${used ? "not-allowed" : "pointer"};">${a}</button>`;
              }).join("")}
            </div>
            <div id="rn-err" style="color:#dc2626;font-size:12px;font-weight:800;min-height:16px;margin-bottom:8px;"></div>
            <button class="arc-btn gold full" id="rn-ok" type="button">✅ 保存昵称与头像</button>
          </div>
        `;
        document.body.appendChild(m);
        m.querySelector("#rn-x").onclick = () => m.remove();
        m.onclick = (e) => { if (e.target === m) m.remove(); };
        m.querySelectorAll("[data-ava]").forEach((ab) => {
          ab.onclick = () => {
            if (ab.disabled) return;
            pickedAva = ab.dataset.ava;
            if (window.PartySFX) window.PartySFX.tap();
            m.querySelectorAll("[data-ava]").forEach((x) => {
              const isS = x.dataset.ava === pickedAva;
              x.style.background = isS ? "#FFD23F" : x.disabled ? "#e2e8f0" : "#fff";
              x.style.borderColor = isS ? "#121212" : "rgba(0,0,0,0.18)";
            });
          };
        });
        m.querySelector("#rn-ok").onclick = async () => {
          const val = m.querySelector("#rn-inp").value.trim().slice(0, 16);
          const errEl = m.querySelector("#rn-err");
          if (!val) { errEl.textContent = "昵称不能为空"; return; }
          try {
            await api(`/api/rooms/${state.session.code}/profile`, {
              method: "PATCH",
              body: JSON.stringify({ name: val, avatar: pickedAva }),
            });
            if (window.PartySFX) window.PartySFX.pop();
            m.remove();
            await refreshGame(true);
          } catch (err) {
            if (window.PartySFX) window.PartySFX.slam();
            errEl.textContent = err.message;
          }
        };
      };
    }
    const bOptB = root.querySelector("#btn-opt-blank");
    if (bOptB) bOptB.onclick = () => { if (window.PartySFX) window.PartySFX.tap(); state.ucIncludeBlank = !state.ucIncludeBlank; render(); };
    const bOptG = root.querySelector("#btn-opt-guard");
    if (bOptG) bOptG.onclick = () => { if (window.PartySFX) window.PartySFX.tap(); state.wwWithGuard = !state.wwWithGuard; render(); };
    const bOptH = root.querySelector("#btn-opt-hunter");
    if (bOptH) bOptH.onclick = () => { if (window.PartySFX) window.PartySFX.tap(); state.wwWithHunter = !state.wwWithHunter; render(); };
    const btnAdd1 = root.querySelector("#btn-add-1-bot");
    if (btnAdd1) {
      btnAdd1.onclick = async () => {
        await api(`/api/rooms/${state.session.code}/bots/fill`, { method: "POST", body: JSON.stringify({ count: realPlayers.length + 1 }) });
        await refreshGame();
      };
    }
    const btnBots = root.querySelector("#btn-fill-bots");
    if (btnBots) {
      btnBots.onclick = async () => {
        await api(`/api/rooms/${state.session.code}/bots/fill`, { method: "POST", body: JSON.stringify({ count: 6 }) });
        await refreshGame();
      };
    }
    const btnClrBots = root.querySelector("#btn-clear-bots");
    if (btnClrBots) {
      btnClrBots.onclick = async () => {
        await api(`/api/rooms/${state.session.code}/bots/clear`, { method: "POST" });
        await refreshGame();
      };
    }
    root.querySelectorAll(".btn-kick").forEach((b) => {
      b.onclick = async (e) => {
        e.stopPropagation();
        await api(`/api/rooms/${state.session.code}/players/${b.dataset.kick}`, { method: "DELETE" });
        await refreshGame();
      };
    });
    root.querySelector("#btn-shuffle-seat").onclick = async () => {
      await api(`/api/rooms/${state.session.code}/seat`, { method: "PATCH", body: JSON.stringify({ shuffle: true }) });
      await refreshGame();
    };
    root.querySelectorAll(".seat-btn[data-seat]").forEach((b) => {
      b.onclick = async (e) => {
        if (e.target.closest(".btn-kick")) return;
        await api(`/api/rooms/${state.session.code}/seat`, { method: "PATCH", body: JSON.stringify({ seat: Number(b.dataset.seat) }) });
        await refreshGame();
      };
    });
    const btnScreenExit = root.querySelector("#btn-screen-exit");
    if (btnScreenExit) btnScreenExit.onclick = () => { saveSession(null); state.room = null; state.game = null; joinDigits = []; render(); };
    const btnStartGame = root.querySelector("#btn-start-game");
    if (btnStartGame) {
      btnStartGame.onclick = () => {
        startSelectedGame({
          includeBlank: state.ucIncludeBlank,
          withGuard: state.wwWithGuard,
          withHunter: state.wwWithHunter,
        });
      };
    }
    const btnRun = root.querySelector("#btn-enter-running");
    if (btnRun) btnRun.onclick = () => { state.targetGame = state.game.type; render(); };
  }

  // ==================== 0. 狼人杀（Demo 级双端原生联机） ====================
  function renderWerewolf(root, g, me) {
    const isScreen = state.role === "host";
    const aliveSet = new Set(g.aliveIds);
    const amAlive = aliveSet.has(me.id);

    const phaseMeta = {
      deal:        { art: "/assets/cards/werewolf-king.jpg",  cls: "",        k: `DAY ${g.day} · 发放底牌`, t: "请全员在手机 3D 翻牌看身份", d: `已记住身份：${g.readyIds.length} / ${g.aliveIds.length} 人` },
      night_wolf:  { art: "/assets/cards/werewolf-king.jpg",  cls: "is-wolf", k: `NIGHT ${g.day} · 狼人行动`, t: "天黑请闭眼 · 狼人请睁眼", d: "狼人阵营请在手机锁定今晚袭击目标，其余玩家请闭眼。" },
      night_guard: { art: "/assets/cards/werewolf-king.jpg",  cls: "",        k: `NIGHT ${g.day} · 守卫行动`, t: "守卫请睁眼 · 选择守护目标", d: "守卫选择今晚保护的玩家（不可连续两晚守护同一人）。" },
      night_seer:  { art: "/assets/cards/werewolf-seer.jpg",  cls: "",        k: `NIGHT ${g.day} · 预言家行动`, t: "预言家请睁眼 · 查验身份", d: "预言家在手机点选一名玩家，3D 翻牌揭示其阵营。" },
      night_witch: { art: "/assets/cards/werewolf-witch.jpg", cls: "",        k: `NIGHT ${g.day} · 女巫行动`, t: "女巫请睁眼 · 决定用药", d: "女巫查看昨夜倒牌情况，决定是否使用解药或毒药。" },
      day_speak:   { art: "/assets/cards/werewolf-seer.jpg",  cls: "is-day",  k: `DAY ${g.day} · 轮流发言`, t: g.lastNightDeaths.length ? `天亮了 · 昨夜 ${g.lastNightDeaths.map((x) => x.seat + "号" + x.name).join("、")} 倒牌` : "天亮了 · 昨晚是平安夜", d: `起始发言：${(g.players.find((x) => x.id === g.speakStartId)?.seat || 1)}号顺时针。听发言时可在手机随手打私密标记！` },
      day_vote:    { art: "/assets/cards/werewolf-king.jpg",  cls: "is-day",  k: `DAY ${g.day} · 放逐投票`, t: "全员大按钮放逐投票", d: `已投票：${g.votedIds.length} / ${g.aliveIds.length} 人（投完大屏统一亮票）` },
      day_reveal:  { art: "/assets/cards/werewolf-king.jpg",  cls: "is-day",  k: `DAY ${g.day} · 亮票结果`, t: g.lastVoteReveal?.isTie ? "平票！本轮无人出局" : `${g.lastVoteReveal?.eliminatedName || "无人"} 被放逐出局`, d: "准备进入下一个夜晚。" },
      hunter_shoot:{ art: "/assets/cards/werewolf-witch.jpg", cls: "is-wolf", k: "SPECIAL · 猎人发动技能", t: "猎人亮牌 · 选择开枪带走一人", d: "猎人出局且未中毒，可在手机选择带走目标或放弃开枪。" },
      ended:       { art: "/assets/cards/werewolf-king.jpg",  cls: "is-day",  k: "GAME OVER · 本局结束", t: g.winner === "good" ? "🎉 好人阵营大获全胜！" : "🐺 狼人阵营获胜！", d: g.winReason },
    }[g.phase] || { art: "/assets/cards/werewolf-king.jpg", cls: "", k: "WEREWOLF", t: "狼人杀进行中", d: "" };

    const heroHtml = `
      <div class="stage-hero ${phaseMeta.cls}">
        <img class="stage-hero-art" src="${phaseMeta.art}" alt="" />
        <div class="stage-hero-main">
          <div class="play-kicker">${esc(phaseMeta.k)}</div>
          <div class="play-title serif">${esc(phaseMeta.t)}</div>
          <div class="play-desc">${esc(phaseMeta.d)}</div>
        </div>
        <div class="rw-row" style="flex-direction:column;align-items:flex-end;">
          ${!isScreen && g.myRoleName ? `<button class="btn btn-sm btn-gold" id="ww-peek" type="button">👁️ 按住看底牌</button>` : ""}
          <button class="btn btn-sm" id="btn-end-game" type="button">结束返回</button>
        </div>
      </div>
      ${state.error ? `<div class="rw-alert">${esc(state.error)}</div>` : ""}
    `;

    let bodyHtml = "";
    if (g.phase === "deal") {
      bodyHtml = isScreen ? `
        <div class="rw-panel">
          <h3><span>大屏看牌进度（${g.readyIds.length}/${g.aliveIds.length}）</span></h3>
          <div class="seat-grid">${g.players.map((p) => `<div class="seat-btn"><div class="seat-top"><span class="seat-no">${p.seat}号</span><span class="tag-pill ${g.readyIds.includes(p.id) ? "tag-good" : ""}">${g.readyIds.includes(p.id) ? "已就绪" : "看牌中"}</span></div><div class="seat-name">${esc(p.avatar)} ${esc(p.name)}</div></div>`).join("")}</div>
          <button class="big-cta btn-gold" id="ww-force-night">跳过等待 · 天黑请闭眼 ➡</button>
        </div>
      ` : `
        <div class="rw-panel" style="text-align:center;">
          <div class="secret-wrap" id="ww-flip-box" style="--card-art:url('${WW_ROLE_ART[g.myRole] || "/assets/cards/werewolf-king.jpg"}')">
            <div class="secret-inner ${state.flipped ? "flipped" : ""}">
              <div class="secret-face secret-front">
                <div class="serif" style="font-size:20px;font-weight:900;color:var(--accent);">${me.seat} 号身份底牌</div>
                <div style="font-size:12px;color:#d6c7bc;margin-top:4px;">轻点 3D 翻开查看身份 ↻</div>
              </div>
              <div class="secret-face secret-back">
                <div style="font-size:12px;color:#7a6a58;margin-bottom:6px;">你的本局底牌</div>
                <div class="serif" style="font-size:32px;font-weight:900;color:${g.myRole === "wolf" ? "#b91c1c" : "#1d4ed8"};">${esc(g.myRoleName || "")}</div>
                <div class="role-guide-box">${esc(WW_ROLE_GUIDES[g.myRole] || "")}</div>
                ${g.wolfTeammates?.length ? `<div style="margin-top:8px;font-size:12.5px;color:#b91c1c;"><b>狼队友：</b>${g.wolfTeammates.map((id) => { const x = g.players.find((p) => p.id === id); return `${x?.seat}号${x?.name}`; }).join("、")}</div>` : ""}
              </div>
            </div>
          </div>
          <button class="big-cta btn-gold" id="ww-ready" ${g.readyIds.includes(me.id) ? "disabled" : ""}>${g.readyIds.includes(me.id) ? "✅ 已记住，等待其他玩家..." : "✅ 我已记住身份"}</button>
        </div>
      `;
    } else if (["night_wolf", "night_guard", "night_seer", "night_witch"].includes(g.phase)) {
      const needRole = g.phase.split("_")[1];
      const isMyTurn = !isScreen && amAlive && g.myRole === needRole;

      if (isScreen) {
        bodyHtml = `
          <div class="rw-panel">
            <h3><span>🌙 夜晚行动中 · 大屏隐藏所有私密目标</span></h3>
            <div class="seat-grid">${g.players.map((p) => `<div class="seat-btn ${!aliveSet.has(p.id) ? "dead" : ""}"><div class="seat-top"><span class="seat-no">${p.seat}号</span>${!aliveSet.has(p.id) ? `<div class="out-stamp">OUT</div>` : `<span class="tag-pill">闭眼中</span>`}</div><div class="seat-name">${esc(p.avatar)} ${esc(p.name)}</div></div>`).join("")}</div>
          </div>
        `;
      } else if (!isMyTurn) {
        bodyHtml = `
          <div class="sleep-screen">
            <div class="serif" style="font-size:22px;font-weight:800;color:var(--accent);margin-bottom:8px;">🌙 请闭眼休息</div>
            <p style="font-size:13px;">当前为「${esc(phaseMeta.t)}」，你的身份是 <b>${esc(g.myRoleName || "观察者")}</b>，屏幕已防窥暗化，轮到你时会自动亮起。</p>
          </div>
        `;
      } else if (g.phase === "night_wolf" || g.phase === "night_guard" || g.phase === "night_seer" || g.phase === "night_witch") {
        const roleArt = WW_ROLE_ART[g.myRole] || "/assets/cards/werewolf-king.jpg";
        const vic = g.players.find((x) => x.id === g.witchVictimId);
        const canHeal = !g.witchHealUsed && Boolean(vic) && (vic.id !== me.id || g.canWitchSelfSave);
        let actionBtns = "";
        if (g.phase === "night_wolf") {
          actionBtns = `<button class="arc-btn red full" id="ww-wolf-ok" ${!state.selectedIds.size ? "disabled" : ""}>🩸 确认今晚袭击选中玩家</button>`;
        } else if (g.phase === "night_guard") {
          actionBtns = `<div class="cta-2"><button class="arc-btn green full" id="ww-guard-ok" ${!state.selectedIds.size ? "disabled" : ""}>🛡️ 确认守护</button><button class="arc-btn dark full" id="ww-guard-skip">今晚空守</button></div>`;
        } else if (g.phase === "night_seer") {
          actionBtns = `<button class="arc-btn blue full" id="ww-seer-ok" ${!state.selectedIds.size ? "disabled" : ""}>🔮 查验选中玩家身份</button>`;
        } else if (g.phase === "night_witch") {
          actionBtns = `
            <div class="cta-2">
              <button class="arc-btn green sm full" id="ww-heal-ok" ${!canHeal ? "disabled" : ""}>💊 救 ${vic ? vic.seat + "号" : "无人"}${g.witchHealUsed ? "(已用)" : ""}</button>
              <button class="arc-btn red sm full" id="ww-poison-ok" ${g.witchPoisonUsed || !state.selectedIds.size ? "disabled" : ""}>☠️ 毒选中${g.witchPoisonUsed ? "(已用)" : ""}</button>
            </div>
            <button class="arc-btn dark sm full" id="ww-witch-skip">本晚不用药 · 跳过</button>
          `;
        }
        bodyHtml = `
          <div class="rt-arena" id="ww-rt-arena"></div>
          <div class="rt-dock">
            <div class="arc-peek-card" id="ww-peek-art">
              <div class="arc-peek-bg" style="background-image:url('${roleArt}')"></div>
              <div class="arc-peek-cover"><div style="font-size:24px;">🎴</div><div style="font-size:10.5px;font-weight:900;color:var(--arc-gold);margin-top:4px;">按住掀角<br/>看原画底牌</div></div>
              <div class="arc-peek-label">${esc(g.myRoleName || "")}</div>
            </div>
            <div style="flex:1;display:flex;flex-direction:column;gap:7px;">
              <div class="role-guide-pill">${esc(WW_ROLE_GUIDES[g.myRole] || "")}</div>
              ${actionBtns}
            </div>
          </div>
        `;
      }
    } else if (g.phase === "day_speak" || g.phase === "day_vote") {
      const roleArt = WW_ROLE_ART[g.myRole] || "/assets/cards/werewolf-king.jpg";
      bodyHtml = `
        <div class="rt-arena" id="ww-rt-arena"></div>
        ${!isScreen ? `
          <div class="rt-dock">
            <div class="arc-peek-card" id="ww-peek-art">
              <div class="arc-peek-bg" style="background-image:url('${roleArt}')"></div>
              <div class="arc-peek-cover"><div style="font-size:24px;">🎴</div><div style="font-size:11px;font-weight:900;color:var(--arc-gold);margin-top:4px;">按住掀角<br/>看原画底牌</div></div>
              <div class="arc-peek-label">${esc(g.myRoleName || "观察者")}</div>
            </div>
            <div style="flex:1;display:flex;flex-direction:column;gap:8px;">
              ${g.phase === "day_speak" ? `
                <div class="mark-bar" style="margin-bottom:0;">
                  <button class="mark-btn ${state.activeMark === "good" ? "active" : ""}" data-mk="good" type="button">✅ 好人</button>
                  <button class="mark-btn ${state.activeMark === "evil" ? "active" : ""}" data-mk="evil" type="button">🐺 踩狼</button>
                  <button class="mark-btn ${state.activeMark === "sus" ? "active" : ""}" data-mk="sus" type="button">❓ 存疑</button>
                  <button class="mark-btn ${state.activeMark === "clear" ? "active" : ""}" data-mk="clear" type="button">🧹 清标</button>
                </div>
                <button class="arc-btn gold full" id="ww-to-vote">发言结束 · 进入放逐投票 ➡</button>
              ` : `
                <div class="cta-2">
                  <button class="arc-btn red full" id="ww-vote-ok" ${!amAlive || !state.selectedIds.size ? "disabled" : ""}>🗳️ 投选出局</button>
                  <button class="arc-btn dark full" id="ww-vote-skip" ${!amAlive ? "disabled" : ""}>弃票</button>
                </div>
              `}
            </div>
          </div>
        ` : (g.phase === "day_speak"
          ? `<button class="arc-btn gold full" id="ww-to-vote">全员发言结束 · 进入放逐投票 ➡</button>`
          : `<button class="arc-btn gold full" id="ww-force-rev">大屏亮票结算（已投 ${g.votedIds.length}/${g.aliveIds.length}）</button>`)}
      `;
    } else if (g.phase === "day_reveal") {
      const rev = g.lastVoteReveal || {};
      const counts = rev.counts || {};
      const maxV = Math.max(1, ...Object.values(counts));
      bodyHtml = `
        <div class="rw-panel">
          <h3><span>📊 大屏放逐亮票结果</span></h3>
          ${Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([pid, cnt]) => {
            const pl = g.players.find((x) => x.id === pid);
            return `<div class="vote-bar-row"><div class="vote-bar-head"><span>${pl?.seat}号 ${esc(pl?.name || "")}${pid === rev.eliminatedId ? " · OUT" : ""}</span><span style="color:var(--accent)">${cnt} 票</span></div><div class="vote-bar-track"><div class="vote-bar-fill" style="width:${Math.round((cnt / maxV) * 100)}%"></div></div></div>`;
          }).join("") || `<p style="color:var(--text-muted);text-align:center;padding:12px;">全员弃票，平安日</p>`}
          <button class="big-cta btn-gold" style="margin-top:12px;" id="ww-next-night">🌙 进入第 ${g.day + 1} 晚 ➡</button>
        </div>
      `;
    } else if (g.phase === "hunter_shoot") {
      const isH = !isScreen && (me.id === g.pendingHunterId || me.isHost);
      bodyHtml = `
        <div class="rt-arena" id="ww-rt-arena"></div>
        ${isH ? `<div class="cta-2"><button class="arc-btn red full" id="ww-shoot-ok" ${!state.selectedIds.size ? "disabled" : ""}>🔫 开枪带走选中玩家</button><button class="arc-btn dark full" id="ww-shoot-skip">放弃开枪</button></div>` : `<p style="text-align:center;color:var(--text-muted);">等待猎人做出选择...</p>`}
      `;
    } else {
      const r = g.revealAll;
      const winIds = g.players.filter((p) => (g.winner === "wolf" ? r.roles[p.id] === "wolf" : r.roles[p.id] !== "wolf")).map((p) => p.id);
      bodyHtml = `
        <div class="rw-panel" style="text-align:center;">
          <h3 style="justify-content:center;"><span>全员身份复盘</span></h3>
          <div class="seat-grid">${g.players.map((p) => `<div class="seat-btn"><div class="seat-top"><span class="seat-no">${p.seat}号</span><span class="tag-pill ${r.roles[p.id] === "wolf" ? "tag-evil" : "tag-good"}">${esc(r.roleNames[r.roles[p.id]])}</span></div><div class="seat-name">${esc(p.avatar)} ${esc(p.name)}</div></div>`).join("")}</div>
          <div class="cta-2" style="margin-top:12px;">
            <button class="btn btn-gold" id="ww-reward" type="button">🪙 获胜阵营 +15 筹码</button>
            <button class="btn" id="ww-again" type="button">再来一局 ↻</button>
          </div>
        </div>
      `;
      setTimeout(() => {
        const b1 = root.querySelector("#ww-reward");
        if (b1) b1.onclick = () => rewardWinners(winIds, 15, `狼人杀（${g.winner === "good" ? "好人胜" : "狼人胜"}）`);
        const b2 = root.querySelector("#ww-again");
        if (b2) b2.onclick = () => startSelectedGame({});
      }, 0);
    }

    root.innerHTML = heroHtml + bodyHtml;
    root.querySelector("#btn-end-game").onclick = () => sendAction({ action: "close" });

    const peek = root.querySelector("#ww-peek");
    if (peek) {
      peek.onpointerdown = () => { peek.textContent = `底牌：${g.myRoleName}`; };
      peek.onpointerup = peek.onpointerleave = () => { peek.textContent = "👁️ 按住看底牌"; };
    }
    const flip = root.querySelector("#ww-flip-box");
    if (flip) flip.onclick = () => { state.flipped = !state.flipped; render(); };
    const rdy = root.querySelector("#ww-ready");
    if (rdy) rdy.onclick = () => { state.flipped = false; sendAction({ action: "ready" }); };
    const fNight = root.querySelector("#ww-force-night");
    if (fNight) fNight.onclick = () => sendAction({ action: "force_night" });

    root.querySelectorAll(".mark-btn").forEach((b) => { b.onclick = () => { state.activeMark = b.dataset.mk; render(); }; });
    root.querySelectorAll(".seat-btn[data-pid]").forEach((b) => {
      b.onclick = () => {
        const pid = b.dataset.pid;
        if (g.phase === "day_speak") {
          if (state.activeMark === "clear") delete state.marks[pid];
          else state.marks[pid] = state.activeMark;
          render();
        } else {
          state.selectedIds = new Set([pid]);
          render();
        }
      };
    });

    const wOk = root.querySelector("#ww-wolf-ok");
    if (wOk) wOk.onclick = () => { if (window.PartySFX?.skillFX) window.PartySFX.skillFX("claw", "暗夜狼爪已落下！"); sendAction({ action: "wolf_kill", targetId: [...state.selectedIds][0], confirm: true }); };
    const gOk = root.querySelector("#ww-guard-ok");
    if (gOk) gOk.onclick = () => { if (window.PartySFX?.skillFX) window.PartySFX.skillFX("guard", "圣盾守护已展开！"); sendAction({ action: "guard_protect", targetId: [...state.selectedIds][0] }); };
    const gSk = root.querySelector("#ww-guard-skip");
    if (gSk) gSk.onclick = () => sendAction({ action: "guard_protect", targetId: null });

    const sOk = root.querySelector("#ww-seer-ok");
    if (sOk) {
      sOk.onclick = async () => {
        const tid = [...state.selectedIds][0];
        if (window.PartySFX?.skillFX) window.PartySFX.skillFX("seer", "星盘洞察身份中...");
        await sendAction({ action: "seer_check", targetId: tid });
        const latest = state.game;
        const res = latest?.seerChecks?.[tid];
        const pl = latest?.players?.find((x) => x.id === tid);
        state.marks[tid] = res === "wolf" ? "evil" : "good";
        document.getElementById("seer-res-who").textContent = `查验对象：${pl?.seat}号 ${pl?.name || ""}`;
        const valEl = document.getElementById("seer-res-val");
        valEl.textContent = res === "wolf" ? "🐺 狼人（查杀）" : "✅ 好人（金水）";
        valEl.style.color = res === "wolf" ? "#b91c1c" : "#15803d";
        const card = document.getElementById("seer-res-card");
        card.classList.remove("flipped");
        document.getElementById("seer-res-modal").hidden = false;
        setTimeout(() => card.classList.add("flipped"), 280);
      };
    }

    const hOk = root.querySelector("#ww-heal-ok");
    if (hOk) hOk.onclick = () => { if (window.PartySFX?.skillFX) window.PartySFX.skillFX("heal", "女巫解药已救起！"); sendAction({ action: "witch_act", mode: "heal" }); };
    const pOk = root.querySelector("#ww-poison-ok");
    if (pOk) pOk.onclick = () => { if (window.PartySFX?.skillFX) window.PartySFX.skillFX("poison", "剧毒药水已泼出！"); sendAction({ action: "witch_act", mode: "poison", targetId: [...state.selectedIds][0] }); };
    const wSk = root.querySelector("#ww-witch-skip");
    if (wSk) wSk.onclick = () => sendAction({ action: "witch_act", mode: "skip" });

    const tV = root.querySelector("#ww-to-vote");
    if (tV) tV.onclick = () => { if (window.PartySFX) window.PartySFX.pop(); sendAction({ action: "to_vote" }); };
    const wwRt = root.querySelector("#ww-rt-arena");
    if (wwRt) {
      const vic = g.players.find((x) => x.id === g.witchVictimId);
      const lineColor = g.phase === "night_guard" ? "#22C55E" : g.phase === "night_seer" ? "#38BDF8" : g.phase === "day_speak" ? "#FFD23F" : "#FF4D5A";
      const selClass = g.phase === "night_seer" ? "sel-blue" : "sel";
      const cMap = {
        night_wolf: ["🐺", "狼人请睁眼", "点圆桌选 1 名袭击目标"],
        night_guard: ["🛡️", "守卫请睁眼", "点圆桌守护 1 人（禁连守）"],
        night_seer: ["🔮", "预言家验牌", "点圆桌查验 1 名玩家"],
        night_witch: ["🧪", "女巫行动", vic ? `昨夜 ${vic.seat}号${vic.name} 被刀` : "可点圆桌选人泼毒或跳过"],
        hunter_shoot: ["🔫", "猎人开枪", "点圆桌选 1 人开枪带走"],
        day_vote: ["⚖️", "白天放逐公投", `已投 ${g.votedIds.length}/${g.aliveIds.length} 人`],
        day_speak: ["☀️", `第 ${g.day} 天发言`, "点圆桌头像可贴私密标记"],
      };
      const [cIco, cTitle, cSub] = cMap[g.phase] || ["🐺", "狼人杀", ""];
      mountRoundTable(wwRt, {
        players: g.players,
        meId: me.id,
        aliveSet,
        selectedIds: state.selectedIds,
        lineColor,
        selClass,
        centerHtml: `
          <div style="font-size:30px;">${cIco}</div>
          <div style="font-size:16px;font-weight:900;color:var(--arc-gold);margin-top:3px;">${cTitle}</div>
          <div style="font-size:11px;opacity:.84;margin-top:3px;">${esc(cSub)}</div>
        `,
        getBadge: (p) => {
          if (g.phase === "night_wolf" && g.wolfTeammates?.includes(p.id)) return { cls: "wolf", text: "狼队友" };
          if (g.phase === "night_guard" && p.id === g.lastGuardTarget) return { cls: "sus", text: "昨晚守过" };
          if (g.phase === "night_seer" && g.seerChecks?.[p.id]) return g.seerChecks[p.id] === "wolf" ? { cls: "wolf", text: "已验·狼" } : { cls: "good", text: "已验·好" };
          if (g.phase === "night_witch" && p.id === g.witchVictimId) return { cls: "wolf", text: "被刀!" };
          if (g.phase === "day_vote") return g.votedIds.includes(p.id) ? { cls: "good", text: "已投" } : null;
          const m = state.marks[p.id];
          if (m === "good") return { cls: "good", text: "好人" };
          if (m === "evil") return { cls: "wolf", text: "踩狼" };
          if (m === "sus") return { cls: "sus", text: "存疑" };
          return null;
        },
        onSeatClick: (p) => {
          if (g.phase === "night_guard" && p.id === g.lastGuardTarget) return;
          if (g.phase === "night_seer" && p.id === me.id) return;
          if (g.phase === "day_speak" && !isScreen) {
            if (state.activeMark === "clear") delete state.marks[p.id];
            else state.marks[p.id] = state.activeMark;
            render();
          } else {
            state.selectedIds = new Set([p.id]);
            render();
          }
        },
      });
    }
    const wwPeekArt = root.querySelector("#ww-peek-art");
    if (wwPeekArt && window.PartySFX) window.PartySFX.bindPeek(wwPeekArt);
    const vOk = root.querySelector("#ww-vote-ok");
    if (vOk) vOk.onclick = () => sendAction({ action: "vote", targetId: [...state.selectedIds][0] });
    const vSk = root.querySelector("#ww-vote-skip");
    if (vSk) vSk.onclick = () => sendAction({ action: "vote", targetId: "skip" });
    const fRv = root.querySelector("#ww-force-rev");
    if (fRv) fRv.onclick = () => sendAction({ action: "force_reveal" });
    const nNt = root.querySelector("#ww-next-night");
    if (nNt) nNt.onclick = () => sendAction({ action: "next_night" });
    const shOk = root.querySelector("#ww-shoot-ok");
    if (shOk) shOk.onclick = () => { if (window.PartySFX?.skillFX) window.PartySFX.skillFX("claw", "猎人开枪！"); sendAction({ action: "hunter_shoot", targetId: [...state.selectedIds][0] }); };
    const shSk = root.querySelector("#ww-shoot-skip");
    if (shSk) shSk.onclick = () => sendAction({ action: "hunter_shoot", targetId: "skip" });
  }

  // ==================== 0.5 一夜终极狼人（极速狼人杀） ====================
  function renderOnuw(root, g, me) {
    const isScreen = state.role === "host";
    const acted = g.actedIds.includes(me.id);
    const r = g.myInitialRole;

    root.innerHTML = `
      <div class="stage-hero ${g.phase === "night" ? "is-wolf" : "is-day"}">
        <img class="stage-hero-art" src="/assets/cards/werewolf-witch.jpg" alt="" />
        <div class="stage-hero-main">
          <div class="play-kicker">ONE NIGHT WEREWOLF · 极速 5 分钟局</div>
          <div class="play-title serif">${
            g.phase === "night" ? `极速之夜 · 手机执行技能（已完成 ${g.actedIds.length}/${g.players.length}）` :
            g.phase === "discuss" ? "天亮了！5 分钟极速盘逻辑（无人淘汰）" :
            g.phase === "vote" ? `全员同时投票（已投 ${g.votedIds.length}/${g.players.length}）` :
            g.winner === "good" ? "🎉 好人阵营极速获胜！" : "🐺 狼人阵营获胜！"
          }</div>
          <div class="play-desc">${g.phase === "ended" ? esc(g.winReason) : "场上桌面另有 3 张中央底牌；强盗与捣蛋鬼可能已悄悄换过你的身份！"}</div>
        </div>
        <button class="btn btn-sm" id="btn-end-game" type="button">结束返回</button>
      </div>
      ${state.error ? `<div class="rw-alert">${esc(state.error)}</div>` : ""}

      <div class="rw-panel">
        ${g.phase === "night" ? (
          isScreen ? `
            <h3><span>🌙 夜晚技能进度（${g.actedIds.length}/${g.players.length}）</span></h3>
            <div class="seat-grid">${g.players.map((p) => `<div class="seat-btn"><div class="seat-top"><span class="seat-no">${p.seat}号</span><span class="tag-pill ${g.actedIds.includes(p.id) ? "tag-good" : ""}">${g.actedIds.includes(p.id) ? "已完成" : "行动中"}</span></div><div class="seat-name">${esc(p.avatar)} ${esc(p.name)}</div></div>`).join("")}</div>
            <button class="big-cta btn-gold" id="onuw-to-disc">天亮进入讨论 ➡</button>
          ` : `
            <div class="action-banner ${r === "wolf" ? "wolf" : r === "seer" ? "seer" : "witch"}">
              <div style="font-size:16px;font-weight:900;">你的初始身份：${esc(g.myInitialRoleName || "")}</div>
              <div style="font-size:12.5px;color:var(--text-muted);margin-top:3px;">${
                r === "wolf" ? (g.wolfMates.length ? `你的狼队友：${g.wolfMates.map((id) => g.players.find((x) => x.id === id)?.name).join("、")}` : "你是独狼！可偷看中央 1 张底牌") :
                r === "seer" ? "可查验 1 名玩家，或直接看桌面中央 2 张底牌！" :
                r === "robber" ? "选择 1 名玩家偷换他的底牌，并立刻看到你的新身份！" :
                r === "troublemaker" ? "选择另外 2 名玩家秘密互换他们的底牌！" :
                r === "insomniac" ? "天亮前醒来确认自己最终身份有没有被换掉！" : "你是村民，点击下方确认进入白天！"
              }</div>
            </div>
            ${acted ? `
              <div style="padding:14px;border-radius:12px;background:var(--pill-bg);border:1px solid var(--accent);margin-bottom:12px;">
                ${g.myLogs.map((l) => `<div style="font-weight:800;font-size:15px;">📌 ${esc(l)}</div>`).join("")}
              </div>
              <p style="text-align:center;color:var(--text-muted);font-size:13px;">已完成夜间行动，等待其他人...</p>
            ` : `
              ${(r === "robber" || r === "troublemaker" || r === "seer") ? `
                <div class="seat-grid">${g.players.map((p) => `<button class="seat-btn ${p.id === me.id ? "dead" : ""} ${state.selectedIds.has(p.id) ? "sel-blue" : ""}" data-pid="${p.id}" type="button"><div class="seat-top"><span class="seat-no">${p.seat}号</span></div><div class="seat-name">${esc(p.avatar)} ${esc(p.name)}</div></button>`).join("")}</div>
              ` : ""}
              <div class="cta-2">
                <button class="big-cta btn-gold" id="onuw-act-main">${
                  r === "robber" ? "🦝 偷换选中玩家底牌" :
                  r === "troublemaker" ? `🃏 互换这 ${state.selectedIds.size}/2 人底牌` :
                  r === "seer" ? "🔮 查验选中玩家" : "✅ 确认完成夜间行动"
                }</button>
                ${r === "seer" ? `<button class="big-cta btn" id="onuw-seer-center">或：看中央第 1、2 张牌</button>` : `<button class="big-cta btn" id="onuw-act-skip">跳过 / 不使用</button>`}
              </div>
            `}
          `
        ) : g.phase === "discuss" ? `
          <div class="rt-arena" id="onuw-rt-arena"></div>
          ${!isScreen && g.myLogs.length ? `<div style="padding:12px;border-radius:12px;background:rgba(0,0,0,0.45);border:1.5px solid var(--arc-gold);margin-bottom:10px;"><b>📌 我的夜间情报：</b>${g.myLogs.map(esc).join("；")}</div>` : ""}
          <button class="arc-btn gold full" id="onuw-to-vote">讨论结束 · 全员同时投票 ➡</button>
        ` : g.phase === "vote" ? `
          <div class="rt-arena" id="onuw-rt-arena"></div>
          ${isScreen ? `<button class="arc-btn gold full" id="onuw-force-rev">大屏亮票揭晓最终身份</button>` : `<button class="arc-btn red full" id="onuw-vote-ok" ${!state.selectedIds.size ? "disabled" : ""}>🗳️ 投票放逐选中玩家</button>`}
        ` : `
          <div style="text-align:center;margin-bottom:12px;">中央 3 张底牌：<b>${g.revealAll.centerCards.map((c) => g.revealAll.roleNames[c]).join(" / ")}</b></div>
          <div class="seat-grid">${g.players.map((p) => {
            const initN = g.revealAll.roleNames[g.revealAll.initialRoles[p.id]];
            const finN = g.revealAll.roleNames[g.revealAll.finalRoles[p.id]];
            const dead = g.eliminatedIds.includes(p.id);
            return `<div class="seat-btn ${dead ? "dead" : ""}"><div class="seat-top"><span class="seat-no">${p.seat}号</span><span class="tag-pill ${g.revealAll.finalRoles[p.id] === "wolf" ? "tag-evil" : "tag-good"}">${esc(finN)}</span></div><div class="seat-name">${esc(p.avatar)} ${esc(p.name)}</div><div style="font-size:11px;color:var(--text-muted);">初始：${esc(initN)}</div>${dead ? `<div class="out-stamp">OUT</div>` : ""}</div>`;
          }).join("")}</div>
          <button class="big-cta btn-gold" id="onuw-again">再来一局极速狼人杀 ↻</button>
        `}
      </div>
    `;

    root.querySelector("#btn-end-game").onclick = () => sendAction({ action: "close" });
    root.querySelectorAll(".seat-btn[data-pid]").forEach((b) => {
      b.onclick = () => {
        const pid = b.dataset.pid;
        if (g.phase === "night" && r === "troublemaker") {
          if (state.selectedIds.has(pid)) state.selectedIds.delete(pid);
          else if (state.selectedIds.size < 2) state.selectedIds.add(pid);
        } else {
          state.selectedIds = new Set([pid]);
        }
        render();
      };
    });
    const bMain = root.querySelector("#onuw-act-main");
    if (bMain) {
      bMain.onclick = () => {
        const ids = [...state.selectedIds];
        if (r === "robber") sendAction({ action: "night_act", targetId: ids[0] });
        else if (r === "troublemaker") sendAction({ action: "night_act", target1: ids[0], target2: ids[1] });
        else if (r === "seer") sendAction({ action: "night_act", mode: "player", targetId: ids[0] });
        else sendAction({ action: "night_act", centerIdx: 0 });
      };
    }
    const bSC = root.querySelector("#onuw-seer-center");
    if (bSC) bSC.onclick = () => sendAction({ action: "night_act", mode: "center", c1: 0, c2: 1 });
    const bSk = root.querySelector("#onuw-act-skip");
    if (bSk) bSk.onclick = () => sendAction({ action: "night_act" });
    const bTD = root.querySelector("#onuw-to-disc");
    if (bTD) bTD.onclick = () => sendAction({ action: "to_discuss" });
    const bTV = root.querySelector("#onuw-to-vote");
    if (bTV) bTV.onclick = () => { if (window.PartySFX) window.PartySFX.pop(); sendAction({ action: "to_vote" }); };
    const onuwRt = root.querySelector("#onuw-rt-arena");
    if (onuwRt) {
      mountRoundTable(onuwRt, {
        players: g.players,
        meId: me.id,
        selectedIds: state.selectedIds,
        lineColor: g.phase === "vote" ? "#FF4D5A" : "#FFD23F",
        selClass: "sel",
        centerHtml: `
          <div style="font-size:13px;font-weight:900;color:var(--arc-gold);">${g.phase === "vote" ? "🗳️ 投票指认狼人" : "☀️ 极速盘逻辑"}</div>
          <div class="onuw-center-row">
            <div class="onuw-cc"><span>🎴</span><span>底①</span></div>
            <div class="onuw-cc"><span>🎴</span><span>底②</span></div>
            <div class="onuw-cc"><span>🎴</span><span>底③</span></div>
          </div>
          <div style="font-size:10.5px;opacity:.8;margin-top:6px;">桌面 3 张中央底牌</div>
        `,
        getBadge: (p) => (g.phase === "vote" && g.votedIds.includes(p.id) ? { cls: "good", text: "已投" } : null),
        onSeatClick: (p) => {
          if (g.phase !== "vote" || p.id === me.id) return;
          state.selectedIds = new Set([p.id]);
          render();
        },
      });
    }
    const bVO = root.querySelector("#onuw-vote-ok");
    if (bVO) bVO.onclick = () => sendAction({ action: "vote", targetId: [...state.selectedIds][0] });
    const bFR = root.querySelector("#onuw-force-rev");
    if (bFR) bFR.onclick = () => sendAction({ action: "force_reveal" });
    const bAg = root.querySelector("#onuw-again");
    if (bAg) bAg.onclick = () => startSelectedGame({});
  }

  // ==================== 1. 谁是卧底 ====================
  function renderUndercover(root, g, me) {
    const isScreen = state.role === "host";
    const startPl = g.players.find((p) => p.id === g.startPlayerId);
    const aliveSet = new Set(g.aliveIds);
    const amAlive = aliveSet.has(me.id);

    const remSec = g.phaseEndsAt ? Math.max(0, Math.ceil((g.phaseEndsAt - Date.now()) / 1000)) : null;
    const lockSec = g.canRestartAt ? Math.max(0, Math.ceil((g.canRestartAt - Date.now()) / 1000)) : 0;

    const headerHtml = `
      <div class="stage-hero ${g.phase === "vote" || g.phase === "spy_guess" || g.phase === "reveal" ? "is-wolf" : "is-day"}">
        <img class="stage-hero-art" src="/assets/cards/undercover.jpg" alt="" />
        <div class="stage-hero-main">
          <div class="play-kicker">WHO IS UNDERCOVER · 第 ${g.round} 轮 ${remSec !== null ? `· ⏳ <span id="uc-cd-num">${remSec}</span>s` : ""}</div>
          <div class="play-title serif">${
            g.phase === "deal" ? "看词阶段（30 秒后自动进入发言）" :
            g.phase === "speak" ? `自由发言（${startPl ? startPl.seat + "号 " + startPl.name : ""} 顺时针先说）` :
            g.phase === "vote" ? "全员投票揪卧底（20 秒超时自动弃票）" :
            g.phase === "spy_guess" ? "🚨 卧底被投出！15 秒临终自爆猜词翻盘" :
            g.phase === "reveal" ? `${g.lastEliminated?.name || ""} 出局！继续下一轮` :
            `🏆 ${g.winner === "civ" ? "平民阵营胜利" : g.winner === "blank" ? "白板逆袭胜利" : "卧底阵营胜利"}！`
          }</div>
          <div class="play-desc">${
            g.phase === "deal" ? `已记住：${g.readyIds.length}/${g.aliveIds.length} 人（不用全点，倒计时结束自动推进）` :
            g.phase === "vote" ? `已投票：${g.votedIds.length}/${g.aliveIds.length} 人` :
            g.phase === "ended" ? esc(g.winReason || "本局圆满结束，10 秒结算展示期后可开下一局") :
            `${!isScreen ? `你是 ${me.avatar} ${me.seat}号 ${me.name} · ` : ""}线下自由发言，听发言可随手贴怀疑标记`
          }</div>
        </div>
        <div class="rw-row" style="flex-direction:column;align-items:flex-end;">
          <button class="btn btn-sm" id="btn-end-game" type="button">结束返回</button>
        </div>
      </div>
      ${state.error ? `<div class="rw-alert">${esc(state.error)}</div>` : ""}
    `;

    let bodyHtml = "";
    if (g.phase === "deal") {
      bodyHtml = isScreen ? `
        <div class="rw-panel">
          <h3><span>大屏看词进度（${g.readyIds.length}/${g.aliveIds.length}）</span></h3>
          <div class="seat-grid">${g.players.map((p) => `<div class="seat-btn"><div class="seat-top"><span class="seat-no">${p.seat}号</span><span class="tag-pill ${g.readyIds.includes(p.id) ? "tag-good" : ""}">${g.readyIds.includes(p.id) ? "已记住" : "看词中"}</span></div><div class="seat-name">${esc(p.avatar)} ${esc(p.name)}</div></div>`).join("")}</div>
          <button class="big-cta btn-gold" id="uc-force-speak">跳过等待 · 开始描述 ➡</button>
        </div>
      ` : `
        <div class="rw-panel" style="text-align:center;">
          <div class="secret-wrap" id="uc-flip-box" style="--card-art:url('/assets/cards/undercover.jpg')">
            <div class="secret-inner ${state.flipped ? "flipped" : ""}">
              <div class="secret-face secret-front">
                <div class="serif" style="font-size:20px;font-weight:800;color:var(--accent);">${me.seat} 号机密档案</div>
                <div style="font-size:12px;color:#d6c7bc;margin-top:4px;">轻点 3D 翻开看词语 ↻</div>
              </div>
              <div class="secret-face secret-back">
                <div style="font-size:12px;color:#7a6a58;margin-bottom:8px;">你的本局秘密词</div>
                <div class="serif" style="font-size:34px;font-weight:900;">${esc(g.myWord || "")}</div>
                <div style="font-size:12px;color:#7a6a58;margin-top:12px;">看完再次点击翻回牌背</div>
              </div>
            </div>
          </div>
          <button class="big-cta btn-gold" id="uc-ready" ${g.readyIds.includes(me.id) ? "disabled" : ""}>${g.readyIds.includes(me.id) ? "✅ 已记住，等待其他玩家..." : "✅ 我已记住词语"}</button>
        </div>
      `;
    } else if (g.phase === "speak" || g.phase === "vote") {
      bodyHtml = `
        ${!isScreen && g.myWord ? `
          <div class="arc-peek-word" id="uc-word-bar">
            <div style="font-size:11px;font-weight:800;opacity:.82;">👇 按住掀开偷看你的秘密词（松手自动盖住防偷窥）</div>
            <div style="font-size:28px;font-weight:900;margin-top:4px;" id="uc-word-val">🔒 按住掀开</div>
          </div>
        ` : ""}
        <div class="rw-panel">
          ${g.phase === "speak" && !isScreen ? `
            <div class="mark-bar">
              <button class="mark-btn ${state.activeMark === "good" ? "active" : ""}" data-mk="good" type="button">✅ 像平民</button>
              <button class="mark-btn ${state.activeMark === "evil" ? "active" : ""}" data-mk="evil" type="button">🕵️ 像卧底</button>
              <button class="mark-btn ${state.activeMark === "sus" ? "active" : ""}" data-mk="sus" type="button">❓ 存疑</button>
              <button class="mark-btn ${state.activeMark === "clear" ? "active" : ""}" data-mk="clear" type="button">🧹 清除</button>
            </div>
          ` : ""}
          <div class="seat-grid">
            ${g.players.map((p) => {
              const dead = !aliveSet.has(p.id);
              const sel = state.selectedIds.has(p.id);
              const badge = dead ? `<span class="tag-pill tag-evil">OUT</span>`
                : g.phase === "vote" ? (g.votedIds.includes(p.id) ? `<span class="tag-pill tag-good">已投</span>` : `<span class="tag-pill">思考中</span>`)
                : markTagHtml(p.id);
              return `
                <button class="seat-btn ${dead ? "dead" : ""} ${sel ? "sel-red" : ""}" data-pid="${p.id}" type="button">
                  <div class="seat-top"><span class="seat-no">${p.seat}号</span>${badge}</div>
                  <div class="seat-name">${esc(p.avatar)} ${esc(p.name)}</div>
                </button>
              `;
            }).join("")}
          </div>
          ${g.phase === "speak" ? `
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${!isScreen && amAlive && g.myRole === "blank" ? `<button class="arc-btn red full" id="uc-blank-boom" type="button">💣 白板自爆 · 猜平民词直接翻盘</button>` : ""}
              <button class="arc-btn gold full" id="uc-to-vote" type="button">发言结束 · 进入 20 秒投票 ➡</button>
            </div>
          ` : isScreen
            ? `<button class="arc-btn gold full" id="uc-force-rev" type="button">提前结算亮票（已投 ${g.votedIds.length}/${g.aliveIds.length}）</button>`
            : `<div class="cta-2">
                <button class="arc-btn red full" id="uc-cast-vote" type="button" ${!amAlive || !state.selectedIds.size ? "disabled" : ""}>${g.myVote ? "✅ 已投（可改）" : "🗳️ 确认投票"}</button>
                <button class="arc-btn dark full" id="uc-vote-skip" type="button" ${!amAlive ? "disabled" : ""}>弃票</button>
              </div>`
          }
        </div>
      `;
    } else if (g.phase === "spy_guess") {
      const isMeSpy = !isScreen && me.id === g.pendingSpyId;
      const spPl = g.players.find((p) => p.id === g.pendingSpyId);
      bodyHtml = `
        <div class="rw-panel" style="text-align:center;border-color:#FF4D5A;">
          <div style="font-size:36px;margin-bottom:6px;">💣</div>
          <h3 style="justify-content:center;font-size:21px;color:#ff7b89;">${spPl ? `${spPl.avatar} ${spPl.seat}号 ${esc(spPl.name)}` : "卧底"} 被投出！</h3>
          ${isMeSpy ? `
            <p style="font-size:13px;color:var(--text-muted);margin:8px 0 12px;">你是卧底！你有 <b>15 秒</b> 临终自爆机会，精准猜出「平民词」即可绝地翻盘获胜！</p>
            <input class="rw-input" id="uc-spy-guess-inp" maxlength="16" placeholder="输入你猜的平民词..." style="margin-bottom:10px;text-align:center;font-size:18px;font-weight:900;" />
            <div class="cta-2">
              <button class="arc-btn red full" id="uc-spy-boom" type="button">💥 自爆猜词翻盘</button>
              <button class="arc-btn dark full" id="uc-spy-giveup" type="button">🏳️ 认输不猜</button>
            </div>
          ` : `
            <p style="font-size:14px;color:var(--text-muted);padding:14px 0;">卧底正在进行 15 秒临终自爆猜词，屏住呼吸看他能不能翻盘！</p>
            ${me.isHost ? `<button class="arc-btn dark sm" id="uc-spy-giveup" type="button">跳过等待直接结算</button>` : ""}
          `}
        </div>
      `;
    } else if (g.phase === "reveal") {
      const el = g.lastEliminated;
      bodyHtml = `
        <div class="rw-panel" style="text-align:center;">
          <h3 style="justify-content:center;font-size:22px;color:#ff7b89;">${esc(el?.name || "")}${el?.id ? " 被放逐出局（OUT）" : ""}</h3>
          ${el?.reason ? `<p style="color:#fbbf24;font-size:13px;margin:6px 0;">${esc(el.reason)}</p>` : ""}
          <p style="color:var(--text-muted);margin-bottom:16px;">游戏尚未结束，点击继续下一轮描述！</p>
          <button class="arc-btn gold full" id="uc-next-round" type="button">进入第 ${g.round + 1} 轮 ➡</button>
        </div>
      `;
    } else {
      const r = g.revealAll;
      const winIds = g.players.filter((p) => (g.winner === "civ" ? r.roles[p.id] === "civ" : g.winner === "blank" ? r.roles[p.id] === "blank" : r.roles[p.id] === "spy")).map((p) => p.id);
      bodyHtml = `
        <div class="rw-panel" style="text-align:center;border:2px solid var(--arc-gold);">
          <div style="font-size:38px;margin-bottom:4px;">🏆</div>
          <div style="font-size:14px;color:var(--arc-gold);font-weight:900;margin-bottom:6px;">${esc(g.winReason || "本局终局结算")}</div>
          <div class="serif" style="font-size:24px;font-weight:900;margin-bottom:14px;">平民「${esc(r.civWord)}」 vs 卧底「${esc(r.spyWord)}」</div>
          <div class="seat-grid">${g.players.map((p) => `<div class="seat-btn"><div class="seat-top"><span class="seat-no">${p.seat}号</span><span class="tag-pill ${r.roles[p.id] === "civ" ? "tag-good" : "tag-evil"}">${r.roles[p.id] === "civ" ? "平民" : r.roles[p.id] === "spy" ? "卧底" : "白板"}</span></div><div class="seat-name">${esc(p.avatar)} ${esc(p.name)}</div></div>`).join("")}</div>
          ${me.isHost ? `
            <div style="margin:10px 0;">
              <button class="arc-btn sm ${state.ucIncludeBlank ? "gold" : "dark"} full" id="uc-end-blank" type="button">
                ${state.ucIncludeBlank ? "✅ 下局设置：含 1 名白板" : "🃏 下局设置：不含白板（房主点此切换）"}
              </button>
            </div>
          ` : ""}
          <div class="cta-2" style="margin-top:10px;">
            <button class="arc-btn gold full" id="uc-reward" type="button">🪙 获胜方 +10 筹码</button>
            <button class="arc-btn ${lockSec > 0 ? "dark" : "red"} full" id="uc-again" type="button" ${lockSec > 0 ? "disabled" : ""}>
              ${lockSec > 0 ? `⏳ 结算展示中 (${lockSec}s)` : "🔄 再来一局"}
            </button>
          </div>
        </div>
      `;
      setTimeout(() => {
        const b1 = root.querySelector("#uc-reward");
        if (b1) b1.onclick = () => rewardWinners(winIds, 10, `谁是卧底（${g.winner === "civ" ? "平民胜" : g.winner === "blank" ? "白板胜" : "卧底胜"}）`);
        const bBlank = root.querySelector("#uc-end-blank");
        if (bBlank) bBlank.onclick = () => { if (window.PartySFX) window.PartySFX.tap(); state.ucIncludeBlank = !state.ucIncludeBlank; render(); };
        const b2 = root.querySelector("#uc-again");
        if (b2) b2.onclick = () => startSelectedGame({ includeBlank: state.ucIncludeBlank });
      }, 0);
    }

    root.innerHTML = headerHtml + bodyHtml;
    root.querySelector("#btn-end-game").onclick = () => sendAction({ action: "close" });
    const gBtn = root.querySelector("#av-open-guide");
    if (gBtn) gBtn.onclick = () => { document.getElementById("avalon-guide-modal").hidden = false; };

    const peek = root.querySelector("#uc-peek");
    if (peek) {
      peek.onpointerdown = () => { peek.textContent = `词：${g.myWord}`; };
      peek.onpointerup = peek.onpointerleave = () => { peek.textContent = "👁️ 按住偷看词"; };
    }
    const wordBar = root.querySelector("#uc-word-bar");
    const wordVal = root.querySelector("#uc-word-val");
    if (wordBar && wordVal && window.PartySFX) {
      window.PartySFX.bindPeek(
        wordBar,
        () => { wordVal.textContent = g.myWord || ""; },
        () => { wordVal.textContent = "🔒 按住掀开"; }
      );
    }
    const flip = root.querySelector("#uc-flip-box");
    if (flip) flip.onclick = () => { state.flipped = !state.flipped; render(); };
    const ready = root.querySelector("#uc-ready");
    if (ready) ready.onclick = () => { state.flipped = false; sendAction({ action: "ready" }); };
    const fSpk = root.querySelector("#uc-force-speak");
    if (fSpk) fSpk.onclick = () => sendAction({ action: "force_speak" });
    const bSkipV = root.querySelector("#uc-vote-skip");
    if (bSkipV) bSkipV.onclick = () => sendAction({ action: "vote", targetId: "skip" });
    const bBlankBoom = root.querySelector("#uc-blank-boom");
    if (bBlankBoom) {
      bBlankBoom.onclick = () => {
        document.getElementById("uc-boom-modal")?.remove();
        const m = document.createElement("div");
        m.id = "uc-boom-modal";
        m.className = "modal-backdrop";
        m.innerHTML = `
          <div class="arc-kp-wrap" style="max-width:360px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
              <strong style="font-size:16px;">💣 白板自爆猜平民词</strong>
              <button class="arc-btn sm" id="ub-x" type="button">✕</button>
            </div>
            <p style="font-size:12px;color:#52525b;margin-bottom:8px;">猜中平民词直接获胜，猜错将立刻出局！</p>
            <input class="rw-input" id="ub-inp" maxlength="16" placeholder="输入你猜的平民词..." style="background:#fff;color:#121212;border:3px solid #121212;margin-bottom:10px;" />
            <button class="arc-btn red full" id="ub-ok" type="button">💥 确认自爆提交</button>
          </div>
        `;
        document.body.appendChild(m);
        m.querySelector("#ub-x").onclick = () => m.remove();
        m.onclick = (e) => { if (e.target === m) m.remove(); };
        m.querySelector("#ub-ok").onclick = () => {
          const val = m.querySelector("#ub-inp").value.trim();
          if (!val) return;
          m.remove();
          if (window.PartySFX?.skillFX) window.PartySFX.skillFX("claw", "白板自爆猜词！");
          sendAction({ action: "blank_guess", guess: val });
        };
      };
    }
    const bSpyBoom = root.querySelector("#uc-spy-boom");
    if (bSpyBoom) {
      bSpyBoom.onclick = () => {
        const val = (root.querySelector("#uc-spy-guess-inp")?.value || "").trim();
        if (!val) return;
        if (window.PartySFX?.skillFX) window.PartySFX.skillFX("claw", "卧底临终自爆！");
        sendAction({ action: "spy_guess", guess: val });
      };
    }
    const bSpyGive = root.querySelector("#uc-spy-giveup");
    if (bSpyGive) bSpyGive.onclick = () => sendAction({ action: "spy_guess", giveUp: true });

    // 实时倒计时刷新（看词 30s / 投票 20s / 自爆 15s / 结算锁 10s）
    clearInterval(window._ucTimerInt);
    if (g.phaseEndsAt || (g.phase === "ended" && g.canRestartAt && Date.now() < g.canRestartAt)) {
      window._ucTimerInt = setInterval(() => {
        const now = Date.now();
        if (g.phaseEndsAt) {
          const left = Math.max(0, Math.ceil((g.phaseEndsAt - now) / 1000));
          const elCd = document.getElementById("uc-cd-num");
          if (elCd) elCd.textContent = left;
          if (left <= 0) {
            clearInterval(window._ucTimerInt);
            refreshGame(true).catch(() => {});
          }
        }
        if (g.phase === "ended" && g.canRestartAt) {
          const leftLock = Math.max(0, Math.ceil((g.canRestartAt - now) / 1000));
          const bAg = document.getElementById("uc-again");
          if (bAg) {
            if (leftLock > 0) {
              bAg.disabled = true;
              bAg.textContent = `⏳ 结算展示中 (${leftLock}s)`;
            } else {
              bAg.disabled = false;
              bAg.className = "arc-btn red full";
              bAg.textContent = "🔄 再来一局";
              clearInterval(window._ucTimerInt);
            }
          }
        }
      }, 500);
    }
    const toVote = root.querySelector("#uc-to-vote");
    if (toVote) toVote.onclick = () => sendAction({ action: "to_vote" });
    const fRev = root.querySelector("#uc-force-rev");
    if (fRev) fRev.onclick = () => sendAction({ action: "force_reveal" });
    const nRnd = root.querySelector("#uc-next-round");
    if (nRnd) nRnd.onclick = () => sendAction({ action: "next_round" });

    root.querySelectorAll(".mark-btn").forEach((b) => { b.onclick = () => { state.activeMark = b.dataset.mk; render(); }; });
    root.querySelectorAll(".seat-btn[data-pid]").forEach((b) => {
      b.onclick = () => {
        const pid = b.dataset.pid;
        if (g.phase === "speak") {
          if (state.activeMark === "clear") delete state.marks[pid];
          else state.marks[pid] = state.activeMark;
          render();
        } else if (g.phase === "vote" && pid !== me.id) {
          state.selectedIds = new Set([pid]);
          render();
        }
      };
    });
    const cast = root.querySelector("#uc-cast-vote");
    if (cast) cast.onclick = () => sendAction({ action: "vote", targetId: [...state.selectedIds][0] });
  }

  // ==================== 2. 阿瓦隆 ====================
  function renderAvalon(root, g, me) {
    const isScreen = state.role === "host";
    const leader = g.players.find((p) => p.id === g.leaderId);
    const isLeader = me.id === g.leaderId;
    const visionMap = Object.fromEntries((g.myVision || []).map((v) => [v.id, v.label]));

    const questBar = `
      <div class="quest-bar">
        ${g.questSizes.map((sz, i) => {
          const res = g.questResults[i];
          const cls = res ? (res.passed ? "pass" : "fail") : (i === g.questIdx ? "cur" : "");
          const need2 = g.players.length >= 7 && i === 3 ? `<div style="font-size:9.5px;color:#fbbf24;">需2败</div>` : "";
          return `<div class="quest-orb ${cls}"><div style="font-size:11px;">第${i + 1}轮</div><div style="font-size:15px;font-weight:900;">${res ? (res.passed ? "🛡️ 蓝胜" : `🗡️ 红胜(${res.fails}败)`) : `${sz}人`}</div>${need2}</div>`;
        }).join("")}
      </div>
    `;

    const headerHtml = `
      <div class="stage-hero ${g.phase === "assassinate" ? "is-wolf" : ""}">
        <img class="stage-hero-art" src="${!isScreen && g.myRole ? (AVALON_ROLE_ART[g.myRole] || "/assets/cards/avalon-cover.jpg") : "/assets/cards/avalon-cover.jpg"}" alt="" />
        <div class="stage-hero-main">
          <div class="play-kicker">AVALON · 否决计数 ${g.rejectCount}/5</div>
          <div class="play-title serif">${
            g.phase === "deal" ? "3D 翻牌查看身份与视野" :
            g.phase === "propose" ? `第 ${g.questIdx + 1} 轮 · 队长 ${leader?.seat}号 ${leader?.name} 挑选 ${g.needSize} 名队员` :
            g.phase === "vote_team" ? `全员表决出征队伍（已投 ${g.votedIds.length}/${g.players.length}）` :
            g.phase === "quest" ? `出征队员执行任务（已提交 ${g.questSubmittedIds.length}/${g.proposedTeam.length}）` :
            g.phase === "assassinate" ? "蓝方已 3 胜 · 刺客发动终局刺杀梅林！" :
            `阿瓦隆结束 · ${g.winner === "good" ? "蓝方（正义）胜利" : "红方（邪恶）胜利"}`
          }</div>
          ${g.lastVoteReveal ? `<div class="play-desc">上轮投票：${g.lastVoteReveal.approves}/${g.lastVoteReveal.total} 同意（${g.lastVoteReveal.passed ? "通过" : "否决"}）</div>` : `<div class="play-desc">蓝方先赢 3 轮触发刺杀 · 红方破坏 3 轮或刺中梅林获胜</div>`}
        </div>
        <div class="rw-row" style="flex-direction:column;align-items:flex-end;">
          <button class="btn btn-sm btn-gold" id="av-open-guide" type="button">📖 新手技能图鉴</button>
          ${!isScreen && g.myRoleName ? `<button class="btn btn-sm" id="av-peek" type="button">👁️ 按住看底牌</button>` : ""}
          <button class="btn btn-sm" id="btn-end-game" type="button">结束返回</button>
        </div>
      </div>
      ${questBar}
      ${state.error ? `<div class="rw-alert">${esc(state.error)}</div>` : ""}
    `;

    let bodyHtml = "";
    if (g.phase === "deal") {
      bodyHtml = isScreen ? `
        <div class="rw-panel">
          <h3><span>确认底牌进度（${g.readyIds.length}/${g.players.length}）</span></h3>
          <div class="seat-grid">${g.players.map((p) => `<div class="seat-btn"><div class="seat-top"><span class="seat-no">${p.seat}号</span><span class="tag-pill ${g.readyIds.includes(p.id) ? "tag-good" : ""}">${g.readyIds.includes(p.id) ? "已就绪" : "看牌中"}</span></div><div class="seat-name">${esc(p.avatar)} ${esc(p.name)}</div></div>`).join("")}</div>
          <button class="big-cta btn-gold" id="av-force-prop">开始第 1 轮组队 ➡</button>
        </div>
      ` : `
        <div class="rw-panel" style="text-align:center;">
          <div class="secret-wrap" id="av-flip-box" style="--card-art:url('${AVALON_ROLE_ART[g.myRole] || "/assets/cards/avalon-cover.jpg"}')">
            <div class="secret-inner ${state.flipped ? "flipped" : ""}">
              <div class="secret-face secret-front">
                <div class="serif" style="font-size:20px;font-weight:800;color:var(--accent);">阿瓦隆身份牌</div>
                <div style="font-size:12px;color:#d6c7bc;margin-top:4px;">轻点 3D 翻开查看底牌与技能 ↻</div>
              </div>
              <div class="secret-face secret-back">
                <div style="font-size:11px;color:#7a6a58;margin-bottom:4px;">你的身份</div>
                <div class="serif" style="font-size:21px;font-weight:900;color:${g.myIsEvil ? "#b91c1c" : "#1d4ed8"};">${esc(g.myRoleName || "")}</div>
                <div style="margin-top:8px;font-size:12px;color:#4a3f35;line-height:1.5;">${esc(AVALON_ROLE_TIPS[g.myRole] || "")}</div>
                <div style="margin-top:10px;font-size:12.5px;color:#1d1712;background:rgba(139,98,48,0.12);padding:8px;border-radius:8px;width:100%;">
                  ${g.myVision.length ? `<b>你的专属视野：</b><br/>` + g.myVision.map((v) => {
                    const pl = g.players.find((x) => x.id === v.id);
                    return `${pl?.seat}号 ${esc(pl?.name)}（${esc(v.label)}）`;
                  }).join("<br/>") : "无额外夜间视野"}
                </div>
              </div>
            </div>
          </div>
          <button class="big-cta btn-gold" id="av-ready" ${g.readyIds.includes(me.id) ? "disabled" : ""}>${g.readyIds.includes(me.id) ? "✅ 已确认，等待他人..." : "✅ 我已记住身份与视野"}</button>
        </div>
      `;
    } else if (g.phase === "propose") {
      const avArt = AVALON_ROLE_ART[g.myRole] || "/assets/cards/avalon-cover.jpg";
      bodyHtml = `
        <div class="rt-arena" id="av-rt-arena"></div>
        ${!isScreen ? `
          <div class="rt-dock">
            <div class="arc-peek-card" id="av-peek-art">
              <div class="arc-peek-bg" style="background-image:url('${avArt}')"></div>
              <div class="arc-peek-cover"><div style="font-size:24px;">⚔️</div><div style="font-size:11px;font-weight:900;color:var(--arc-gold);margin-top:4px;">按住掀角<br/>看原画底牌</div></div>
              <div class="arc-peek-label">${esc(g.myRoleName || "骑士")}</div>
            </div>
            <div style="flex:1;display:flex;flex-direction:column;gap:8px;">
              <div style="font-size:12.5px;font-weight:800;color:var(--arc-gold);">
                ${isLeader ? `👑 你是队长！点圆桌选 ${g.needSize} 人（已选 ${state.selectedIds.size}/${g.needSize}）` : `等待队长 ${esc(leader?.name || "")} 选 ${g.needSize} 名队员`}
              </div>
              ${(isLeader || me.isHost) ? `<button class="arc-btn gold full" id="av-propose" ${state.selectedIds.size !== g.needSize ? "disabled" : ""}>⚔️ 提议这 ${g.needSize} 人出征 ➡</button>` : ""}
            </div>
          </div>
        ` : ""}
      `;
    } else if (g.phase === "vote_team") {
      const teamNames = g.proposedTeam.map((id) => { const p = g.players.find((x) => x.id === id); return `${p?.seat}号${p?.name}`; }).join("、");
      bodyHtml = `
        <div class="rw-panel">
          <h3><span>提议出征名单：${esc(teamNames)}</span></h3>
          <div class="seat-grid">${g.players.map((p) => `<div class="seat-btn ${g.proposedTeam.includes(p.id) ? "sel-blue" : ""}"><div class="seat-top"><span class="seat-no">${p.seat}号</span><span class="tag-pill ${g.votedIds.includes(p.id) ? "tag-good" : ""}">${g.votedIds.includes(p.id) ? "已表决" : "思考中"}</span></div><div class="seat-name">${esc(p.avatar)} ${esc(p.name)}</div></div>`).join("")}</div>
          ${!isScreen ? `
            <div class="cta-2">
              <button class="big-cta" style="background:#16a34a;color:#fff;" id="av-approve">✅ 同意出征${g.myTeamVote === "approve" ? " (已选)" : ""}</button>
              <button class="big-cta" style="background:#d93848;color:#fff;" id="av-reject">❌ 反对出征${g.myTeamVote === "reject" ? " (已选)" : ""}</button>
            </div>
          ` : ""}
        </div>
      `;
    } else if (g.phase === "quest") {
      const onTeam = g.proposedTeam.includes(me.id);
      bodyHtml = `
        <div class="rw-panel" style="text-align:center;">
          <h3 style="justify-content:center;"><span>第 ${g.questIdx + 1} 轮任务执行中（${g.questSubmittedIds.length}/${g.proposedTeam.length} 已提交）</span></h3>
          ${!isScreen && onTeam ? `
            <p style="font-size:13px;color:var(--text-muted);margin-bottom:14px;">你在本次出征队伍中，请秘密提交任务卡：</p>
            <div class="cta-2">
              <button class="big-cta" style="background:#2563eb;color:#fff;" id="av-q-ok">🛡️ 任务成功${g.myQuestCard === "success" ? " (已交)" : ""}</button>
              <button class="big-cta" style="background:#d93848;color:#fff;" id="av-q-fail" ${!g.myIsEvil ? "disabled" : ""}>🗡️ 任务失败${!g.myIsEvil ? " (好人禁用)" : g.myQuestCard === "fail" ? " (已交)" : ""}</button>
            </div>
          ` : `<p style="color:var(--text-muted);padding:20px 0;">等待出征队员秘密提交任务卡...</p>`}
        </div>
      `;
    } else if (g.phase === "assassinate") {
      const isAss = g.myRole === "assassin" || me.isHost;
      const avArt = AVALON_ROLE_ART[g.myRole] || "/assets/cards/avalon-assassin.jpg";
      bodyHtml = `
        <div class="rt-arena" id="av-rt-arena"></div>
        ${!isScreen ? `
          <div class="rt-dock">
            <div class="arc-peek-card" id="av-peek-art">
              <div class="arc-peek-bg" style="background-image:url('${avArt}')"></div>
              <div class="arc-peek-cover"><div style="font-size:24px;">🗡️</div><div style="font-size:10.5px;font-weight:900;color:var(--arc-gold);margin-top:4px;">按住掀角<br/>看原画底牌</div></div>
              <div class="arc-peek-label">${esc(g.myRoleName || "骑士")}</div>
            </div>
            <div style="flex:1;display:flex;flex-direction:column;gap:7px;">
              <div class="role-guide-pill">${esc(AVALON_ROLE_TIPS[g.myRole] || "刺客找出并刺杀梅林即可翻盘！")}</div>
              ${isAss ? `<button class="arc-btn red full" id="av-kill" ${!state.selectedIds.size ? "disabled" : ""}>🗡️ 确认终局刺杀选中梅林</button>` : `<div style="font-size:12px;opacity:.8;">等待刺客锁定梅林...</div>`}
            </div>
          </div>
        ` : ""}
      `;
    } else {
      const r = g.revealAll;
      const evilSet = new Set(["morgana", "assassin", "mordred", "oberon", "minion"]);
      const winIds = g.players.filter((p) => (g.winner === "good" ? !evilSet.has(r.roles[p.id]) : evilSet.has(r.roles[p.id]))).map((p) => p.id);
      bodyHtml = `
        <div class="rw-panel" style="text-align:center;">
          <h3 style="justify-content:center;font-size:20px;color:var(--accent);">${esc(g.winReason)}</h3>
          <div class="seat-grid">${g.players.map((p) => `<div class="seat-btn"><div class="seat-top"><span class="seat-no">${p.seat}号</span><span class="tag-pill ${evilSet.has(r.roles[p.id]) ? "tag-evil" : "tag-blue"}">${esc(r.roleNames[r.roles[p.id]])}</span></div><div class="seat-name">${esc(p.avatar)} ${esc(p.name)}</div></div>`).join("")}</div>
          <div class="cta-2" style="margin-top:12px;">
            <button class="btn btn-gold" id="av-reward" type="button">🪙 获胜方 +15 筹码</button>
            <button class="btn" id="av-again" type="button">再来一局 ↻</button>
          </div>
        </div>
      `;
      setTimeout(() => {
        const b1 = root.querySelector("#av-reward");
        if (b1) b1.onclick = () => rewardWinners(winIds, 15, `阿瓦隆（${g.winner === "good" ? "蓝方胜" : "红方胜"}）`);
        const b2 = root.querySelector("#av-again");
        if (b2) b2.onclick = () => startSelectedGame({});
      }, 0);
    }

    root.innerHTML = headerHtml + bodyHtml;
    root.querySelector("#btn-end-game").onclick = () => sendAction({ action: "close" });
    const gBtn = root.querySelector("#av-open-guide");
    if (gBtn) gBtn.onclick = () => { document.getElementById("avalon-guide-modal").hidden = false; };

    const peek = root.querySelector("#av-peek");
    if (peek) {
      peek.onpointerdown = () => { peek.textContent = g.myRoleName; };
      peek.onpointerup = peek.onpointerleave = () => { peek.textContent = "👁️ 按住看底牌"; };
    }
    const avRt = root.querySelector("#av-rt-arena");
    if (avRt) {
      mountRoundTable(avRt, {
        players: g.players,
        meId: me.id,
        selectedIds: state.selectedIds,
        lineColor: g.phase === "assassinate" ? "#FF4D5A" : "#FFD23F",
        selClass: g.phase === "assassinate" ? "sel" : "sel-gold",
        centerHtml: g.phase === "assassinate" ? `
          <div style="font-size:30px;">🗡️</div>
          <div style="font-size:17px;font-weight:900;color:#FF4D5A;margin-top:4px;">刺客终局狙杀</div>
          <div style="font-size:11px;opacity:.85;margin-top:4px;">找出隐藏的梅林一击翻盘</div>
        ` : `
          <div style="font-size:30px;">⚔️</div>
          <div style="font-size:17px;font-weight:900;color:var(--arc-gold);margin-top:4px;">第 ${g.questIdx + 1} 轮组队</div>
          <div style="font-size:11px;opacity:.85;margin-top:4px;">队长 ${leader?.seat}号 · 需选 ${g.needSize} 人</div>
        `,
        getBadge: (p) => {
          if (p.id === g.leaderId) return { cls: "sus", text: "👑队长" };
          if (!isScreen && visionMap[p.id]) return { cls: "wolf", text: visionMap[p.id] };
          return null;
        },
        onSeatClick: (p) => {
          if (g.phase === "assassinate") {
            state.selectedIds = new Set([p.id]);
            render();
            return;
          }
          if (!(isLeader || me.isHost) || isScreen) return;
          if (state.selectedIds.has(p.id)) state.selectedIds.delete(p.id);
          else if (state.selectedIds.size < g.needSize) state.selectedIds.add(p.id);
          render();
        },
      });
    }
    const avPeekArt = root.querySelector("#av-peek-art");
    if (avPeekArt && window.PartySFX) window.PartySFX.bindPeek(avPeekArt);
    const flip = root.querySelector("#av-flip-box");
    if (flip) flip.onclick = () => { state.flipped = !state.flipped; render(); };
    const ready = root.querySelector("#av-ready");
    if (ready) ready.onclick = () => { state.flipped = false; sendAction({ action: "ready" }); };
    const fProp = root.querySelector("#av-force-prop");
    if (fProp) fProp.onclick = () => sendAction({ action: "force_propose" });

    root.querySelectorAll(".seat-btn[data-pid]").forEach((b) => {
      b.onclick = () => {
        const pid = b.dataset.pid;
        if (g.phase === "propose") {
          if (state.selectedIds.has(pid)) state.selectedIds.delete(pid);
          else if (state.selectedIds.size < g.needSize) state.selectedIds.add(pid);
          render();
        } else if (g.phase === "assassinate") {
          state.selectedIds = new Set([pid]);
          render();
        }
      };
    });
    const bProp = root.querySelector("#av-propose");
    if (bProp) bProp.onclick = () => sendAction({ action: "propose", teamIds: [...state.selectedIds] });
    const bApp = root.querySelector("#av-approve");
    if (bApp) bApp.onclick = () => sendAction({ action: "vote_team", choice: "approve" });
    const bRej = root.querySelector("#av-reject");
    if (bRej) bRej.onclick = () => sendAction({ action: "vote_team", choice: "reject" });
    const qOk = root.querySelector("#av-q-ok");
    if (qOk) qOk.onclick = () => { if (window.PartySFX?.skillFX) window.PartySFX.skillFX("guard", "已秘密投出：任务成功！"); sendAction({ action: "quest_card", card: "success" }); };
    const qFail = root.querySelector("#av-q-fail");
    if (qFail) qFail.onclick = () => { if (window.PartySFX?.skillFX) window.PartySFX.skillFX("poison", "已秘密投出：破坏任务！"); sendAction({ action: "quest_card", card: "fail" }); };
    const bKill = root.querySelector("#av-kill");
    if (bKill) bKill.onclick = () => { if (window.PartySFX?.skillFX) window.PartySFX.skillFX("assassinate", "刺客致命一击！"); sendAction({ action: "assassinate", targetId: [...state.selectedIds][0] }); };
  }

  // ==================== 2.5 德州扑克（原生联机） ====================
  function pokerCardHtml(c, hidden = false) {
    if (hidden || !c) return `<div class="p-card back">♠</div>`;
    const isRed = c.s === "♥" || c.s === "♦";
    return `<div class="p-card ${isRed ? "red" : ""}">${esc(c.label)}</div>`;
  }

  function renderHoldem(root, g, me) {
    const isScreen = state.role === "host";
    const curPl = g.players.find((p) => p.id === g.currentTurnId);
    const isMyTurn = !isScreen && g.phase !== "showdown" && g.currentTurnId === me.id;
    const phaseLabel = { preflop: "翻牌前 Pre-Flop", flop: "翻牌圈 Flop", turn: "转牌圈 Turn", river: "河牌圈 River", showdown: "摊牌结算 Showdown" }[g.phase] || g.phase;

    const commSlots = [];
    for (let i = 0; i < 5; i++) commSlots.push(g.community[i] ? pokerCardHtml(g.community[i]) : `<div class="p-card back" style="opacity:.28;">?</div>`);

    root.innerHTML = `
      <div class="stage-hero ${g.phase === "showdown" ? "is-day" : ""}">
        <img class="stage-hero-art" src="/assets/cards/holdem.jpg" alt="" />
        <div class="stage-hero-main">
          <div class="play-kicker">TEXAS HOLD'EM · 第 ${g.handNo} 手 · ${phaseLabel}</div>
          <div class="play-title serif">${
            g.phase === "showdown"
              ? `🏆 ${g.winners.map((w) => `${w.name}（${w.handName} +${w.won}）`).join(" / ")}`
              : `轮到 ${curPl ? curPl.seat + "号 " + curPl.name : ""} 行动`
          }</div>
          <div class="play-desc">盲注 ${g.sb}/${g.bb} · 最新动态：${esc(g.lastLog || "发牌完成")}</div>
        </div>
        <button class="btn btn-sm" id="btn-end-game" type="button">结束返回</button>
      </div>
      ${state.error ? `<div class="rw-alert">${esc(state.error)}</div>` : ""}

      <div class="poker-table">
        <div class="pot-pill" id="he-pot-pill">🪙 底池 POT：${g.pot}</div>
        <div class="poker-cards-row">${commSlots.join("")}</div>
      </div>

      <div class="rw-panel">
        <div class="seat-grid">
          ${g.players.map((p) => {
            const folded = g.folded.includes(p.id);
            const isCur = p.id === g.currentTurnId;
            const isDealer = p.id === g.dealerId;
            const revCards = g.revealHands && g.revealHands[p.id] && !folded
              ? `<div style="margin-top:6px;font-size:14px;font-weight:900;color:var(--accent);">${g.revealHands[p.id].map((c) => esc(c.label)).join("  ")}</div>` : "";
            return `
              <div class="seat-btn ${folded ? "dead" : ""} ${isCur ? "sel" : ""}">
                <div class="seat-top">
                  <span class="seat-no">${p.seat}号${isDealer ? " 🟡D" : ""}</span>
                  <span class="tag-pill ${isCur ? "tag-good" : ""}">${folded ? "弃牌" : (g.bets[p.id] ? `下注 ${g.bets[p.id]}` : "等待")}</span>
                </div>
                <div class="seat-name">${esc(p.avatar)} ${esc(p.name)}</div>
                <div style="font-size:13px;color:var(--accent);font-weight:800;">🪙 ${g.stacks[p.id] ?? 0}</div>
                ${revCards}
              </div>
            `;
          }).join("")}
        </div>

        ${!isScreen && g.myCards?.length ? `
          <div style="text-align:center;margin:14px 0;">
            <div style="font-size:12px;color:var(--text-muted);margin-bottom:8px;">你的手牌（按住掀开偷看，松手自动盖回防偷窥）</div>
            <div class="poker-cards-row arc-no-callout" id="he-my-cards" style="cursor:pointer;touch-action:none;">
              ${g.myCards.map((c) => pokerCardHtml(c, !state.flipped)).join("")}
            </div>
          </div>
        ` : ""}

        ${isMyTurn ? `
          <div class="cta-2" style="margin-bottom:8px;">
            <button class="arc-btn dark full" id="he-fold">弃牌 Fold</button>
            <button class="arc-btn green full" id="he-call">${g.toCall === 0 ? "过牌 Check" : `跟注 Call (${g.toCall})`}</button>
          </div>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:7px;">
            <button class="arc-btn gold sm" data-raise="${g.bb}">+${g.bb}</button>
            <button class="arc-btn gold sm" data-raise="${g.bb * 2}">+${g.bb * 2}</button>
            <button class="arc-btn gold sm" data-raise="${Math.max(g.bb * 2, Math.floor(g.pot / 2))}">半池</button>
            <button class="arc-btn red sm" id="he-allin">🔥 ALL-IN</button>
          </div>
        ` : g.phase === "showdown" ? `
          <div class="cta-2">
            <button class="arc-btn gold full" id="he-next-hand">🃏 发下一手 ➡</button>
            <button class="arc-btn full" id="he-sync-ledger">🪙 结算同步到全局筹码</button>
          </div>
        ` : `<p style="text-align:center;font-size:13px;color:var(--text-muted);">等待 ${esc(curPl?.name || "")} 行动...</p>`}
      </div>
    `;

    root.querySelector("#btn-end-game").onclick = () => sendAction({ action: "close" });
    const potEl = root.querySelector("#he-pot-pill");
    const mc = root.querySelector("#he-my-cards");
    if (mc && window.PartySFX) {
      window.PartySFX.bindPeek(
        mc,
        () => { state.flipped = true; mc.innerHTML = g.myCards.map((c) => pokerCardHtml(c, false)).join(""); },
        () => { state.flipped = false; mc.innerHTML = g.myCards.map((c) => pokerCardHtml(c, true)).join(""); }
      );
    } else if (mc) {
      mc.onclick = () => { state.flipped = !state.flipped; render(); };
    }
    const bF = root.querySelector("#he-fold");
    if (bF) bF.onclick = () => { if (window.PartySFX) window.PartySFX.tap(); sendAction({ action: "fold" }); };
    const bC = root.querySelector("#he-call");
    if (bC) bC.onclick = (e) => { if (window.PartySFX) window.PartySFX.flyChip(e.currentTarget, potEl); sendAction({ action: "call" }); };
    root.querySelectorAll("[data-raise]").forEach((btn) => {
      btn.onclick = (e) => {
        if (window.PartySFX) window.PartySFX.flyChip(e.currentTarget, potEl);
        sendAction({ action: "raise", amount: Number(btn.dataset.raise) || g.bb * 2 });
      };
    });
    const bA = root.querySelector("#he-allin");
    if (bA) bA.onclick = (e) => { if (window.PartySFX) window.PartySFX.flyChip(e.currentTarget, potEl); sendAction({ action: "allin" }); };
    const bN = root.querySelector("#he-next-hand");
    if (bN) bN.onclick = () => sendAction({ action: "next_hand" });
    const bS = root.querySelector("#he-sync-ledger");
    if (bS) {
      bS.onclick = async () => {
        for (const p of g.players) {
          const diff = (g.stacks[p.id] ?? g.buyIn) - g.buyIn;
          if (diff !== 0) {
            await api(`/api/rooms/${state.session.code}/transactions`, {
              method: "POST",
              body: JSON.stringify({ type: "adjust", targetIds: [p.id], amount: diff, note: `德州扑克第${g.handNo}手结算` }),
            });
          }
        }
        alert("已将所有玩家德州净盈亏同步至全局筹码账本！");
      };
    }
  }

  // ==================== 3. 害你在心口难开 ====================
  function renderTaboo(root, g, me) {
    const isScreen = state.role === "host";
    root.innerHTML = `
      <div class="play-hero">
        <div>
          <div class="play-kicker">TABOO · 害你在心口难开</div>
          <div class="play-title serif">聊天诱导别人说出头顶的禁词！</div>
          <div class="play-desc">你可以看到其他所有人的禁词（唯独看不到自己的），谁说了立刻点 TA 抓包！</div>
        </div>
        <div class="rw-row">
          <button class="btn btn-sm btn-gold" id="tb-reroll" type="button">🎲 全员换新词</button>
          <button class="btn btn-sm" id="btn-end-game" type="button">结束返回</button>
        </div>
      </div>

      <div class="rw-panel">
        <div class="seat-grid">
          ${g.players.map((p) => {
            const isMe = p.id === me.id && !isScreen;
            const w = g.visibleWords[p.id];
            const st = g.strikes[p.id] || 0;
            return `
              <div class="seat-btn ${isMe ? "sel" : ""}" style="min-height:126px;">
                <div class="seat-top"><span class="seat-no">${p.seat}号 ${esc(p.name)}</span><span class="tag-pill ${st > 0 ? "tag-evil" : ""}">踩雷 ${st} 次</span></div>
                <div class="serif" style="font-size:24px;font-weight:900;text-align:center;color:${isMe || isScreen ? "var(--text-muted)" : "var(--accent)"};margin:8px 0;">
                  ${isScreen ? "📺 防穿帮隐藏" : isMe ? "🔒 保密" : esc(w || "🔒")}
                </div>
                ${!isMe && !isScreen ? `<button class="arc-btn red sm full" data-catch="${p.id}" type="button">💥 抓包！TA 说了</button>` : `<div style="font-size:11px;text-align:center;color:var(--text-muted);">${isMe ? "千万别猜中说出自己禁词" : "大屏仅播报踩雷榜防剧透"}</div>`}
              </div>
            `;
          }).join("")}
        </div>
      </div>

      ${g.logs.length ? `
        <div class="rw-panel">
          <h3><span>📜 抓包记录</span></h3>
          ${g.logs.slice(0, 8).map((l) => `<div style="font-size:13px;padding:6px 0;border-bottom:1px dashed var(--card-border);">🚨 <b>${esc(l.targetName)}</b> 说出了禁词「<b style="color:var(--accent)">${esc(l.oldWord)}</b>」（抓包人：${esc(l.catcherName)}）</div>`).join("")}
        </div>
      ` : ""}
    `;
    root.querySelector("#btn-end-game").onclick = () => sendAction({ action: "close" });
    root.querySelector("#tb-reroll").onclick = () => sendAction({ action: "reroll_all" });
    root.querySelectorAll("[data-catch]").forEach((b) => {
      b.onclick = () => { if (window.confirm("确认抓包 TA 说出了禁词？（将记录踩雷 1 次并自动换新词）")) sendAction({ action: "catch", targetId: b.dataset.catch }); };
    });
  }

  // ==================== 4. 只言片语 Just One ====================
  function renderJustOne(root, g, me) {
    const isScreen = state.role === "host";
    const guesser = g.players.find((p) => p.id === g.guesserId);
    root.innerHTML = `
      <div class="play-hero">
        <div>
          <div class="play-kicker">JUST ONE · 第 ${g.round} 轮 · 团队总分 ${g.score}</div>
          <div class="play-title serif">本轮猜词人：${guesser?.seat}号 ${esc(guesser?.name || "")}</div>
          <div class="play-desc">${
            g.phase === "clue" ? `其余玩家写 1 个提示词提交（已交 ${g.submittedIds.length}/${g.players.length - 1}），重复词将自动作废！` :
            g.phase === "dedupe" ? "消重检查：系统已自动划掉相同提示，可点击额外消除违规词" :
            g.phase === "guess" ? "大屏已亮出有效提示词，请猜词人作答！" :
            `本轮答案：「${g.lastResult?.word}」· ${g.lastResult?.correct ? "✅ 猜对 +1 分" : "❌ 遗憾未中"}`
          }</div>
        </div>
        <button class="btn btn-sm" id="btn-end-game" type="button">结束返回</button>
      </div>
      ${state.error ? `<div class="rw-alert">${esc(state.error)}</div>` : ""}

      <div class="rw-panel" style="text-align:center;">
        ${g.secretWord ? `<div style="margin-bottom:14px;"><span style="font-size:12px;color:var(--text-muted);">本轮秘密题目</span><div class="serif" style="font-size:32px;font-weight:900;color:var(--accent);">${esc(g.secretWord)}</div></div>` : ""}

        ${g.phase === "clue" ? (
          g.isGuesser || isScreen
            ? `<p style="padding:20px 0;color:var(--text-muted);">${g.isGuesser ? "你是本轮猜词人，请回避等待大家写提示词..." : `等待提示提交：${g.submittedIds.length}/${g.players.length - 1}`}</p>
               ${isScreen ? `<button class="big-cta btn-gold" id="jo-force-dedupe">提前进入消重 ➡</button>` : ""}`
            : `<div class="rw-field"><input class="rw-input" id="jo-clue-inp" value="${esc(g.myClue)}" maxlength="12" placeholder="输入 1 个提示词（尽量别和别人撞词！）" /></div>
               <button class="big-cta btn-gold" id="jo-submit">${g.myClue ? "✅ 更新我的提示词" : "✅ 提交提示词"}</button>`
        ) : g.phase === "dedupe" ? (
          g.isGuesser
            ? `<p style="padding:20px 0;color:var(--text-muted);">队友正在核对消重提示词，马上揭晓...</p>`
            : `<div class="seat-grid">${Object.entries(g.visibleClues).map(([pid, word]) => {
                const pl = g.players.find((x) => x.id === pid);
                const cancelled = g.cancelledIds.includes(pid);
                return `<button class="seat-btn ${cancelled ? "sel-red" : "sel"}" data-cancel="${pid}" type="button"><div class="seat-top"><span class="seat-no">${pl?.seat}号 ${esc(pl?.name)}</span><span class="tag-pill ${cancelled ? "tag-evil" : "tag-good"}">${cancelled ? "已作废" : "有效"}</span></div><div class="serif" style="font-size:22px;font-weight:900;${cancelled ? "text-decoration:line-through;opacity:.5;" : ""}">${esc(word)}</div></button>`;
              }).join("")}</div>
              <button class="big-cta btn-gold" id="jo-to-guess">确认消重 · 亮给猜词人猜 ➡</button>`
        ) : g.phase === "guess" ? `
          <div class="seat-grid">${Object.entries(g.visibleClues).map(([pid, word]) => {
            const pl = g.players.find((x) => x.id === pid);
            return `<div class="seat-btn sel"><div class="seat-top"><span class="seat-no">${pl?.seat}号 ${esc(pl?.name)}</span></div><div class="serif" style="font-size:26px;font-weight:900;color:var(--accent);">${esc(word)}</div></div>`;
          }).join("")}</div>
          <div class="cta-2" style="margin-top:12px;">
            <button class="big-cta" style="background:#16a34a;color:#fff;" id="jo-ok">✅ 猜对了！(+1分)</button>
            <button class="big-cta" style="background:#d93848;color:#fff;" id="jo-no">❌ 没猜中</button>
          </div>
        ` : `
          <button class="big-cta btn-gold" id="jo-next">下一轮（换下一位猜词人）➡</button>
        `}
      </div>
    `;
    root.querySelector("#btn-end-game").onclick = () => sendAction({ action: "close" });
    const bSub = root.querySelector("#jo-submit");
    if (bSub) bSub.onclick = () => sendAction({ action: "submit_clue", clue: root.querySelector("#jo-clue-inp").value });
    const bFd = root.querySelector("#jo-force-dedupe");
    if (bFd) bFd.onclick = () => sendAction({ action: "force_dedupe" });
    root.querySelectorAll("[data-cancel]").forEach((b) => { b.onclick = () => sendAction({ action: "toggle_cancel", targetId: b.dataset.cancel }); });
    const bTg = root.querySelector("#jo-to-guess");
    if (bTg) bTg.onclick = () => sendAction({ action: "to_guess" });
    const bOk = root.querySelector("#jo-ok");
    if (bOk) bOk.onclick = () => sendAction({ action: "judge", correct: true });
    const bNo = root.querySelector("#jo-no");
    if (bNo) bNo.onclick = () => sendAction({ action: "judge", correct: false });
    const bNx = root.querySelector("#jo-next");
    if (bNx) bNx.onclick = () => sendAction({ action: "next_round" });
  }

  // ==================== 5. 假面艺术家 ====================
  function renderFakeArtist(root, g, me) {
    const isScreen = state.role === "host";
    const drawer = g.players.find((p) => p.id === g.currentDrawerId);
    const isMyTurn = g.phase === "draw" && !isScreen && g.currentDrawerId === me.id;

    root.innerHTML = `
      <div class="play-hero">
        <div>
          <div class="play-kicker">FAKE ARTIST · 分类：${esc(g.category)} · 第 ${Math.min(g.turnIdx + 1, g.totalTurns)}/${g.totalTurns} 笔</div>
          <div class="play-title serif">${
            g.phase === "draw" ? `轮到 ${drawer?.seat}号 ${esc(drawer?.name || "")} 画一笔` :
            g.phase === "vote" ? `2 轮画完！全员投票揪出假面（已投 ${g.votedIds.length}/${g.players.length}）` :
            `揭晓：真题「${esc(g.revealAll?.word)}」· ${g.winner === "artists" ? "画家们揪出假面获胜！" : "假面艺术家成功逃脱！"}`
          }</div>
          ${!isScreen && g.myWord ? `<div class="play-desc">你的题目：<b style="color:var(--accent);font-size:15px;">${esc(g.myWord)}</b></div>` : ""}
        </div>
        <button class="btn btn-sm" id="btn-end-game" type="button">结束返回</button>
      </div>
      ${state.error ? `<div class="rw-alert">${esc(state.error)}</div>` : ""}

      <div class="rw-panel">
        <canvas class="draw-board" id="fa-canvas" width="800" height="600"></canvas>
        ${isMyTurn ? `
          <p style="text-align:center;font-size:13px;color:var(--accent);margin:8px 0;">🎨 轮到你了！直接在上方白色画布一笔画完，再点「提交这一笔」</p>
          <div class="cta-2">
            <button class="btn" id="fa-clear-mine" type="button">重画这一笔</button>
            <button class="btn btn-gold" id="fa-submit-stroke" type="button">✅ 提交这一笔</button>
          </div>
        ` : g.phase === "vote" ? `
          <div class="seat-grid">${g.players.map((p) => `<button class="seat-btn ${state.selectedIds.has(p.id) ? "sel-red" : ""}" data-pid="${p.id}" type="button"><div class="seat-top"><span class="seat-no" style="color:${g.colors[p.id]}">● ${p.seat}号</span><span class="tag-pill ${g.votedIds.includes(p.id) ? "tag-good" : ""}">${g.votedIds.includes(p.id) ? "已投" : ""}</span></div><div class="seat-name">${esc(p.avatar)} ${esc(p.name)}</div></button>`).join("")}</div>
          ${isScreen
            ? `<button class="big-cta btn-gold" id="fa-force-rev">揭晓假面艺术家</button>`
            : `<button class="big-cta btn-red" id="fa-vote" ${!state.selectedIds.size ? "disabled" : ""}>🗳️ 投票指认假面</button>`}
        ` : g.phase === "ended" ? `
          <div style="text-align:center;margin-top:12px;">
            <p style="margin-bottom:10px;">假面艺术家是：<b>${esc(g.players.find((x) => x.id === g.revealAll?.fakerId)?.name || "")}</b></p>
            <button class="btn btn-gold" id="fa-again" type="button">再来一局 ↻</button>
          </div>
        ` : `<p style="text-align:center;font-size:13px;color:var(--text-muted);margin-top:8px;">等待 ${esc(drawer?.name || "")} 落笔...</p>`}
      </div>
    `;

    const canvas = root.querySelector("#fa-canvas");
    const ctx = canvas.getContext("2d");
    function redraw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const drawOne = (pts, color) => {
        if (!pts || pts.length < 2) return;
        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.lineWidth = 6;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.moveTo(pts[0].x * canvas.width, pts[0].y * canvas.height);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x * canvas.width, pts[i].y * canvas.height);
        ctx.stroke();
      };
      (g.strokes || []).forEach((s) => drawOne(s.points, s.color));
      if (state.currentStroke.length > 1) drawOne(state.currentStroke, g.colors[me.id] || "#111");
    }
    redraw();

    if (isMyTurn) {
      const getPos = (e) => {
        const rect = canvas.getBoundingClientRect();
        return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height };
      };
      canvas.onpointerdown = (e) => { state.drawing = true; state.currentStroke = [getPos(e)]; redraw(); };
      canvas.onpointermove = (e) => { if (!state.drawing) return; state.currentStroke.push(getPos(e)); redraw(); };
      canvas.onpointerup = canvas.onpointerleave = () => { state.drawing = false; };
      root.querySelector("#fa-clear-mine").onclick = () => { state.currentStroke = []; redraw(); };
      root.querySelector("#fa-submit-stroke").onclick = () => {
        const pts = state.currentStroke;
        state.currentStroke = [];
        sendAction({ action: "stroke", points: pts });
      };
    }

    root.querySelector("#btn-end-game").onclick = () => sendAction({ action: "close" });
    root.querySelectorAll(".seat-btn[data-pid]").forEach((b) => {
      b.onclick = () => { state.selectedIds = new Set([b.dataset.pid]); render(); };
    });
    const bVote = root.querySelector("#fa-vote");
    if (bVote) bVote.onclick = () => sendAction({ action: "vote", targetId: [...state.selectedIds][0] });
    const bRev = root.querySelector("#fa-force-rev");
    if (bRev) bRev.onclick = () => sendAction({ action: "force_reveal" });
    const bAg = root.querySelector("#fa-again");
    if (bAg) bAg.onclick = () => startSelectedGame({});
  }

  // ==================== 8. 神算大富翁（Wits & Wagers 原生联机） ====================
  function renderWits(root, g, me) {
    const isScreen = state.role === "host" || me.isScreenOnly;
    const pMap = Object.fromEntries(g.players.map((p) => [p.id, p]));
    const q = g.question || {};
    const roundKey = `${g.id}_${g.round}_${g.phase}`;
    if (state.witsRoundKey !== roundKey) {
      state.witsRoundKey = roundKey;
      state.witsInput = "";
      state.witsDraftBets = {};
    }

    const phaseMeta = {
      guess:   { label: `第 ${g.round}/${g.totalRounds} 题 · 估数阶段`, total: 30, guide: isScreen ? "所有玩家正在手机端暗箱输入估值数字，大屏隐藏答案" : "凭直觉输入最接近正确答案的数字，越准越容易拿答题奖！" },
      discuss: { label: `第 ${g.round}/${g.totalRounds} 题 · 亮数讨论`, total: 30, guide: "所有匿名估值已按从小到大排列！先讨论 30 秒，再决定把筹码押在哪个档位" },
      bet:     { label: `第 ${g.round}/${g.totalRounds} 题 · 筹码押注`, total: 20, guide: `最多押 2 个档位（单档步长 5，本轮上限 ${g.maxBet}），靠边倍率更高！` },
      reveal:  { label: `第 ${g.round}/${g.totalRounds} 题 · 真相揭晓`, total: 0,  guide: "已按「最接近正确答案（绝对误差最小）」自动结算筹码与答题奖！" },
      ended:   { label: "🏆 神算大富翁 · 终局榜单", total: 0, guide: "7 题全部结束！可一键同步净胜负到全局筹码账本" },
    }[g.phase] || { label: "神算大富翁", total: 30, guide: "" };

    const myBal = g.balances?.[me.id] ?? 0;
    const myLimit = Math.min(g.maxBet || 20, myBal);
    const draftTotal = Object.values(state.witsDraftBets).reduce((a, b) => a + b, 0);
    const draftBuckets = Object.keys(state.witsDraftBets).filter((k) => state.witsDraftBets[k] > 0);
    const ls = g.lastSettlement;

    root.innerHTML = `
      ${renderRoundHud({
        phaseLabel: phaseMeta.label,
        guide: phaseMeta.guide,
        endsAt: g.phaseEndsAt,
        totalSec: phaseMeta.total,
        extraBadge: isScreen ? "📺 大屏公屏" : `🪙 我的积分 ${myBal}`,
      })}

      ${state.error ? `<div class="rw-alert">${esc(state.error)}</div>` : ""}

      ${q.question && g.phase !== "ended" ? `
        <div class="wits-q-card">
          <div style="font-size:11.5px;font-weight:900;color:#FFD23F;letter-spacing:1px;">${esc(q.category || "趣味冷知识")} · 单位：${esc(q.unit || "")}（范围 ${formatNumberDisplay(q.min)} ~ ${formatNumberDisplay(q.max)}）</div>
          <div class="wits-q-text">${esc(q.question)}</div>
          <div style="font-size:12px;color:#94a3b8;font-weight:700;">
            ${g.phase === "guess" ? `已提交估值：${g.guessedIds.length} / ${g.players.length} 人` : g.phase === "bet" ? `已锁定押注：${g.betLockedIds.length} / ${g.players.length} 人` : ""}
          </div>
        </div>
      ` : ""}

      ${g.phase === "guess" ? `
        ${isScreen ? `
          <div class="rw-panel">
            <h3><span>玩家提交进度（${g.guessedIds.length}/${g.players.length}）</span></h3>
            <div class="seat-grid">
              ${g.players.map((p) => {
                const ok = g.guessedIds.includes(p.id);
                return `<div class="seat-btn ${ok ? "sel" : ""}"><div class="seat-top"><span class="seat-no">${p.seat}号</span><span class="tag-pill ${ok ? "tag-good" : ""}">${ok ? "✅ 已锁数" : "思考中…"}</span></div><div class="seat-name">${esc(p.avatar)} ${esc(p.name)}</div></div>`;
              }).join("")}
            </div>
          </div>
        ` : g.myGuess !== null && g.myGuess !== undefined ? `
          <div class="rw-panel" style="text-align:center;padding:24px;">
            <div style="font-size:13px;color:var(--text-muted);">你已提交估值</div>
            <div style="font-size:38px;font-weight:900;color:#FFD23F;margin:8px 0;">${formatNumberDisplay(g.myGuess)} ${esc(q.unit || "")}</div>
            <div style="font-size:12.5px;color:var(--text-muted);">等待其余玩家提交（${g.guessedIds.length}/${g.players.length}）…</div>
            ${me.isHost ? `<button class="arc-btn sm dark" id="w-force-disc" type="button" style="margin-top:14px;">⏭️ 不等了·立即亮数</button>` : ""}
          </div>
        ` : `
          <div class="rw-panel">
            <div class="wits-num-display">
              <span style="font-size:13px;color:#94a3b8;font-weight:700;">我的估值</span>
              <span>${state.witsInput ? formatNumberDisplay(state.witsInput) : "0"} <small style="font-size:14px;color:#cbd5e1;">${esc(q.unit || "")}</small></span>
            </div>
            <div class="arc-kp-grid">
              ${["1","2","3","4","5","6","7","8","9", (q.precision > 0 ? "." : "clr"), "0", "del"].map((k) => {
                const txt = k === "del" ? "⌫" : k === "clr" ? "清空" : k;
                return `<button class="arc-kp-key ${k === "del" || k === "clr" ? "del" : ""}" data-wk="${k}" type="button">${txt}</button>`;
              }).join("")}
            </div>
            <button class="arc-btn gold full" id="w-submit-guess" type="button" style="margin-top:12px;font-size:17px;">🔒 锁定估值数字</button>
          </div>
        `}
      ` : ""}

      ${g.phase === "discuss" || g.phase === "bet" || g.phase === "reveal" ? `
        <div class="rw-panel">
          <h3>
            <span>${g.phase === "reveal" ? "🎯 答案揭晓与倍率档位" : "📊 匿名估值档位（从小到大排序）"}</span>
            ${g.phase === "bet" && !isScreen ? `<span class="tag-pill tag-good">已押 ${draftTotal} / 上限 ${myLimit}</span>` : ""}
          </h3>
          ${ls ? `
            <div style="background:rgba(34,197,94,0.16);border:2px solid #4ade80;border-radius:16px;padding:14px;margin-bottom:12px;text-align:center;">
              <div style="font-size:12px;color:#86efac;font-weight:900;">✅ 权威正确答案</div>
              <div style="font-size:34px;font-weight:900;color:#fff;margin:4px 0;">${formatNumberDisplay(ls.answer)} ${esc(ls.unit || "")}</div>
              <div style="font-size:12.5px;color:#e2e8f0;line-height:1.5;">${esc(ls.explanation || "")}</div>
              <div style="font-size:11px;color:#94a3b8;margin-top:4px;">来源：${esc(ls.source || "核验题库")}</div>
            </div>
          ` : ""}
          <div class="wits-bucket-grid">
            ${(g.buckets || []).map((b) => {
              const isWin = ls && (ls.winBucketIds || []).includes(b.id);
              const myAmt = g.myBet ? (g.myBet.stakes?.[b.id] || 0) : (state.witsDraftBets[b.id] || 0);
              const guesserNames = (b.guesserIds || []).map((id) => pMap[id] ? `${pMap[id].avatar}${pMap[id].name}` : "").filter(Boolean).join("、");
              return `
                <div class="wits-bucket ${isWin ? "is-win" : myAmt > 0 ? "is-mine" : ""}">
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <span class="wits-mult-badge">×${b.mult} 倍</span>
                    <span style="font-size:11px;color:#94a3b8;font-weight:800;">${b.isRef ? "📌 参考档" : `${b.count || 1} 人同数`}</span>
                  </div>
                  <div class="wits-bucket-val">${formatNumberDisplay(b.value)} <small style="font-size:12px;color:#cbd5e1;">${esc(q.unit || "")}</small></div>
                  ${guesserNames ? `<div style="font-size:11px;color:#fde68a;">估数：${esc(guesserNames)}</div>` : ""}
                  ${g.phase === "bet" && !isScreen && !g.myBet ? `
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:4px;">
                      <button class="arc-btn sm dark" data-wbet="${b.id}" data-wd="-5" type="button" style="padding:6px 10px;">-5</button>
                      <strong style="font-size:15px;color:#FFD23F;">${myAmt}</strong>
                      <button class="arc-btn sm gold" data-wbet="${b.id}" data-wd="5" type="button" style="padding:6px 10px;">+5</button>
                    </div>
                  ` : myAmt > 0 ? `<div style="font-size:12px;font-weight:900;color:#FFD23F;">🪙 我押了 ${myAmt}</div>` : ""}
                </div>
              `;
            }).join("")}
          </div>

          ${g.phase === "discuss" && !isScreen ? `
            <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;">
              <button class="arc-btn gold" id="w-to-bet" type="button" style="flex:1;">🪙 进入押注</button>
              <button class="arc-btn dark" id="w-ext-disc" type="button">+15s 讨论</button>
            </div>
          ` : ""}

          ${g.phase === "bet" && !isScreen ? `
            ${g.myBet ? `
              <div style="text-align:center;margin-top:12px;font-size:13px;color:#FFD23F;font-weight:800;">
                ✅ 已锁定押注，等待其余玩家（${g.betLockedIds.length}/${g.players.length}）…
                ${me.isHost ? `<br/><button class="arc-btn sm dark" id="w-force-rev" type="button" style="margin-top:8px;">⏭️ 立即开奖</button>` : ""}
              </div>
            ` : `
              <div style="display:flex;gap:8px;margin-top:12px;">
                <button class="arc-btn dark" id="w-clear-bet" type="button">清空</button>
                <button class="arc-btn gold" id="w-lock-bet" type="button" style="flex:1;">🔒 锁定押注（共 ${draftTotal} 积分）</button>
              </div>
            `}
          ` : ""}

          ${g.phase === "reveal" && ls ? `
            <div style="margin-top:12px;display:grid;grid-template-columns:repeat(auto-fill,minmax(145px,1fr));gap:8px;">
              ${g.players.map((p) => {
                const d = ls.deltas?.[p.id] || 0;
                const bal = g.balances?.[p.id] ?? 0;
                return `<div class="seat-btn" style="min-height:60px;padding:10px;"><div class="seat-top"><span>${esc(p.avatar)} ${esc(p.name)}</span><strong style="color:${d > 0 ? "#4ade80" : d < 0 ? "#f87171" : "#94a3b8"};">${d > 0 ? "+" : ""}${d}</strong></div><div style="font-size:12px;color:#FFD23F;font-weight:800;">当前余额：${bal}</div></div>`;
              }).join("")}
            </div>
            ${!isScreen && me.isHost ? `
              <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;">
                <button class="arc-btn dark" id="w-void" type="button">⚖️ 本题存疑·作废换题</button>
                <button class="arc-btn gold" id="w-next" type="button" style="flex:1;">${g.round >= g.totalRounds ? "🏆 查看终局总榜" : "➡️ 进入下一题"}</button>
              </div>
            ` : ""}
          ` : ""}
        </div>
      ` : ""}

      ${g.phase === "ended" ? `
        <div class="rw-panel" style="text-align:center;">
          <h2 class="serif" style="color:#FFD23F;margin-bottom:10px;">🏆 神算大富翁 · 终局榜单</h2>
          <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px;">
            ${[...g.players].sort((a, b) => (g.balances[b.id] || 0) - (g.balances[a.id] || 0)).map((p, i) => `
              <div class="crown-hour-row ${i === 0 ? "has-thief" : ""}" style="justify-content:space-between;">
                <div style="display:flex;align-items:center;gap:10px;">
                  <span class="crown-die-badge">${i + 1}</span>
                  <strong>${esc(p.avatar)} ${esc(p.name)} ${g.winnerIds.includes(p.id) ? "👑" : ""}</strong>
                </div>
                <strong style="font-size:18px;color:#FFD23F;">🪙 ${g.balances[p.id] || 0}</strong>
              </div>
            `).join("")}
          </div>
          ${!isScreen ? `
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="arc-btn gold" id="w-sync-ledger" type="button" style="flex:1;">🪙 赢家记入全局筹码 (+15)</button>
              <button class="arc-btn dark" id="w-again" type="button">🔄 再来一局</button>
            </div>
          ` : ""}
        </div>
      ` : ""}

      ${!isScreen && me.isHost ? `<div style="text-align:center;margin-top:12px;"><button class="btn btn-sm" id="btn-end-game" type="button">结束本局返回选座</button></div>` : ""}
    `;

    root.querySelectorAll("[data-wk]").forEach((btn) => {
      btn.onclick = () => {
        const k = btn.dataset.wk;
        if (window.PartySFX) window.PartySFX.tap();
        if (k === "del") state.witsInput = state.witsInput.slice(0, -1);
        else if (k === "clr") state.witsInput = "";
        else if (k === ".") { if (!state.witsInput.includes(".")) state.witsInput = (state.witsInput || "0") + "."; }
        else if (state.witsInput.length < 12) state.witsInput = (state.witsInput === "0" ? k : state.witsInput + k);
        render();
      };
    });
    const bSubG = root.querySelector("#w-submit-guess");
    if (bSubG) bSubG.onclick = () => {
      const val = Number(state.witsInput);
      if (state.witsInput === "" || !Number.isFinite(val)) { state.error = "请先用键盘输入数字"; render(); return; }
      if (window.PartySFX) window.PartySFX.pop();
      sendAction({ action: "submit_guess", value: val });
    };
    root.querySelectorAll("[data-wbet]").forEach((btn) => {
      btn.onclick = () => {
        const bid = btn.dataset.wbet;
        const delta = Number(btn.dataset.wd);
        const cur = state.witsDraftBets[bid] || 0;
        const next = Math.max(0, cur + delta);
        if (delta > 0) {
          if (draftTotal + delta > myLimit) { state.error = `本轮最多投入 ${myLimit} 积分`; render(); return; }
          if (cur === 0 && draftBuckets.length >= 2) { state.error = "最多只能押注 2 个不同档位"; render(); return; }
        }
        state.error = "";
        if (next === 0) delete state.witsDraftBets[bid];
        else state.witsDraftBets[bid] = next;
        if (window.PartySFX) window.PartySFX.tap();
        render();
      };
    });
    const bind = (id, fn) => { const el = root.querySelector(id); if (el) el.onclick = fn; };
    bind("#w-force-disc", () => sendAction({ action: "force_discuss" }));
    bind("#w-to-bet", () => sendAction({ action: "to_bet" }));
    bind("#w-ext-disc", () => sendAction({ action: "extend_discuss" }));
    bind("#w-clear-bet", () => { state.witsDraftBets = {}; render(); });
    bind("#w-lock-bet", () => sendAction({ action: "submit_bet", stakes: state.witsDraftBets }));
    bind("#w-force-rev", () => sendAction({ action: "force_reveal" }));
    bind("#w-void", () => sendAction({ action: "void_round" }));
    bind("#w-next", () => sendAction({ action: "next_round" }));
    bind("#w-again", () => startSelectedGame({}));
    bind("#w-sync-ledger", () => rewardWinners(g.winnerIds || [], 15, "神算大富翁冠军奖励"));
    bind("#btn-end-game", () => sendAction({ action: "close" }));
  }

  // ==================== 9. 皇冠大盗（Cheese Thief 原生联机） ====================
  function renderCrown(root, g, me) {
    const isScreen = state.role === "host" || me.isScreenOnly;
    const pMap = Object.fromEntries(g.players.map((p) => [p.id, p]));
    const priv = g.myPrivate;
    const rev = g.revealAll;

    const phaseMeta = {
      night:   { label: "🌙 深夜信息包 · 30秒快看", total: 30, guide: isScreen ? "所有玩家正在手机端私密查看掷骰点数、皇冠状态与同点醒来者" : "按住下方暗牌查看你的点数与身份！独自醒来的守卫可点圆桌偷看 1 人点数" },
      discuss: { label: "🗣️ 全员自由盘点 · 谁偷了皇冠", total: 120, guide: "结合「几点醒来」「皇冠在不在」「有没有撞见他人」互相盘问，找出皇冠大盗！" },
      vote:    { label: "🗳️ 同步指认大盗", total: 20, guide: "点击圆桌上的嫌疑人头像，再按底部大按钮锁定指认！" },
      revote:  { label: "⚖️ 平票复投 · 30秒决胜", total: 30, guide: "最高票平票！仅可从高亮平票候选中再次指认；若再平票则大盗直接获胜！" },
      ended:   { label: g.winner === "guards" ? "🛡️ 守卫阵营获胜！" : "👑 皇冠大盗阵营获胜！", total: 0, guide: g.winReason || "真相时间轴已全量揭晓" },
    }[g.phase] || { label: "皇冠大盗", total: 30, guide: "" };

    const canSelectSeat = !isScreen && (
      (g.phase === "night" && priv && priv.canInspect && !priv.inspection) ||
      (g.phase === "vote" && !g.myVote) ||
      (g.phase === "revote" && !g.myVote)
    );

    const roleGuide = !priv ? "" : priv.role === "thief"
      ? "你是【皇冠大盗】！你在你的点数偷走了皇冠，请编造合理的醒来时间，别被投出去！"
      : priv.role === "accomplice"
        ? `你是【大盗共犯】！你和 ${pMap[priv.thiefKnownId]?.seat || "?"}号 ${pMap[priv.thiefKnownId]?.name || ""} 同点醒来，请暗中掩护大盗脱身！`
        : "你是【皇宫守卫】！结合「皇冠在不在」推理大盗在哪一小时下手，投出真正的大盗！";

    root.innerHTML = `
      ${renderRoundHud({
        phaseLabel: phaseMeta.label,
        guide: phaseMeta.guide,
        endsAt: g.phaseEndsAt,
        totalSec: phaseMeta.total,
        extraBadge: g.phase === "night" ? `已看牌 ${g.readyIds.length}/${g.players.length}` : (g.phase === "vote" || g.phase === "revote") ? `已投票 ${g.votedIds.length}/${g.players.length}` : "",
      })}

      ${state.error ? `<div class="rw-alert">${esc(state.error)}</div>` : ""}

      ${g.phase !== "ended" ? `
        <div class="rt-stage" id="crown-rt"></div>
      ` : ""}

      ${!isScreen && priv && g.phase !== "ended" ? `
        <div class="rw-panel" style="border-color:#FFD23F;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px;">
            <strong style="color:#FFD23F;font-size:14px;">🔒 我的深夜秘密信息包（防偷窥）</strong>
            <button class="arc-btn sm ${state.flipped ? "gold" : "dark"}" id="cr-peek-toggle" type="button">${state.flipped ? "🙈 隐藏信息" : "👁️ 点击翻看"}</button>
          </div>
          ${state.flipped ? `
            <div style="background:rgba(15,23,42,0.85);border:1.5px solid rgba(255,210,63,0.45);border-radius:14px;padding:12px;">
              <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
                <span style="font-size:18px;font-weight:900;color:#FFD23F;">${esc(priv.roleName)}</span>
                <span class="crown-die-badge" style="width:auto;padding:0 12px;">🎲 ${priv.die} 点醒来</span>
              </div>
              <div style="margin-top:8px;font-size:13.5px;font-weight:800;color:${priv.crownPresent ? "#4ade80" : "#fb7185"};">
                ${priv.role === "thief" ? "👑 你在这个点亲手偷走了皇冠！" : priv.crownPresent ? "💎 你醒来时，皇冠还在原地！" : "⚠️ 你醒来时，皇冠已经被偷走了！"}
              </div>
              <div style="margin-top:6px;font-size:13px;color:#e2e8f0;">
                ${priv.coWakers.length ? `👥 与你同点醒来：${priv.coWakers.map((id) => `${pMap[id]?.seat}号 ${pMap[id]?.name}`).join("、")}` : "🌙 你是这个点唯一醒来的人！"}
              </div>
              ${priv.inspection ? `
                <div style="margin-top:8px;padding:8px 10px;border-radius:10px;background:rgba(56,189,248,0.18);border:1px solid #38bdf8;color:#bae6fd;font-size:13px;font-weight:800;">
                  🔍 查验结果：${pMap[priv.inspection.targetId]?.seat}号 ${esc(pMap[priv.inspection.targetId]?.name || "")} 的骰子是 🎲 ${priv.inspection.die} 点
                </div>
              ` : priv.canInspect && g.phase === "night" ? `
                <div style="margin-top:8px;padding:8px 10px;border-radius:10px;background:rgba(255,210,63,0.16);border:1px dashed #FFD23F;color:#fde68a;font-size:12.5px;font-weight:800;">
                  ✨ 独醒特权：请点击上方圆桌任意 1 位其他玩家头像，偷偷查看 TA 的骰子点数！
                </div>
              ` : ""}
              <div class="role-guide-pill" style="margin-top:8px;">${esc(roleGuide)}</div>
            </div>
          ` : `<div style="text-align:center;padding:12px;color:#94a3b8;font-size:13px;">防身边人偷窥：点右上角「点击翻看」查看你的骰子点数与线索</div>`}
        </div>
      ` : ""}

      ${!isScreen && g.phase === "night" ? `
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${g.readyIds.includes(me.id)
            ? `<div class="rw-panel" style="flex:1;text-align:center;color:#FFD23F;font-weight:800;">✅ 你已准备好，等待其他人（${g.readyIds.length}/${g.players.length}）…</div>`
            : `<button class="arc-btn gold full" id="cr-ready" type="button">✅ 看完线索·准备进入讨论</button>`}
          ${me.isHost ? `<button class="arc-btn dark" id="cr-force-disc" type="button">⏭️ 立即开始讨论</button>` : ""}
        </div>
      ` : ""}

      ${!isScreen && g.phase === "discuss" ? `
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="arc-btn gold" id="cr-to-vote" type="button" style="flex:1;">🗳️ 结束讨论·立即指认</button>
          <button class="arc-btn dark" id="cr-ext-disc" type="button">+30s 延时</button>
        </div>
      ` : ""}

      ${!isScreen && (g.phase === "vote" || g.phase === "revote") ? `
        ${g.myVote ? `
          <div class="rw-panel" style="text-align:center;color:#FFD23F;font-weight:800;">
            ✅ 你已指认 ${g.myVote === "skip" ? "弃票" : `${pMap[g.myVote]?.seat}号 ${esc(pMap[g.myVote]?.name || "")}`}，等待其余玩家（${g.votedIds.length}/${g.players.length}）…
            ${me.isHost ? `<br/><button class="arc-btn sm dark" id="cr-force-rev" type="button" style="margin-top:8px;">⏭️ 立即揭晓真相</button>` : ""}
          </div>
        ` : `
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="arc-btn gold" id="cr-lock-vote" type="button" style="flex:1;" ${state.selectedIds.size ? "" : "disabled"}>
              🗳️ 锁定指认 ${state.selectedIds.size ? `${pMap[[...state.selectedIds][0]]?.seat}号 ${esc(pMap[[...state.selectedIds][0]]?.name || "")}` : "（请先点圆桌头像）"}
            </button>
            <button class="arc-btn dark" id="cr-skip-vote" type="button">弃票</button>
          </div>
        `}
      ` : ""}

      ${g.phase === "ended" && rev ? `
        <div class="rw-panel">
          <h3 style="margin-bottom:10px;"><span>🕰️ 1 点 → 6 点真相时间轴</span></h3>
          <div class="crown-timeline">
            ${(rev.timeline || []).map((row) => `
              <div class="crown-hour-row ${row.stoleHere ? "has-thief" : ""}">
                <div class="crown-die-badge">${row.hour}点</div>
                <div style="flex:1;">
                  <div style="font-size:13.5px;font-weight:900;color:#fff;">
                    ${row.wakers.length ? row.wakers.map((id) => {
                      const p = pMap[id];
                      const tag = id === rev.thiefId ? "👑大盗" : (rev.accomplices || []).includes(id) ? "🤝共犯" : "";
                      return `${p?.avatar || ""}${p?.seat || ""}号${p?.name || ""}${tag ? `(${tag})` : ""}`;
                    }).join(" · ") : "无人醒来"}
                  </div>
                  <div style="font-size:11.5px;color:${row.stoleHere ? "#fda4af" : row.crownPresentBefore ? "#86efac" : "#94a3b8"};margin-top:2px;">
                    ${row.stoleHere ? "🚨 皇冠在此刻被偷走！" : row.crownPresentBefore ? "💎 皇冠仍在原地" : "💨 皇冠已失窃"}
                  </div>
                </div>
              </div>
            `).join("")}
          </div>
          ${!isScreen ? `
            <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap;">
              <button class="arc-btn gold" id="cr-reward" type="button" style="flex:1;">🪙 胜方记入全局筹码 (+10)</button>
              <button class="arc-btn dark" id="cr-again" type="button">🔄 再来一局</button>
            </div>
          ` : ""}
        </div>
      ` : ""}

      ${!isScreen && me.isHost ? `<div style="text-align:center;margin-top:12px;"><button class="btn btn-sm" id="btn-end-game" type="button">结束本局返回选座</button></div>` : ""}
    `;

    const rtEl = root.querySelector("#crown-rt");
    if (rtEl) {
      const revoteSet = g.phase === "revote" ? new Set(g.revoteCandidates || []) : null;
      mountRoundTable(rtEl, {
        players: g.players,
        meId: me.id,
        selectedIds: state.selectedIds,
        lineColor: g.phase === "night" ? "#38bdf8" : "#FF4D5A",
        centerHtml: `
          <div style="text-align:center;">
            <div style="font-size:28px;">👑</div>
            <div style="font-size:12px;font-weight:900;color:#FFD23F;">${g.phase === "night" ? "深夜行动" : g.phase === "discuss" ? "自由盘点" : "投票捉贼"}</div>
          </div>
        `,
        getBadge: (p) => {
          if (g.phase === "night" && g.readyIds.includes(p.id)) return { text: "已看", cls: "good" };
          if ((g.phase === "vote" || g.phase === "revote") && g.votedIds.includes(p.id)) return { text: "已投", cls: "good" };
          if (revoteSet && revoteSet.has(p.id)) return { text: "平票", cls: "evil" };
          return null;
        },
        onSeatClick: canSelectSeat ? (p) => {
          if (p.id === me.id) return;
          if (revoteSet && !revoteSet.has(p.id)) return;
          if (g.phase === "night" && priv && priv.canInspect && !priv.inspection) {
            if (window.PartySFX) window.PartySFX.pop();
            state.flipped = true;
            sendAction({ action: "inspect", targetId: p.id });
            return;
          }
          state.selectedIds = new Set([p.id]);
          render();
        } : null,
      });
    }

    const bind = (id, fn) => { const el = root.querySelector(id); if (el) el.onclick = fn; };
    bind("#cr-peek-toggle", () => { state.flipped = !state.flipped; if (window.PartySFX) window.PartySFX.tap(); render(); });
    bind("#cr-ready", () => sendAction({ action: "ready_night" }));
    bind("#cr-force-disc", () => sendAction({ action: "to_discuss" }));
    bind("#cr-to-vote", () => sendAction({ action: "to_vote" }));
    bind("#cr-ext-disc", () => sendAction({ action: "extend_discuss" }));
    bind("#cr-lock-vote", () => sendAction({ action: "vote", targetId: [...state.selectedIds][0] }));
    bind("#cr-skip-vote", () => sendAction({ action: "vote", targetId: "skip" }));
    bind("#cr-force-rev", () => sendAction({ action: "force_reveal" }));
    bind("#cr-again", () => startSelectedGame({}));
    bind("#cr-reward", () => {
      if (!rev) return;
      const evilSet = new Set([rev.thiefId, ...(rev.accomplices || [])]);
      const winIds = g.players.filter((p) => g.winner === "thief" ? evilSet.has(p.id) : !evilSet.has(p.id)).map((p) => p.id);
      rewardWinners(winIds, 10, `皇冠大盗（${g.winner === "thief" ? "大盗方" : "守卫方"}胜）`);
    });
    bind("#btn-end-game", () => sendAction({ action: "close" }));
  }

  // ==================== 启动 ====================
  async function boot() {
    document.documentElement.setAttribute("data-skin", localStorage.getItem(SKIN_KEY) || "newyear");
    document.documentElement.setAttribute("data-role", state.role);
    try {
      const h = await fetch(`${API_BASE}/health`).then((r) => r.json());
      state.isLocalPreview = h && h.mode === "local-preview";
    } catch {}

    document.querySelectorAll("#play-role-switch .role-btn").forEach((b) => {
      b.onclick = () => {
        state.role = b.dataset.role;
        localStorage.setItem(ROLE_KEY, state.role);
        document.documentElement.setAttribute("data-role", state.role);
        refreshGame();
      };
    });
    const skinBtn = document.getElementById("play-skin-btn");
    if (skinBtn) {
      const SKINS = ["newyear", "combat", "slate"];
      skinBtn.onclick = () => {
        const cur = document.documentElement.getAttribute("data-skin") || "newyear";
        const nxt = SKINS[(SKINS.indexOf(cur) + 1) % SKINS.length];
        document.documentElement.setAttribute("data-skin", nxt);
        localStorage.setItem(SKIN_KEY, nxt);
        if (window.PartySFX) window.PartySFX.pop();
      };
    }
    document.getElementById("play-qr-btn").onclick = openQr;
    document.getElementById("play-qr-close").onclick = () => { document.getElementById("play-qr-modal").hidden = true; };
    document.getElementById("play-qr-copy").onclick = async () => {
      try { await navigator.clipboard.writeText(document.getElementById("play-qr-url").textContent); } catch {}
    };
    const seerDone = document.getElementById("seer-res-done");
    if (seerDone) {
      seerDone.onclick = () => {
        document.getElementById("seer-res-modal").hidden = true;
        sendAction({ action: "seer_done" });
      };
    }
    const avClose = document.getElementById("avalon-guide-close");
    if (avClose) avClose.onclick = () => { document.getElementById("avalon-guide-modal").hidden = true; };

    // 轻量轮询兜底（在本地无 Socket.IO 时多窗口也能自动同步）
    setInterval(() => {
      if (state.session?.code && (!state.socket || !state.socket.connected) && !state.drawing) {
        refreshGame().catch(() => {});
      }
    }, 2000);

    // 4Hz 统一轮次倒计时 HUD 进度条平滑刷新 + 到点自动拉取状态
    setInterval(() => {
      const bars = document.querySelectorAll("[data-hud-ends-at]");
      if (!bars.length) return;
      const now = Date.now() + (state.clockOffsetMs || 0);
      let anyExpired = false;
      bars.forEach((bar) => {
        const endsAt = Number(bar.dataset.hudEndsAt || 0);
        const total = Number(bar.dataset.hudTotal || 30);
        const remMs = Math.max(0, endsAt - now);
        const remSec = Math.ceil(remMs / 1000);
        const pct = total > 0 ? Math.max(0, Math.min(100, (remMs / (total * 1000)) * 100)) : 0;
        const tEl = bar.querySelector("[data-hud-timer]");
        const fEl = bar.querySelector("[data-hud-fill]");
        if (tEl) {
          tEl.textContent = `⏱ ${remSec}s`;
          tEl.classList.toggle("urgent", remSec <= 5);
        }
        if (fEl) fEl.style.width = `${pct.toFixed(1)}%`;
        if (remMs <= 0) anyExpired = true;
      });
      if (anyExpired && Date.now() - state.lastHudAutoRefreshAt > 1500) {
        state.lastHudAutoRefreshAt = Date.now();
        refreshGame(true).catch(() => {});
      }
    }, 250);

    const saved = loadSession();
    const urlRoom = (new URLSearchParams(window.location.search).get("room") || "").trim();
    if (saved && (!urlRoom || urlRoom === saved.code)) {
      state.session = saved;
      try {
        connectSocket(saved.code);
        await refreshGame();
        return;
      } catch {
        saveSession(null);
      }
    }
    // 如果 URL 带了 ?room=XXXX（如扫码或从大厅拨盘跳入）：
    // - 大屏模式 (host)：免占位直连，仅展示进度！
    // - 手机模式 (guest)：用本机 deviceId 自动入座（1人1席不重复！）
    if (urlRoom) {
      try {
        if (state.role === "host") {
          const d = await api(`/api/rooms/${encodeURIComponent(urlRoom)}`);
          saveSession({ code: d.room.code, isScreenOnly: true, token: null, playerId: null });
          if (d.room.activeGameType) state.targetGame = d.room.activeGameType;
          else if (d.room.selectedGame) state.targetGame = d.room.selectedGame;
          connectSocket(d.room.code);
          await refreshGame(true);
          return;
        }
        const deviceId = window.getPartyDeviceId ? window.getPartyDeviceId() : "";
        const d = await api(`/api/rooms/${encodeURIComponent(urlRoom)}/join`, {
          method: "POST",
          body: JSON.stringify({ deviceId, playerName: "" }),
        });
        saveSession({ code: d.room.code, token: d.me.token, playerId: d.me.id });
        if (d.room.activeGameType) state.targetGame = d.room.activeGameType;
        connectSocket(d.room.code);
        await refreshGame(true);
        return;
      } catch (e) {
        state.error = e.message;
      }
    }
    render();
  }

  boot();
})();
