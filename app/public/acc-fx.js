    (() => {
      const t = (k, v, fb) => (window.__AGY_T__ ? window.__AGY_T__(k, v, fb) : (fb !== undefined ? fb : k));
      const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      let fxLevel = 'high'; // 'low' | 'medium' | 'high'
      const gfxOn = (k, attr) => window.__CYBER_GFX__ ? window.__CYBER_GFX__[k] !== false : document.body.getAttribute(attr) !== 'off';
      let lastParticlesOn = gfxOn('particles', 'data-gfx-particles');

      // 6 bảng màu ngọc tuyển chọn (không trùng lặp giữa các thẻ)
      const GEM_PALETTES = [
        { id: 'amber',    nameKey: 'cyber.crystal_amber',       main: '#fbbf24', deep: '#f59e0b', soft: '#ffedd5', glow: 'rgba(251, 191, 36, 0.35)' },
        { id: 'emerald',  nameKey: 'cyber.crystal_emerald',   main: '#34d399', deep: '#059669', soft: '#d1fae5', glow: 'rgba(52, 211, 153, 0.32)' },
        { id: 'aqua',     nameKey: 'cyber.crystal_aqua',      main: '#45e8fc', deep: '#0ea5c6', soft: '#cffafe', glow: 'rgba(69, 232, 252, 0.34)' },
        { id: 'amethyst', nameKey: 'cyber.crystal_amethyst',  main: '#c084fc', deep: '#7c3aed', soft: '#f3e8ff', glow: 'rgba(192, 132, 252, 0.34)' },
        { id: 'ruby',     nameKey: 'cyber.crystal_ruby',      main: '#fb7185', deep: '#e11d48', soft: '#ffe4e6', glow: 'rgba(251, 113, 133, 0.34)' },
        { id: 'sapphire', nameKey: 'cyber.crystal_sapphire',       main: '#818cf8', deep: '#4f46e5', soft: '#e0e7ff', glow: 'rgba(129, 140, 248, 0.34)' }
      ];

      function getGemById(id) {
        return GEM_PALETTES.find((g) => g.id === id) || GEM_PALETTES[0];
      }

      function pickUnusedGem(usedIds) {
        const available = GEM_PALETTES.filter((g) => !usedIds.has(g.id));
        const pool = available.length > 0 ? available : GEM_PALETTES;
        return pool[Math.floor(Math.random() * pool.length)];
      }

      function randomizeGemPalettes() {
        const used = new Set();
        accounts.forEach((acc) => {
          const picked = pickUnusedGem(used);
          used.add(picked.id);
          acc.gem = picked;
        });
        renderAccounts();
      }

      // Dữ liệu thực do app.js truyền qua ControlPanelAPI.setAccounts(...)
      let accounts = [];
      let activeId = null;
      let panelOpts = { switchState: 'idle', tunnelUrl: null, openLinks: null, revealedIds: null, formatEmail: null };
      let actionHandlers = {};
      const gemAssignments = new Map();

      function resolveGemForAccount(acc) {
        if (acc.gem && acc.gem.main) {
          gemAssignments.set(acc.id, acc.gem);
          return acc.gem;
        }
        const cached = gemAssignments.get(acc.id);
        if (cached) return cached;
        const used = new Set(Array.from(gemAssignments.values()).map((g) => g.id));
        const picked = pickUnusedGem(used);
        gemAssignments.set(acc.id, picked);
        return picked;
      }

      const transferCanvas = document.getElementById('transfer-canvas');
      const tCtx = transferCanvas.getContext('2d');
      const accountsGrid = document.getElementById('accountsGrid');
      const accountsCount = document.getElementById('accountsCount');
      const toastStack = document.getElementById('afToastStack');

      function escapeHtml(s) {
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      }

      function showToast(msg, type = 'info') {
        if (!toastStack) return;
        const el = document.createElement('div');
        el.className = `af-toast is-${type}`;
        el.textContent = msg;
        toastStack.appendChild(el);
        setTimeout(() => {
          el.style.transition = 'opacity 0.22s ease, transform 0.22s ease';
          el.style.opacity = '0';
          el.style.transform = 'translateX(14px)';
          setTimeout(() => el.remove(), 240);
        }, 2800);
      }

      // =====================================================================
      // 1. NỀN SAO TRÔI CHẬM (#bg-canvas) & DÒNG NĂNG LƯỢNG (#transfer-canvas)
      // =====================================================================
      let vw = window.innerWidth, vh = window.innerHeight;
      const bgStars = [];
      const transferStreams = [];
      const arrivalRipples = [];
      const transferDroplets = [];

      function resizeViewports() {
        const dpr = 1;
        vw = window.innerWidth;
        vh = window.innerHeight;

        

        transferCanvas.width = Math.floor(vw * dpr);
        transferCanvas.height = Math.floor(vh * dpr);
        tCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

        bgStars.length = 0;
        const count = Math.min(48, Math.floor((vw * vh) / 28000));
        for (let i = 0; i < count; i++) {
          bgStars.push({
            x: Math.random() * vw,
            y: Math.random() * vh,
            r: 0.7 + Math.random() * 1.4,
            vy: -(2 + Math.random() * 5),
            alpha: 0.14 + Math.random() * 0.34,
            phase: Math.random() * Math.PI * 2
          });
        }
      }
      window.addEventListener('resize', resizeViewports);
      resizeViewports();

      function spawnRipple(x, y, color, maxR = 72) {
        if (!gfxOn('energy', 'data-gfx-energy')) return;
        arrivalRipples.push({ x, y, r: 8, maxR, alpha: 0.9, color });
        ensureAccLoop();
      }

      function spawnDroplets(x, y, color, count = 16) {
        if (!gfxOn('energy', 'data-gfx-energy')) return;
        for (let i = 0; i < count; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 65 + Math.random() * 175;
          transferDroplets.push({
            x, y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            life: 0.38 + Math.random() * 0.4,
            maxLife: 0.78,
            r: 1.5 + Math.random() * 2.3,
            color
          });
        }
        ensureAccLoop();
      }

      function launchTransferRibbon(fromId, toId, fromColor, toColor) {
        const fromEl = document.querySelector(`[data-core-id="${fromId}"]`);
        const toEl = document.querySelector(`[data-core-id="${toId}"]`);
        if (!toEl) return;

        const tr = toEl.getBoundingClientRect();
        const tx = tr.left + tr.width / 2;
        const ty = tr.top + tr.height / 2;

        if (fromEl && !reducedMotion) {
          const fr = fromEl.getBoundingClientRect();
          const fx = fr.left + fr.width / 2;
          const fy = fr.top + fr.height / 2;
          const cx = (fx + tx) / 2;
          const cy = Math.min(fy, ty) - 68;
          transferStreams.push({
            x0: fx, y0: fy, cx, cy, x1: tx, y1: ty,
            t: 0, speed: fxLevel === 'low' ? 2.1 : 1.5,
            fromColor, toColor, arrived: false
          });
          ensureAccLoop();
        } else {
          spawnRipple(tx, ty, toColor, 64);
          spawnDroplets(tx, ty, toColor, 10);
        }
      }

      // =====================================================================
      // 2. POOL HẠT NỘI BỘ THẺ (.card-mote-canvas) — CHỈ VẼ TRÊN .is-active
      // =====================================================================
      const cardMotes = new Map();

      function initCardMotePool(card, acc) {
        const canvas = card.querySelector('.card-mote-canvas');
        if (!canvas) return;
        if (!gfxOn('particles', 'data-gfx-particles')) {
          canvas.width = 0; canvas.height = 0; cardMotes.delete(acc.id); return;
        }
        const rect = card.getBoundingClientRect();
        const w = Math.max(100, Math.floor(rect.width));
        const h = Math.max(80, Math.floor(rect.height));
        const dpr = 1;
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const count = fxLevel === 'low' ? 5 : (fxLevel === 'medium' ? 8 : 12);
        const motes = [];
        for (let i = 0; i < count; i++) {
          motes.push({
            x: Math.random() * w,
            y: h * (0.4 + Math.random() * 0.6),
            vy: -(11 + Math.random() * 16),
            vx: (Math.random() - 0.5) * 6,
            r: 0.9 + Math.random() * 1.8,
            phase: Math.random() * Math.PI * 2
          });
        }
        cardMotes.set(acc.id, {
          canvas, ctx, w, h, motes,
          isActive: acc.id === activeId && acc.enabled,
          dirty: true,
          gem: acc.gem
        });
        ensureAccLoop();
      }

      let lastTs = performance.now();
      let wasTransferDirty = false;
      let accRafId = 0;
      let isAccountsVisible = true;
      const accountsSectionEl = document.getElementById('accounts-section');
      if (typeof IntersectionObserver !== 'undefined' && accountsSectionEl) {
        const accObs = new IntersectionObserver((entries) => {
          isAccountsVisible = Boolean(entries[0]?.isIntersecting);
          accountsSectionEl.classList.toggle('is-offscreen', !isAccountsVisible);
          if (isAccountsVisible) ensureAccLoop();
        }, { threshold: 0.01 });
        accObs.observe(accountsSectionEl);
      }

      function hasTransferFx() {
        return gfxOn('energy', 'data-gfx-energy') && (transferStreams.length > 0 || arrivalRipples.length > 0 || transferDroplets.length > 0);
      }

      function hasActiveCardMotes() {
        if (!isAccountsVisible || reducedMotion || !gfxOn('particles', 'data-gfx-particles')) return false;
        for (const st of cardMotes.values()) {
          if (st.isActive && document.body.contains(st.canvas)) return true;
        }
        return false;
      }

      function needsAccLoop() {
        if (document.hidden || !document.body.classList.contains('spirit-cli-active') || document.body.classList.contains('is-gfx-modal-open')) return false;
        return hasTransferFx() || hasActiveCardMotes();
      }

      function ensureAccLoop() {
        if (!accRafId && needsAccLoop()) {
          lastTs = performance.now();
          accRafId = requestAnimationFrame(loop);
        }
      }

      document.addEventListener('visibilitychange', () => { if (!document.hidden) ensureAccLoop(); });
      window.addEventListener('cli-tab-active', ensureAccLoop);
      window.addEventListener('cyber-gfx-change', () => {
        const pOn = gfxOn('particles', 'data-gfx-particles');
        if (!gfxOn('energy', 'data-gfx-energy')) {
          transferStreams.length = 0; arrivalRipples.length = 0; transferDroplets.length = 0;
          if (wasTransferDirty) { tCtx.clearRect(0, 0, vw, vh); wasTransferDirty = false; }
        }
        if (!pOn) {
          cardMotes.forEach((st) => { st.ctx?.clearRect?.(0, 0, st.w, st.h); st.dirty = false; });
          cardMotes.clear();
        } else if (!lastParticlesOn) {
          renderAccounts();
        }
        lastParticlesOn = pOn;
        ensureAccLoop();
      });

      function loop(now) {
        if (!needsAccLoop()) {
          if (wasTransferDirty) {
            tCtx.clearRect(0, 0, vw, vh);
            wasTransferDirty = false;
          }
          accRafId = 0;
          return;
        }
        const svNow = window.__STAR_VORTEX__;
        const minInterval = (hasTransferFx() || (svNow && svNow.active && svNow.storm > 0.05)) ? 15.8 : 41.5;
        if (now - lastTs < minInterval) {
          accRafId = requestAnimationFrame(loop);
          return;
        }
        const dt = Math.min(0.05, (now - lastTs) / 1000);
        lastTs = now;

        // 2a. Nền sao trôi rất chậm
        

        // 2b. Hạt tinh thần nội bộ thẻ: CHỈ vẽ cho thẻ đang chọn, thẻ khác xóa 1 lần khi chuyển trạng thái
        cardMotes.forEach((st) => {
          if (!document.body.contains(st.canvas)) return;
          if (!st.isActive || reducedMotion) {
            if (st.dirty) { st.ctx.clearRect(0, 0, st.w, st.h); st.dirty = false; }
            return;
          }
          st.ctx.clearRect(0, 0, st.w, st.h);
          st.dirty = true;

          const sv = window.__STAR_VORTEX__;
          const svPull = sv && sv.active && sv.storm > 0.05 ? sv.storm : 0;
          const cardRect = svPull ? (st.vortexRect || (st.vortexRect = st.canvas.getBoundingClientRect())) : (st.vortexRect = null);
          for (const m of st.motes) {
            if (svPull && cardRect) {
              const vx = sv.x - cardRect.left - m.x;
              const vy = sv.y - cardRect.top - m.y;
              const dist = Math.hypot(vx, vy) || 1;
              m.x += (vx / dist) * svPull * 165 * dt - (vy / dist) * svPull * 70 * dt;
              m.y += (vy / dist) * svPull * 165 * dt + (vx / dist) * svPull * 70 * dt;
            } else {
              m.y += m.vy * dt;
              m.x += m.vx * dt + Math.sin(now * 0.002 + m.phase) * 0.14;
            }
            if (m.y < st.h * 0.18) {
              m.y = st.h + 4;
              m.x = Math.random() * st.w;
            }
            const fade = Math.max(0, Math.min(1, (m.y - st.h * 0.18) / (st.h * 0.45)));
            const baseAlpha = fade * (fxLevel === 'high' ? 0.56 : 0.35);
            st.ctx.fillStyle = st.gem.main;
            st.ctx.globalAlpha = baseAlpha * 0.34;
            st.ctx.beginPath();
            st.ctx.arc(m.x, m.y, m.r * 2.1, 0, Math.PI * 2);
            st.ctx.fill();
            st.ctx.globalAlpha = baseAlpha;
            st.ctx.fillStyle = m.r > 1.7 ? st.gem.soft : st.gem.main;
            st.ctx.beginPath();
            st.ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
            st.ctx.fill();
          }
          st.ctx.globalAlpha = 1;
        });

        // 2c. Dòng năng lượng lỏng chuyển tài khoản trên #transfer-canvas
        if (wasTransferDirty || transferStreams.length || arrivalRipples.length || transferDroplets.length) {
          tCtx.clearRect(0, 0, vw, vh);
        }
        for (let i = transferStreams.length - 1; i >= 0; i--) {
          const s = transferStreams[i];
          s.t += dt * s.speed;
          const tEnd = Math.min(1, s.t);
          const tStart = Math.max(0, s.t - 0.4);

          if (tEnd > tStart) {
            const steps = 32;
            const pStart = {
              x: (1 - tStart) * (1 - tStart) * s.x0 + 2 * (1 - tStart) * tStart * s.cx + tStart * tStart * s.x1,
              y: (1 - tStart) * (1 - tStart) * s.y0 + 2 * (1 - tStart) * tStart * s.cy + tStart * tStart * s.y1
            };
            const pEnd = {
              x: (1 - tEnd) * (1 - tEnd) * s.x0 + 2 * (1 - tEnd) * tEnd * s.cx + tEnd * tEnd * s.x1,
              y: (1 - tEnd) * (1 - tEnd) * s.y0 + 2 * (1 - tEnd) * tEnd * s.cy + tEnd * tEnd * s.y1
            };

            const grad = tCtx.createLinearGradient(pStart.x, pStart.y, pEnd.x, pEnd.y);
            grad.addColorStop(0, 'rgba(0,0,0,0)');
            grad.addColorStop(0.35, s.fromColor);
            grad.addColorStop(1, s.toColor);

            const drawCurve = () => {
              tCtx.beginPath();
              for (let k = 0; k <= steps; k++) {
                const u = tStart + (tEnd - tStart) * (k / steps);
                const m = 1 - u;
                const px = m * m * s.x0 + 2 * m * u * s.cx + u * u * s.x1;
                const py = m * m * s.y0 + 2 * m * u * s.cy + u * u * s.y1;
                if (k === 0) tCtx.moveTo(px, py); else tCtx.lineTo(px, py);
              }
              tCtx.stroke();
            };

            tCtx.save();
            tCtx.globalCompositeOperation = 'lighter';
            tCtx.lineCap = 'round';
            // Outer caustic glow
            tCtx.strokeStyle = grad; tCtx.lineWidth = 14; tCtx.globalAlpha = 0.24; drawCurve();
            // Translucent flowing body
            tCtx.strokeStyle = grad; tCtx.lineWidth = 5.5; tCtx.globalAlpha = 0.72; drawCurve();
            // Bright specular core
            tCtx.strokeStyle = '#ffffff'; tCtx.lineWidth = 1.8; tCtx.globalAlpha = 0.92; drawCurve();

            // Glowing head orb (additive layered halo — no expensive shadowBlur)
            tCtx.fillStyle = s.toColor;
            tCtx.globalAlpha = 0.36;
            tCtx.beginPath();
            tCtx.arc(pEnd.x, pEnd.y, 11.5, 0, Math.PI * 2);
            tCtx.fill();
            tCtx.fillStyle = '#ffffff';
            tCtx.globalAlpha = 0.96;
            tCtx.beginPath();
            tCtx.arc(pEnd.x, pEnd.y, 5.2, 0, Math.PI * 2);
            tCtx.fill();
            tCtx.restore();
          }

          if (s.t >= 1 && !s.arrived) {
            s.arrived = true;
            spawnRipple(s.x1, s.y1, s.toColor, 82);
            spawnRipple(s.x1, s.y1, '#ffffff', 46);
            spawnDroplets(s.x1, s.y1, s.toColor, fxLevel === 'high' ? 22 : 12);
          }
          if (s.t >= 1.44) transferStreams.splice(i, 1);
        }

        // Ripples
        for (let i = arrivalRipples.length - 1; i >= 0; i--) {
          const rp = arrivalRipples[i];
          rp.r += dt * 118;
          rp.alpha -= dt * 1.45;
          if (rp.alpha <= 0 || rp.r >= rp.maxR) { arrivalRipples.splice(i, 1); continue; }
          tCtx.save();
          tCtx.globalCompositeOperation = 'lighter';
          tCtx.globalAlpha = rp.alpha;
          tCtx.strokeStyle = rp.color;
          tCtx.lineWidth = 2.2;
          tCtx.beginPath();
          tCtx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
          tCtx.stroke();
          tCtx.restore();
        }

        // Droplets
        for (let i = transferDroplets.length - 1; i >= 0; i--) {
          const d = transferDroplets[i];
          d.life -= dt;
          d.x += d.vx * dt;
          d.y += d.vy * dt;
          d.vx *= 0.94;
          d.vy *= 0.94;
          if (d.life <= 0) { transferDroplets.splice(i, 1); continue; }
          const a = Math.max(0, d.life / d.maxLife);
          tCtx.save();
          tCtx.globalCompositeOperation = 'lighter';
          tCtx.globalAlpha = a * 0.38;
          tCtx.fillStyle = d.color;
          tCtx.beginPath();
          tCtx.arc(d.x, d.y, d.r * a * 2.3, 0, Math.PI * 2);
          tCtx.fill();
          tCtx.globalAlpha = a;
          tCtx.fillStyle = '#ffffff';
          tCtx.beginPath();
          tCtx.arc(d.x, d.y, d.r * a, 0, Math.PI * 2);
          tCtx.fill();
          tCtx.restore();
        }
        wasTransferDirty = transferStreams.length > 0 || arrivalRipples.length > 0 || transferDroplets.length > 0;

        accRafId = needsAccLoop() ? requestAnimationFrame(loop) : 0;
      }

      // =====================================================================
      // 3. RENDER THẺ TÀI KHOẢN & MINI CORE SVG
      // =====================================================================
      function renderMiniCoreSvg(acc) {
        const C_OUT = 2 * Math.PI * 22; // r=22 Tuần
        const C_IN = 2 * Math.PI * 17;  // r=17 5G
        const gem = acc.gem;
        return `
          <svg viewBox="0 0 52 52" aria-hidden="true">
            <g class="mini-orbit-cw">
              <circle cx="26" cy="26" r="24.5" fill="none" stroke="${gem.glow}" stroke-width="1" stroke-dasharray="2 5" />
            </g>
            <!-- Outer ring: Tuần -->
            <circle cx="26" cy="26" r="22" fill="none" stroke="rgba(148,163,184,0.16)" stroke-width="2.6" />
            <circle cx="26" cy="26" r="22" fill="none" stroke="${gem.main}" stroke-width="2.6" stroke-linecap="round"
              stroke-dasharray="${C_OUT.toFixed(1)}"
              stroke-dashoffset="${(C_OUT * (1 - (acc.quotaWeek ?? 0) / 100)).toFixed(1)}"
              transform="rotate(-90 26 26)" />

            <g class="mini-orbit-ccw">
              <circle cx="26" cy="9" r="1.5" fill="${gem.soft}" />
            </g>

            <!-- Inner ring: 5G -->
            <circle cx="26" cy="26" r="17" fill="none" stroke="rgba(148,163,184,0.14)" stroke-width="2.4" />
            <circle cx="26" cy="26" r="17" fill="none" stroke="${gem.soft}" stroke-width="2.4" stroke-linecap="round"
              stroke-dasharray="${C_IN.toFixed(1)}"
              stroke-dashoffset="${(C_IN * (1 - (acc.quota5h ?? 0) / 100)).toFixed(1)}"
              transform="rotate(-90 26 26)" />
          </svg>
        `;
      }

      function triggerTokenVortex(accId) {
        const el = document.querySelector(`[data-core-id="${accId}"]`);
        if (!el) return;
        el.classList.remove('is-vortex');
        void el.offsetWidth;
        el.classList.add('is-vortex');
        const r = el.getBoundingClientRect();
        const acc = accounts.find((a) => a.id === accId);
        spawnRipple(r.left + r.width / 2, r.top + r.height / 2, acc ? acc.gem.main : '#45e8fc', 54);
      }

      function renderAccounts() {
        if (!accountsGrid || !accountsCount) return;
        accountsCount.textContent = t("ui.accounts_count", { count: accounts.length });
        accountsGrid.innerHTML = '';
        cardMotes.clear();

        if (!accounts.length) {
          accountsGrid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><p class="body-5">${t("ui.accounts_empty_html")}</p></div>`;
          return;
        }

        const openLinks = panelOpts.openLinks;
        const revealedIds = panelOpts.revealedIds;
        const tunnelUrl = panelOpts.tunnelUrl;
        const switchBusy = panelOpts.switchState && panelOpts.switchState !== 'idle';

        accounts.forEach((acc) => {
          const isActive = acc.id === activeId;
          const pct5h = acc.quota5h;
          const pctWk = acc.quotaWeek;
          const isWarn = pctWk !== null && pctWk <= 25;
          const gem = acc.gem;
          const isLinkOpen = Boolean(openLinks && openLinks.has(acc.id));
          const isRevealed = Boolean(revealedIds && revealedIds.has(acc.id));
          const badgeCode = (acc.name || acc.email || acc.id || 'G').trim().slice(0, 3).toUpperCase();
          const emailDisplay = acc.email
            ? (typeof panelOpts.formatEmail === 'function' ? panelOpts.formatEmail(acc.email) : acc.email)
            : t("ui.email_unlinked");

          const card = document.createElement('article');
          card.className = `account-card${isActive && acc.enabled ? ' is-active' : ''}${!acc.enabled ? ' is-disabled' : ''}`;
          card.style.setProperty('--gem-main', gem.main);
          card.style.setProperty('--gem-deep', gem.deep);
          card.style.setProperty('--gem-soft', gem.soft);
          card.style.setProperty('--gem-glow', gem.glow);

          const statusBadges = !acc.enabled
            ? `<span class="pill-off">${escapeHtml(t("ui.status_off"))}</span>`
            : (isActive ? `<span class="pill-active"><span class="dot"></span>${escapeHtml(t("ui.in_use"))}</span>` : '') +
              (isWarn ? ` <span class="pill-warn">${escapeHtml(t(pctWk <= 0 ? "cyber.week_depleted" : "cyber.week_low"))}</span>` : '');

          const weekTextColor = isWarn ? '#fbbf24' : '#97aaff';
          const weekDotColor = isWarn ? '#fbbf24' : '#97aaff';

          const leftButtons = isActive
            ? `
              <button type="button" class="fx-btn" data-act="rename">${escapeHtml(t("ui.acc_btn_rename"))}</button>
              <button type="button" class="fx-btn" data-act="token">${escapeHtml(t("ui.acc_btn_rotate"))}</button>
              <button type="button" class="fx-btn" data-act="toggle">${escapeHtml(t("ui.acc_btn_disable"))}</button>
            `
            : (!acc.enabled
              ? `
                <button type="button" class="fx-btn fx-btn-enable" data-act="toggle">${escapeHtml(t("ui.acc_btn_enable"))}</button>
                <button type="button" class="fx-btn" data-act="rename">${escapeHtml(t("ui.acc_btn_rename"))}</button>
                <button type="button" class="fx-btn" data-act="token">${escapeHtml(t("ui.acc_btn_rotate"))}</button>
              `
              : `
                <button type="button" class="fx-btn fx-btn-switch" data-act="switch" ${switchBusy ? 'disabled' : ''}>${escapeHtml(t("ui.acc_btn_switch"))}</button>
                <button type="button" class="fx-btn" data-act="rename">${escapeHtml(t("ui.acc_btn_rename"))}</button>
                <button type="button" class="fx-btn" data-act="token">${escapeHtml(t("ui.acc_btn_rotate"))}</button>
                <button type="button" class="fx-btn" data-act="toggle">${escapeHtml(t("ui.acc_btn_disable"))}</button>
              `);

          const realLink = tunnelUrl ? `${tunnelUrl}/mcp/${acc.token}` : `.../mcp/${acc.token}`;
          const maskedLink = tunnelUrl ? `${tunnelUrl}/mcp/••••••••••••` : `.../mcp/••••••••••••`;
          const drawerHtml = isLinkOpen ? `
            <div class="account-link-drawer">
              <div class="account-link-drawer-head">
                <strong class="caption-2">${escapeHtml(t("ui.acc_private_link_title", { name: acc.name || acc.email || t("ui.acc_default_short") }))}</strong>
                <button type="button" class="fx-btn" data-act="link">${escapeHtml(t("ui.close"))}</button>
              </div>
              <div class="mini-link-box">
                <code class="mono link-text">${escapeHtml(isRevealed ? realLink : maskedLink)}</code>
                <div class="mini-link-actions">
                  <button type="button" class="fx-btn" data-act="reveal">${escapeHtml(t(isRevealed ? "ui.hide" : "ui.show"))}</button>
                  <button type="button" class="fx-btn fx-btn-switch" data-act="copy-link" ${tunnelUrl ? '' : 'disabled'}>${escapeHtml(t("ui.copy"))}</button>
                </div>
              </div>
            </div>` : '';

          card.innerHTML = `
            <canvas class="card-mote-canvas" aria-hidden="true"></canvas>
            <span class="card-spotlight" aria-hidden="true"></span>
            <span class="card-orbit-border" aria-hidden="true"></span>

            <div class="card-inner">
              <div class="card-head">
                <div class="card-identity">
                  <div class="mini-core" data-core-id="${escapeHtml(acc.id)}">
                    ${renderMiniCoreSvg(acc)}
                    <span class="mini-core-id" title="${escapeHtml(acc.name || acc.id)}">${escapeHtml(badgeCode)}</span>
                  </div>
                  <div class="card-titles">
                    <div class="card-title-row">
                      <span class="card-id-label">${escapeHtml(acc.name || t("ui.acc_default_label"))}</span>
                      ${statusBadges}
                    </div>
                    <div class="card-email">${escapeHtml(emailDisplay)}</div>
                  </div>
                </div>
              </div>

              <div class="quota-box">
                <div class="meters-stack">
                  <div class="meter-row">
                    <span class="meter-label"><span class="meter-dot" style="background:#45e8fc;"></span>5G</span>
                    <div class="meter-track">
                      <div class="meter-fill is-hour" style="width:${pct5h ?? 0}%;">
                        <span class="meter-orb" style="color:#45e8fc;"></span>
                      </div>
                    </div>
                    <span class="meter-val tabular" style="color:#45e8fc;">${pct5h === null ? '--' : `${Math.round(pct5h)}%`}</span>
                  </div>

                  <div class="meter-row">
                    <span class="meter-label"><span class="meter-dot" style="background:${weekDotColor};"></span>${escapeHtml(t("cyber.week_label"))}</span>
                    <div class="meter-track">
                      <div class="meter-fill ${isWarn ? 'is-warn' : 'is-week'}" style="width:${pctWk ?? 0}%;">
                        <span class="meter-orb" style="color:${weekDotColor};"></span>
                      </div>
                    </div>
                    <span class="meter-val tabular" style="color:${weekTextColor};">${pctWk === null ? '--' : `${Math.round(pctWk)}%`}</span>
                  </div>
                </div>

                <button type="button" class="fx-btn fx-btn-link" data-act="link">${escapeHtml(t(isLinkOpen ? "ui.hide_link" : "ui.private_link"))}</button>
              </div>

              <div class="card-actions">
                <div class="actions-left">${leftButtons}</div>
                <button type="button" class="fx-btn fx-btn-delete" data-act="delete">${escapeHtml(t("ui.delete"))}</button>
              </div>
              ${drawerHtml}
            </div>
          `;

          card.addEventListener('mousemove', (e) => {
            if (!isActive || fxLevel === 'low' || reducedMotion) return;
            const r = card.getBoundingClientRect();
            const px = (e.clientX - r.left) / r.width;
            const py = (e.clientY - r.top) / r.height;
            card.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
            card.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
            const rotY = (px - 0.5) * 4.4;
            const rotX = (0.5 - py) * 4.4;
            card.style.transform = `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) translateY(-1.5px)`;
          });
          card.addEventListener('mouseleave', () => { card.style.transform = ''; });

          card.querySelectorAll('[data-act]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const act = btn.dataset.act;
              if (act === 'switch') actionHandlers.onSwitch?.(acc.raw || acc, btn);
              else if (act === 'rename') actionHandlers.onRename?.(acc.raw || acc, btn);
              else if (act === 'token') actionHandlers.onRotate?.(acc.raw || acc, btn);
              else if (act === 'toggle') actionHandlers.onToggle?.(acc.raw || acc, btn);
              else if (act === 'link') actionHandlers.onToggleLink?.(acc.raw || acc, btn);
              else if (act === 'reveal') actionHandlers.onToggleReveal?.(acc.raw || acc, btn);
              else if (act === 'copy-link') {
                const br = btn.getBoundingClientRect();
                spawnRipple(br.left + br.width / 2, br.top + br.height / 2, gem.main, 42);
                actionHandlers.onCopyLink?.(acc.raw || acc, btn);
              } else if (act === 'delete') actionHandlers.onDelete?.(acc.raw || acc, btn);
            });
          });

          accountsGrid.appendChild(card);
          requestAnimationFrame(() => initCardMotePool(card, acc));
        });
      }

      // =====================================================================
      // 4. PUBLIC API (window.ControlPanelAPI) — Nối 100% Backend thật
      document.getElementById('addAccountBtn')?.addEventListener('click', () => actionHandlers.onAdd?.());

      window.ControlPanelAPI = {
        wake() { ensureAccLoop(); },
        setActionHandlers(h = {}) { actionHandlers = { ...h }; },
        setAccounts(list, nextActiveId = activeId, nextOpts = {}) {
          if (!Array.isArray(list)) return;
          const prevActive = activeId;
          panelOpts = { ...panelOpts, ...nextOpts };
          accounts = list.map((item) => ({
            id: item.id,
            name: item.name || '',
            email: item.email || '',
            token: item.token || '',
            quota5h: typeof item.quota5h === 'number' ? item.quota5h : null,
            quotaWeek: typeof item.quotaWeek === 'number' ? item.quotaWeek : null,
            enabled: item.enabled !== false,
            gem: resolveGemForAccount(item),
            raw: item.raw || item
          }));
          activeId = nextActiveId || null;
          renderAccounts();
          if (prevActive && activeId && prevActive !== activeId && gfxOn('energy', 'data-gfx-energy')) {
            const fromAcc = accounts.find((a) => a.id === prevActive);
            const toAcc = accounts.find((a) => a.id === activeId);
            if (toAcc) {
              requestAnimationFrame(() => launchTransferRibbon(prevActive, activeId, fromAcc ? fromAcc.gem.main : '#45e8fc', toAcc.gem.main));
            }
          }
        },
        launchTransfer(fromId, toId) {
          if (!gfxOn('energy', 'data-gfx-energy')) return;
          const fromAcc = accounts.find((a) => a.id === fromId);
          const toAcc = accounts.find((a) => a.id === toId);
          if (toAcc) requestAnimationFrame(() => launchTransferRibbon(fromId, toId, fromAcc ? fromAcc.gem.main : '#45e8fc', toAcc.gem.main));
        },
        triggerTokenVortex(accId) { if (gfxOn('energy', 'data-gfx-energy')) triggerTokenVortex(accId); },
        spawnRippleAt(el, color = '#45e8fc', maxR = 44) {
          if (!el) return;
          const r = el.getBoundingClientRect();
          spawnRipple(r.left + r.width / 2, r.top + r.height / 2, color, maxR);
        },
        randomizeGemPalettes() {
          gemAssignments.clear();
          accounts.forEach((a) => { a.gem = resolveGemForAccount({ id: a.id }); });
          renderAccounts();
        },
        setEffectLevel(level) {
          if (['low', 'medium', 'high'].includes(level)) {
            fxLevel = level;
            document.body.setAttribute('data-fx', level);
            renderAccounts();
          }
        }
      };

      // Khởi động (chỉ chạy rAF khi thẻ hiển thị hoặc có dải truyền năng lượng)
      renderAccounts();
      ensureAccLoop();
    })();