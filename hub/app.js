(() => {
  const state = {
    games: [],
    category: "all",
    keyword: "",
    currentQrUrl: "",
  };

  const els = {
    title: document.getElementById("hub-title"),
    subtitle: document.getElementById("hub-subtitle"),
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

  // 1. 皮肤主题切换
  function initTheme() {
    const saved = localStorage.getItem("party-hub-theme") || "gala";
    applyTheme(saved);
    els.btnTheme.addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "gala" ? "neon" : "gala";
      applyTheme(next);
      localStorage.setItem("party-hub-theme", next);
    });
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    els.btnTheme.textContent = theme === "gala" ? "🎨 切换霓虹皮肤" : "🏮 切换跨年红金皮肤";
  }

  // 2. 跨年倒计时
  function startCountdown() {
    function tick() {
      const now = new Date();
      const targetYear = now.getMonth() === 0 && now.getDate() <= 3 ? now.getFullYear() : now.getFullYear() + 1;
      const target = new Date(`${targetYear}-01-01T00:00:00`);
      const diff = target - now;
      if (diff <= 0) {
        els.countdown.textContent = `🎆 ${targetYear} 新年快乐！`;
        return;
      }
      const d = Math.floor(diff / 86400000);
      const h = Math.floor((diff % 86400000) / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      const pad = (n) => String(n).padStart(2, "0");
      els.countdown.textContent =
        d > 0
          ? `⏳ 距 ${targetYear} 跨年 ${d}天 ${pad(h)}:${pad(m)}:${pad(s)}`
          : `🎆 距 ${targetYear} 跨年 ${pad(h)}:${pad(m)}:${pad(s)}`;
    }
    tick();
    setInterval(tick, 1000);
  }

  // 3. 动态解析完整访问 URL（绝不硬编码域名）
  function resolveGameUrl(path) {
    if (/^https?:\/\//i.test(path)) return path;
    return new URL(path, window.location.origin).href;
  }

  // 4. 二维码弹窗
  function openQrModal({ title, desc, icon, url }) {
    state.currentQrUrl = url;
    els.qrIcon.textContent = icon || "📱";
    els.qrTitle.textContent = title;
    els.qrDesc.textContent = desc || "微信或手机相机扫码即可直接进入，无需下载 App";
    els.qrUrlText.textContent = url;
    els.qrContainer.innerHTML = "";

    if (typeof window.QRCode === "function") {
      new window.QRCode(els.qrContainer, {
        text: url,
        width: 200,
        height: 200,
        colorDark: "#111111",
        colorLight: "#ffffff",
        correctLevel: window.QRCode.CorrectLevel.M,
      });
    } else {
      els.qrContainer.textContent = "二维码组件加载失败，请直接复制下方链接";
    }

    els.modal.hidden = false;
  }

  function closeQrModal() {
    els.modal.hidden = true;
  }

  // 5. 渲染游戏卡片
  function renderGames() {
    const kw = state.keyword.trim().toLowerCase();
    const list = state.games.filter((g) => {
      if (g.enabled === false) return false;
      const catOk = state.category === "all" || (Array.isArray(g.categories) && g.categories.includes(state.category));
      if (!catOk) return false;
      if (!kw) return true;
      return (
        (g.name || "").toLowerCase().includes(kw) ||
        (g.description || "").toLowerCase().includes(kw) ||
        (g.mode || "").toLowerCase().includes(kw) ||
        (g.badge || "").toLowerCase().includes(kw)
      );
    });

    els.count.textContent = `当前展示 ${list.length} 款游戏（共启用 ${state.games.filter((g) => g.enabled !== false).length} 款）`;

    if (list.length === 0) {
      els.grid.innerHTML = `<div class="empty-state">没有找到匹配的游戏，换个筛选条件或关键词试试 🎲</div>`;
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
          <a class="btn btn-gold" href="${escapeAttr(game.path)}">🚀 直接开玩</a>
          <button class="btn btn-ghost btn-qr-trigger" type="button" title="生成本游戏二维码">📱 扫码</button>
        </div>
      `;

      card.querySelector(".btn-qr-trigger").addEventListener("click", () => {
        openQrModal({
          title: game.name,
          desc: `${game.players} · ${game.mode}`,
          icon: game.icon,
          url: fullUrl,
        });
      });

      els.grid.appendChild(card);
    });
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escapeAttr(str) {
    return escapeHtml(str).replace(/'/g, "&#39;");
  }

  // 6. 绑定交互
  function bindEvents() {
    els.tabs.addEventListener("click", (e) => {
      const btn = e.target.closest(".tab");
      if (!btn) return;
      els.tabs.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
      btn.classList.add("active");
      state.category = btn.dataset.cat || "all";
      renderGames();
    });

    els.search.addEventListener("input", (e) => {
      state.keyword = e.target.value || "";
      renderGames();
    });

    els.btnHubQr.addEventListener("click", () => {
      openQrModal({
        title: "跨年派对游戏大厅",
        desc: "手机扫码进入总大厅，自由选择想玩的游戏",
        icon: "🎉",
        url: window.location.origin + "/",
      });
    });

    els.qrClose.addEventListener("click", closeQrModal);
    els.modal.addEventListener("click", (e) => {
      if (e.target === els.modal) closeQrModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !els.modal.hidden) closeQrModal();
    });

    els.btnCopyUrl.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(state.currentQrUrl);
        els.btnCopyUrl.textContent = "✅ 已复制";
      } catch {
        const input = document.createElement("input");
        input.value = state.currentQrUrl;
        document.body.appendChild(input);
        input.select();
        document.execCommand("copy");
        document.body.removeChild(input);
        els.btnCopyUrl.textContent = "✅ 已复制";
      }
      setTimeout(() => {
        els.btnCopyUrl.textContent = "复制链接";
      }, 1800);
    });
  }

  // 7. 加载配置
  async function boot() {
    initTheme();
    startCountdown();
    bindEvents();

    try {
      const resp = await fetch("./games.json?t=" + Date.now());
      const data = await resp.json();
      if (data.title) els.title.textContent = data.title;
      if (data.subtitle) els.subtitle.textContent = data.subtitle;
      state.games = Array.isArray(data.games) ? data.games : [];
      renderGames();
    } catch (err) {
      els.grid.innerHTML = `<div class="empty-state">加载 games.json 失败：${escapeHtml(err.message)}</div>`;
    }
  }

  boot();
})();
