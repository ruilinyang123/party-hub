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
})();
