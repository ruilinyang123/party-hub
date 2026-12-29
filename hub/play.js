(() => {
  const API_BASE = "/hub-api";
  const SESSION_KEY = "party-hub-session-v1";
  const ROLE_KEY = "party-hub-role-v1";
  const SKIN_KEY = "party-hub-skin-v1";

  const GAME_META = {
    undercover: { name: "谁是卧底（联机版）", min: 3, art: "/assets/cards/undercover.jpg", tip: "3~10 人 · 3D 翻牌看词 · 大按钮投票" },
    avalon:     { name: "阿瓦隆（联机版）", min: 5, art: "/assets/cards/werewolf-king.jpg", tip: "5~10 人 · 自动视野 · 5轮任务与终局刺杀" },
    taboo:      { name: "害你在心口难开（联机版）", min: 2, art: "/assets/cards/codenames.jpg", tip: "2~10 人 · 隐藏自己禁词 · 一键抓包" },
    justone:    { name: "只言片语 Just One（联机版）", min: 3, art: "/assets/cards/wavelength.jpg", tip: "3~10 人 · 同时写提示 · 自动消重" },
    fakeartist: { name: "假面艺术家（联机版）", min: 3, art: "/assets/cards/decrypto.jpg", tip: "3~10 人 · 共享画布接力画一笔 · 揪出假面" },
  };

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
    drawing: false,
    currentStroke: [],
    error: "",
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

  async function refreshGame() {
    if (!state.session?.code) return;
    const isScreen = state.role === "host";
    const data = await api(`/api/rooms/${encodeURIComponent(state.session.code)}/game${isScreen ? "?view=screen" : ""}`);
    state.room = data.room;
    state.game = data.game;
    if (state.game && state.game.type) state.targetGame = state.game.type;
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

  // ==================== 渲染入口 ====================
  function render() {
    const pill = document.getElementById("play-room-pill");
    const me = myPlayer();
    pill.textContent = state.room && me ? `房号 ${state.room.code} · ${me.seat || "?"}号 ${me.name}` : "未入房";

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
    if (g.type === "undercover") renderUndercover(root, g, me);
    else if (g.type === "avalon") renderAvalon(root, g, me);
    else if (g.type === "taboo") renderTaboo(root, g, me);
    else if (g.type === "justone") renderJustOne(root, g, me);
    else if (g.type === "fakeartist") renderFakeArtist(root, g, me);
  }

  function renderJoinGate(root) {
    const meta = GAME_META[state.targetGame] || GAME_META.undercover;
    const urlRoom = new URLSearchParams(window.location.search).get("room") || "";
    root.innerHTML = `
      <div class="rw-panel" style="max-width:440px;margin:20px auto;">
        <h3 class="serif">${esc(meta.name)}</h3>
        <p style="font-size:13px;color:var(--text-muted);margin-bottom:14px;">${esc(meta.tip)}。先进入房间即可同步座位与全局筹码！</p>
        ${state.error ? `<div class="rw-alert">${esc(state.error)}</div>` : ""}
        <div class="rw-field"><label>你的昵称（留空随机）</label><input class="rw-input" id="g-nick" maxlength="16" placeholder="随时可改" /></div>
        <div class="rw-field"><label>输入 4 位房间号（直接开新房可留空）</label><input class="rw-input" id="g-code" value="${esc(urlRoom)}" placeholder="如 2027" maxlength="8" /></div>
        <div class="cta-2">
          <button class="btn btn-gold" id="g-btn-join" type="button">加入房间</button>
          <button class="btn" id="g-btn-create" type="button">创建新房间</button>
        </div>
      </div>
    `;
    root.querySelector("#g-btn-create").onclick = async () => {
      try {
        const d = await api("/api/rooms", { method: "POST", body: JSON.stringify({ playerName: root.querySelector("#g-nick").value }) });
        saveSession({ code: d.room.code, token: d.me.token, playerId: d.me.id });
        connectSocket(d.room.code);
        await refreshGame();
      } catch (e) { state.error = e.message; render(); }
    };
    root.querySelector("#g-btn-join").onclick = async () => {
      try {
        const code = root.querySelector("#g-code").value.trim();
        if (!code) throw new Error("请输入 4 位房间号，或点击创建新房间");
        const d = await api(`/api/rooms/${encodeURIComponent(code)}/join`, { method: "POST", body: JSON.stringify({ playerName: root.querySelector("#g-nick").value }) });
        saveSession({ code: d.room.code, token: d.me.token, playerId: d.me.id });
        connectSocket(d.room.code);
        await refreshGame();
      } catch (e) { state.error = e.message; render(); }
    };
  }

  function renderLobbyRoom(root, me) {
    const meta = GAME_META[state.targetGame] || GAME_META.undercover;
    const realPlayers = state.room.players.filter((p) => !p.isVirtual).sort((a, b) => (a.seat || 99) - (b.seat || 99));
    root.innerHTML = `
      <div class="play-hero">
        <div>
          <div class="play-kicker">ROOM #${esc(state.room.code)} · 准备入座</div>
          <div class="play-title serif">${esc(meta.name)}</div>
          <div class="play-desc">${esc(meta.tip)}（点击座位号可对齐现实顺时针位置）</div>
        </div>
        <div class="rw-row">
          <button class="btn btn-sm" id="btn-shuffle-seat" type="button">🎲 打乱座位</button>
          <button class="btn btn-sm btn-gold" id="btn-invite-play" type="button">📱 扫码拉人</button>
        </div>
      </div>

      ${state.error ? `<div class="rw-alert">${esc(state.error)}</div>` : ""}

      <div class="rw-panel">
        <h3><span>圆桌顺时针座位（已入座 ${realPlayers.length} 人，至少需 ${meta.min} 人）</span></h3>
        <div class="seat-grid">
          ${realPlayers.map((p) => `
            <button class="seat-btn ${p.id === me.id ? "sel" : ""}" data-seat="${p.seat}" type="button">
              <div class="seat-top">
                <span class="seat-no">${p.seat} 号位</span>
                ${p.id === me.id ? `<span class="tag-pill tag-good">我</span>` : `<span class="tag-pill">点此换座</span>`}
              </div>
              <div class="seat-name">${esc(p.avatar)} ${esc(p.name)}</div>
            </button>
          `).join("")}
        </div>
        ${state.targetGame === "undercover" ? `
          <label class="rw-switch" style="margin:10px 0;"><input type="checkbox" id="opt-blank" /><span>加入 1 名白板（5 人及以上生效）</span></label>
        ` : ""}
        <button class="big-cta btn-gold" id="btn-start-game" ${realPlayers.length < meta.min ? "disabled" : ""}>
          🚀 开始 ${esc(meta.name)}
        </button>
      </div>

      ${state.game ? `
        <div class="rw-panel" style="text-align:center;">
          <p style="font-size:13px;color:var(--text-muted);margin-bottom:10px;">房间当前正在进行：${esc(GAME_META[state.game.type]?.name || state.game.type)}</p>
          <button class="btn btn-gold" id="btn-enter-running" type="button">直接进入正在进行的游戏</button>
        </div>
      ` : ""}
    `;

    root.querySelector("#btn-invite-play").onclick = openQr;
    root.querySelector("#btn-shuffle-seat").onclick = async () => {
      await api(`/api/rooms/${state.session.code}/seat`, { method: "PATCH", body: JSON.stringify({ shuffle: true }) });
      await refreshGame();
    };
    root.querySelectorAll(".seat-btn").forEach((b) => {
      b.onclick = async () => {
        await api(`/api/rooms/${state.session.code}/seat`, { method: "PATCH", body: JSON.stringify({ seat: Number(b.dataset.seat) }) });
        await refreshGame();
      };
    });
    root.querySelector("#btn-start-game").onclick = () => {
      const blank = root.querySelector("#opt-blank")?.checked || false;
      startSelectedGame({ includeBlank: blank });
    };
    const btnRun = root.querySelector("#btn-enter-running");
    if (btnRun) btnRun.onclick = () => { state.targetGame = state.game.type; render(); };
  }

  // ==================== 1. 谁是卧底 ====================
  function renderUndercover(root, g, me) {
    const isScreen = state.role === "host";
    const startPl = g.players.find((p) => p.id === g.startPlayerId);
    const aliveSet = new Set(g.aliveIds);
    const amAlive = aliveSet.has(me.id);

    const headerHtml = `
      <div class="play-hero">
        <div>
          <div class="play-kicker">WHO IS UNDERCOVER · 第 ${g.round} 轮</div>
          <div class="play-title serif">${
            g.phase === "deal" ? "全员翻牌查看词语" :
            g.phase === "speak" ? `轮流描述（${startPl ? startPl.seat + "号 " + startPl.name : ""} 顺时针先说）` :
            g.phase === "vote" ? "全员大按钮投票揪卧底" :
            g.phase === "reveal" ? `${g.lastEliminated?.name || ""} 出局！继续下一轮` :
            `本局结束 · ${g.winner === "civ" ? "平民阵营胜利" : "卧底/白板逆袭胜利"}！`
          }</div>
          <div class="play-desc">${
            g.phase === "deal" ? `已记住词语：${g.readyIds.length} / ${g.aliveIds.length} 人` :
            g.phase === "vote" ? `已投票：${g.votedIds.length} / ${g.aliveIds.length} 人` :
            "听发言时可在手机随手标记怀疑对象"
          }</div>
        </div>
        <div class="rw-row">
          ${!isScreen && g.myWord ? `<button class="btn btn-sm btn-gold" id="uc-peek" type="button">👁️ 按住偷看词</button>` : ""}
          <button class="btn btn-sm" id="btn-end-game" type="button">结束返回选座</button>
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
          ${g.phase === "speak"
            ? `<button class="big-cta btn-gold" id="uc-to-vote">全员描述完 · 进入投票 ➡</button>`
            : isScreen
              ? `<button class="big-cta btn-gold" id="uc-force-rev">提前结算亮票（已投 ${g.votedIds.length}/${g.aliveIds.length}）</button>`
              : `<button class="big-cta btn-red" id="uc-cast-vote" ${!amAlive || !state.selectedIds.size ? "disabled" : ""}>${g.myVote ? "✅ 已提交投票（可改投）" : "🗳️ 确认投票淘汰选中玩家"}</button>`
          }
        </div>
      `;
    } else if (g.phase === "reveal") {
      const el = g.lastEliminated;
      bodyHtml = `
        <div class="rw-panel" style="text-align:center;">
          <h3 style="justify-content:center;font-size:22px;color:#ff7b89;">${esc(el?.name || "")} 被放逐出局（OUT）</h3>
          <p style="color:var(--text-muted);margin-bottom:16px;">游戏尚未结束，请继续下一轮描述！</p>
          <button class="big-cta btn-gold" id="uc-next-round">进入第 ${g.round + 1} 轮 ➡</button>
        </div>
      `;
    } else {
      const r = g.revealAll;
      const winIds = g.players.filter((p) => (g.winner === "civ" ? r.roles[p.id] === "civ" : r.roles[p.id] !== "civ")).map((p) => p.id);
      bodyHtml = `
        <div class="rw-panel" style="text-align:center;">
          <div style="font-size:13px;color:var(--accent);margin-bottom:6px;">本局词对揭晓</div>
          <div class="serif" style="font-size:26px;font-weight:900;margin-bottom:14px;">平民「${esc(r.civWord)}」 vs 卧底「${esc(r.spyWord)}」</div>
          <div class="seat-grid">${g.players.map((p) => `<div class="seat-btn"><div class="seat-top"><span class="seat-no">${p.seat}号</span><span class="tag-pill ${r.roles[p.id] === "civ" ? "tag-good" : "tag-evil"}">${r.roles[p.id] === "civ" ? "平民" : r.roles[p.id] === "spy" ? "卧底" : "白板"}</span></div><div class="seat-name">${esc(p.avatar)} ${esc(p.name)}</div></div>`).join("")}</div>
          <div class="cta-2" style="margin-top:12px;">
            <button class="btn btn-gold" id="uc-reward" type="button">🪙 获胜方 +10 筹码</button>
            <button class="btn" id="uc-again" type="button">再来一局 ↻</button>
          </div>
        </div>
      `;
      setTimeout(() => {
        const b1 = root.querySelector("#uc-reward");
        if (b1) b1.onclick = () => rewardWinners(winIds, 10, `谁是卧底（${g.winner === "civ" ? "平民胜" : "卧底胜"}）`);
        const b2 = root.querySelector("#uc-again");
        if (b2) b2.onclick = () => startSelectedGame({});
      }, 0);
    }

    root.innerHTML = headerHtml + bodyHtml;
    root.querySelector("#btn-end-game").onclick = () => sendAction({ action: "close" });

    const peek = root.querySelector("#uc-peek");
    if (peek) {
      peek.onpointerdown = () => { peek.textContent = `词：${g.myWord}`; };
      peek.onpointerup = peek.onpointerleave = () => { peek.textContent = "👁️ 按住偷看词"; };
    }
    const flip = root.querySelector("#uc-flip-box");
    if (flip) flip.onclick = () => { state.flipped = !state.flipped; render(); };
    const ready = root.querySelector("#uc-ready");
    if (ready) ready.onclick = () => { state.flipped = false; sendAction({ action: "ready" }); };
    const fSpk = root.querySelector("#uc-force-speak");
    if (fSpk) fSpk.onclick = () => sendAction({ action: "force_speak" });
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
          return `<div class="quest-orb ${cls}"><div style="font-size:11px;">第${i + 1}轮</div><div style="font-size:16px;font-weight:900;">${res ? (res.passed ? "🛡️ 蓝胜" : `🗡️ 红胜(${res.fails}败)`) : `${sz}人`}</div></div>`;
        }).join("")}
      </div>
    `;

    const headerHtml = `
      <div class="play-hero">
        <div>
          <div class="play-kicker">AVALON · 否决计数 ${g.rejectCount}/5</div>
          <div class="play-title serif">${
            g.phase === "deal" ? "3D 翻牌查看身份与视野" :
            g.phase === "propose" ? `第 ${g.questIdx + 1} 轮 · 队长 ${leader?.seat}号 ${leader?.name} 挑选 ${g.needSize} 名队员` :
            g.phase === "vote_team" ? `全员表决出征队伍（已投 ${g.votedIds.length}/${g.players.length}）` :
            g.phase === "quest" ? `出征队员执行任务（已提交 ${g.questSubmittedIds.length}/${g.proposedTeam.length}）` :
            g.phase === "assassinate" ? "蓝方已 3 胜 · 刺客发动终局刺杀梅林！" :
            `阿瓦隆结束 · ${g.winner === "good" ? "蓝方（正义）胜利" : "红方（邪恶）胜利"}`
          }</div>
          ${g.lastVoteReveal ? `<div class="play-desc">上轮投票：${g.lastVoteReveal.approves}/${g.lastVoteReveal.total} 同意（${g.lastVoteReveal.passed ? "通过" : "否决"}）</div>` : ""}
        </div>
        <div class="rw-row">
          ${!isScreen && g.myRoleName ? `<button class="btn btn-sm btn-gold" id="av-peek" type="button">👁️ 按住看底牌</button>` : ""}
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
          <div class="secret-wrap" id="av-flip-box" style="--card-art:url('/assets/cards/werewolf-king.jpg')">
            <div class="secret-inner ${state.flipped ? "flipped" : ""}">
              <div class="secret-face secret-front">
                <div class="serif" style="font-size:20px;font-weight:800;color:var(--accent);">阿瓦隆身份牌</div>
                <div style="font-size:12px;color:#d6c7bc;margin-top:4px;">轻点翻开查看底牌与视野 ↻</div>
              </div>
              <div class="secret-face secret-back">
                <div style="font-size:12px;color:#7a6a58;margin-bottom:6px;">你的身份</div>
                <div class="serif" style="font-size:22px;font-weight:900;color:${g.myIsEvil ? "#b91c1c" : "#1d4ed8"};">${esc(g.myRoleName || "")}</div>
                <div style="margin-top:14px;font-size:13px;color:#3a3028;">
                  ${g.myVision.length ? `<b>你的专属视野：</b><br/>` + g.myVision.map((v) => {
                    const pl = g.players.find((x) => x.id === v.id);
                    return `${pl?.seat}号 ${esc(pl?.name)}（${esc(v.label)}）`;
                  }).join("<br/>") : "你没有额外夜间视野，请靠发言推理！"}
                </div>
              </div>
            </div>
          </div>
          <button class="big-cta btn-gold" id="av-ready" ${g.readyIds.includes(me.id) ? "disabled" : ""}>${g.readyIds.includes(me.id) ? "✅ 已确认，等待他人..." : "✅ 我已记住身份与视野"}</button>
        </div>
      `;
    } else if (g.phase === "propose") {
      bodyHtml = `
        <div class="rw-panel">
          <h3><span>${isLeader && !isScreen ? `你是队长！请点选 ${g.needSize} 名出征队员（已选 ${state.selectedIds.size}/${g.needSize}）` : `等待队长 ${esc(leader?.name || "")} 挑选 ${g.needSize} 名队员`}</span></h3>
          <div class="seat-grid">
            ${g.players.map((p) => {
              const sel = state.selectedIds.has(p.id);
              const vis = !isScreen && visionMap[p.id] ? `<span class="tag-pill tag-evil">${esc(visionMap[p.id])}</span>` : "";
              return `<button class="seat-btn ${sel ? "sel-blue" : ""}" data-pid="${p.id}" type="button"><div class="seat-top"><span class="seat-no">${p.seat}号${p.id === g.leaderId ? " 👑队长" : ""}</span>${vis}</div><div class="seat-name">${esc(p.avatar)} ${esc(p.name)}</div></button>`;
            }).join("")}
          </div>
          ${(isLeader || me.isHost) && !isScreen ? `<button class="big-cta btn-gold" id="av-propose" ${state.selectedIds.size !== g.needSize ? "disabled" : ""}>确认提议这 ${g.needSize} 人出征 ➡</button>` : ""}
        </div>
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
      bodyHtml = `
        <div class="rw-panel">
          <h3><span>🎯 刺客终局刺杀（选出你认为的梅林）</span></h3>
          <div class="seat-grid">${g.players.map((p) => `<button class="seat-btn ${state.selectedIds.has(p.id) ? "sel-red" : ""}" data-pid="${p.id}" type="button"><div class="seat-top"><span class="seat-no">${p.seat}号</span></div><div class="seat-name">${esc(p.avatar)} ${esc(p.name)}</div></button>`).join("")}</div>
          ${isAss && !isScreen ? `<button class="big-cta" style="background:#d93848;color:#fff;" id="av-kill" ${!state.selectedIds.size ? "disabled" : ""}>🗡️ 确认刺杀选中玩家</button>` : ""}
        </div>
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

    const peek = root.querySelector("#av-peek");
    if (peek) {
      peek.onpointerdown = () => { peek.textContent = g.myRoleName; };
      peek.onpointerup = peek.onpointerleave = () => { peek.textContent = "👁️ 按住看底牌"; };
    }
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
    if (qOk) qOk.onclick = () => sendAction({ action: "quest_card", card: "success" });
    const qFail = root.querySelector("#av-q-fail");
    if (qFail) qFail.onclick = () => sendAction({ action: "quest_card", card: "fail" });
    const bKill = root.querySelector("#av-kill");
    if (bKill) bKill.onclick = () => sendAction({ action: "assassinate", targetId: [...state.selectedIds][0] });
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
                <div class="serif" style="font-size:24px;font-weight:900;text-align:center;color:${isMe ? "var(--text-muted)" : "var(--accent)"};margin:8px 0;">
                  ${isMe ? "🔒 保密" : esc(w || "🔒")}
                </div>
                ${!isMe && !isScreen ? `<button class="btn btn-sm" style="background:#d93848;color:#fff;width:100%;" data-catch="${p.id}" type="button">🚨 抓包！TA 说了</button>` : `<div style="font-size:11px;text-align:center;color:var(--text-muted);">${isMe ? "千万别猜中说出自己禁词" : "大屏隐藏词防剧透"}</div>`}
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

  // ==================== 启动 ====================
  async function boot() {
    document.documentElement.setAttribute("data-skin", localStorage.getItem(SKIN_KEY) || "newyear");
    document.documentElement.setAttribute("data-role", state.role);

    document.querySelectorAll("#play-role-switch .role-btn").forEach((b) => {
      b.onclick = () => {
        state.role = b.dataset.role;
        localStorage.setItem(ROLE_KEY, state.role);
        document.documentElement.setAttribute("data-role", state.role);
        refreshGame();
      };
    });
    document.getElementById("play-qr-btn").onclick = openQr;
    document.getElementById("play-qr-close").onclick = () => { document.getElementById("play-qr-modal").hidden = true; };
    document.getElementById("play-qr-copy").onclick = async () => {
      try { await navigator.clipboard.writeText(document.getElementById("play-qr-url").textContent); } catch {}
    };

    const saved = loadSession();
    const urlRoom = new URLSearchParams(window.location.search).get("room");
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
    render();
  }

  boot();
})();
