(() => {
  const SKIN_KEY = "party-hub-skin-v1";
  const SKINS = [
    { id: "newyear", label: "新年赤金" },
    { id: "combat", label: "红蓝对决" },
    { id: "slate", label: "暗夜桌布" },
  ];

  const state = {
    categories: [],
    games: [],
    activeGroup: "flagship",
    currentQrUrl: "",
  };

  let audioCtx = null;
  function playFlipSound() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const dur = 0.08;
      const buf = audioCtx.createBuffer(1, audioCtx.sampleRate * dur, audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / data.length) * Math.PI) * 0.2;
      }
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      const filter = audioCtx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 1400;
      src.connect(filter);
      filter.connect(audioCtx.destination);
      src.start();
    } catch {}
  }
  window.playPartyCardFlip = playFlipSound;

  const els = {
    title: document.getElementById("hub-title"),
    catGrid: document.getElementById("cat-grid"),
    shelfTitle: document.getElementById("shelf-title"),
    grid: document.getElementById("game-grid"),
    btnSkin: document.getElementById("btn-skin"),
    btnHubQr: document.getElementById("btn-hub-qr"),
    countdown: document.getElementById("countdown-pill"),
    modal: document.getElementById("qr-modal"),
    qrClose: document.getElementById("qr-close"),
    qrTitle: document.getElementById("qr-title"),
    qrDesc: document.getElementById("qr-desc"),
    qrContainer: document.getElementById("qr-container"),
    qrUrlText: document.getElementById("qr-url-text"),
    btnCopyUrl: document.getElementById("btn-copy-url"),
  };

  function initSkin() {
    const saved = localStorage.getItem(SKIN_KEY);
    const valid = SKINS.some((s) => s.id === saved) ? saved : "newyear";
    applySkin(valid);
    if (els.btnSkin) {
      els.btnSkin.addEventListener("click", () => {
        const cur = document.documentElement.getAttribute("data-skin") || "newyear";
        const idx = SKINS.findIndex((s) => s.id === cur);
        const next = SKINS[(idx + 1) % SKINS.length];
        applySkin(next.id);
        localStorage.setItem(SKIN_KEY, next.id);
      });
    }
  }

  function applySkin(skinId) {
    document.documentElement.setAttribute("data-skin", skinId);
    const item = SKINS.find((s) => s.id === skinId) || SKINS[0];
    const lbl = document.getElementById("skin-label");
    if (lbl) lbl.textContent = item.label;
    else if (els.btnSkin) els.btnSkin.textContent = item.label;
  }

  function startCountdown() {
    if (!els.countdown) return;
    function tick() {
      const now = new Date();
      const targetYear = now.getMonth() === 0 && now.getDate() <= 3 ? now.getFullYear() : now.getFullYear() + 1;
      const diff = new Date(`${targetYear}-01-01T00:00:00`) - now;
      if (diff <= 0) {
        els.countdown.textContent = `${targetYear} 新年快乐`;
        return;
      }
      const d = Math.floor(diff / 86400000);
      const h = Math.floor((diff % 86400000) / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      const pad = (n) => String(n).padStart(2, "0");
      els.countdown.textContent = d > 0 ? `距 ${targetYear} · ${d}天 ${pad(h)}:${pad(m)}:${pad(s)}` : `距 ${targetYear} · ${pad(h)}:${pad(m)}:${pad(s)}`;
    }
    tick();
    setInterval(tick, 1000);
  }

  function esc(str) {
    return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function openQrModal({ title, desc, url }) {
    state.currentQrUrl = url;
    els.qrTitle.textContent = title;
    els.qrDesc.textContent = desc || "微信或手机相机扫码即可直接进入";
    els.qrUrlText.textContent = url;
    els.qrContainer.innerHTML = "";
    if (typeof window.QRCode === "function") {
      new window.QRCode(els.qrContainer, { text: url, width: 200, height: 200, colorDark: "#111111", colorLight: "#ffffff" });
    }
    els.modal.hidden = false;
  }

  const STAGE_BADGE = {
    "werewolf": "B 圆桌",
    "onuw-online": "B 圆桌",
    "avalon-online": "B 圆桌",
    "undercover-online": "A 波普",
    "taboo-online": "A 波普",
    "justone-online": "A 波普",
    "fakeartist-online": "A 波普",
    "holdem-online": "C 牌桌",
    "classic-dice": "C 牌桌",
    "classic-kings-cup": "C 牌桌",
    "classic-finger-picker": "单机同屏",
    "classic-croc-bite": "单机桌游",
    "classic-reflex-duel": "单机同屏",
    "classic-pass-undercover": "单机传玩",
    "classic-turtle-soup": "B 剧场",
  };

  function renderCategories() {
    if (!els.catGrid) return;
    els.catGrid.innerHTML = state.categories.map((c) => `
      <button class="v2-cat-btn ${c.id === state.activeGroup ? "active" : ""}" data-group="${esc(c.id)}" type="button">
        ${esc(c.name)}
      </button>
    `).join("");
  }

  function openGameSheet(g) {
    const modal = document.getElementById("v2-game-modal");
    if (!modal) { window.location.href = g.path; return; }
    const fullUrl = /^https?:\/\//i.test(g.path) ? g.path : new URL(g.path, window.location.origin).href;
    document.getElementById("v2-gm-title").textContent = g.name;
    document.getElementById("v2-gm-art").style.backgroundImage = g.art ? `url('${g.art}')` : "none";
    document.getElementById("v2-gm-meta").textContent = `${g.players} · ${g.tag || ""}`;
    document.getElementById("v2-gm-desc").textContent = g.description || "";
    document.getElementById("v2-gm-play").href = g.path;
    document.getElementById("v2-gm-qr").onclick = () => {
      modal.hidden = true;
      openQrModal({ title: g.name, desc: `${g.players} · ${g.tag || ""}`, url: fullUrl });
    };
    modal.hidden = false;
  }

  function renderShelf() {
    if (!els.grid) return;
    const cat = state.categories.find((c) => c.id === state.activeGroup);
    if (els.shelfTitle && cat) els.shelfTitle.textContent = cat.name;

    const list = state.games.filter((g) => g.enabled !== false && g.group === state.activeGroup);
    els.grid.className = "v2-cart-grid";

    els.grid.innerHTML = list.map((g, idx) => {
      const sBadge = STAGE_BADGE[g.id] || "直达";
      const rot = idx % 2 === 0 ? -0.6 : 0.6;
      return `
        <div class="arc-cart" data-gid="${esc(g.id)}" style="transform:rotate(${rot}deg)">
          <span class="arc-cart-stage">${esc(sBadge)}</span>
          <span class="arc-cart-badge">${esc(g.players)}</span>
          <div class="arc-cart-bg" style="background-image:url('${esc(g.art || "")}')"></div>
          <div class="arc-cart-info">
            <div class="arc-cart-name">${esc(g.name)}</div>
            <div class="arc-cart-sub">${esc(g.tag || "")}</div>
          </div>
        </div>
      `;
    }).join("");

    els.grid.querySelectorAll(".arc-cart").forEach((card) => {
      card.addEventListener("click", () => {
        const g = list.find((x) => x.id === card.dataset.gid);
        if (!g) return;
        if (window.PartySFX) window.PartySFX.pop();
        else playFlipSound();
        openGameSheet(g);
      });
    });
  }

  /* v2.0 零表单 4 位数字拨盘入房 */
  let kpCode = [];
  function renderKeypadModal() {
    const slots = document.getElementById("v2-kp-slots");
    const grid = document.getElementById("v2-kp-grid");
    const err = document.getElementById("v2-kp-err");
    if (!slots || !grid) return;
    slots.innerHTML = [0, 1, 2, 3].map((i) => `<div class="arc-kp-slot ${kpCode[i] ? "filled" : ""}">${kpCode[i] || ""}</div>`).join("");
    const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "del", "0", "go"];
    grid.innerHTML = keys.map((k) => {
      const cls = k === "del" ? "del" : k === "go" ? "go" : "";
      const txt = k === "del" ? "⌫ 删除" : k === "go" ? "进入 →" : k;
      return `<button class="arc-kp-key ${cls}" data-k="${k}" type="button">${txt}</button>`;
    }).join("");
    grid.querySelectorAll(".arc-kp-key").forEach((btn) => {
      btn.onclick = async () => {
        const k = btn.dataset.k;
        if (err) err.textContent = "";
        if (k === "del") {
          if (window.PartySFX) window.PartySFX.tap();
          kpCode.pop();
          renderKeypadModal();
        } else if (k === "go") {
          if (kpCode.length < 4) {
            if (window.PartySFX) window.PartySFX.slam();
            if (err) err.textContent = "请先按满 4 位房间号";
            return;
          }
          const code = kpCode.join("");
          if (btn.dataset.busy === "1") return;
          btn.dataset.busy = "1";
          const loadOv = document.createElement("div");
          loadOv.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(10,12,18,0.86);backdrop-filter:blur(6px);display:flex;flex-direction:column;align-items:center;justify-content:center;color:#FFD23F;font-weight:900;font-size:20px;gap:12px;";
          loadOv.innerHTML = `<div style="font-size:44px;">🚀</div><div>正在进入房间 #${esc(code)}...</div><div style="font-size:12px;color:#cbd5e1;">正在同步座位与当前游戏</div>`;
          document.body.appendChild(loadOv);
          try {
            const isHost = document.documentElement.getAttribute("data-role") === "host";
            const deviceId = window.getPartyDeviceId ? window.getPartyDeviceId() : "";
            let existingTok = "";
            try {
              const s = JSON.parse(localStorage.getItem("party-hub-session-v1") || "null");
              if (s && s.code === code && s.token) existingTok = s.token;
            } catch {}
            const resp = await fetch(`/hub-api/api/rooms/${encodeURIComponent(code)}/join`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                token: existingTok || undefined,
                deviceId,
                playerName: isHost ? "大屏主机" : "",
              }),
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok) throw new Error(data.error || "房间不存在，请核对 4 位房号");
            localStorage.setItem("party-hub-session-v1", JSON.stringify({
              code: data.room.code, token: data.me.token, playerId: data.me.id,
            }));
            if (window.PartySFX) window.PartySFX.pop();
            document.getElementById("v2-kp-modal").hidden = true;
            const targetGame = data.room.activeGameType || data.room.selectedGame || "undercover";
            window.location.href = `/play/?game=${encodeURIComponent(targetGame)}&room=${encodeURIComponent(data.room.code)}`;
          } catch (e) {
            loadOv.remove();
            if (window.PartySFX) window.PartySFX.slam();
            if (err) err.textContent = e.message;
          } finally {
            btn.dataset.busy = "0";
          }
        } else if (kpCode.length < 4) {
          if (window.PartySFX) window.PartySFX.tap();
          kpCode.push(k);
          renderKeypadModal();
        }
      };
    });
  }

  function bindEvents() {
    if (els.catGrid) {
      els.catGrid.addEventListener("click", (e) => {
        const tile = e.target.closest(".v2-cat-btn");
        if (!tile) return;
        state.activeGroup = tile.dataset.group;
        renderCategories();
        renderShelf();
        if (window.PartySFX) window.PartySFX.tap();
      });
    }
    const btnKp = document.getElementById("btn-v2-keypad");
    const kpModal = document.getElementById("v2-kp-modal");
    const kpClose = document.getElementById("v2-kp-close");
    if (btnKp && kpModal) {
      btnKp.addEventListener("click", () => {
        if (window.PartySFX) window.PartySFX.tap();
        kpCode = [];
        renderKeypadModal();
        kpModal.hidden = false;
      });
    }
    if (kpClose && kpModal) kpClose.addEventListener("click", () => { kpModal.hidden = true; });
    if (kpModal) kpModal.addEventListener("click", (e) => { if (e.target === kpModal) kpModal.hidden = true; });
    const gmModal = document.getElementById("v2-game-modal");
    const gmClose = document.getElementById("v2-gm-close");
    if (gmClose && gmModal) gmClose.addEventListener("click", () => { gmModal.hidden = true; });
    if (gmModal) gmModal.addEventListener("click", (e) => { if (e.target === gmModal) gmModal.hidden = true; });
    if (els.btnHubQr) {
      els.btnHubQr.addEventListener("click", () => {
        if (window.PartyRoomWidget) window.PartyRoomWidget.openInviteQr(false);
        else openQrModal({ title: "PARTY HUB 大厅", url: window.location.origin + "/" });
      });
    }
    if (els.qrClose) els.qrClose.addEventListener("click", () => { els.modal.hidden = true; });
    if (els.modal) els.modal.addEventListener("click", (e) => { if (e.target === els.modal) els.modal.hidden = true; });
    if (els.btnCopyUrl) {
      els.btnCopyUrl.addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(state.currentQrUrl); } catch {}
        els.btnCopyUrl.textContent = "已复制";
        setTimeout(() => { els.btnCopyUrl.textContent = "复制链接"; }, 1600);
      });
    }
  }

  async function boot() {
    initSkin();
    startCountdown();
    bindEvents();
    try {
      const resp = await fetch("./games.json?t=" + Date.now());
      const data = await resp.json();
      if (data.title && els.title) els.title.textContent = data.title;
      state.categories = Array.isArray(data.categories) ? data.categories : [];
      state.games = Array.isArray(data.games) ? data.games : [];
      if (state.categories.length) state.activeGroup = state.categories[0].id;
      renderCategories();
      renderShelf();
    } catch (err) {
      if (els.grid) els.grid.innerHTML = `<div style="padding:32px;text-align:center;color:var(--text-muted)">加载 games.json 失败：${esc(err.message)}</div>`;
    }
  }

  boot();
})();
