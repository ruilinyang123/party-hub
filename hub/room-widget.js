(() => {
  const API_BASE = "/hub-api";
  const STORAGE_KEY = "party-hub-session-v1";
  const AVATARS = ["🦊", "🐼", "🐯", "🐸", "🦁", "🐰", "🐙", "🦄", "🐲", "🐧", "🐨", "🐻", "🦉", "🐱", "🐶", "🦖"];

  const state = {
    mode: "drawer", // "drawer" (在大厅) | "page" (在独立 /ledger 页面)
    session: null,  // { code, token, playerId }
    room: null,
    me: null,
    socket: null,
    txMode: "transfer", // "transfer" | "adjust"
    selectedPayers: new Set(),
    selectedTargets: new Set(),
    rate: 1, // 结算换算倍率（仅展示）
    drawerOpen: false,
    authModalOpen: false,
    authTab: "create", // "create" | "join"
    profileModalOpen: false,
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

  async function api(path, options = {}) {
    const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
    if (state.session?.token) headers["X-Player-Token"] = state.session.token;

    const resp = await fetch(`${API_BASE}${path}`, { ...options, headers });
    const text = await resp.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      throw new Error("房间服务未启动（本地静态预览不含 hub-api，请在 Docker 环境中访问）");
    }
    if (!resp.ok) {
      throw new Error(data.error || `请求失败 (${resp.status})`);
    }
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
    state.socket.on("connect", () => {
      state.socket.emit("joinRoom", { code });
    });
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

  function getInviteUrl(toLedger = false) {
    const code = state.room?.code || "";
    const basePath = toLedger ? "/ledger/" : "/";
    return `${window.location.origin}${basePath}?room=${encodeURIComponent(code)}`;
  }

  function openInviteQr(toLedger = false) {
    if (!state.room) return;
    const url = getInviteUrl(toLedger);
    const modal = document.getElementById("rw-qr-modal");
    document.getElementById("rw-qr-title").textContent = `${state.room.name}（房号 ${state.room.code}）`;
    document.getElementById("rw-qr-url").textContent = url;
    const box = document.getElementById("rw-qr-box");
    box.innerHTML = "";
    if (typeof window.QRCode === "function") {
      new window.QRCode(box, {
        text: url,
        width: 200,
        height: 200,
        colorDark: "#111111",
        colorLight: "#ffffff",
      });
    } else {
      box.textContent = "请复制下方链接分享给好友";
    }
    modal.hidden = false;
  }

  // ---------- 动作 ----------
  async function createRoom({ roomName, initialChips, hostOnlyRecord, playerName, avatar }) {
    state.errorMsg = "";
    const data = await api("/api/rooms", {
      method: "POST",
      body: JSON.stringify({ roomName, initialChips, hostOnlyRecord, playerName, avatar }),
    });
    saveSession({ code: data.room.code, token: data.me.token, playerId: data.me.id });
    state.room = data.room;
    syncMeFromRoom();
    connectSocket(data.room.code);
    state.authModalOpen = false;
    updateUrlRoomParam(data.room.code);
    renderAll();
  }

  async function joinRoom({ code, playerName, avatar, token }) {
    state.errorMsg = "";
    const cleanCode = String(code || "").trim();
    const data = await api(`/api/rooms/${encodeURIComponent(cleanCode)}/join`, {
      method: "POST",
      body: JSON.stringify({ playerName, avatar, token }),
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
    if (state.socket) {
      state.socket.disconnect();
      state.socket = null;
    }
    saveSession(null);
    state.room = null;
    state.me = null;
    state.selectedPayers.clear();
    state.selectedTargets.clear();
    updateUrlRoomParam(null);
    renderAll();
  }

  function updateUrlRoomParam(code) {
    try {
      const u = new URL(window.location.href);
      if (code) u.searchParams.set("room", code);
      else u.searchParams.delete("room");
      window.history.replaceState({}, "", u.toString());
    } catch {}
  }

  async function updateProfile(name, avatar) {
    if (!state.room) return;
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
    if (!state.room) return;
    const data = await api(`/api/rooms/${state.room.code}/virtual-players`, {
      method: "POST",
      body: JSON.stringify({ name }),
    });
    state.room = data.room;
    renderAll();
  }

  async function toggleHostOnly(val) {
    if (!state.room) return;
    const data = await api(`/api/rooms/${state.room.code}/settings`, {
      method: "PATCH",
      body: JSON.stringify({ hostOnlyRecord: val }),
    });
    state.room = data.room;
    renderAll();
  }

  async function submitTransaction(payload) {
    if (!state.room) return;
    const data = await api(`/api/rooms/${state.room.code}/transactions`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    state.room = data.room;
    syncMeFromRoom();
    renderAll();
  }

  async function undoTransaction(txId) {
    if (!state.room) return;
    const data = await api(`/api/rooms/${state.room.code}/transactions/${txId}/undo`, {
      method: "POST",
    });
    state.room = data.room;
    syncMeFromRoom();
    renderAll();
  }

  async function resetRoomLedger() {
    if (!state.room) return;
    if (!window.confirm("确定清空本房间的所有筹码流水重新开局吗？成员会保留。")) return;
    const data = await api(`/api/rooms/${state.room.code}/reset`, { method: "POST" });
    state.room = data.room;
    syncMeFromRoom();
    renderAll();
  }

  // ---------- 渲染 ----------
  function canRecord() {
    if (!state.room || !state.me) return false;
    return !state.room.hostOnlyRecord || state.me.isHost;
  }

  function renderRoomBar() {
    const host = document.getElementById("party-room-bar");
    if (!host) return;

    if (!state.room || !state.me) {
      host.innerHTML = `
        <div class="room-bar-inner">
          <div class="room-bar-left">
            <span class="room-chip-badge">🏠 聚会房间 · 全局身份与筹码账本</span>
            <span style="font-size:13px;color:var(--text-muted)">创建或加入房间，即可自定义昵称并在所有游戏/麻将局实时记筹码</span>
          </div>
          <div class="room-bar-right">
            <button class="btn btn-sm btn-gold" id="rw-btn-open-create" type="button">➕ 创建聚会房间</button>
            <button class="btn btn-sm btn-ghost" id="rw-btn-open-join" type="button">🔑 输入房号加入</button>
            ${state.mode === "drawer" ? `<a class="btn btn-sm btn-ghost" href="/ledger/">🪙 独立筹码台</a>` : ""}
          </div>
        </div>
      `;
      host.querySelector("#rw-btn-open-create").onclick = () => {
        state.authTab = "create";
        state.authModalOpen = true;
        state.errorMsg = "";
        renderModals();
      };
      host.querySelector("#rw-btn-open-join").onclick = () => {
        state.authTab = "join";
        state.authModalOpen = true;
        state.errorMsg = "";
        renderModals();
      };
      return;
    }

    host.innerHTML = `
      <div class="room-bar-inner">
        <div class="room-bar-left">
          <span class="room-chip-badge">🏠 ${esc(state.room.name)} · 房号 ${esc(state.room.code)}</span>
          <span class="player-pill">
            <span>${esc(state.me.avatar)}</span>
            <span>${esc(state.me.name)}</span>
            ${state.me.isHost ? `<span style="font-size:11px;color:var(--accent)">(房主)</span>` : ""}
          </span>
          <span class="room-chip-badge ${chipClass(state.me.net)}">
            🪙 当前 ${state.me.chips}（盈亏 ${fmtNum(state.me.net)}）
          </span>
        </div>
        <div class="room-bar-right">
          <button class="btn btn-sm btn-ghost" id="rw-btn-profile" type="button">✏️ 改昵称</button>
          <button class="btn btn-sm btn-gold" id="rw-btn-invite" type="button">📱 邀请好友扫码</button>
          ${state.mode === "drawer" ? `<a class="btn btn-sm btn-ghost" href="/ledger/?room=${esc(state.room.code)}">🪙 全屏筹码台</a>` : `<a class="btn btn-sm btn-ghost" href="/?room=${esc(state.room.code)}">🎮 返回游戏大厅</a>`}
          <button class="btn btn-sm btn-ghost" id="rw-btn-leave" type="button">退出</button>
        </div>
      </div>
    `;

    host.querySelector("#rw-btn-profile").onclick = () => {
      state.profileModalOpen = true;
      renderModals();
    };
    host.querySelector("#rw-btn-invite").onclick = () => openInviteQr(state.mode === "page");
    host.querySelector("#rw-btn-leave").onclick = () => {
      if (window.confirm("确定退出当前房间吗？（稍后仍可用原房号重新加入）")) leaveRoom();
    };
  }

  function renderLedgerCore(container) {
    if (!container) return;

    if (!state.room || !state.me) {
      container.innerHTML = `
        <div class="rw-panel" style="text-align:center;padding:32px 18px;">
          <div style="font-size:40px;margin-bottom:8px;">🪙</div>
          <h3 style="justify-content:center;font-size:18px;">还没有加入聚会房间</h3>
          <p style="font-size:13px;color:var(--text-muted);margin-bottom:18px;">
            开一个 4 位房号房间即可全员同步记筹码；线下打麻将也可以由你一人开房后直接添加虚拟玩家记账。
          </p>
          <div class="rw-row" style="justify-content:center;">
            <button class="btn btn-gold" id="rw-core-create" type="button">➕ 创建新房间</button>
            <button class="btn btn-ghost" id="rw-core-join" type="button">🔑 输入房号加入</button>
          </div>
        </div>
      `;
      container.querySelector("#rw-core-create").onclick = () => {
        state.authTab = "create";
        state.authModalOpen = true;
        renderModals();
      };
      container.querySelector("#rw-core-join").onclick = () => {
        state.authTab = "join";
        state.authModalOpen = true;
        renderModals();
      };
      return;
    }

    const players = state.room.players;
    const writable = canRecord();
    const defaultWinnerId = state.me.id;

    // 确保勾选集只保留当前存在的玩家
    const idSet = new Set(players.map((p) => p.id));
    [...state.selectedPayers].forEach((id) => { if (!idSet.has(id)) state.selectedPayers.delete(id); });
    [...state.selectedTargets].forEach((id) => { if (!idSet.has(id)) state.selectedTargets.delete(id); });

    const rankHtml = players.map((p, idx) => `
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

    const settle = state.room.settlements;
    const settleHtml = settle.transfers.length === 0
      ? `<div style="font-size:13px;color:var(--text-muted);text-align:center;padding:10px 0;">当前全员收支平衡，无需转账 🎉</div>`
      : settle.transfers.map((t) => `
        <div class="rw-settle-item">
          <span>${esc(t.fromAvatar)} ${esc(t.fromName)} → ${esc(t.toAvatar)} ${esc(t.toName)}</span>
          <span style="color:var(--accent)">${t.amount} 筹码${state.rate !== 1 ? ` (≈ ${(t.amount * state.rate).toFixed(1)})` : ""}</span>
        </div>
      `).join("");

    const txHtml = state.room.transactions.length === 0
      ? `<div style="font-size:13px;color:var(--text-muted);text-align:center;padding:18px 0;">暂无流水，打完一局随时记一笔吧 🎲</div>`
      : state.room.transactions.map((tx) => {
        const desc = tx.type === "transfer"
          ? `<b>${esc(tx.fromName)}</b> 付给 <b>${esc(tx.toName)}</b> <span style="color:var(--accent);font-weight:800">${tx.amount}</span>`
          : `<b>${esc(tx.toName)}</b> 积分 <span class="${chipClass(tx.amount)}" style="font-weight:800">${fmtNum(tx.amount)}</span>`;
        const timeStr = new Date(tx.createdAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
        return `
          <div class="rw-tx-item ${tx.undone ? "undone" : ""}">
            <div>
              <div>${desc}${tx.note ? ` · <span style="color:var(--text-muted)">${esc(tx.note)}</span>` : ""}</div>
              <div class="rw-tx-meta">${timeStr} · 记账人：${esc(tx.createdByName)}${tx.undone ? ` · 已被 ${esc(tx.undoneByName)} 撤销` : ""}</div>
            </div>
            ${!tx.undone && writable ? `<button class="btn btn-sm btn-ghost rw-undo-btn" data-tx="${esc(tx.id)}" type="button">撤销</button>` : ""}
          </div>
        `;
      }).join("");

    const leftCol = `
      <div>
        <div class="rw-panel">
          <h3>
            <span>🏆 实时筹码榜（初始 ${state.room.initialChips}）</span>
            <span style="font-size:12px;color:var(--text-muted)">${players.length} 人</span>
          </h3>
          <div class="rw-rank-list">${rankHtml}</div>

          ${writable ? `
            <div class="rw-row" style="margin-top:12px;">
              <input class="rw-input" id="rw-vplayer-name" placeholder="快速加线下玩家（如：张三）" style="flex:1;min-width:140px;" maxlength="16" />
              <button class="btn btn-sm btn-ghost" id="rw-btn-add-vp" type="button">➕ 添加玩家</button>
            </div>
          ` : ""}
        </div>

        <div class="rw-panel">
          <h3>
            <span>🧾 终局最优清算</span>
            <span style="font-size:12px;color:var(--text-muted)">${settle.isZeroSum ? "零和守恒 ✓" : `净和 ${fmtNum(settle.totalNet)}`}</span>
          </h3>
          ${settleHtml}
          <div class="rw-row" style="margin-top:8px;justify-content:space-between;">
            <label style="font-size:12px;color:var(--text-muted);display:flex;align-items:center;gap:6px;">
              换算倍率：1 筹码 =
              <input class="rw-input" id="rw-rate-input" type="number" step="0.1" min="0.01" value="${state.rate}" style="width:76px;padding:5px 8px;" />
            </label>
          </div>
        </div>

        ${state.me.isHost ? `
          <div class="rw-panel">
            <h3><span>⚙️ 房主控制</span></h3>
            <div class="rw-row" style="justify-content:space-between;">
              <label class="rw-switch">
                <input type="checkbox" id="rw-host-only-toggle" ${state.room.hostOnlyRecord ? "checked" : ""} />
                <span>仅房主可记账</span>
              </label>
              <button class="btn btn-sm btn-ghost" id="rw-btn-reset" type="button" style="color:#ff8a8a;">🗑️ 清空流水重开</button>
            </div>
          </div>
        ` : state.room.hostOnlyRecord ? `
          <div class="rw-alert">🔒 房主已开启「仅房主可记账」，你当前可实时查看筹码榜与流水。</div>
        ` : ""}
      </div>
    `;

    const rightCol = `
      <div>
        <div class="rw-panel">
          <h3><span>✍️ 快速记一笔</span></h3>
          ${state.errorMsg ? `<div class="rw-alert">${esc(state.errorMsg)}</div>` : ""}
          <div class="rw-tabs">
            <button class="rw-tab ${state.txMode === "transfer" ? "active" : ""}" id="rw-mode-transfer" type="button">🀄 麻将/筹码转账</button>
            <button class="rw-tab ${state.txMode === "adjust" ? "active" : ""}" id="rw-mode-adjust" type="button">🏆 游戏积分加减</button>
          </div>

          ${!writable ? `<p style="font-size:13px;color:var(--text-muted);">当前仅房主可记账</p>` : state.txMode === "transfer" ? `
            <div class="rw-field">
              <label>收款人 / 赢家（胡牌方）</label>
              <select class="rw-select" id="rw-to-player">
                ${players.map((p) => `<option value="${esc(p.id)}" ${p.id === defaultWinnerId ? "selected" : ""}>${esc(p.avatar)} ${esc(p.name)}</option>`).join("")}
              </select>
            </div>
            <div class="rw-field">
              <label>付款人 / 输家（可多选，麻将自摸直接全选其他三家！）</label>
              <div class="rw-row" style="margin-bottom:6px;">
                <button class="rw-chip-btn" id="rw-select-all-others" type="button">⚡ 一键选其余所有人（自摸）</button>
                <button class="rw-chip-btn" id="rw-clear-payers" type="button">清空</button>
              </div>
              <div class="rw-player-checks" id="rw-payer-checks">
                ${players.map((p) => `
                  <span class="rw-pcheck ${state.selectedPayers.has(p.id) ? "selected" : ""}" data-pid="${esc(p.id)}">
                    ${esc(p.avatar)} ${esc(p.name)}
                  </span>
                `).join("")}
              </div>
            </div>
            <div class="rw-field">
              <label>每人支付筹码数</label>
              <input class="rw-input" id="rw-amount" type="number" step="1" min="0.01" placeholder="输入筹码数（如 20）" />
              <div class="rw-quick-amounts">
                ${[1, 2, 5, 10, 20, 50, 100].map((v) => `<button class="rw-chip-btn rw-qamt" data-v="${v}" type="button">+${v}</button>`).join("")}
              </div>
            </div>
            <div class="rw-field">
              <label>备注（可选）</label>
              <input class="rw-input" id="rw-note" maxlength="40" placeholder="如：第3局自摸、点炮清一色..." />
            </div>
            <button class="btn btn-gold" id="rw-submit-tx" style="width:100%;" type="button">✅ 确认记账</button>
          ` : `
            <div class="rw-field">
              <label>选择加/减分玩家（可多选）</label>
              <div class="rw-player-checks" id="rw-target-checks">
                ${players.map((p) => `
                  <span class="rw-pcheck ${state.selectedTargets.has(p.id) ? "selected" : ""}" data-pid="${esc(p.id)}">
                    ${esc(p.avatar)} ${esc(p.name)}
                  </span>
                `).join("")}
              </div>
            </div>
            <div class="rw-field">
              <label>分值（正数加分，负数扣分）</label>
              <input class="rw-input" id="rw-amount" type="number" step="1" placeholder="如：10 或 -5" />
              <div class="rw-quick-amounts">
                ${[10, 20, 50, -5, -10, -20].map((v) => `<button class="rw-chip-btn rw-qamt" data-v="${v}" type="button">${v > 0 ? "+" + v : v}</button>`).join("")}
              </div>
            </div>
            <div class="rw-field">
              <label>备注（可选）</label>
              <input class="rw-input" id="rw-note" maxlength="40" placeholder="如：谁是卧底平民胜、拔河冠军..." />
            </div>
            <button class="btn btn-gold" id="rw-submit-tx" style="width:100%;" type="button">✅ 确认记分</button>
          `}
        </div>

        <div class="rw-panel">
          <h3>
            <span>📜 实时流水</span>
            <span style="font-size:12px;color:var(--text-muted)">共 ${state.room.totalTransactions} 笔</span>
          </h3>
          <div class="rw-tx-list">${txHtml}</div>
        </div>
      </div>
    `;

    container.innerHTML = state.mode === "page"
      ? `<div class="ledger-page-grid">${leftCol}${rightCol}</div>`
      : `${rightCol}${leftCol}`;

    // 绑定事件
    const btnAddVp = container.querySelector("#rw-btn-add-vp");
    if (btnAddVp) {
      btnAddVp.onclick = async () => {
        const inp = container.querySelector("#rw-vplayer-name");
        const name = inp.value.trim();
        if (!name) return;
        try {
          await addVirtualPlayer(name);
          inp.value = "";
        } catch (err) {
          state.errorMsg = err.message;
          renderAll();
        }
      };
    }

    const rateInp = container.querySelector("#rw-rate-input");
    if (rateInp) {
      rateInp.onchange = () => {
        const v = Number(rateInp.value);
        if (Number.isFinite(v) && v > 0) {
          state.rate = v;
          renderAll();
        }
      };
    }

    const hostToggle = container.querySelector("#rw-host-only-toggle");
    if (hostToggle) {
      hostToggle.onchange = () => toggleHostOnly(hostToggle.checked);
    }
    const resetBtn = container.querySelector("#rw-btn-reset");
    if (resetBtn) resetBtn.onclick = resetRoomLedger;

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

    const btnAllOthers = container.querySelector("#rw-select-all-others");
    if (btnAllOthers) {
      btnAllOthers.onclick = () => {
        const toId = container.querySelector("#rw-to-player").value;
        state.selectedPayers.clear();
        players.forEach((p) => { if (p.id !== toId) state.selectedPayers.add(p.id); });
        renderAll();
      };
    }
    const btnClearPayers = container.querySelector("#rw-clear-payers");
    if (btnClearPayers) {
      btnClearPayers.onclick = () => { state.selectedPayers.clear(); renderAll(); };
    }

    container.querySelectorAll("#rw-target-checks .rw-pcheck").forEach((el) => {
      el.onclick = () => {
        const pid = el.dataset.pid;
        if (state.selectedTargets.has(pid)) state.selectedTargets.delete(pid);
        else state.selectedTargets.add(pid);
        el.classList.toggle("selected");
      };
    });

    container.querySelectorAll(".rw-qamt").forEach((btn) => {
      btn.onclick = () => {
        const inp = container.querySelector("#rw-amount");
        if (inp) inp.value = btn.dataset.v;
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

    container.querySelectorAll(".rw-undo-btn").forEach((btn) => {
      btn.onclick = () => undoTransaction(btn.dataset.tx);
    });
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
            <div class="rw-field">
              <label>房间名称（可选）</label>
              <input class="rw-input" id="rw-c-roomname" placeholder="如：跨年麻将桌 / 派对大厅" maxlength="24" />
            </div>
            <div class="rw-field">
              <label>每人初始筹码（默认 0，可手动输入如 1000）</label>
              <input class="rw-input" id="rw-c-initchips" type="number" value="0" />
            </div>
            <div class="rw-field">
              <label>你的昵称（留空将自动分配趣味昵称）</label>
              <input class="rw-input" id="rw-c-nick" placeholder="留空随机，随时可改" maxlength="16" />
            </div>
            <div class="rw-field">
              <label class="rw-switch">
                <input type="checkbox" id="rw-c-hostonly" />
                <span>开启「仅房主可记账」（默认全员都能记账）</span>
              </label>
            </div>
            <button class="btn btn-gold" id="rw-c-submit" style="width:100%;" type="button">🚀 立即开房</button>
          ` : `
            <div class="rw-field">
              <label>4 位房间号</label>
              <input class="rw-input" id="rw-j-code" value="${esc(urlRoom)}" placeholder="例如：2027" maxlength="8" />
            </div>
            <div class="rw-field">
              <label>你的昵称（留空将自动分配趣味昵称）</label>
              <input class="rw-input" id="rw-j-nick" placeholder="留空随机，随时可改" maxlength="16" />
            </div>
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
            } catch (err) {
              state.errorMsg = err.message;
              renderModals();
            }
          };
        } else {
          authBody.querySelector("#rw-j-submit").onclick = async () => {
            try {
              await joinRoom({
                code: authBody.querySelector("#rw-j-code").value,
                playerName: authBody.querySelector("#rw-j-nick").value,
                avatar: pickedAvatar,
              });
            } catch (err) {
              state.errorMsg = err.message;
              renderModals();
            }
          };
        }
      }
    }

    const profModal = document.getElementById("rw-profile-modal");
    const profBody = document.getElementById("rw-profile-body");
    if (profModal && profBody) {
      profModal.hidden = !state.profileModalOpen;
      if (state.profileModalOpen && state.me) {
        let selectedAvatar = state.me.avatar;
        profBody.innerHTML = `
          <div class="rw-field">
            <label>修改昵称</label>
            <input class="rw-input" id="rw-p-nick" value="${esc(state.me.name)}" maxlength="16" />
          </div>
          <div class="rw-field">
            <label>选择头像</label>
            <div class="rw-avatar-picker" id="rw-p-avatars">
              ${AVATARS.map((a) => `<button class="rw-avatar-opt ${a === selectedAvatar ? "active" : ""}" data-a="${a}" type="button">${a}</button>`).join("")}
            </div>
          </div>
          <button class="btn btn-gold" id="rw-p-save" style="width:100%;" type="button">💾 保存资料</button>
        `;
        profBody.querySelectorAll(".rw-avatar-opt").forEach((b) => {
          b.onclick = () => {
            selectedAvatar = b.dataset.a;
            profBody.querySelectorAll(".rw-avatar-opt").forEach((x) => x.classList.remove("active"));
            b.classList.add("active");
          };
        });
        profBody.querySelector("#rw-p-save").onclick = async () => {
          try {
            await updateProfile(profBody.querySelector("#rw-p-nick").value, selectedAvatar);
          } catch (err) {
            alert(err.message);
          }
        };
      }
    }
  }

  function renderAll() {
    renderRoomBar();
    renderModals();

    if (state.mode === "page") {
      renderLedgerCore(document.getElementById("ledger-page-root"));
    } else {
      const fab = document.getElementById("rw-ledger-fab");
      if (fab) {
        fab.textContent = state.me
          ? `🪙 筹码 ${state.me.chips} (${fmtNum(state.me.net)})`
          : "🪙 筹码账本";
      }
      const drawer = document.getElementById("rw-drawer");
      if (drawer) {
        drawer.hidden = !state.drawerOpen;
        if (state.drawerOpen) {
          renderLedgerCore(document.getElementById("rw-drawer-body"));
        }
      }
    }
  }

  function injectSharedShell() {
    const shell = document.createElement("div");
    shell.innerHTML = `
      ${state.mode === "drawer" ? `
        <button class="ledger-fab" id="rw-ledger-fab" type="button">🪙 筹码账本</button>
        <div class="drawer-backdrop" id="rw-drawer" hidden>
          <div class="drawer-panel">
            <div class="drawer-header">
              <h2 style="font-size:18px;">🪙 全局筹码与积分账本</h2>
              <button class="modal-close" id="rw-drawer-close" type="button" style="position:static;">✕</button>
            </div>
            <div id="rw-drawer-body"></div>
          </div>
        </div>
      ` : ""}

      <div class="modal-backdrop" id="rw-auth-modal" hidden>
        <div class="modal-card" style="text-align:left;max-width:420px;">
          <button class="modal-close" id="rw-auth-close" type="button">✕</button>
          <h2 style="margin-bottom:14px;">🏠 聚会房间与身份</h2>
          <div id="rw-auth-body"></div>
        </div>
      </div>

      <div class="modal-backdrop" id="rw-profile-modal" hidden>
        <div class="modal-card" style="text-align:left;max-width:400px;">
          <button class="modal-close" id="rw-profile-close" type="button">✕</button>
          <h2 style="margin-bottom:14px;">✏️ 修改我的资料</h2>
          <div id="rw-profile-body"></div>
        </div>
      </div>

      <div class="modal-backdrop" id="rw-qr-modal" hidden>
        <div class="modal-card">
          <button class="modal-close" id="rw-qr-close" type="button">✕</button>
          <div class="modal-icon">🏠</div>
          <h2 id="rw-qr-title">扫码加入房间</h2>
          <p class="modal-desc">好友扫码后将自动填入房号并加入同一筹码账本</p>
          <div class="qr-box" id="rw-qr-box"></div>
          <div class="qr-url-row">
            <code id="rw-qr-url"></code>
            <button class="btn btn-sm btn-gold" id="rw-qr-copy" type="button">复制链接</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(shell);

    if (state.mode === "drawer") {
      document.getElementById("rw-ledger-fab").onclick = () => { state.drawerOpen = true; renderAll(); };
      document.getElementById("rw-drawer-close").onclick = () => { state.drawerOpen = false; renderAll(); };
      document.getElementById("rw-drawer").onclick = (e) => {
        if (e.target.id === "rw-drawer") { state.drawerOpen = false; renderAll(); }
      };
    }

    document.getElementById("rw-auth-close").onclick = () => { state.authModalOpen = false; renderModals(); };
    document.getElementById("rw-profile-close").onclick = () => { state.profileModalOpen = false; renderModals(); };
    document.getElementById("rw-qr-close").onclick = () => { document.getElementById("rw-qr-modal").hidden = true; };
    document.getElementById("rw-qr-copy").onclick = async () => {
      const url = document.getElementById("rw-qr-url").textContent;
      try { await navigator.clipboard.writeText(url); } catch {}
      const btn = document.getElementById("rw-qr-copy");
      btn.textContent = "✅ 已复制";
      setTimeout(() => { btn.textContent = "复制链接"; }, 1600);
    };
  }

  async function init(options = {}) {
    state.mode = options.mode || "drawer";
    injectSharedShell();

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

  window.PartyRoomWidget = { init };
})();
