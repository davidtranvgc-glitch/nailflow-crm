// ==========================================================================
// Simple CRM — Live AI Support Chat Portal Engine (Straight Line Persuasion™ Edition)
// Tích hợp kép:
//   1. Smart CRM Context + Straight Line Persuasion AI (Hoạt động ngay 100%, 0 cần Key,
//      đã nạp trọn bộ "Way of the Wolf" & "Straight Line Persuasion™ Action Book"
//      của Jordan Belfort + kết nối trực tiếp 7.445+ SĐT Tiệm Nail Mỹ)
//   2. Cloud Generative AI (Google Gemini 2.5/2.0 Flash, OpenAI GPT-4o-mini, Groq)
//      kết hợp RAG Truy xuất Kho Tri Thức Kỹ Năng Sale theo từng câu hỏi
// ==========================================================================
(function () {
  "use strict";

  const LS_AI_HISTORY = "simplecrm_ai_chat_history_v2";
  const LS_AI_PROVIDER = "simplecrm_ai_provider_v1";
  const LS_AI_LOCAL_KEY = "simplecrm_ai_local_key_v1";
  const LS_AI_EXPANDED = "simplecrm_ai_expanded_v1";

  const PACKAGES = [
    { name: "Google Business Review Growth — 50 Reviews", price: 149, short: "50 Google Reviews 5 sao thật (Bảo hành vĩnh viễn Lifetime Non-Drop)" },
    { name: "Google Business Review Growth — 100 Reviews", price: 279, short: "100 Google Reviews 5 sao thật (Bảo hành vĩnh viễn Lifetime Non-Drop)" },
    { name: "Nail Salon Solution — 3 Months Package", price: 397, short: "Gói Marketing Tiệm Nail toàn diện 3 tháng" },
    { name: "Custom Website Design & Local SEO Setup", price: 499, short: "Thiết kế Website chuẩn Mỹ + Tối ưu Top Google Maps" },
    { name: "Nail Salon Solution — 6 Months + Ello POS", price: 749, short: "Gói 6 tháng + Tặng kèm hệ thống Ello POS Check-in" },
    { name: "Nail Salon Solution — 12 Months + Ello POS", price: 1399, short: "Gói VIP 12 tháng + Hệ thống Ello POS trọn gói" }
  ];

  let bridge = null;
  let dom = {};
  let chatHistory = [];
  let actionPayloads = new Map();
  let pinnedLeadId = null;
  let isSending = false;
  let serverAiInfo = { checked: false, baseUrl: "", cfgUrl: "", chatUrl: "", hasServerKey: false, serverProvider: "auto", maskedKey: "" };

  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function removeTones(str) {
    if (!str) return "";
    return String(str)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase();
  }

  function nowTimeLabel() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function getKB() {
    return window.SimpleCRMSalesKB || null;
  }

  function cacheDom() {
    const ids = [
      "aiSupportFab", "aiSupportPanel", "aiEngineStatusPill",
      "btnToggleAiSettings", "btnExpandAiPanel", "btnClearAiChat", "btnCloseAiPanel",
      "aiSettingsBox", "aiProviderSelect", "aiApiKeyInput", "aiSettingsSavedHint", "btnSaveAiSettings",
      "aiContextBar", "aiContextLabel", "btnToggleAiKnowledge", "aiKbCountBadge", "btnPickAiLead", "btnClearAiLead",
      "aiKnowledgeBox", "btnToggleAddKbForm", "btnCloseAiKnowledge",
      "aiAddKbForm", "aiKbTitleInput", "aiKbFileInput", "aiKbContentInput", "btnCancelAddKb", "btnSaveCustomKb",
      "aiKnowledgeList",
      "aiLeadPickerBox", "aiLeadSearchInput", "aiLeadSearchResults",
      "aiQuickChips", "aiMessagesList", "aiChatForm", "aiChatInput", "btnSendAiMsg",
      "btnOpenAiContextBar", "btnDrawerAskAi"
    ];
    for (const id of ids) dom[id] = document.getElementById(id);
  }

  function getActiveLead() {
    if (!bridge) return null;
    if (pinnedLeadId) {
      const p = bridge.getLeadById(pinnedLeadId);
      if (p) return p;
    }
    const drawerId = bridge.getActiveDrawerLeadId();
    if (drawerId) {
      const dl = bridge.getLeadById(drawerId);
      if (dl) return dl;
    }
    return null;
  }

  function updateContextBar() {
    if (!dom.aiContextLabel) return;
    const lead = getActiveLead();
    if (lead) {
      const title = lead.salonName ? `${lead.salonName} • ${lead._formattedPhone}` : lead._formattedPhone;
      const st = lead.stateCode ? ` (${lead.stateCode})` : "";
      dom.aiContextLabel.textContent = `🎯 Khách: ${title}${st}${lead.ownerName ? " — " + lead.ownerName : ""}`;
      if (dom.btnClearAiLead) dom.btnClearAiLead.hidden = false;
    } else {
      const total = bridge ? bridge.getAllLeads().length : 7445;
      const rep = bridge ? bridge.getRepName() : "Leon";
      dom.aiContextLabel.textContent = `📊 Simple CRM (${total.toLocaleString("vi-VN")} SĐT • Sale: ${rep})`;
      if (dom.btnClearAiLead) dom.btnClearAiLead.hidden = true;
    }
    updateKnowledgeBadge();
  }

  function updateKnowledgeBadge() {
    const kb = getKB();
    if (!kb || !dom.aiKbCountBadge) return;
    const count = kb.getAllPlaybooks().length;
    dom.aiKbCountBadge.textContent = String(count);
  }

  function renderKnowledgeDrawer() {
    const kb = getKB();
    if (!kb || !dom.aiKnowledgeList) return;
    const list = kb.getAllPlaybooks();
    updateKnowledgeBadge();

    dom.aiKnowledgeList.innerHTML = list.map((pb) => {
      const delBtn = pb.isCustom
        ? `<button type="button" class="ai-kb-del-btn" data-del-kb="${esc(pb.id)}" title="Xóa tài liệu bổ sung này">🗑️ Xóa</button>`
        : "";
      const principlesHtml = (pb.principles || []).map((p) => `<li>${esc(p)}</li>`).join("");
      const scriptHtml = pb.nailScript
        ? `<div class="ai-kb-script">${esc(pb.nailScript)}</div>`
        : "";
      return `
        <article class="ai-kb-card">
          <div class="ai-kb-card-top">
            <div class="ai-kb-title-wrap">
              <span class="ai-kb-icon">${esc(pb.icon || "📘")}</span>
              <div>
                <strong class="ai-kb-title">${esc(pb.title)}</strong>
                <div class="ai-kb-source">${esc(pb.source)}</div>
              </div>
            </div>
            <div class="ai-kb-card-actions">
              <button type="button" class="ai-kb-apply-btn" data-apply-kb="${esc(pb.id)}">⚡ Áp dụng</button>
              ${delBtn}
            </div>
          </div>
          <p class="ai-kb-summary">${esc(pb.summary)}</p>
          <details class="ai-kb-details">
            <summary>Xem nguyên tắc cốt lõi &amp; mẫu thoại thực chiến</summary>
            <ul class="ai-kb-principles">${principlesHtml}</ul>
            ${scriptHtml}
          </details>
        </article>
      `;
    }).join("");
  }

  async function detectAiServerBackend() {
    const candidates = [];
    if (window.location.protocol !== "file:") {
      candidates.push({ base: "", cfg: "/api/ai-config", chat: "/api/ai-chat" });
      candidates.push({ base: "", cfg: "api.php?action=ai_config", chat: "api.php?action=ai_chat" });
    }
    const savedRelay = (localStorage.getItem("simplecrm_mail_relay_url") || "").trim().replace(/\/+$/, "");
    const defRelay = ((window.SIMPLECRM_MAIL_DEFAULT && window.SIMPLECRM_MAIL_DEFAULT.relayUrl) || "").trim().replace(/\/+$/, "");
    for (const r of [savedRelay, defRelay]) {
      if (r && /^https?:\/\//i.test(r)) {
        candidates.push({ base: r, cfg: `${r}/api/ai-config`, chat: `${r}/api/ai-chat` });
      }
    }

    for (const c of candidates) {
      try {
        const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
        const t = ctrl ? setTimeout(() => ctrl.abort(), 4500) : null;
        const res = await fetch(c.cfg, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined });
        if (t) clearTimeout(t);
        if (res.ok && (res.headers.get("content-type") || "").includes("application/json")) {
          const data = await res.json();
          if (data && data.ok) {
            serverAiInfo = {
              checked: true,
              baseUrl: c.base,
              cfgUrl: c.cfg,
              chatUrl: c.chat,
              hasServerKey: Boolean(data.hasServerKey),
              serverProvider: data.provider || "auto",
              maskedKey: data.maskedKey || ""
            };
            refreshEngineStatusPill();
            return;
          }
        }
      } catch (e) {}
    }
    serverAiInfo.checked = true;
    refreshEngineStatusPill();
  }

  function refreshEngineStatusPill() {
    if (!dom.aiEngineStatusPill) return;
    const pref = localStorage.getItem(LS_AI_PROVIDER) || serverAiInfo.serverProvider || "auto";
    const localKey = (localStorage.getItem(LS_AI_LOCAL_KEY) || "").trim();
    const hasCloud = pref !== "builtin" && (Boolean(localKey) || serverAiInfo.hasServerKey);

    if (hasCloud) {
      const isOpenAi = pref === "openai" || (localKey && localKey.startsWith("sk-"));
      dom.aiEngineStatusPill.textContent = isOpenAi ? "✨ GPT + Straight Line" : "✨ Gemini + Straight Line";
    } else {
      dom.aiEngineStatusPill.textContent = "🐺 Straight Line Live";
    }
  }

  function getUSZonesSnapshot() {
    const now = new Date();
    const zones = [
      { code: "ET", name: "Bờ Đông (NY, FL, GA, NC, VA, NJ, PA, MA)", tz: "America/New_York" },
      { code: "CT", name: "Miền Trung (TX, IL, LA, MN, MO, TN)", tz: "America/Chicago" },
      { code: "PT", name: "Bờ Tây / Cali (CA, WA, OR, NV, AZ)", tz: "America/Los_Angeles" }
    ];
    return zones.map((z) => {
      let hour = 12;
      let timeStr = "--:--";
      let dayNum = 2;
      try {
        const parts = new Intl.DateTimeFormat("en-US", {
          timeZone: z.tz,
          hour: "numeric",
          minute: "2-digit",
          hour12: false,
          weekday: "short"
        }).formatToParts(now);
        const hVal = parseInt((parts.find((p) => p.type === "hour") || {}).value || "12", 10);
        const mVal = (parts.find((p) => p.type === "minute") || {}).value || "00";
        const wd = (parts.find((p) => p.type === "weekday") || {}).value || "Tue";
        hour = hVal === 24 ? 0 : hVal;
        timeStr = `${String(hour).padStart(2, "0")}:${mVal}`;
        const wdMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
        dayNum = wdMap[wd] !== undefined ? wdMap[wd] : 2;
      } catch (e) {}

      let status = "closed";
      let advice = "Đang ngoài giờ mở cửa (Tránh gọi làm phiền chủ tiệm)";
      const isWeekend = dayNum === 0 || dayNum === 5 || dayNum === 6;
      if (hour >= 9 && hour < 12) {
        status = "golden";
        advice = isWeekend
          ? "Đầu giờ sáng cuối tuần — Mở lời 4 Giây sắc gọn trước khi khách đông"
          : "🌟 GIỜ VÀNG BUỔI SÁNG — Tiệm vừa mở cửa, chủ tiệm rảnh dễ bắt máy nhất!";
      } else if (hour >= 12 && hour < 14) {
        status = "busy";
        advice = "Giờ nghỉ trưa / Đang làm khách trưa — Nếu bận hãy xin gửi SMS";
      } else if (hour >= 14 && hour < 17) {
        status = isWeekend ? "busy" : "golden";
        advice = isWeekend
          ? "Cuối tuần tiệm rất đông khách — Ưu tiên nhắn SMS hoặc hẹn Thứ 2-4"
          : "🌟 GIỜ VÀNG BUỔI CHIỀU — Khung giờ vắng khách giữa chiều, chạy 3 Vòng lặp chốt đơn rất tốt!";
      } else if (hour >= 17 && hour < 20) {
        status = "busy";
        advice = "Giờ tan tầm Mỹ khách làm Nail đông — Gọi nhanh hoặc hẹn sáng mai 9:30";
      }
      return { ...z, hour, timeStr, status, advice };
    });
  }

  function computeLiveCrmStats() {
    const all = bridge ? bridge.getAllLeads() : [];
    const todayPrefix = new Date().getFullYear() + "-" + String(new Date().getMonth() + 1).padStart(2, "0") + "-" + String(new Date().getDate()).padStart(2, "0");
    const counts = { raw: 0, callback: 0, low: 0, warm: 0, hot: 0, won: 0, lost: 0 };
    let callsToday = 0;
    let dueToday = 0;
    let wonRevenue = 0;
    const byRep = {};

    for (const l of all) {
      if (counts[l.status] !== undefined) counts[l.status]++;
      if (l.status === "won") wonRevenue += Number(l.dealValue) || 0;
      if (l.followUpAt && l.followUpAt.slice(0, 10) <= todayPrefix && l.status !== "won" && l.status !== "lost") {
        dueToday++;
      }
      if (Array.isArray(l.callLogs)) {
        for (const lg of l.callLogs) {
          if (lg && lg.at) {
            const d = new Date(lg.at);
            if (!isNaN(d.getTime())) {
              const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
              if (ds === todayPrefix) callsToday++;
            }
          }
        }
      }
      if (l.assignedTo) {
        if (!byRep[l.assignedTo]) byRep[l.assignedTo] = { total: 0, hotWarm: 0, won: 0, due: 0 };
        byRep[l.assignedTo].total++;
        if (l.status === "hot" || l.status === "warm") byRep[l.assignedTo].hotWarm++;
        if (l.status === "won") byRep[l.assignedTo].won++;
        if (l.followUpAt && l.followUpAt.slice(0, 10) <= todayPrefix && l.status !== "won" && l.status !== "lost") {
          byRep[l.assignedTo].due++;
        }
      }
    }
    const contacted = all.length - counts.raw;
    const convRate = contacted > 0 ? ((counts.won / contacted) * 100).toFixed(1) : "0.0";
    return { total: all.length, counts, callsToday, dueToday, wonRevenue, contacted, convRate, byRep };
  }

  function buildSystemPromptForCloud(userText) {
    const stats = computeLiveCrmStats();
    const zones = getUSZonesSnapshot();
    const lead = getActiveLead();
    const rep = bridge ? bridge.getRepName() : "Leon";
    const kb = getKB();
    const kbPrompt = kb ? kb.buildCompactKnowledgePrompt(userText || "") : "";

    let leadSection = "Hiện chưa ghim khách hàng cụ thể nào.";
    if (lead) {
      const recentLogs = Array.isArray(lead.callLogs)
        ? lead.callLogs.slice(0, 4).map((g) => `- [${g.at}] (${g.by || "Sale"}): ${g.note}`).join("\n")
        : "Chưa có lịch sử gọi.";
      leadSection = [
        `KHÁCH HÀNG ĐANG ĐƯỢC HỖ TRỢ TRỰC TIẾP:`,
        `- SĐT Mỹ: ${lead._formattedPhone} (gốc: ${lead.phone})`,
        `- Tên tiệm Nail: ${lead.salonName || "(Chưa biết tên tiệm)"}`,
        `- Chủ tiệm: ${lead.ownerName || "(Chưa biết tên chủ)"}`,
        `- Email: ${lead.email || "(Chưa có email)"}`,
        `- Bang / Khu vực: ${lead.stateCode || ""} — ${lead.region || ""}`,
        `- Trạng thái hiện tại: ${lead.status} | Sale phụ trách: ${lead.assignedTo || "Chưa gán"}`,
        `- Số lần đã gọi: ${lead.callCount || 0} | Thẻ Quick Tags: ${(lead.tags || []).join(", ") || "Không"}`,
        `- Lịch hẹn gọi lại: ${lead.followUpAt || "Chưa hẹn"}`,
        lead.dealValue ? `- Hợp đồng đã chốt: $${lead.dealValue} (${lead.dealPackage || ""})` : "",
        `- Lịch sử trao đổi gần đây:\n${recentLogs}`
      ].filter(Boolean).join("\n");
    }

    return [
      `Bạn là "Trợ Lý AI Support — Simple CRM", bậc thầy huấn luyện chốt Sale Cold Call theo hệ thống Bán Hàng Đường Thẳng (Straight Line Persuasion™ & Way of the Wolf của Jordan Belfort) chuyên biệt cho thị trường Tiệm Nail tại Mỹ của công ty Simple Marketing US.`,
      `Người đang chat với bạn là nhân viên Sale: ${rep}.`,
      ``,
      `THÔNG TIN DỊCH VỤ & BẢNG GIÁ CHUẨN CỦA SIMPLE MARKETING US:`,
      `- Công ty: Simple Marketing US | Hotline Mỹ: 713-972-6667 | Email: info@simplemarketingus.com | Web: www.simplemarketingus.com`,
      `- Cam kết vàng hạ Ngưỡng Hành Động (Lower Action Threshold): Không hợp đồng ràng buộc (No Contract), Không phí ẩn (No Hidden Fees), Không phí hủy (No Cancellation Fees).`,
      `- Các gói sản phẩm chủ lực:`,
      `  1. Google Business Review Growth (50 Reviews 5 sao thật, bảo hành Lifetime Non-Drop vĩnh viễn không tụt): $149 USD (Gói mồi "Start off small" dễ chốt nhất!)`,
      `  2. Google Business Review Growth (100 Reviews 5 sao thật, bảo hành vĩnh viễn): $279 USD`,
      `  3. Nail Salon Solution - 3 Months Package (Marketing tổng thể tiệm Nail 3 tháng): $397 USD`,
      `  4. Custom Website Design & Local SEO Setup (Thiết kế Web chuẩn Mỹ & đẩy Top Google Maps): $499 USD`,
      `  5. Nail Salon Solution - 6 Months + Ello POS: $749 USD`,
      `  6. Nail Salon Solution - 12 Months + Ello POS: $1,399 USD`,
      `- Thanh toán: Option 1 qua link Payoneer/QR (Card/Bank Debit) hoặc Option 2 chuyển khoản ACH Citibank (Beneficiary: Truong Pham Phu).`,
      ``,
      kbPrompt,
      ``,
      `DỮ LIỆU THỜI GIAN THỰC TRÊN SIMPLE CRM NGAY LÚC NÀY:`,
      `- Tổng data: ${stats.total} SĐT | Kho Data Mới: ${stats.counts.raw} | Gọi lại sau: ${stats.counts.callback} | Ít tiềm năng: ${stats.counts.low} | Warm Leads: ${stats.counts.warm} | Hot Leads: ${stats.counts.hot} | Closed Won: ${stats.counts.won} (Doanh thu: $${stats.wonRevenue})`,
      `- Cuộc gọi hôm nay: ${stats.callsToday} | Cần gọi lại hôm nay/quá hẹn: ${stats.dueToday} | Tỷ lệ chốt: ${stats.convRate}%`,
      `- Giờ Mỹ hiện tại: ${zones.map((z) => `${z.code}: ${z.timeStr} (${z.advice})`).join(" | ")}`,
      ``,
      leadSection,
      ``,
      `CÁC TÍNH NĂNG CỦA HỆ THỐNG SIMPLE CRM:`,
      `- 7 trang Pipeline tự động chuyển trang (Auto-Routing) kèm nút Hoàn tác 5 giây.`,
      `- Đội Sale (Leon & Sully): giao data hàng loạt & tab "🎯 Sale Xem Lại & Follow".`,
      `- Tạo Invoice PDF chuẩn Mỹ ("🧾 Tạo Invoice") tự động điền thông tin khách và chuyển thẳng sang "✉️ Mail Hostinger" (gửi từ info@simplemarketingus.com, tự lưu vào Sent, hỗ trợ dán Ctrl+V ảnh QR vào Option 1).`,
      `- "🖼️ Kho Ảnh": tạo thư mục phân loại Poster/Ảnh sản phẩm, kéo thả hoặc Ctrl+V dán ảnh, Copy ảnh gửi Zalo/SMS hoặc đính kèm thẳng vào Mail Hostinger.`,
      ``,
      `QUY TẮC TRẢ LỜI:`,
      `- Trả lời bằng tiếng Việt sắc bén, thực chiến, đúng tinh thần Sói Già Phố Wall có đạo đức (Ethical Straight Line), chỉ rõ cả NGỮ ĐIỆU GIỌNG NÓI (Tonality) trong ngoặc vuông khi viết kịch bản thoại.`,
      `- Nếu có khách hàng đang ghim, luôn cá nhân hóa tên chủ tiệm / tên tiệm Nail vào kịch bản, vòng lặp Looping, SMS hoặc Email.`
    ].join("\n");
  }

  function registerActionPayload(data) {
    const id = "act_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
    actionPayloads.set(id, data);
    return id;
  }

  // ==================== SMART BUILT-IN STRAIGHT LINE + CRM AI ENGINE (0 CẦN KEY) ====================
  function generateSmartBuiltinReply(userText) {
    const norm = removeTones(userText);
    const lead = getActiveLead();
    const rep = bridge ? bridge.getRepName() : "Leon";
    const stats = computeLiveCrmStats();
    const zones = getUSZonesSnapshot();
    const kb = getKB();

    const ownerCall = lead && lead.ownerName ? lead.ownerName : "anh/chị chủ tiệm";
    const ownerEn = lead && lead.ownerName ? lead.ownerName.replace(/^(anh|chi|chị|co|chu|mr\.?|ms\.?)\s+/i, "").trim() : "there";
    const salonCall = lead && lead.salonName ? lead.salonName.replace(/\s*\[MẪU\]/i, "") : "tiệm Nail của mình";
    const salonEn = lead && lead.salonName ? lead.salonName.replace(/\s*\[MẪU\]/i, "") : "your nail salon";
    const stateHint = lead && lead.stateCode ? `khu vực ${lead.stateCode}` : "khu vực quanh tiệm mình";
    const actions = [];

    // 0. Kiểm tra nếu người dùng hỏi đích danh 1 Tài liệu tùy chỉnh mới nạp vào Kho Kỹ Năng
    if (kb) {
      const customDocs = kb.getAllPlaybooks().filter((p) => p.isCustom);
      for (const cdoc of customDocs) {
        const cTitleNorm = removeTones(cdoc.title);
        if (cTitleNorm && norm.includes(cTitleNorm)) {
          const copyCustom = registerActionPayload({ type: "copy", text: cdoc.rawContent });
          actions.push({ id: copyCustom, label: "📋 Copy tài liệu này", aqua: true });
          return {
            html: `
              <p>📄 <strong>Áp dụng tài liệu nội bộ: "${esc(cdoc.title)}"</strong> cho <strong>${esc(salonCall)}</strong>:</p>
              <div class="ai-script-card">${esc(cdoc.rawContent)}</div>
              <p>💡 Hãy kết hợp nội dung trên với <strong>Ngữ điệu Điềm tĩnh - Hợp lý (Reasonable Man)</strong> và <strong>5 Từ kích hoạt</strong> (<em>"Chỉ có", "Khoản đầu tư nhỏ", "Hầu như toàn bộ"</em>) khi trao đổi với <strong>${esc(ownerCall)}</strong>!</p>
            `,
            actions
          };
        }
      }
    }

    // 1. NGHỆ THUẬT 3 VÒNG LẶP CHỐT ĐƠN (LOOPING), ĐÁNH LỆCH HƯỚNG (DEFLECTION) & ĐÒN HẠNG NẶNG ("ĐỂ SUY NGHĨ / HỎI CHỒNG")
    if (/(looping|vong lap|3 vong|danh lech|deflection|de suy nghi|suy nghi them|think about it|hoi chong|hoi ong xa|hoi vo|ban voi|partner|te nhat|worst that|big guns|start off small|bat dau nho)/.test(norm)) {
      const loopScript = [
        `🛡️ BƯỚC 1 — ĐÁNH LỆCH HƯỚNG (DEFLECTION — Giọng điềm tĩnh, tò mò, KHÔNG cãi lý, KHÔNG nói "Gác tiền bạc sang một bên"):`,
        `"Dạ em nghe rõ ý ${ownerCall} nói rồi! Nhưng trước khi mình suy nghĩ thêm / bàn với gia đình, cho em hỏi thật một câu thôi: Bản thân ý tưởng phủ thêm 50 đánh giá 5 sao thật bảo hành vĩnh viễn để kéo khách Mỹ trắng ở ${stateHint} về ${salonCall} — ${ownerCall} thấy hướng đi này có hợp lý với tiệm mình không ạ?"`,
        `(Chờ khách gật đầu: "Ý tưởng thì cũng hay đó em...")`,
        ``,
        `🔄 VÒNG LẶP #1 (Bán lại Điểm 10 Sản Phẩm + Future Pacing):`,
        `"Chính xác luôn ${ownerCall}! Và cái hay nhất của chương trình này là bên em làm hoàn toàn tự nhiên, bảo hành Lifetime không tụt và KHÔNG trói hợp đồng tháng nào cả. Anh/chị thử hình dung cuối tuần tới khách Mỹ quanh đó gõ 'Nail Salon near me' thấy ${salonCall} nổi bật 4.9 sao kín lịch hẹn thì tuyệt vời cỡ nào!"`,
        ``,
        `🔄 VÒNG LẶP #2 (Bán Điểm 10 Bản Thân & Công Ty bằng Ẩn dụ + Xóa áp lực):`,
        `"[Hạ giọng chân thành — Utter Sincerity] Xin ${ownerCall} đừng hiểu lầm sự nhiệt huyết của em là đang hối thúc mình nha — thật sự em không giàu lên từ một đơn $149 này đâu, cái em cần là làm thật hiệu quả cho ${salonCall} để ${ownerCall} còn thương mà giới thiệu bạn bè nghề Nail cho em! Cho em hỏi thật: nếu 2 năm qua em đã phụ trách Marketing giúp tiệm mình khách ra vô nườm nượp mỗi tuần rồi, chắc hôm nay ${ownerCall} không cần phải đắn đo vì khoản đầu tư chỉ có $149 đúng không ạ?"`,
        ``,
        `💣 VÒNG LẶP #3 — ĐÒN HẠNG NẶNG ("ĐIỀU TỆ NHẤT CÓ THỂ XẢY RA" + "BẮT ĐẦU NHỎ" + IM LẶNG):`,
        `"[Giọng nhẹ nhàng, hợp tình hợp lý — Disarming & Reasonable Man] Giả sử trường hợp tệ nhất đi — em nói sai hết, gói này không mang lại khách nhiều như kỳ vọng, thì $149 (chỉ bằng 2 bộ móng bột) có làm tiệm mình nghèo đi được không ${ownerCall}? Chắc chắn là không! Nhưng đổi lại, chỉ cần kết quả tốt bằng MỘT NỬA các tiệm Nail bên em đang chăm sóc thôi, thì điều tiếc duy nhất là em đã không gọi cho mình sớm hơn 6 tháng trước! Mình bắt đầu nhỏ (Start off small) với gói $149 ngay hôm nay để kiểm chứng thực tế nhé — nghe quá hợp lý đúng không ${ownerCall}?"`,
        `👉 [QUY TẮC VÀNG SAU CÂU CHỐT]: IM LẶNG TUYỆT ĐỐI chờ khách trả lời!`
      ].join("\n");

      const copyId = registerActionPayload({ type: "copy", text: loopScript });
      actions.push({ id: copyId, label: "📋 Copy Kịch Bản 3 Vòng Lặp", aqua: true });
      if (lead) {
        const invId = registerActionPayload({ type: "open_invoice", leadId: lead.id });
        actions.push({ id: invId, label: "🧾 Mở sẵn Invoice $149" });
      }
      return {
        html: `
          <p>🔄 <strong>Nghệ Thuật 3 Vòng Lặp Chốt Đơn (Straight Line Looping — Jordan Belfort)</strong> cá nhân hóa cho <strong>${esc(salonCall)}</strong>:</p>
          <p><em>"Cuộc bán hàng chỉ THỰC SỰ BẮT ĐẦU khi khách nói câu từ chối đầu tiên! 'Để chị suy nghĩ / Hỏi ông xã' không phải lời từ chối thật — đó chỉ là màn khói (stall) vì chưa đủ Ba Điểm 10."</em></p>
          <div class="ai-script-card">${esc(loopScript)}</div>
        `,
        actions
      };
    }

    // 2. CHẨN ĐOÁN BA ĐIỂM 10 (THREE 10s) & HẠ NGƯỠNG HÀNH ĐỘNG (ACTION THRESHOLD / BUYING SCALE)
    if (/(ba diem 10|3 diem 10|three 10|three tens|diem 10|certainty|do chac chan|nguong hanh dong|action threshold|pain threshold|buying scale|vet thuong)/.test(norm)) {
      const diagScript = [
        `🔍 CÂU HỎI ĐO LƯỜNG ĐIỂM 10 TRỰC TIẾP:`,
        `"${ownerCall} ơi, trên thang điểm từ 1 tới 10 — 10 là cực kỳ ưng ý còn 1 là hoàn toàn không phù hợp — nếu ${salonCall} có thêm 50 đánh giá 5 sao thật bảo hành vĩnh viễn để vượt mặt các tiệm đối thủ ở ${stateHint} mà khoản đầu tư chỉ có $149 một lần, không hợp đồng tháng, ${ownerCall} chấm ý tưởng này mấy điểm ạ?"`,
        ``,
        `⚖️ CÔNG THỨC HẠ NGƯỠNG HÀNH ĐỘNG (XÓA "VẾT THƯƠNG MUA HÀNG" CŨ):`,
        `90% chủ tiệm Nail từng bị agency Mỹ thu $300–$500/tháng trói hợp đồng 1 năm mà không ra khách (Ngưỡng hành động cao). Hãy dùng 3 chìa khóa hạ ngưỡng ngay lập tức:`,
        `  1. No Contract / No Hidden Fees / No Cancellation Fees (Zero rủi ro trói buộc).`,
        `  2. Bảo hành Lifetime Non-Drop (Tụt review nào bù miễn phí review đó).`,
        `  3. Bắt đầu nhỏ chỉ $149 + Future Pacing (Vẽ bức tranh thứ 2–thứ 4 ghế thợ vẫn kín khách Mỹ walk-in).`
      ].join("\n");

      const copyId = registerActionPayload({ type: "copy", text: diagScript });
      actions.push({ id: copyId, label: "📋 Copy Câu Đo Ba Điểm 10", aqua: true });
      return {
        html: `
          <p>🔟 <strong>Chẩn Đoán Ba Điểm 10 (Three 10s) &amp; Ngưỡng Hành Động (Action Threshold)</strong> từ <em>Way of the Wolf</em> cho <strong>${esc(salonCall)}</strong>:</p>
          <ul>
            <li><strong>Điểm 10 #1 — Yêu Sản Phẩm:</strong> Khách phải thấy rõ cả <em>Logic</em> ($149 = 2 bộ móng, hoàn vốn ngay tuần đầu) lẫn <em>Cảm xúc</em> (hãnh diện khi tiệm đứng Top 4.9⭐ khu vực).</li>
            <li><strong>Điểm 10 #2 — Tin &amp; Quý ${esc(rep)} ("You Care"):</strong> Lắng nghe gấp đôi nói, đồng cảm nỗi vất vả quản lý thợ và vắng khách ngày đầu tuần.</li>
            <li><strong>Điểm 10 #3 — Tin Tưởng Simple Marketing US:</strong> Trụ sở Houston TX rõ ràng, Hotline Mỹ <code>713-972-6667</code>, xuất Invoice PDF &amp; Email công ty <code>info@simplemarketingus.com</code> minh bạch.</li>
          </ul>
          <div class="ai-script-card">${esc(diagScript)}</div>
        `,
        actions
      };
    }

    // 3. 10 NGỮ ĐIỆU THÔI MIÊN QUA ĐIỆN THOẠI (91% TONALITY) & 5 TỪ KÍCH HOẠT (TRIGGER WORDS) / 7 OFFSETTING PATTERNS
    if (/(ngu dieu|tonality|10 ngu dieu|91%|thi tham|power whisper|reasonable man|tu kich hoat|trigger word|5 tu|7 mau cau|offsetting|virtually|cash outlay)/.test(norm)) {
      const toneScript = [
        `🎙️ BẢN ĐỒ ĐẠO DIỄN NGỮ ĐIỆU & 5 TỪ KÍCH HOẠT CHO ${salonCall.toUpperCase()}:`,
        ``,
        `1. [Giây 1–4 | Giọng tươi sáng, bật năng lượng + Lên giọng nhẹ cuối câu ↗ tạo đồng thuận ngầm]:`,
        `"Hi ${ownerCall}! Em là ${rep} bên Simple Marketing US ở Houston, Texas đây ạ↗!"`,
        ``,
        `2. [Giây 5–12 | Hạ nhỏ giọng Bí ẩn & Khan hiếm — Power Whisper / Scarcity]:`,
        `"Lý do hôm nay em gọi riêng cho mình... bởi vì (Because) bên em chỉ nhận tối đa 2 tiệm Nail trong cùng 1 zip code ở ${stateHint} để đẩy lên Top Google Maps thôi..."`,
        ``,
        `3. [Khi khách chia sẻ khó khăn | Giọng trầm ấm 'I Care' & 'I Feel Your Pain']:`,
        `"Dạ em hiểu cảm giác đó lắm, ngày đầu tuần mà thợ ngồi không bấm điện thoại là mình làm chủ sốt ruột nhất..."`,
        ``,
        `4. [Khi báo giá & Xóa rào cản | Đủ 5 Trigger Words + Offsetting + Giọng Điềm Tĩnh Hợp Lý 'Disarming']:`,
        `"Em rất sẵn lòng (I'd be glad to) hỗ trợ trọn gói từ A-Z cho mình — bắt đầu cực kỳ đơn giản luôn, ${ownerCall} không phải đụng tay vào kỹ thuật gì cả. Hầu như toàn bộ (Virtually) các tiệm Nail đi gói này bên em đều tăng khách gọi chỉ đường ngay tháng đầu bởi vì (Because) lợi ích quá lớn mà rủi ro gần như bằng 0. Khoản đầu tư nhỏ ban đầu (Cash outlay) chỉ có (Only) $149 thôi ạ — quá hợp lý để ${salonCall} mình thử nghiệm ngay đúng không ${ownerCall}?"`
      ].join("\n");

      const copyId = registerActionPayload({ type: "copy", text: toneScript });
      actions.push({ id: copyId, label: "📋 Copy Kịch Bản Đạo Diễn Ngữ Điệu", aqua: true });
      return {
        html: `
          <p>🎙️ <strong>91% Sức Mạnh Cold Call Nằm Ở Ngữ Điệu (10 Tonalities) + 5 Từ Kích Hoạt (Module 3 &amp; 9 Action Book):</strong></p>
          <ul>
            <li><strong>5 Từ Kích Hoạt (Trigger Words):</strong> <code>Hầu như toàn bộ (Virtually)</code> • <code>Chỉ có (Only)</code> trước mọi con số tiền • <code>Bởi vì (Because)</code> • <code>Khoản đầu tư nhỏ (Cash outlay)</code> thay cho "chi phí/tốn tiền" • <code>Em rất sẵn lòng (I'd be glad to)</code>.</li>
            <li><strong>Quy tắc Vàng khi xin đơn:</strong> Tuyệt đối KHÔNG gằn giọng áp lực ở câu chốt cuối — hãy mỉm cười, hạ giọng sang <strong>Điềm tĩnh &amp; Hợp tình hợp lý (Calm &amp; Reasonable Man)</strong>!</li>
          </ul>
          <div class="ai-script-card">${esc(toneScript)}</div>
        `,
        actions
      };
    }

    // 4. "BÁN CHO TÔI CÂY BÚT NÀY", 4 NHÓM KHÁCH & 10 QUY TẮC ĐÃI VÀNG (PROSPECTING / QUALIFYING / TRANSITION)
    if (/(ban cay but|sell me this pen|4 nhom khach|archetype|lookie|buyers in heat|sang loc|qualifying|10 quy tac|dat cau hoi|dai vang|sifter|powder dry|thuoc sung|transition|cau chuyen tiep)/.test(norm)) {
      const qualScript = [
        `1️⃣ XIN PHÉP HỎI + LÝ DO CHÍNH ĐÁNG (Rule #4 — Ask Permission + Justifier):`,
        `"${ownerCall} ơi, cho em hỏi nhanh 2 câu ngắn gọn thôi bởi vì em muốn chắc chắn giải pháp bên em thực sự khớp 100% với ${salonCall}, đỡ làm mất thời gian vàng bạc của mình nha?"`,
        ``,
        `2️⃣ CÂU HỎI TỔNG QUÁT → CỤ THỂ (Big Picture → Specific — Module 7):`,
        `• "Hiện tại lượng khách walk-in đầu tuần từ Thứ 2 đến Thứ 4 của ${salonCall} đã kín ghế thợ chưa, hay chủ yếu chỉ đông dịp cuối tuần thôi ạ?"`,
        `• "Trước giờ tiệm mình đã từng chạy quảng cáo hay làm Google Reviews với bên nào chưa, và điều gì làm ${ownerCall} chưa hài lòng nhất ở mấy bên đó?"`,
        `*(Lưu ý Rule #8: Giữ thuốc súng khô — Đừng vội khoe hết ưu đãi lúc này; khi khách than vắng khách, hãy đồng cảm sâu sắc!)*`,
        ``,
        `3️⃣ CÂU CHUYỂN TIẾP QUYỀN LỰC (Rule #9 — The Powerful Transition, tr. 122 Action Book):`,
        `"Em hiểu rõ bức tranh của tiệm mình rồi! Thực sự dựa trên tất cả những gì ${ownerCall} vừa chia sẻ với em, thì chương trình Tăng Trưởng Google Maps Không Hợp Đồng bên em đúng là sinh ra hoàn toàn phù hợp (perfect fit) với ${salonCall} luôn!"`
      ].join("\n");

      const copyId = registerActionPayload({ type: "copy", text: qualScript });
      actions.push({ id: copyId, label: "📋 Copy Bộ Câu Hỏi Đãi Vàng", aqua: true });
      return {
        html: `
          <p>⛏️ <strong>Nghệ Thuật Đãi Vàng (Sifter, Not Alchemist) &amp; Bài Học "Hãy Bán Cho Tôi Cây Bút Này" (Ch. 9–10 Way of the Wolf):</strong></p>
          <ul>
            <li><strong>4 Nhóm khách trong 7.445 SĐT:</strong> <strong>Buyers in Heat</strong> (15–20% cần gấp → chốt ngay) • <strong>Buyers in Power</strong> (30% có nhu cầu → khuếch đại nỗi đau mất khách vào tay đối thủ) • <strong>Lookie-loos</strong> (30% hỏi dạo) • <strong>Mistakes</strong> (20% không bao giờ mua → chuyển sang <em>Lưu trữ</em> trong 30 giây, đừng cố biến quặng sắt thành vàng!).</li>
          </ul>
          <div class="ai-script-card">${esc(qualScript)}</div>
        `,
        actions
      };
    }

    // 5. ĐƯỜNG THẲNG (STRAIGHT LINE / 3 NGUYÊN TẮC / KÉO KHÁCH TỪ SAO DIÊM VƯƠNG PLUTO VỀ ĐƯỜNG THẲNG)
    if (/(duong thang|straight line|sao diem vuong|pluto|3 nguyen tac|kiem soat cuoc goi|lan man|dao duc)/.test(norm)) {
      const plutoScript = [
        `🪐 MẪU THOẠI KÉO CHỦ TIỆM TỪ "SAO DIÊM VƯƠNG" QUAY VỀ ĐƯỜNG THẲNG (Không bao giờ ngắt lời thô lỗ!):`,
        `"Dạ nghe ${ownerCall} kể chuyện nghề Nail ở ${stateHint} mùa này vậy là em thương và hiểu liền, bên Houston mấy anh chị chủ tiệm thân với em cũng chia sẻ y chang vậy luôn!`,
        `Nhân tiện đang nói tới chuyện giữ khách, ${ownerCall} cho em hỏi thăm xíu là hiện tại khách Mỹ mới tìm tới ${salonCall} chủ yếu qua Google Maps hay nguồn nào là chính ạ?"`
      ].join("\n");

      const copyId = registerActionPayload({ type: "copy", text: plutoScript });
      actions.push({ id: copyId, label: "📋 Copy Câu Điều Hướng Đường Thẳng", aqua: true });
      return {
        html: `
          <p>📏 <strong>Hệ Thống Bán Hàng Đường Thẳng &amp; 3 Nguyên Tắc Sống Còn (Ch. 1–2 Way of the Wolf &amp; Module 1):</strong></p>
          <ol>
            <li><strong>Tạo Thiện Cảm Tức Thì (Instant Rapport):</strong> Đừng tán gẫu vô bổ — chủ tiệm chỉ nể trọng khi thấy bạn sắc bén và giúp họ kiếm thêm tiền.</li>
            <li><strong>Thu Thập Thông Tin (Gather Intelligence):</strong> Không bao giờ giới thiệu gói giá trước khi biết nỗi đau của tiệm.</li>
            <li><strong>Kiểm Soát Đường Thẳng (Control the Sale):</strong> Mỗi câu bạn nói đều phải vừa xây thiện cảm vừa tiến gần hơn tới điểm Chốt (Close), tuyệt đối không bay ra Sao Diêm Vương (Pluto) và luôn giữ <strong>2 Quy tắc Đạo đức</strong> (chỉ bán gói thực sự mang lại lợi ích thật cho tiệm).</li>
          </ol>
          <div class="ai-script-card">${esc(plutoScript)}</div>
        `,
        actions
      };
    }

    // 6. QUẢN TRỊ TÂM LÝ 4C, NEO CẢM XÚC NLP, PHỄU "A LOT" TÍNH NGƯỢC & KHÁCH HÀNG TRỌN ĐỜI
    if (/(tam ly|state management|4c|neo cam xuc|neo tam ly|nlp|anchoring|mui huong|act as if|pheu a lot|a lot|tinh nguoc|khach hang tron doi|customers for life|xin gioi thieu|referral|bom nang luong)/.test(norm)) {
      const targetWeeklyUsd = 2000;
      const avgDeal = stats.counts.won > 0 && stats.wonRevenue > 0 ? Math.round(stats.wonRevenue / stats.counts.won) : 297;
      const neededDealsWeek = Math.max(4, Math.ceil(targetWeeklyUsd / avgDeal));
      const neededPitchesWeek = neededDealsWeek * 3;
      const neededConnectsWeek = neededPitchesWeek * 3;
      const neededDialsDay = Math.ceil((neededConnectsWeek * 2.5) / 5);

      const dueAct = registerActionPayload({ type: "jump_due" });
      const rawAct = registerActionPayload({ type: "jump_tab", tab: "raw" });
      actions.push({ id: rawAct, label: `🚀 Bấm gọi Kho Data Mới (${stats.counts.raw.toLocaleString("vi-VN")})`, aqua: true });
      actions.push({ id: dueAct, label: `⏰ Gọi khách hẹn hôm nay (${stats.dueToday})` });

      return {
        html: `
          <p>🧠 <strong>Quản Trị Tâm Lý Đỉnh Cao (4C + NLP Anchoring) &amp; Phễu Tính Ngược "A Lot" (Module 4, 5, 8 &amp; 10 Action Book):</strong></p>
          <ul>
            <li><strong>📊 Phễu "A Lot" Tính Ngược Mục Tiêu Cho ${esc(rep)}</strong> (dựa trên trung bình đơn <strong>\$${avgDeal}</strong> trên CRM; hôm nay đã gọi <strong>${stats.callsToday}</strong> cuộc):
              <br/>Mục tiêu <strong>\$${targetWeeklyUsd.toLocaleString("en-US")}/tuần</strong> → Cần chốt <strong>${neededDealsWeek} đơn/tuần</strong> → Cần <strong>${neededPitchesWeek} cuộc tư vấn sâu (Warm/Hot)</strong> → Cần <strong>${neededConnectsWeek} chủ tiệm nghe máy</strong> → Chỉ cần kiểm soát 100% <strong>~${neededDialsDay} cuộc bấm gọi/ngày (Dials)</strong>!</li>
            <li><strong>⚓ Kỹ thuật Neo Chiến Thắng 10 Giây (NLP + Olfactory Anchoring):</strong> Ngay khoảnh khắc vừa chốt xong 1 đơn <em>Closed Won 🎉</em> trên Simple CRM (đỉnh điểm cảm xúc 4C: <em>Certainty, Clarity, Confidence, Courage</em>), hãy đứng dậy nắm chặt tay hô <em>"Yes!"</em> (hoặc hít hương cà phê/tinh dầu quen thuộc trên bàn). Trước mỗi pha gọi chốt Hot Lead tiếp theo, kích hoạt lại đúng động tác đó để giọng nói tràn đầy uy lực chiến thắng!</li>
            <li><strong>💎 5 Bí Quyết Tạo Khách Hàng Trọn Đời &amp; Xin Referral:</strong> Xử lý ngay khi khách cần (đừng né máy) • Trung thực 100% • Ghi chú chuyện gia đình/sở thích chủ tiệm vào Timeline CRM • Gửi Email cảm ơn từ <code>info@simplemarketingus.com</code> và xin giới thiệu 2 tiệm bạn bè ở bang khác!</li>
          </ul>
        `,
        actions
      };
    }

    // 7. Yêu cầu soạn Email (Tiếng Anh hoặc Việt)
    if (/(email|viet mail|soan mail|gui mail|thu chào|invoice mail)/.test(norm)) {
      const is749 = /749|6 thang|pos/.test(norm);
      const is397 = /397|3 thang/.test(norm);
      const pkgName = is749
        ? "Nail Salon Solution (6 Months + Ello POS System — Only $749)"
        : (is397 ? "3-Month Nail Salon Growth Package (Only $397)" : "Google Business Review Growth (50 Authentic 5-Star Reviews — Only $149)");
      const priceStr = is749 ? "$749" : (is397 ? "$397" : "$149");
      const subject = `${salonEn !== "your nail salon" ? salonEn + " — " : ""}Google Maps Growth Plan (No Contract) | Simple Marketing US`;
      const emailBodyPlain = [
        `Hi ${ownerEn},`,
        ``,
        `It was a pleasure speaking with you regarding ${salonEn}! Because we only partner with a select few salons in each area to maximize Top 3 Google Maps visibility, I would be glad to share our most popular starter option — ${pkgName}:`,
        ``,
        `• Virtually all of our partner nail salons see stronger local walk-in calls within the first 30 days`,
        `• 100% Authentic 5-Star Google Reviews backed by our Lifetime Non-Drop Warranty`,
        `• Incredibly easy to get started — our team handles everything step-by-step for you`,
        `• Small one-time investment of only ${priceStr} USD (No contract, no hidden fees, no cancellation fees — huge upside with virtually zero downside)`,
        ``,
        `Simply reply to this email or call/text me directly at 713-972-6667 whenever you're ready, and we'll get started right away for ${salonEn}!`,
        ``,
        `Best regards,`,
        `${rep} — Simple Marketing US`,
        `Phone: 713-972-6667 | Email: info@simplemarketingus.com`,
        `Website: www.simplemarketingus.com`
      ].join("\n");

      const copyId = registerActionPayload({ type: "copy", text: emailBodyPlain });
      const mailId = registerActionPayload({
        type: "open_mail",
        leadId: lead ? lead.id : null,
        subject,
        bodyText: emailBodyPlain
      });
      actions.push({ id: mailId, label: "✉️ Đưa thẳng vào Mail Hostinger", aqua: true });
      actions.push({ id: copyId, label: "📋 Copy nội dung Email" });

      return {
        html: `
          <p>✉️ Mẫu <strong>Email chuẩn Mỹ tích hợp sẵn 5 Trigger Words của Jordan Belfort</strong> (<em>Virtually, Because, Only, Investment, I would be glad to</em> + <em>Huge upside, zero downside</em>) cho <strong>${esc(salonCall)}</strong>:</p>
          <div class="ai-script-card"><strong>Subject:</strong> ${esc(subject)}\n\n${esc(emailBodyPlain)}</div>
          <p>💡 Bấm <strong>"✉️ Đưa thẳng vào Mail Hostinger"</strong> bên dưới để mở ngay khung gửi thư từ <code>info@simplemarketingus.com</code>!</p>
        `,
        actions
      };
    }

    // 8. Yêu cầu soạn SMS / Zalo / Tin nhắn ngắn
    if (/(sms|zalo|tin nhan|nhan tin|text|imessage|bang gia)/.test(norm)) {
      const smsVi = `Dạ chào ${ownerCall}, em là ${rep} bên Simple Marketing US vừa gọi cho mình ở ${salonCall} ạ! Em rất sẵn lòng gửi nhanh các gói đẩy Top Google Maps (KHÔNG hợp đồng ràng buộc, rủi ro bằng 0) để mình tham khảo:\n- 50 Google Reviews 5 sao thật (Bảo hành vĩnh viễn không tụt): Khoản đầu tư chỉ có $149\n- 100 Google Reviews 5 sao: Chỉ có $279\n- Marketing tổng thể 3 tháng: Chỉ có $397 (6 tháng tặng máy Ello POS: $749)\nBắt đầu cực kỳ đơn giản, bên em lo trọn gói từ A-Z. Rảnh tay ${ownerCall} nhắn lại giúp em nhé! (713-972-6667)`;
      const smsEn = `Hi ${ownerEn}! This is ${rep} from Simple Marketing US following up for ${salonEn}. Here are our no-contract Nail Salon growth options (huge upside, zero contract risk):\n• 50 Authentic 5-Star Google Reviews (Lifetime Non-Drop Warranty): Only $149\n• 3-Month Salon Growth Package: Only $397\n• 6-Month Growth + Free Ello POS: Only $749\nIncredibly easy to get started — text me back anytime when you have a free minute!`;

      const copyViId = registerActionPayload({ type: "copy", text: smsVi });
      const copyEnId = registerActionPayload({ type: "copy", text: smsEn });
      actions.push({ id: copyViId, label: "📋 Copy SMS Tiếng Việt", aqua: true });
      actions.push({ id: copyEnId, label: "📋 Copy SMS Tiếng Anh" });
      if (lead) {
        const noteId = registerActionPayload({ type: "save_note", leadId: lead.id, note: "💬 Đã gửi SMS bảng giá Straight Line ($149 / $397 / $749 — No Contract)." });
        actions.push({ id: noteId, label: "📝 Lưu vào Ghi chú khách" });
      }

      return {
        html: `
          <p>💬 2 phiên bản <strong>SMS / iMessage áp dụng Trigger Words ("Chỉ có / Only", "Khoản đầu tư", "Rủi ro bằng 0")</strong> cho <strong>${esc(salonCall)}</strong>:</p>
          <p><strong>🇻🇳 Bản cho chủ tiệm người Việt tại Mỹ:</strong></p>
          <div class="ai-script-card">${esc(smsVi)}</div>
          <p><strong>🇺🇸 Bản tiếng Anh ngắn gọn:</strong></p>
          <div class="ai-script-card">${esc(smsEn)}</div>
        `,
        actions
      };
    }

    // 9. Xử lý từ chối (Objection Handling thực chiến ngành Nail Mỹ + Straight Line Deflection & Action Threshold)
    if (/(tu choi|che dat|gia cao|dang dung|ben khac|ban lam khach|khong can|gap tho|so tut|luong lu)/.test(norm)) {
      let specificTitle = "Xử lý từ chối chuẩn Straight Line cho Chủ Tiệm Nail Mỹ";
      let scriptText = "";

      if (/(ban|lam khach|dong khach)/.test(norm)) {
        specificTitle = "Khi chủ tiệm nói: \"Chị đang bận làm khách em ơi!\" (Sắc bén + Xin lịch hẹn chuẩn)";
        scriptText = `[Giọng nhanh nhẹn, tôn trọng thời gian — Sharp as a tack]\n"Dạ tuyệt quá, khách đông là lộc lớn của tiệm mình ạ! Em chỉ xin đúng 5 giây thôi: em rất sẵn lòng nhắn trước ưu đãi gói 50 Review 5 sao bảo hành vĩnh viễn (chỉ có $149, không hợp đồng) qua SMS số này cho ${ownerCall}, tầm sáng Thứ 2 lúc 9h30 tiệm vắng khách hơn em gọi lại đúng 2 phút trao đổi với mình nha — hợp lý không ạ?"`;
      } else if (/(ben khac|dang dung|co cong ty|hop dong)/.test(norm)) {
        specificTitle = "Khi khách nói: \"Tiệm đang chạy Marketing bên công ty khác rồi\" (Đánh lệch hướng + Gói bổ trợ $149)";
        scriptText = `[Giọng tán thưởng + Chuyển hướng mượt — Deflection]\n"Dạ tuyệt quá, ${salonCall} mình đầu tư Marketing bài bản vậy hèn chi thương hiệu rất tốt! Thực ra hầu như toàn bộ các chủ tiệm làm việc với bên em ban đầu cũng đã có 1 bên chạy Web/FB rồi, bởi vì gói bên em không hề đụng chạm bên cũ mà là vũ khí cộng thêm: phủ 50 Google Reviews 5 sao thật có bảo hành vĩnh viễn với khoản đầu tư một lần chỉ có $149 (không hợp đồng tháng). ${ownerCall} bắt đầu nhỏ với gói $149 này để so sánh hiệu quả kéo khách Mỹ trực tiếp với bên kia nhé — quá hợp lý đúng không ạ?"`;
      } else if (/(gap tho|chua gap chu|chu khong co|le tan)/.test(norm)) {
        specificTitle = "Khi gặp Thợ / Lễ tân (Vượt Gatekeeper bằng Vị thế Chuyên gia — Authority)";
        scriptText = `[Giọng tự tin, chuyên nghiệp như đối tác quen — Expert & Authority]\n"Dạ cảm ơn mình nhiều nha! Em là ${rep} gọi từ bộ phận tối ưu Google Maps bên Houston có thông tin quan trọng về thứ hạng hiển thị khu vực ${stateHint} cần báo nhanh cho anh/chị chủ ${salonCall}. Thường anh/chị chủ hay ghé tiệm tầm mấy giờ sáng để em gọi lại, hay mình cho em xin tên anh/chị chủ để em nhắn tin trước khỏi làm phiền tiệm lúc đông khách ạ?"`;
      } else {
        specificTitle = "Khi khách chê Giá cao / Ngại tốn tiền (Đánh lệch hướng Deflection + Hạ Ngưỡng Hành Động + Đòn 'Tệ nhất')";
        scriptText = `[Bước 1 — Đánh lệch hướng, giọng điềm tĩnh]:\n"Dạ em nghe rõ băn khoăn của ${ownerCall} rồi — rất nhiều chủ tiệm từng bị mấy công ty bắt ký hợp đồng $400-$500 mỗi tháng mà không ra khách! Nhưng tạm khoan nói gói lớn, cho em hỏi thật: bản thân ý tưởng đẩy ${salonCall} lên Top Google Maps với dàn review 5 sao uy tín để hút khách Mỹ walk-in thì ${ownerCall} thấy có hợp lý không ạ?"\n\n[Bước 2 — Hạ Ngưỡng Hành Động + Bắt đầu nhỏ $149]:\n"Chính vì hiểu nỗi lo đó nên bên Simple Marketing US hoàn toàn KHÔNG có hợp đồng ràng buộc (No Contract). Thay vì vào gói $397 hay $749, mình bắt đầu nhỏ (Start off small) với gói 50 Google Reviews bảo hành vĩnh viễn — khoản đầu tư chỉ có $149 (tương đương đúng 2 bộ móng bột). Tệ nhất đi nữa thì $149 cũng không ảnh hưởng gì tài chính tiệm mình, nhưng khi khách mới nhìn thấy tiệm 4.9 sao gọi tới đặt lịch liên tục thì lợi nhuận gấp cả chục lần. Mình thử trước gói nhỏ $149 hôm nay nhé — hợp lý không ${ownerCall}?"`;
      }

      const copyId = registerActionPayload({ type: "copy", text: scriptText });
      actions.push({ id: copyId, label: "📋 Copy Kịch Bản Xử Lý Từ Chối", aqua: true });
      return {
        html: `
          <p>🛡️ <strong>${esc(specificTitle)}:</strong></p>
          <div class="ai-script-card">${esc(scriptText)}</div>
          <p>💡 <em>Bí quyết Straight Line:</em> Không bao giờ tranh cãi trực diện về giá — hãy dùng <strong>Deflection</strong> xác nhận khách vẫn thích ý tưởng, sau đó hạ <strong>Action Threshold</strong> bằng gói mồi <strong>Chỉ có \$149 (No Contract)</strong>!</p>
        `,
        actions
      };
    }

    // 10. Kịch bản mở lời Cold Call chuẩn 4 GIÂY ĐẦU TIÊN (First 4 Seconds — Way of the Wolf Ch. 3 & Action Book tr. 52, 177)
    if (/(kich ban|cold call|mo loi|4 giay|four seconds|chao hang|bat dau goi|goi sao|tu van khach nay)/.test(norm)) {
      const script = [
        `⚡ GIAI ĐOẠN 1 — 4 GIÂY ĐẦU TIÊN (Sắc bén • Nhiệt huyết nén nội lực • Vị thế Chuyên gia):`,
        `[Ngồi thẳng lưng, mỉm cười, bật năng lượng ở tên khách + lên giọng nhẹ cuối câu ↗]:`,
        `"Hi ${ownerCall}! Em là ${rep} gọi từ Simple Marketing US bên Houston, Texas đây ạ↗! Hôm nay ${salonCall} mình đông khách không anh/chị?"`,
        ``,
        `🔉 GIAI ĐOẠN 2 — LÝ DO GỌI BÍẨN & KHAN HIẾM (Hạ nhẹ âm lượng — Power Whisper + Xin 60 giây):`,
        `"Tuyệt quá! Lý do hôm nay em gọi nhanh cho mình... bởi vì bên em vừa rà soát thứ hạng Google Maps các tiệm Nail ở ${stateHint}, thấy ${salonCall} có vị trí cực đẹp để bứt lên Top 3 hút khách Mỹ walk-in — nếu ${ownerCall} có đúng 60 giây thôi, em chia sẻ nhanh ý tưởng này cho mình nghe thử nhé, được không ạ?"`,
        ``,
        `⛏️ GIAI ĐOẠN 3 — 2 CÂU SÀNG LỌC ĐÃI VÀNG & CHUYỂN TIẾP (Qualifying + Transition):`,
        `"Để đỡ mất thời gian của mình, cho em hỏi nhanh: hiện những ngày đầu tuần Thứ 2 đến Thứ 4 ghế thợ tiệm mình đã kín lịch chưa, hay chủ yếu chỉ đông cuối tuần thôi ạ?"`,
        `[Khách trả lời → Đồng cảm 'I Care' rồi chốt câu Chuyển Tiếp]:`,
        `"Em hiểu hoàn toàn luôn! Dựa trên đúng những gì ${ownerCall} vừa chia sẻ, thì gói phủ 50 Google Reviews 5 sao thật bảo hành vĩnh viễn bên em — khoản đầu tư thử nghiệm chỉ có $149 một lần, KHÔNG hợp đồng ràng buộc — thực sự sinh ra hoàn toàn phù hợp với ${salonCall} lúc này luôn!"`,
        ``,
        `🎯 GIAI ĐOẠN 4 — XIN ĐƠN / XIN EMAIL GỬI BÁO CÁO (Giọng Điềm Tĩnh Hợp Lý — Reasonable Man):`,
        `"Em gửi ngay bản kế hoạch + ưu đãi gói $149 qua Email/SMS để ${ownerCall} xem và mình bắt đầu nhỏ cho tiệm ngay tuần này luôn nhé — quá hợp lý đúng không ạ?"`
      ].join("\n");

      const copyId = registerActionPayload({ type: "copy", text: script });
      actions.push({ id: copyId, label: "📋 Copy Kịch Bản Đường Thẳng 4 Giây", aqua: true });
      if (lead) {
        const openId = registerActionPayload({ type: "open_drawer", leadId: lead.id });
        actions.push({ id: openId, label: "📞 Mở bảng gọi khách này" });
      }
      return {
        html: `
          <p>🐺 <strong>Kịch Bản Cold Call Đường Thẳng Chuẩn "4 Giây Đầu Tiên" (Jordan Belfort)</strong> dành riêng cho <strong>${esc(salonCall)}</strong>:</p>
          <div class="ai-script-card">${esc(script)}</div>
          <p>💡 <strong>Lưu ý từ Sói Già Phố Wall:</strong> Trong 4 giây đầu, nếu bạn rụt rè đọc như robot, bạn mất tới 8 lần tương tác mới gỡ lại được! Hãy giữ đúng 3 ấn tượng: <strong>Sắc bén (Sharp)</strong> + <strong>Nhiệt huyết (Enthusiastic)</strong> + <strong>Chuyên gia (Expert)</strong>.</p>
        `,
        actions
      };
    }

    // 11. Phân tích Giờ Vàng gọi Mỹ ngay lúc này
    if (/(gio vang|gio my|mui gio|bang nao|goi luc nay|mo cua)/.test(norm)) {
      const goldenZones = zones.filter((z) => z.status === "golden");
      const rowsHtml = zones.map((z) => `<li><strong>${esc(z.code)} — ${esc(z.timeStr)}</strong> (${esc(z.name)}): ${esc(z.advice)}</li>`).join("");
      const recText = goldenZones.length > 0
        ? `✅ <strong>Chiến thuật Đường Thẳng ngay lúc này:</strong> Hãy lọc ưu tiên gọi các tiểu bang thuộc <strong>${goldenZones.map((g) => g.code).join(" & ")}</strong> trên thanh Bộ lọc Múi giờ Mỹ để gặp trực tiếp chủ tiệm!`
        : `🌙 Hiện đa số các bang Mỹ đang đông khách hoặc ngoài giờ — thời điểm vàng để <strong>gửi Email Hostinger / chuẩn bị Poster Kho Ảnh</strong> và lên danh sách mục tiêu Dials cho ca tiếp theo!`;

      const dueActId = registerActionPayload({ type: "jump_due" });
      actions.push({ id: dueActId, label: `⏰ Xem khách hẹn hôm nay (${stats.dueToday})`, aqua: true });

      return {
        html: `
          <p>🌎 <strong>Phân tích Khung Giờ Thực Tế Tại Mỹ Ngay Lúc Này:</strong></p>
          <ul>${rowsHtml}</ul>
          <p>${recText}</p>
        `,
        actions
      };
    }

    // 12. Báo cáo nhanh hiệu suất CRM & Đội Sale Leon / Sully
    if (/(bao cao|hieu suat|thong ke|hom nay|doanh thu|leon|sully|doi sale|kpi)/.test(norm)) {
      const repLines = Object.keys(stats.byRep).map((r) => {
        const d = stats.byRep[r];
        return `<li><strong>👤 ${esc(r)}</strong>: Phụ trách <strong>${d.total}</strong> khách • <strong>${d.hotWarm}</strong> Hot/Warm • <strong>${d.due}</strong> cần gọi hôm nay • Đã chốt <strong>${d.won}</strong> đơn</li>`;
      }).join("") || `<li>Chưa có khách nào được phân công riêng — bấm nút <strong>👥 Đội Sale</strong> để chia nhanh 50–100 SĐT cho Leon &amp; Sully!</li>`;

      const hotAct = registerActionPayload({ type: "jump_tab", tab: "hot" });
      const followAct = registerActionPayload({ type: "jump_tab", tab: "follow" });
      actions.push({ id: hotAct, label: `🔥 Mở Hot Leads (${stats.counts.hot})`, aqua: true });
      actions.push({ id: followAct, label: "🎯 Mở Góc Sale Follow" });

      return {
        html: `
          <p>📊 <strong>Báo cáo Trực tiếp Hệ thống Simple CRM:</strong></p>
          <ul>
            <li>📞 <strong>Cuộc gọi hôm nay (Dials):</strong> <strong>${stats.callsToday}</strong> cuộc | Đã liên hệ tổng: <strong>${stats.contacted.toLocaleString("vi-VN")} / ${stats.total.toLocaleString("vi-VN")}</strong> SĐT</li>
            <li>⏰ <strong>Khách cần gọi lại hôm nay / quá hẹn:</strong> <strong>${stats.dueToday}</strong> khách</li>
            <li>🔥 <strong>Phễu Đường Thẳng:</strong> <strong>${stats.counts.hot}</strong> Hot Leads • <strong>${stats.counts.warm}</strong> Warm Leads • <strong>${stats.counts.callback}</strong> Gọi lại sau</li>
            <li>🎉 <strong>Đã chốt (Closed Won):</strong> <strong>${stats.counts.won}</strong> hợp đồng — Tổng doanh thu: <strong>$${stats.wonRevenue.toLocaleString("en-US")}</strong> (Tỷ lệ chốt: <strong>${stats.convRate}%</strong>)</li>
          </ul>
          <p><strong>👥 Hiệu suất theo Sale Take Care:</strong></p>
          <ul>${repLines}</ul>
        `,
        actions
      };
    }

    // 13. Hỏi về Bảng giá / Gói dịch vụ Simple Marketing US
    if (/(gia|goi dich vu|package|pos|ello|review|website|seo|149|279|397|499|749|1399)/.test(norm)) {
      const pkgList = PACKAGES.map((p) => `<li><strong>Chỉ có $${p.price.toLocaleString("en-US")}</strong> — <strong>${esc(p.name)}</strong>: ${esc(p.short)}</li>`).join("");
      const invAct = registerActionPayload({ type: "open_invoice", leadId: lead ? lead.id : null });
      actions.push({ id: invAct, label: "🧾 Mở Tạo Invoice Báo Giá", aqua: true });
      return {
        html: `
          <p>💎 <strong>Bảng Giá Simple Marketing US (Áp dụng Trigger Word "Chỉ có / Khoản đầu tư"):</strong></p>
          <ul>${pkgList}</ul>
          <p>✅ <strong>3 Vũ khí hạ Ngưỡng Hành Động (Lower Action Threshold):</strong> Không hợp đồng ràng buộc (<em>No Contract</em>) • Không phí ẩn/phí hủy • Review 5 sao thật bảo hành <em>Lifetime Non-Drop</em>.</p>
        `,
        actions
      };
    }

    // 14. Hướng dẫn sử dụng các tính năng trên Simple CRM
    if (/(huong dan|cach dung|su dung|tinh nang|invoice|hostinger|kho anh|poster|qr|dong bo|import|export|auto-routing|hoan tac)/.test(norm)) {
      const galAct = registerActionPayload({ type: "open_gallery" });
      const invAct = registerActionPayload({ type: "open_invoice", leadId: lead ? lead.id : null });
      actions.push({ id: invAct, label: "🧾 Mở Tạo Invoice", aqua: true });
      actions.push({ id: galAct, label: "🖼️ Mở Kho Ảnh" });

      return {
        html: `
          <p>📘 <strong>Cẩm nang thao tác nhanh trên Simple CRM:</strong></p>
          <ol>
            <li><strong>Auto-Routing Pipeline (7 Trang):</strong> Đổi <em>Mức độ tiềm năng</em> của khách → tự động chuyển trang kèm nút <strong>Hoàn tác 5 giây</strong>.</li>
            <li><strong>📚 Kho Kỹ Năng Sale (Straight Line):</strong> Bấm nút <strong>📚 Kỹ năng Sale</strong> ngay trên khung chat AI để xem toàn bộ 8 học phần từ 2 cuốn sách của Jordan Belfort hoặc nạp thêm tài liệu mới cho đội Sale.</li>
            <li><strong>🧾 Tạo Invoice &amp; ✉️ Mail Hostinger:</strong> Xuất PDF hóa đơn chuẩn Mỹ và gửi trực tiếp từ <code>info@simplemarketingus.com</code> (hỗ trợ dán <code>Ctrl + V</code> mã QR vào Option 1).</li>
            <li><strong>🖼️ Kho Ảnh &amp; Thư mục:</strong> Lưu trữ Poster/Feedback theo thư mục, Copy 1 chạm gửi SMS/Zalo hoặc đính kèm thẳng vào Mail.</li>
          </ol>
        `,
        actions
      };
    }

    // 15. Tư vấn tổng hợp thông minh theo ngữ cảnh khách hàng hiện tại (chuẩn Straight Line)
    if (lead) {
      const stageAdvice = {
        raw: "Khách mới 100% (Raw Lead). Áp dụng 'Quy tắc 4 Giây Đầu Tiên' (Sắc bén - Nhiệt huyết - Chuyên gia) + 2 câu hỏi đãi vàng Google Maps để phân loại xem khách thuộc nhóm Buyers in Heat hay Buyers in Power.",
        callback: "Khách hẹn gọi lại. Mở lời ấm áp nhắc lại lời hẹn, dùng câu Chuyển tiếp (Transition) rồi gửi ngay SMS/Email gói mồi 'Chỉ có $149' không hợp đồng.",
        low: "Khách chưa vội mua (Điểm 10 dưới mức 6). Đừng ép chốt — hãy gửi 1 Poster case study từ Kho Ảnh để nuôi dưỡng Điểm 10 Công ty.",
        warm: "Khách ĐÃ THÍCH Ý TƯỞNG (Warm — Điểm 10 Sản phẩm đạt 7–8)! Hãy gỡ rào cản Ngưỡng Hành Động bằng cam kết No Contract + Bảo hành vĩnh viễn và chạy Vòng lặp #1 & #2.",
        hot: "🔥 KHÁCH RẤT TIỀM NĂNG (Hot — Điểm 10 đạt 8–9)! Nếu khách còn nói 'Để suy nghĩ', hãy tung ngay Vòng lặp #3 ('Điều tệ nhất có thể xảy ra với $149?' + Giọng điềm tĩnh hợp lý) và gửi sẵn Invoice PDF qua Mail Hostinger!",
        won: "🎉 Đã chốt thành công! Hãy kích hoạt ngay 'Neo Chiến Thắng 10 Giây (NLP Anchoring)', chăm sóc chuẩn 5 quy tắc Khách Hàng Trọn Đời để xin giới thiệu bạn bè và upsell gói 6–12 tháng + Ello POS!",
        lost: "Khách thuộc nhóm Từ chối / Sai số (Đã lọc sạch khỏi phễu gọi chính theo đúng quy tắc Người Đãi Vàng)."
      }[lead.status] || "Hãy dùng 2 câu hỏi sàng lọc để đo Ba Điểm 10 của chủ tiệm.";

      const openId = registerActionPayload({ type: "open_drawer", leadId: lead.id });
      const loopAskId = registerActionPayload({
        type: "ask_ai",
        prompt: "Viết kịch bản 3 Vòng Lặp (Looping + Deflection + Điều tệ nhất có thể xảy ra) để chốt khách đang nói 'Để suy nghĩ thêm'"
      });
      actions.push({ id: openId, label: "📞 Mở Bảng Gọi Khách Này", aqua: true });
      actions.push({ id: loopAskId, label: "🔄 Soạn 3 Vòng Lặp Chốt Khách Này" });

      return {
        html: `
          <p>Chào <strong>${esc(rep)}</strong>! Em đang phân tích hồ sơ của <strong>${esc(salonCall)}</strong> (SĐT: <strong>${esc(lead._formattedPhone)}</strong> • Bang: <strong>${esc(lead.stateCode || "US")}</strong> • Đã gọi: <strong>${lead.callCount || 0} lần</strong>) theo hệ thống <strong>Straight Line Persuasion™</strong>:</p>
          <p>🎯 <strong>Chiến lược Đường Thẳng tiếp theo:</strong> ${esc(stageAdvice)}</p>
          <p>Bạn có thể bấm <strong>"📚 Kỹ năng Sale"</strong> phía trên hoặc chọn nhanh 1 kỹ thuật (<em>Mở lời 4 Giây, 3 Vòng Lặp Looping, Ba Điểm 10, 10 Ngữ Điệu, Soạn SMS/Email</em>) để em viết thoại riêng cho <strong>${esc(ownerCall)}</strong> ngay nhé!</p>
        `,
        actions
      };
    }

    const kbOpenAct = registerActionPayload({ type: "open_kb" });
    const dueId = registerActionPayload({ type: "jump_due" });
    actions.push({ id: kbOpenAct, label: "📚 Mở Kho Kỹ Năng Sale (2 Sách)", aqua: true });
    actions.push({ id: dueId, label: `⏰ Khách hẹn hôm nay (${stats.dueToday})` });

    return {
      html: `
        <p>Xin chào <strong>${esc(rep)}</strong>! Em là <strong>Trợ Lý AI Support của Simple CRM</strong> — đã được nạp trọn bộ 2 giáo trình kinh điển của Jordan Belfort (<strong><em>Way of the Wolf</em></strong> &amp; <strong><em>Straight Line Persuasion™ Action Book</em></strong>) kết nối trực tiếp <strong>${stats.total.toLocaleString("vi-VN")}</strong> SĐT tiệm Nail Mỹ!</p>
        <ul>
          <li>⚡ <strong>Kịch bản Đường Thẳng &amp; 4 Giây Đầu Tiên:</strong> Mở lời sắc bén, bộ câu hỏi Đãi vàng (<em>Sell Me This Pen</em>) &amp; Câu Chuyển Tiếp quyền lực</li>
          <li>🔄 <strong>Nghệ thuật 3 Vòng Lặp (Looping) &amp; Ba Điểm 10:</strong> Đánh lệch hướng (<em>Deflection</em>), hạ Ngưỡng Hành Động và chốt dứt điểm câu <em>"Để chị suy nghĩ / Hỏi ông xã"</em></li>
          <li>🎙️ <strong>10 Ngữ điệu (91% Tonality) &amp; 5 Từ Kích Hoạt:</strong> Đạo diễn cách nhấn giọng + soạn SMS / Email tiếng Anh đẩy thẳng sang <strong>Mail Hostinger</strong></li>
          <li>🧠 <strong>Phễu "A Lot" &amp; Neo Tâm Lý NLP:</strong> Tính ngược mục tiêu Dials mỗi ngày &amp; báo cáo KPI của <strong>Leon &amp; Sully</strong></li>
        </ul>
        <p>💡 Bấm nút <strong>"📚 Kỹ năng Sale"</strong> trên thanh công cụ chat để duyệt toàn bộ 8 học phần hoặc nạp thêm tài liệu mới bất cứ lúc nào!</p>
      `,
      actions
    };
  }

  function formatCloudReplyToHtml(rawText) {
    const safe = esc(rawText || "").trim();
    if (!safe) return "<p>(Không có phản hồi)</p>";
    const formatted = safe
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");
    const blocks = formatted.split(/\n{2,}/);
    return blocks.map((b) => `<p>${b.replace(/\n/g, "<br/>")}</p>`).join("");
  }

  async function callCloudAiIfConfigured(userText) {
    const pref = localStorage.getItem(LS_AI_PROVIDER) || serverAiInfo.serverProvider || "auto";
    if (pref === "builtin") return null;

    const localKey = (localStorage.getItem(LS_AI_LOCAL_KEY) || "").trim();
    const systemPrompt = buildSystemPromptForCloud(userText);
    const recentMsgs = chatHistory
      .filter((m) => m.role === "user" || m.role === "assistant")
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.rawText || "" }));
    recentMsgs.push({ role: "user", content: userText });

    if (serverAiInfo.chatUrl && (serverAiInfo.hasServerKey || localKey)) {
      try {
        const res = await fetch(serverAiInfo.chatUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: pref,
            apiKey: localKey || "",
            systemPrompt,
            messages: recentMsgs
          })
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.ok && data.reply) {
            return data.reply;
          }
        }
      } catch (e) {}
    }

    if (!localKey) return null;
    const useGemini = pref === "gemini" || (pref === "auto" && localKey.startsWith("AIza"));

    if (useGemini) {
      const contents = recentMsgs.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }]
      }));
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(localKey)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: { temperature: 0.65, maxOutputTokens: 1150 }
        })
      });
      if (res.ok) {
        const data = await res.json();
        const txt = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts
          ? data.candidates[0].content.parts.map((p) => p.text || "").join("")
          : "";
        if (txt) return txt;
      }
    } else {
      const isGroq = localKey.startsWith("gsk_");
      const endpoint = isGroq
        ? "https://api.groq.com/openai/v1/chat/completions"
        : "https://api.openai.com/v1/chat/completions";
      const model = isGroq ? "llama-3.3-70b-versatile" : "gpt-4o-mini";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${localKey}`
        },
        body: JSON.stringify({
          model,
          temperature: 0.65,
          messages: [{ role: "system", content: systemPrompt }, ...recentMsgs]
        })
      });
      if (res.ok) {
        const data = await res.json();
        const txt = data && data.choices && data.choices[0] && data.choices[0].message
          ? data.choices[0].message.content
          : "";
        if (txt) return txt;
      }
    }
    return null;
  }

  // ==================== HIỂN THỊ & LƯU TRỮ TIN NHẮN CHAT ====================
  function saveChatHistory() {
    try {
      const slim = chatHistory.slice(-30).map((m) => ({
        role: m.role,
        html: m.html,
        rawText: m.rawText || "",
        time: m.time
      }));
      localStorage.setItem(LS_AI_HISTORY, JSON.stringify(slim));
    } catch (e) {}
  }

  function loadChatHistory() {
    try {
      const raw = localStorage.getItem(LS_AI_HISTORY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr) && arr.length > 0) {
          chatHistory = arr;
          return;
        }
      }
    } catch (e) {}
    seedWelcomeMessage();
  }

  function seedWelcomeMessage() {
    const rep = bridge ? bridge.getRepName() : "Leon";
    chatHistory = [
      {
        role: "assistant",
        time: nowTimeLabel(),
        rawText: "Xin chào! Đã nạp đầy đủ kho dữ liệu kỹ năng Sale Straight Line Persuasion & Way of the Wolf.",
        html: `
          <p>Xin chào <strong>${esc(rep)}</strong> 👋! Em đã được nạp đầy đủ bộ dữ liệu huấn luyện kỹ năng Sale đỉnh cao từ 2 cuốn sách <strong><em>Way of the Wolf</em></strong> &amp; <strong><em>Straight Line Persuasion™ Action Book</em></strong> (Jordan Belfort), chuyển hóa riêng cho <strong>Tiệm Nail Mỹ</strong>!</p>
          <p>Bấm <strong>"📚 Kỹ năng Sale"</strong> phía trên để tra cứu 8 học phần thực chiến, hoặc chọn nhanh các nút gợi ý (<em>Mở lời 4 Giây, 3 Vòng lặp Looping, Ba Điểm 10, 10 Ngữ điệu...</em>) để áp dụng ngay cho khách hàng đang gọi nhé!</p>
        `,
        actions: []
      }
    ];
  }

  function renderMessages() {
    if (!dom.aiMessagesList) return;
    dom.aiMessagesList.innerHTML = chatHistory.map((m) => {
      const isUser = m.role === "user";
      const actHtml = Array.isArray(m.actions) && m.actions.length > 0
        ? `<div class="ai-action-row">${m.actions.map((a) => `<button type="button" class="ai-act-pill ${a.aqua ? "is-aqua" : ""}" data-ai-act="${esc(a.id)}">${esc(a.label)}</button>`).join("")}</div>`
        : "";
      return `
        <div class="ai-msg ${isUser ? "ai-msg-user" : "ai-msg-bot"}">
          <div class="ai-msg-avatar">${isUser ? "👤" : "🤖"}</div>
          <div>
            <div class="ai-msg-bubble">
              ${m.html}
              ${actHtml}
            </div>
            <div class="ai-msg-meta">${isUser ? "Bạn" : "AI Support • Straight Line"} • ${esc(m.time || "")}</div>
          </div>
        </div>
      `;
    }).join("");
    dom.aiMessagesList.scrollTop = dom.aiMessagesList.scrollHeight;
  }

  function appendTypingBubble() {
    if (!dom.aiMessagesList) return null;
    const wrap = document.createElement("div");
    wrap.className = "ai-msg ai-msg-bot";
    wrap.id = "aiTypingRow";
    wrap.innerHTML = `
      <div class="ai-msg-avatar">🤖</div>
      <div class="ai-msg-bubble">
        <div class="ai-typing-dots"><span></span><span></span><span></span></div>
      </div>
    `;
    dom.aiMessagesList.appendChild(wrap);
    dom.aiMessagesList.scrollTop = dom.aiMessagesList.scrollHeight;
    return wrap;
  }

  async function handleUserSend(textRaw) {
    const text = (textRaw || "").trim();
    if (!text || isSending) return;
    isSending = true;
    if (dom.btnSendAiMsg) dom.btnSendAiMsg.disabled = true;
    if (dom.aiKnowledgeBox) dom.aiKnowledgeBox.hidden = true;

    chatHistory.push({
      role: "user",
      time: nowTimeLabel(),
      rawText: text,
      html: `<p>${esc(text).replace(/\n/g, "<br/>")}</p>`
    });
    renderMessages();
    saveChatHistory();

    const typingEl = appendTypingBubble();

    let botHtml = "";
    let botRaw = "";
    let botActions = [];

    try {
      const cloudReply = await callCloudAiIfConfigured(text);
      if (cloudReply) {
        botRaw = cloudReply;
        botHtml = formatCloudReplyToHtml(cloudReply);
        const copyId = registerActionPayload({ type: "copy", text: cloudReply });
        botActions.push({ id: copyId, label: "📋 Copy câu trả lời", aqua: true });
        const lead = getActiveLead();
        if (lead && /(subject:|dear |hi |best regards|simple marketing us)/i.test(cloudReply)) {
          const mailId = registerActionPayload({
            type: "open_mail",
            leadId: lead.id,
            subject: `Proposal for ${lead.salonName || "Your Salon"} — Simple Marketing US`,
            bodyText: cloudReply
          });
          botActions.push({ id: mailId, label: "✉️ Đưa vào Mail Hostinger" });
        }
      } else {
        await new Promise((r) => setTimeout(r, 220));
        const built = generateSmartBuiltinReply(text);
        botHtml = built.html;
        botRaw = text;
        botActions = built.actions || [];
      }
    } catch (err) {
      const built = generateSmartBuiltinReply(text);
      botHtml = built.html;
      botActions = built.actions || [];
    }

    if (typingEl && typingEl.parentNode) typingEl.parentNode.removeChild(typingEl);

    chatHistory.push({
      role: "assistant",
      time: nowTimeLabel(),
      rawText: botRaw,
      html: botHtml,
      actions: botActions
    });
    renderMessages();
    saveChatHistory();

    isSending = false;
    if (dom.btnSendAiMsg) dom.btnSendAiMsg.disabled = false;
  }

  function executeSmartAction(actId) {
    const payload = actionPayloads.get(actId);
    if (!payload) return;

    if (payload.type === "open_kb") {
      toggleKnowledgeDrawer(true);
      return;
    }
    if (payload.type === "ask_ai" && payload.prompt) {
      handleUserSend(payload.prompt);
      return;
    }
    if (!bridge) return;

    if (payload.type === "copy") {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(payload.text).then(() => {
          bridge.toast("📋 Đã copy kịch bản từ AI Support vào Clipboard!");
        }).catch(() => {});
      }
    } else if (payload.type === "open_mail") {
      bridge.openMailWithDraft({
        leadId: payload.leadId,
        subject: payload.subject,
        bodyText: payload.bodyText
      });
    } else if (payload.type === "save_note" && payload.leadId) {
      bridge.openLeadAndPrefillNote(payload.leadId, payload.note);
    } else if (payload.type === "open_drawer" && payload.leadId) {
      bridge.openCallDrawer(payload.leadId);
    } else if (payload.type === "open_invoice") {
      bridge.openInvoice(payload.leadId);
    } else if (payload.type === "open_gallery") {
      bridge.openGallery();
    } else if (payload.type === "jump_tab" && payload.tab) {
      bridge.jumpToTab(payload.tab);
    } else if (payload.type === "jump_due") {
      bridge.jumpToDueToday();
    }
  }

  function toggleKnowledgeDrawer(forceOpen) {
    if (!dom.aiKnowledgeBox) return;
    const nextOpen = typeof forceOpen === "boolean" ? forceOpen : dom.aiKnowledgeBox.hidden;
    dom.aiKnowledgeBox.hidden = !nextOpen;
    if (nextOpen) {
      if (dom.aiLeadPickerBox) dom.aiLeadPickerBox.hidden = true;
      if (dom.aiSettingsBox) dom.aiSettingsBox.hidden = true;
      renderKnowledgeDrawer();
    }
  }

  function renderLeadPickerResults(query) {
    if (!dom.aiLeadSearchResults || !bridge) return;
    const all = bridge.getAllLeads();
    const q = removeTones((query || "").trim());
    let matches = [];
    if (!q) {
      matches = all.filter((l) => l.salonName || l.status !== "raw").slice(0, 8);
    } else {
      for (const l of all) {
        if ((l._searchNorm && l._searchNorm.includes(q)) || l.phone.includes(q)) {
          matches.push(l);
          if (matches.length >= 10) break;
        }
      }
    }
    if (matches.length === 0) {
      dom.aiLeadSearchResults.innerHTML = `<div class="ai-cfg-hint" style="padding:4px 6px;">Không tìm thấy khách hàng khớp từ khóa.</div>`;
      return;
    }
    dom.aiLeadSearchResults.innerHTML = matches.map((l) => {
      const label = l.salonName ? `${l.salonName} (${l._formattedPhone})` : l._formattedPhone;
      const sub = [l.ownerName, l.stateCode, l.status.toUpperCase()].filter(Boolean).join(" • ");
      return `<button type="button" class="ai-lead-opt" data-pick-ailead="${esc(l.id)}"><strong>${esc(label)}</strong> <span style="color:#587094;">— ${esc(sub)}</span></button>`;
    }).join("");
  }

  function openPanel(opts) {
    const o = opts || {};
    if (o.leadId) pinnedLeadId = o.leadId;
    updateContextBar();
    if (dom.aiSupportPanel) dom.aiSupportPanel.hidden = false;
    if (dom.aiSupportFab) dom.aiSupportFab.hidden = true;
    renderMessages();
    if (o.openKnowledge) {
      toggleKnowledgeDrawer(true);
    } else if (o.autoPrompt) {
      handleUserSend(o.autoPrompt);
    } else if (dom.aiChatInput) {
      setTimeout(() => dom.aiChatInput.focus(), 60);
    }
  }

  function closePanel() {
    if (dom.aiSupportPanel) dom.aiSupportPanel.hidden = true;
    if (dom.aiSupportFab) dom.aiSupportFab.hidden = false;
    if (dom.aiLeadPickerBox) dom.aiLeadPickerBox.hidden = true;
    if (dom.aiKnowledgeBox) dom.aiKnowledgeBox.hidden = true;
  }

  function isOpen() {
    return Boolean(dom.aiSupportPanel && !dom.aiSupportPanel.hidden);
  }

  function bindEvents() {
    if (dom.aiSupportFab) dom.aiSupportFab.addEventListener("click", () => openPanel());
    if (dom.btnOpenAiContextBar) dom.btnOpenAiContextBar.addEventListener("click", () => openPanel());
    if (dom.btnDrawerAskAi) {
      dom.btnDrawerAskAi.addEventListener("click", () => {
        const lid = bridge ? bridge.getActiveDrawerLeadId() : null;
        openPanel({
          leadId: lid,
          autoPrompt: "Phân tích hồ sơ khách hàng này theo Ba Điểm 10 (Straight Line) và gợi ý kịch bản gọi / vòng lặp chốt tiếp theo"
        });
      });
    }
    if (dom.btnCloseAiPanel) dom.btnCloseAiPanel.addEventListener("click", closePanel);

    if (dom.btnExpandAiPanel) {
      if (localStorage.getItem(LS_AI_EXPANDED) === "1" && dom.aiSupportPanel) {
        dom.aiSupportPanel.classList.add("is-expanded");
      }
      dom.btnExpandAiPanel.addEventListener("click", () => {
        if (!dom.aiSupportPanel) return;
        const exp = dom.aiSupportPanel.classList.toggle("is-expanded");
        localStorage.setItem(LS_AI_EXPANDED, exp ? "1" : "0");
      });
    }

    if (dom.btnClearAiChat) {
      dom.btnClearAiChat.addEventListener("click", () => {
        seedWelcomeMessage();
        saveChatHistory();
        renderMessages();
        if (bridge) bridge.toast("✨ Đã làm mới cuộc trò chuyện AI Support");
      });
    }

    // Sự kiện Kho Kỹ Năng Sale (2 sách Straight Line + Nạp thêm tài liệu)
    if (dom.btnToggleAiKnowledge) {
      dom.btnToggleAiKnowledge.addEventListener("click", () => toggleKnowledgeDrawer());
    }
    if (dom.btnCloseAiKnowledge) {
      dom.btnCloseAiKnowledge.addEventListener("click", () => toggleKnowledgeDrawer(false));
    }
    if (dom.btnToggleAddKbForm) {
      dom.btnToggleAddKbForm.addEventListener("click", () => {
        if (!dom.aiAddKbForm) return;
        dom.aiAddKbForm.hidden = !dom.aiAddKbForm.hidden;
        if (!dom.aiAddKbForm.hidden && dom.aiKbTitleInput) {
          dom.aiKbTitleInput.focus();
        }
      });
    }
    if (dom.btnCancelAddKb) {
      dom.btnCancelAddKb.addEventListener("click", () => {
        if (dom.aiAddKbForm) dom.aiAddKbForm.hidden = true;
      });
    }
    if (dom.aiKbFileInput) {
      dom.aiKbFileInput.addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const text = String(reader.result || "").trim();
          if (dom.aiKbTitleInput && !dom.aiKbTitleInput.value.trim()) {
            dom.aiKbTitleInput.value = file.name.replace(/\.[^.]+$/, "");
          }
          if (dom.aiKbContentInput) {
            dom.aiKbContentInput.value = text.slice(0, 18000);
          }
        };
        reader.readAsText(file, "UTF-8");
      });
    }
    if (dom.btnSaveCustomKb) {
      dom.btnSaveCustomKb.addEventListener("click", () => {
        const kb = getKB();
        if (!kb) return;
        const title = (dom.aiKbTitleInput ? dom.aiKbTitleInput.value : "").trim();
        const content = (dom.aiKbContentInput ? dom.aiKbContentInput.value : "").trim();
        if (!title || !content) {
          if (bridge) bridge.toast("⚠️ Vui lòng nhập Tên tài liệu và Nội dung kỹ năng sale!");
          return;
        }
        kb.addCustomDoc({ title, content });
        if (dom.aiKbTitleInput) dom.aiKbTitleInput.value = "";
        if (dom.aiKbContentInput) dom.aiKbContentInput.value = "";
        if (dom.aiKbFileInput) dom.aiKbFileInput.value = "";
        if (dom.aiAddKbForm) dom.aiAddKbForm.hidden = true;
        renderKnowledgeDrawer();
        if (bridge) bridge.toast(`📚 Đã nạp tài liệu "${title}" vào bộ nhớ AI Support!`);
      });
    }
    if (dom.aiKnowledgeList) {
      dom.aiKnowledgeList.addEventListener("click", (e) => {
        const applyBtn = e.target.closest("[data-apply-kb]");
        if (applyBtn) {
          const kb = getKB();
          if (!kb) return;
          const found = kb.getAllPlaybooks().find((p) => p.id === applyBtn.dataset.applyKb);
          if (found) {
            toggleKnowledgeDrawer(false);
            handleUserSend(found.promptAsk || `Áp dụng học phần "${found.title}" cho khách hàng này`);
          }
          return;
        }
        const delBtn = e.target.closest("[data-del-kb]");
        if (delBtn) {
          const kb = getKB();
          if (!kb) return;
          kb.deleteCustomDoc(delBtn.dataset.delKb);
          renderKnowledgeDrawer();
          if (bridge) bridge.toast("🗑️ Đã xóa tài liệu bổ sung khỏi Kho Kỹ Năng");
        }
      });
    }

    if (dom.btnToggleAiSettings) {
      dom.btnToggleAiSettings.addEventListener("click", () => {
        if (!dom.aiSettingsBox) return;
        const nextHidden = !dom.aiSettingsBox.hidden;
        dom.aiSettingsBox.hidden = nextHidden;
        if (!nextHidden) {
          if (dom.aiKnowledgeBox) dom.aiKnowledgeBox.hidden = true;
          dom.aiProviderSelect.value = localStorage.getItem(LS_AI_PROVIDER) || serverAiInfo.serverProvider || "auto";
          dom.aiApiKeyInput.value = "";
          if (serverAiInfo.hasServerKey) {
            dom.aiApiKeyInput.placeholder = `Đã lưu bảo mật trên Server (${serverAiInfo.maskedKey || "Cloud Key"})`;
          }
        }
      });
    }

    if (dom.btnSaveAiSettings) {
      dom.btnSaveAiSettings.addEventListener("click", async () => {
        const prov = dom.aiProviderSelect.value || "auto";
        const keyVal = (dom.aiApiKeyInput.value || "").trim();
        localStorage.setItem(LS_AI_PROVIDER, prov);
        if (keyVal) localStorage.setItem(LS_AI_LOCAL_KEY, keyVal);

        if (serverAiInfo.cfgUrl) {
          try {
            const res = await fetch(serverAiInfo.cfgUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ provider: prov, apiKey: keyVal })
            });
            if (res.ok) {
              const d = await res.json();
              if (d && d.ok) {
                serverAiInfo.hasServerKey = Boolean(d.hasServerKey);
                serverAiInfo.serverProvider = prov;
                serverAiInfo.maskedKey = d.maskedKey || "";
              }
            }
          } catch (e) {}
        }

        refreshEngineStatusPill();
        dom.aiSettingsBox.hidden = true;
        if (bridge) bridge.toast("✅ Đã lưu cấu hình động cơ AI Support!");
      });
    }

    if (dom.btnPickAiLead) {
      dom.btnPickAiLead.addEventListener("click", () => {
        if (!dom.aiLeadPickerBox) return;
        dom.aiLeadPickerBox.hidden = !dom.aiLeadPickerBox.hidden;
        if (!dom.aiLeadPickerBox.hidden) {
          if (dom.aiKnowledgeBox) dom.aiKnowledgeBox.hidden = true;
          dom.aiLeadSearchInput.value = "";
          renderLeadPickerResults("");
          setTimeout(() => dom.aiLeadSearchInput.focus(), 40);
        }
      });
    }
    if (dom.aiLeadSearchInput) {
      dom.aiLeadSearchInput.addEventListener("input", () => {
        renderLeadPickerResults(dom.aiLeadSearchInput.value);
      });
    }
    if (dom.aiLeadSearchResults) {
      dom.aiLeadSearchResults.addEventListener("click", (e) => {
        const opt = e.target.closest("[data-pick-ailead]");
        if (!opt) return;
        pinnedLeadId = opt.dataset.pickAilead;
        dom.aiLeadPickerBox.hidden = true;
        updateContextBar();
        const lead = getActiveLead();
        if (lead && bridge) {
          bridge.toast(`🎯 AI Support đang hỗ trợ khách: ${lead.salonName || lead._formattedPhone}`);
        }
      });
    }
    if (dom.btnClearAiLead) {
      dom.btnClearAiLead.addEventListener("click", () => {
        pinnedLeadId = null;
        updateContextBar();
      });
    }

    if (dom.aiQuickChips) {
      dom.aiQuickChips.addEventListener("click", (e) => {
        const chip = e.target.closest("[data-aiprompt]");
        if (!chip) return;
        handleUserSend(chip.dataset.aiprompt);
      });
    }

    if (dom.aiMessagesList) {
      dom.aiMessagesList.addEventListener("click", (e) => {
        const actBtn = e.target.closest("[data-ai-act]");
        if (!actBtn) return;
        executeSmartAction(actBtn.dataset.aiAct);
      });
    }

    if (dom.aiChatForm) {
      dom.aiChatForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const val = dom.aiChatInput.value;
        dom.aiChatInput.value = "";
        dom.aiChatInput.style.height = "auto";
        handleUserSend(val);
      });
    }
    if (dom.aiChatInput) {
      dom.aiChatInput.addEventListener("input", () => {
        dom.aiChatInput.style.height = "auto";
        dom.aiChatInput.style.height = Math.min(110, dom.aiChatInput.scrollHeight) + "px";
      });
      dom.aiChatInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          const val = dom.aiChatInput.value;
          if (val.trim()) {
            dom.aiChatInput.value = "";
            dom.aiChatInput.style.height = "auto";
            handleUserSend(val);
          }
        }
      });
    }
  }

  function init(crmBridge) {
    bridge = crmBridge;
    cacheDom();
    loadChatHistory();
    bindEvents();
    updateContextBar();
    detectAiServerBackend();
    const kb = getKB();
    if (kb && typeof kb.syncWithServer === "function") {
      kb.syncWithServer().then((synced) => {
        if (synced) updateKnowledgeBadge();
      });
    }
  }

  window.SimpleCRMAISupport = {
    init,
    openPanel,
    closePanel,
    isOpen,
    notifyDrawerChanged: () => {
      updateContextBar();
    }
  };
})();
