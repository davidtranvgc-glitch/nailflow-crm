// ==========================================================================
// Simple CRM Cold Call — ⚡ Post-Call Macro 1-Chạm (One-Tap Post-Call Combos)
//   - Chạy đồng thời 4–5 thao tác chỉ với 1 lần bấm sau mỗi cuộc gọi:
//     [Đổi Trạng Thái] + [Gắn Quick Tags] + [Đặt Hẹn Theo Giờ Vàng Mỹ] + [Ghi Call Log & SLA] + [Mở SMS / RingCentral / Báo Giá / Form Setup / Mail]
//   - Gắn trực tiếp ở cả 2 nơi Sale làm việc nhiều nhất:
//     1) Ngăn Chi Tiết Khách Hàng (Call Drawer)
//     2) Focus Power Dialer (hỗ trợ phím tắt Alt+1 → Alt+5 & tự chuyển số tiếp theo)
//   - Kèm Trình Tùy Chỉnh Macro (Sửa / Thêm / Xóa / Khôi phục mặc định — lưu LocalStorage)
// ==========================================================================
(function () {
  "use strict";

  const LS_MACROS_KEY = "simplecrm_postcall_macros_v1";

  const DEFAULT_MACROS = [
    {
      id: "macro_busy_client",
      icon: "💅",
      label: "Đang làm khách",
      shortDesc: "Gọi lại • Hẹn +2h giờ Mỹ • Mở SMS nhỡ",
      tone: "amber",
      targetStage: "callback",
      tags: ["Đang làm khách - gọi lại"],
      followUpRule: "plus_2h_smart",
      noteText: "💅 [Macro] Chủ tiệm đang bận làm khách — tự hẹn gọi lại theo giờ mở cửa Mỹ & mở SMS gọi nhỡ",
      afterAction: "open_sms",
      smsTemplateId: "tpl_missed_busy",
      mailTemplate: "intro"
    },
    {
      id: "macro_no_answer",
      icon: "📵",
      label: "Không bắt máy",
      shortDesc: "Gọi lại • Xoay Giờ Vàng (Sáng ↔ Chiều)",
      tone: "slate",
      targetStage: "callback",
      tags: ["Không bắt máy"],
      followUpRule: "next_golden_slot",
      noteText: "📵 [Macro] Không bắt máy / Voicemail — tự xoay lịch gọi vào khung Giờ Vàng Mỹ kế tiếp",
      afterAction: "none",
      smsTemplateId: "tpl_missed_busy",
      mailTemplate: "intro"
    },
    {
      id: "macro_send_pricing",
      icon: "💬",
      label: "Xin bảng giá SMS",
      shortDesc: "Tiềm năng vừa (48h) • Hẹn mai • Mở SMS giá",
      tone: "teal",
      targetStage: "warm",
      tags: ["Quan tâm bảng giá"],
      followUpRule: "tomorrow_golden",
      noteText: "💬 [Macro] Chủ tiệm xin bảng giá qua SMS — chuyển Tiềm năng vừa (SLA 48h) & hẹn mai 10:30 AM giờ Mỹ",
      afterAction: "open_sms",
      smsTemplateId: "tpl_pricing_50rev",
      mailTemplate: "intro"
    },
    {
      id: "macro_hot_proposal",
      icon: "🔥",
      label: "Chốt gửi Báo Giá",
      shortDesc: "Rất tiềm năng (24h) • Mở Báo Giá Ký Tay",
      tone: "rose",
      targetStage: "hot",
      tags: ["Rất tiềm năng", "Gửi báo giá ký tay"],
      followUpRule: "plus_4h_smart",
      noteText: "🔥 [Macro] Khách quan tâm sâu — chuyển Rất tiềm năng (SLA 24h) & mở tạo Link Báo giá ký tay",
      afterAction: "open_proposal",
      smsTemplateId: "tpl_pricing_combo",
      mailTemplate: "intro"
    },
    {
      id: "macro_send_email",
      icon: "✉️",
      label: "Gửi Mail Bảng Giá",
      shortDesc: "Tiềm năng vừa (48h) • Hẹn +2 ngày • Mở Mail",
      tone: "indigo",
      targetStage: "warm",
      tags: ["Đã gửi Email"],
      followUpRule: "plus_2d_golden",
      noteText: "✉️ [Macro] Chủ tiệm muốn nhận thông tin qua Email — mở Mail Hostinger & hẹn follow-up sau 2 ngày",
      afterAction: "open_mail",
      smsTemplateId: "tpl_pricing_combo",
      mailTemplate: "intro"
    }
  ];

  const STAGE_OPTIONS = [
    { v: "", label: "(Giữ nguyên trạng thái hiện tại)" },
    { v: "callback", label: "📞 Gọi Lại Sau" },
    { v: "low", label: "🧊 Ít Tiềm Năng" },
    { v: "warm", label: "💌 Tiềm Năng Vừa (SLA 48h)" },
    { v: "hot", label: "🔥 Rất Tiềm Năng (SLA 24h)" },
    { v: "won", label: "🎉 Chốt Thành Công (Closed Won)" },
    { v: "lost", label: "🚫 Lưu Trữ / Loại Bỏ" }
  ];

  const FOLLOWUP_RULES = [
    { v: "none", label: "Không đặt lịch hẹn" },
    { v: "plus_2h_smart", label: "+2 giờ (nếu quá 6:30 PM giờ tiệm → 9:45 AM sáng mai)" },
    { v: "plus_4h_smart", label: "+4 giờ (nếu quá 6:30 PM giờ tiệm → 10:00 AM sáng mai)" },
    { v: "next_golden_slot", label: "Tự xoay Giờ Vàng Mỹ (Sáng ↔ Chiều 2:15 PM / 10:00 AM)" },
    { v: "tomorrow_golden", label: "Sáng mai 10:30 AM (giờ địa phương tiệm Mỹ)" },
    { v: "plus_2d_golden", label: "Sau 2 ngày lúc 10:30 AM (giờ địa phương tiệm Mỹ)" }
  ];

  const AFTER_ACTIONS = [
    { v: "none", label: "Không mở thêm cửa sổ (nhảy nhanh số tiếp theo)" },
    { v: "open_sms", label: "💬 Mở Mẫu SMS 1-Chạm (đã điền sẵn tên tiệm)" },
    { v: "rc_sms", label: "🟠 Mở thẳng RingCentral SMS (+1)" },
    { v: "open_proposal", label: "✍️ Mở Tạo Link Báo Giá Ký Tay (proposal.php)" },
    { v: "open_onboarding", label: "📋 Mở Tạo Link Form Setup 1-Chạm (onboarding.php)" },
    { v: "open_mail", label: "✉️ Mở Soạn Mail Hostinger Nhanh" }
  ];

  const SMS_TPL_OPTIONS = [
    { v: "tpl_missed_busy", label: "1. Vừa gọi nhỡ / Bận khách" },
    { v: "tpl_pricing_50rev", label: "2. Bảng giá 50 Reviews ($149)" },
    { v: "tpl_pricing_combo", label: "3. Gói 3–6 Tháng + Ello POS" },
    { v: "tpl_callback_appt", label: "4. Xác nhận hẹn gọi lại" },
    { v: "tpl_payment_remind", label: "5. Nhắc thanh toán / Invoice" }
  ];

  const TONE_OPTIONS = [
    { v: "teal", label: "Xanh ngọc (Thương hiệu)" },
    { v: "amber", label: "Vàng cam (Hẹn gọi lại)" },
    { v: "rose", label: "Đỏ nổi bật (Chốt nóng)" },
    { v: "indigo", label: "Tím xanh (Gửi Email)" },
    { v: "slate", label: "Xám trung tính (Gọi nhỡ)" }
  ];

  let ctx = null;
  let macrosCache = loadMacros();
  let editingMacroId = null;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function cloneDefaults() {
    return DEFAULT_MACROS.map((m) => Object.assign({}, m, { tags: Array.isArray(m.tags) ? [...m.tags] : [] }));
  }

  function loadMacros() {
    try {
      const raw = localStorage.getItem(LS_MACROS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((m) => ({
            id: String(m.id || ("macro_" + Date.now())),
            icon: String(m.icon || "⚡"),
            label: String(m.label || "Macro"),
            shortDesc: String(m.shortDesc || ""),
            tone: String(m.tone || "teal"),
            targetStage: String(m.targetStage || ""),
            tags: Array.isArray(m.tags) ? m.tags.filter(Boolean) : [],
            followUpRule: String(m.followUpRule || "none"),
            noteText: String(m.noteText || ""),
            afterAction: String(m.afterAction || "none"),
            smsTemplateId: String(m.smsTemplateId || "tpl_missed_busy"),
            mailTemplate: String(m.mailTemplate || "intro")
          }));
        }
      }
    } catch (_) {}
    return cloneDefaults();
  }

  function saveMacros(list) {
    macrosCache = Array.isArray(list) && list.length > 0 ? list : cloneDefaults();
    try {
      localStorage.setItem(LS_MACROS_KEY, JSON.stringify(macrosCache));
    } catch (_) {}
    refreshAllMountedMacroBars();
  }

  function getMacros() {
    return macrosCache;
  }

  // ==================== TÍNH GIỜ HẸN THÔNG MINH THEO MÚI GIỜ MỸ CỦA TIỆM ====================
  function getLocalPartsInTz(dateObj, ianaTz) {
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: ianaTz || "America/Chicago",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      }).formatToParts(dateObj);
      const get = (t) => parseInt((parts.find((p) => p.type === t) || {}).value || "0", 10);
      let hr = get("hour");
      if (hr === 24) hr = 0;
      return { year: get("year"), month: get("month"), day: get("day"), hour: hr, minute: get("minute") };
    } catch (_) {
      return {
        year: dateObj.getFullYear(),
        month: dateObj.getMonth() + 1,
        day: dateObj.getDate(),
        hour: dateObj.getHours(),
        minute: dateObj.getMinutes()
      };
    }
  }

  function makeUtcDateFromUsWallClock(ianaTz, addDays, targetHour, targetMin) {
    const now = new Date();
    const tz = ianaTz || "America/Chicago";
    const baseMs = now.getTime() + (addDays || 0) * 86400 * 1000;
    const lp = getLocalPartsInTz(new Date(baseMs), tz);
    // Ước lượng chuẩn độ lệch giữa UTC và giờ tường địa phương tại bang Mỹ đó
    const refUtc = new Date(Date.UTC(lp.year, lp.month - 1, lp.day, targetHour, targetMin, 0));
    const check = getLocalPartsInTz(refUtc, tz);
    const diffMins = (targetHour * 60 + targetMin) - (check.hour * 60 + check.minute);
    let adjMins = diffMins;
    if (adjMins > 720) adjMins -= 1440;
    if (adjMins < -720) adjMins += 1440;
    return new Date(refUtc.getTime() + adjMins * 60000);
  }

  function computeSmartUsFollowUp(lead, rule) {
    if (!rule || rule === "none") return null;
    const area = (window.NailAreaEngine && lead && lead.phone) ? window.NailAreaEngine.lookupAreaInfo(lead.phone) : null;
    const tz = (lead && lead._ianaTz) || (area && area.ianaTz) || "America/Chicago";
    const tzShort = (lead && lead._tzShort) || (area && area.tzShort) || "US";
    const now = new Date();
    const lp = getLocalPartsInTz(now, tz);
    const curMins = lp.hour * 60 + lp.minute;

    let targetDate = null;
    let label = "";

    if (rule === "plus_2h_smart" || rule === "plus_4h_smart") {
      const addH = rule === "plus_4h_smart" ? 4 : 2;
      const candMins = curMins + addH * 60;
      if (candMins >= 570 && candMins <= 1110) {
        targetDate = new Date(now.getTime() + addH * 3600 * 1000);
        label = `+${addH} giờ (${tzShort})`;
      } else if (curMins < 570) {
        targetDate = makeUtcDateFromUsWallClock(tz, 0, 9, 45);
        label = `9:45 AM hôm nay (${tzShort})`;
      } else {
        targetDate = makeUtcDateFromUsWallClock(tz, 1, rule === "plus_4h_smart" ? 10 : 9, rule === "plus_4h_smart" ? 0 : 45);
        label = `${rule === "plus_4h_smart" ? "10:00 AM" : "9:45 AM"} sáng mai (${tzShort})`;
      }
    } else if (rule === "next_golden_slot") {
      if (curMins < 570) {
        targetDate = makeUtcDateFromUsWallClock(tz, 0, 10, 0);
        label = `Giờ Vàng sáng 10:00 AM (${tzShort})`;
      } else if (curMins < 780) {
        targetDate = makeUtcDateFromUsWallClock(tz, 0, 14, 15);
        label = `Giờ Vàng chiều 2:15 PM (${tzShort})`;
      } else {
        targetDate = makeUtcDateFromUsWallClock(tz, 1, 10, 0);
        label = `Giờ Vàng sáng mai 10:00 AM (${tzShort})`;
      }
    } else if (rule === "tomorrow_golden") {
      targetDate = makeUtcDateFromUsWallClock(tz, 1, 10, 30);
      label = `Sáng mai 10:30 AM (${tzShort})`;
    } else if (rule === "plus_2d_golden") {
      targetDate = makeUtcDateFromUsWallClock(tz, 2, 10, 30);
      label = `Sau 2 ngày 10:30 AM (${tzShort})`;
    }

    if (!targetDate || isNaN(targetDate.getTime())) return null;
    return { iso: targetDate.toISOString(), label };
  }

  // ==================== CHẠY MACRO 1-CHẠM ====================
  async function executeMacro(macroId, leadId, opts) {
    const o = opts || {};
    const macro = macrosCache.find((m) => m.id === macroId);
    const lead = leadId && ctx && ctx.getLeadById ? ctx.getLeadById(leadId) : null;
    if (!macro || !lead || !ctx || !ctx.persistLead) return false;

    const nowIso = new Date().toISOString();
    const rep = (window.NailCRMDB && window.NailCRMDB.getRepName) ? window.NailCRMDB.getRepName() : "Leon";

    if (o.salonName !== undefined) lead.salonName = String(o.salonName || "").trim();
    if (o.ownerName !== undefined) lead.ownerName = String(o.ownerName || "").trim();

    // 1. Gắn Quick Tags tự động
    const tags = Array.isArray(lead.tags) ? [...lead.tags] : [];
    for (const t of (macro.tags || [])) {
      if (t && !tags.includes(t)) tags.push(t);
    }
    lead.tags = tags;

    // 2. Đặt lịch hẹn thông minh theo giờ Mỹ của tiệm
    const fu = computeSmartUsFollowUp(lead, macro.followUpRule);
    if (fu && fu.iso) {
      if (lead.followUpAt !== fu.iso && window.NailPushReminder && typeof window.NailPushReminder.clearNotificationHistoryForLead === "function") {
        window.NailPushReminder.clearNotificationHistoryForLead(lead.id);
      }
      lead.followUpAt = fu.iso;
    }

    // 3. Đổi trạng thái Pipeline & reset SLA nếu vào Warm/Hot
    const prevStatus = lead.status || "raw";
    const nextStatus = macro.targetStage || prevStatus;
    if (nextStatus === "won" && prevStatus !== "won" && typeof ctx.openWonModalForLead === "function") {
      // Nếu Macro dẫn tới Closed Won -> mở bảng chốt đơn để nhập giá trị hợp đồng chuẩn xác
      ctx.openWonModalForLead(lead.id);
      return true;
    }
    lead.status = nextStatus;
    if (nextStatus === "warm" || nextStatus === "hot") {
      lead.lastCaredAt = Date.now();
    }

    // 4. Lưu ghi chú cuộc gọi (gộp thêm ghi chú Sale đang gõ/đọc giọng nói nếu có)
    const extraNote = String(o.extraNote || "").trim();
    const baseNote = (macro.noteText || `${macro.icon} [Macro 1-Chạm] ${macro.label}`)
      + (fu && fu.label ? ` • Hẹn: ${fu.label}` : "");
    const finalNote = extraNote ? `${baseNote} — ${extraNote}` : baseNote;

    lead.callCount = (Number(lead.callCount) || 0) + 1;
    lead.lastCalledAt = nowIso;
    lead.assignedTo = lead.assignedTo || rep;
    lead.updatedAt = nowIso;
    lead.updatedBy = rep;
    if (!Array.isArray(lead.callLogs)) lead.callLogs = [];
    lead.callLogs.unshift({
      id: "log_mac_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
      at: nowIso,
      by: rep,
      note: finalNote,
      tags: (macro.tags || []).slice(0, 4),
      stageTo: nextStatus
    });

    await ctx.persistLead(lead);

    if (typeof o.onAfterPersist === "function") {
      o.onAfterPersist(lead, macro, fu);
    }

    // Xóa ô nhập ghi chú vừa gộp xong
    if (o.clearNoteEl) o.clearNoteEl.value = "";

    const stageLabelMap = {
      raw: "Kho Data Mới", callback: "Gọi Lại Sau", low: "Ít Tiềm Năng",
      warm: "Tiềm Năng Vừa", hot: "Rất Tiềm Năng", won: "Chốt Thành Công", lost: "Lưu Trữ"
    };
    const toastMsg = `${macro.icon} Đã chạy Macro "${macro.label}" → ${stageLabelMap[nextStatus] || nextStatus}${fu ? ` • Hẹn ${fu.label}` : ""}!`;
    if (ctx.toast) ctx.toast(toastMsg);

    // 5. Hành động nối tiếp tự động (Mở SMS / RingCentral / Báo Giá / Form Setup / Mail)
    const act = macro.afterAction || "none";
    if (act === "open_sms" && window.SimpleCRMSalesPowerTools && typeof window.SimpleCRMSalesPowerTools.openQuickSmsModal === "function") {
      window.SimpleCRMSalesPowerTools.openQuickSmsModal(lead.id, { templateId: macro.smsTemplateId || "tpl_missed_busy" });
      return { openedFollowupUi: true };
    }
    if (act === "rc_sms" && window.SimpleCRMSalesPowerTools && typeof window.SimpleCRMSalesPowerTools.launchRingCentralSmsDirect === "function") {
      window.SimpleCRMSalesPowerTools.launchRingCentralSmsDirect(lead, "", o.eventObj);
      return { openedFollowupUi: true };
    }
    if (act === "open_proposal" && window.SimpleCRMGrowthEngine && typeof window.SimpleCRMGrowthEngine.openProposalModal === "function") {
      window.SimpleCRMGrowthEngine.openProposalModal(lead.id);
      return { openedFollowupUi: true };
    }
    if (act === "open_onboarding" && window.SimpleCRMGrowthEngine && typeof window.SimpleCRMGrowthEngine.openOnboardingModal === "function") {
      window.SimpleCRMGrowthEngine.openOnboardingModal(lead.id);
      return { openedFollowupUi: true };
    }
    if (act === "open_mail" && typeof ctx.openHostingerMail === "function") {
      const tpl = lead.status === "won" ? "onboarding" : (macro.mailTemplate || "intro");
      ctx.openHostingerMail({ leadId: lead.id, template: tpl });
      return { openedFollowupUi: true };
    }

    return { openedFollowupUi: false };
  }

  // ==================== MOUNT 1: CALL DRAWER MACRO BAR ====================
  function renderDrawerMacros(lead) {
    const drawerBody = document.querySelector("#callDrawer .drawer-body");
    if (!drawerBody) return;
    let sec = document.getElementById("drawerPostCallMacrosSection");
    if (!lead) {
      if (sec) sec.remove();
      return;
    }

    if (!sec) {
      sec = document.createElement("div");
      sec.id = "drawerPostCallMacrosSection";
      sec.className = "drawer-section pcm-drawer-section";
      const quickTagsWrap = document.getElementById("drawerQuickTags");
      const targetAnchor = quickTagsWrap ? quickTagsWrap.closest(".drawer-section") : null;
      if (targetAnchor && targetAnchor.parentNode === drawerBody) {
        drawerBody.insertBefore(sec, targetAnchor);
      } else {
        drawerBody.prepend(sec);
      }

      sec.addEventListener("click", async (e) => {
        if (e.target.closest("[data-pcm-open-editor]")) {
          openMacroEditorModal();
          return;
        }
        const btn = e.target.closest("[data-pcm-run]");
        if (!btn) return;
        const mId = btn.getAttribute("data-pcm-run");
        const lid = ctx && ctx.getActiveDrawerLeadId ? ctx.getActiveDrawerLeadId() : "";
        if (!lid) return;
        const noteEl = document.getElementById("drawerNoteInput");
        btn.disabled = true;
        try {
          await executeMacro(mId, lid, {
            extraNote: noteEl ? noteEl.value : "",
            clearNoteEl: noteEl,
            eventObj: e
          });
        } finally {
          btn.disabled = false;
        }
      });
    }

    sec.innerHTML = `
      <div class="pcm-head">
        <div class="pcm-head-left">
          <strong>⚡ Post-Call Macro 1-Chạm</strong>
          <span>1 bấm = Đổi trạng thái + Gắn tag + Đặt hẹn giờ Mỹ + Mở SMS/Báo giá</span>
        </div>
        <button type="button" class="btn btn-ghost btn-xs" data-pcm-open-editor="1" title="Sửa hoặc thêm Macro riêng của bạn">⚙️ Tùy chỉnh</button>
      </div>
      <div class="pcm-drawer-grid">
        ${macrosCache.map((m) => `
          <button type="button" class="pcm-btn tone-${esc(m.tone)}" data-pcm-run="${esc(m.id)}" title="${esc(m.shortDesc || m.noteText)}">
            <span class="pcm-ico">${esc(m.icon)}</span>
            <span class="pcm-txt">
              <strong>${esc(m.label)}</strong>
              <small>${esc(m.shortDesc)}</small>
            </span>
          </button>
        `).join("")}
      </div>
    `;
  }

  // ==================== MOUNT 2: FOCUS POWER DIALER MACRO STRIP ====================
  function renderPowerDialerMacros(mountEl, onRunMacroCb) {
    if (!mountEl) return;
    if (!mountEl.dataset.pcmBound) {
      mountEl.dataset.pcmBound = "1";
      mountEl.addEventListener("click", (e) => {
        if (e.target.closest("[data-pcm-open-editor]")) {
          openMacroEditorModal();
          return;
        }
        const btn = e.target.closest("[data-pcm-pd-run]");
        if (!btn) return;
        const mId = btn.getAttribute("data-pcm-pd-run");
        if (typeof mountEl._pcmRunner === "function") {
          mountEl._pcmRunner(mId, e);
        }
      });
    }
    if (typeof onRunMacroCb === "function") {
      mountEl._pcmRunner = onRunMacroCb;
    }

    mountEl.innerHTML = `
      <div class="pcm-pd-head">
        <strong>⚡ Combo Macro 1-Chạm sau cuộc gọi <small>(Phím tắt Alt+1 → Alt+${Math.min(5, macrosCache.length)})</small></strong>
        <button type="button" class="btn btn-ghost btn-xs" data-pcm-open-editor="1">⚙️ Sửa Macro</button>
      </div>
      <div class="pcm-pd-grid">
        ${macrosCache.map((m, idx) => `
          <button type="button" class="pcm-pd-chip tone-${esc(m.tone)}" data-pcm-pd-run="${esc(m.id)}" title="${esc(m.shortDesc || m.noteText)}">
            ${idx < 5 ? `<kbd>Alt+${idx + 1}</kbd>` : ""}
            <span>${esc(m.icon)} <strong>${esc(m.label)}</strong></span>
            <small>${esc(m.shortDesc)}</small>
          </button>
        `).join("")}
      </div>
    `;
  }

  function refreshAllMountedMacroBars() {
    const activeDrawerId = ctx && ctx.getActiveDrawerLeadId ? ctx.getActiveDrawerLeadId() : null;
    if (activeDrawerId && ctx && ctx.getLeadById) {
      const ld = ctx.getLeadById(activeDrawerId);
      if (ld) renderDrawerMacros(ld);
    }
    const pdMount = document.getElementById("pdMacrosMount");
    if (pdMount) {
      renderPowerDialerMacros(pdMount, pdMount._pcmRunner);
    }
  }

  // ==================== MODAL TÙY CHỈNH MACRO 1-CHẠM ====================
  function ensureMacroEditorDOM() {
    if (document.getElementById("pcmEditorModalBackdrop")) return;
    const bd = document.createElement("div");
    bd.id = "pcmEditorModalBackdrop";
    bd.className = "modal-backdrop";
    bd.hidden = true;
    bd.innerHTML = `
      <div class="modal-card modal-lg pcm-editor-modal" role="dialog" aria-modal="true" aria-labelledby="pcmEdTitle">
        <div class="modal-header">
          <div>
            <h2 id="pcmEdTitle">⚙️ Tùy Chỉnh Combo Post-Call Macro 1-Chạm</h2>
            <p class="modal-sub">Tự thiết kế các nút bấm nhanh sau cuộc gọi theo đúng quy trình của team bạn — lưu tự động &amp; áp dụng ngay cho cả Call Drawer và Power Dialer.</p>
          </div>
          <button type="button" class="drawer-close" id="btnClosePcmEditor">✕</button>
        </div>

        <div class="modal-body pcm-editor-body">
          <div class="pcm-ed-sidebar">
            <div id="pcmEdList" class="pcm-ed-list"></div>
            <div class="pcm-ed-side-btns">
              <button type="button" class="btn btn-soft-emerald btn-xs" id="btnAddNewMacro">+ Thêm Macro Mới</button>
              <button type="button" class="btn btn-ghost btn-xs" id="btnResetDefaultMacros">↺ Khôi phục 5 mẫu gốc</button>
            </div>
          </div>

          <form id="pcmEdForm" class="pcm-ed-form" autocomplete="off">
            <div class="pcm-ed-row-3">
              <label><span>Icon</span><input type="text" id="pcmFldIcon" maxlength="4" placeholder="⚡" /></label>
              <label><span>Tên nút Macro (*)</span><input type="text" id="pcmFldLabel" required placeholder="VD: Đang làm khách" /></label>
              <label><span>Màu nút</span>
                <select id="pcmFldTone">
                  ${TONE_OPTIONS.map((t) => `<option value="${t.v}">${esc(t.label)}</option>`).join("")}
                </select>
              </label>
            </div>

            <label><span>Mô tả ngắn dưới tên nút</span><input type="text" id="pcmFldDesc" placeholder="VD: Gọi lại • Hẹn +2h giờ Mỹ • Mở SMS" /></label>

            <div class="pcm-ed-row-2">
              <label><span>1. Tự động chuyển sang Trạng thái</span>
                <select id="pcmFldStage">
                  ${STAGE_OPTIONS.map((s) => `<option value="${s.v}">${esc(s.label)}</option>`).join("")}
                </select>
              </label>
              <label><span>2. Tự động gắn Quick Tags (cách nhau dấu phẩy)</span>
                <input type="text" id="pcmFldTags" placeholder="VD: Đang làm khách - gọi lại, Quan tâm bảng giá" />
              </label>
            </div>

            <label><span>3. Tự động đặt hẹn gọi lại theo Giờ Địa Phương Mỹ của tiệm</span>
              <select id="pcmFldFollowUp">
                ${FOLLOWUP_RULES.map((r) => `<option value="${r.v}">${esc(r.label)}</option>`).join("")}
              </select>
            </label>

            <div class="pcm-ed-row-2">
              <label><span>4. Hành động mở nối tiếp ngay sau khi lưu</span>
                <select id="pcmFldAfterAction">
                  ${AFTER_ACTIONS.map((a) => `<option value="${a.v}">${esc(a.label)}</option>`).join("")}
                </select>
              </label>
              <label id="pcmFldSmsWrap"><span>Mẫu SMS tự chọn sẵn</span>
                <select id="pcmFldSmsTpl">
                  ${SMS_TPL_OPTIONS.map((s) => `<option value="${s.v}">${esc(s.label)}</option>`).join("")}
                </select>
              </label>
            </div>

            <label><span>5. Nội dung tự ghi vào Lịch sử cuộc gọi (Call Logs)</span>
              <textarea id="pcmFldNote" rows="2" placeholder="VD: 💅 [Macro] Chủ tiệm đang làm khách — hẹn gọi lại + gửi SMS..."></textarea>
            </label>

            <div class="pcm-ed-form-actions">
              <button type="button" class="btn btn-ghost btn-xs" id="btnDeleteCurrentMacro" style="color:#BE123C;">🗑️ Xóa Macro này</button>
              <button type="submit" class="btn btn-primary-save">💾 Lưu Thay Đổi Macro</button>
            </div>
          </form>
        </div>
      </div>
    `;
    document.body.appendChild(bd);

    document.getElementById("btnClosePcmEditor").addEventListener("click", () => { bd.hidden = true; });
    bd.addEventListener("click", (e) => { if (e.target === bd) bd.hidden = true; });

    document.getElementById("pcmFldAfterAction").addEventListener("change", (e) => {
      const wrap = document.getElementById("pcmFldSmsWrap");
      if (wrap) wrap.style.opacity = e.target.value === "open_sms" ? "1" : "0.45";
    });

    document.getElementById("pcmEdList").addEventListener("click", (e) => {
      const item = e.target.closest("[data-pcm-select]");
      if (!item) return;
      selectMacroInEditor(item.getAttribute("data-pcm-select"));
    });

    document.getElementById("btnAddNewMacro").addEventListener("click", () => {
      const fresh = {
        id: "macro_custom_" + Date.now(),
        icon: "⚡",
        label: "Macro Mới " + (macrosCache.length + 1),
        shortDesc: "Tùy chỉnh nhanh 1 chạm",
        tone: "teal",
        targetStage: "callback",
        tags: [],
        followUpRule: "plus_2h_smart",
        noteText: "⚡ [Macro] Ghi chú nhanh sau cuộc gọi",
        afterAction: "none",
        smsTemplateId: "tpl_missed_busy",
        mailTemplate: "intro"
      };
      saveMacros([...macrosCache, fresh]);
      selectMacroInEditor(fresh.id);
    });

    document.getElementById("btnResetDefaultMacros").addEventListener("click", () => {
      if (!window.confirm("Khôi phục lại 5 Combo Macro 1-Chạm mặc định ban đầu?")) return;
      saveMacros(cloneDefaults());
      selectMacroInEditor(macrosCache[0].id);
      if (ctx && ctx.toast) ctx.toast("↺ Đã khôi phục 5 Post-Call Macro mặc định!");
    });

    document.getElementById("btnDeleteCurrentMacro").addEventListener("click", () => {
      if (macrosCache.length <= 1) {
        if (ctx && ctx.toast) ctx.toast("⚠️ Cần giữ lại ít nhất 1 Macro.");
        return;
      }
      const next = macrosCache.filter((m) => m.id !== editingMacroId);
      saveMacros(next);
      selectMacroInEditor(next[0].id);
      if (ctx && ctx.toast) ctx.toast("🗑️ Đã xóa Macro!");
    });

    document.getElementById("pcmEdForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const idx = macrosCache.findIndex((m) => m.id === editingMacroId);
      if (idx < 0) return;
      const updated = Object.assign({}, macrosCache[idx], {
        icon: (document.getElementById("pcmFldIcon").value || "⚡").trim(),
        label: (document.getElementById("pcmFldLabel").value || "Macro").trim(),
        tone: document.getElementById("pcmFldTone").value || "teal",
        shortDesc: (document.getElementById("pcmFldDesc").value || "").trim(),
        targetStage: document.getElementById("pcmFldStage").value || "",
        tags: (document.getElementById("pcmFldTags").value || "").split(",").map((s) => s.trim()).filter(Boolean),
        followUpRule: document.getElementById("pcmFldFollowUp").value || "none",
        afterAction: document.getElementById("pcmFldAfterAction").value || "none",
        smsTemplateId: document.getElementById("pcmFldSmsTpl").value || "tpl_missed_busy",
        noteText: (document.getElementById("pcmFldNote").value || "").trim()
      });
      const next = [...macrosCache];
      next[idx] = updated;
      saveMacros(next);
      renderMacroEditorList();
      if (ctx && ctx.toast) ctx.toast(`💾 Đã lưu Macro "${updated.label}"!`);
    });
  }

  function renderMacroEditorList() {
    const listEl = document.getElementById("pcmEdList");
    if (!listEl) return;
    listEl.innerHTML = macrosCache.map((m, idx) => `
      <button type="button" class="pcm-ed-item ${m.id === editingMacroId ? "active" : ""}" data-pcm-select="${esc(m.id)}">
        <span>${esc(m.icon)} <strong>${esc(m.label)}</strong></span>
        ${idx < 5 ? `<kbd>Alt+${idx + 1}</kbd>` : ""}
      </button>
    `).join("");
  }

  function selectMacroInEditor(macroId) {
    const target = macrosCache.find((m) => m.id === macroId) || macrosCache[0];
    if (!target) return;
    editingMacroId = target.id;
    renderMacroEditorList();
    document.getElementById("pcmFldIcon").value = target.icon || "⚡";
    document.getElementById("pcmFldLabel").value = target.label || "";
    document.getElementById("pcmFldTone").value = target.tone || "teal";
    document.getElementById("pcmFldDesc").value = target.shortDesc || "";
    document.getElementById("pcmFldStage").value = target.targetStage || "";
    document.getElementById("pcmFldTags").value = (target.tags || []).join(", ");
    document.getElementById("pcmFldFollowUp").value = target.followUpRule || "none";
    document.getElementById("pcmFldAfterAction").value = target.afterAction || "none";
    document.getElementById("pcmFldSmsTpl").value = target.smsTemplateId || "tpl_missed_busy";
    document.getElementById("pcmFldNote").value = target.noteText || "";
    const wrap = document.getElementById("pcmFldSmsWrap");
    if (wrap) wrap.style.opacity = target.afterAction === "open_sms" ? "1" : "0.45";
  }

  function openMacroEditorModal() {
    ensureMacroEditorDOM();
    selectMacroInEditor(editingMacroId || (macrosCache[0] && macrosCache[0].id));
    document.getElementById("pcmEditorModalBackdrop").hidden = false;
  }

  function init(options) {
    ctx = options || {};
    macrosCache = loadMacros();
  }

  window.SimpleCRMPostCallMacros = {
    init,
    getMacros,
    executeMacro,
    renderDrawerMacros,
    renderPowerDialerMacros,
    openMacroEditorModal,
    computeSmartUsFollowUp
  };
})();
