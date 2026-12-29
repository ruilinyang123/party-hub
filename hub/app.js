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

  function renderCategories() {
    if (!els.catGrid) return;
    els.catGrid.innerHTML = state.categories.map((c) => `
      <button class="cat-tile ${c.id === state.activeGroup ? "active" : ""}" data-group="${esc(c.id)}" type="button">
        <div class="cat-kicker">${esc(c.kicker)}</div>
        <div class="cat-title serif">${esc(c.name)}</div>
        <div class="cat-meta">${esc(c.meta)}</div>
      </button>
    `).join("");
  }

  function renderShelf() {
    if (!els.grid) return;
    const cat = state.categories.find((c) => c.id === state.activeGroup);
    if (els.shelfTitle && cat) els.shelfTitle.textContent = cat.name;

    const list = state.games.filter((g) => g.enabled !== false && g.group === state.activeGroup);
    els.grid.className = cat && cat.featured ? "card-shelf featured" : "card-shelf";

    els.grid.innerHTML = list.map((g) => {
      const fullUrl = /^https?:\/\//i.test(g.path) ? g.path : new URL(g.path, window.location.origin).href;
      return `
        <div class="flip-scene">
          <div class="flip-card">
            <div class="card-face card-front">
              ${g.art
                ? `<img class="card-art" src="${esc(g.art)}" alt="${esc(g.name)}" loading="lazy" />`
                : `<div class="card-front-typo"><div class="typo-frame"></div><div class="typo-num">${esc(g.code || "GAME")}</div><div class="typo-emblem serif">${esc(g.emblem || "PLAY")}</div><div></div></div>`
              }
              <div class="card-front-caption">
                <h3 class="serif">${esc(g.name)}</h3>
                <div class="card-front-sub">
                  <span>${esc(g.players)}</span>
                  <span>轻点翻牌 ↻</span>
                </div>
              </div>
            </div>
            <div class="card-face card-back">
              <div class="card-back-top">
                <div class="card-back-tag">${esc(g.tag || g.players)}</div>
                <h3 class="serif">${esc(g.name)}</h3>
                <p>${esc(g.description)}</p>
              </div>
              <div class="card-back-actions">
                <a class="btn btn-gold" href="${esc(g.path)}" onclick="event.stopPropagation()">进入游戏</a>
                <div class="card-back-row">
                  <button class="btn btn-sm btn-qr-card" data-name="${esc(g.name)}" data-desc="${esc(g.players)} · ${esc(g.tag || "")}" data-url="${esc(fullUrl)}" type="button">扫码</button>
                  <button class="btn btn-sm btn-flip-back" type="button">翻回</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;
    }).join("");

    els.grid.querySelectorAll(".flip-scene").forEach((scene) => {
      scene.addEventListener("click", (e) => {
        if (e.target.closest("a, button")) return;
        scene.querySelector(".flip-card").classList.toggle("is-flipped");
        playFlipSound();
      });
    });

    els.grid.querySelectorAll(".btn-flip-back").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        btn.closest(".flip-card").classList.remove("is-flipped");
        playFlipSound();
      });
    });

    els.grid.querySelectorAll(".btn-qr-card").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openQrModal({ title: btn.dataset.name, desc: btn.dataset.desc, url: btn.dataset.url });
      });
    });
  }

  function bindEvents() {
    if (els.catGrid) {
      els.catGrid.addEventListener("click", (e) => {
        const tile = e.target.closest(".cat-tile");
        if (!tile) return;
        state.activeGroup = tile.dataset.group;
        renderCategories();
        renderShelf();
        playFlipSound();
      });
    }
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
