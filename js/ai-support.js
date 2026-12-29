// ==========================================================================
// Simple CRM — Live AI Support Chat Portal Engine
// Tích hợp kép:
//   1. Smart CRM Context AI (Hoạt động ngay 100%, 0 cần API Key, đọc trực tiếp
//      7.445+ khách hàng, giờ Mỹ thực tế, kịch bản Nail Salon & Simple Marketing US)
//   2. Cloud Generative AI (Google Gemini 2.5/2.0 Flash, OpenAI GPT-4o-mini, Groq)
//      qua cổng bảo mật Server (/api/ai-chat) hoặc khóa cá nhân
// ==========================================================================
(function () {
  "use strict";

  const LS_AI_HISTORY = "simplecrm_ai_chat_history_v1";
  const LS_AI_PROVIDER = "simplecrm_ai_provider_v1";
  const LS_AI_LOCAL_KEY = "simplecrm_ai_local_key_v1";
  const LS_AI_EXPANDED = "simplecrm_ai_expanded_v1";

  const PACKAGES = [
    { name: "Google Business Review Growth — 50 Reviews", price: 149, short: "50 Google Reviews 5 sao (Bảo hành vĩnh viễn không tụt)" },
    { name: "Google Business Review Growth — 100 Reviews", price: 279, short: "100 Google Reviews 5 sao (Bảo hành vĩnh viễn không tụt)" },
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

  function cacheDom() {
    const ids = [
      "aiSupportFab", "aiSupportPanel", "aiEngineStatusPill",
      "btnToggleAiSettings", "btnExpandAiPanel", "btnClearAiChat", "btnCloseAiPanel",
      "aiSettingsBox", "aiProviderSelect", "aiApiKeyInput", "aiSettingsSavedHint", "btnSaveAiSettings",
      "aiContextBar", "aiContextLabel", "btnPickAiLead", "btnClearAiLead",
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
      dom.aiContextLabel.textContent = `📊 Kết nối trực tiếp Simple CRM (${total.toLocaleString("vi-VN")} SĐT • Sale: ${rep})`;
      if (dom.btnClearAiLead) dom.btnClearAiLead.hidden = true;
    }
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
      dom.aiEngineStatusPill.textContent = isOpenAi ? "✨ GPT Cloud Live" : "✨ Gemini AI Live";
    } else {
      dom.aiEngineStatusPill.textContent = "🟢 Trực tuyến 24/7";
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
          ? "Đầu giờ sáng cuối tuần — Gọi ngắn gọn 30s trước khi khách đông"
          : "🌟 GIỜ VÀNG BUỔI SÁNG — Tiệm vừa mở cửa, chủ tiệm rảnh dễ bắt máy nhất!";
      } else if (hour >= 12 && hour < 14) {
        status = "busy";
        advice = "Giờ nghỉ trưa / Đang làm khách trưa — Nếu bận hãy xin gửi SMS";
      } else if (hour >= 14 && hour < 17) {
        status = isWeekend ? "busy" : "golden";
        advice = isWeekend
          ? "Cuối tuần tiệm rất đông khách — Ưu tiên nhắn SMS hoặc hẹn Thứ 2-4"
          : "🌟 GIỜ VÀNG BUỔI CHIỀU — Khung giờ vắng khách giữa chiều, chốt gói rất tốt!";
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

  function buildSystemPromptForCloud() {
    const stats = computeLiveCrmStats();
    const zones = getUSZonesSnapshot();
    const lead = getActiveLead();
    const rep = bridge ? bridge.getRepName() : "Leon";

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
      `Bạn là "Trợ Lý AI Support — Simple CRM", chuyên gia huấn luyện chốt Sale Cold Call tiệm Nail tại Mỹ và hỗ trợ kỹ thuật hệ thống Simple CRM cho công ty Simple Marketing US.`,
      `Người đang chat với bạn là nhân viên Sale: ${rep}.`,
      ``,
      `THÔNG TIN DỊCH VỤ & BẢNG GIÁ CHUẨN CỦA SIMPLE MARKETING US:`,
      `- Công ty: Simple Marketing US | Hotline Mỹ: 713-972-6667 | Email: info@simplemarketingus.com | Web: www.simplemarketingus.com`,
      `- Cam kết vàng: Không hợp đồng ràng buộc (No Contract), Không phí ẩn (No Hidden Fees), Không phí hủy (No Cancellation Fees).`,
      `- Các gói sản phẩm chủ lực:`,
      `  1. Google Business Review Growth (50 Reviews 5 sao thật, bảo hành Lifetime Non-Drop vĩnh viễn không tụt): $149 USD (Gói mồi dễ chốt nhất cho tiệm mới!)`,
      `  2. Google Business Review Growth (100 Reviews 5 sao thật, bảo hành vĩnh viễn): $279 USD`,
      `  3. Nail Salon Solution - 3 Months Package (Marketing tổng thể tiệm Nail 3 tháng): $397 USD`,
      `  4. Custom Website Design & Local SEO Setup (Thiết kế Web chuẩn Mỹ & đẩy Top Google Maps): $499 USD`,
      `  5. Nail Salon Solution - 6 Months + Ello POS: $749 USD`,
      `  6. Nail Salon Solution - 12 Months + Ello POS: $1,399 USD`,
      `- Thanh toán: Option 1 qua link Payoneer/QR (Card/Bank Debit) hoặc Option 2 chuyển khoản ACH Citibank (Beneficiary: Truong Pham Phu).`,
      ``,
      `DỮ LIỆU THỜI GIAN THỰC TRÊN SIMPLE CRM NGAY LÚC NÀY:`,
      `- Tổng data: ${stats.total} SĐT | Kho Data Mới: ${stats.counts.raw} | Gọi lại sau: ${stats.counts.callback} | Ít tiềm năng: ${stats.counts.low} | Warm Leads: ${stats.counts.warm} | Hot Leads: ${stats.counts.hot} | Closed Won: ${stats.counts.won} (Doanh thu: $${stats.wonRevenue})`,
      `- Cuộc gọi hôm nay: ${stats.callsToday} | Cần gọi lại hôm nay/quá hẹn: ${stats.dueToday} | Tỷ lệ chốt: ${stats.convRate}%`,
      `- Giờ Mỹ hiện tại: ${zones.map((z) => `${z.code}: ${z.timeStr} (${z.advice})`).join(" | ")}`,
      ``,
      leadSection,
      ``,
      `CÁC TÍNH NĂNG CỦA HỆ THỐNG SIMPLE CRM (để hướng dẫn khi Sale hỏi):`,
      `- 7 trang Pipeline tự động chuyển trang (Auto-Routing) kèm nút Hoàn tác 5 giây.`,
      `- Đội Sale (Leon & Sully): giao data hàng loạt & tab "🎯 Sale Xem Lại & Follow".`,
      `- Tạo Invoice PDF chuẩn Mỹ ("🧾 Tạo Invoice") tự động điền thông tin khách và chuyển thẳng sang "✉️ Mail Hostinger" (gửi từ info@simplemarketingus.com, tự lưu vào Sent, hỗ trợ dán Ctrl+V ảnh QR vào Option 1).`,
      `- "🖼️ Kho Ảnh": tạo thư mục phân loại Poster/Ảnh sản phẩm, kéo thả hoặc Ctrl+V dán ảnh, Copy ảnh gửi Zalo/SMS hoặc đính kèm thẳng vào Mail Hostinger.`,
      `- Thông báo đẩy nhắc giờ gọi lại, Import/Export Excel .xlsx/.csv, và Đồng bộ Online 2 chiều.`,
      ``,
      `QUY TẮC TRẢ LỜI:`,
      `- Trả lời bằng tiếng Việt thân thiện, súc tích, thực chiến, dễ đọc (trừ khi soạn Email/SMS tiếng Anh cho chủ tiệm Mỹ thì viết chuẩn văn phong Mỹ tự nhiên).`,
      `- Nếu có khách hàng đang ghim, luôn cá nhân hóa tên chủ tiệm / tên tiệm Nail vào kịch bản, tin nhắn SMS hoặc Email.`
    ].join("\n");
  }

  function registerActionPayload(data) {
    const id = "act_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
    actionPayloads.set(id, data);
    return id;
  }

  // ==================== SMART BUILT-IN CRM AI ENGINE (0 CẦN API KEY) ====================
  function generateSmartBuiltinReply(userText) {
    const norm = removeTones(userText);
    const lead = getActiveLead();
    const rep = bridge ? bridge.getRepName() : "Leon";
    const stats = computeLiveCrmStats();
    const zones = getUSZonesSnapshot();

    const ownerCall = lead && lead.ownerName ? lead.ownerName : "anh/chị chủ tiệm";
    const ownerEn = lead && lead.ownerName ? lead.ownerName.replace(/^(anh|chi|chị|co|chu|mr\.?|ms\.?)\s+/i, "").trim() : "there";
    const salonCall = lead && lead.salonName ? lead.salonName.replace(/\s*\[MẪU\]/i, "") : "tiệm Nail của anh/chị";
    const salonEn = lead && lead.salonName ? lead.salonName.replace(/\s*\[MẪU\]/i, "") : "your nail salon";
    const actions = [];

    // 1. Yêu cầu soạn Email (Tiếng Anh hoặc Việt)
    if (/(email|viet mail|soan mail|gui mail|thu chào|invoice mail)/.test(norm)) {
      const is749 = /749|6 thang|pos/.test(norm);
      const is397 = /397|3 thang/.test(norm);
      const pkgName = is749
        ? "Nail Salon Solution (6 Months + Ello POS System — $749)"
        : (is397 ? "3-Month Nail Salon Growth Package ($397)" : "Google Business Review Growth (50 Authentic 5-Star Reviews — $149)");
      const priceStr = is749 ? "$749" : (is397 ? "$397" : "$149");
      const subject = `${salonEn !== "your nail salon" ? salonEn + " — " : ""}Special Growth Proposal from Simple Marketing US`;
      const emailBodyPlain = [
        `Hi ${ownerEn},`,
        ``,
        `It was great connecting with you regarding ${salonEn}! As promised, here are the details for our most popular ${pkgName}:`,
        ``,
        `• Boost your salon's ranking on Google Maps & attract high-ticket walk-in clients`,
        `• 100% Authentic 5-Star Google Reviews with our Lifetime Non-Drop Warranty`,
        `• Special Package Rate: ${priceStr} USD (One-time / No contract, no hidden fees, no cancellation fees)`,
        ``,
        `Simply reply to this email or call/text us at 713-972-6667 whenever you're ready, and our team will get started right away for ${salonEn}!`,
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
          <p>Dưới đây là mẫu <strong>Email chuẩn văn phong Mỹ</strong> được cá nhân hóa cho <strong>${esc(salonCall)}</strong> (gói <strong>${esc(priceStr)}</strong>, nhấn mạnh ưu thế <em>No Contract &amp; Lifetime Warranty</em>):</p>
          <div class="ai-script-card"><strong>Subject:</strong> ${esc(subject)}\n\n${esc(emailBodyPlain)}</div>
          <p>💡 Bấm <strong>"✉️ Đưa thẳng vào Mail Hostinger"</strong> bên dưới để mở ngay khung gửi thư từ <code>info@simplemarketingus.com</code>!</p>
        `,
        actions
      };
    }

    // 2. Yêu cầu soạn SMS / Zalo / Tin nhắn ngắn
    if (/(sms|zalo|tin nhan|nhan tin|text|imessage|bang gia)/.test(norm)) {
      const smsVi = `Dạ chào ${ownerCall}, em là ${rep} bên Simple Marketing US vừa gọi cho mình ở ${salonCall} ạ! Hiện bên em đang có ưu đãi hỗ trợ tiệm Nail người Việt đẩy Top Google Maps:\n- Gói 50 Google Reviews 5 sao thật (Bảo hành vĩnh viễn không tụt): $149\n- Gói 100 Reviews 5 sao: $279\n- Gói Marketing tổng thể 3 tháng: $397 (6 tháng tặng Ello POS: $749)\nCam kết KHÔNG hợp đồng ràng buộc, không phí ẩn. Khi nào rảnh khách ${ownerCall} nhắn lại giúp em nhé! (713-972-6667)`;
      const smsEn = `Hi ${ownerEn}! This is ${rep} from Simple Marketing US following up for ${salonEn}. Here are our no-contract Nail Salon specials:\n• 50 Authentic 5-Star Google Reviews (Lifetime Non-Drop Warranty): $149\n• 3-Month Salon Growth Package: $397\n• 6-Month Growth + Ello POS: $749\nText me back anytime when you have a free moment!`;

      const copyViId = registerActionPayload({ type: "copy", text: smsVi });
      const copyEnId = registerActionPayload({ type: "copy", text: smsEn });
      actions.push({ id: copyViId, label: "📋 Copy SMS Tiếng Việt", aqua: true });
      actions.push({ id: copyEnId, label: "📋 Copy SMS Tiếng Anh" });
      if (lead) {
        const noteId = registerActionPayload({ type: "save_note", leadId: lead.id, note: "💬 Đã soạn & gửi SMS bảng giá Simple Marketing US ($149 / $397 / $749)." });
        actions.push({ id: noteId, label: "📝 Lưu vào Ghi chú khách" });
      }

      return {
        html: `
          <p>Em đã soạn sẵn 2 phiên bản <strong>SMS / Zalo ngắn gọn, tỷ lệ phản hồi cao</strong> cho <strong>${esc(salonCall)}</strong>:</p>
          <p><strong>🇻🇳 Bản thân thiện cho chủ tiệm người Việt tại Mỹ:</strong></p>
          <div class="ai-script-card">${esc(smsVi)}</div>
          <p><strong>🇺🇸 Bản tiếng Anh ngắn gọn:</strong></p>
          <div class="ai-script-card">${esc(smsEn)}</div>
        `,
        actions
      };
    }

    // 3. Xử lý từ chối (Objection Handling thực chiến ngành Nail Mỹ)
    if (/(tu choi|che dat|gia cao|dang dung|ben khac|ban lam khach|khong can|gap tho|so tut|hoi chong|hoi vo|luong lu)/.test(norm)) {
      let specificTitle = "Bộ công thức xử lý từ chối thực chiến cho Chủ Tiệm Nail Mỹ";
      let scriptText = "";

      if (/(ban|lam khach|dong khach)/.test(norm)) {
        specificTitle = "Xử lý khi chủ tiệm nói: \"Chị đang bận làm khách em ơi!\"";
        scriptText = `"Dạ vâng khách đến là lộc mà, em mừng cho tiệm mình ạ! Em chỉ xin đúng 10 giây: em nhắn sẵn bảng ưu đãi gói tăng 50 Review Google 5 sao bảo hành vĩnh viễn ($149) qua SMS số này cho ${ownerCall}, tầm đầu tuần Thứ 2 hoặc sáng mai 9h30 vắng khách em gọi lại 2 phút trao đổi nha chị!"`;
      } else if (/(ben khac|dang dung|co cong ty|hop dong)/.test(norm)) {
        specificTitle = "Xử lý khi khách nói: \"Tiệm đang chạy bên công ty khác rồi\"";
        scriptText = `"Dạ tuyệt quá, tiệm mình đầu tư Marketing bài bản vậy chắc chắn khu đó rất đông! Thực ra 80% chủ tiệm làm với bên em ban đầu cũng đang có 1 bên chạy Web/FB rồi, nhưng họ vẫn lấy thêm gói lẻ 50 Google Reviews 5 sao thật ($149 một lần duy nhất, KHÔNG hợp đồng tháng, bảo hành vĩnh viễn không tụt) để đè điểm sao các tiệm đối thủ xung quanh. ${ownerCall} thử trải nghiệm gói nhỏ $149 trước để so sánh hiệu quả thực tế nhé?"`;
      } else if (/(gap tho|chua gap chu|chu khong co)/.test(norm)) {
        specificTitle = "Xử lý khi gặp Thợ / Lễ tân, chưa gặp được Chủ tiệm";
        scriptText = `"Dạ cảm ơn anh/chị nhiều nha! Em gọi từ bên đối tác Google Maps của tiệm mình để gửi lại chương trình ưu đãi cho anh/chị chủ. Thường anh/chị chủ hay ghé tiệm tầm sáng thứ mấy để em gọi lại cho tiện, hay mình cho em xin tên anh/chị chủ để em nhắn SMS trước khỏi làm phiền tiệm lúc đông khách ạ?"`;
      } else {
        specificTitle = "Xử lý khi khách chê Giá cao / Đang lưỡng lự chưa muốn xuống tiền";
        scriptText = `"Dạ em hoàn toàn hiểu tâm lý của ${ownerCall} — nhiều bên bắt ký hợp đồng $300-$500 mỗi tháng mà không ra khách rất phí tiền! Chính vì vậy bên Simple Marketing US tụi em KHÔNG ràng buộc hợp đồng (No Contract, No Cancellation Fees).\n\nThay vì vào ngay gói lớn $397 hay $749, ${ownerCall} chỉ cần test trước gói mồi 50 Google Reviews 5 sao thật chỉ $149 (bằng đúng 2 bộ móng bột của tiệm mình thôi ạ!), có bảo hành Lifetime không tụt. Khi thấy Google Maps của ${salonCall} lên hạng và khách Mỹ walk-in gọi tới nhiều hơn, lúc đó mình nâng cấp lên gói 3-6 tháng cũng chưa muộn ạ!"`;
      }

      const copyId = registerActionPayload({ type: "copy", text: scriptText });
      actions.push({ id: copyId, label: "📋 Copy câu thoại chốt này", aqua: true });
      return {
        html: `
          <p>🛡️ <strong>${esc(specificTitle)}:</strong></p>
          <div class="ai-script-card">${esc(scriptText)}</div>
          <ul>
            <li><strong>Nguyên tắc vàng:</strong> Luôn đồng cảm trước (<em>"Em hiểu..."</em>) → Hạ rào cản bằng cam kết <strong>No Contract</strong> → Neo giá về gói phễu <strong>\$149 (50 Google Reviews bảo hành vĩnh viễn)</strong> chỉ tương đương 2-3 khách làm móng.</li>
          </ul>
        `,
        actions
      };
    }

    // 4. Kịch bản mở lời Cold Call
    if (/(kich ban|cold call|mo loi|chao hang|bat dau goi|goi sao|tu van khach nay)/.test(norm)) {
      const stateHint = lead && lead.stateCode ? ` tại khu vực ${lead.stateCode}` : "";
      const script = [
        `1️⃣ MỞ LỜI 10 GIÂY ĐẦU (Thân thiện, rõ ràng, không vòng vo):`,
        `"Dạ em chào ${ownerCall}! Em là ${rep} gọi từ Simple Marketing US bên Houston, Texas ạ. Em thấy ${salonCall}${stateHint} mình làm dịch vụ rất đẹp, không biết hiện tại ${ownerCall} có đang kẹt tay làm khách không, cho em xin đúng 45 giây thôi ạ?"`,
        ``,
        `2️⃣ ĐÁNH TRÚNG NỖI ĐAU CHỦ TIỆM NAIL MỸ:`,
        `"Hiện bên em chuyên giúp hơn 500 tiệm Nail người Việt ở Mỹ đẩy Google Maps lên Top 3 khu vực để hút khách Mỹ trắng walk-in quanh bán kính 5 miles — đặc biệt là gói tăng 50 Review 5 sao thật có bảo hành vĩnh viễn chỉ $149, hoặc gói chăm sóc trọn gói kèm máy Ello POS Check-in mà KHÔNG cần ký hợp đồng ràng buộc tháng nào hết!"`,
        ``,
        `3️⃣ CÂU HỎI CHỐT HÀNH ĐỘNG:`,
        `"Hiện Google Maps của ${salonCall} đang có bao nhiêu review rồi ạ? Để em kiểm tra miễn phí thứ hạng tiệm mình so với 3 tiệm Nail đối thủ sát bên rồi gửi báo cáo + bảng giá qua SMS/Email cho ${ownerCall} xem ngay nhé!"`
      ].join("\n");

      const copyId = registerActionPayload({ type: "copy", text: script });
      actions.push({ id: copyId, label: "📋 Copy kịch bản Cold Call", aqua: true });
      if (lead) {
        const openId = registerActionPayload({ type: "open_drawer", leadId: lead.id });
        actions.push({ id: openId, label: "📞 Mở bảng gọi khách này" });
      }
      return {
        html: `
          <p>📞 <strong>Kịch bản Cold Call Tiệm Nail tỷ lệ nghe máy &amp; xin Email/SMS cao nhất</strong> (cá nhân hóa cho <strong>${esc(salonCall)}</strong>):</p>
          <div class="ai-script-card">${esc(script)}</div>
          <p>💡 <strong>Mẹo tốc độ trên Simple CRM:</strong> Ngay khi khách bảo <em>"Đang làm khách"</em> hoặc <em>"Gửi SMS/Email cho chị"</em>, hãy bấm 1 chạm vào <strong>Quick Tags</strong> trong bảng gọi để lưu lịch sử và đặt chuông hẹn gọi lại!</p>
        `,
        actions
      };
    }

    // 5. Phân tích Giờ Vàng gọi Mỹ ngay lúc này
    if (/(gio vang|gio my|mui gio|bang nao|goi luc nay|mo cua)/.test(norm)) {
      const goldenZones = zones.filter((z) => z.status === "golden");
      const rowsHtml = zones.map((z) => `<li><strong>${esc(z.code)} — ${esc(z.timeStr)}</strong> (${esc(z.name)}): ${esc(z.advice)}</li>`).join("");
      const recText = goldenZones.length > 0
        ? `✅ <strong>Khuyến nghị ngay lúc này:</strong> Hãy lọc ưu tiên gọi các tiểu bang thuộc <strong>${goldenZones.map((g) => g.code).join(" & ")}</strong> trên thanh Bộ lọc Múi giờ Mỹ!`
        : `🌙 Hiện đa số các bang Mỹ đang đông khách hoặc ngoài giờ hành chính — đây là thời điểm rất tốt để <strong>soạn gửi Email Hostinger / chuẩn bị Poster Kho Ảnh</strong> và rà soát danh sách hẹn gọi lại!`;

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

    // 6. Báo cáo nhanh hiệu suất CRM & Đội Sale Leon / Sully
    if (/(bao cao|hieu suat|thong ke|hom nay|doanh thu|leon|sully|doi sale|kpi)/.test(norm)) {
      const repLines = Object.keys(stats.byRep).map((r) => {
        const d = stats.byRep[r];
        return `<li><strong>👤 ${esc(r)}</strong>: Đang phụ trách <strong>${d.total}</strong> khách • <strong>${d.hotWarm}</strong> Hot/Warm • <strong>${d.due}</strong> cần gọi hôm nay • Đã chốt <strong>${d.won}</strong> đơn</li>`;
      }).join("") || `<li>Chưa có khách nào được phân công riêng — bấm nút <strong>👥 Đội Sale</strong> để chia nhanh 50–100 SĐT cho Leon &amp; Sully!</li>`;

      const hotAct = registerActionPayload({ type: "jump_tab", tab: "hot" });
      const followAct = registerActionPayload({ type: "jump_tab", tab: "follow" });
      actions.push({ id: hotAct, label: `🔥 Mở Hot Leads (${stats.counts.hot})`, aqua: true });
      actions.push({ id: followAct, label: "🎯 Mở Góc Sale Follow" });

      return {
        html: `
          <p>📊 <strong>Báo cáo Trực tiếp Hệ thống Simple CRM:</strong></p>
          <ul>
            <li>📞 <strong>Cuộc gọi hôm nay:</strong> <strong>${stats.callsToday}</strong> cuộc | Đã liên hệ tổng: <strong>${stats.contacted.toLocaleString("vi-VN")} / ${stats.total.toLocaleString("vi-VN")}</strong> SĐT</li>
            <li>⏰ <strong>Khách cần gọi lại hôm nay / quá hẹn:</strong> <strong>${stats.dueToday}</strong> khách</li>
            <li>🔥 <strong>Phễu tiềm năng:</strong> <strong>${stats.counts.hot}</strong> Rất tiềm năng (Hot) • <strong>${stats.counts.warm}</strong> Tiềm năng vừa (Warm) • <strong>${stats.counts.callback}</strong> Gọi lại sau</li>
            <li>🎉 <strong>Đã chốt (Closed Won):</strong> <strong>${stats.counts.won}</strong> hợp đồng — Tổng doanh thu: <strong>$${stats.wonRevenue.toLocaleString("en-US")}</strong> (Tỷ lệ chốt: <strong>${stats.convRate}%</strong>)</li>
          </ul>
          <p><strong>👥 Hiệu suất theo Sale Take Care:</strong></p>
          <ul>${repLines}</ul>
        `,
        actions
      };
    }

    // 7. Hỏi về Bảng giá / Gói dịch vụ Simple Marketing US
    if (/(gia|goi dich vu|package|pos|ello|review|website|seo|149|279|397|499|749|1399)/.test(norm)) {
      const pkgList = PACKAGES.map((p) => `<li><strong>$${p.price.toLocaleString("en-US")}</strong> — <strong>${esc(p.name)}</strong>: ${esc(p.short)}</li>`).join("");
      const invAct = registerActionPayload({ type: "open_invoice", leadId: lead ? lead.id : null });
      actions.push({ id: invAct, label: "🧾 Mở Tạo Invoice Báo Giá", aqua: true });
      return {
        html: `
          <p>💎 <strong>Bảng Giá Chuẩn Simple Marketing US (Dành cho Tiệm Nail Mỹ):</strong></p>
          <ul>${pkgList}</ul>
          <p>✅ <strong>3 điểm chốt khách mạnh nhất:</strong> Không hợp đồng ràng buộc (<em>No Contract</em>) • Không phí ẩn/phí hủy • Review 5 sao thật có bảo hành <em>Lifetime Non-Drop</em>.</p>
        `,
        actions
      };
    }

    // 8. Hướng dẫn sử dụng các tính năng trên Simple CRM
    if (/(huong dan|cach dung|su dung|tinh nang|invoice|hostinger|kho anh|poster|qr|dong bo|import|export|auto-routing|hoan tac)/.test(norm)) {
      const galAct = registerActionPayload({ type: "open_gallery" });
      const invAct = registerActionPayload({ type: "open_invoice", leadId: lead ? lead.id : null });
      actions.push({ id: invAct, label: "🧾 Mở Tạo Invoice", aqua: true });
      actions.push({ id: galAct, label: "🖼️ Mở Kho Ảnh" });

      return {
        html: `
          <p>📘 <strong>Cẩm nang thao tác nhanh trên Simple CRM:</strong></p>
          <ol>
            <li><strong>Auto-Routing Pipeline (7 Trang):</strong> Đổi <em>Mức độ tiềm năng</em> của khách ở cột cuối hoặc trong bảng gọi → khách tự động chuyển sang trang mới (có nút <strong>Hoàn tác 5 giây</strong> nếu bấm nhầm).</li>
            <li><strong>Tạo Invoice &amp; Gửi Mail Công Ty:</strong> Bấm <strong>🧾 Tạo Invoice</strong> → tìm chọn khách để tự điền thông tin → bấm <strong>✉️ Viết &amp; Gửi Email Khách</strong> để tự đính kèm file PDF Invoice và soạn sẵn thư từ <code>info@simplemarketingus.com</code> (dán link/ảnh QR vào Option 1 bằng <code>Ctrl + V</code>).</li>
            <li><strong>🖼️ Kho Ảnh &amp; Thư mục:</strong> Bấm <strong>🖼️ Kho Ảnh</strong> trên Header để tạo thư mục phân loại Poster, kéo thả hoặc bấm <code>Ctrl + V</code> lưu ảnh, Copy 1 chạm gửi Zalo/SMS hoặc đính kèm thẳng vào Mail Hostinger.</li>
            <li><strong>Chuông nhắc hẹn &amp; Đội Sale:</strong> Đặt lịch hẹn trong bảng gọi để nhận <strong>Thông báo đẩy + tiếng chuông</strong>; dùng nút <strong>👥 Đội Sale</strong> để chia SĐT cho <strong>Leon &amp; Sully</strong>.</li>
          </ol>
        `,
        actions
      };
    }

    // 9. Tư vấn tổng hợp thông minh theo ngữ cảnh hiện tại
    if (lead) {
      const stageAdvice = {
        raw: "Khách này chưa gọi lần nào. Hãy mở lời ngắn gọn 45s kiểm tra Google Maps của tiệm và xin phép gửi SMS/Email gói mồi 50 Google Reviews ($149).",
        callback: "Khách đang ở danh sách Gọi lại sau. Hãy nhắc lại nhẹ nhàng cuộc gọi trước và hỏi xem chủ tiệm đã kịp xem tin nhắn bảng giá chưa.",
        low: "Khách chưa có nhu cầu ngay. Hãy chăm sóc mềm bằng cách gửi 1 Poster ưu đãi từ Kho Ảnh qua Email/SMS mà không gây áp lực chốt.",
        warm: "Khách ĐÃ QUAN TÂM (Warm)! Hãy gửi ngay Email kèm bảng so sánh gói $149 / $397 + hình feedback thực tế từ Kho Ảnh rồi gọi chốt trong 24h.",
        hot: "🔥 KHÁCH RẤT TIỀM NĂNG (Hot)! Hãy xuất sẵn bản nháp Invoice PDF, gửi qua Mail Hostinger kèm link/QR thanh toán để chốt dứt điểm hôm nay!",
        won: "🎉 Khách đã chốt thành công! Hãy chăm sóc định kỳ để xin lời giới thiệu tiệm bạn bè hoặc upsell lên gói 6–12 tháng + Ello POS.",
        lost: "Khách đang ở mục Lưu trữ / Từ chối."
      }[lead.status] || "Hãy gọi xác nhận tên chủ tiệm và nhu cầu Google Maps / POS.";

      const openId = registerActionPayload({ type: "open_drawer", leadId: lead.id });
      const mailId = registerActionPayload({
        type: "open_mail",
        leadId: lead.id,
        subject: `Follow-up for ${salonEn} — Simple Marketing US`,
        bodyText: ""
      });
      actions.push({ id: openId, label: "📞 Mở Bảng Gọi Khách Này", aqua: true });
      actions.push({ id: mailId, label: "✉️ Soạn Mail Cho Khách Này" });

      return {
        html: `
          <p>Chào <strong>${esc(rep)}</strong>! Em đang xem trực tiếp hồ sơ của <strong>${esc(salonCall)}</strong> (SĐT: <strong>${esc(lead._formattedPhone)}</strong> • Bang: <strong>${esc(lead.stateCode || "US")}</strong> • Đã gọi: <strong>${lead.callCount || 0} lần</strong>).</p>
          <p>🎯 <strong>Chiến lược đề xuất tiếp theo:</strong> ${esc(stageAdvice)}</p>
          <p>Bạn muốn em <strong>soạn kịch bản gọi</strong>, <strong>soạn tin nhắn SMS</strong>, <strong>viết Email tiếng Anh</strong> hay <strong>xử lý câu từ chối</strong> nào của khách này? Hãy gõ trực tiếp hoặc bấm các nút gợi ý phía trên nhé!</p>
        `,
        actions
      };
    }

    const dueId = registerActionPayload({ type: "jump_due" });
    const hotId = registerActionPayload({ type: "jump_tab", tab: "hot" });
    actions.push({ id: dueId, label: `⏰ Khách hẹn hôm nay (${stats.dueToday})`, aqua: true });
    actions.push({ id: hotId, label: `🔥 Xem Hot Leads (${stats.counts.hot})` });

    return {
      html: `
        <p>Xin chào <strong>${esc(rep)}</strong>! Em là <strong>Trợ Lý AI Support trực tiếp của Simple CRM</strong> (đang kết nối <strong>${stats.total.toLocaleString("vi-VN")}</strong> SĐT tiệm Nail Mỹ).</p>
        <p>Em có thể hỗ trợ bạn ngay lập tức các việc sau:</p>
        <ul>
          <li>📞 <strong>Viết kịch bản Cold Call &amp; Xử lý từ chối</strong> (khách bận, chê đắt, đang dùng bên khác...)</li>
          <li>💬 <strong>Soạn SMS / Zalo &amp; Email tiếng Anh chuẩn Mỹ</strong> theo tên từng tiệm Nail và đẩy thẳng sang <strong>Mail Hostinger</strong></li>
          <li>⏰ <strong>Phân tích Giờ vàng gọi Mỹ</strong> theo thời gian thực &amp; báo cáo KPI của <strong>Leon &amp; Sully</strong></li>
          <li>📘 <strong>Hướng dẫn chi tiết mọi tính năng CRM</strong> (Tạo Invoice, Mail QR, Kho Ảnh, Đồng bộ...)</li>
        </ul>
        <p>💡 <em>Mẹo:</em> Bấm nút <strong>"🎯 Chọn khách"</strong> phía trên (hoặc mở bất kỳ khách nào trong bảng gọi) để em tư vấn riêng cho đúng chủ tiệm đó!</p>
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
    const systemPrompt = buildSystemPromptForCloud();
    const recentMsgs = chatHistory
      .filter((m) => m.role === "user" || m.role === "assistant")
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.rawText || "" }));
    recentMsgs.push({ role: "user", content: userText });

    // 1. Ưu tiên gọi qua cổng bảo mật Server (/api/ai-chat) nếu Server đã lưu Key hoặc người dùng nhập Key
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

    // 2. Fallback gọi trực tiếp HTTPS từ trình duyệt nếu người dùng nhập API Key cá nhân trên GitHub Pages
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
          generationConfig: { temperature: 0.65, maxOutputTokens: 900 }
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
        rawText: "Xin chào! Tôi là Trợ Lý AI Support trực tiếp của Simple CRM.",
        html: `
          <p>Xin chào <strong>${esc(rep)}</strong> 👋! Em là <strong>Trợ Lý AI Support Trực Tiếp</strong> của <strong>Simple CRM</strong>.</p>
          <p>Hãy bấm chọn nhanh 1 chủ đề phía trên hoặc nhắn bất kỳ yêu cầu nào (ví dụ: <em>"Soạn SMS bảng giá cho khách này"</em>, <em>"Khách chê gói $397 đắt thì nói sao?"</em>, <em>"Giờ này gọi bang nào ở Mỹ tốt nhất?"</em>) nhé!</p>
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
            <div class="ai-msg-meta">${isUser ? "Bạn" : "AI Support"} • ${esc(m.time || "")}</div>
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
        await new Promise((r) => setTimeout(r, 260));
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
    if (!payload || !bridge) return;

    if (payload.type === "copy") {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(payload.text).then(() => {
          bridge.toast("📋 Đã copy nội dung từ AI Support vào Clipboard!");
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
    if (o.autoPrompt) {
      handleUserSend(o.autoPrompt);
    } else if (dom.aiChatInput) {
      setTimeout(() => dom.aiChatInput.focus(), 60);
    }
  }

  function closePanel() {
    if (dom.aiSupportPanel) dom.aiSupportPanel.hidden = true;
    if (dom.aiSupportFab) dom.aiSupportFab.hidden = false;
    if (dom.aiLeadPickerBox) dom.aiLeadPickerBox.hidden = true;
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
          autoPrompt: "Phân tích hồ sơ khách hàng này và gợi ý kịch bản gọi / bước chốt tiếp theo tốt nhất"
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

    if (dom.btnToggleAiSettings) {
      dom.btnToggleAiSettings.addEventListener("click", () => {
        if (!dom.aiSettingsBox) return;
        const nextHidden = !dom.aiSettingsBox.hidden;
        dom.aiSettingsBox.hidden = nextHidden;
        if (!nextHidden) {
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
