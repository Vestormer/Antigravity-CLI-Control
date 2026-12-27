    (() => {
      const t = (k, v, fb) => (window.__AGY_T__ ? window.__AGY_T__(k, v, fb) : (fb !== undefined ? fb : k));
      const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      const EFFECT_LABEL_KEYS = { light: 'cyber.eff_light', medium: 'cyber.eff_medium', high: 'cyber.eff_high', critical: 'cyber.eff_critical' };
      const EFFECT_LEVELS = {
        light: {
          arcIntervalMin: 0.42, arcIntervalMax: 0.72, coronaCount: 1, forks: 0,
          sparkCount: 2, jitterAmp: 0.5, jitterTime: 0.06, flashAlpha: 0.14,
          heavyChance: 0.08, rainSpacing: 46, rainSpeedMul: 0.65, errChance: 0.12, tearChance: 0.04
        },
        medium: {
          arcIntervalMin: 0.24, arcIntervalMax: 0.44, coronaCount: 2, forks: 1,
          sparkCount: 4, jitterAmp: 1.0, jitterTime: 0.09, flashAlpha: 0.28,
          heavyChance: 0.2, rainSpacing: 34, rainSpeedMul: 0.95, errChance: 0.2, tearChance: 0.11
        },
        high: {
          arcIntervalMin: 0.12, arcIntervalMax: 0.24, coronaCount: 3, forks: 2,
          sparkCount: 7, jitterAmp: 1.9, jitterTime: 0.14, flashAlpha: 0.52,
          heavyChance: 0.36, rainSpacing: 24, rainSpeedMul: 1.28, errChance: 0.32, tearChance: 0.24
        },
        critical: {
          arcIntervalMin: 0.055, arcIntervalMax: 0.12, coronaCount: 5, forks: 3,
          sparkCount: 11, jitterAmp: 3.4, jitterTime: 0.20, flashAlpha: 0.85,
          heavyChance: 0.62, rainSpacing: 24, rainSpeedMul: 1.28, errChance: 0.32, tearChance: 0.24
        }
      };

      const WEEKLY_ESCALATION_RULES = [
        { max: 2,  level: 'critical' },
        { max: 7,  level: 'high' },
        { max: 15, level: 'medium' },
        { max: 25, level: 'light' }
      ];
      const OFFLINE_ESCALATION_RULES = [
        { maxSec: 14, level: 'light' },
        { maxSec: 39, level: 'medium' },
        { maxSec: Infinity, level: 'high' }
      ];

      const MODEL_GROUPS = [
        {
          label: 'GEMINI HELIUM',
          items: [
            { value: 'Gemini Helium (Low)',    tag: 'LOW' },
            { value: 'Gemini Helium (Medium)', tag: 'MED' },
            { value: 'Gemini Helium (High)',   tag: 'HIGH' },
            { value: 'Gemini Helium (Xhigh)',  tag: 'XHIGH' }
          ]
        },
        {
          label: 'GEMINI HYDROGEN',
          items: [
            { value: 'Gemini Hydrogen (Low)',    tag: 'LOW' },
            { value: 'Gemini Hydrogen (Medium)', tag: 'MED' },
            { value: 'Gemini Hydrogen (High)',   tag: 'HIGH' },
            { value: 'Gemini Hydrogen (Xhigh)',  tag: 'XHIGH' }
          ]
        },
        {
          label: 'GEMINI NEON',
          items: [
            { value: 'Gemini Neon (Low)',    tag: 'LOW' },
            { value: 'Gemini Neon (Medium)', tag: 'MED' },
            { value: 'Gemini Neon (High)',   tag: 'HIGH' },
            { value: 'Gemini Neon (Xhigh)',  tag: 'XHIGH' }
          ]
        }
      ];

      // =====================================================================
      // 1. NGUỒN SỰ THẬT MÀU SẮC DUY NHẤT: computeArcColors(kind, pct, state)
      // =====================================================================
      function computeArcColors(kind, pct, currentState) {
        if (currentState === 'empty') {
          if (kind === 'week') {
            return {
              deep: '#5f6f99', main: '#8e9ec7', tip: '#a8b7db',
              text: '#8e9ec7', glowRgba: 'rgba(142,158,199,0.42)',
              pillBorder: 'rgba(142,158,199,0.34)', coreDot: '#dce4f7',
              waterOuter: 'rgba(142,158,199,0.22)', waterBody: 'rgba(142,158,199,0.5)',
              waterSpec: 'rgba(226,232,240,0.65)', filament: 'rgba(199,210,254,0.6)'
            };
          }
          return {
            deep: '#4d7c8f', main: '#7cb4ca', tip: '#9fd0e3',
            text: '#7cb4ca', glowRgba: 'rgba(124,180,202,0.42)',
            pillBorder: 'rgba(124,180,202,0.34)', coreDot: '#e0f2fe',
            waterOuter: 'rgba(124,180,202,0.22)', waterBody: 'rgba(124,180,202,0.5)',
            waterSpec: 'rgba(224,242,254,0.65)', filament: 'rgba(186,230,253,0.6)'
          };
        }

        const isWarn = currentState === 'low' || pct <= 25;
        if (isWarn) {
          if (kind === 'week') {
            return {
              deep: '#e11d48', main: '#fb7185', tip: '#f87171',
              text: '#fb7185', glowRgba: 'rgba(251,113,133,0.62)',
              pillBorder: 'rgba(251,113,133,0.54)', coreDot: '#ffe4e6',
              waterOuter: 'rgba(244,63,94,0.28)', waterBody: 'rgba(251,113,133,0.66)',
              waterSpec: 'rgba(255,228,230,0.88)', filament: 'rgba(254,205,211,0.82)'
            };
          }
          return {
            deep: '#d97706', main: '#fb923c', tip: '#fbbf24',
            text: '#fbbf24', glowRgba: 'rgba(251,146,60,0.64)',
            pillBorder: 'rgba(251,146,60,0.56)', coreDot: '#fef3c7',
            waterOuter: 'rgba(249,115,22,0.3)', waterBody: 'rgba(251,146,60,0.68)',
            waterSpec: 'rgba(255,251,235,0.9)', filament: 'rgba(253,230,138,0.85)'
          };
        }

        // Bình thường: Tuần periwinkle-indigo | 5 Giờ cyan-aqua
        if (kind === 'week') {
          return {
            deep: '#5c6ef0', main: '#8ea2ff', tip: '#a5b4fc',
            text: '#97aaff', glowRgba: 'rgba(142,162,255,0.58)',
            pillBorder: 'rgba(142,162,255,0.4)', coreDot: '#eef2ff',
            waterOuter: 'rgba(92,110,240,0.26)', waterBody: 'rgba(142,162,255,0.62)',
            waterSpec: 'rgba(238,242,255,0.9)', filament: 'rgba(199,210,254,0.82)'
          };
        }
        return {
          deep: '#0ea5c6', main: '#33e1f7', tip: '#45e8fc',
          text: '#45e8fc', glowRgba: 'rgba(51,225,247,0.6)',
          pillBorder: 'rgba(51,225,247,0.42)', coreDot: '#ffffff',
          waterOuter: 'rgba(14,165,198,0.28)', waterBody: 'rgba(51,225,247,0.66)',
          waterSpec: 'rgba(236,254,255,0.92)', filament: 'rgba(165,243,252,0.86)'
        };
      }

      const gfxOn = (k, attr) => window.__CYBER_GFX__ ? window.__CYBER_GFX__[k] !== false : document.body.getAttribute(attr) !== 'off';

      // =====================================================================
      // 2. BỤI SAO TINH THẦN
      // =====================================================================
      const motesEl = document.getElementById('spiritMotes');
      function syncSpiritMotes() {
        if (!gfxOn('particles', 'data-gfx-particles')) {
          motesEl.replaceChildren();
          return;
        }
        if (motesEl.childElementCount >= 28) return;
        for (let i = 0; i < 28; i++) {
          const dot = document.createElement('span');
          dot.className = 'mote';
          const size = (Math.random() * 2.4 + 1.4).toFixed(1);
          dot.style.width = `${size}px`;
          dot.style.height = `${size}px`;
          dot.style.left = `${(Math.random() * 100).toFixed(1)}%`;
          dot.style.top = `${(Math.random() * 94).toFixed(1)}%`;
          dot.style.setProperty('--drift', `${(Math.random() * 48 - 24).toFixed(1)}px`);
          dot.style.setProperty('--dur', `${(Math.random() * 5.0 + 5.5).toFixed(1)}s`);
          dot.style.setProperty('--delay', `${(-Math.random() * 8).toFixed(1)}s`);
          motesEl.appendChild(dot);
        }
      }
      syncSpiritMotes();

      // =====================================================================
      // 3. THAM CHIẾU DOM & TRẠNG THÁI
      // =====================================================================
      const body = document.body;
      const rootEl = document.documentElement;
      const stage = document.getElementById('stage');
      const wingsSvg = document.getElementById('wings-svg');
      const coreSvg = document.getElementById('core-svg');
      const waterCanvas = document.getElementById('water-canvas');
      const wCtx = waterCanvas.getContext('2d');
      const arcCanvas = document.getElementById('arc-canvas');
      const aCtx = arcCanvas.getContext('2d');
      const rainCanvas = document.getElementById('rain-canvas');
      const rCtx = rainCanvas.getContext('2d');
      const flashOverlay = document.getElementById('flashOverlay');
      const ringContainer = document.getElementById('ringContainer');

      const accountLabel = document.getElementById('accountLabel');
      const arcWeek = document.getElementById('arcWeek');
      const arcHour = document.getElementById('arcHour');
      const gradWeekStop0 = document.getElementById('gradWeekStop0');
      const gradWeekStop1 = document.getElementById('gradWeekStop1');
      const gradHourStop0 = document.getElementById('gradHourStop0');
      const gradHourStop1 = document.getElementById('gradHourStop1');

      const emitterWeekGroup = document.getElementById('emitterWeek');
      const emitterHourGroup = document.getElementById('emitterHour');
      const emitterWeekPulse = document.getElementById('emitterWeekPulse');
      const emitterWeekHalo = document.getElementById('emitterWeekHalo');
      const emitterWeekCore = document.getElementById('emitterWeekCore');
      const emitterHourPulse = document.getElementById('emitterHourPulse');
      const emitterHourHalo = document.getElementById('emitterHourHalo');
      const emitterHourCore = document.getElementById('emitterHourCore');

      const coreWeekVal = document.getElementById('coreWeekVal');
      const coreHourVal = document.getElementById('coreHourVal');
      const pillWeekVal = document.getElementById('pillWeekVal');
      const pillHourVal = document.getElementById('pillHourVal');
      const statusChipText = document.getElementById('statusChipText');
      const glitchTag = document.getElementById('glitchTag');
      const effectiveBadge = document.getElementById('effectiveBadge');
      const effectSelect = document.getElementById('effectSelect');
      const autoPulseBtn = document.getElementById('autoPulseBtn');
      const weekSlider = document.getElementById('weekSlider');
      const hourSlider = document.getElementById('hourSlider');
      const weekReadout = document.getElementById('weekReadout');
      const hourReadout = document.getElementById('hourReadout');
      const offlinePill = document.getElementById('offlinePill');
      const stateBtns = Array.from(document.querySelectorAll('[data-state-btn]'));
      const modelCards = Array.from(document.querySelectorAll('.model-card'));

      const dropdownPortal = document.getElementById('dropdown-portal');
      const portalPanel = document.getElementById('portalPanel');

      const CX = 130, CY = 130, R_WEEK = 106, R_HOUR = 82;

      let state = 'normal';          // 'empty' | 'normal' | 'low'
      let effectMode = reducedMotion ? 'light' : 'auto';
      let autoPulseEnabled = false;
      let activeSlot = null;
      let isPaused = false;
      let weekQuota = 100;
      let hourQuota = 100;
      let offlineSeconds = 0;
      let liveModelGroups = null;
      let modelChangeCallback = null;
      let modelFormatFn = null;

      // Hẹn giờ nhịp tự động giả lập
      let auto5hTimer = 0.35;        // Phát ngay 1 đợt sóng 5G sau ~0.35s khi mở trang
      let autoWeekTimer = 17.5;      // Định kỳ ~16–20s xả Tuần
      let lastSlider5hPulse = 0;
      let lastSliderWeekPulse = 0;

      let openCard = null;
      let focusedOptIdx = -1;
      let flatOptionEls = [];
      let portalOpenedAt = 0;

      let geom = {
        W: 1200, H: 520, cx: 600, cy: 260,
        leftRootX: 482, rightRootX: 718, rootY: 250,
        leftTips: [], rightTips: []
      };

      // Khởi tạo <select class="sr-only-select"> ẩn
      modelCards.forEach((card) => {
        const sel = card.querySelector('.sr-only-select');
        const labelEl = card.querySelector('.trigger-label');
        const defaultVal = sel.dataset.default;
        MODEL_GROUPS.forEach((grp) => {
          const og = document.createElement('optgroup');
          og.label = grp.label;
          grp.items.forEach((item) => {
            const opt = document.createElement('option');
            opt.value = item.value;
            opt.textContent = item.value;
            if (item.value === defaultVal) opt.selected = true;
            og.appendChild(opt);
          });
          sel.appendChild(og);
        });
        if (labelEl) labelEl.textContent = defaultVal;
      });

      function populateCardSelect(card, targetSlug, groups, formatFn) {
        const sel = card.querySelector('.sr-only-select');
        const labelEl = card.querySelector('.trigger-label');
        if (!sel) return;
        sel.innerHTML = '';
        let matchedLabel = '';
        const list = [];
        groups.forEach((g) => {
          const og = document.createElement('optgroup');
          og.label = g.label;
          g.items.forEach((it) => {
            const opt = document.createElement('option');
            opt.value = it.value;
            opt.textContent = it.display || it.value;
            if (it.value === targetSlug) { opt.selected = true; matchedLabel = it.display || it.value; }
            og.appendChild(opt);
            list.push(it.value);
          });
          sel.appendChild(og);
        });
        if (targetSlug && !list.includes(targetSlug)) {
          const extra = document.createElement('option');
          extra.value = targetSlug;
          extra.textContent = formatFn ? formatFn(targetSlug, '') : targetSlug;
          extra.selected = true;
          sel.appendChild(extra);
          matchedLabel = extra.textContent;
        }
        sel.value = targetSlug || (list[0] || '');
        if (labelEl) labelEl.textContent = matchedLabel || (formatFn && targetSlug ? formatFn(targetSlug, '') : (targetSlug || '--'));
      }

      function getActiveCard() {
        return activeSlot ? (modelCards.find((c) => c.dataset.slot === activeSlot) || null) : null;
      }

      function getActiveModelName() {
        const card = getActiveCard();
        const sel = card?.querySelector('.sr-only-select');
        return sel ? sel.value : t("cyber.waiting_chatbot_cmd");
      }

      function pctToAngle(pct) {
        const clamped = Math.max(0, Math.min(100, pct));
        return -Math.PI / 2 + (clamped / 100) * Math.PI * 2;
      }

      function describeClockArc(cx, cy, r, pct) {
        const p = Math.max(0, Math.min(100, pct));
        if (p <= 0.1) return '';
        const startX = cx, startY = cy - r;
        if (p >= 99.9) return `M ${startX} ${startY} A ${r} ${r} 0 1 1 ${(startX - 0.01).toFixed(2)} ${startY} Z`;
        const ang = pctToAngle(p);
        const endX = cx + r * Math.cos(ang);
        const endY = cy + r * Math.sin(ang);
        return `M ${startX.toFixed(2)} ${startY.toFixed(2)} A ${r} ${r} 0 ${p > 50 ? 1 : 0} 1 ${endX.toFixed(2)} ${endY.toFixed(2)}`;
      }

      function resolveEffectiveLevel() {
        let level = 'medium';
        let capped = false;
        if (effectMode === 'auto') {
          if (state === 'empty') {
            const rule = OFFLINE_ESCALATION_RULES.find((r) => offlineSeconds <= r.maxSec);
            level = rule ? rule.level : 'high';
          } else if (state === 'low') {
            const rule = WEEKLY_ESCALATION_RULES.find((r) => weekQuota <= r.max);
            level = rule ? rule.level : 'light';
          } else {
            level = 'medium';
          }
        } else {
          level = effectMode;
          if (state === 'empty' && level === 'critical') {
            level = 'high';
            capped = true;
          }
        }
        return { level, capped };
      }

      function getOfflineDensity() {
        return Math.min(1, 0.18 + (offlineSeconds / 60) * 0.82);
      }

      let coreMetrics = null;
      function refreshCoreMetrics() {
        if (!stage || !coreSvg) return;
        const sRect = stage.getBoundingClientRect();
        const cRect = coreSvg.getBoundingClientRect();
        if (!cRect.width || !cRect.height) return;
        coreMetrics = {
          offX: cRect.left - sRect.left,
          offY: cRect.top - sRect.top,
          scaleX: cRect.width / 260,
          scaleY: cRect.height / 260,
          safeRadius: (cRect.width / 260) * (R_WEEK + 22)
        };
      }

      function coreSvgToStage(sx, sy) {
        if (!coreMetrics) refreshCoreMetrics();
        if (!coreMetrics) return { x: geom.cx, y: geom.cy };
        return {
          x: coreMetrics.offX + sx * coreMetrics.scaleX,
          y: coreMetrics.offY + sy * coreMetrics.scaleY
        };
      }

      function getEmitterCoordsInSvg() {
        const aW = pctToAngle(weekQuota);
        const aH = pctToAngle(hourQuota);
        return {
          aW, aH,
          tipWX: CX + R_WEEK * Math.cos(aW), tipWY: CY + R_WEEK * Math.sin(aW),
          tip5X: CX + R_HOUR * Math.cos(aH), tip5Y: CY + R_HOUR * Math.sin(aH)
        };
      }

      // =====================================================================
      // 4. CUSTOM ACCESSIBLE PORTAL LISTBOX
      // =====================================================================
      function closeDropdown() {
        if (!openCard) return;
        const trig = openCard.querySelector('.custom-select-trigger');
        trig.setAttribute('aria-expanded', 'false');
        openCard.classList.remove('is-dropdown-open');
        dropdownPortal.classList.remove('is-open', 'is-flipped');
        dropdownPortal.setAttribute('aria-hidden', 'true');
        openCard = null;
        focusedOptIdx = -1;
        flatOptionEls = [];
      }

      function positionPortal(triggerEl) {
        const rect = triggerEl.getBoundingClientRect();
        const vw = window.innerWidth, vh = window.innerHeight;
        const panelW = Math.min(Math.max(rect.width, 256), vw - 16);
        portalPanel.style.width = `${panelW}px`;
        const panelH = Math.min(portalPanel.scrollHeight || 280, 310);
        const spaceBelow = vh - rect.bottom - 10;
        const spaceAbove = rect.top - 10;
        const flipUp = spaceBelow < panelH && spaceAbove > spaceBelow;
        let left = rect.left;
        if (left + panelW > vw - 8) left = vw - panelW - 8;
        if (left < 8) left = 8;
        const top = flipUp ? Math.max(8, rect.top - panelH - 6) : Math.min(vh - panelH - 8, rect.bottom + 6);
        dropdownPortal.classList.toggle('is-flipped', flipUp);
        dropdownPortal.style.left = `${Math.round(left)}px`;
        dropdownPortal.style.top = `${Math.round(top)}px`;
      }

      function setFocusedOption(idx) {
        if (!flatOptionEls.length) return;
        flatOptionEls.forEach((el) => el.classList.remove('is-focused'));
        focusedOptIdx = Math.max(0, Math.min(flatOptionEls.length - 1, idx));
        const target = flatOptionEls[focusedOptIdx];
        target.classList.add('is-focused');
        target.scrollIntoView({ block: 'nearest' });
      }

      function selectModelInCard(card, value, silent = false) {
        const sel = card.querySelector('.sr-only-select');
        const labelEl = card.querySelector('.trigger-label');
        if (!sel) return;
        sel.value = value;
        const selOpt = sel.selectedOptions?.[0];
        if (labelEl) labelEl.textContent = (selOpt?.textContent) || (modelFormatFn ? modelFormatFn(value, '') : value) || '--';
        if (!silent) sel.dispatchEvent(new Event('change', { bubbles: true }));
        if (!silent && typeof modelChangeCallback === 'function') modelChangeCallback(card.dataset.slot, value);
      }

      function openDropdownForCard(card) {
        if (openCard === card) { closeDropdown(); return; }
        closeDropdown();
        openCard = card;
        const trigger = card.querySelector('.custom-select-trigger');
        const currentVal = card.querySelector('.sr-only-select').value;
        trigger.setAttribute('aria-expanded', 'true');
        card.classList.add('is-dropdown-open');

        portalPanel.innerHTML = '';
        const header = document.createElement('div');
        header.className = 'portal-header';
        header.innerHTML = `<span>${card.dataset.group} · ${card.dataset.tierLabel}</span><span>MODEL</span>`;
        portalPanel.appendChild(header);

        flatOptionEls = [];
        let selectedIdx = 0;
        const activeGroups = liveModelGroups && liveModelGroups.length ? liveModelGroups : MODEL_GROUPS;

        activeGroups.forEach((grp) => {
          const gLabel = document.createElement('div');
          gLabel.className = 'portal-group-label';
          gLabel.dataset.family = grp.label;
          if (!/(NEON|CARBON|HYDROGEN|HELIUM|CLAUDE)/.test(grp.label)) {
            let h = 0;
            for (const ch of grp.label) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
            gLabel.style.color = ['#38bdf8', '#34d399', '#c084fc', '#f472b6', '#fbbf24'][h % 5];
          }
          gLabel.textContent = grp.label;
          portalPanel.appendChild(gLabel);

          grp.items.forEach((item) => {
            const optEl = document.createElement('div');
            optEl.className = 'portal-option';
            optEl.setAttribute('role', 'option');
            optEl.dataset.value = item.value;
            const isSel = item.value === currentVal;
            optEl.setAttribute('aria-selected', isSel ? 'true' : 'false');
            const nameSpan = document.createElement('span');
            nameSpan.className = 'opt-main';
            nameSpan.textContent = item.display || item.value;
            const metaSpan = document.createElement('span');
            metaSpan.className = 'opt-meta';
            metaSpan.innerHTML = `<span class="opt-tag"></span><svg class="opt-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
            metaSpan.querySelector('.opt-tag').textContent = item.tag || '';
            optEl.append(nameSpan, metaSpan);
            const idx = flatOptionEls.length;
            if (isSel) selectedIdx = idx;
            optEl.addEventListener('mouseenter', () => setFocusedOption(idx));
            optEl.addEventListener('click', (e) => {
              e.stopPropagation();
              selectModelInCard(card, item.value);
              const t = card.querySelector('.custom-select-trigger');
              closeDropdown();
              if (t) t.focus();
            });
            portalPanel.appendChild(optEl);
            flatOptionEls.push(optEl);
          });
        });

        dropdownPortal.setAttribute('aria-hidden', 'false');
        portalOpenedAt = performance.now();
        positionPortal(trigger);
        requestAnimationFrame(() => {
          dropdownPortal.classList.add('is-open');
          setFocusedOption(selectedIdx);
        });
      }

      modelCards.forEach((card) => {
        const trigger = card.querySelector('.custom-select-trigger');
        trigger.addEventListener('click', (e) => { e.stopPropagation(); openDropdownForCard(card); });
        trigger.addEventListener('keydown', (e) => {
          if ((e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') && openCard !== card) {
            e.preventDefault();
            openDropdownForCard(card);
          }
        });
        card.addEventListener('mouseenter', () => {
          modelCards.forEach((c) => c.classList.toggle('pair-highlight', c.dataset.tier === card.dataset.tier));
        });
        card.addEventListener('mouseleave', () => modelCards.forEach((c) => c.classList.remove('pair-highlight')));
      });

      document.addEventListener('keydown', (e) => {
        if (docsBackdrop?.classList.contains('is-open')) { if (e.key === 'Escape') closeDocs(); return; }
        if (!openCard) return;
        if (e.key === 'Escape') {
          const t = openCard.querySelector('.custom-select-trigger');
          closeDropdown(); if (t) t.focus();
        } else if (e.key === 'ArrowDown') { e.preventDefault(); setFocusedOption(focusedOptIdx + 1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); setFocusedOption(focusedOptIdx - 1); }
        else if (e.key === 'Home') { e.preventDefault(); setFocusedOption(0); }
        else if (e.key === 'End') { e.preventDefault(); setFocusedOption(flatOptionEls.length - 1); }
        else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          const optEl = flatOptionEls[focusedOptIdx];
          if (optEl) {
            const cardRef = openCard;
            selectModelInCard(cardRef, optEl.dataset.value);
            const t = cardRef.querySelector('.custom-select-trigger');
            closeDropdown(); if (t) t.focus();
          }
        }
      });

      document.addEventListener('click', (e) => {
        if (openCard && !dropdownPortal.contains(e.target) && !openCard.contains(e.target)) closeDropdown();
      });
      window.addEventListener('scroll', (e) => {
        if (!openCard) return;
        if (e.target && dropdownPortal.contains(e.target)) return;
        if (performance.now() - portalOpenedAt < 180) return;
        closeDropdown();
      }, true);

      // =====================================================================
      // 5. VẼ ĐÔI CÁNH TINH THẦN ĐỐI XỨNG 100% BẰNG JS
      // =====================================================================
      const SVG_NS = 'http://www.w3.org/2000/svg';
      function el(tag, attrs = {}) {
        const node = document.createElementNS(SVG_NS, tag);
        Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
        return node;
      }

      function buildFeatherPath(side, sx, sy, angleDeg, length, width, arch) {
        const rad = (angleDeg * Math.PI) / 180;
        const dx = Math.cos(rad) * side, dy = Math.sin(rad);
        const nx = -Math.sin(rad) * side, ny = Math.cos(rad);
        const tipX = sx + dx * length, tipY = sy + dy * length;
        const c1x = sx + dx * (length * 0.34) + nx * (width + arch);
        const c1y = sy + dy * (length * 0.34) + ny * (width + arch);
        const c2x = sx + dx * (length * 0.72) + nx * (width * 0.62 + arch * 0.5);
        const c2y = sy + dy * (length * 0.72) + ny * (width * 0.62 + arch * 0.5);
        const b1x = sx + dx * (length * 0.72) - nx * (width * 0.36 - arch * 0.25);
        const b1y = sy + dy * (length * 0.72) - ny * (width * 0.36 - arch * 0.25);
        const b2x = sx + dx * (length * 0.28) - nx * (width * 0.58 - arch * 0.2);
        const b2y = sy + dy * (length * 0.28) - ny * (width * 0.58 - arch * 0.2);
        const dBody = `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${tipX.toFixed(1)} ${tipY.toFixed(1)} C ${b1x.toFixed(1)} ${b1y.toFixed(1)}, ${b2x.toFixed(1)} ${b2y.toFixed(1)}, ${sx.toFixed(1)} ${sy.toFixed(1)} Z`;
        const dSpine = `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${(sx + dx * (length * 0.48) + nx * (arch * 0.45)).toFixed(1)} ${(sy + dy * (length * 0.48) + ny * (arch * 0.45)).toFixed(1)}, ${tipX.toFixed(1)} ${tipY.toFixed(1)}`;
        return { dBody, dSpine, tipX, tipY };
      }

      function renderSpiritWings() {
        const sRect = stage.getBoundingClientRect();
        const rRect = ringContainer.getBoundingClientRect();
        const W = Math.max(320, sRect.width);
        const H = Math.max(320, sRect.height);
        const cx = rRect.left - sRect.left + rRect.width / 2;
        const cy = rRect.top - sRect.top + rRect.height / 2;
        const rootOffsetX = 118;
        const rootY = cy - 6;
        const leftRootX = cx - rootOffsetX;
        const rightRootX = cx + rootOffsetX;
        const leftTips = [], rightTips = [];

        wingsSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        wingsSvg.innerHTML = '';

        const defs = el('defs');
        const makeGrad = (id, x1, x2) => {
          const g = el('linearGradient', { id, x1, y1: '50%', x2, y2: '45%' });
          if (state === 'low') {
            g.appendChild(el('stop', { offset: '0%', 'stop-color': '#fef3c7', 'stop-opacity': '0.38' }));
            g.appendChild(el('stop', { offset: '34%', 'stop-color': '#fbbf24', 'stop-opacity': '0.28' }));
            g.appendChild(el('stop', { offset: '70%', 'stop-color': '#f97316', 'stop-opacity': '0.18' }));
            g.appendChild(el('stop', { offset: '100%', 'stop-color': '#ef4444', 'stop-opacity': '0.04' }));
          } else if (state === 'empty') {
            g.appendChild(el('stop', { offset: '0%', 'stop-color': '#94a3b8', 'stop-opacity': '0.20' }));
            g.appendChild(el('stop', { offset: '55%', 'stop-color': '#475569', 'stop-opacity': '0.12' }));
            g.appendChild(el('stop', { offset: '100%', 'stop-color': '#1e293b', 'stop-opacity': '0.02' }));
          } else {
            g.appendChild(el('stop', { offset: '0%', 'stop-color': '#e0f2fe', 'stop-opacity': '0.32' }));
            g.appendChild(el('stop', { offset: '34%', 'stop-color': '#38bdf8', 'stop-opacity': '0.22' }));
            g.appendChild(el('stop', { offset: '76%', 'stop-color': '#5c6ef0', 'stop-opacity': '0.12' }));
            g.appendChild(el('stop', { offset: '100%', 'stop-color': '#312e81', 'stop-opacity': '0.02' }));
          }
          return g;
        };

        defs.appendChild(makeGrad('gradLeftWing', '100%', '0%'));
        defs.appendChild(makeGrad('gradRightWing', '0%', '100%'));
        wingsSvg.appendChild(defs);

        const maxSpan = Math.max(120, Math.min(W * 0.46 - rootOffsetX, 440));
        const featherSpecs = [
          { angle: -42, len: 0.56, w: 14, arch: -10, op: 0.24, stroke: 0.34 },
          { angle: -32, len: 0.72, w: 16, arch: -9,  op: 0.26, stroke: 0.38 },
          { angle: -22, len: 0.86, w: 17, arch: -8,  op: 0.28, stroke: 0.40 },
          { angle: -12, len: 0.98, w: 18, arch: -7,  op: 0.28, stroke: 0.44 },
          { angle: -2,  len: 1.00, w: 18, arch: -5,  op: 0.26, stroke: 0.42 },
          { angle: 8,   len: 0.92, w: 17, arch: -4,  op: 0.24, stroke: 0.38 },
          { angle: 18,  len: 0.80, w: 15, arch: -2,  op: 0.21, stroke: 0.32 },
          { angle: 26,  len: 0.68, w: 15, arch: 2,   op: 0.19, stroke: 0.28 },
          { angle: 34,  len: 0.58, w: 14, arch: 3,   op: 0.17, stroke: 0.26 },
          { angle: 42,  len: 0.50, w: 13, arch: 4,   op: 0.15, stroke: 0.24 },
          { angle: -27, len: 0.52, w: 12, arch: -6,  op: 0.15, stroke: 0.24 },
          { angle: -7,  len: 0.68, w: 13, arch: -4,  op: 0.14, stroke: 0.22 },
          { angle: 13,  len: 0.62, w: 13, arch: -1,  op: 0.14, stroke: 0.22 },
          { angle: 50,  len: 0.42, w: 11, arch: 5,   op: 0.13, stroke: 0.22 },
          { angle: 58,  len: 0.36, w: 10, arch: 6,   op: 0.11, stroke: 0.20 },
          { angle: 66,  len: 0.30, w: 9,  arch: 6,   op: 0.10, stroke: 0.18 },
          { angle: 74,  len: 0.25, w: 8,  arch: 6,   op: 0.09, stroke: 0.16 },
          { angle: 82,  len: 0.21, w: 7,  arch: 5,   op: 0.08, stroke: 0.15 }
        ];

        const strokeCol = state === 'low' ? '#fb923c' : (state === 'empty' ? '#64748b' : '#7dd3fc');
        const spineCol = state === 'low' ? '#fef3c7' : (state === 'empty' ? '#94a3b8' : '#e0f2fe');
        const dashAttr = state === 'empty' ? '6 5' : 'none';

        [-1, 1].forEach((side) => {
          const isLeft = side === -1;
          const sx = isLeft ? leftRootX : rightRootX;
          const wingG = el('g', { class: isLeft ? 'wing-group-left' : 'wing-group-right' });
          wingG.style.transformOrigin = `${sx.toFixed(1)}px ${rootY.toFixed(1)}px`;

          const neonOn = gfxOn('neon', 'data-gfx-neon');
          const particlesOn = gfxOn('particles', 'data-gfx-particles');
          featherSpecs.forEach((f, idx) => {
            const p = buildFeatherPath(side, sx, rootY, f.angle, maxSpan * f.len, f.w, f.arch);
            if (idx < 7) {
              (isLeft ? leftTips : rightTips).push({ x: p.tipX, y: p.tipY });
              if (neonOn) {
                // Lightweight vector halo replaces expensive SVG feGaussianBlur filter on animated wing group
                wingG.appendChild(el('path', {
                  d: p.dBody, fill: 'none', stroke: strokeCol,
                  'stroke-width': '3.4', 'stroke-opacity': (f.stroke * 0.22).toFixed(2)
                }));
              }
            }
            wingG.appendChild(el('path', {
              d: p.dBody, fill: isLeft ? 'url(#gradLeftWing)' : 'url(#gradRightWing)', 'fill-opacity': f.op,
              stroke: strokeCol, 'stroke-width': idx < 7 ? '0.9' : '0.65',
              'stroke-opacity': f.stroke, 'stroke-dasharray': dashAttr
            }));
            wingG.appendChild(el('path', {
              d: p.dSpine, fill: 'none', stroke: spineCol,
              'stroke-width': idx < 7 ? '0.75' : '0.45', 'stroke-opacity': f.stroke * 0.85
            }));
            if (particlesOn && state !== 'empty' && (idx === 1 || idx === 3 || idx === 4 || idx === 6)) {
              const sp = el('circle', {
                class: 'wing-spark',
                cx: (p.tipX - side * 6).toFixed(1),
                cy: (p.tipY + (idx % 2 === 0 ? -4 : 5)).toFixed(1),
                r: idx === 3 ? '2' : '1.4',
                fill: spineCol
              });
              sp.style.animationDelay = `${(-idx * 0.9).toFixed(1)}s`;
              wingG.appendChild(sp);
            }
          });

          wingG.appendChild(el('circle', { cx: sx.toFixed(1), cy: rootY.toFixed(1), r: '4.5', fill: spineCol, opacity: state === 'empty' ? '0.45' : '0.88' }));
          wingG.appendChild(el('circle', { cx: sx.toFixed(1), cy: rootY.toFixed(1), r: '12', fill: strokeCol, opacity: state === 'empty' ? '0.08' : '0.2' }));
          wingsSvg.appendChild(wingG);
        });

        geom = { W, H, cx, cy, leftRootX, rightRootX, rootY, leftTips, rightTips };
      }

      // =====================================================================
      // 6. MƯA MÃ NHỊ PHÂN & LỖI (Layer 1)
      // =====================================================================
      let dpr = 1;
      let rainW = window.innerWidth, rainH = window.innerHeight;
      let rainCols = [];
      const RAIN_BITS = ['0', '1', '1010', '0101', '1100', '0011', '1001', '0110', '101010', '001011'];
      const RAIN_ERRS = ['ERROR', 'NULL', '0xDEAD', 'NO_SIG', '503', 'TIMEOUT', 'RETRY', 'SYNC_ERR', 'CONN_LOST', 'MEM_ERR', 'DROP', 'FAIL', 'NaN'];
      const ERROR_SET = new Set(RAIN_ERRS);

      function pickRainToken(errChance) {
        return Math.random() < errChance
          ? RAIN_ERRS[Math.floor(Math.random() * RAIN_ERRS.length)]
          : RAIN_BITS[Math.floor(Math.random() * RAIN_BITS.length)];
      }

      function initRainColumns() {
        rainW = window.innerWidth; rainH = window.innerHeight;
        rainCanvas.width = Math.max(1, Math.floor(rainW * dpr));
        rainCanvas.height = Math.max(1, Math.floor(rainH * dpr));
        rainCanvas.style.width = `${rainW}px`;
        rainCanvas.style.height = `${rainH}px`;
        rCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

        rainCols = [];
        const cfg = EFFECT_LEVELS[resolveEffectiveLevel().level];
        const count = Math.ceil(rainW / cfg.rainSpacing);
        for (let i = 0; i < count; i++) {
          const depth = Math.random();
          rainCols.push({
            x: i * cfg.rainSpacing + (Math.random() - 0.5) * 10,
            y: Math.random() * rainH,
            speed: (40 + depth * 86) * cfg.rainSpeedMul,
            fontSize: Math.round(10 + depth * 3),
            depth,
            len: 7 + Math.floor(Math.random() * 14),
            tokens: Array.from({ length: 22 }, () => pickRainToken(cfg.errChance))
          });
        }
      }

      function resizeStage() {
        const rect = stage.getBoundingClientRect();
        dpr = 1;
        const w = Math.max(1, Math.floor(rect.width * dpr));
        const h = Math.max(1, Math.floor(rect.height * dpr));

        waterCanvas.width = w; waterCanvas.height = h;
        waterCanvas.style.width = `${rect.width}px`;
        waterCanvas.style.height = `${rect.height}px`;
        wCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

        arcCanvas.width = w; arcCanvas.height = h;
        arcCanvas.style.width = `${rect.width}px`;
        arcCanvas.style.height = `${rect.height}px`;
        aCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

        renderSpiritWings();
        refreshCoreMetrics();
        initRainColumns();
        if (openCard) closeDropdown();
      }

      const ro = new ResizeObserver(() => resizeStage());
      ro.observe(stage);
      window.addEventListener('resize', resizeStage);

      let tearTimer = 0;
      let wasRainDirty = false;
      function drawBinaryRain(dt) {
        if (!document.body.classList.contains('spirit-cli-active') || state !== 'empty' || !gfxOn('particles', 'data-gfx-particles')) {
          if (wasRainDirty) { rCtx.clearRect(0, 0, rainW, rainH); wasRainDirty = false; }
          return;
        }
        rCtx.clearRect(0, 0, rainW, rainH);
        wasRainDirty = true;
        const { level } = resolveEffectiveLevel();
        const cfg = EFFECT_LEVELS[level];
        const density = (effectMode === 'auto' || effectMode === 'high' || effectMode === 'critical')
          ? getOfflineDensity() : (level === 'light' ? 0.35 : 0.65);

        const activeCols = Math.max(4, Math.floor(rainCols.length * density));
        const cLeft = rainW * 0.22, cRight = rainW * 0.78;
        rCtx.save();
        rCtx.textAlign = 'center';
        for (let i = 0; i < activeCols; i++) {
          const col = rainCols[i];
          if (!isPaused) {
            col.y += col.speed * (0.75 + density * 0.45) * dt;
            if (col.y - col.len * (col.fontSize + 4) > rainH + 40) {
              col.y = -Math.random() * 140;
              col.tokens[0] = pickRainToken(cfg.errChance);
            }
          }
          const depthAlpha = (0.28 + col.depth * 0.48) * (col.x > cLeft && col.x < cRight ? 0.36 : 0.94);
          rCtx.font = `600 ${col.fontSize}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
          for (let k = 0; k < col.len; k++) {
            const ty = col.y - k * (col.fontSize + 5);
            if (ty < -20 || ty > rainH + 20) continue;
            if (!isPaused && Math.random() < 0.015) {
              const t = col.tokens[k % col.tokens.length];
              if (!ERROR_SET.has(t)) col.tokens[k % col.tokens.length] = t.includes('0') ? t.replace('0', '1') : t.replace('1', '0');
            }
            const token = col.tokens[k % col.tokens.length];
            const isErr = ERROR_SET.has(token);
            rCtx.globalAlpha = depthAlpha * Math.max(0.06, 1 - k / col.len);
            rCtx.fillStyle = k === 0 ? (isErr ? '#ffe4e6' : '#cffafe') : (isErr ? (k < 4 ? '#ff3b5c' : '#fb7185') : (k < 4 ? '#38bdf8' : '#64748b'));
            rCtx.fillText(token, col.x, ty);
          }
        }
        if (!isPaused) {
          tearTimer -= dt;
          if (tearTimer <= 0 && Math.random() < cfg.tearChance * (0.6 + density)) {
            tearTimer = 0.08 + Math.random() * 0.14;
            rCtx.globalAlpha = 0.24;
            rCtx.fillStyle = Math.random() < 0.5 ? '#ff3b5c' : '#38bdf8';
            rCtx.fillRect(0, Math.random() * rainH, rainW, 1.5 + Math.random() * 4);
          }
        }
        rCtx.restore();
      }

      // =====================================================================
      // 7. LIQUID WATER RIBBON PHYSICS (Layer 2 - KHÔNG ĐƯỜNG KẺ TĨNH)
      // =====================================================================
      const waterPulses = [];
      const waterDroplets = [];
      const waterRipples = [];
      let pulseSeq = 0;

      function getTargetAnchor() {
        const sRect = stage.getBoundingClientRect();
        const card = getActiveCard() || modelCards[1];
        const cRect = card.getBoundingClientRect();
        const isLeft = card.dataset.side === 'left';
        return {
          x: (isLeft ? cRect.right : cRect.left) - sRect.left,
          y: cRect.top - sRect.top + cRect.height / 2,
          isLeft
        };
      }

      function buildRoutedWaypoints(startPt, startAngleRad, rootPt, targetPt, isLeftTarget, coreCenterPt, safeRadius) {
        const pts = [];
        const emitterIsLeft = Math.cos(startAngleRad) < 0;
        const needDetour = emitterIsLeft !== isLeftTarget;

        if (needDetour) {
          const goalAngle = isLeftTarget ? Math.PI : 0;
          let diff = goalAngle - startAngleRad;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          pts.push(startPt);
          const steps = 18;
          for (let i = 1; i <= steps; i++) {
            const a = startAngleRad + diff * (i / steps);
            pts.push({ x: coreCenterPt.x + Math.cos(a) * safeRadius, y: coreCenterPt.y + Math.sin(a) * safeRadius });
          }
          pts.push(rootPt);
        } else {
          const p1 = { x: startPt.x + Math.cos(startAngleRad) * 28, y: startPt.y + Math.sin(startAngleRad) * 28 };
          pts.push(startPt);
          for (let i = 1; i <= 14; i++) {
            const t = i / 14, m = 1 - t;
            pts.push({
              x: m * m * startPt.x + 2 * m * t * p1.x + t * t * rootPt.x,
              y: m * m * startPt.y + 2 * m * t * p1.y + t * t * rootPt.y
            });
          }
        }

        const mid = { x: (rootPt.x + targetPt.x) / 2, y: (rootPt.y + targetPt.y) / 2 + (isLeftTarget ? -10 : 10) };
        for (let i = 1; i <= 12; i++) {
          const t = i / 12, m = 1 - t;
          pts.push({
            x: m * m * rootPt.x + 2 * m * t * mid.x + t * t * targetPt.x,
            y: m * m * rootPt.y + 2 * m * t * mid.y + t * t * targetPt.y
          });
        }
        return pts;
      }

      /** Tính chiều dài cung lũy tích để lấy mẫu đều theo arc-length */
      function buildArcLengthTable(pts) {
        const cum = [0];
        let total = 0;
        for (let i = 1; i < pts.length; i++) {
          total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
          cum.push(total);
        }
        return { cum, total: Math.max(1, total) };
      }

      function sampleArcTable(pts, table, frac) {
        const targetLen = Math.max(0, Math.min(1, frac)) * table.total;
        let lo = 0, hi = table.cum.length - 1;
        while (lo < hi - 1) {
          const mid = (lo + hi) >> 1;
          if (table.cum[mid] <= targetLen) lo = mid; else hi = mid;
        }
        const segLen = Math.max(0.0001, table.cum[hi] - table.cum[lo]);
        const t = (targetLen - table.cum[lo]) / segLen;
        return {
          x: pts[lo].x + (pts[hi].x - pts[lo].x) * t,
          y: pts[lo].y + (pts[hi].y - pts[lo].y) * t
        };
      }

      /** Kích hoạt một đợt xung nước real-time */
      function triggerPulse(kind = '5h', opts = {}) {
        if (state === 'empty' || !gfxOn('energy', 'data-gfx-energy')) return false;
        const isWeek = kind === 'week';
        pulseSeq += 1;
        waterPulses.push({
          id: pulseSeq,
          kind: isWeek ? 'week' : '5h',
          seed: Math.random() * 100,
          head: 0.0,
          tail: - (isWeek ? 0.52 : 0.44),
          speed: isWeek ? 0.52 : 0.66,
          baseHalfWidth: (isWeek ? 9.5 : 7.8) * (opts.power || 1),
          rootHit: false,
          cardHit: false
        });
        updateStatusChip();
        ensureAnimate();
        return true;
      }

      /** Vẽ 1 dải lụa nước tinh thần gồm 5 lớp vật liệu đóng kín */
      function drawLiquidWaterRibbon(pulse, basePts, table, tSec) {
        const segStart = Math.max(0, pulse.tail);
        const segEnd = Math.min(1, pulse.head);
        if (segEnd - segStart < 0.015) return;

        const colors = computeArcColors(pulse.kind, pulse.kind === 'week' ? weekQuota : hourQuota, state);
        const N = 64;
        const centerPts = [];

        for (let i = 0; i <= N; i++) {
          const s = i / N; // 0 = đuôi, 1 = đầu
          const f = segStart + (segEnd - segStart) * s;
          const p = sampleArcTable(basePts, table, f);
          centerPts.push({ x: p.x, y: p.y, s, f });
        }

        const upper = [];
        const lower = [];
        const crestPts = [];
        const filA = [];
        const filB = [];

        for (let i = 0; i <= N; i++) {
          const pPrev = centerPts[Math.max(0, i - 1)];
          const pNext = centerPts[Math.min(N, i + 1)];
          const tx = pNext.x - pPrev.x;
          const ty = pNext.y - pPrev.y;
          const len = Math.hypot(tx, ty) || 1;
          const nx = -ty / len;
          const ny = tx / len;

          const s = centerPts[i].s;
          // Ghim chặt meander = 0 tại hai đầu mút (sin(s * PI))
          const pin = Math.sin(s * Math.PI);
          const meander = (Math.sin(s * 9.5 - tSec * 4.2 + pulse.seed) * 4.5 +
                           Math.sin(s * 17 - tSec * 6.8 + pulse.seed * 1.4) * 2.1) * pin;

          // Biên dạng giọt nước: đầu tròn căng nước (~72%), đuôi thuôn nhọn về 0
          const envelope = Math.pow(s, 0.58) * Math.pow(Math.max(0, 1 - s), 0.28) * 1.65;
          const headCap = s > 0.72 ? Math.cos(((s - 0.72) / 0.28) * (Math.PI / 2)) * 0.45 + 0.55 : 1;
          const swell = 1 + 0.28 * Math.sin(s * 22 - tSec * 6.5 + pulse.seed)
                          + 0.16 * Math.sin(s * 39 - tSec * 10.2 + pulse.seed * 1.7);
          const halfW = Math.max(0.2, pulse.baseHalfWidth * envelope * headCap * swell);

          const cx = centerPts[i].x + nx * meander;
          const cy = centerPts[i].y + ny * meander;

          upper.push({ x: cx + nx * halfW, y: cy + ny * halfW });
          lower.push({ x: cx - nx * halfW, y: cy - ny * halfW });

          crestPts.push({ x: cx + nx * (halfW * 0.34), y: cy + ny * (halfW * 0.34) });
          filA.push({ x: cx + nx * Math.sin(s * 18 - tSec * 8.4 + pulse.seed) * halfW * 0.48, y: cy + ny * Math.sin(s * 18 - tSec * 8.4 + pulse.seed) * halfW * 0.48 });
          filB.push({ x: cx - nx * Math.sin(s * 14 - tSec * 6.2 + pulse.seed * 2.1) * halfW * 0.42, y: cy - ny * Math.sin(s * 14 - tSec * 6.2 + pulse.seed * 2.1) * halfW * 0.42 });
        }

        const buildClosedRibbon = (scale = 1) => {
          wCtx.beginPath();
          for (let i = 0; i <= N; i++) {
            const ux = upper[i].x, uy = upper[i].y;
            const lx = lower[i].x, ly = lower[i].y;
            const mx = (ux + lx) * 0.5, my = (uy + ly) * 0.5;
            const px = mx + (ux - mx) * scale;
            const py = my + (uy - my) * scale;
            if (i === 0) wCtx.moveTo(px, py); else wCtx.lineTo(px, py);
          }
          for (let i = N; i >= 0; i--) {
            const ux = upper[i].x, uy = upper[i].y;
            const lx = lower[i].x, ly = lower[i].y;
            const mx = (ux + lx) * 0.5, my = (uy + ly) * 0.5;
            wCtx.lineTo(mx + (lx - mx) * scale, my + (ly - my) * scale);
          }
          wCtx.closePath();
        };

        const tailPt = centerPts[0];
        const headPt = centerPts[N];

        // (a) Hào quang nước tán xạ rộng mềm mại (outer caustic wake)
        wCtx.save();
        wCtx.globalCompositeOperation = 'lighter';
        const wakeGrad = wCtx.createLinearGradient(tailPt.x, tailPt.y, headPt.x, headPt.y);
        wakeGrad.addColorStop(0, 'rgba(0,0,0,0)');
        wakeGrad.addColorStop(0.55, colors.waterOuter);
        wakeGrad.addColorStop(1, colors.waterOuter);
        wCtx.fillStyle = wakeGrad;
        buildClosedRibbon(2.15);
        wCtx.fill();
        wCtx.restore();

        // (b) Thân nước tinh thần chính dạng polygon đóng đồng màu vòng phát
        wCtx.save();
        const bodyGrad = wCtx.createLinearGradient(tailPt.x, tailPt.y, headPt.x, headPt.y);
        bodyGrad.addColorStop(0, 'rgba(0,0,0,0)');
        bodyGrad.addColorStop(0.28, colors.waterOuter);
        bodyGrad.addColorStop(0.76, colors.waterBody);
        bodyGrad.addColorStop(1, colors.main);
        wCtx.fillStyle = bodyGrad;
        buildClosedRibbon(1.0);
        wCtx.fill();
        wCtx.restore();

        // (c) 2 sợi dòng chảy uốn lượn bên trong (internal moving filaments)
        const drawFilament = (ptsArr, width, alpha) => {
          wCtx.save();
          wCtx.globalCompositeOperation = 'lighter';
          wCtx.beginPath();
          for (let i = 0; i < ptsArr.length; i++) {
            if (i === 0) wCtx.moveTo(ptsArr[i].x, ptsArr[i].y);
            else wCtx.lineTo(ptsArr[i].x, ptsArr[i].y);
          }
          wCtx.strokeStyle = colors.filament;
          wCtx.lineWidth = width;
          wCtx.lineCap = 'round';
          wCtx.globalAlpha = alpha;
          wCtx.stroke();
          wCtx.restore();
        };
        drawFilament(filA, 1.8, 0.55);
        drawFilament(filB, 1.2, 0.42);

        // (d) Dải highlight bóng nước sáng trắng-xanh trên đỉnh gợn sóng (specular wet crests)
        wCtx.save();
        wCtx.globalCompositeOperation = 'lighter';
        const specGrad = wCtx.createLinearGradient(tailPt.x, tailPt.y, headPt.x, headPt.y);
        specGrad.addColorStop(0, 'rgba(255,255,255,0)');
        specGrad.addColorStop(0.55, colors.waterSpec);
        specGrad.addColorStop(1, '#ffffff');
        wCtx.strokeStyle = specGrad;
        wCtx.lineWidth = 2.0;
        wCtx.lineCap = 'round';
        wCtx.beginPath();
        for (let i = Math.floor(N * 0.22); i <= N; i++) {
          if (i === Math.floor(N * 0.22)) wCtx.moveTo(crestPts[i].x, crestPts[i].y);
          else wCtx.lineTo(crestPts[i].x, crestPts[i].y);
        }
        wCtx.stroke();
        wCtx.restore();

        // (e) Giọt nước nhỏ tách dòng bay lơ lửng quanh thân sóng
        if (!isPaused && Math.random() < 0.35) {
          const idx = Math.floor(N * (0.35 + Math.random() * 0.55));
          const p = centerPts[idx];
          waterDroplets.push({
            x: p.x + (Math.random() - 0.5) * 14,
            y: p.y + (Math.random() - 0.5) * 14,
            vx: (Math.random() - 0.5) * 18,
            vy: (Math.random() - 0.5) * 18,
            life: 0.38 + Math.random() * 0.34,
            maxLife: 0.72,
            r: 1.2 + Math.random() * 1.9,
            color: colors.waterSpec,
            glow: colors.main
          });
        }
      }

      // =====================================================================
      // 8. HỒ QUANG ĐIỆN & TIA LỬA (Layer 3)
      // =====================================================================
      const activeArcs = [];
      const sparkParticles = [];
      let arcBurstTimer = 0, flashAlpha = 0, jitterTime = 0, jitterAmp = 0;

      function buildLightningPoints(x1, y1, x2, y2, displace, depth) {
        let pts = [{ x: x1, y: y1 }, { x: x2, y: y2 }];
        let d = displace;
        for (let iter = 0; iter < depth; iter++) {
          const next = [];
          for (let i = 0; i < pts.length - 1; i++) {
            const p0 = pts[i], p1 = pts[i + 1];
            const mx = (p0.x + p1.x) / 2, my = (p0.y + p1.y) / 2;
            const dx = p1.x - p0.x, dy = p1.y - p0.y;
            const len = Math.hypot(dx, dy) || 1;
            const off = (Math.random() - 0.5) * 2 * d;
            next.push(p0, { x: mx + (-dy / len) * off, y: my + (dx / len) * off });
          }
          next.push(pts[pts.length - 1]);
          pts = next;
          d *= 0.52;
        }
        return pts;
      }

      function spawnArc(x1, y1, x2, y2, opts = {}) {
        const displace = opts.displace ?? 16, depth = opts.depth ?? 4;
        const life = opts.life ?? (0.1 + Math.random() * 0.14);
        const width = opts.width ?? 1.8, forks = opts.forks ?? 1;
        const pts = buildLightningPoints(x1, y1, x2, y2, displace, depth);
        activeArcs.push({ pts, life, maxLife: life, width });
        for (let f = 0; f < forks; f++) {
          if (pts.length < 5) break;
          const origin = pts[Math.floor(pts.length * (0.25 + Math.random() * 0.5))];
          const ang = Math.atan2(y2 - y1, x2 - x1) + (Math.random() - 0.5) * 1.5;
          const len = 24 + Math.random() * 44;
          const fPts = buildLightningPoints(origin.x, origin.y, origin.x + Math.cos(ang) * len, origin.y + Math.sin(ang) * len, displace * 0.58, Math.max(2, depth - 1));
          activeArcs.push({ pts: fPts, life: life * 0.78, maxLife: life * 0.78, width: width * 0.65 });
        }
      }

      function spawnSparks(x, y, count) {
        for (let i = 0; i < count; i++) {
          const ang = Math.random() * Math.PI * 2, spd = 48 + Math.random() * 155;
          sparkParticles.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 20, life: 0.25 + Math.random() * 0.36, maxLife: 0.61, size: 1.2 + Math.random() * 1.6 });
        }
      }

      function triggerArcBurst(forceHeavy = false) {
        if (!gfxOn('energy', 'data-gfx-energy')) return;
        const { level } = resolveEffectiveLevel();
        const cfg = EFFECT_LEVELS[level];
        const heavy = forceHeavy || Math.random() < cfg.heavyChance;
        const sRect = stage.getBoundingClientRect();
        const cx = geom.cx, cy = geom.cy;

        const nCorona = heavy ? cfg.coronaCount + 1 : cfg.coronaCount;
        for (let i = 0; i < nCorona; i++) {
          const r = Math.random() < 0.5 ? 106 : 82;
          const a1 = Math.random() * Math.PI * 2;
          const a2 = a1 + (0.45 + Math.random() * 0.8) * (Math.random() < 0.5 ? 1 : -1);
          spawnArc(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, cx + Math.cos(a2) * (r + (heavy ? 24 : 12)), cy + Math.sin(a2) * (r + (heavy ? 24 : 12)), {
            displace: heavy ? 18 : 12, depth: level === 'critical' ? 5 : 4, width: heavy ? 2.2 : 1.5, forks: cfg.forks
          });
        }
        const sideLeft = Math.random() < 0.5;
        ensureAnimate();
        const rx = sideLeft ? geom.leftRootX : geom.rightRootX;
        spawnArc(cx + (sideLeft ? -90 : 90), cy + (Math.random() - 0.5) * 34, rx, geom.rootY + (Math.random() - 0.5) * 16, {
          displace: heavy ? 20 : 14, depth: 4, width: heavy ? 2.5 : 1.8, forks: cfg.forks
        });
        spawnSparks(rx, geom.rootY, cfg.sparkCount);

        if (geom.leftTips.length > 0 && (heavy || level !== 'light')) {
          const tips = Math.random() < 0.5 ? geom.leftTips : geom.rightTips;
          const idx = Math.floor(Math.random() * Math.max(1, tips.length - 1));
          if (tips[idx] && tips[idx + 1]) {
            spawnArc(tips[idx].x, tips[idx].y, tips[idx + 1].x, tips[idx + 1].y, { displace: 12, depth: 3, width: 1.4, forks: 1 });
          }
        }
        const card = (Math.random() < 0.68 && getActiveCard()) ? getActiveCard() : modelCards[Math.floor(Math.random() * modelCards.length)];
        const cRect = card.getBoundingClientRect();
        const px = (cRect.left - sRect.left) + Math.random() * cRect.width;
        const py = Math.random() < 0.5 ? (cRect.top - sRect.top) : (cRect.bottom - sRect.top);
        spawnArc(px, py, px + (Math.random() - 0.5) * 48, py + (Math.random() - 0.5) * 34, { displace: 9, depth: 3, width: 1.3, forks: level === 'critical' ? 1 : 0 });
        spawnSparks(px, py, cfg.sparkCount);

        flashAlpha = heavy ? cfg.flashAlpha : cfg.flashAlpha * 0.55;
        jitterTime = cfg.jitterTime;
        jitterAmp = heavy ? cfg.jitterAmp * 1.25 : cfg.jitterAmp;
      }

      function drawArc3Pass(pts, alpha, baseW) {
        const strokePath = () => {
          aCtx.beginPath();
          for (let i = 0; i < pts.length; i++) {
            if (i === 0) aCtx.moveTo(pts[i].x, pts[i].y); else aCtx.lineTo(pts[i].x, pts[i].y);
          }
          aCtx.stroke();
        };
        aCtx.save();
        aCtx.globalCompositeOperation = 'lighter';
        aCtx.lineCap = 'round'; aCtx.lineJoin = 'round';
        aCtx.strokeStyle = '#ff2e2e'; aCtx.lineWidth = baseW * 4.5; aCtx.globalAlpha = alpha * 0.28; strokePath();
        aCtx.strokeStyle = '#ff9f1c'; aCtx.lineWidth = baseW * 2.0; aCtx.globalAlpha = alpha * 0.78; strokePath();
        aCtx.strokeStyle = '#fffbe6'; aCtx.lineWidth = Math.max(0.8, baseW * 0.72); aCtx.globalAlpha = alpha; strokePath();
        aCtx.restore();
      }

      // =====================================================================
      // 9. CẬP NHẬT GIAO DIỆN ĐỒNG MÀU & CHIP TRẠNG THÁI
      // =====================================================================
      function updateStatusChip() {
        if (state === 'empty') {
          statusChipText.textContent = t("cyber.signal_lost_not_signed_in");
          return;
        }
        const streaming = waterPulses.length > 0;
        if (state === 'low') {
          statusChipText.textContent = streaming
            ? t("cyber.running_low_model", { model: getActiveModelName() })
            : t("cyber.running_low_warn");
          return;
        }
        statusChipText.textContent = streaming
          ? t("cyber.supplying_energy")
          : t("cyber.waiting_energy");
      }

      function updateEffectiveLabels() {
        const { level, capped } = resolveEffectiveLevel();
        if (effectiveBadge) {
          effectiveBadge.textContent = capped ? t("cyber.effective_capped", { level: t(EFFECT_LABEL_KEYS[level]) }) : t("cyber.effective_normal", { level: t(EFFECT_LABEL_KEYS[level]) });
          effectiveBadge.className = `effective-badge lv-${level}`;
        }
        if (offlinePill) {
          if (state === 'empty') {
            offlinePill.style.display = 'inline-block';
            offlinePill.textContent = t("cyber.data_lost_sec", { sec: String(Math.floor(offlineSeconds)).padStart(2, '0') });
          } else {
            offlinePill.style.display = 'none';
          }
        }
        updateStatusChip();
      }

      function updateUI() {
        const { tipWX, tipWY, tip5X, tip5Y } = getEmitterCoordsInSvg();
        const wkColors = computeArcColors('week', weekQuota, state);
        const hrColors = computeArcColors('5h', hourQuota, state);

        // Đồng bộ CSS variables (màu chữ, glow, chấm màu pill, viền pill)
        rootEl.style.setProperty('--week-text', wkColors.text);
        rootEl.style.setProperty('--week-glow', wkColors.glowRgba);
        rootEl.style.setProperty('--week-pill-border', wkColors.pillBorder);
        rootEl.style.setProperty('--hour-text', hrColors.text);
        rootEl.style.setProperty('--hour-glow', hrColors.glowRgba);
        rootEl.style.setProperty('--hour-pill-border', hrColors.pillBorder);

        // Đồng bộ gradient SVG vòng tròn
        gradWeekStop0.setAttribute('stop-color', wkColors.deep);
        gradWeekStop1.setAttribute('stop-color', wkColors.tip);
        gradHourStop0.setAttribute('stop-color', hrColors.deep);
        gradHourStop1.setAttribute('stop-color', hrColors.tip);

        if (weekSlider) weekSlider.value = Math.round(weekQuota);
        if (hourSlider) hourSlider.value = Math.round(hourQuota);
        if (weekReadout) weekReadout.textContent = `${Math.round(weekQuota)}%`;
        if (hourReadout) hourReadout.textContent = `${Math.round(hourQuota)}%`;

        if (state === 'empty') {
          coreWeekVal.textContent = '00%';
          coreHourVal.textContent = '00%';
          pillWeekVal.textContent = '00%';
          pillHourVal.textContent = '00%';
          arcWeek.setAttribute('d', '');
          arcHour.setAttribute('d', '');
        } else {
          const wText = `${Math.round(weekQuota)}%`;
          const hText = `${Math.round(hourQuota)}%`;
          coreWeekVal.textContent = wText;
          coreHourVal.textContent = hText;
          pillWeekVal.textContent = wText;
          pillHourVal.textContent = hText;

          arcWeek.setAttribute('d', describeClockArc(CX, CY, R_WEEK, weekQuota));
          arcHour.setAttribute('d', describeClockArc(CX, CY, R_HOUR, hourQuota));

          emitterWeekGroup.setAttribute('transform', `translate(${tipWX.toFixed(2)}, ${tipWY.toFixed(2)})`);
          emitterHourGroup.setAttribute('transform', `translate(${tip5X.toFixed(2)}, ${tip5Y.toFixed(2)})`);

          emitterWeekPulse.setAttribute('stroke', wkColors.main);
          emitterWeekHalo.setAttribute('fill', wkColors.glowRgba);
          emitterWeekCore.setAttribute('fill', wkColors.coreDot);

          emitterHourPulse.setAttribute('stroke', hrColors.main);
          emitterHourHalo.setAttribute('fill', hrColors.glowRgba);
          emitterHourCore.setAttribute('fill', hrColors.coreDot);
        }
        updateEffectiveLabels();
      }

      function syncActiveSlotCard() {
        modelCards.forEach((c) => {
          const isAct = c.dataset.slot === activeSlot;
          c.classList.toggle('is-energized', isAct);
          if (!isAct) c.classList.remove('is-streaming-hit', 'is-streaming-week');
        });
        updateUI();
      }

      function setState(nextState, { keepQuotas = false } = {}) {
        state = nextState;
        body.setAttribute('data-state', state);
        stateBtns.forEach((b) => b.classList.toggle('is-selected', b.dataset.stateBtn === state));

        if (state === 'normal') {
          if (!keepQuotas) {
            if (weekQuota <= 25) weekQuota = 72;
            if (hourQuota <= 25) hourQuota = 85;
          }
          flashOverlay.style.opacity = '0';
          ringContainer.style.transform = '';
        } else if (state === 'low') {
          if (!keepQuotas && weekQuota > 25 && hourQuota > 25) {
            weekQuota = 12;
            hourQuota = 11;
          }
          triggerArcBurst(true);
        } else {
          waterPulses.length = 0;
          waterDroplets.length = 0;
          flashOverlay.style.opacity = '0';
          ringContainer.style.transform = '';
          initRainColumns();
        }
        renderSpiritWings();
        updateUI();
        ensureAnimate();
      }

      function syncLowStateFromQuotas() {
        if (state === 'empty') return false;
        const shouldBeLow = weekQuota <= 25 || hourQuota <= 25;
        if (shouldBeLow && state !== 'low') {
          setState('low', { keepQuotas: true });
          return true;
        }
        if (!shouldBeLow && state === 'low') {
          setState('normal', { keepQuotas: true });
          return true;
        }
        return false;
      }

      function setAutoPulse(enabled) {
        autoPulseEnabled = Boolean(enabled);
        if (autoPulseBtn) {
          autoPulseBtn.textContent = t(autoPulseEnabled ? "cyber.auto_pulse_on" : "cyber.auto_pulse_off");
          autoPulseBtn.classList.toggle('is-selected', autoPulseEnabled);
        }
        ensureAnimate();
      }

      function setIntensity(level, isAuto = false) {
        effectMode = isAuto ? 'auto' : level;
        if (effectSelect) effectSelect.value = effectMode;
        initRainColumns();
        updateEffectiveLabels();
        if (state === 'low') triggerArcBurst(effectMode === 'critical');
      }

      const getErrLabels = () => ['NO SIGNAL', 'ERROR', t('cyber.err_label_signal_lost')];
      let errIdx = 0;
      setInterval(() => {
        if (state === 'empty' && !isPaused) {
          offlineSeconds += 1;
          const errLabels = getErrLabels();
          errIdx = (errIdx + 1) % errLabels.length;
          if (glitchTag) glitchTag.textContent = errLabels[errIdx];
          updateEffectiveLabels();
        }
      }, 1000);

      // Thanh điều khiển tùy chọn (chỉ gắn khi tồn tại trong DOM)
      stateBtns.forEach((b) => b.addEventListener('click', () => setState(b.dataset.stateBtn)));
      effectSelect?.addEventListener('change', () => setIntensity(effectSelect.value, effectSelect.value === 'auto'));
      autoPulseBtn?.addEventListener('click', () => setAutoPulse(!autoPulseEnabled));
      document.getElementById('surge5hBtn')?.addEventListener('click', () => { if (state !== 'empty') triggerPulse('5h', { power: 1.05 }); });
      document.getElementById('surgeWeekBtn')?.addEventListener('click', () => {
        if (state === 'empty') return;
        weekQuota = Math.max(0, weekQuota - 1);
        syncLowStateFromQuotas(); updateUI(); triggerPulse('week', { power: 1.15 });
      });
      weekSlider?.addEventListener('input', () => {
        const nextVal = Number(weekSlider.value), decreased = nextVal < weekQuota;
        weekQuota = nextVal; syncLowStateFromQuotas(); updateUI();
        if (decreased && performance.now() - lastSliderWeekPulse > 280) { lastSliderWeekPulse = performance.now(); triggerPulse('week', { power: 0.95 }); }
        if (state === 'low') triggerArcBurst(weekQuota <= 2 || hourQuota <= 2);
      });
      hourSlider?.addEventListener('input', () => {
        const nextVal = Number(hourSlider.value), decreased = nextVal < hourQuota;
        hourQuota = nextVal; syncLowStateFromQuotas(); updateUI();
        if (decreased && performance.now() - lastSlider5hPulse > 220) { lastSlider5hPulse = performance.now(); triggerPulse('5h', { power: 0.95 }); }
        if (state === 'low') triggerArcBurst(weekQuota <= 2 || hourQuota <= 2);
      });
      document.getElementById('testArcBtn')?.addEventListener('click', () => triggerArcBurst(true));

      const pauseBtn = document.getElementById('pauseBtn');
      const setPaused = (val) => {
        isPaused = Boolean(val);
        body.classList.toggle('is-paused', isPaused);
        if (pauseBtn) { pauseBtn.textContent = t(isPaused ? "cyber.resume" : "cyber.pause"); pauseBtn.classList.toggle('is-selected', isPaused); }
        ensureAnimate();
      };
      pauseBtn?.addEventListener('click', () => setPaused(!isPaused));

      const resetAll = () => {
        weekQuota = 72; hourQuota = 85; offlineSeconds = 0; activeSlot = null;
        waterPulses.length = 0; waterDroplets.length = 0; waterRipples.length = 0;
        setIntensity('auto', true); setAutoPulse(false); setPaused(false); setState('normal');
        syncActiveSlotCard(); auto5hTimer = 0.35; autoWeekTimer = 17.5;
      };
      document.getElementById('resetBtn')?.addEventListener('click', resetAll);

      const docsBackdrop = document.getElementById('docsBackdrop');
      const openDocs = () => docsBackdrop?.classList.add('is-open');
      const closeDocs = () => docsBackdrop?.classList.remove('is-open');
      document.getElementById('openDocsBtn')?.addEventListener('click', openDocs);
      document.getElementById('closeDocsBtn')?.addEventListener('click', closeDocs);
      docsBackdrop?.addEventListener('click', (e) => { if (e.target === docsBackdrop) closeDocs(); });

      // =====================================================================
      // 10. VÒNG LẶP 60FPS TỔNG HỢP
      // =====================================================================
      let lastNow = performance.now();
      let wasWaterDirty = false;
      let wasArcDirty = false;
      let animRafId = 0;
      let isStageVisible = true;
      let vortexStageRect = null;

      if (typeof IntersectionObserver !== 'undefined' && stage) {
        const spiritSection = document.getElementById('spirit-core-section') || stage;
        const stageObs = new IntersectionObserver((entries) => {
          isStageVisible = Boolean(entries[0]?.isIntersecting);
          spiritSection?.classList.toggle('is-offscreen', !isStageVisible);
          if (isStageVisible) ensureAnimate();
        }, { threshold: 0.01 });
        stageObs.observe(stage);
      }

      function needsAnimate() {
        if (document.hidden || !document.body.classList.contains('spirit-cli-active') || document.body.classList.contains('is-gfx-modal-open')) return false;
        const particlesOn = gfxOn('particles', 'data-gfx-particles');
        const energyOn = gfxOn('energy', 'data-gfx-energy');
        if (state === 'empty') return particlesOn || energyOn;
        if (!isStageVisible || !energyOn) return false;
        return (
          (state === 'low' && !isPaused) ||
          (autoPulseEnabled && !isPaused) ||
          waterPulses.length > 0 ||
          waterDroplets.length > 0 ||
          waterRipples.length > 0 ||
          activeArcs.length > 0 ||
          sparkParticles.length > 0 ||
          flashAlpha > 0.01 ||
          jitterTime > 0
        );
      }

      function ensureAnimate() {
        if (!animRafId && needsAnimate()) {
          lastNow = performance.now();
          animRafId = requestAnimationFrame(animate);
        }
      }

      document.addEventListener('visibilitychange', () => { if (!document.hidden) ensureAnimate(); });
      window.addEventListener('cli-tab-active', ensureAnimate);
      window.addEventListener('cyber-gfx-change', () => {
        syncSpiritMotes();
        renderSpiritWings();
        if (!gfxOn('energy', 'data-gfx-energy')) {
          waterPulses.length = 0; waterDroplets.length = 0; waterRipples.length = 0;
          activeArcs.length = 0; sparkParticles.length = 0; flashAlpha = 0; jitterTime = 0;
          if (flashOverlay) flashOverlay.style.opacity = '0';
          if (ringContainer) ringContainer.style.transform = '';
          if (wasWaterDirty) { wCtx.clearRect(0, 0, geom.W, geom.H); wasWaterDirty = false; }
          if (wasArcDirty) { aCtx.clearRect(0, 0, geom.W, geom.H); wasArcDirty = false; }
        }
        if (!gfxOn('particles', 'data-gfx-particles') && wasRainDirty) {
          rCtx.clearRect(0, 0, rainW, rainH); wasRainDirty = false;
        }
        ensureAnimate();
      });

      function animate(now) {
        if (!needsAnimate()) {
          if (wasWaterDirty) { wCtx.clearRect(0, 0, geom.W, geom.H); wasWaterDirty = false; }
          if (wasArcDirty) { aCtx.clearRect(0, 0, geom.W, geom.H); wasArcDirty = false; }
          if (wasRainDirty && (state !== 'empty' || !document.body.classList.contains('spirit-cli-active') || !gfxOn('particles', 'data-gfx-particles'))) {
            rCtx.clearRect(0, 0, rainW, rainH);
            wasRainDirty = false;
          }
          animRafId = 0;
          return;
        }
        const highBurst = activeArcs.length > 0 || flashAlpha > 0.01 || Boolean(window.__STAR_VORTEX__?.active && window.__STAR_VORTEX__.storm > 0.04);
        if (now - lastNow < (highBurst ? 15.8 : 24.5)) {
          animRafId = requestAnimationFrame(animate);
          return;
        }
        const dt = Math.min(0.05, (now - lastNow) / 1000);
        lastNow = now;
        const tSec = now / 1000;

        drawBinaryRain(dt);

        // Xóa water-canvas chỉ khi có dữ liệu hoặc vừa kết thúc nhịp (idle 0 clearRect)
        if (wasWaterDirty || waterPulses.length || waterDroplets.length || waterRipples.length) {
          wCtx.clearRect(0, 0, geom.W, geom.H);
        }

        const vortex = window.__STAR_VORTEX__;
        let vStageX = 0, vStageY = 0;
        const hasVortex = Boolean(vortex && vortex.active && vortex.storm > 0.04);
        if (hasVortex) {
          if (!vortexStageRect) vortexStageRect = stage.getBoundingClientRect();
          vStageX = vortex.x - vortexStageRect.left;
          vStageY = vortex.y - vortexStageRect.top;
        } else {
          vortexStageRect = null;
        }

        if (!isPaused && state !== 'empty') {
          if (autoPulseEnabled) {
            auto5hTimer -= dt;
            if (auto5hTimer <= 0) {
              triggerPulse('5h', { power: 1.0 });
              auto5hTimer = 5.5 + Math.random() * 1.5;
            }
            autoWeekTimer -= dt;
            if (autoWeekTimer <= 0) {
              triggerPulse('week', { power: 1.1 });
              autoWeekTimer = 16.0 + Math.random() * 4.0;
            }
          }

          const { aW, aH, tipWX, tipWY, tip5X, tip5Y } = getEmitterCoordsInSvg();
          const pWeek = coreSvgToStage(tipWX, tipWY);
          const pHour = coreSvgToStage(tip5X, tip5Y);
          const pCenter = coreSvgToStage(CX, CY);
          if (!coreMetrics) refreshCoreMetrics();
          const safeRadius = coreMetrics ? coreMetrics.safeRadius : (R_WEEK + 22);
          const target = getTargetAnchor();
          const pRoot = { x: target.isLeft ? geom.leftRootX : geom.rightRootX, y: geom.rootY };

          let anyHit = false;
          let anyWeekHit = false;

          for (let i = waterPulses.length - 1; i >= 0; i--) {
            const pulse = waterPulses[i];
            pulse.head += dt * pulse.speed;
            pulse.tail += dt * pulse.speed;

            const isWeek = pulse.kind === 'week';
            const basePts = buildRoutedWaypoints(
              isWeek ? pWeek : pHour,
              isWeek ? aW : aH,
              pRoot, target, target.isLeft, pCenter,
              isWeek ? safeRadius + 6 : safeRadius
            );
            if (hasVortex) {
              const pLen = basePts.length;
              for (let k = 1; k < pLen - 1; k++) {
                const u = k / (pLen - 1);
                const env = Math.sin(u * Math.PI);
                const dx = vStageX - basePts[k].x, dy = vStageY - basePts[k].y;
                const dist = Math.hypot(dx, dy) || 1;
                const prox = Math.max(0.22, Math.min(1, 1 - dist / 820));
                const pull = 135 * vortex.storm * env * prox;
                const swirl = 30 * vortex.storm * env * prox * Math.sin(tSec * 8 + u * 6);
                basePts[k] = {
                  x: basePts[k].x + (dx / dist) * pull - (dy / dist) * swirl,
                  y: basePts[k].y + (dy / dist) * pull + (dx / dist) * swirl
                };
              }
            }
            const table = buildArcLengthTable(basePts);

            if (!pulse.rootHit && pulse.head >= 0.62) {
              pulse.rootHit = true;
              const col = computeArcColors(pulse.kind, isWeek ? weekQuota : hourQuota, state);
              waterRipples.push({ x: pRoot.x, y: pRoot.y, r: 4, maxR: 26, alpha: 0.72, color: col.main });
            }
            if (!pulse.cardHit && pulse.head >= 0.97) {
              pulse.cardHit = true;
              const col = computeArcColors(pulse.kind, isWeek ? weekQuota : hourQuota, state);
              waterRipples.push({ x: target.x, y: target.y, r: 5, maxR: 32, alpha: 0.85, color: col.main });
            }
            if (pulse.head >= 0.95 && pulse.tail <= 1.0) {
              anyHit = true;
              if (isWeek) anyWeekHit = true;
            }

            drawLiquidWaterRibbon(pulse, basePts, table, tSec);

            if (pulse.tail >= 1.02) {
              waterPulses.splice(i, 1);
              updateStatusChip();
            }
          }

          modelCards.forEach((c) => {
            const isRun = Boolean(activeSlot && c.dataset.slot === activeSlot);
            c.classList.toggle('is-streaming-hit', isRun && anyHit);
            c.classList.toggle('is-streaming-week', isRun && anyWeekHit);
          });
        }

        // Vẽ giọt nước tách dòng
        for (let i = waterDroplets.length - 1; i >= 0; i--) {
          const d = waterDroplets[i];
          if (!isPaused) {
            d.life -= dt;
            if (hasVortex) {
              const dx = vStageX - d.x, dy = vStageY - d.y;
              const dist = Math.hypot(dx, dy) || 1;
              const f = vortex.storm * 360 * dt / Math.max(80, dist) * 140;
              d.vx += (dx / dist) * f - (dy / dist) * f * 0.45;
              d.vy += (dy / dist) * f + (dx / dist) * f * 0.45;
            }
            d.x += d.vx * dt;
            d.y += d.vy * dt;
            d.vx *= 0.95;
            d.vy *= 0.95;
          }
          if (d.life <= 0) { waterDroplets.splice(i, 1); continue; }
          const a = Math.max(0, d.life / d.maxLife);
          wCtx.save();
          wCtx.globalCompositeOperation = 'lighter';
          wCtx.globalAlpha = a * 0.34;
          wCtx.fillStyle = d.glow;
          wCtx.beginPath();
          wCtx.arc(d.x, d.y, d.r * 2.1, 0, Math.PI * 2);
          wCtx.fill();
          wCtx.globalAlpha = a * 0.9;
          wCtx.fillStyle = d.color;
          wCtx.beginPath();
          wCtx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
          wCtx.fill();
          wCtx.restore();
        }

        // Vẽ vòng gợn sóng loang tròn (water ripples)
        for (let i = waterRipples.length - 1; i >= 0; i--) {
          const rp = waterRipples[i];
          if (!isPaused) {
            rp.r += dt * 36;
            rp.alpha -= dt * 1.15;
            if (hasVortex) {
              const dx = vStageX - rp.x, dy = vStageY - rp.y;
              const dist = Math.hypot(dx, dy) || 1;
              const pull = vortex.storm * 90 * dt;
              rp.x += (dx / dist) * pull;
              rp.y += (dy / dist) * pull;
            }
          }
          if (rp.alpha <= 0 || rp.r >= rp.maxR) { waterRipples.splice(i, 1); continue; }
          wCtx.save();
          wCtx.globalCompositeOperation = 'lighter';
          wCtx.globalAlpha = rp.alpha;
          wCtx.strokeStyle = rp.color;
          wCtx.lineWidth = 1.6;
          wCtx.beginPath();
          wCtx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
          wCtx.stroke();
          wCtx.restore();
        }

        // Layer 3: Hồ quang điện & tia lửa (chỉ clear khi đang có tia hoặc vừa dứt)
        if (wasArcDirty || activeArcs.length || sparkParticles.length) {
          aCtx.clearRect(0, 0, geom.W, geom.H);
        }
        if (!isPaused && state === 'low') {
          const cfg = EFFECT_LEVELS[resolveEffectiveLevel().level];
          arcBurstTimer -= dt;
          if (arcBurstTimer <= 0) {
            triggerArcBurst(false);
            if (hasVortex && vortex.storm > 0.16 && Math.random() < 0.78 * vortex.storm) {
              const angToVortex = Math.atan2(vStageY - geom.cy, vStageX - geom.cx) + (Math.random() - 0.5) * 0.5;
              const sx = geom.cx + Math.cos(angToVortex) * 106;
              const sy = geom.cy + Math.sin(angToVortex) * 106;
              spawnArc(sx, sy, vStageX, vStageY, { displace: 22, depth: 4, width: 2.0, forks: Math.max(1, cfg.forks) });
              spawnSparks(vStageX, vStageY, 3);
            }
            arcBurstTimer = cfg.arcIntervalMin + Math.random() * (cfg.arcIntervalMax - cfg.arcIntervalMin);
          }
        }
        for (let i = activeArcs.length - 1; i >= 0; i--) {
          const arc = activeArcs[i];
          if (!isPaused) {
            arc.life -= dt;
            if (hasVortex && arc.pts.length > 2) {
              for (let j = 1; j < arc.pts.length; j++) {
                const u = j / (arc.pts.length - 1);
                const weight = j === arc.pts.length - 1 ? 0.55 : Math.sin(u * Math.PI);
                const dx = vStageX - arc.pts[j].x, dy = vStageY - arc.pts[j].y;
                const dist = Math.hypot(dx, dy) || 1;
                const pull = vortex.storm * 260 * dt * weight * Math.max(0.25, 1 - dist / 760);
                arc.pts[j].x += (dx / dist) * pull - (dy / dist) * pull * 0.35;
                arc.pts[j].y += (dy / dist) * pull + (dx / dist) * pull * 0.35;
              }
            }
          }
          if (arc.life <= 0) { activeArcs.splice(i, 1); continue; }
          drawArc3Pass(arc.pts, Math.max(0, arc.life / arc.maxLife), arc.width);
        }
        for (let i = sparkParticles.length - 1; i >= 0; i--) {
          const sp = sparkParticles[i];
          if (!isPaused) {
            sp.life -= dt;
            sp.vy += 210 * dt;
            if (hasVortex) {
              const dx = vStageX - sp.x, dy = vStageY - sp.y;
              const dist = Math.hypot(dx, dy) || 1;
              const f = vortex.storm * 420 * dt / Math.max(70, dist) * 150;
              sp.vx += (dx / dist) * f - (dy / dist) * f * 0.45;
              sp.vy += (dy / dist) * f + (dx / dist) * f * 0.45;
            }
            sp.vx *= 0.96;
            sp.vy *= 0.96;
            sp.x += sp.vx * dt;
            sp.y += sp.vy * dt;
          }
          if (sp.life <= 0) { sparkParticles.splice(i, 1); continue; }
          const a = Math.max(0, sp.life / sp.maxLife);
          aCtx.fillStyle = 'rgba(249, 115, 22, 0.34)';
          aCtx.globalAlpha = a;
          aCtx.beginPath();
          aCtx.arc(sp.x, sp.y, sp.size * 2.1, 0, Math.PI * 2);
          aCtx.fill();
          aCtx.fillStyle = a > 0.55 ? '#fffbe6' : '#fb923c';
          aCtx.beginPath();
          aCtx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
          aCtx.fill();
        }
        aCtx.globalAlpha = 1;

        if (flashAlpha > 0.01) { flashAlpha = Math.max(0, flashAlpha - dt * 5.2); flashOverlay.style.opacity = flashAlpha.toFixed(3); }
        else flashOverlay.style.opacity = '0';

        wasWaterDirty = waterPulses.length > 0 || waterDroplets.length > 0 || waterRipples.length > 0;
        wasArcDirty = activeArcs.length > 0 || sparkParticles.length > 0;

        if (jitterTime > 0 && state === 'low' && !isPaused) {
          jitterTime = Math.max(0, jitterTime - dt);
          ringContainer.style.transform = `translate(${((Math.random() - 0.5) * 2 * jitterAmp).toFixed(1)}px, ${((Math.random() - 0.5) * 2 * jitterAmp).toFixed(1)}px)`;
        } else if (state === 'low') {
          ringContainer.style.transform = '';
        }

        animRafId = needsAnimate() ? requestAnimationFrame(animate) : 0;
      }

      // =====================================================================
      // 11. PUBLIC INTEGRATION API (window.SpiritWingsAPI)
      // =====================================================================
      window.SpiritWingsAPI = {
        wake: () => ensureAnimate(),
        triggerPulse: (kind = '5h', opts = {}) => triggerPulse(kind, opts),
        setAutoPulse: (enabled) => setAutoPulse(enabled),
        setState: (nextStatus) => setState(nextStatus),
        setQuota: (payload = {}) => {
          if (typeof payload.week === 'number') weekQuota = Math.max(0, Math.min(100, payload.week));
          if (typeof payload.weekly === 'number') weekQuota = Math.max(0, Math.min(100, payload.weekly));
          if (typeof payload.fiveHour === 'number') hourQuota = Math.max(0, Math.min(100, payload.fiveHour));
          if (typeof payload.accountName === 'string' && accountLabel) accountLabel.textContent = payload.accountName;
          if (payload.signedIn === false && state !== 'empty') setState('empty', { keepQuotas: true });
          else if (payload.signedIn === true && state === 'empty') setState('normal', { keepQuotas: true });
          syncLowStateFromQuotas();
          updateUI();
        },
        setModelCatalog: ({ models = {}, allModels = [], formatName = null, onChange = null } = {}) => {
          modelChangeCallback = typeof onChange === 'function' ? onChange : null;
          modelFormatFn = typeof formatName === 'function' ? formatName : null;
          if (Array.isArray(allModels) && allModels.length) {
            const effOrd = { low: 1, medium: 2, high: 3, xhigh: 4 };
            const grpMap = new Map();
            allModels.forEach((m) => {
              const display = modelFormatFn ? modelFormatFn(m.slug, m.label) : (m.label || m.slug);
              const sLow = String(m.slug || '').toLowerCase();
              const dLow = display.toLowerCase();
              let family = display.split('(')[0].trim().toUpperCase() || 'MODELS';
              if (sLow.includes('orchestrator') || dLow.includes('orchestrator')) {
                family = (sLow.includes('neon') || dLow.includes('neon')) ? 'ORCHESTRATOR NEON' : 'ORCHESTRATOR CARBON';
              }
              const tagMatch = String(m.slug || display).match(/(low|medium|high|xhigh)\b/i);
              const effKey = tagMatch ? tagMatch[1].toLowerCase() : '';
              const paren = String(display || '').match(/\(([^)]+)\)\s*$/)?.[1]?.trim();
              const tag = tagMatch ? tagMatch[1].toUpperCase().replace('MEDIUM', 'MED')
                : (/neon/i.test(display) ? 'NEON' : (/carbon/i.test(display) ? 'CARBON' : (paren ? paren.toUpperCase().slice(0, 6) : 'STD')));
              if (!grpMap.has(family)) grpMap.set(family, { label: family, items: [] });
              grpMap.get(family).items.push({ value: m.slug, display, tag, ord: effOrd[effKey] || 5 });
            });
            grpMap.forEach((g) => g.items.sort((a, b) => a.ord - b.ord || a.display.localeCompare(b.display)));
            liveModelGroups = Array.from(grpMap.values());
          } else {
            liveModelGroups = null;
          }
          const groups = liveModelGroups && liveModelGroups.length ? liveModelGroups : MODEL_GROUPS;
          const slotMap = {
            'left-low': models.fast?.low, 'left-medium': models.fast?.medium, 'left-high': models.fast?.high, 'left-extra-high': models.fast?.xhigh,
            'right-low': models.advanced?.low, 'right-medium': models.advanced?.medium, 'right-high': models.advanced?.high, 'right-extra-high': models.advanced?.xhigh
          };
          modelCards.forEach((c) => {
            const target = slotMap[c.dataset.slot] || '';
            populateCardSelect(c, target, groups, modelFormatFn);
          });
        },
        setRunningSlot: (slotId) => {
          activeSlot = (slotId && modelCards.some((c) => c.dataset.slot === slotId)) ? slotId : null;
          syncActiveSlotCard();
        },
        setIntensity: (level, isAuto = false) => setIntensity(level, isAuto),
        setPaused: (val) => setPaused(val),
        setModel: (slotId, modelName) => {
          const card = modelCards.find((c) => c.dataset.slot === slotId);
          if (card) selectModelInCard(card, modelName);
        },
        triggerArcBurst: () => triggerArcBurst(true),
        reset: () => resetAll(),
        getSnapshot: () => ({
          state,
          effectMode,
          effectiveLevel: resolveEffectiveLevel().level,
          autoPulseEnabled,
          activePulses: waterPulses.length,
          weekQuota,
          hourQuota,
          offlineSeconds,
          activeSlot,
          activeModel: getActiveModelName()
        })
      };

      // Khởi động (chạy on-demand, không đốt GPU khi đứng yên)
      resizeStage();
      syncActiveSlotCard();
      setState('normal');
      ensureAnimate();
    })();