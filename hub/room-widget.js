(() => {
  const API_BASE = "/hub-api";
  const STORAGE_KEY = "party-hub-session-v1";
  const ROLE_KEY = "party-hub-role-v1";
  const AVATARS = ["🦊", "🐼", "🐯", "🐸", "🦁", "🐰", "🐙", "🦄", "🐲", "🐧", "🐨", "🐻", "🦉", "🐱", "🐶", "🦖"];

  const STAGE_PRESETS = {
    werewolf: {
      label: "狼人杀流程",
      steps: [
        { title: "天黑请闭眼", hint: "全体玩家闭眼，准备进入夜间行动阶段。", art: "/assets/cards/werewolf-king.jpg", dawn: false },
        { title: "狼人请睁眼", hint: "狼人互相确认身份，商议并选定今晚袭击目标。", art: "/assets/cards/werewolf-king.jpg", dawn: false },
        { title: "预言家请睁眼", hint: "预言家查验一名玩家身份，确认手势后闭眼。", art: "/assets/cards/werewolf-seer.jpg", dawn: false },
        { title: "女巫请睁眼", hint: "女巫决定是否使用解药或毒药，操作后闭眼。", art: "/assets/cards/werewolf-witch.jpg", dawn: false },
        { title: "天亮了 · 公布昨夜情况", hint: "公布昨晚平安夜或出局玩家，开始竞选与遗言。", art: "/assets/cards/werewolf-king.jpg", dawn: true },
        { title: "轮流发言讨论", hint: "开启下方大屏发言倒计时，每人限时陈述与盘逻辑。", art: "/assets/cards/werewolf-seer.jpg", dawn: true },
        { title: "全员放逐投票", hint: "点击右侧发起投票，手机端提交后在大屏统一揭晓！", art: "/assets/cards/werewolf-witch.jpg", dawn: true },
      ],
    },
    whoisspy: {
      label: "谁是卧底流程",
      steps: [
        { title: "各自翻牌查看秘密词", hint: "确认自己的词语后翻回牌背，切勿让旁人看到。", art: "/assets/cards/undercover.jpg", dawn: false },
        { title: "轮流一句话描述", hint: "按顺序用一句话描述词语，不能直接说出词中字。", art: "/assets/cards/undercover.jpg", dawn: true },
        { title: "投票选出卧底", hint: "右侧发起投票，手机投出最可疑的人，大屏揭晓票数！", art: "/assets/cards/undercover.jpg", dawn: true },
        { title: "公布身份 & 记分", hint: "揭晓出局者身份；若结束可切到「筹码总榜」给胜者加积分。", art: "/assets/cards/undercover.jpg", dawn: true },
      ],
    },
    free: {
      label: "麻将 / 自由派对",
      steps: [
        { title: "欢迎来到跨年派对", hint: "大家可自由切到游戏大厅选游戏，或在手机端随时记筹码。", art: "", dawn: true },
        { title: "限时挑战 / 互动环节", hint: "使用倒计时和全局投票功能，让大屏帮你控场！", art: "", dawn: true },
        { title: "终局筹码清算", hint: "切到「筹码总榜」查看最终盈亏与最少次数转账方案。", art: "", dawn: true },
      ],
    },
  };

  const state = {
    entryMode: "hub", // "hub" | "ledger"
    role: "guest",    // 默认游客模式 "guest" | "host"
    activeTab: "games", // "games" | "stage" | "ledger" | "room"
    mobileLedgerSub: "record", // "record" | "rank" | "tx" | "settle"
    hostRecordModal: false,
    session: null,
    room: null,
    me: null,
    socket: null,
    txMode: "transfer",
    selectedPayers: new Set(),
    selectedTargets: new Set(),
    draftAmount: "",
    draftNote: "",
    draftToId: "",
    rate: 1,
    authModalOpen: false,
    authTab: "create",
    profileModalOpen: false,
    myVoteOptionId: null,
    errorMsg: "",
  };

  function loadSession() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveSession(sess) {
    state.session = sess;
    if (sess) localStorage.setItem(STORAGE_KEY, JSON.stringify(sess));
    else localStorage.removeItem(STORAGE_KEY);
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtNum(n) {
    const num = Number(n) || 0;
    const s = Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, "");
    return num > 0 ? `+${s}` : s;
  }

  function chipClass(n) {
    const num = Number(n) || 0;
    if (num > 0) return "chip-pos";
    if (num < 0) return "chip-neg";
    return "chip-zero";
  }

  function fmtTimer(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function getCurrentRemainingSec() {
    const t = state.room?.stage?.timer;
    if (!t) return 60;
    if (t.running && t.endsAt) {
      return Math.max(0, Math.ceil((t.endsAt - Date.now()) / 1000));
    }
    return Number(t.remainingSec ?? t.durationSec ?? 60);
  }

  async function api(path, options = {}) {
    const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
    if (state.session?.token) headers["X-Player-Token"] = state.session.token;
    const resp = await fetch(`${API_BASE}${path}`, { ...options, headers });
    const text = await resp.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      throw new Error("房间服务未连接，请确认后端已启动");
    }
    if (!resp.ok) throw new Error(data.error || `请求失败 (${resp.status})`);
    return data;
  }

  function connectSocket(code) {
    if (typeof window.io !== "function") return;
    if (state.socket) {
      state.socket.disconnect();
      state.socket = null;
    }
    state.socket = window.io(window.location.origin, {
      path: `${API_BASE}/socket.io`,
      transports: ["websocket", "polling"],
      reconnection: true,
    });
    state.socket.on("connect", () => state.socket.emit("joinRoom", { code }));
    state.socket.on("roomUpdated", (room) => {
      state.room = room;
      syncMeFromRoom();
      renderAll();
    });
  }

  function syncMeFromRoom() {
    if (!state.room || !state.session) {
      state.me = null;
      return;
    }
    const found = state.room.players.find((p) => p.id === state.session.playerId);
    if (found) state.me = found;
  }

  function updateUrlRoomParam(code) {
    try {
      const u = new URL(window.location.href);
      if (code) u.searchParams.set("room", code);
      else u.searchParams.delete("room");
      window.history.replaceState({}, "", u.toString());
    } catch {}
  }

  function canRecord() {
    if (!state.room || !state.me) return false;
    return !state.room.hostOnlyRecord || state.me.isHost;
  }

  // ---------- 视图与角色切换 ----------
  function setRole(role) {
    state.role = role === "host" ? "host" : "guest";
    localStorage.setItem(ROLE_KEY, state.role);
    document.documentElement.setAttribute("data-role", state.role);

    document.querySelectorAll("#role-switch .role-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.role === state.role);
    });

    if (state.role === "host" && state.activeTab === "room") {
      state.activeTab = "games";
    }
    setActiveTab(state.activeTab);
    renderAll();
  }

  function setActiveTab(tab) {
    if (state.entryMode === "ledger") {
      state.activeTab = "ledger";
      return;
    }
    state.activeTab = tab;
    document.querySelectorAll(".view-pane").forEach((p) => p.classList.remove("active"));
    const target = document.getElementById(`pane-${tab}`);
    if (target) target.classList.add("active");

    document.querySelectorAll("#host-tabs .host-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.htab === tab);
    });
    document.querySelectorAll("#guest-nav .gnav-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.gtab === tab);
    });
    renderAll();
  }

  // ---------- 业务接口调用 ----------
  async function createRoom(payload) {
    state.errorMsg = "";
    const data = await api("/api/rooms", { method: "POST", body: JSON.stringify(payload) });
    saveSession({ code: data.room.code, token: data.me.token, playerId: data.me.id });
    state.room = data.room;
    syncMeFromRoom();
    connectSocket(data.room.code);
    state.authModalOpen = false;
    updateUrlRoomParam(data.room.code);
    renderAll();
  }

  async function joinRoom(payload) {
    state.errorMsg = "";
    const code = String(payload.code || "").trim();
    const data = await api(`/api/rooms/${encodeURIComponent(code)}/join`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    saveSession({ code: data.room.code, token: data.me.token, playerId: data.me.id });
    state.room = data.room;
    syncMeFromRoom();
    connectSocket(data.room.code);
    state.authModalOpen = false;
    updateUrlRoomParam(data.room.code);
    renderAll();
  }

  function leaveRoom() {
    if (state.socket) { state.socket.disconnect(); state.socket = null; }
    saveSession(null);
    state.room = null;
    state.me = null;
    state.selectedPayers.clear();
    state.selectedTargets.clear();
    updateUrlRoomParam(null);
    renderAll();
  }

  async function updateProfile(name, avatar) {
    const data = await api(`/api/rooms/${state.room.code}/profile`, {
      method: "PATCH",
      body: JSON.stringify({ name, avatar }),
    });
    state.room = data.room;
    syncMeFromRoom();
    state.profileModalOpen = false;
    renderAll();
  }

  async function addVirtualPlayer(name) {
    const data = await api(`/api/rooms/${state.room.code}/virtual-players`, {
      method: "POST",
      body: JSON.stringify({ name }),
    });
    state.room = data.room;
    renderAll();
  }

  async function toggleHostOnly(val) {
    const data = await api(`/api/rooms/${state.room.code}/settings`, {
      method: "PATCH",
      body: JSON.stringify({ hostOnlyRecord: val }),
    });
    state.room = data.room;
    renderAll();
  }

  async function submitTransaction(payload) {
    const data = await api(`/api/rooms/${state.room.code}/transactions`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    state.room = data.room;
    state.draftAmount = "";
    state.draftNote = "";
    syncMeFromRoom();
    state.hostRecordModal = false;
    renderAll();
  }

  async function undoTransaction(txId) {
    const data = await api(`/api/rooms/${state.room.code}/transactions/${txId}/undo`, { method: "POST" });
    state.room = data.room;
    syncMeFromRoom();
    renderAll();
  }

  async function resetRoomLedger() {
    if (!window.confirm("确定清空本房间所有筹码流水重新开局吗？成员会保留。")) return;
    const data = await api(`/api/rooms/${state.room.code}/reset`, { method: "POST" });
    state.room = data.room;
    syncMeFromRoom();
    renderAll();
  }

  async function updateStage(payload) {
    const data = await api(`/api/rooms/${state.room.code}/stage`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    state.room = data.room;
    renderAll();
  }

  async function managePoll(payload) {
    const data = await api(`/api/rooms/${state.room.code}/poll`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    state.room = data.room;
    if (payload.action === "create") state.myVoteOptionId = null;
    renderAll();
  }

  async function castVote(optionId) {
    const data = await api(`/api/rooms/${state.room.code}/poll/vote`, {
      method: "POST",
      body: JSON.stringify({ optionId }),
    });
    state.myVoteOptionId = optionId;
    state.room = data.room;
    renderAll();
  }

  function openInviteQr(toLedger = false) {
    const url = state.room
      ? `${window.location.origin}${toLedger ? "/ledger/" : "/"}?room=${encodeURIComponent(state.room.code)}`
      : `${window.location.origin}/`;
    const modal = document.getElementById("rw-qr-modal");
    document.getElementById("rw-qr-title").textContent = state.room
      ? `${state.room.name}（房号 ${state.room.code}）`
      : "扫码进入跨年派对大厅";
    document.getElementById("rw-qr-url").textContent = url;
    const box = document.getElementById("rw-qr-box");
    box.innerHTML = "";
    if (typeof window.QRCode === "function") {
      new window.QRCode(box, { text: url, width: 200, height: 200, colorDark: "#111111", colorLight: "#ffffff" });
    }
    modal.hidden = false;
  }

  // ---------- 渲染各区块 ----------
  function renderHeaderPillAndBanner() {
    const pill = document.getElementById("header-room-pill");
    if (pill) {
      if (state.room && state.me) {
        pill.textContent = `🏠 ${state.room.code} · ${state.me.avatar} ${state.me.name} · 🪙${state.me.chips}`;
      } else {
        pill.textContent = "未入房 · 点此开房/加房";
      }
    }

    const poll = state.room?.stage?.poll;
    const hasActivePoll = Boolean(poll && poll.active);
    const dot = document.getElementById("gnav-poll-dot");
    if (dot) dot.hidden = !hasActivePoll;

    const banner = document.getElementById("live-poll-banner");
    if (banner) {
      if (state.role === "guest" && hasActivePoll && state.activeTab !== "stage") {
        const voted = poll.votedIds?.includes(state.me?.id);
        banner.hidden = false;
        banner.innerHTML = `
          <div class="live-poll-banner-inner" id="rw-goto-poll">
            <span>🗳️ 投票进行中：${esc(poll.title)}（已投 ${poll.votedCount}/${poll.totalVoters}）</span>
            <span style="color:var(--accent)">${voted ? "已投 · 查看 ▸" : "立即投票 ▸"}</span>
          </div>
        `;
        banner.querySelector("#rw-goto-poll").onclick = () => setActiveTab("stage");
      } else {
        banner.hidden = true;
      }
    }
  }

  function renderNoRoomCard(container, subtitle) {
    container.innerHTML = `
      <div class="rw-panel" style="text-align:center;padding:34px 18px;">
        <div style="font-size:42px;margin-bottom:8px;">🏠</div>
        <h3 style="justify-content:center;font-size:18px;">先创建或加入一个聚会房间</h3>
        <p style="font-size:13px;color:var(--text-muted);margin-bottom:18px;">${esc(subtitle)}</p>
        <div class="rw-row" style="justify-content:center;">
          <button class="btn btn-gold rw-open-create" type="button">➕ 创建聚会房间</button>
          <button class="btn btn-ghost rw-open-join" type="button">🔑 输入房号加入</button>
        </div>
      </div>
    `;
    container.querySelector(".rw-open-create").onclick = () => { state.authTab = "create"; state.authModalOpen = true; state.errorMsg = ""; renderModals(); };
    container.querySelector(".rw-open-join").onclick = () => { state.authTab = "join"; state.authModalOpen = true; state.errorMsg = ""; renderModals(); };
  }

  // 1. 主持公屏 / 游客互动视图
  function renderStageView() {
    const root = document.getElementById("stage-root");
    if (!root) return;
    if (!state.room || !state.me) {
      renderNoRoomCard(root, "入房后即可在大屏查看游戏流程引导、发言倒计时，以及全员手机投票在大屏统一揭晓！");
      return;
    }

    const st = state.room.stage || {};
    const presetKey = STAGE_PRESETS[st.preset] ? st.preset : "werewolf";
    const preset = STAGE_PRESETS[presetKey];
    const stepIdx = Math.min(st.stepIndex || 0, preset.steps.length - 1);
    const step = preset.steps[stepIdx];
    const displayTitle = st.customTitle || step.title;
    const displayHint = st.customHint || step.hint;
    const remSec = getCurrentRemainingSec();
    const isHostView = state.role === "host";
    const poll = st.poll;

    const pollCardHtml = renderPollCardHtml(poll, isHostView);

    const leftStage = `
      <div>
        <div class="stage-banner ${step.dawn ? "is-dawn" : "is-night"}">
          <div style="display:flex;gap:16px;align-items:center;">
            ${step.art ? `<img src="${esc(step.art)}" alt="" style="width:76px;height:102px;object-fit:cover;border-radius:10px;border:1px solid var(--card-border-hover);flex-shrink:0;box-shadow:0 8px 20px rgba(0,0,0,0.45);" />` : ""}
            <div style="min-width:0;flex:1;">
              <div class="stage-step-tag">${esc(preset.label)} · 第 ${stepIdx + 1}/${preset.steps.length} 步</div>
              <div class="stage-title serif">${esc(displayTitle)}</div>
              <div class="stage-hint">${esc(displayHint)}</div>
            </div>
          </div>
          ${isHostView ? `
            <div class="rw-row" style="margin-top:16px;">
              <select class="rw-select" id="rw-stage-preset" style="width:auto;min-width:150px;">
                ${Object.entries(STAGE_PRESETS).map(([k, v]) => `<option value="${k}" ${k === presetKey ? "selected" : ""}>${esc(v.label)}</option>`).join("")}
              </select>
              <button class="btn btn-sm btn-ghost" id="rw-step-prev" type="button">⬅ 上一步</button>
              <button class="btn btn-sm btn-gold" id="rw-step-next" type="button">下一步 ➡</button>
            </div>
          ` : ""}
        </div>

        <div class="rw-panel">
          <h3>
            <span>⏱️ 发言 / 环节倒计时</span>
            <span style="font-size:12px;color:var(--text-muted)">${st.timer?.running ? "进行中" : "已暂停"}</span>
          </h3>
          <div class="timer-display ${remSec <= 10 && st.timer?.running ? "urgent" : ""}" id="rw-timer-clock">${fmtTimer(remSec)}</div>
          ${isHostView ? `
            <div class="rw-row" style="justify-content:center;margin-bottom:10px;">
              <button class="btn btn-gold" id="rw-timer-toggle" type="button">${st.timer?.running ? "⏸ 暂停" : "▶ 开始倒计时"}</button>
              <button class="btn btn-ghost" id="rw-timer-reset" type="button">↺ 重置</button>
            </div>
            <div class="rw-quick-amounts" style="justify-content:center;">
              ${[30, 60, 90, 120, 300].map((s) => `<button class="rw-chip-btn rw-tset" data-sec="${s}" type="button">${s >= 60 ? `${s / 60}分钟` : `${s}秒`}</button>`).join("")}
            </div>
          ` : `<p style="text-align:center;font-size:12px;color:var(--text-muted)">大屏实时同步倒计时</p>`}
        </div>
      </div>
    `;

    root.innerHTML = isHostView
      ? `<div class="big-grid-2">${leftStage}<div>${pollCardHtml}</div></div>`
      : `<div>${pollCardHtml}${leftStage}</div>`;

    // 绑定阶段与倒计时事件
    const selPreset = root.querySelector("#rw-stage-preset");
    if (selPreset) selPreset.onchange = () => updateStage({ preset: selPreset.value, stepIndex: 0, customTitle: "", customHint: "" });
    const btnPrev = root.querySelector("#rw-step-prev");
    if (btnPrev) btnPrev.onclick = () => updateStage({ stepIndex: Math.max(0, stepIdx - 1), customTitle: "", customHint: "" });
    const btnNext = root.querySelector("#rw-step-next");
    if (btnNext) btnNext.onclick = () => updateStage({ stepIndex: (stepIdx + 1) % preset.steps.length, customTitle: "", customHint: "" });

    const btnTimer = root.querySelector("#rw-timer-toggle");
    if (btnTimer) btnTimer.onclick = () => updateStage({ timerAction: st.timer?.running ? "pause" : "start" });
    const btnReset = root.querySelector("#rw-timer-reset");
    if (btnReset) btnReset.onclick = () => updateStage({ timerAction: "reset" });
    root.querySelectorAll(".rw-tset").forEach((b) => {
      b.onclick = () => updateStage({ timerAction: "set", durationSec: Number(b.dataset.sec) });
    });

    bindPollEvents(root, poll);
  }

  function renderPollCardHtml(poll, isHostView) {
    if (!poll) {
      if (!isHostView) {
        return `
          <div class="rw-panel" style="text-align:center;padding:24px 16px;">
            <div style="font-size:32px;margin-bottom:6px;">🗳️</div>
            <h3 style="justify-content:center;">暂无进行中的投票</h3>
            <p style="font-size:13px;color:var(--text-muted);">等待大屏/主持人发起投票后，这里会立刻出现投票选项。</p>
          </div>
        `;
      }
      return `
        <div class="rw-panel">
          <h3><span>🗳️ 发起大屏全局投票</span></h3>
          <p style="font-size:13px;color:var(--text-muted);margin-bottom:12px;">
            发起后所有好友手机端会弹出投票卡片，投完后点击「大屏揭晓结果」统一展示！
          </p>
          <div class="rw-field">
            <label>投票标题</label>
            <input class="rw-input" id="rw-poll-title" value="本轮放逐投票 / 谁是卧底？" maxlength="40" />
          </div>
          <div class="rw-field">
            <label>自定义选项（留空则自动使用当前房间全体玩家）</label>
            <input class="rw-input" id="rw-poll-opts" placeholder="可选：用逗号分隔，如 选项A,选项B,弃权" />
          </div>
          <div class="rw-field">
            <label class="rw-switch">
              <input type="checkbox" id="rw-poll-anon" />
              <span>匿名投票（揭晓时不显示谁投了谁）</span>
            </label>
          </div>
          <button class="btn btn-gold" id="rw-poll-create" style="width:100%;" type="button">🚀 发起全局投票</button>
        </div>
      `;
    }

    const alreadyVoted = poll.votedIds?.includes(state.me?.id);
    if (poll.revealed) {
      const maxVotes = Math.max(1, ...poll.options.map((o) => o.votes || 0));
      const sorted = [...poll.options].sort((a, b) => (b.votes || 0) - (a.votes || 0));
      return `
        <div class="rw-panel">
          <h3>
            <span>📣 投票结果：${esc(poll.title)}</span>
            <span style="font-size:12px;color:var(--accent)">共 ${poll.votedCount} 票</span>
          </h3>
          ${sorted.map((o, idx) => `
            <div class="poll-result-row">
              <div class="poll-result-head">
                <span>${idx === 0 && o.votes > 0 ? "🏆 " : ""}${esc(o.label)}</span>
                <span style="color:var(--accent)">${o.votes || 0} 票</span>
              </div>
              <div class="poll-bar-bg">
                <div class="poll-bar-fill" style="width:${Math.round(((o.votes || 0) / maxVotes) * 100)}%"></div>
              </div>
              ${o.voters && o.voters.length ? `<div class="poll-voters">投票人：${o.voters.map(esc).join("、")}</div>` : ""}
            </div>
          `).join("")}
          ${isHostView ? `<button class="btn btn-ghost" id="rw-poll-clear" style="width:100%;margin-top:10px;" type="button">🧹 结束并清空本轮投票</button>` : ""}
        </div>
      `;
    }

    // 投票进行中
    return `
      <div class="rw-panel">
        <h3>
          <span>🗳️ ${esc(poll.title)}</span>
          <span style="font-size:12px;color:var(--accent)">已投 ${poll.votedCount} / ${poll.totalVoters} 人</span>
        </h3>
        <p style="font-size:12px;color:var(--text-muted);margin-bottom:12px;">
          ${poll.anonymous ? "🔒 匿名投票 · " : ""}所有人在手机上点选后，在大屏统一揭晓结果${alreadyVoted ? "（你已投票，可改投）" : ""}
        </p>
        ${poll.options.map((o) => `
          <button class="poll-option-btn ${state.myVoteOptionId === o.id ? "voted" : ""}" data-opt="${esc(o.id)}" type="button">
            <span>${esc(o.label)}</span>
            <span>${state.myVoteOptionId === o.id ? "✅ 已选" : "投 TA"}</span>
          </button>
        `).join("")}
        ${isHostView ? `
          <div class="rw-row" style="margin-top:12px;">
            <button class="btn btn-gold" id="rw-poll-reveal" style="flex:1;" type="button">📣 大屏揭晓结果</button>
            <button class="btn btn-ghost" id="rw-poll-clear" type="button">取消</button>
          </div>
        ` : ""}
      </div>
    `;
  }

  function bindPollEvents(root, poll) {
    const btnCreate = root.querySelector("#rw-poll-create");
    if (btnCreate) {
      btnCreate.onclick = async () => {
        const title = root.querySelector("#rw-poll-title").value;
        const rawOpts = root.querySelector("#rw-poll-opts").value.trim();
        const anonymous = root.querySelector("#rw-poll-anon").checked;
        const options = rawOpts ? rawOpts.split(/[,，]/).map((s) => s.trim()).filter(Boolean) : undefined;
        try { await managePoll({ action: "create", title, options, anonymous }); }
        catch (err) { alert(err.message); }
      };
    }
    const btnReveal = root.querySelector("#rw-poll-reveal");
    if (btnReveal) btnReveal.onclick = () => managePoll({ action: "reveal" });
    const btnClear = root.querySelector("#rw-poll-clear");
    if (btnClear) btnClear.onclick = () => managePoll({ action: "clear" });

    root.querySelectorAll(".poll-option-btn").forEach((b) => {
      b.onclick = async () => {
        try { await castVote(b.dataset.opt); }
        catch (err) { alert(err.message); }
      };
    });
  }

  // 2. 筹码账本视图（游客模式极速记账 / 大屏模式超大字号总榜）
  function renderRecordFormHtml() {
    const players = state.room.players;
    const writable = canRecord();
    if (!writable) return `<p style="font-size:13px;color:var(--text-muted);">🔒 当前房间已开启「仅房主可记账」</p>`;

    const idSet = new Set(players.map((p) => p.id));
    [...state.selectedPayers].forEach((id) => { if (!idSet.has(id)) state.selectedPayers.delete(id); });
    [...state.selectedTargets].forEach((id) => { if (!idSet.has(id)) state.selectedTargets.delete(id); });

    return `
      ${state.errorMsg ? `<div class="rw-alert">${esc(state.errorMsg)}</div>` : ""}
      <div class="rw-tabs">
        <button class="rw-tab ${state.txMode === "transfer" ? "active" : ""}" id="rw-mode-transfer" type="button">🀄 麻将/筹码转账</button>
        <button class="rw-tab ${state.txMode === "adjust" ? "active" : ""}" id="rw-mode-adjust" type="button">🏆 游戏积分加减</button>
      </div>
      ${state.txMode === "transfer" ? `
        <div class="rw-field">
          <label>赢家 / 收款方</label>
          <select class="rw-select" id="rw-to-player">
            ${players.map((p) => `<option value="${esc(p.id)}" ${p.id === (state.draftToId || state.me.id) ? "selected" : ""}>${esc(p.avatar)} ${esc(p.name)}</option>`).join("")}
          </select>
        </div>
        <div class="rw-field">
          <label>输家 / 付款方（可多选）</label>
          <div class="rw-row" style="margin-bottom:6px;">
            <button class="rw-chip-btn" id="rw-select-all-others" type="button">⚡ 一键选其余所有人（自摸）</button>
            <button class="rw-chip-btn" id="rw-clear-payers" type="button">清空</button>
          </div>
          <div class="rw-player-checks" id="rw-payer-checks">
            ${players.map((p) => `<span class="rw-pcheck ${state.selectedPayers.has(p.id) ? "selected" : ""}" data-pid="${esc(p.id)}">${esc(p.avatar)} ${esc(p.name)}</span>`).join("")}
          </div>
        </div>
        <div class="rw-field">
          <label>每人支付筹码</label>
          <input class="rw-input" id="rw-amount" type="number" step="1" min="0.01" value="${esc(state.draftAmount)}" placeholder="输入筹码数（如 20）" />
          <div class="rw-quick-amounts">
            ${[1, 5, 10, 20, 50, 100].map((v) => `<button class="rw-chip-btn rw-qamt" data-v="${v}" type="button">+${v}</button>`).join("")}
          </div>
        </div>
        <div class="rw-field">
          <input class="rw-input" id="rw-note" maxlength="40" value="${esc(state.draftNote)}" placeholder="备注（可选：第3局自摸、点炮...）" />
        </div>
        <button class="btn btn-gold" id="rw-submit-tx" style="width:100%;" type="button">✅ 确认记账</button>
      ` : `
        <div class="rw-field">
          <label>选择加/减分玩家（如本局存活/胜出玩家）</label>
          <div class="rw-player-checks" id="rw-target-checks">
            ${players.map((p) => `<span class="rw-pcheck ${state.selectedTargets.has(p.id) ? "selected" : ""}" data-pid="${esc(p.id)}">${esc(p.avatar)} ${esc(p.name)}</span>`).join("")}
          </div>
        </div>
        <div class="rw-field">
          <label>分值（正数加分，负数扣分）</label>
          <input class="rw-input" id="rw-amount" type="number" step="1" value="${esc(state.draftAmount)}" placeholder="如：10 或 -5" />
          <div class="rw-quick-amounts">
            ${[5, 10, 20, 50, -5, -10].map((v) => `<button class="rw-chip-btn rw-qamt" data-v="${v}" type="button">${v > 0 ? "+" + v : v}</button>`).join("")}
          </div>
        </div>
        <div class="rw-field">
          <input class="rw-input" id="rw-note" maxlength="40" value="${esc(state.draftNote)}" placeholder="备注（可选：狼人杀存活奖励、拔河冠军...）" />
        </div>
        <button class="btn btn-gold" id="rw-submit-tx" style="width:100%;" type="button">✅ 确认记分</button>
      `}
    `;
  }

  function renderRankHtml() {
    return state.room.players.map((p, idx) => `
      <div class="rw-rank-item">
        <div class="rw-rank-left">
          <div class="rw-rank-num">${idx === 0 ? "👑" : idx + 1}</div>
          <div class="rw-rank-avatar">${esc(p.avatar)}</div>
          <div style="min-width:0;">
            <div class="rw-rank-name">${esc(p.name)} ${p.id === state.me.id ? '<span style="color:var(--accent);font-size:12px;">(我)</span>' : ""}</div>
            <div class="rw-rank-tags">${p.isHost ? "房主" : p.isVirtual ? "线下代管" : "已联机"}</div>
          </div>
        </div>
        <div class="rw-rank-score">
          <div class="rw-score-main ${chipClass(p.net)}">${p.chips}</div>
          <div class="rw-score-sub">盈亏 ${fmtNum(p.net)}</div>
        </div>
      </div>
    `).join("");
  }

  function renderTxListHtml() {
    const writable = canRecord();
    if (state.room.transactions.length === 0) {
      return `<div style="font-size:13px;color:var(--text-muted);text-align:center;padding:18px 0;">暂无流水，随时记一笔吧 🎲</div>`;
    }
    return state.room.transactions.map((tx) => {
      const desc = tx.type === "transfer"
        ? `<b>${esc(tx.fromName)}</b> → <b>${esc(tx.toName)}</b> <span style="color:var(--accent);font-weight:800">${tx.amount}</span>`
        : `<b>${esc(tx.toName)}</b> <span class="${chipClass(tx.amount)}" style="font-weight:800">${fmtNum(tx.amount)}</span>`;
      const timeStr = new Date(tx.createdAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
      return `
        <div class="rw-tx-item ${tx.undone ? "undone" : ""}">
          <div>
            <div>${desc}${tx.note ? ` · <span style="color:var(--text-muted)">${esc(tx.note)}</span>` : ""}</div>
            <div class="rw-tx-meta">${timeStr} · ${esc(tx.createdByName)}${tx.undone ? ` · 已撤销` : ""}</div>
          </div>
          ${!tx.undone && writable ? `<button class="btn btn-sm btn-ghost rw-undo-btn" data-tx="${esc(tx.id)}" type="button">撤销</button>` : ""}
        </div>
      `;
    }).join("");
  }

  function renderSettleHtml() {
    const settle = state.room.settlements;
    const list = settle.transfers.length === 0
      ? `<div style="font-size:13px;color:var(--text-muted);text-align:center;padding:10px 0;">当前收支平衡，无需转账 🎉</div>`
      : settle.transfers.map((t) => `
        <div class="rw-settle-item">
          <span>${esc(t.fromAvatar)} ${esc(t.fromName)} → ${esc(t.toAvatar)} ${esc(t.toName)}</span>
          <span style="color:var(--accent)">${t.amount} 筹码${state.rate !== 1 ? ` (≈ ${(t.amount * state.rate).toFixed(1)})` : ""}</span>
        </div>
      `).join("");
    return `
      ${list}
      <div class="rw-row" style="margin-top:8px;justify-content:space-between;">
        <label style="font-size:12px;color:var(--text-muted);display:flex;align-items:center;gap:6px;">
          换算倍率：1 筹码 =
          <input class="rw-input" id="rw-rate-input" type="number" step="0.1" min="0.01" value="${state.rate}" style="width:74px;padding:5px 8px;" />
        </label>
        <span style="font-size:12px;color:var(--text-muted)">${settle.isZeroSum ? "零和守恒 ✓" : `净和 ${fmtNum(settle.totalNet)}`}</span>
      </div>
    `;
  }

  function renderLedgerView() {
    const root = document.getElementById("ledger-root");
    if (!root) return;
    if (!state.room || !state.me) {
      renderNoRoomCard(root, "创建或加入房间后即可实时记录麻将筹码或游戏积分，支持 1 赢多付自摸与终局最优清算。");
      return;
    }

    if (state.role === "host") {
      // 大屏模式：抬头一眼看清超大字号总榜 + 右侧实时流水与清算 + 代记按钮
      root.innerHTML = `
        <div class="big-grid-2">
          <div>
            <div class="rw-panel">
              <h3>
                <span>🏆 大屏实时筹码总榜（初始 ${state.room.initialChips}）</span>
                <div class="rw-row">
                  ${canRecord() ? `<button class="btn btn-sm btn-gold" id="rw-host-open-rec" type="button">✍️ 大屏记一笔</button>` : ""}
                  <button class="btn btn-sm btn-ghost" id="rw-host-invite" type="button">📱 扫码加入</button>
                </div>
              </h3>
              <div class="rw-rank-list">${renderRankHtml()}</div>
            </div>
          </div>
          <div>
            <div class="rw-panel">
              <h3><span>📜 实时流水播报</span><span style="font-size:12px;color:var(--text-muted)">共 ${state.room.totalTransactions} 笔</span></h3>
              <div class="rw-tx-list">${renderTxListHtml()}</div>
            </div>
            <div class="rw-panel">
              <h3><span>🧾 终局最优清算</span></h3>
              ${renderSettleHtml()}
            </div>
          </div>
        </div>
      `;
      const btnRec = root.querySelector("#rw-host-open-rec");
      if (btnRec) btnRec.onclick = () => { state.hostRecordModal = true; renderModals(); };
      const btnInv = root.querySelector("#rw-host-invite");
      if (btnInv) btnInv.onclick = () => openInviteQr(state.entryMode === "ledger");
    } else {
      // 游客手机模式：单手极速记账优先 + 4 个紧凑子标签
      const sub = state.mobileLedgerSub;
      let bodyHtml = "";
      if (sub === "record") bodyHtml = `<div class="rw-panel">${renderRecordFormHtml()}</div>`;
      else if (sub === "rank") bodyHtml = `<div class="rw-panel"><h3><span>🏆 实时排行（初始 ${state.room.initialChips}）</span></h3><div class="rw-rank-list">${renderRankHtml()}</div></div>`;
      else if (sub === "tx") bodyHtml = `<div class="rw-panel"><h3><span>📜 实时流水</span></h3><div class="rw-tx-list">${renderTxListHtml()}</div></div>`;
      else bodyHtml = `<div class="rw-panel"><h3><span>🧾 终局最少次数清算</span></h3>${renderSettleHtml()}</div>`;

      root.innerHTML = `
        <div class="rw-subtabs">
          <button class="rw-tab ${sub === "record" ? "active" : ""}" data-lsub="record" type="button">✍️ 记一笔</button>
          <button class="rw-tab ${sub === "rank" ? "active" : ""}" data-lsub="rank" type="button">🏆 排行</button>
          <button class="rw-tab ${sub === "tx" ? "active" : ""}" data-lsub="tx" type="button">📜 流水</button>
          <button class="rw-tab ${sub === "settle" ? "active" : ""}" data-lsub="settle" type="button">🧾 清算</button>
        </div>
        ${bodyHtml}
      `;
      root.querySelectorAll("[data-lsub]").forEach((b) => {
        b.onclick = () => { state.mobileLedgerSub = b.dataset.lsub; renderLedgerView(); };
      });
    }

    bindLedgerFormAndActions(root);
  }

  function bindLedgerFormAndActions(container) {
    const rateInp = container.querySelector("#rw-rate-input");
    if (rateInp) rateInp.onchange = () => { const v = Number(rateInp.value); if (v > 0) { state.rate = v; renderAll(); } };

    const btnTransfer = container.querySelector("#rw-mode-transfer");
    const btnAdjust = container.querySelector("#rw-mode-adjust");
    if (btnTransfer) btnTransfer.onclick = () => { state.txMode = "transfer"; state.errorMsg = ""; renderAll(); };
    if (btnAdjust) btnAdjust.onclick = () => { state.txMode = "adjust"; state.errorMsg = ""; renderAll(); };

    container.querySelectorAll("#rw-payer-checks .rw-pcheck").forEach((el) => {
      el.onclick = () => {
        const pid = el.dataset.pid;
        if (state.selectedPayers.has(pid)) state.selectedPayers.delete(pid);
        else state.selectedPayers.add(pid);
        el.classList.toggle("selected");
      };
    });
    const btnAll = container.querySelector("#rw-select-all-others");
    if (btnAll) {
      btnAll.onclick = () => {
        const toId = container.querySelector("#rw-to-player").value;
        state.selectedPayers.clear();
        state.room.players.forEach((p) => { if (p.id !== toId) state.selectedPayers.add(p.id); });
        renderAll();
      };
    }
    const btnClr = container.querySelector("#rw-clear-payers");
    if (btnClr) btnClr.onclick = () => { state.selectedPayers.clear(); renderAll(); };

    container.querySelectorAll("#rw-target-checks .rw-pcheck").forEach((el) => {
      el.onclick = () => {
        const pid = el.dataset.pid;
        if (state.selectedTargets.has(pid)) state.selectedTargets.delete(pid);
        else state.selectedTargets.add(pid);
        el.classList.toggle("selected");
      };
    });
    const selTo = container.querySelector("#rw-to-player");
    if (selTo) selTo.onchange = () => { state.draftToId = selTo.value; };
    const amtInp = container.querySelector("#rw-amount");
    if (amtInp) amtInp.oninput = () => { state.draftAmount = amtInp.value; };
    const noteInp = container.querySelector("#rw-note");
    if (noteInp) noteInp.oninput = () => { state.draftNote = noteInp.value; };

    container.querySelectorAll(".rw-qamt").forEach((b) => {
      b.onclick = () => {
        state.draftAmount = b.dataset.v;
        const inp = container.querySelector("#rw-amount");
        if (inp) inp.value = b.dataset.v;
      };
    });

    const submitBtn = container.querySelector("#rw-submit-tx");
    if (submitBtn) {
      submitBtn.onclick = async () => {
        state.errorMsg = "";
        const amount = Number(container.querySelector("#rw-amount").value);
        const note = container.querySelector("#rw-note").value.trim();
        try {
          if (state.txMode === "transfer") {
            const toId = container.querySelector("#rw-to-player").value;
            const fromIds = [...state.selectedPayers].filter((id) => id !== toId);
            await submitTransaction({ type: "transfer", toId, fromIds, amount, note });
          } else {
            const targetIds = [...state.selectedTargets];
            await submitTransaction({ type: "adjust", targetIds, amount, note });
          }
        } catch (err) {
          state.errorMsg = err.message;
          renderAll();
        }
      };
    }

    container.querySelectorAll(".rw-undo-btn").forEach((b) => {
      b.onclick = () => undoTransaction(b.dataset.tx);
    });
  }

  // 3. 房间与身份管理页（游客底部 Tab）
  function renderRoomView() {
    const root = document.getElementById("room-root");
    if (!root) return;
    if (!state.room || !state.me) {
      renderNoRoomCard(root, "创建房间生成 4 位房号与扫码链接，好友扫码免注册即可加入并自由修改昵称。");
      return;
    }

    root.innerHTML = `
      <div class="rw-panel">
        <h3>
          <span>🏠 ${esc(state.room.name)}</span>
          <span style="color:var(--accent)">房号 ${esc(state.room.code)}</span>
        </h3>
        <div class="rw-row" style="margin-bottom:14px;">
          <span style="font-size:28px;">${esc(state.me.avatar)}</span>
          <div>
            <div style="font-weight:800;font-size:16px;">${esc(state.me.name)} ${state.me.isHost ? '<span style="color:var(--accent);font-size:12px;">(房主)</span>' : ""}</div>
            <div style="font-size:12px;color:var(--text-muted)">当前筹码：${state.me.chips}（盈亏 ${fmtNum(state.me.net)}）</div>
          </div>
        </div>
        <div class="rw-row">
          <button class="btn btn-sm btn-gold" id="rw-room-invite" type="button">📱 邀请好友扫码</button>
          <button class="btn btn-sm btn-ghost" id="rw-room-edit-me" type="button">✏️ 改昵称/头像</button>
          <a class="btn btn-sm btn-ghost" href="/ledger/?room=${esc(state.room.code)}">🪙 独立筹码页</a>
          <button class="btn btn-sm btn-ghost" id="rw-room-leave" type="button" style="color:#ff8a8a;">退出房间</button>
        </div>
      </div>

      ${canRecord() ? `
        <div class="rw-panel">
          <h3><span>👥 线下代管玩家（免扫码）</span></h3>
          <div class="rw-row">
            <input class="rw-input" id="rw-room-vp-name" placeholder="输入玩家名（如：张三）" style="flex:1;" maxlength="16" />
            <button class="btn btn-sm btn-gold" id="rw-room-vp-add" type="button">➕ 添加</button>
          </div>
        </div>
      ` : ""}

      ${state.me.isHost ? `
        <div class="rw-panel">
          <h3><span>⚙️ 房主设置</span></h3>
          <div class="rw-row" style="justify-content:space-between;">
            <label class="rw-switch">
              <input type="checkbox" id="rw-room-hostonly" ${state.room.hostOnlyRecord ? "checked" : ""} />
              <span>仅房主可记账</span>
            </label>
            <button class="btn btn-sm btn-ghost" id="rw-room-reset" type="button" style="color:#ff8a8a;">🗑️ 清空流水重开</button>
          </div>
        </div>
      ` : ""}
    `;

    root.querySelector("#rw-room-invite").onclick = () => openInviteQr(false);
    root.querySelector("#rw-room-edit-me").onclick = () => { state.profileModalOpen = true; renderModals(); };
    root.querySelector("#rw-room-leave").onclick = () => { if (window.confirm("确定退出当前房间？")) leaveRoom(); };
    const btnVp = root.querySelector("#rw-room-vp-add");
    if (btnVp) {
      btnVp.onclick = async () => {
        const inp = root.querySelector("#rw-room-vp-name");
        if (!inp.value.trim()) return;
        await addVirtualPlayer(inp.value.trim());
        inp.value = "";
      };
    }
    const chk = root.querySelector("#rw-room-hostonly");
    if (chk) chk.onchange = () => toggleHostOnly(chk.checked);
    const rst = root.querySelector("#rw-room-reset");
    if (rst) rst.onclick = resetRoomLedger;
  }

  function renderModals() {
    const authModal = document.getElementById("rw-auth-modal");
    const authBody = document.getElementById("rw-auth-body");
    if (authModal && authBody) {
      authModal.hidden = !state.authModalOpen;
      if (state.authModalOpen) {
        const urlRoom = new URLSearchParams(window.location.search).get("room") || "";
        const pickedAvatar = AVATARS[Math.floor(Math.random() * AVATARS.length)];
        authBody.innerHTML = `
          <div class="rw-tabs">
            <button class="rw-tab ${state.authTab === "create" ? "active" : ""}" id="rw-auth-tab-create" type="button">➕ 创建聚会房间</button>
            <button class="rw-tab ${state.authTab === "join" ? "active" : ""}" id="rw-auth-tab-join" type="button">🔑 输入房号加入</button>
          </div>
          ${state.errorMsg ? `<div class="rw-alert">${esc(state.errorMsg)}</div>` : ""}
          ${state.authTab === "create" ? `
            <div class="rw-field"><label>房间名称（可选）</label><input class="rw-input" id="rw-c-roomname" placeholder="如：跨年麻将局" maxlength="24" /></div>
            <div class="rw-field"><label>每人初始筹码（默认 0，可手填如 1000）</label><input class="rw-input" id="rw-c-initchips" type="number" value="0" /></div>
            <div class="rw-field"><label>你的昵称（留空随机，随时可改）</label><input class="rw-input" id="rw-c-nick" maxlength="16" /></div>
            <div class="rw-field"><label class="rw-switch"><input type="checkbox" id="rw-c-hostonly" /><span>仅房主可记账（默认全员都能记）</span></label></div>
            <button class="btn btn-gold" id="rw-c-submit" style="width:100%;" type="button">🚀 立即开房</button>
          ` : `
            <div class="rw-field"><label>4 位房间号</label><input class="rw-input" id="rw-j-code" value="${esc(urlRoom)}" placeholder="例如：2027" maxlength="8" /></div>
            <div class="rw-field"><label>你的昵称（留空随机，随时可改）</label><input class="rw-input" id="rw-j-nick" maxlength="16" /></div>
            <button class="btn btn-gold" id="rw-j-submit" style="width:100%;" type="button">🎉 加入房间</button>
          `}
        `;
        authBody.querySelector("#rw-auth-tab-create").onclick = () => { state.authTab = "create"; state.errorMsg = ""; renderModals(); };
        authBody.querySelector("#rw-auth-tab-join").onclick = () => { state.authTab = "join"; state.errorMsg = ""; renderModals(); };
        if (state.authTab === "create") {
          authBody.querySelector("#rw-c-submit").onclick = async () => {
            try {
              await createRoom({
                roomName: authBody.querySelector("#rw-c-roomname").value,
                initialChips: Number(authBody.querySelector("#rw-c-initchips").value || 0),
                hostOnlyRecord: authBody.querySelector("#rw-c-hostonly").checked,
                playerName: authBody.querySelector("#rw-c-nick").value,
                avatar: pickedAvatar,
              });
            } catch (err) { state.errorMsg = err.message; renderModals(); }
          };
        } else {
          authBody.querySelector("#rw-j-submit").onclick = async () => {
            try {
              await joinRoom({
                code: authBody.querySelector("#rw-j-code").value,
                playerName: authBody.querySelector("#rw-j-nick").value,
                avatar: pickedAvatar,
              });
            } catch (err) { state.errorMsg = err.message; renderModals(); }
          };
        }
      }
    }

    const profModal = document.getElementById("rw-profile-modal");
    const profBody = document.getElementById("rw-profile-body");
    if (profModal && profBody) {
      profModal.hidden = !state.profileModalOpen;
      if (state.profileModalOpen && state.me) {
        let selAv = state.me.avatar;
        profBody.innerHTML = `
          <div class="rw-field"><label>修改昵称</label><input class="rw-input" id="rw-p-nick" value="${esc(state.me.name)}" maxlength="16" /></div>
          <div class="rw-field"><label>选择头像</label>
            <div class="rw-avatar-picker">${AVATARS.map((a) => `<button class="rw-avatar-opt ${a === selAv ? "active" : ""}" data-a="${a}" type="button">${a}</button>`).join("")}</div>
          </div>
          <button class="btn btn-gold" id="rw-p-save" style="width:100%;" type="button">💾 保存资料</button>
        `;
        profBody.querySelectorAll(".rw-avatar-opt").forEach((b) => {
          b.onclick = () => {
            selAv = b.dataset.a;
            profBody.querySelectorAll(".rw-avatar-opt").forEach((x) => x.classList.remove("active"));
            b.classList.add("active");
          };
        });
        profBody.querySelector("#rw-p-save").onclick = () => updateProfile(profBody.querySelector("#rw-p-nick").value, selAv);
      }
    }

    const recModal = document.getElementById("rw-host-rec-modal");
    const recBody = document.getElementById("rw-host-rec-body");
    if (recModal && recBody) {
      recModal.hidden = !state.hostRecordModal;
      if (state.hostRecordModal && state.room) {
        recBody.innerHTML = renderRecordFormHtml();
        bindLedgerFormAndActions(recBody);
      }
    }
  }

  function renderAll() {
    renderHeaderPillAndBanner();
    renderStageView();
    renderLedgerView();
    renderRoomView();
    renderModals();
  }

  function injectModals() {
    const wrap = document.createElement("div");
    wrap.innerHTML = `
      <div class="modal-backdrop" id="rw-auth-modal" hidden>
        <div class="modal-card" style="text-align:left;">
          <button class="modal-close" id="rw-auth-close" type="button">✕</button>
          <h2 style="margin-bottom:12px;">🏠 聚会房间与身份</h2>
          <div id="rw-auth-body"></div>
        </div>
      </div>

      <div class="modal-backdrop" id="rw-profile-modal" hidden>
        <div class="modal-card" style="text-align:left;">
          <button class="modal-close" id="rw-profile-close" type="button">✕</button>
          <h2 style="margin-bottom:12px;">✏️ 修改我的昵称与头像</h2>
          <div id="rw-profile-body"></div>
        </div>
      </div>

      <div class="modal-backdrop" id="rw-host-rec-modal" hidden>
        <div class="modal-card" style="text-align:left;">
          <button class="modal-close" id="rw-host-rec-close" type="button">✕</button>
          <h2 style="margin-bottom:12px;">✍️ 大屏快捷记一笔</h2>
          <div id="rw-host-rec-body"></div>
        </div>
      </div>

      <div class="modal-backdrop" id="rw-qr-modal" hidden>
        <div class="modal-card">
          <button class="modal-close" id="rw-qr-close" type="button">✕</button>
          <div class="modal-icon">📱</div>
          <h2 id="rw-qr-title">扫码加入</h2>
          <p class="modal-desc">好友微信或相机扫码即可直接进入同一房间</p>
          <div class="qr-box" id="rw-qr-box"></div>
          <div class="qr-url-row">
            <code id="rw-qr-url"></code>
            <button class="btn btn-sm btn-gold" id="rw-qr-copy" type="button">复制</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);

    document.getElementById("rw-auth-close").onclick = () => { state.authModalOpen = false; renderModals(); };
    document.getElementById("rw-profile-close").onclick = () => { state.profileModalOpen = false; renderModals(); };
    document.getElementById("rw-host-rec-close").onclick = () => { state.hostRecordModal = false; renderModals(); };
    document.getElementById("rw-qr-close").onclick = () => { document.getElementById("rw-qr-modal").hidden = true; };
    document.getElementById("rw-qr-copy").onclick = async () => {
      try { await navigator.clipboard.writeText(document.getElementById("rw-qr-url").textContent); } catch {}
      const btn = document.getElementById("rw-qr-copy");
      btn.textContent = "✅";
      setTimeout(() => { btn.textContent = "复制"; }, 1500);
    };
  }

  function startTimerTicker() {
    setInterval(() => {
      const clock = document.getElementById("rw-timer-clock");
      if (!clock || !state.room?.stage?.timer?.running) return;
      const rem = getCurrentRemainingSec();
      clock.textContent = fmtTimer(rem);
      clock.classList.toggle("urgent", rem <= 10);
    }, 500);
  }

  async function init(options = {}) {
    state.entryMode = options.mode || "hub";
    injectModals();
    startTimerTicker();

    // 绑定角色开关（默认游客模式）
    const savedRole = localStorage.getItem(ROLE_KEY) || "guest";
    document.querySelectorAll("#role-switch .role-btn").forEach((b) => {
      b.onclick = () => setRole(b.dataset.role);
    });
    document.querySelectorAll("#host-tabs .host-tab").forEach((b) => {
      b.onclick = () => setActiveTab(b.dataset.htab);
    });
    document.querySelectorAll("#guest-nav .gnav-btn").forEach((b) => {
      b.onclick = () => setActiveTab(b.dataset.gtab);
    });

    const pill = document.getElementById("header-room-pill");
    if (pill) {
      pill.onclick = () => {
        if (!state.room) {
          state.authTab = "create";
          state.authModalOpen = true;
          renderModals();
        } else if (state.role === "guest" && state.entryMode === "hub") {
          setActiveTab("room");
        } else {
          state.profileModalOpen = true;
          renderModals();
        }
      };
    }

    setRole(savedRole);

    const saved = loadSession();
    const urlRoom = new URLSearchParams(window.location.search).get("room");
    if (saved && (!urlRoom || urlRoom === saved.code)) {
      try {
        await joinRoom({ code: saved.code, token: saved.token });
        return;
      } catch {
        saveSession(null);
      }
    }

    if (urlRoom) {
      state.authTab = "join";
      state.authModalOpen = true;
    }

    renderAll();
  }

  window.PartyRoomWidget = { init, setRole, setActiveTab, openInviteQr };
})();
