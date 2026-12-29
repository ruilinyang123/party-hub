(() => {
  const state = {
    games: [],
    category: "all",
    keyword: "",
    currentQrUrl: "",
  };

  const els = {
    title: document.getElementById("hub-title"),
    grid: document.getElementById("game-grid"),
    count: document.getElementById("game-count"),
    tabs: document.getElementById("filter-tabs"),
    search: document.getElementById("search-input"),
    btnHubQr: document.getElementById("btn-hub-qr"),
    btnTheme: document.getElementById("btn-theme"),
    countdown: document.getElementById("countdown-pill"),
    modal: document.getElementById("qr-modal"),
    qrClose: document.getElementById("qr-close"),
    qrIcon: document.getElementById("qr-icon"),
    qrTitle: document.getElementById("qr-title"),
    qrDesc: document.getElementById("qr-desc"),
    qrContainer: document.getElementById("qr-container"),
    qrUrlText: document.getElementById("qr-url-text"),
    btnCopyUrl: document.getElementById("btn-copy-url"),
  };

  function initTheme() {
    const saved = localStorage.getItem("party-hub-theme") || "gala";
    document.documentElement.setAttribute("data-theme", saved);
    if (els.btnTheme) {
      els.btnTheme.addEventListener("click", () => {
        const next = document.documentElement.getAttribute("data-theme") === "gala" ? "neon" : "gala";
        document.documentElement.setAttribute("data-theme", next);
        localStorage.setItem("party-hub-theme", next);
      });
    }
  }

  function startCountdown() {
    if (!els.countdown) return;
    function tick() {
      const now = new Date();
      const targetYear = now.getMonth() === 0 && now.getDate() <= 3 ? now.getFullYear() : now.getFullYear() + 1;
      const diff = new Date(`${targetYear}-01-01T00:00:00`) - now;
      if (diff <= 0) {
        els.countdown.textContent = `🎆 ${targetYear} 新年快乐！`;
        return;
      }
      const d = Math.floor(diff / 86400000);
      const h = Math.floor((diff % 86400000) / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      const pad = (n) => String(n).padStart(2, "0");
      els.countdown.textContent = d > 0 ? `⏳ ${d}天 ${pad(h)}:${pad(m)}:${pad(s)}` : `🎆 ${pad(h)}:${pad(m)}:${pad(s)}`;
    }
    tick();
    setInterval(tick, 1000);
  }

  function resolveGameUrl(path) {
    if (/^https?:\/\//i.test(path)) return path;
    return new URL(path, window.location.origin).href;
  }

  function openQrModal({ title, desc, icon, url }) {
    state.currentQrUrl = url;
    els.qrIcon.textContent = icon || "📱";
    els.qrTitle.textContent = title;
    els.qrDesc.textContent = desc || "微信或手机相机扫码即可直接进入";
    els.qrUrlText.textContent = url;
    els.qrContainer.innerHTML = "";
    if (typeof window.QRCode === "function") {
      new window.QRCode(els.qrContainer, { text: url, width: 200, height: 200, colorDark: "#111111", colorLight: "#ffffff" });
    }
    els.modal.hidden = false;
  }

  function escapeHtml(str) {
    return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function renderGames() {
    if (!els.grid) return;
    const kw = state.keyword.trim().toLowerCase();
    const list = state.games.filter((g) => {
      if (g.enabled === false) return false;
      const catOk = state.category === "all" || (Array.isArray(g.categories) && g.categories.includes(state.category));
      if (!catOk) return false;
      if (!kw) return true;
      return [g.name, g.description, g.mode, g.badge].some((v) => String(v || "").toLowerCase().includes(kw));
    });

    if (els.count) els.count.textContent = `当前 ${list.length} 款游戏`;
    if (list.length === 0) {
      els.grid.innerHTML = `<div class="empty-state">没有找到匹配的游戏 🎲</div>`;
      return;
    }

    els.grid.innerHTML = "";
    list.forEach((game) => {
      const card = document.createElement("article");
      card.className = "game-card";
      const fullUrl = resolveGameUrl(game.path);
      card.innerHTML = `
        <div>
          <div class="card-head">
            <div class="card-title-wrap">
              <div class="card-icon">${game.icon || "🎮"}</div>
              <div>
                <h3 class="card-title">${escapeHtml(game.name)}</h3>
                <div class="card-players">👥 ${escapeHtml(game.players)}</div>
              </div>
            </div>
            ${game.badge ? `<span class="card-badge">${escapeHtml(game.badge)}</span>` : ""}
          </div>
          <p class="card-desc">${escapeHtml(game.description)}</p>
          <div class="card-meta">📌 ${escapeHtml(game.mode)}</div>
        </div>
        <div class="card-actions">
          <a class="btn btn-gold" href="${escapeHtml(game.path)}">🚀 开玩</a>
          <button class="btn btn-ghost btn-qr-trigger" type="button">📱 扫码</button>
        </div>
      `;
      card.querySelector(".btn-qr-trigger").addEventListener("click", () => {
        openQrModal({ title: game.name, desc: `${game.players} · ${game.mode}`, icon: game.icon, url: fullUrl });
      });
      els.grid.appendChild(card);
    });
  }

  function bindEvents() {
    if (els.tabs) {
      els.tabs.addEventListener("click", (e) => {
        const btn = e.target.closest(".tab");
        if (!btn) return;
        els.tabs.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
        btn.classList.add("active");
        state.category = btn.dataset.cat || "all";
        renderGames();
      });
    }
    if (els.search) {
      els.search.addEventListener("input", (e) => { state.keyword = e.target.value || ""; renderGames(); });
    }
    if (els.btnHubQr) {
      els.btnHubQr.addEventListener("click", () => {
        if (window.PartyRoomWidget) window.PartyRoomWidget.openInviteQr(false);
        else openQrModal({ title: "跨年派对游戏大厅", icon: "🎉", url: window.location.origin + "/" });
      });
    }
    if (els.qrClose) els.qrClose.addEventListener("click", () => { els.modal.hidden = true; });
    if (els.modal) els.modal.addEventListener("click", (e) => { if (e.target === els.modal) els.modal.hidden = true; });
    if (els.btnCopyUrl) {
      els.btnCopyUrl.addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(state.currentQrUrl); } catch {}
        els.btnCopyUrl.textContent = "✅ 已复制";
        setTimeout(() => { els.btnCopyUrl.textContent = "复制链接"; }, 1600);
      });
    }
  }

  async function boot() {
    initTheme();
    startCountdown();
    bindEvents();
    try {
      const resp = await fetch("./games.json?t=" + Date.now());
      const data = await resp.json();
      if (data.title && els.title) els.title.textContent = data.title;
      state.games = Array.isArray(data.games) ? data.games : [];
      renderGames();
    } catch (err) {
      if (els.grid) els.grid.innerHTML = `<div class="empty-state">加载 games.json 失败：${escapeHtml(err.message)}</div>`;
    }
  }

  boot();
})();
