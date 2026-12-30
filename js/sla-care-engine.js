// ==========================================================================
// Simple CRM Cold Call — SLA Care Countdown & 30-Minute Repeating Push Engine
// Chỉ áp dụng duy nhất cho 2 nhóm:
//   - 🔥 Rất Tiềm Năng (hot):  Thời hạn chăm sóc tối đa 24 tiếng kể từ lastCaredAt
//   - 💌 Tiềm Năng Vừa (warm): Thời hạn chăm sóc tối đa 48 tiếng kể từ lastCaredAt
// Các nhóm khác (raw, callback, low, won, lost) KHÔNG áp dụng bộ đếm & thông báo này.
// ==========================================================================
(function () {
  "use strict";

  const HOT_SLA_MS = 24 * 3600 * 1000;      // 24 giờ cho Rất Tiềm Năng
  const WARM_SLA_MS = 48 * 3600 * 1000;     // 48 giờ cho Tiềm Năng Vừa
  const WARN_WINDOW_MS = 3 * 3600 * 1000;   // Dưới 3 tiếng -> Nhãn Vàng Cam
  const REPEAT_PUSH_MS = 30 * 60 * 1000;    // Lặp lại thông báo nổi đúng 30 phút / lần

  const LS_SLA_PUSH_STATE = "simplecrm_sla_push_state_v1";

  const QUICK_CARE_CHIPS = [
    "Đã gọi chăm sóc",
    "Đã gửi SMS hỏi thăm",
    "Gọi chưa bắt máy - đã nhắn tin"
  ];

  let bridge = null;
  let tickTimer = null;
  let audioCtx = null;
  let panelOpen = false;
  let testPreviewMode = false;
  let testPreviewLeads = [];

  // Lưu trạng thái nháp thẻ chọn nhanh & ghi chú của từng dòng khách (trong thông báo nổi & trong Drawer)
  const rowDrafts = new Map();     // leadId -> { chips: Set<string>, note: string }
  let drawerDraft = { leadId: "", chips: new Set(), note: "" };

  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function parseToMs(val) {
    if (val === null || val === undefined || val === "") return 0;
    if (typeof val === "number" && isFinite(val) && val > 0) return val;
    const s = String(val).trim();
    if (!s) return 0;
    if (/^\d{10,}$/.test(s)) {
      const n = Number(s);
      return isFinite(n) && n > 0 ? n : 0;
    }
    const parsed = Date.parse(s);
    return !isNaN(parsed) && parsed > 0 ? parsed : 0;
  }

  function isTargetSlaStage(status) {
    return status === "hot" || status === "warm";
  }

  // Tương thích dữ liệu cũ: khách đang ở Warm / Hot chưa có lastCaredAt -> tự gán updatedAt || Date.now()
  function ensureLeadLastCaredAt(lead, fallbackNowMs) {
    if (!lead || !isTargetSlaStage(lead.status)) return 0;
    let ms = parseToMs(lead.lastCaredAt);
    if (!ms) {
      ms = parseToMs(lead.updatedAt) || parseToMs(lead.lastCalledAt) || (fallbackNowMs || Date.now());
      lead.lastCaredAt = ms;
    }
    return ms;
  }

  function getLeadSlaInfo(lead, nowMs) {
    if (!lead || !isTargetSlaStage(lead.status)) return null;
    const now = nowMs || Date.now();
    const caredAtMs = ensureLeadLastCaredAt(lead, now);
    const limitMs = lead.status === "hot" ? HOT_SLA_MS : WARM_SLA_MS;
    const limitHours = lead.status === "hot" ? 24 : 48;
    const deadlineMs = caredAtMs + limitMs;
    const remainingMs = deadlineMs - now;

    if (remainingMs > 0) {
      const hours = Math.floor(remainingMs / 3600000);
      const mins = Math.floor((remainingMs % 3600000) / 60000);
      const isWarn = remainingMs <= WARN_WINDOW_MS;
      return {
        applicable: true,
        status: lead.status,
        limitMs,
        limitHours,
        caredAtMs,
        deadlineMs,
        remainingMs,
        overdueMs: 0,
        isOverdue: false,
        isWarn,
        stateClass: isWarn ? "is-warn" : "is-ok",
        label: `⏳ Cần chăm sóc trong: ${hours}g ${mins}p`
      };
    }

    const overdueMs = Math.abs(remainingMs);
    const overHours = Math.floor(overdueMs / 3600000);
    const overMins = Math.floor((overdueMs % 3600000) / 60000);
    return {
      applicable: true,
      status: lead.status,
      limitMs,
      limitHours,
      caredAtMs,
      deadlineMs,
      remainingMs,
      overdueMs,
      isOverdue: true,
      isWarn: false,
      stateClass: "is-overdue",
      label: `🚨 Quá hạn ${overHours} giờ ${overMins} phút`
    };
  }

  function readPushState() {
    try {
      const raw = localStorage.getItem(LS_SLA_PUSH_STATE);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          lastPushedAt: Number(parsed.lastPushedAt) || 0,
          snoozed: Boolean(parsed.snoozed)
        };
      }
    } catch (_) {}
    return { lastPushedAt: 0, snoozed: false };
  }

  function writePushState(next) {
    try {
      localStorage.setItem(LS_SLA_PUSH_STATE, JSON.stringify({
        lastPushedAt: Number(next.lastPushedAt) || 0,
        snoozed: Boolean(next.snoozed)
      }));
    } catch (_) {}
  }

  function getRowDraft(leadId) {
    if (!rowDrafts.has(leadId)) {
      rowDrafts.set(leadId, { chips: new Set(), note: "" });
    }
    return rowDrafts.get(leadId);
  }

  function isDraftValidForDone(draft) {
    if (!draft) return false;
    return draft.chips.size > 0 || String(draft.note || "").trim().length > 0;
  }

  function buildCareLogNote(draft) {
    const chipsArr = Array.from(draft.chips || []);
    const noteClean = String(draft.note || "").trim();
    const parts = [];
    if (chipsArr.length > 0) parts.push(chipsArr.join(", "));
    if (noteClean) parts.push(noteClean);
    return `✅ [Chăm sóc SLA] ${parts.join(" — ")}`;
  }

  // Âm báo chuông nhẹ (Subtle Chime) bằng Web Audio API
  function playSubtleSlaChime() {
    try {
      if (window.NailPushReminder && typeof window.NailPushReminder.getStatus === "function") {
        const st = window.NailPushReminder.getStatus();
        if (st && st.soundEnabled === false) return;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtx) audioCtx = new AudioCtx();
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      const now = audioCtx.currentTime;
      const notes = [659.25, 830.61, 987.77]; // E5 -> G#5 -> B5 êm ái, rõ nét
      notes.forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        const tStart = now + idx * 0.13;
        osc.frequency.setValueAtTime(freq, tStart);
        gain.gain.setValueAtTime(0.001, tStart);
        gain.gain.exponentialRampToValueAtTime(0.14, tStart + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, tStart + 0.42);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(tStart);
        osc.stop(tStart + 0.45);
      });
    } catch (_) {}
  }

  async function ensureBrowserNotificationPermission(triggerByGesture) {
    if (!("Notification" in window)) return "unsupported";
    if (Notification.permission === "granted" || Notification.permission === "denied") {
      return Notification.permission;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm === "granted" && window.NailPushReminder && typeof window.NailPushReminder.updateSettings === "function") {
        window.NailPushReminder.updateSettings({ enabled: true });
      }
      return perm;
    } catch (_) {
      return Notification.permission;
    }
  }

  async function dispatchBrowserOverdueNotification(overdueItems, isTest) {
    if (!("Notification" in window)) return false;
    if (Notification.permission === "default") {
      await ensureBrowserNotificationPermission(false);
    }
    if (Notification.permission !== "granted") return false;

    const hotCount = overdueItems.filter((x) => x.lead.status === "hot").length;
    const warmCount = overdueItems.filter((x) => x.lead.status === "warm").length;
    const prefix = isTest ? "⚡ [TEST SLA] " : "🚨 [QUÁ HẠN SLA] ";
    const title = `${prefix}${overdueItems.length} khách tiềm năng cần chăm sóc ngay!`;

    const previewNames = overdueItems.slice(0, 3).map((item) => {
      const l = item.lead;
      const name = l.salonName || l._formattedPhone || l.phone;
      const stLbl = l.status === "hot" ? "Rất TN" : "TN Vừa";
      return `• [${stLbl}] ${name} (${item.sla.label.replace("🚨 ", "")})`;
    });
    if (overdueItems.length > 3) {
      previewNames.push(`... và ${overdueItems.length - 3} khách khác.`);
    }
    const summaryHeader = [
      hotCount > 0 ? `🔥 ${hotCount} Rất tiềm năng (>24h)` : "",
      warmCount > 0 ? `💌 ${warmCount} Tiềm năng vừa (>48h)` : ""
    ].filter(Boolean).join(" • ");

    const body = `${summaryHeader}\n${previewNames.join("\n")}`;
    const options = {
      body,
      icon: "assets/logo.webp",
      badge: "assets/logo.webp",
      tag: isTest ? `simplecrm_sla_test_${Date.now()}` : "simplecrm_sla_overdue_repeat",
      renotify: true,
      requireInteraction: true
    };

    try {
      const notif = new Notification(title, options);
      notif.onclick = () => {
        try { window.focus(); } catch (_) {}
        notif.close();
        openFloatingPanelNow(false);
      };
      return true;
    } catch (_) {
      try {
        if (navigator.serviceWorker && navigator.serviceWorker.ready) {
          const reg = await navigator.serviceWorker.ready;
          if (reg && reg.showNotification) {
            await reg.showNotification(title, options);
            return true;
          }
        }
      } catch (__) {}
    }
    return false;
  }

  // Thu thập danh sách khách quá hạn thực tế (xếp Rất tiềm năng lên trên, Tiềm năng vừa ở dưới)
  function collectOverdueSlaLeads(nowMs) {
    if (!bridge || typeof bridge.getAllLeads !== "function") return [];
    const all = bridge.getAllLeads() || [];
    const now = nowMs || Date.now();
    const out = [];

    for (let i = 0; i < all.length; i++) {
      const l = all[i];
      if (!l || !isTargetSlaStage(l.status)) continue;
      const sla = getLeadSlaInfo(l, now);
      if (sla && sla.isOverdue) {
        out.push({ lead: l, sla });
      }
    }

    // Xếp Rất tiềm năng (hot) lên trên, Tiềm năng vừa (warm) ở dưới; trong cùng nhóm xếp quá hạn lâu nhất lên trước
    out.sort((a, b) => {
      const pA = a.lead.status === "hot" ? 2 : 1;
      const pB = b.lead.status === "hot" ? 2 : 1;
      if (pA !== pB) return pB - pA;
      return (b.sla.overdueMs || 0) - (a.sla.overdueMs || 0);
    });

    return out;
  }

  function getActiveDisplayOverdueItems(nowMs) {
    const now = nowMs || Date.now();
    if (testPreviewMode && testPreviewLeads.length > 0) {
      return testPreviewLeads.map((l) => ({
        lead: l,
        sla: getLeadSlaInfo(l, now)
      })).filter((x) => x.sla && x.sla.isOverdue);
    }
    return collectOverdueSlaLeads(now);
  }

  function buildVoipHref(phone10) {
    const clean = String(phone10 || "").replace(/\D/g, "");
    if (window.SimpleCRMSalesPowerTools && typeof window.SimpleCRMSalesPowerTools.buildVoipCallHref === "function") {
      return window.SimpleCRMSalesPowerTools.buildVoipCallHref(clean);
    }
    return `tel:+1${clean}`;
  }

  async function copyPhoneQuick(phone10, btnEl) {
    const clean = String(phone10 || "").replace(/\D/g, "");
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(clean);
      } else {
        const ta = document.createElement("textarea");
        ta.value = clean;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      if (btnEl) {
        const prev = btnEl.innerHTML;
        btnEl.innerHTML = "✓ Đã copy";
        btnEl.classList.add("is-copied");
        setTimeout(() => {
          btnEl.classList.remove("is-copied");
          btnEl.innerHTML = prev;
        }, 1300);
      }
      if (bridge && bridge.toast) bridge.toast(`📋 Đã copy SĐT: ${clean}`);
    } catch (_) {}
  }

  // ==================== MOUNT FLOATING SLA PANEL & MINI SNOOZE PILL ====================
  function ensureDomMounted() {
    if (!document.getElementById("slaOverduePushPanel")) {
      const wrap = document.createElement("div");
      wrap.id = "slaOverduePushPanel";
      wrap.className = "sla-push-panel";
      wrap.hidden = true;
      wrap.setAttribute("role", "dialog");
      wrap.setAttribute("aria-label", "Thông báo khách hàng tiềm năng quá hạn chăm sóc");
      wrap.innerHTML = `
        <div class="sla-push-card">
          <div class="sla-push-header">
            <div class="sla-push-title-group">
              <div class="sla-push-title-row">
                <span class="sla-pulse-alert">🚨</span>
                <h3 class="sla-push-title">Khách Tiềm Năng Quá Hạn Chăm Sóc!</h3>
                <span id="slaTestModeTag" class="sla-test-mode-pill" hidden>CHẾ ĐỘ TEST</span>
              </div>
              <div class="sla-push-sub" id="slaPushSummarySub">
                Tự động nhắc lại mỗi 30 phút cho đến khi xác nhận "✅ Đã làm"
              </div>
            </div>
            <div class="sla-push-head-actions">
              <button type="button" class="btn-sla-snooze" id="btnSlaSnooze30m" title="Tạm ẩn bảng này và tự động nhắc lại sau đúng 30 phút">
                ⏸️ Tạm ẩn (Nhắc lại sau 30 phút)
              </button>
              <button type="button" class="btn-sla-close" id="btnSlaClosePanel" title="Đóng tạm thời (Sẽ tự nhắc lại sau 30 phút)">✕</button>
            </div>
          </div>

          <div class="sla-push-list" id="slaOverdueListContainer"></div>
        </div>
      `;
      document.body.appendChild(wrap);

      wrap.addEventListener("click", handleFloatingPanelClick);
      wrap.addEventListener("input", handleFloatingPanelInput);
    }

    if (!document.getElementById("slaSnoozedMiniPill")) {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.id = "slaSnoozedMiniPill";
      pill.className = "sla-snoozed-mini-pill";
      pill.hidden = true;
      pill.title = "Bấm để mở lại ngay danh sách khách Hot / Warm quá hạn chăm sóc";
      document.body.appendChild(pill);
      pill.addEventListener("click", () => {
        openFloatingPanelNow(false);
      });
    }

    mountDrawerSlaSection();
  }

  function mountDrawerSlaSection() {
    if (document.getElementById("drawerSlaCareSection")) return;
    const drawerBody = document.querySelector("#callDrawer .drawer-body");
    const hero = document.querySelector("#callDrawer .drawer-phone-hero");
    if (!drawerBody || !hero) return;

    const sec = document.createElement("div");
    sec.id = "drawerSlaCareSection";
    sec.className = "drawer-section drawer-sla-section";
    sec.hidden = true;
    drawerBody.insertBefore(sec, hero.nextSibling);

    sec.addEventListener("click", async (e) => {
      const leadId = bridge && bridge.getActiveDrawerLeadId ? bridge.getActiveDrawerLeadId() : "";
      const lead = leadId && bridge && bridge.getLeadById ? bridge.getLeadById(leadId) : null;
      if (!lead || !isTargetSlaStage(lead.status)) return;

      const chipBtn = e.target.closest("[data-drawer-sla-chip]");
      if (chipBtn) {
        const chipVal = chipBtn.getAttribute("data-drawer-sla-chip");
        if (drawerDraft.leadId !== lead.id) {
          drawerDraft = { leadId: lead.id, chips: new Set(), note: "" };
        }
        if (drawerDraft.chips.has(chipVal)) drawerDraft.chips.delete(chipVal);
        else drawerDraft.chips.add(chipVal);
        renderDrawerSlaSection(lead);
        return;
      }

      const copyBtn = e.target.closest("[data-drawer-sla-copy]");
      if (copyBtn) {
        await copyPhoneQuick(lead.phone, copyBtn);
        return;
      }

      const callBtn = e.target.closest("[data-drawer-sla-call]");
      if (callBtn && window.SimpleCRMSalesPowerTools && typeof window.SimpleCRMSalesPowerTools.triggerVoipCall === "function") {
        window.SimpleCRMSalesPowerTools.triggerVoipCall(lead, e);
        return;
      }

      const doneBtn = e.target.closest("#btnDrawerSlaConfirmDone");
      if (doneBtn) {
        if (drawerDraft.leadId !== lead.id || !isDraftValidForDone(drawerDraft)) return;
        await confirmCareDoneForLead(lead, drawerDraft, false);
        drawerDraft = { leadId: lead.id, chips: new Set(), note: "" };
        renderDrawerSlaSection(lead);
      }
    });

    sec.addEventListener("input", (e) => {
      if (e.target && e.target.id === "drawerSlaQuickNoteInput") {
        const leadId = bridge && bridge.getActiveDrawerLeadId ? bridge.getActiveDrawerLeadId() : "";
        if (!leadId) return;
        if (drawerDraft.leadId !== leadId) {
          drawerDraft = { leadId, chips: new Set(), note: "" };
        }
        drawerDraft.note = e.target.value;
        const doneBtn = document.getElementById("btnDrawerSlaConfirmDone");
        if (doneBtn) {
          doneBtn.disabled = !isDraftValidForDone(drawerDraft);
        }
      }
    });
  }

  function renderDrawerSlaSection(lead) {
    mountDrawerSlaSection();
    const sec = document.getElementById("drawerSlaCareSection");
    if (!sec) return;
    if (!lead || !isTargetSlaStage(lead.status)) {
      sec.hidden = true;
      return;
    }

    const sla = getLeadSlaInfo(lead, Date.now());
    if (!sla) {
      sec.hidden = true;
      return;
    }

    if (drawerDraft.leadId !== lead.id) {
      drawerDraft = { leadId: lead.id, chips: new Set(), note: "" };
    }

    sec.hidden = false;
    sec.classList.toggle("is-overdue", sla.isOverdue);
    sec.classList.toggle("is-warn", sla.isWarn);

    const stageTitle = lead.status === "hot"
      ? "🔥 SLA Rất Tiềm Năng (Tối đa 24 giờ)"
      : "💌 SLA Tiềm Năng Vừa (Tối đa 48 giờ)";
    const canDone = isDraftValidForDone(drawerDraft);
    const callHref = buildVoipHref(lead.phone);
    const fPhone = lead._formattedPhone || lead.phone;

    const chipsHtml = QUICK_CARE_CHIPS.map((c) => {
      const act = drawerDraft.chips.has(c);
      return `<button type="button" class="sla-quick-chip ${act ? "active" : ""}" data-drawer-sla-chip="${esc(c)}">${act ? "✓ " : "+ "}${esc(c)}</button>`;
    }).join("");

    sec.innerHTML = `
      <div class="drawer-sla-head">
        <span class="drawer-sla-title">${stageTitle}</span>
        <span class="sla-countdown-badge ${sla.stateClass}" data-drawer-sla-live="${esc(lead.id)}">${esc(sla.label)}</span>
      </div>
      <div class="drawer-sla-touch-row">
        <a href="${esc(callHref)}" class="sla-mini-action is-call" data-drawer-sla-call="1">📞 Gọi nhanh ${esc(fPhone)}</a>
        <button type="button" class="sla-mini-action is-copy" data-drawer-sla-copy="1">📋 Copy SĐT</button>
      </div>
      <div class="sla-chips-row">${chipsHtml}</div>
      <div class="sla-note-done-row">
        <input
          type="text"
          id="drawerSlaQuickNoteInput"
          class="sla-quick-note-input"
          placeholder="Chọn thẻ nhanh ở trên hoặc gõ kết quả chăm sóc để mở nút Đã làm..."
          value="${esc(drawerDraft.note)}"
          autocomplete="off"
        />
        <button
          type="button"
          id="btnDrawerSlaConfirmDone"
          class="btn-sla-confirm-done"
          ${canDone ? "" : "disabled"}
          title="Chọn ít nhất 1 thẻ nhanh hoặc gõ ghi chú kết quả để xác nhận Đã làm & reset đồng hồ SLA"
        >
          ✅ Đã làm
        </button>
      </div>
    `;
  }

  // ==================== RENDER CONSOLIDATED FLOATING PANEL ====================
  function renderFloatingPanelList() {
    ensureDomMounted();
    const panel = document.getElementById("slaOverduePushPanel");
    const listEl = document.getElementById("slaOverdueListContainer");
    const subEl = document.getElementById("slaPushSummarySub");
    const testTag = document.getElementById("slaTestModeTag");
    if (!panel || !listEl) return;

    const items = getActiveDisplayOverdueItems(Date.now());
    if (items.length === 0) {
      panelOpen = false;
      testPreviewMode = false;
      panel.hidden = true;
      updateSnoozedMiniPill();
      return;
    }

    if (testTag) testTag.hidden = !testPreviewMode;

    const hotCnt = items.filter((x) => x.lead.status === "hot").length;
    const warmCnt = items.filter((x) => x.lead.status === "warm").length;
    const summaryParts = [];
    if (hotCnt > 0) summaryParts.push(`🔥 ${hotCnt} Rất tiềm năng (>24h)`);
    if (warmCnt > 0) summaryParts.push(`💌 ${warmCnt} Tiềm năng vừa (>48h)`);
    if (subEl) {
      subEl.textContent = `${summaryParts.join("  •  ")} — Chọn kết quả tương tác & bấm "✅ Đã làm" để tắt lặp lại 30 phút/lần`;
    }

    listEl.innerHTML = items.map(({ lead, sla }) => {
      const draft = getRowDraft(lead.id);
      const canDone = isDraftValidForDone(draft);
      const isHot = lead.status === "hot";
      const stagePill = isHot
        ? `<span class="sla-stage-pill is-hot">🔥 Rất tiềm năng (24h)</span>`
        : `<span class="sla-stage-pill is-warm">💌 Tiềm năng vừa (48h)</span>`;
      const fPhone = lead._formattedPhone || (window.NailAreaEngine ? window.NailAreaEngine.formatUSPhone(lead.phone) : lead.phone);
      const salonTitle = lead.salonName || `Khách hàng #${lead.orderIndex || ""}`;
      const ownerPart = lead.ownerName ? ` • 👤 ${lead.ownerName}` : "";
      const repPart = lead.assignedTo ? ` • 👩‍💼 ${lead.assignedTo}` : "";
      const callHref = buildVoipHref(lead.phone);

      const chipsHtml = QUICK_CARE_CHIPS.map((c) => {
        const active = draft.chips.has(c);
        return `<button type="button" class="sla-quick-chip ${active ? "active" : ""}" data-sla-chip="${esc(c)}" data-lead-id="${esc(lead.id)}">${active ? "✓ " : "+ "}${esc(c)}</button>`;
      }).join("");

      return `
        <div class="sla-overdue-item ${isHot ? "item-hot" : "item-warm"}" data-sla-row="${esc(lead.id)}">
          <div class="sla-item-top">
            <div class="sla-item-badges">
              ${stagePill}
              <span class="sla-countdown-badge is-overdue" data-sla-panel-timer="${esc(lead.id)}">${esc(sla.label)}</span>
            </div>
            ${!lead._isSlaTestPreview ? `<button type="button" class="sla-open-lead-link" data-sla-action="open-lead" data-lead-id="${esc(lead.id)}">↗ Mở thẻ chi tiết</button>` : `<span class="sla-preview-hint">Dữ liệu mô phỏng Test</span>`}
          </div>

          <div class="sla-item-identity">
            <div class="sla-item-main-info">
              <strong class="sla-item-salon">${esc(salonTitle)}</strong>
              <span class="sla-item-phone">${esc(fPhone)}</span>
              <span class="sla-item-sub">${esc(ownerPart)}${esc(repPart)}</span>
            </div>
            <div class="sla-item-touch-btns">
              <a href="${esc(callHref)}" class="sla-mini-action is-call" data-sla-action="call" data-lead-id="${esc(lead.id)}">📞 Gọi nhanh</a>
              <button type="button" class="sla-mini-action is-copy" data-sla-action="copy" data-phone="${esc(lead.phone)}">📋 Copy SĐT</button>
              ${!lead._isSlaTestPreview ? `<button type="button" class="sla-mini-action is-sms" data-sla-action="sms" data-lead-id="${esc(lead.id)}">💬 Mẫu SMS</button>` : ""}
            </div>
          </div>

          <div class="sla-chips-row">${chipsHtml}</div>

          <div class="sla-note-done-row">
            <input
              type="text"
              class="sla-quick-note-input"
              data-sla-note-input="${esc(lead.id)}"
              placeholder="Hoặc gõ nhanh ghi chú kết quả chăm sóc..."
              value="${esc(draft.note)}"
              autocomplete="off"
            />
            <button
              type="button"
              class="btn-sla-confirm-done"
              data-sla-action="confirm-done"
              data-lead-id="${esc(lead.id)}"
              ${canDone ? "" : "disabled"}
              title="${canDone ? "Lưu vào lịch sử cuộc gọi & reset đồng hồ SLA" : "Hãy chọn ít nhất 1 thẻ nhanh hoặc gõ ghi chú trước khi bấm Đã làm"}"
            >
              ✅ Đã làm
            </button>
          </div>
        </div>
      `;
    }).join("");
  }

  function updatePanelTimersInPlace() {
    if (!panelOpen) return;
    const panel = document.getElementById("slaOverduePushPanel");
    if (!panel || panel.hidden) return;
    const items = getActiveDisplayOverdueItems(Date.now());
    if (items.length === 0) {
      renderFloatingPanelList();
      return;
    }
    const existingRows = panel.querySelectorAll("[data-sla-row]");
    if (existingRows.length !== items.length) {
      // Nếu vừa phát sinh thêm khách quá hạn hoặc khách vừa được chuyển trạng thái ở tab khác -> render lại danh sách (vẫn giữ nguyên draft đã gõ!)
      const activeEl = document.activeElement;
      const focusedLeadId = activeEl && activeEl.getAttribute ? activeEl.getAttribute("data-sla-note-input") : null;
      const selStart = focusedLeadId ? activeEl.selectionStart : null;
      renderFloatingPanelList();
      if (focusedLeadId) {
        const nextInput = panel.querySelector(`[data-sla-note-input="${CSS.escape(focusedLeadId)}"]`);
        if (nextInput) {
          nextInput.focus();
          if (typeof selStart === "number") nextInput.setSelectionRange(selStart, selStart);
        }
      }
      return;
    }

    for (const { lead, sla } of items) {
      const badge = panel.querySelector(`[data-sla-panel-timer="${CSS.escape(lead.id)}"]`);
      if (badge) badge.textContent = sla.label;
    }
  }

  function handleFloatingPanelInput(e) {
    const input = e.target.closest("[data-sla-note-input]");
    if (!input) return;
    const leadId = input.getAttribute("data-sla-note-input");
    if (!leadId) return;
    const draft = getRowDraft(leadId);
    draft.note = input.value;
    const row = input.closest("[data-sla-row]");
    if (row) {
      const doneBtn = row.querySelector('[data-sla-action="confirm-done"]');
      if (doneBtn) {
        const ok = isDraftValidForDone(draft);
        doneBtn.disabled = !ok;
      }
    }
  }

  async function handleFloatingPanelClick(e) {
    const snoozeBtn = e.target.closest("#btnSlaSnooze30m, #btnSlaClosePanel");
    if (snoozeBtn) {
      snoozeFloatingPanel30Minutes();
      return;
    }

    const chipBtn = e.target.closest("[data-sla-chip]");
    if (chipBtn) {
      const leadId = chipBtn.getAttribute("data-lead-id");
      const chipVal = chipBtn.getAttribute("data-sla-chip");
      if (!leadId || !chipVal) return;
      const draft = getRowDraft(leadId);
      if (draft.chips.has(chipVal)) draft.chips.delete(chipVal);
      else draft.chips.add(chipVal);

      chipBtn.classList.toggle("active", draft.chips.has(chipVal));
      chipBtn.textContent = `${draft.chips.has(chipVal) ? "✓ " : "+ "}${chipVal}`;

      const row = chipBtn.closest("[data-sla-row]");
      if (row) {
        const doneBtn = row.querySelector('[data-sla-action="confirm-done"]');
        if (doneBtn) doneBtn.disabled = !isDraftValidForDone(draft);
      }
      return;
    }

    const actEl = e.target.closest("[data-sla-action]");
    if (!actEl) return;
    const act = actEl.getAttribute("data-sla-action");
    const leadId = actEl.getAttribute("data-lead-id") || "";

    if (act === "copy") {
      await copyPhoneQuick(actEl.getAttribute("data-phone"), actEl);
      return;
    }

    if (act === "call") {
      const lead = testPreviewMode
        ? testPreviewLeads.find((x) => x.id === leadId)
        : (bridge && bridge.getLeadById ? bridge.getLeadById(leadId) : null);
      if (lead && window.SimpleCRMSalesPowerTools && typeof window.SimpleCRMSalesPowerTools.triggerVoipCall === "function") {
        window.SimpleCRMSalesPowerTools.triggerVoipCall(lead, e);
      }
      return;
    }

    if (act === "sms") {
      if (leadId && window.SimpleCRMSalesPowerTools && typeof window.SimpleCRMSalesPowerTools.openQuickSmsModal === "function") {
        window.SimpleCRMSalesPowerTools.openQuickSmsModal(leadId);
      }
      return;
    }

    if (act === "open-lead") {
      if (leadId && bridge && typeof bridge.openLeadDetail === "function") {
        bridge.openLeadDetail(leadId);
      }
      return;
    }

    if (act === "confirm-done") {
      const draft = getRowDraft(leadId);
      if (!isDraftValidForDone(draft)) return;

      if (testPreviewMode) {
        const targetTest = testPreviewLeads.find((x) => x.id === leadId);
        testPreviewLeads = testPreviewLeads.filter((x) => x.id !== leadId);
        rowDrafts.delete(leadId);
        if (bridge && bridge.toast) {
          const newHrs = targetTest && targetTest.status === "hot" ? "24 tiếng" : "48 tiếng";
          bridge.toast(`✅ [Test SLA] Đã ghi nhận chăm sóc & reset đồng hồ về ${newHrs} mới!`);
        }
        if (testPreviewLeads.length === 0) {
          testPreviewMode = false;
          // Nếu có khách quá hạn thật trong DB thì chuyển sang hiển thị khách thật, nếu không thì đóng bảng
          const realOverdue = collectOverdueSlaLeads(Date.now());
          if (realOverdue.length === 0) {
            panelOpen = false;
            const panel = document.getElementById("slaOverduePushPanel");
            if (panel) panel.hidden = true;
            updateSnoozedMiniPill();
            return;
          }
        }
        renderFloatingPanelList();
        return;
      }

      const realLead = bridge && bridge.getLeadById ? bridge.getLeadById(leadId) : null;
      if (!realLead) return;
      await confirmCareDoneForLead(realLead, draft, true);
    }
  }

  async function confirmCareDoneForLead(lead, draft, fromPanel) {
    if (!lead || !isDraftValidForDone(draft)) return;

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const repName = bridge && bridge.getRepName ? bridge.getRepName() : "Leon";
    const noteContent = buildCareLogNote(draft);

    if (!Array.isArray(lead.callLogs)) lead.callLogs = [];
    lead.callLogs.unshift({
      id: `log_sla_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
      at: nowIso,
      by: repName,
      note: noteContent,
      tags: Array.isArray(lead.tags) ? [...lead.tags] : [],
      stageTo: lead.status
    });

    if (!lead.assignedTo) {
      lead.assignedTo = repName;
    }
    lead.callCount = (Number(lead.callCount) || 0) + 1;
    lead.lastCalledAt = nowIso;
    lead.lastCaredAt = nowMs;
    lead.updatedAt = nowIso;
    lead.updatedBy = repName;

    rowDrafts.delete(lead.id);
    if (drawerDraft.leadId === lead.id) {
      drawerDraft = { leadId: lead.id, chips: new Set(), note: "" };
    }

    if (bridge && typeof bridge.persistUpdatedLead === "function") {
      await bridge.persistUpdatedLead(lead);
    }

    const cycleHours = lead.status === "hot" ? "24 tiếng" : "48 tiếng";
    const nameLabel = lead.salonName || lead._formattedPhone || lead.phone;
    if (bridge && bridge.toast) {
      bridge.toast(`✅ Đã lưu lịch sử chăm sóc ${nameLabel} — Reset đồng hồ SLA ${cycleHours} mới!`);
    }

    const remainingReal = collectOverdueSlaLeads(Date.now());
    if (remainingReal.length === 0 && !testPreviewMode) {
      writePushState({ lastPushedAt: 0, snoozed: false });
      panelOpen = false;
      const panel = document.getElementById("slaOverduePushPanel");
      if (panel) panel.hidden = true;
      updateSnoozedMiniPill();
    } else if (panelOpen || fromPanel) {
      renderFloatingPanelList();
    }
    updatePipelineOverdueIndicators();
  }

  function snoozeFloatingPanel30Minutes() {
    const panel = document.getElementById("slaOverduePushPanel");
    if (panel) panel.hidden = true;
    panelOpen = false;

    if (testPreviewMode) {
      testPreviewMode = false;
      testPreviewLeads = [];
    }

    const nowMs = Date.now();
    const realOverdue = collectOverdueSlaLeads(nowMs);
    if (realOverdue.length > 0) {
      writePushState({ lastPushedAt: nowMs, snoozed: true });
      if (bridge && bridge.toast) {
        bridge.toast("⏸️ Đã tạm ẩn bảng SLA — Hệ thống sẽ tự động nhắc lại sau 30 phút nếu chưa xử lý xong.");
      }
    } else {
      writePushState({ lastPushedAt: 0, snoozed: false });
    }
    updateSnoozedMiniPill();
  }

  function updateSnoozedMiniPill() {
    const pill = document.getElementById("slaSnoozedMiniPill");
    if (!pill) return;
    const realOverdue = collectOverdueSlaLeads(Date.now());
    if (realOverdue.length === 0 || panelOpen) {
      pill.hidden = true;
      return;
    }
    const st = readPushState();
    const elapsed = st.lastPushedAt > 0 ? Math.max(0, Date.now() - st.lastPushedAt) : 0;
    const minsLeft = Math.max(1, Math.ceil((REPEAT_PUSH_MS - elapsed) / 60000));
    pill.hidden = false;
    pill.innerHTML = `🚨 <strong>${realOverdue.length} khách Hot/Warm quá hạn</strong> • Nhắc lại sau ${minsLeft}p (Bấm mở ngay)`;
  }

  function openFloatingPanelNow(withAlertEffects) {
    ensureDomMounted();
    const items = getActiveDisplayOverdueItems(Date.now());
    if (items.length === 0) return;

    const panel = document.getElementById("slaOverduePushPanel");
    panelOpen = true;
    renderFloatingPanelList();
    if (panel) {
      panel.hidden = false;
      panel.classList.remove("sla-pop-anim");
      void panel.offsetWidth;
      panel.classList.add("sla-pop-anim");
    }
    updateSnoozedMiniPill();

    if (withAlertEffects) {
      playSubtleSlaChime();
      dispatchBrowserOverdueNotification(items, testPreviewMode);
    }
  }

  // Cập nhật trực tiếp đồng hồ đếm ngược trên bảng (tab Warm / Hot) và huy hiệu cảnh báo trên 2 nút Tab Pipeline
  function updateLiveBadgesOnPage() {
    const nowMs = Date.now();
    document.querySelectorAll("[data-sla-badge]").forEach((badgeEl) => {
      const id = badgeEl.getAttribute("data-sla-badge");
      const lead = id && bridge && bridge.getLeadById ? bridge.getLeadById(id) : null;
      if (!lead || !isTargetSlaStage(lead.status)) return;
      const sla = getLeadSlaInfo(lead, nowMs);
      if (!sla) return;
      badgeEl.textContent = sla.label;
      badgeEl.className = `sla-countdown-badge ${sla.stateClass}`;
      const tr = badgeEl.closest("tr");
      if (tr) tr.classList.toggle("is-sla-overdue", sla.isOverdue);
    });

    const activeDrawerId = bridge && bridge.getActiveDrawerLeadId ? bridge.getActiveDrawerLeadId() : "";
    if (activeDrawerId) {
      const dBadge = document.querySelector(`[data-drawer-sla-live="${CSS.escape(activeDrawerId)}"]`);
      const dLead = bridge && bridge.getLeadById ? bridge.getLeadById(activeDrawerId) : null;
      if (dBadge && dLead && isTargetSlaStage(dLead.status)) {
        const sla = getLeadSlaInfo(dLead, nowMs);
        if (sla) {
          dBadge.textContent = sla.label;
          dBadge.className = `sla-countdown-badge ${sla.stateClass}`;
          const sec = document.getElementById("drawerSlaCareSection");
          if (sec) {
            sec.classList.toggle("is-overdue", sla.isOverdue);
            sec.classList.toggle("is-warn", sla.isWarn);
          }
        }
      }
    }

    updatePipelineOverdueIndicators(nowMs);
  }

  function updatePipelineOverdueIndicators(nowMs) {
    if (!bridge || typeof bridge.getAllLeads !== "function") return;
    const overdue = collectOverdueSlaLeads(nowMs || Date.now());
    const hotOver = overdue.filter((x) => x.lead.status === "hot").length;
    const warmOver = overdue.filter((x) => x.lead.status === "warm").length;

    const pairs = [
      { tabKey: "hot", count: hotOver },
      { tabKey: "warm", count: warmOver }
    ];
    for (const p of pairs) {
      const tabBtn = document.querySelector(`#pipelineTabs .pipe-tab[data-tab="${p.tabKey}"]`);
      if (!tabBtn) continue;
      let pill = tabBtn.querySelector(".pipe-sla-overdue-pill");
      if (p.count > 0) {
        if (!pill) {
          pill = document.createElement("span");
          pill.className = "pipe-sla-overdue-pill";
          const topRow = tabBtn.querySelector(".pipe-top") || tabBtn;
          topRow.appendChild(pill);
        }
        pill.textContent = `🚨 ${p.count} quá hạn`;
        tabBtn.classList.add("has-sla-overdue");
      } else {
        if (pill) pill.remove();
        tabBtn.classList.remove("has-sla-overdue");
      }
    }
  }

  // ==================== 30-MINUTE SLA SCANNER LOOP ====================
  function scanSlaAndPushIfNeeded() {
    updateLiveBadgesOnPage();

    if (testPreviewMode && panelOpen) {
      updatePanelTimersInPlace();
      return;
    }

    const nowMs = Date.now();
    const overdueList = collectOverdueSlaLeads(nowMs);

    if (overdueList.length === 0) {
      const st = readPushState();
      if (st.lastPushedAt !== 0 || st.snoozed) {
        writePushState({ lastPushedAt: 0, snoozed: false });
      }
      if (panelOpen && !testPreviewMode) {
        panelOpen = false;
        const panel = document.getElementById("slaOverduePushPanel");
        if (panel) panel.hidden = true;
      }
      updateSnoozedMiniPill();
      return;
    }

    const st = readPushState();
    const elapsedSinceLastPush = st.lastPushedAt > 0 ? nowMs - st.lastPushedAt : Infinity;

    if (panelOpen) {
      updatePanelTimersInPlace();
      return;
    }

    // Chưa từng push trong đợt quá hạn này, hoặc không ở trạng thái tạm ẩn, hoặc đã hết đúng 30 phút tạm ẩn -> Bật nổi ngay kèm Chime & Web Push!
    if (!st.snoozed || st.lastPushedAt <= 0 || elapsedSinceLastPush >= REPEAT_PUSH_MS) {
      writePushState({ lastPushedAt: nowMs, snoozed: false });
      openFloatingPanelNow(true);
    } else {
      updateSnoozedMiniPill();
    }
  }

  // ==================== ADMIN / DEV TEST BUTTON: "⚡ Test thử Push Quá Hạn" ====================
  async function triggerTestOverduePush() {
    ensureDomMounted();
    await ensureBrowserNotificationPermission(true);

    const closeSettingsBtn = document.getElementById("btnCloseDataTools");
    if (closeSettingsBtn) {
      const settingsBackdrop = document.getElementById("dataToolsModalBackdrop");
      if (settingsBackdrop && !settingsBackdrop.hidden) closeSettingsBtn.click();
    }

    const nowMs = Date.now();
    const realOverdue = collectOverdueSlaLeads(nowMs);

    if (realOverdue.length > 0) {
      // Nếu hệ thống đang có sẵn khách Hot/Warm quá hạn thật -> bật thẳng thông báo khách thật ngay lập tức!
      testPreviewMode = false;
      testPreviewLeads = [];
      writePushState({ lastPushedAt: nowMs, snoozed: false });
      openFloatingPanelNow(true);
      return;
    }

    // Nếu hiện tại chưa có khách Hot/Warm nào quá hạn -> tạo 2 thẻ mô phỏng chỉ nằm trong RAM (KHÔNG lưu vào IndexedDB hay Server) để test đầy đủ Chuông + Web Push + Nút Đã làm!
    testPreviewMode = true;
    rowDrafts.delete("__SLA_TEST_HOT__");
    rowDrafts.delete("__SLA_TEST_WARM__");
    testPreviewLeads = [
      {
        id: "__SLA_TEST_HOT__",
        _isSlaTestPreview: true,
        orderIndex: 101,
        status: "hot",
        phone: "7139726667",
        _formattedPhone: "(713) 972-6667",
        salonName: "Bella Luxury Nails & Spa (Mẫu Test Hot > 24h)",
        ownerName: "Chị Thảo",
        assignedTo: bridge && bridge.getRepName ? bridge.getRepName() : "Leon",
        lastCaredAt: nowMs - (27 * 3600 * 1000 + 25 * 60 * 1000) // Quá hạn 3 giờ 25 phút so với mốc 24h
      },
      {
        id: "__SLA_TEST_WARM__",
        _isSlaTestPreview: true,
        orderIndex: 205,
        status: "warm",
        phone: "7148392211",
        _formattedPhone: "(714) 839-2211",
        salonName: "Golden Coast Nail Lounge (Mẫu Test Warm > 48h)",
        ownerName: "Anh Minh",
        assignedTo: bridge && bridge.getRepName ? bridge.getRepName() : "Leon",
        lastCaredAt: nowMs - (53 * 3600 * 1000 + 10 * 60 * 1000) // Quá hạn 5 giờ 10 phút so với mốc 48h
      }
    ];

    openFloatingPanelNow(true);
  }

  function init(appBridge) {
    bridge = appBridge || {};
    ensureDomMounted();

    // Tương thích dữ liệu cũ ngay khi mở app cho mọi khách đang nằm ở nhóm Warm / Hot
    const all = bridge.getAllLeads ? (bridge.getAllLeads() || []) : [];
    const bootMs = Date.now();
    for (let i = 0; i < all.length; i++) {
      if (isTargetSlaStage(all[i].status)) {
        ensureLeadLastCaredAt(all[i], bootMs);
      }
    }

    // Xin quyền Web Browser Notification API ngay khi mở app (kèm fallback click đầu tiên cho trình duyệt chặn non-gesture prompt)
    if ("Notification" in window && Notification.permission === "default") {
      ensureBrowserNotificationPermission(false).then((perm) => {
        if (perm === "default") {
          const onceAsk = () => {
            ensureBrowserNotificationPermission(true);
          };
          document.addEventListener("click", onceAsk, { once: true });
        }
      });
    }

    const testBtn = document.getElementById("btnTestSlaOverduePush");
    if (testBtn) {
      testBtn.addEventListener("click", () => {
        triggerTestOverduePush();
      });
    }

    updatePipelineOverdueIndicators(bootMs);
    setTimeout(scanSlaAndPushIfNeeded, 1200);

    if (tickTimer) clearInterval(tickTimer);
    tickTimer = setInterval(scanSlaAndPushIfNeeded, 15000);
  }

  window.SimpleCRMSlaEngine = {
    init,
    isTargetSlaStage,
    ensureLeadLastCaredAt,
    getLeadSlaInfo,
    renderDrawerSlaSection,
    onLeadsChanged: () => {
      updatePipelineOverdueIndicators(Date.now());
      scanSlaAndPushIfNeeded();
    },
    openLeadSlaFocus: (leadId) => {
      if (panelOpen) {
        const panel = document.getElementById("slaOverduePushPanel");
        const input = panel ? panel.querySelector(`[data-sla-note-input="${CSS.escape(leadId)}"]`) : null;
        if (input) {
          input.focus();
          return;
        }
      }
      openFloatingPanelNow(false);
    },
    triggerTestOverduePush
  };
})();
