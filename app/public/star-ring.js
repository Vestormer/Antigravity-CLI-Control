(() => {
  "use strict";

  const HOLD_AUDIO_DELAY_MS = 180;
  const MAX_HOLD_MS = 10000;
  const BASE_ROT = 240;
  const MAX_HOLD_SCALE = 20;
  const MAX_BURST_SCALE = 30;
  const MAX_AUDIO_GAIN = 0.5;
  const MAX_WALL_GAIN = 0.42;
  const WALL_STANDBY_MS = 320;
  const WALL_SAW_DELAY_MS = 1000;
  const MAX_HUB_TARGETS = 85;
  const LOOP_START_SEC = 10.0;

  let audioCtx = null;
  let chargeBuf = null;
  let releaseBuf = null;
  let wallBuf = null;
  let loadPromise = null;

  async function fetchAudioBuf(url, ctx) {
    const res = await fetch(url);
    const arr = await res.arrayBuffer();
    return ctx.decodeAudioData(arr);
  }

  function ensureAudioReady() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (!audioCtx) return;
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    if (chargeBuf && releaseBuf && wallBuf) return;
    if (!loadPromise) {
      loadPromise = Promise.all([
        fetchAudioBuf("/sfx-charge.mp3", audioCtx).catch(() => null),
        fetchAudioBuf("/sfx-release.mp3", audioCtx).catch(() => null),
        fetchAudioBuf("/sfx-wall.ogg", audioCtx).catch(() => null)
      ]).then(([c, r, w]) => {
        if (c) chargeBuf = c;
        if (r) releaseBuf = r;
        if (w) wallBuf = w;
      }).catch(() => {});
    }
  }

  function createHoldAudio() {
    ensureAudioReady();
    if (!audioCtx) return null;
    const ctx = audioCtx;
    const gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(0.0001, ctx.currentTime);
    gainNode.connect(ctx.destination);
    let source = null;
    let wallSrc = null, wallFilter = null, wallPanner = null, wallGain = null;
    let wallActive = false, wallOffSince = 0, lastImpactAt = 0, curWallLevel = 0;
    let stopped = false;
    let lastNorm = 0;

    function stopWallNode(fadeSec = 0.08) {
      const src = wallSrc, g = wallGain;
      wallSrc = wallFilter = wallPanner = wallGain = null;
      wallActive = false; wallOffSince = 0; curWallLevel = 0;
      if (!src || !g) return;
      const now = ctx.currentTime;
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value || 0.0001), now);
      g.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      try { src.stop(now + fadeSec + 0.02); } catch {}
    }

    function ensureWallNode(now) {
      wallSrc = ctx.createBufferSource();
      wallSrc.buffer = wallBuf;
      wallSrc.loop = true;
      wallFilter = ctx.createBiquadFilter();
      wallFilter.type = "lowpass";
      wallFilter.frequency.setValueAtTime(2200, now);
      wallFilter.Q.setValueAtTime(0.7, now);
      wallPanner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      wallGain = ctx.createGain();
      wallGain.gain.setValueAtTime(0.0001, now);
      wallSrc.connect(wallFilter);
      if (wallPanner) {
        wallFilter.connect(wallPanner);
        wallPanner.connect(wallGain);
      } else {
        wallFilter.connect(wallGain);
      }
      wallGain.connect(ctx.destination);
      const offset = Math.random() * Math.max(0.01, wallBuf.duration - 0.05);
      wallSrc.start(now, offset);
    }

    return {
      started: false,
      update(norm, heldMs) {
        if (stopped) return;
        lastNorm = Math.max(0, Math.min(1, norm || 0));
        if (!this.started && heldMs >= HOLD_AUDIO_DELAY_MS && chargeBuf) {
          this.started = true;
          source = ctx.createBufferSource();
          source.buffer = chargeBuf;
          source.loop = true;
          source.loopStart = Math.min(LOOP_START_SEC, Math.max(0, chargeBuf.duration - 2.5));
          source.loopEnd = Math.max(source.loopStart + 0.5, chargeBuf.duration - 0.12);
          source.connect(gainNode);
          source.start(0);
        }
        if (!this.started) return;
        const ramp = Math.max(0, Math.min(1, (norm - 0.018) / 0.982));
        const duck = 1 - 0.15 * curWallLevel;
        gainNode.gain.setTargetAtTime(Math.max(0.0001, MAX_AUDIO_GAIN * Math.pow(ramp, 1.38) * duck), ctx.currentTime, 0.05);
      },
      updateWall(wall, rotVel, heldMs, fxW) {
        if (stopped || !wallBuf) return;
        const hit = Boolean(wall?.hitAny) && heldMs >= WALL_SAW_DELAY_MS;
        const now = ctx.currentTime, nowMs = performance.now();
        if (hit) {
          wallOffSince = 0;
          if (!wallSrc) ensureWallNode(now);
          const speedRatio = Math.min(1, Math.max(0, (rotVel - BASE_ROT) / (BASE_ROT * 9)));
          const pressure = Math.min(1, Math.max(0, (wall.overshoot || 0) / 90));
          const cornerMul = wall.isCorner ? 1.2 : 1;
          const rate = 0.86 + 0.38 * Math.pow(speedRatio, 0.8) + 0.05 * pressure;
          const cutoff = Math.min(13500, 1600 + 7900 * Math.pow(speedRatio, 0.9) + 1800 * pressure + (wall.isCorner ? 900 : 0));
          const targetGain = Math.min(MAX_WALL_GAIN, MAX_WALL_GAIN * (0.28 + 0.72 * Math.pow(speedRatio, 0.75)) * (1 + 0.18 * pressure) * cornerMul);
          const pan = wall.hitL && !wall.hitR ? -0.78 : wall.hitR && !wall.hitL ? 0.78 : Math.max(-0.65, Math.min(0.65, ((wall.x / Math.max(1, fxW)) * 2 - 1) * 0.65));
          wallSrc.playbackRate.setTargetAtTime(rate, now, 0.025);
          wallFilter.frequency.setTargetAtTime(cutoff, now, 0.025);
          wallPanner?.pan.setTargetAtTime(pan, now, 0.03);
          if (!wallActive && nowMs - lastImpactAt >= 90) {
            lastImpactAt = nowMs;
            wallGain.gain.cancelScheduledValues(now);
            wallGain.gain.setValueAtTime(Math.max(0.0001, wallGain.gain.value || 0.0001), now);
            wallGain.gain.linearRampToValueAtTime(Math.min(MAX_WALL_GAIN * 1.18, targetGain * 1.28), now + 0.022);
            wallGain.gain.setTargetAtTime(targetGain, now + 0.024, 0.035);
          } else {
            wallGain.gain.setTargetAtTime(targetGain, now, 0.025);
          }
          wallActive = true;
          curWallLevel = targetGain / MAX_WALL_GAIN;
        } else if (wallActive) {
          wallActive = false;
          wallOffSince = nowMs;
          curWallLevel = 0;
          if (wallGain) {
            wallGain.gain.cancelScheduledValues(now);
            wallGain.gain.setValueAtTime(Math.max(0.0001, wallGain.gain.value || 0.0001), now);
            wallGain.gain.setTargetAtTime(0.0001, now, 0.032);
          }
        } else if (wallSrc && wallOffSince && nowMs - wallOffSince >= WALL_STANDBY_MS) {
          stopWallNode(0.04);
        }
      },
      release() {
        if (stopped) return;
        stopped = true;
        stopWallNode(0.09);
        const now = ctx.currentTime;
        const curGain = Math.max(0.0001, gainNode.gain.value || 0.0001);
        gainNode.gain.cancelScheduledValues(now);
        gainNode.gain.setValueAtTime(curGain, now);
        gainNode.gain.linearRampToValueAtTime(0.0001, now + 0.08);
        if (source) { try { source.stop(now + 0.09); } catch {} }
        if (this.started && releaseBuf && curGain > 0.012) {
          const power = Math.max(0, Math.min(1, lastNorm));
          const relSrc = ctx.createBufferSource();
          const relFilter = ctx.createBiquadFilter();
          const relGain = ctx.createGain();
          const playGain = Math.min(MAX_AUDIO_GAIN * 0.85, Math.max(0.015, curGain * (0.72 + 0.28 * power)));
          relSrc.buffer = releaseBuf;
          relSrc.playbackRate.setValueAtTime(0.88 + 0.14 * Math.pow(power, 0.85), now);
          relFilter.type = "lowpass";
          relFilter.frequency.setValueAtTime(1450 + 3950 * Math.pow(power, 1.15), now);
          relFilter.Q.setValueAtTime(0.65, now);
          relGain.gain.setValueAtTime(0.0001, now);
          relGain.gain.linearRampToValueAtTime(playGain, now + 0.012);
          relGain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.25, releaseBuf.duration));
          relSrc.connect(relFilter);
          relFilter.connect(relGain);
          relGain.connect(ctx.destination);
          relSrc.start(now);
        }
      }
    };
  }

  document.addEventListener("DOMContentLoaded", () => {
    const fxCanvas = document.getElementById("star-fx-canvas");
    const fxCtx = fxCanvas?.getContext("2d") || null;
    let fxW = window.innerWidth, fxH = window.innerHeight;
    const wallSparks = [];
    const stormStreaks = [];
    const stormTargets = new Set();
    const cachedVortexTargets = [];
    let activeHubDoc = null;
    let fxLastStepTs = 0;

    function resizeFxCanvas() {
      if (!fxCanvas || !fxCtx) return;
      const dpr = 1;
      fxW = window.innerWidth; fxH = window.innerHeight;
      fxCanvas.width = Math.round(fxW * dpr);
      fxCanvas.height = Math.round(fxH * dpr);
      fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cachedVortexTargets.length = 0;
    }
    resizeFxCanvas();
    window.addEventListener("resize", resizeFxCanvas);

    window.__STAR_VORTEX__ = { active: false, x: 0, y: 0, storm: 0, rotVel: 0 };

    const active = new Set();
    let held = null, rafId = 0, lastStepAt = performance.now(), wasFxCanvasDirty = false;
    const isStarRingOn = () => !document.body.classList.contains("is-gfx-modal-open") && (window.__CYBER_GFX__ ? window.__CYBER_GFX__.starRing !== false : document.body.getAttribute("data-gfx-star-ring") !== "off");

    function clampToWall(rawX, rawY, scale) {
      const pad = Math.min(Math.min(fxW, fxH) * 0.36, 10 + scale * 10.8);
      const minX = pad, maxX = Math.max(pad, fxW - pad);
      const minY = pad, maxY = Math.max(pad, fxH - pad);
      const hitL = rawX <= minX + 1, hitR = rawX >= maxX - 1;
      const hitT = rawY <= minY + 1, hitB = rawY >= maxY - 1;
      const overshoot = Math.max(0, minX - rawX, rawX - maxX, minY - rawY, rawY - maxY);
      return { x: Math.max(minX, Math.min(maxX, rawX)), y: Math.max(minY, Math.min(maxY, rawY)), pad, hitL, hitR, hitT, hitB, hitAny: hitL || hitR || hitT || hitB, isCorner: (hitL || hitR) && (hitT || hitB), overshoot };
    }

    function spawnWallFrictionSparks(info, rotVel) {
      const speedRatio = Math.min(1, Math.max(0, (rotVel - BASE_ROT) / (BASE_ROT * 9)));
      const count = 3 + Math.floor(Math.pow(speedRatio, 0.75) * 9);
      const spread = Math.max(12, info.pad * 0.52);
      const cols = ["#ffffff", "#fef08a", "#fbbf24", "#f97316", "#7dd3fc", "#c084fc"];
      for (let i = 0; i < count; i++) {
        let sx = info.x, sy = info.y, vx = 0, vy = 0;
        const t = (240 + Math.random() * 520) * (0.45 + speedRatio * 1.15);
        const b = (130 + Math.random() * 340) * (0.5 + speedRatio * 0.85);
        if (info.hitL) { sx = 2; sy = info.y + (Math.random() - 0.5) * spread; vx = b; vy = t * (Math.random() < 0.82 ? -1 : 1); }
        else if (info.hitR) { sx = fxW - 2; sy = info.y + (Math.random() - 0.5) * spread; vx = -b; vy = t * (Math.random() < 0.82 ? 1 : -1); }
        if (info.hitT) { sy = 2; sx = info.x + (Math.random() - 0.5) * spread; vy = b; vx = t * (Math.random() < 0.82 ? 1 : -1); }
        else if (info.hitB) { sy = fxH - 2; sx = info.x + (Math.random() - 0.5) * spread; vy = -b; vx = t * (Math.random() < 0.82 ? -1 : 1); }
        wallSparks.push({ x: sx, y: sy, ox: sx, oy: sy, vx, vy, life: 0.24 + Math.random() * (0.34 + speedRatio * 0.26), maxLife: 0.84, size: 1.6 + Math.random() * (2.2 + speedRatio * 1.4), color: cols[Math.floor(Math.random() * cols.length)] });
      }
      if (wallSparks.length > 150) wallSparks.splice(0, wallSparks.length - 150);
    }

    function ensureHubVortexStyle(hubDoc) {
      if (!hubDoc || !hubDoc.head || hubDoc.getElementById("acy-hub-vortex-css")) return;
      const st = hubDoc.createElement("style");
      st.id = "acy-hub-vortex-css";
      st.textContent = "body.is-vortex-active{overflow:hidden!important}body.is-vortex-active *{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;user-select:none!important;-webkit-user-select:none!important}.is-vortex-pulled{animation:none!important;transition:none!important;will-change:transform}.vortex-recover{transition:transform 0.54s cubic-bezier(0.22,1,0.36,1)!important}";
      hubDoc.head.appendChild(st);
    }

    function collectHubVortexTargets() {
      const hubPane = document.getElementById("hub-host-pane");
      const hubFrame = document.getElementById("hub-iframe");
      if (!hubPane || hubPane.classList.contains("hidden") || !hubFrame) return false;
      try {
        const hubDoc = hubFrame.contentDocument;
        if (!hubDoc || !hubDoc.body) return false;
        const fRect = hubFrame.getBoundingClientRect();
        if (!fRect.width || !fRect.height) return false;
        ensureHubVortexStyle(hubDoc);
        hubDoc.body.classList.add("is-vortex-active");
        try { hubDoc.defaultView?.getSelection?.()?.removeAllRanges?.(); } catch {}
        activeHubDoc = hubDoc;
        const kept = [];
        const addEl = (el, pull, maxHFrac = 0.56) => {
          if (kept.length >= MAX_HUB_TARGETS || !el || !el.getBoundingClientRect) return;
          if (/^(HTML|BODY|MAIN|ASIDE|NAV|HEADER|FOOTER)$/.test(el.tagName)) return;
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height || r.bottom < 0 || r.top > fRect.height) return;
          if (r.width > fRect.width * 0.86 || r.height > fRect.height * maxHFrac) return;
          if (kept.some((k) => k === el || k.contains(el) || el.contains(k))) return;
          kept.push(el);
          cachedVortexTargets.push({
            el,
            ox: fRect.left + r.left + r.width * 0.5,
            oy: fRect.top + r.top + r.height * 0.5,
            maxPull: pull
          });
        };

        for (const el of hubDoc.querySelectorAll("form")) addEl(el, 56);
        for (const inp of hubDoc.querySelectorAll("textarea, [contenteditable='true']")) {
          let box = inp, cur = inp.parentElement;
          for (let d = 0; d < 6 && cur && cur !== hubDoc.body; d++, cur = cur.parentElement) {
            const cr = cur.getBoundingClientRect();
            if (cr.width > fRect.width * 0.84 || cr.height > 260) break;
            if (cr.height >= 48) box = cur;
          }
          addEl(box, 56);
        }
        for (const el of hubDoc.querySelectorAll(".agy-user-bubble")) addEl(el, 62);
        for (const el of hubDoc.querySelectorAll("h1, h2, h3, h4, h5, h6")) addEl(el, 66);
        for (const el of hubDoc.querySelectorAll("li")) addEl(el, 64);
        for (const el of hubDoc.querySelectorAll("p")) addEl(el, 64);
        for (const el of hubDoc.querySelectorAll("pre, blockquote, table, hr")) addEl(el, 52, 0.65);
        for (const el of hubDoc.querySelectorAll("[role='listitem'], button, a, [role='button'], [role='tab'], [tabindex]:not([tabindex='-1'])")) addEl(el, 52);
        for (const el of hubDoc.querySelectorAll("svg")) {
          const r = el.getBoundingClientRect();
          if (r.width >= 20 && r.height >= 20 && r.height <= 110) addEl(el, 60);
        }
        for (const el of hubDoc.querySelectorAll("span, div")) {
          if (kept.length >= MAX_HUB_TARGETS) break;
          if (el.childElementCount > 0) continue;
          const txt = (el.textContent || "").trim();
          if (txt.length < 2 || txt.length > 64) continue;
          const r = el.getBoundingClientRect();
          if (r.width < 24 || r.width > 380 || r.height < 12 || r.height > 44) continue;
          addEl(el, 50);
        }
        return kept.length > 0;
      } catch {
        return false;
      }
    }

    function applyVortexPull(vx, vy, storm, now) {
      if (!cachedVortexTargets.length) {
        document.body.classList.add("is-vortex-active");
        const onCli = document.body.classList.contains("spirit-cli-active");
        let hasInnerHub = false;
        if (!onCli) hasInnerHub = collectHubVortexTargets();
        const selectors = onCli
          ? ".shell-tab, #btn-minimize-tray, #btn-restart-tunnel, #btn-shutdown, #tunnel-badge, #auto-link-heading, .section-kicker, #btn-copy-auto, #btn-open-tunnel-cfg, #btn-rotate-auto, .link-box, #tunnel-mode-pill, #wings-svg, #stage .model-card, .core-title, #accountLabel, .mini-ring-pill, #ringContainer, #statusChip, .col-heading, #accountsTitle, #accountsCount, #addAccountBtn, #accounts-section .account-card, #cli-sessions-card .card-header, .cli-stat-pill, .cli-sessions-toolbar, .cli-session-row, [aria-labelledby='logs-heading'] .card-header, .log-row, .app-footer"
          : (hasInnerHub
            ? ".shell-tab, #btn-minimize-tray, #btn-restart-tunnel, #btn-shutdown, #tunnel-badge, #btn-plugin-reload, #plugin-host-pane"
            : ".shell-tab, #btn-minimize-tray, #btn-restart-tunnel, #btn-shutdown, #tunnel-badge, #btn-plugin-reload, #hub-host-pane, #plugin-host-pane");
        for (const el of document.querySelectorAll(selectors)) {
          const rect = el.getBoundingClientRect();
          if (!rect.width && !rect.height) continue;
          cachedVortexTargets.push({ el, ox: rect.left + rect.width * 0.5, oy: rect.top + rect.height * 0.5, maxPull: el.matches(".account-card, .model-card, #ringContainer, .cli-stat-pill, .cli-session-row, .log-row") ? 64 : 44 });
        }
        for (const item of cachedVortexTargets) {
          item.el.classList.remove("vortex-recover");
          item.el.classList.add("is-vortex-pulled");
          stormTargets.add(item.el);
        }
      }
      for (const item of cachedVortexTargets) {
        const dx = vx - item.ox, dy = vy - item.oy, dist = Math.hypot(dx, dy) || 1;
        const prox = Math.pow(Math.max(0.05, 1 - dist / 980), 1.65);
        const pull = item.maxPull * storm * prox;
        const swirl = storm * 14 * prox * Math.sin(now * 0.011 + item.ox * 0.02);
        const nx = dx / dist, ny = dy / dist, tx = -ny, ty = nx;
        const px = nx * pull + tx * swirl, py = ny * pull + ty * swirl;
        const tilt = ((tx * nx > 0 ? 1 : -1) * storm * 4.2 * prox).toFixed(2);
        item.el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) rotate(${tilt}deg)`;
      }
    }

    function releaseVortexTargets() {
      document.body.classList.remove("is-vortex-active");
      if (activeHubDoc?.body) activeHubDoc.body.classList.remove("is-vortex-active");
      activeHubDoc = null;
      window.__STAR_VORTEX__ = { active: false, x: 0, y: 0, storm: 0, rotVel: 0 };
      cachedVortexTargets.length = 0;
      for (const el of stormTargets) {
        el.classList.remove("is-vortex-pulled");
        el.classList.add("vortex-recover");
        el.style.transform = "";
        setTimeout(() => el.classList.remove("vortex-recover"), 560);
      }
      stormTargets.clear();
    }

    function step(now) {
      if (document.hidden) { rafId = 0; return; }
      if (!isStarRingOn()) { abortStarRing(); return; }
      if (now - fxLastStepTs < 15.8) { rafId = requestAnimationFrame(step); return; }
      fxLastStepTs = now;
      const frameDt = Math.min(0.05, Math.max(0.001, (now - lastStepAt) / 1000));
      lastStepAt = now;
      let any = false;

      for (const r of active) {
        const dt = Math.min(0.05, Math.max(0.001, (now - r.lastTs) / 1000));
        r.lastTs = now;
        if (r.holding) {
          const heldMs = now - r.downTs;
          if (!r.captured && heldMs >= 160 && r.pointerId !== undefined) {
            r.captured = true;
            try { document.body.setPointerCapture?.(r.pointerId); } catch {}
          }
          const p = Math.min(1, heldMs / MAX_HOLD_MS);
          r.scale = 1 + (MAX_HOLD_SCALE - 1) * (1 - Math.pow(1 - p, 1.35));
          r.rotVel = BASE_ROT * (1 + 9 * p);
          r.angle += r.rotVel * dt;
          r.opacity = Math.min(0.95, 0.25 + (p < 0.1 ? p * 7.0 : 0.70));
          const wall = clampToWall(r.rawX, r.rawY, r.scale);
          r.x = wall.x; r.y = wall.y;
          if (wall.hitAny && heldMs >= WALL_SAW_DELAY_MS) spawnWallFrictionSparks(wall, r.rotVel);
          r.audio?.updateWall?.(wall, r.rotVel, heldMs, fxW);
          const storm = p <= 0.22 ? 0 : Math.min(1, (p - 0.22) / 0.78);
          window.__STAR_VORTEX__ = { active: true, x: r.x, y: r.y, storm, rotVel: r.rotVel };
          if (storm > 0.02) {
            applyVortexPull(r.x, r.y, storm, now);
            window.SpiritWingsAPI?.wake?.();
            window.ControlPanelAPI?.wake?.();
            for (let k = 0; k < 1 + Math.floor(storm * 2); k++) {
              if (stormStreaks.length >= 64) break;
              const ang = Math.random() * Math.PI * 2, dist = 120 + Math.random() * (220 + storm * 280);
              stormStreaks.push({ x: r.x + Math.cos(ang) * dist, y: r.y + Math.sin(ang) * dist, life: 0.35 + Math.random() * 0.3, maxLife: 0.65, color: Math.random() < 0.5 ? "#7dd3fc" : "#c084fc" });
            }
          }
          r.audio?.update(p, heldMs);
        } else {
          const rel = Math.min(1, (now - r.releaseTs) / r.releaseDur), ease = 1 - Math.pow(1 - rel, 2.2);
          r.scale = r.startScale + (r.targetScale - r.startScale) * ease;
          r.rotVel = r.startRotVel * Math.max(0.18, 1 - ease * 0.75);
          r.angle += r.rotVel * dt;
          r.opacity = r.startOpacity * Math.pow(1 - rel, 1.45);
          if (rel >= 1) { r.el.remove(); active.delete(r); continue; }
        }
        r.el.style.transform = `translate3d(${r.x}px, ${r.y}px, 0) translate3d(-50%, -50%, 0) scale(${r.scale.toFixed(3)}) rotate(${r.angle.toFixed(1)}deg)`;
        r.el.style.opacity = r.opacity.toFixed(3);
        any = true;
      }

      if (fxCtx && (wasFxCanvasDirty || stormStreaks.length || wallSparks.length)) {
        fxCtx.clearRect(0, 0, fxW, fxH);
        if (stormStreaks.length || wallSparks.length) {
          fxCtx.save();
          fxCtx.globalCompositeOperation = "lighter";
          fxCtx.lineCap = "round";
          for (let i = stormStreaks.length - 1; i >= 0; i--) {
            const s = stormStreaks[i];
            s.life -= frameDt;
            const tx = held ? held.x : s.x, ty = held ? held.y : s.y;
            const dx = tx - s.x, dy = ty - s.y, dist = Math.hypot(dx, dy) || 1;
            if (s.life <= 0 || dist < 14) { stormStreaks.splice(i, 1); continue; }
            const nx = dx / dist, ny = dy / dist, ox = s.x, oy = s.y;
            s.x += (nx * 520 - ny * 260) * frameDt; s.y += (ny * 520 + nx * 260) * frameDt;
            fxCtx.strokeStyle = s.color; fxCtx.globalAlpha = Math.max(0, s.life / s.maxLife) * 0.65; fxCtx.lineWidth = 1.6;
            fxCtx.beginPath(); fxCtx.moveTo(ox, oy); fxCtx.lineTo(s.x, s.y); fxCtx.stroke();
            any = true;
          }
          for (let i = wallSparks.length - 1; i >= 0; i--) {
            const sp = wallSparks[i];
            sp.life -= frameDt;
            if (sp.life <= 0) { wallSparks.splice(i, 1); continue; }
            sp.ox = sp.x; sp.oy = sp.y; sp.x += sp.vx * frameDt; sp.y += sp.vy * frameDt; sp.vy += 320 * frameDt; sp.vx *= 0.97;
            const a = Math.max(0, sp.life / sp.maxLife), cw = Math.max(1, sp.size * (0.45 + 0.55 * a));
            fxCtx.strokeStyle = sp.color; fxCtx.globalAlpha = a * 0.36; fxCtx.lineWidth = cw * 2.8;
            fxCtx.beginPath(); fxCtx.moveTo(sp.ox, sp.oy); fxCtx.lineTo(sp.x, sp.y); fxCtx.stroke();
            fxCtx.globalAlpha = a * 0.95; fxCtx.lineWidth = cw;
            fxCtx.beginPath(); fxCtx.moveTo(sp.ox, sp.oy); fxCtx.lineTo(sp.x, sp.y); fxCtx.stroke();
            fxCtx.fillStyle = "#ffffff"; fxCtx.beginPath(); fxCtx.arc(sp.x, sp.y, sp.size * 0.58 * a, 0, Math.PI * 2); fxCtx.fill();
            any = true;
          }
          fxCtx.restore();
        }
        wasFxCanvasDirty = stormStreaks.length > 0 || wallSparks.length > 0;
      }
      rafId = any ? requestAnimationFrame(step) : 0;
    }

    function abortStarRing() {
      if (held?.captured && held.pointerId !== undefined) { try { document.body.releasePointerCapture?.(held.pointerId); } catch {} }
      held = null;
      for (const r of active) { r.audio?.release?.(); r.el?.remove?.(); }
      active.clear();
      releaseVortexTargets();
      stormStreaks.length = 0;
      wallSparks.length = 0;
      if (fxCtx) { fxCtx.clearRect(0, 0, fxW, fxH); wasFxCanvasDirty = false; }
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    }

    function releaseHeld() {
      if (!held) return;
      const r = held; held = null;
      if (r.captured && r.pointerId !== undefined) { try { document.body.releasePointerCapture?.(r.pointerId); } catch {} }
      releaseVortexTargets();
      const relPower = Math.min(1, (performance.now() - r.downTs) / MAX_HOLD_MS);
      if (relPower >= 0.22) {
        const cols = ["#ffffff", "#7dd3fc", "#c084fc", "#fbbf24"];
        for (let i = 0; i < 10 + Math.floor(relPower * 16); i++) {
          const ang = Math.random() * Math.PI * 2, spd = 140 + Math.random() * (240 + relPower * 220);
          wallSparks.push({ x: r.x, y: r.y, ox: r.x, oy: r.y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 0.32 + Math.random() * 0.28, maxLife: 0.6, size: 1.5 + Math.random() * 2, color: cols[i % cols.length] });
        }
      }
      r.audio?.release();
      r.holding = false; r.releaseTs = performance.now(); r.startScale = r.scale;
      r.targetScale = Math.min(MAX_BURST_SCALE, Math.max(r.scale * 1.45, 2.8));
      r.startRotVel = Math.max(BASE_ROT, r.rotVel); r.startOpacity = Math.max(0.7, r.opacity);
      r.releaseDur = Math.min(820, 500 + r.scale * 14);
      if (!rafId) rafId = requestAnimationFrame(step);
    }

    function startHold(x, y, pointerId) {
      if (!isStarRingOn()) return;
      if (held) releaseHeld();
      const el = document.createElement("div"); el.className = "fx-star-burst"; document.body.appendChild(el);
      const now = performance.now();
      const r = { el, pointerId, captured: false, rawX: x, rawY: y, x, y, downTs: now, lastTs: now, holding: true, scale: 1, angle: 0, rotVel: BASE_ROT, opacity: 0.25, audio: createHoldAudio() };
      held = r; active.add(r);
      if (!rafId) rafId = requestAnimationFrame(step);
    }

    function moveHold(x, y, buttons) {
      if (!held) return;
      if (buttons !== undefined && (buttons & 1) === 0) { releaseHeld(); return; }
      held.rawX = x; held.rawY = y;
    }

    document.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.pointerType === "touch") return;
      startHold(e.clientX, e.clientY, e.pointerId);
    }, { passive: true });
    document.addEventListener("pointermove", (e) => moveHold(e.clientX, e.clientY, e.buttons), { passive: true });
    document.addEventListener("pointerup", releaseHeld, { passive: true });
    document.addEventListener("pointercancel", releaseHeld, { passive: true });
    window.addEventListener("blur", () => { if (held && !held.captured) releaseHeld(); });

    // Chuyển tiếp sự kiện chuột từ các iframe cùng nguồn (Antigravity CLI Chat) để bấm/giữ StarRing hoạt động bình thường
    const boundDocs = new WeakSet();
    function bindIframeDoc(frame) {
      try {
        const doc = frame?.contentDocument;
        if (!doc || boundDocs.has(doc)) return;
        boundDocs.add(doc);
        const mapXY = (ev) => {
          const rect = frame.getBoundingClientRect();
          return { x: rect.left + ev.clientX, y: rect.top + ev.clientY };
        };
        doc.addEventListener("pointerdown", (ev) => {
          if (ev.button !== 0 || ev.pointerType === "touch") return;
          const p = mapXY(ev); startHold(p.x, p.y, undefined);
        }, { passive: true });
        doc.addEventListener("pointermove", (ev) => {
          if (!held) return;
          const p = mapXY(ev); moveHold(p.x, p.y, ev.buttons);
        }, { passive: true });
        doc.addEventListener("pointerup", releaseHeld, { passive: true });
        doc.addEventListener("pointercancel", releaseHeld, { passive: true });
        doc.querySelectorAll("iframe").forEach((nested) => bindIframeDoc(nested));
      } catch {}
    }

    const hubFrame = document.getElementById("hub-iframe");
    if (hubFrame) {
      hubFrame.addEventListener("load", () => bindIframeDoc(hubFrame));
      if (hubFrame.contentDocument?.readyState === "complete") bindIframeDoc(hubFrame);
    }
    const pluginFrames = document.getElementById("plugin-frames");
    if (pluginFrames) {
      new MutationObserver(() => {
        pluginFrames.querySelectorAll("iframe").forEach((f) => {
          if (!f.dataset.srBound) { f.dataset.srBound = "1"; f.addEventListener("load", () => bindIframeDoc(f)); bindIframeDoc(f); }
        });
      }).observe(pluginFrames, { childList: true, subtree: true });
    }
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && !rafId && isStarRingOn() && (active.size > 0 || stormStreaks.length > 0 || wallSparks.length > 0)) {
        fxLastStepTs = lastStepAt = performance.now();
        rafId = requestAnimationFrame(step);
      }
    });
    window.addEventListener("cyber-gfx-change", () => { if (!isStarRingOn()) abortStarRing(); });
    window.addEventListener("cyber-modal-pause", abortStarRing);
  });
})();
