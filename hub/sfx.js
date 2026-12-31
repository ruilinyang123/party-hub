/* Party Hub v2.0 — 统一物理触感音效 + 防长按菜单工具 + 筹码飞入动效 */
(() => {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null;

  function ensure() {
    if (!ctx && AC) ctx = new AC();
    if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(f1, f2, dur = 0.07, type = "triangle", vol = 0.15) {
    try {
      const c = ensure();
      if (!c) return;
      const o = c.createOscillator();
      const g = c.createGain();
      const t = c.currentTime;
      o.type = type;
      o.frequency.setValueAtTime(f1, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g);
      g.connect(c.destination);
      o.start(t);
      o.stop(t + dur + 0.01);
    } catch {}
  }

  const SFX = {
    tap: () => tone(320, 140, 0.055, "triangle", 0.14),
    pop: () => tone(420, 760, 0.085, "sine", 0.14),
    slam: () => tone(190, 62, 0.14, "square", 0.12),
    chip: () => {
      tone(820, 420, 0.045, "triangle", 0.14);
      setTimeout(() => tone(1180, 680, 0.04, "sine", 0.09), 35);
    },
    bomb: () => {
      tone(180, 35, 0.36, "sawtooth", 0.22);
      try {
        const c = ensure(); if (!c) return;
        const buf = c.createBuffer(1, Math.floor(c.sampleRate * 0.4), c.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
        const s = c.createBufferSource(), g = c.createGain();
        s.buffer = buf; g.gain.value = 0.24; s.connect(g); g.connect(c.destination); s.start();
      } catch {}
    },
    rose: () => {
      [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, f * 1.04, 0.16, "sine", 0.11), i * 55));
    },
    beam: () => {
      tone(220, 880, 0.26, "sawtooth", 0.14);
      setTimeout(() => tone(880, 140, 0.42, "square", 0.14), 220);
    },
    splat: () => tone(260, 65, 0.15, "sawtooth", 0.18),
    cheers: () => {
      tone(1400, 1200, 0.24, "sine", 0.14);
      setTimeout(() => tone(1760, 1500, 0.26, "sine", 0.12), 50);
    },
    /* 全屏技能叠层特效（狼爪/毒药/解药/验牌/守护/刺杀） */
    skillFX(type, label) {
      document.getElementById("arc-skill-overlay")?.remove();
      const ov = document.createElement("div");
      ov.id = "arc-skill-overlay";
      ov.className = `arc-skill-ov fx-${type}`;
      if (type === "claw") {
        SFX.bomb();
        if (navigator.vibrate) navigator.vibrate([90, 40, 150]);
        document.body.classList.add("arc-shake");
        setTimeout(() => document.body.classList.remove("arc-shake"), 420);
        ov.innerHTML = `
          <svg class="fx-claw-svg" viewBox="0 0 300 300">
            <path class="claw-line" d="M40 50 L240 250" />
            <path class="claw-line c2" d="M85 35 L265 215" />
            <path class="claw-line c3" d="M25 95 L205 275" />
          </svg>
          <div class="fx-caption">🐺 ${label || "暗夜狼爪已落下..."}</div>
        `;
      } else if (type === "poison") {
        tone(220, 90, 0.35, "sawtooth", 0.16);
        setTimeout(() => tone(140, 60, 0.3, "triangle", 0.14), 140);
        ov.innerHTML = `<div class="fx-orb poison">☠️</div><div class="fx-caption">☠️ ${label || "剧毒药水已泼出..."}</div>`;
      } else if (type === "heal") {
        SFX.rose();
        ov.innerHTML = `<div class="fx-orb heal">💊</div><div class="fx-caption">✨ ${label || "生命解药已生效！"}</div>`;
      } else if (type === "guard") {
        tone(440, 660, 0.18, "triangle", 0.15);
        ov.innerHTML = `<div class="fx-orb guard">🛡️</div><div class="fx-caption">🛡️ ${label || "圣盾守护已展开！"}</div>`;
      } else if (type === "seer") {
        SFX.beam();
        ov.innerHTML = `<div class="fx-orb seer">🔮</div><div class="fx-caption">🔮 ${label || "命运星盘洞察真相..."}</div>`;
      } else if (type === "assassinate") {
        SFX.bomb();
        if (navigator.vibrate) navigator.vibrate([80, 30, 180]);
        document.body.classList.add("arc-shake");
        setTimeout(() => document.body.classList.remove("arc-shake"), 440);
        ov.innerHTML = `
          <svg class="fx-claw-svg" viewBox="0 0 300 300">
            <circle cx="150" cy="150" r="88" fill="none" stroke="#FF4D5A" stroke-width="5" stroke-dasharray="14 10"/>
            <line class="claw-line" x1="30" y1="270" x2="270" y2="30" />
          </svg>
          <div class="fx-caption">🗡️ ${label || "刺客致命一击！"}</div>
        `;
      }
      document.body.appendChild(ov);
      setTimeout(() => {
        ov.classList.add("fade-out");
        setTimeout(() => ov.remove(), 260);
      }, 950);
    },
    flip: () => {
      try {
        const c = ensure();
        if (!c) return;
        const dur = 0.075;
        const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.sin((i / data.length) * Math.PI) * 0.2;
        }
        const src = c.createBufferSource();
        src.buffer = buf;
        const flt = c.createBiquadFilter();
        flt.type = "bandpass";
        flt.frequency.value = 1500;
        src.connect(flt);
        flt.connect(c.destination);
        src.start();
      } catch {}
    },
    /* 4 层彻底免疫手机长按弹系统图片菜单（支持按住掀开 + 轻点3秒自动盖回） */
    bindPeek(el, onShow, onHide) {
      if (!el) return;
      let lockedTimer = null;
      let downAt = 0;
      let isOpen = false;
      const open = () => {
        if (!isOpen) {
          isOpen = true;
          el.classList.add("is-peeking");
          SFX.pop();
          if (onShow) onShow();
        }
      };
      const close = () => {
        if (isOpen) {
          isOpen = false;
          el.classList.remove("is-peeking");
          if (onHide) onHide();
        }
      };
      el.addEventListener("contextmenu", (e) => e.preventDefault());
      el.addEventListener("dragstart", (e) => e.preventDefault());
      el.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false });
      el.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        clearTimeout(lockedTimer);
        downAt = Date.now();
        open();
      });
      const release = () => {
        const heldMs = Date.now() - downAt;
        if (heldMs < 210 && isOpen) {
          // 极短轻点：展开 3 秒自动盖回（兼容部分魔改浏览器，同时防偷窥）
          clearTimeout(lockedTimer);
          lockedTimer = setTimeout(close, 3000);
        } else {
          close();
        }
      };
      el.addEventListener("pointerup", release);
      el.addEventListener("pointercancel", close);
      el.addEventListener("pointerleave", () => {
        if (Date.now() - downAt >= 210) close();
      });
    },
    /* 实体筹码飞入底池动画 */
    flyChip(fromEl, toEl) {
      if (!fromEl || !toEl) return;
      const r1 = fromEl.getBoundingClientRect();
      const r2 = toEl.getBoundingClientRect();
      const c = document.createElement("div");
      c.className = "arc-fly-chip";
      c.textContent = "🪙";
      c.style.left = (r1.left + r1.width / 2 - 17) + "px";
      c.style.top = (r1.top + 2) + "px";
      document.body.appendChild(c);
      SFX.chip();
      requestAnimationFrame(() => {
        c.style.left = (r2.left + r2.width / 2 - 17) + "px";
        c.style.top = (r2.top + r2.height / 2 - 17) + "px";
        c.style.transform = "scale(0.55)";
        c.style.opacity = "0.18";
      });
      setTimeout(() => {
        c.remove();
        toEl.classList.add("arc-bump");
        setTimeout(() => toEl.classList.remove("arc-bump"), 170);
      }, 420);
    },
  };

  window.PartySFX = SFX;
  window.playPartyCardFlip = SFX.flip;
  window.getPartyDeviceId = function () {
    const KEY = "party-hub-device-id-v1";
    try {
      let id = localStorage.getItem(KEY);
      if (!id) {
        id = "dev_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 10);
        localStorage.setItem(KEY, id);
      }
      return id;
    } catch {
      return "dev_mem_" + Math.random().toString(36).slice(2, 10);
    }
  };
})();
