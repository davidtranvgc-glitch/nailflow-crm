// ==========================================================================
// Simple CRM — Live AI Support Chat Portal Engine
// 1. Kết nối trực tiếp tài khoản Google Gemini AI Ultra / 2.5 Pro (đọc cả PDF & Ảnh)
//    kèm chế độ Nội bộ tức thì (luôn trả lời mượt ngay cả khi chưa dán mã kết nối)
// 2. Cổng nạp tài liệu AI Training đa định dạng: PDF, Word (.docx/.doc), Ảnh (+ Ctrl+V), Excel, TXT
// 3. Văn phong tự nhiên như đồng nghiệp thực chiến ngồi cạnh: vào thẳng vấn đề,
//    lời thoại đời thường dễ đọc nguyên văn cho chủ tiệm Nail, không học thuật sách vở
// ==========================================================================
(function () {
  "use strict";

  const LS_AI_HISTORY = "simplecrm_ai_chat_history_v4";
  const LS_AI_PROVIDER = "simplecrm_ai_provider_v2";
  const LS_AI_LOCAL_KEY = "simplecrm_ai_local_key_v1";
  const LS_AI_EXPANDED = "simplecrm_ai_expanded_v1";

  const PACKAGES = [
    { name: "50 Google Reviews 5 sao thật", price: 149, short: "Bảo hành vĩnh viễn không tụt, không hợp đồng tháng (dễ chốt mở hàng nhất)" },
    { name: "100 Google Reviews 5 sao thật", price: 279, short: "Bảo hành vĩnh viễn không tụt, kéo mạnh điểm sao trên Google Maps" },
    { name: "Gói Marketing Tiệm Nail 3 tháng", price: 397, short: "Chăm sóc tổng thể Google Maps & hút khách khu vực 3 tháng" },
    { name: "Thiết kế Website chuẩn Mỹ & SEO Maps", price: 499, short: "Làm Web sang chuẩn tiệm Mỹ + tối ưu lên Top tìm kiếm khu vực" },
    { name: "Gói 6 tháng + Tặng máy Ello POS", price: 749, short: "Chăm sóc Marketing 6 tháng kèm hệ thống Check-in khách hàng Ello POS" },
    { name: "Gói VIP 12 tháng + Trọn bộ Ello POS", price: 1399, short: "Đồng hành trọn gói 1 năm + Hệ thống Ello POS đầy đủ" }
  ];

  let bridge = null;
  let dom = {};
  let chatHistory = [];
  let actionPayloads = new Map();
  let pinnedLeadId = null;
  let isSending = false;
  let pendingUploadMeta = { fileType: "text", fileName: "", thumbDataUrl: "" };
  let serverAiInfo = {
    checked: false,
    baseUrl: "",
    cfgUrl: "",
    chatUrl: "",
    extractUrl: "",
    hasServerKey: false,
    serverProvider: "gemini_ultra",
    maskedKey: "",
    activeModel: ""
  };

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
      "aiSettingsBox", "aiProviderSelect", "aiApiKeyInput", "btnOpenAiStudioKey",
      "aiVerifyBadge", "aiSettingsSavedHint", "btnSaveAiSettings",
      "aiContextBar", "aiContextLabel", "btnToggleAiKnowledge", "aiKbCountBadge", "btnPickAiLead", "btnClearAiLead",
      "aiKnowledgeBox", "btnToggleAddKbForm", "btnCloseAiKnowledge",
      "aiAddKbForm", "aiKbTitleInput", "aiKbDropzone", "aiKbFileInput",
      "aiKbParseStatus", "aiKbPreviewStrip", "aiKbContentInput",
      "btnCancelAddKb", "btnSaveCustomKb", "aiKnowledgeList",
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
      dom.aiContextLabel.textContent = `🎯 Đang xem: ${title}${st}${lead.ownerName ? " — " + lead.ownerName : ""}`;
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
    dom.aiKbCountBadge.textContent = String(kb.getAllPlaybooks().length);
  }

  function renderKnowledgeDrawer() {
    const kb = getKB();
    if (!kb || !dom.aiKnowledgeList) return;
    const list = kb.getAllPlaybooks();
    updateKnowledgeBadge();

    dom.aiKnowledgeList.innerHTML = list.map((pb) => {
      const delBtn = pb.isCustom
        ? `<button type="button" class="ai-kb-del-btn" data-del-kb="${esc(pb.id)}" title="Xóa tài liệu này">🗑️ Xóa</button>`
        : "";
      const thumbHtml = pb.thumbDataUrl
        ? `<div class="ai-kb-thumb-wrap"><img src="${esc(pb.thumbDataUrl)}" alt="${esc(pb.title)}" class="ai-kb-card-thumb" /></div>`
        : "";
      const principlesHtml = (pb.principles || []).map((p) => `<li>${esc(p)}</li>`).join("");
      const scriptHtml = pb.nailScript
        ? `<div class="ai-kb-script">${esc(pb.nailScript)}</div>`
        : "";
      return `
        <article class="ai-kb-card ${pb.isCustom ? "is-custom-doc" : ""}">
          <div class="ai-kb-card-top">
            <div class="ai-kb-title-wrap">
              <span class="ai-kb-icon">${esc(pb.icon || "📘")}</span>
              <div>
                <strong class="ai-kb-title">${esc(pb.title)}</strong>
                <div class="ai-kb-source">${esc(pb.source)}</div>
              </div>
            </div>
            <div class="ai-kb-card-actions">
              <button type="button" class="ai-kb-apply-btn" data-apply-kb="${esc(pb.id)}">⚡ Dùng ngay</button>
              ${delBtn}
            </div>
          </div>
          ${thumbHtml}
          <p class="ai-kb-summary">${esc(pb.summary)}</p>
          <details class="ai-kb-details">
            <summary>Xem chi tiết nội dung &amp; lời thoại mẫu</summary>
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
      candidates.push({ base: "", cfg: "/api/ai-config", chat: "/api/ai-chat", extract: "/api/ai-extract" });
      candidates.push({ base: "", cfg: "api.php?action=ai_config", chat: "api.php?action=ai_chat", extract: "api.php?action=ai_extract" });
    }
    const savedRelay = (localStorage.getItem("simplecrm_mail_relay_url") || "").trim().replace(/\/+$/, "");
    const defRelay = ((window.SIMPLECRM_MAIL_DEFAULT && window.SIMPLECRM_MAIL_DEFAULT.relayUrl) || "").trim().replace(/\/+$/, "");
    for (const r of [savedRelay, defRelay]) {
      if (r && /^https?:\/\//i.test(r)) {
        candidates.push({ base: r, cfg: `${r}/api/ai-config`, chat: `${r}/api/ai-chat`, extract: `${r}/api/ai-extract` });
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
              extractUrl: c.extract,
              hasServerKey: Boolean(data.hasServerKey),
              serverProvider: data.provider || "gemini_ultra",
              maskedKey: data.maskedKey || "",
              activeModel: ""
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

  function isLikelyGeminiKey(key) {
    const k = (key || "").trim();
    if (!k) return false;
    return !k.startsWith("sk-") && !k.startsWith("gsk_");
  }

  function hasActiveGeminiConnection() {
    const pref = localStorage.getItem(LS_AI_PROVIDER) || serverAiInfo.serverProvider || "gemini_ultra";
    if (pref === "builtin" || pref === "openai") return false;
    const localKey = (localStorage.getItem(LS_AI_LOCAL_KEY) || "").trim();
    if (isLikelyGeminiKey(localKey)) return true;
    if (serverAiInfo.hasServerKey) return true;
    return false;
  }

  function refreshEngineStatusPill() {
    if (!dom.aiEngineStatusPill) return;
    const pref = localStorage.getItem(LS_AI_PROVIDER) || serverAiInfo.serverProvider || "gemini_ultra";
    const localKey = (localStorage.getItem(LS_AI_LOCAL_KEY) || "").trim();
    const hasCloud = pref !== "builtin" && (Boolean(localKey) || serverAiInfo.hasServerKey);

    if (hasCloud) {
      const isOpenAi = pref === "openai" || (localKey && (localKey.startsWith("sk-") || localKey.startsWith("gsk_")));
      if (isOpenAi) {
        dom.aiEngineStatusPill.textContent = "✨ GPT Cloud Live";
      } else if (pref === "gemini_flash") {
        dom.aiEngineStatusPill.textContent = "⚡ Gemini 2.5 Flash Live";
      } else {
        dom.aiEngineStatusPill.textContent = "💎 Gemini Ultra / Pro Live";
      }
      dom.aiEngineStatusPill.classList.add("is-connected");
    } else if (pref === "builtin") {
      dom.aiEngineStatusPill.textContent = "🟢 AI Nội Bộ Live";
      dom.aiEngineStatusPill.classList.remove("is-connected");
    } else {
      dom.aiEngineStatusPill.textContent = "💎 Bấm kết nối Gemini Ultra";
      dom.aiEngineStatusPill.classList.remove("is-connected");
    }
  }

  // Gọi Gemini AI Ultra / Pro Vision để đọc chữ trong Ảnh & PDF Scan
  async function extractWithGeminiMultimodal(req) {
    if (!hasActiveGeminiConnection()) return null;
    const localKey = (localStorage.getItem(LS_AI_LOCAL_KEY) || "").trim();

    if (serverAiInfo.extractUrl) {
      try {
        const res = await fetch(serverAiInfo.extractUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mimeType: req.mimeType,
            base64Data: req.base64,
            fileName: req.fileName || "",
            apiKey: localKey || ""
          })
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.ok && data.text) return data.text;
        }
      } catch (e) {}
    }

    if (isLikelyGeminiKey(localKey)) {
      const prompt = "Trích xuất đầy đủ, rõ ràng toàn bộ nội dung chữ, kịch bản sale, bảng giá hoặc kiến thức trong hình ảnh/tài liệu này. Giữ nguyên ngôn ngữ gốc, đi thẳng vào nội dung, không bình luận thừa.";
      for (const mName of ["gemini-3.5-flash-lite", "gemini-3-flash-preview", "gemini-3.1-flash-lite", "gemini-2.5-flash"]) {
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${mName}:generateContent?key=${encodeURIComponent(localKey)}`;
          const res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{
                role: "user",
                parts: [
                  { text: prompt },
                  { inline_data: { mime_type: req.mimeType, data: req.base64 } }
                ]
              }],
              generationConfig: { temperature: 0.2, maxOutputTokens: 4096 }
            })
          });
          if (res.ok) {
            const data = await res.json();
            const txt = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts
              ? data.candidates[0].content.parts.map((p) => p.text || "").join("")
              : "";
            if (txt && txt.trim()) return txt.trim();
          }
        } catch (e) {}
      }
    }
    return null;
  }

  function setKbParseStatus(msg, isError) {
    if (!dom.aiKbParseStatus) return;
    if (!msg) {
      dom.aiKbParseStatus.hidden = true;
      dom.aiKbParseStatus.textContent = "";
      dom.aiKbParseStatus.classList.remove("is-error");
      return;
    }
    dom.aiKbParseStatus.hidden = false;
    dom.aiKbParseStatus.textContent = msg;
    dom.aiKbParseStatus.classList.toggle("is-error", Boolean(isError));
  }

  function renderKbPreviewThumb(thumbUrl, fileName) {
    if (!dom.aiKbPreviewStrip) return;
    if (!thumbUrl) {
      dom.aiKbPreviewStrip.hidden = true;
      dom.aiKbPreviewStrip.innerHTML = "";
      return;
    }
    dom.aiKbPreviewStrip.hidden = false;
    dom.aiKbPreviewStrip.innerHTML = `
      <div class="ai-kb-preview-item">
        <img src="${esc(thumbUrl)}" alt="${esc(fileName || "Ảnh tài liệu")}" />
        <span>${esc(fileName || "Ảnh tài liệu đã nạp")}</span>
      </div>
    `;
  }

  async function handleTrainingFiles(fileList) {
    const kb = getKB();
    if (!kb || !fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    const extractedParts = [];
    let firstTitle = "";
    let firstType = "text";
    let firstFileName = "";
    let firstThumb = "";

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const prefix = files.length > 1 ? `[File ${i + 1}/${files.length}] ` : "";
      try {
        setKbParseStatus(`${prefix}⏳ Đang đọc "${f.name}"...`, false);
        const res = await kb.extractTrainingFile(f, {
          onProgress: (pMsg) => setKbParseStatus(`${prefix}${pMsg}`, false),
          geminiExtractFn: hasActiveGeminiConnection() ? extractWithGeminiMultimodal : null
        });
        if (!firstTitle) firstTitle = (f.name || "Tài liệu mới").replace(/\.[^.]+$/, "");
        if (!firstFileName) firstFileName = f.name || "";
        if (i === 0 && res.fileType) firstType = res.fileType;
        if (!firstThumb && res.thumbDataUrl) firstThumb = res.thumbDataUrl;

        if (res && res.text) {
          extractedParts.push(files.length > 1 ? `--- [${f.name}] ---\n${res.text}` : res.text);
        }
      } catch (err) {
        setKbParseStatus(`⚠️ Không đọc được file "${f.name}": ${err.message || err}`, true);
        return;
      }
    }

    pendingUploadMeta = {
      fileType: firstType,
      fileName: firstFileName,
      thumbDataUrl: firstThumb
    };

    if (firstThumb) renderKbPreviewThumb(firstThumb, firstFileName);
    if (dom.aiKbTitleInput && !dom.aiKbTitleInput.value.trim() && firstTitle) {
      dom.aiKbTitleInput.value = firstTitle;
    }

    const joined = extractedParts.join("\n\n").trim();
    if (dom.aiKbContentInput) {
      const cur = dom.aiKbContentInput.value.trim();
      dom.aiKbContentInput.value = cur ? `${cur}\n\n${joined}` : joined;
    }

    const charCount = joined.length.toLocaleString("vi-VN");
    setKbParseStatus(`✅ Đã trích xuất xong ${files.length} file (${charCount} ký tự) — Bấm "Lưu vào bộ nhớ AI" để hoàn tất!`, false);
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
      let advice = "Đang tối/đêm bên Mỹ — đừng gọi giờ này, nên chuẩn bị danh sách hoặc gửi Email";
      const isWeekend = dayNum === 0 || dayNum === 5 || dayNum === 6;
      if (hour >= 9 && hour < 12) {
        status = "golden";
        advice = isWeekend
          ? "Sáng cuối tuần vừa mở cửa — gọi gọn lẹ 30–45 giây trước khi khách ập vào"
          : "🌟 Khung giờ đẹp nhất buổi sáng — tiệm vừa mở cửa, chủ tiệm rảnh dễ nghe máy!";
      } else if (hour >= 12 && hour < 14) {
        status = "busy";
        advice = "Đang giờ trưa — nếu chủ tiệm vướng khách thì xin nhắn SMS trước";
      } else if (hour >= 14 && hour < 17) {
        status = isWeekend ? "busy" : "golden";
        advice = isWeekend
          ? "Chiều cuối tuần tiệm rất đông — ưu tiên nhắn SMS hoặc hẹn qua Thứ 2–Thứ 4"
          : "🌟 Khung giờ đẹp buổi chiều — tiệm vắng bớt khách, nói chuyện chốt gói rất dễ!";
      } else if (hour >= 17 && hour < 20) {
        status = "busy";
        advice = "Giờ khách Mỹ tan làm ghé làm móng đông — gọi ngắn hoặc hẹn sáng mai 9h30";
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

    let leadSection = "Chưa chọn khách cụ thể nào.";
    if (lead) {
      const recentLogs = Array.isArray(lead.callLogs) && lead.callLogs.length > 0
        ? lead.callLogs.slice(0, 4).map((g) => `- [${g.at}] (${g.by || "Sale"}): ${g.note}`).join("\n")
        : "Chưa có ghi chú cuộc gọi nào.";
      leadSection = [
        `KHÁCH HÀNG ĐANG TRAO ĐỔI:`,
        `- SĐT: ${lead._formattedPhone} | Tiệm: ${lead.salonName || "(Chưa rõ tên tiệm)"} | Chủ tiệm: ${lead.ownerName || "(Chưa rõ tên)"}`,
        `- Email: ${lead.email || "(Chưa có)"} | Khu vực: ${lead.stateCode || ""} ${lead.region || ""}`,
        `- Trạng thái: ${lead.status} | Sale phụ trách: ${lead.assignedTo || "Chưa gán"} | Đã gọi: ${lead.callCount || 0} lần`,
        lead.dealValue ? `- Đã chốt: $${lead.dealValue} (${lead.dealPackage || ""})` : "",
        `- Lịch sử gọi gần đây:\n${recentLogs}`
      ].filter(Boolean).join("\n");
    }

    return [
      `Bạn là người đồng nghiệp & chuyên gia chốt sale thực chiến lâu năm tại Simple Marketing US, đang ngồi cạnh hỗ trợ trực tiếp cho ${rep} trên hệ thống Simple CRM.`,
      ``,
      `NGUYÊN TẮC TƯ DUY & SUY LUẬN BỐI CẢNH (BẮT BUỘC TUÂN THỦ 100%):`,
      `1. SUY LUẬN LINH HOẠT — KHÔNG COPY TÀI LIỆU: Hãy đọc hiểu toàn bộ dữ kiện từ các Tài liệu đã nạp bên dưới (các mức giá như 30 reviews $109, 50 reviews $149, 100 reviews $279, gói 3–12 tháng $397/$749 + Ello POS, quy trình rải đều tự nhiên, bảo hành trọn đời, không cần mật khẩu Gmail...), sau đó PHÂN TÍCH BỐI CẢNH CỤ THỂ của câu hỏi hiện tại để tự suy luận, linh hoạt biến tấu và đưa ra câu trả lời / lời thoại hợp lý nhất. TUYỆT ĐỐI KHÔNG chép nguyên văn câu chữ mẫu trong tài liệu, KHÔNG trả lời rập khuôn máy móc.`,
      `2. VÀO THẲNG VẤN ĐỀ & TỰ NHIÊN NHƯ NGƯỜI THẬT: Hỏi gì đáp thẳng vào trọng tâm câu đó ngay từ dòng đầu tiên. Mỗi câu hỏi khác nhau phải có góc phân tích và cách giải quyết riêng sát thực tế. Không mở bài vòng vo, không giảng lý thuyết sách vở, không chèn thuật ngữ học thuật tiếng Anh trong ngoặc như (Deflection), (Looping), (Trigger Words), (Action Threshold).`,
      `3. LỜI THOẠI ĐỜI THƯỜNG DỄ NÓI: Khi gợi ý câu nói với chủ tiệm Nail người Việt tại Mỹ, hãy viết mượt mà, tự nhiên như lời ăn tiếng nói ngoài đời (xưng "em - anh/chị", gần gũi, chân thành, sắc sảo) để ${rep} có thể nói theo hoặc nhắn gửi khách được ngay.`,
      ``,
      `THÔNG TIN CÔNG TY SIMPLE MARKETING US:`,
      `- Pháp nhân tại Mỹ (Houston, Texas) | Hotline: 713-972-6667 | Email: info@simplemarketingus.com | Web: www.simplemarketingus.com`,
      `- Các gói dịch vụ linh hoạt tùy quy mô & nhu cầu tiệm: Gói trải nghiệm 30 Google Reviews 5 sao ($109) • Gói phổ biến 50 Google Reviews ($149) • Gói 100 Google Reviews ($279) • Gói Marketing tổng thể 3 tháng ($397) • Thiết kế Website chuẩn Mỹ + SEO Maps ($499) • Gói 6 tháng + máy Ello POS ($749) • Gói 12 tháng + Ello POS ($1,399).`,
      `- Cam kết cốt lõi: Không hợp đồng trói buộc tháng (No Contract), không phí ẩn, xuất Invoice công ty rõ ràng, người dùng thật tại Mỹ lên rải đều an toàn cho Maps, bảo hành Lifetime Non-Drop (rớt bài nào bù miễn phí bài đó).`,
      ``,
      kbPrompt,
      ``,
      `BỐI CẢNH HỆ THỐNG CRM & THỜI GIAN THỰC:`,
      `- Tổng data: ${stats.total} SĐT | Kho mới: ${stats.counts.raw} | Hẹn gọi lại: ${stats.counts.callback} | Warm: ${stats.counts.warm} | Hot: ${stats.counts.hot} | Đã chốt: ${stats.counts.won} ($${stats.wonRevenue})`,
      `- Hôm nay đã gọi: ${stats.callsToday} cuộc | Khách đến hẹn gọi lại hôm nay: ${stats.dueToday}`,
      `- Giờ bên Mỹ lúc này: ${zones.map((z) => `${z.code} ${z.timeStr} (${z.advice})`).join(" | ")}`,
      ``,
      leadSection
    ].join("\n");
  }

  function registerActionPayload(data) {
    const id = "act_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
    actionPayloads.set(id, data);
    return id;
  }

  // ==================== BỘ TRẢ LỜI TỰ NHIÊN TỨC THÌ (VÀO THẲNG VẤN ĐỀ) ====================
  function generateSmartBuiltinReply(userText) {
    const norm = removeTones(userText);
    const lead = getActiveLead();
    const rep = bridge ? bridge.getRepName() : "Leon";
    const stats = computeLiveCrmStats();
    const zones = getUSZonesSnapshot();
    const kb = getKB();

    const ownerCall = lead && lead.ownerName ? lead.ownerName : "anh/chị";
    const ownerEn = lead && lead.ownerName ? lead.ownerName.replace(/^(anh|chi|chị|co|chu|mr\.?|ms\.?)\s+/i, "").trim() : "there";
    const salonCall = lead && lead.salonName ? lead.salonName.replace(/\s*\[MẪU\]/i, "") : "tiệm mình";
    const salonEn = lead && lead.salonName ? lead.salonName.replace(/\s*\[MẪU\]/i, "") : "your salon";
    const areaCall = lead && lead.stateCode ? `khu ${lead.stateCode}` : "khu quanh tiệm";
    const actions = [];

    // 1. Khách bảo "Để suy nghĩ thêm / Để hỏi chồng / hỏi vợ / bàn với gia đình"
    if (/(de suy nghi|suy nghi them|think about|hoi chong|hoi ong xa|hoi vo|ban voi|gia dinh|vong lap|looping|chan chu)/.test(norm)) {
      const script = [
        `1. Hỏi nhẹ xem khách có ưng cái hướng làm không (giọng thoải mái, không cãi lý):`,
        `"Dạ vâng ${ownerCall} cứ bàn thêm với gia đình cho yên tâm. Mà trước đó cho em hỏi thật một câu thôi: riêng cái hướng làm thêm 50 đánh giá 5 sao thật có bảo hành vĩnh viễn để kéo khách Mỹ ở ${areaCall} về ${salonCall} — bản thân ${ownerCall} thấy nó có hợp với tiệm mình lúc này không?"`,
        ``,
        `2. Khi khách đáp "Thì cũng hợp lý..." — Gỡ ngay cảm giác bị chèo kéo:`,
        `"Dạ đó, quan trọng nhất là chỗ đó thôi ${ownerCall}! Đừng nghĩ em nhiệt tình là hối mình mua nha — thật sự một gói $149 bên em không lời lãi bao nhiêu đâu, cái em cần là làm cho ${salonCall} đông khách lên thật để mai mốt ${ownerCall} còn thương mà giới thiệu bạn bè làm Nail cho em nữa."`,
        ``,
        `3. Đưa về gói nhỏ không rủi ro để chốt luôn (hạ giọng trầm nhẹ, nói xong im lặng chờ khách đáp):`,
        `"Mình cứ tính trường hợp xấu nhất đi ${ownerCall}: $149 chỉ bằng đúng 2 bộ móng bột của tiệm thôi, lại không ký hợp đồng ràng buộc tháng nào cả nên đâu có rủi ro gì. Nhưng chỉ cần nó kéo thêm vài khách Mỹ quen mỗi tuần là tiệm lời gấp mấy lần rồi. Hay mình cứ mở hàng thử gói nhỏ $149 này trước luôn hôm nay cho gọn ${ownerCall} ha?"`
      ].join("\n");

      const copyId = registerActionPayload({ type: "copy", text: script });
      actions.push({ id: copyId, label: "📋 Copy lời thoại này", aqua: true });
      if (lead) {
        const invId = registerActionPayload({ type: "open_invoice", leadId: lead.id });
        actions.push({ id: invId, label: "🧾 Mở sẵn Invoice $149" });
      }
      return {
        html: `
          <p>Khách nói vậy thường là còn sợ tốn tiền mà không ra khách chứ chưa hẳn từ chối. Đừng thuyết phục dài dòng, nói nhẹ nhàng đúng 3 nhịp này với <strong>${esc(ownerCall)}</strong>:</p>
          <div class="ai-script-card">${esc(script)}</div>
        `,
        actions
      };
    }

    // 2. Khách bận làm khách / Đang dùng bên khác / Chê đắt / Gặp thợ lễ tân
    if (/(tu choi|che dat|gia cao|ton tien|dang dung|ben khac|ban lam khach|dang ban|khong can|gap tho|le tan|so lua|so tut|nghi ngo)/.test(norm)) {
      let intro = "";
      let scriptText = "";

      if (/(ban|lam khach|dong khach)/.test(norm)) {
        intro = `Khách đang giũa móng cho khách thì đừng cố nói tiếp kẻo họ khó chịu. Chốt hẹn ngắn gọn đúng 1 câu này rồi cúp máy:`;
        scriptText = `"Dạ khách đông là mừng quá rồi ${ownerCall}! Vậy em không làm phiền mình lúc này đâu — để em nhắn tin bảng giá gọn qua số này cho ${ownerCall} xem trước, rồi sáng Thứ 2 tầm 9h30 vắng khách hơn em gọi lại trao đổi đúng 2 phút nha!"`;
      } else if (/(ben khac|dang dung|co cong ty)/.test(norm)) {
        intro = `Đừng chê công ty cũ của họ. Khen họ đầu tư bài bản rồi tách gói $149 của mình thành gói lẻ cộng thêm để họ dễ thử:`;
        scriptText = `"Dạ ${salonCall} mình đầu tư bài bản quá! Thật ra mấy anh chị chủ làm với em cũng đang có bên chạy Web với Facebook sẵn hết rồi, nhưng vẫn lấy thêm gói lẻ 50 Google Reviews 5 sao thật bên em — chỉ có $149 một lần duy nhất, không dính hợp đồng tháng, bảo hành vĩnh viễn không tụt — để kéo điểm sao đè mấy tiệm đối thủ sát bên. ${ownerCall} thử gói nhỏ này để so hiệu quả thực tế xem sao nhé?"`;
      } else if (/(gap tho|chua gap chu|chu khong co|le tan)/.test(norm)) {
        intro = `Khi gặp thợ hoặc lễ tân nghe máy, nói ngắn gọn như đối tác quen đang cần báo tin Google Maps để xin giờ gặp chủ hoặc số/tên chủ:`;
        scriptText = `"Dạ cảm ơn mình nhiều nha! Em là ${rep} gọi từ bên hỗ trợ Google Maps ở Houston, có chút thông tin về thứ hạng tìm kiếm của ${salonCall} ở ${areaCall} cần báo nhanh cho anh/chị chủ. Thường anh/chị chủ hay ghé tiệm tầm mấy giờ sáng để em gọi lại cho tiện, hay cho em xin tên anh/chị chủ để em nhắn tin trước khỏi phiền tiệm lúc đông khách ạ?"`;
      } else {
        intro = `Nhiều chủ tiệm từng mất mấy trăm đô mỗi tháng cho công ty quảng cáo mà không có khách nên rất ngán. Hãy gỡ ngay nỗi sợ hợp đồng và kéo về gói thử $149:`;
        scriptText = `"Dạ em hiểu tâm lý đó của ${ownerCall} lắm — nhiều bên bắt ký hợp đồng $300–$500 mỗi tháng mà không ra khách rất xót tiền! Bởi vậy bên Simple Marketing US tụi em làm thẳng thắn luôn: không hợp đồng ràng buộc tháng, không phí ẩn, đánh giá 5 sao lên tự nhiên và bảo hành vĩnh viễn không tụt.\n\nMình chưa cần làm gói lớn $397 hay $749 đâu, ${ownerCall} cứ thử trước gói nhỏ 50 đánh giá chỉ có $149 (bằng đúng 2 bộ móng bột của tiệm mình thôi). Thấy khách Mỹ gọi hỏi đường đông lên rõ rệt thì lúc đó mình mới tính chuyện đi lâu dài — vậy cho chắc ăn ${ownerCall} ha?"`;
      }

      const copyId = registerActionPayload({ type: "copy", text: scriptText });
      actions.push({ id: copyId, label: "📋 Copy câu trả lời này", aqua: true });
      return {
        html: `
          <p>${esc(intro)}</p>
          <div class="ai-script-card">${esc(scriptText)}</div>
        `,
        actions
      };
    }

    // 3. Hỏi dò nhu cầu khách (trước khi báo giá) & kéo khách nói lan man quay lại
    if (/(hoi do|nhu cau|dat cau hoi|khai thac|sang loc|lan man|lac de|noi nhieu|ban cay but|bat cau)/.test(norm)) {
      if (/(lan man|lac de|noi nhieu)/.test(norm)) {
        const pivot = `"Dạ nghe ${ownerCall} kể tình hình trên ${areaCall} mùa này vậy là em hiểu liền, mấy anh chị chủ tiệm quen của em cũng bảo y chang! À nhân tiện đang nói chuyện khách khứa, hiện khách Mỹ mới tìm tới ${salonCall} chủ yếu là tự chạy ngang thấy hay tìm trên Google Maps là chính ${ownerCall} ha?"`;
        const copyPivot = registerActionPayload({ type: "copy", text: pivot });
        actions.push({ id: copyPivot, label: "📋 Copy câu lái khéo", aqua: true });
        return {
          html: `
            <p>Đừng cắt ngang kẻo mất cảm tình — cứ nghe hết câu, hưởng ứng 1 nhịp thật tình rồi bắc cầu tự nhiên về lại Google Maps bằng câu này:</p>
            <div class="ai-script-card">${esc(pivot)}</div>
          `,
          actions
        };
      }

      const qScript = [
        `• Xin phép hỏi nhanh:`,
        `"Cho em hỏi nhanh ${ownerCall} 2 câu nhỏ thôi để xem hướng bên em có hợp với ${salonCall} không, đỡ mất thời gian của mình nha?"`,
        ``,
        `• Câu 1 — Chạm đúng nỗi lo vắng khách ngày thường:`,
        `"Hiện mấy ngày đầu tuần từ Thứ 2 tới Thứ 4 lượng khách walk-in của ${salonCall} đã kín ghế thợ chưa, hay chủ yếu chỉ đông cuối tuần thôi ${ownerCall}?"`,
        ``,
        `• Câu 2 — Dò xem từng bị mất tiền quảng cáo cũ chưa:`,
        `"Trước giờ tiệm mình có từng làm Website hay đẩy Google Reviews với bên nào chưa, có điểm nào làm ${ownerCall} chưa ưng ý không?"`,
        ``,
        `• Bắc cầu vào gói $149 ngay sau khi khách chia sẻ:`,
        `"Em hiểu rồi! Nghe ${ownerCall} nói vậy thì gói phủ 50 đánh giá 5 sao thật bên em — làm một lần chỉ có $149, bảo hành vĩnh viễn không tụt và không ký hợp đồng tháng — đúng là khớp y chang cái ${salonCall} đang cần luôn!"`
      ].join("\n");

      const copyQ = registerActionPayload({ type: "copy", text: qScript });
      actions.push({ id: copyQ, label: "📋 Copy bộ câu hỏi này", aqua: true });
      return {
        html: `
          <p>Đừng vội xổ bảng giá ngay — hỏi nhẹ đúng 2 câu này để ${esc(ownerCall)} tự nói ra chỗ tiệm đang thiếu khách trước, lát chốt sẽ dễ hơn nhiều:</p>
          <div class="ai-script-card">${esc(qScript)}</div>
        `,
        actions
      };
    }

    // 4. Cách nhấn giọng nói chuyện điện thoại cho dễ mến & dễ chốt
    if (/(giong noi|ngu dieu|nhan giong|tonality|cach noi|5 tu|tu kich hoat|diem 10|ba diem 10)/.test(norm)) {
      const voiceGuide = [
        `1. Câu chào đầu (tươi tỉnh, nhanh gọn như người quen):`,
        `"Hi ${ownerCall}! Em ${rep} bên Simple Marketing US ở Texas gọi thăm mình nè!"`,
        ``,
        `2. Lúc nói lý do gọi (hạ nhỏ giọng lại một chút như đang báo tin riêng có lợi cho tiệm):`,
        `"Em gọi riêng cho mình vì bên em chỉ nhận hỗ trợ tối đa 2 tiệm Nail trong cùng một khu ở ${areaCall} để đẩy lên Top Google Maps thôi..."`,
        ``,
        `3. Lúc khách than vắng khách hoặc khó kiếm thợ (chậm nhịp lại, đồng cảm thật lòng):`,
        `"Dạ em hiểu mà, ngày đầu tuần mà ghế trống thợ ngồi không bấm điện thoại là mình làm chủ xót ruột nhất..."`,
        ``,
        `4. Lúc báo giá & hỏi chốt (nói nhẹ tênh, bình thản, đừng gằn giọng):`,
        `"Làm cái này gọn lắm ${ownerCall}, tụi em lo trọn gói hết, mình không phải đụng tay vô kỹ thuật gì đâu. Khoản đầu tư thử ban đầu chỉ có $149 thôi, không hợp đồng gì cả — mình làm gói nhỏ này trước cho ${salonCall} luôn tuần này ${ownerCall} ha?"`
      ].join("\n");

      const copyV = registerActionPayload({ type: "copy", text: voiceGuide });
      actions.push({ id: copyV, label: "📋 Copy mẫu thoại này", aqua: true });
      return {
        html: `
          <p>Gọi điện thoại khách chỉ nghe được giọng mình nên cứ giữ nhịp nói tự nhiên, có lên có xuống như đang trò chuyện ngoài đời (đặc biệt lúc báo giá <strong>\$149</strong> càng nói nhẹ nhàng, bình thản thì khách càng dễ gật):</p>
          <div class="ai-script-card">${esc(voiceGuide)}</div>
        `,
        actions
      };
    }

    // 5. Kịch bản mở lời cuộc gọi đầu (10 giây đầu tự nhiên)
    if (/(kich ban|cold call|mo loi|10 giay|4 giay|chao hang|bat dau goi|goi sao|tu van khach nay)/.test(norm)) {
      const openScript = [
        `• Chào mở đầu tươi tỉnh & xin 1 phút:`,
        `"Hi ${ownerCall}! Em là ${rep} gọi từ Simple Marketing US bên Houston, Texas nè. Hôm nay ${salonCall} mình đông khách không anh/chị?"`,
        `[Chờ khách đáp 1 nhịp]`,
        `"Dạ, em gọi nhanh vì bên em vừa xem qua Google Maps mấy tiệm Nail ở ${areaCall}, thấy ${salonCall} có vị trí rất đẹp để đẩy lên Top 3 đón khách Mỹ trắng quanh đó. ${ownerCall} có tiện nghe khoảng 1 phút em chia sẻ nhanh hướng này cho tiệm mình không?"`,
        ``,
        `• Hỏi đúng 1 câu chạm nhu cầu & vào thẳng gói mở hàng $149:`,
        `"Hiện mấy ngày đầu tuần Thứ 2 tới Thứ 4 khách walk-in của tiệm mình đã kín ghế chưa, hay chủ yếu đông cuối tuần thôi ạ? ... Dạ đúng rồi, vậy mình thử ngay gói phủ 50 đánh giá 5 sao thật bên em đi — chỉ có $149 một lần duy nhất, bảo hành vĩnh viễn không tụt và không ký hợp đồng tháng nào hết. Để em gửi bảng chi tiết qua SMS/Email cho ${ownerCall} xem rồi mình làm luôn tuần này cho tiệm nha?"`
      ].join("\n");

      const copyId = registerActionPayload({ type: "copy", text: openScript });
      actions.push({ id: copyId, label: "📋 Copy lời mở đầu", aqua: true });
      if (lead) {
        const openId = registerActionPayload({ type: "open_drawer", leadId: lead.id });
        actions.push({ id: openId, label: "📞 Mở bảng gọi khách này" });
      }
      return {
        html: `
          <p>Đây là lời mở đầu gọn, tự nhiên nhất để gọi cho <strong>${esc(salonCall)}</strong> mà không bị giống tổng đài quảng cáo:</p>
          <div class="ai-script-card">${esc(openScript)}</div>
        `,
        actions
      };
    }

    // 6. Soạn Email gửi chủ tiệm Mỹ
    if (/(email|viet mail|soan mail|gui mail|thu chao|invoice mail)/.test(norm)) {
      const is749 = /749|6 thang|pos/.test(norm);
      const is397 = /397|3 thang/.test(norm);
      const pkgName = is749
        ? "6-Month Nail Salon Growth + Ello POS Package ($749)"
        : (is397 ? "3-Month Nail Salon Growth Package ($397)" : "50 Authentic 5-Star Google Reviews Package ($149)");
      const priceStr = is749 ? "$749" : (is397 ? "$397" : "$149");
      const subject = `${salonEn !== "your salon" ? salonEn + " — " : ""}Google Maps Growth Details (No Contract) | Simple Marketing US`;
      const emailBodyPlain = [
        `Hi ${ownerEn},`,
        ``,
        `Thanks for taking a moment to chat with me today about ${salonEn}! As promised, here is a quick summary of our ${pkgName}:`,
        ``,
        `• Move ${salonEn} higher on Google Maps to bring in more local walk-in clients`,
        `• 100% Authentic 5-Star Google Reviews with our Lifetime Non-Drop Warranty`,
        `• We handle everything step-by-step — super easy to get started`,
        `• One-time rate of only ${priceStr} USD (No monthly contract, no hidden fees, no cancellation fees)`,
        ``,
        `Just reply to this email or call/text me at 713-972-6667 whenever you're ready, and we'll get started right away for your salon!`,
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
      actions.push({ id: copyId, label: "📋 Copy Email" });

      return {
        html: `
          <p>Mẫu Email tiếng Anh gọn, lịch sự, gửi đi được ngay cho <strong>${esc(salonCall)}</strong> (gói <strong>${esc(priceStr)}</strong>):</p>
          <div class="ai-script-card"><strong>Subject:</strong> ${esc(subject)}\n\n${esc(emailBodyPlain)}</div>
        `,
        actions
      };
    }

    // 7. Soạn SMS / Tin nhắn ngắn gửi sau cuộc gọi
    if (/(sms|zalo|tin nhan|nhan tin|text|imessage|bang gia)/.test(norm)) {
      const smsVi = `Chào ${ownerCall}, em là ${rep} bên Simple Marketing US vừa gọi cho mình ở ${salonCall} nè! Em gửi nhanh mấy gói đẩy Top Google Maps (KHÔNG hợp đồng tháng, làm 1 lần gọn lẹ) để mình dễ xem nha:\n- 50 Google Reviews 5 sao thật (Bảo hành vĩnh viễn không tụt): $149\n- 100 Google Reviews 5 sao: $279\n- Gói chăm sóc tổng thể 3 tháng: $397 (6 tháng tặng máy Ello POS: $749)\nRảnh tay ${ownerCall} nhắn lại em tư vấn thêm cho tiệm nha! (713-972-6667)`;
      const smsEn = `Hi ${ownerEn}! This is ${rep} from Simple Marketing US following up for ${salonEn}. Here are our no-contract Google Maps specials:\n• 50 Authentic 5-Star Google Reviews (Lifetime Warranty): $149\n• 3-Month Salon Growth Package: $397\n• 6-Month Growth + Free Ello POS: $749\nText me back anytime when you have a free minute!`;

      const copyViId = registerActionPayload({ type: "copy", text: smsVi });
      const copyEnId = registerActionPayload({ type: "copy", text: smsEn });
      actions.push({ id: copyViId, label: "📋 Copy SMS Tiếng Việt", aqua: true });
      actions.push({ id: copyEnId, label: "📋 Copy SMS Tiếng Anh" });
      if (lead) {
        const noteId = registerActionPayload({ type: "save_note", leadId: lead.id, note: "💬 Đã nhắn SMS bảng giá ($149 / $397 / $749)." });
        actions.push({ id: noteId, label: "📝 Lưu vào Ghi chú khách" });
      }

      return {
        html: `
          <p>Gửi luôn 1 trong 2 tin nhắn ngắn này qua SMS / iMessage cho <strong>${esc(salonCall)}</strong> ngay lúc khách vừa nghe máy xong:</p>
          <p><strong>🇻🇳 Bản tiếng Việt gần gũi:</strong></p>
          <div class="ai-script-card">${esc(smsVi)}</div>
          <p><strong>🇺🇸 Bản tiếng Anh ngắn gọn:</strong></p>
          <div class="ai-script-card">${esc(smsEn)}</div>
        `,
        actions
      };
    }

    // 8. Xem giờ bên Mỹ lúc này bang nào dễ bắt máy nhất
    if (/(gio vang|gio my|mui gio|bang nao|goi luc nay|mo cua)/.test(norm)) {
      const goldenZones = zones.filter((z) => z.status === "golden");
      const rowsHtml = zones.map((z) => `<li><strong>${esc(z.code)} (${esc(z.timeStr)})</strong> — ${esc(z.name)}: ${esc(z.advice)}</li>`).join("");
      const recText = goldenZones.length > 0
        ? `👉 <strong>Gọi ngay lúc này:</strong> Lọc ưu tiên các bang thuộc <strong>${goldenZones.map((g) => g.code).join(" & ")}</strong> ở thanh Bộ lọc Múi giờ phía trên bảng khách hàng!`
        : `👉 Bên Mỹ lúc này đa số đang bận khách hoặc ngoài giờ mở cửa — tranh thủ gửi Email báo giá, chuẩn bị ảnh Poster và rà lại danh sách khách hẹn gọi lại nhé!`;

      const dueActId = registerActionPayload({ type: "jump_due" });
      actions.push({ id: dueActId, label: `⏰ Khách hẹn hôm nay (${stats.dueToday})`, aqua: true });

      return {
        html: `
          <p>Giờ thực tế tại các vùng nước Mỹ ngay lúc này:</p>
          <ul>${rowsHtml}</ul>
          <p>${recText}</p>
        `,
        actions
      };
    }

    // 9. Xem số liệu hôm nay / Mục tiêu cuộc gọi / Đội Sale Leon & Sully
    if (/(bao cao|hieu suat|thong ke|so lieu|hom nay|doanh thu|leon|sully|doi sale|kpi|muc tieu|pheu|a lot|bao nhieu cuoc)/.test(norm)) {
      const avgDeal = stats.counts.won > 0 && stats.wonRevenue > 0 ? Math.round(stats.wonRevenue / stats.counts.won) : 297;
      const targetDealsWeek = Math.max(4, Math.ceil(2000 / avgDeal));
      const targetCallsDay = Math.ceil((targetDealsWeek * 9 * 2.5) / 5);

      const repLines = Object.keys(stats.byRep).map((r) => {
        const d = stats.byRep[r];
        return `<li><strong>${esc(r)}</strong>: Đang giữ <strong>${d.total}</strong> khách • <strong>${d.hotWarm}</strong> khách tiềm năng • <strong>${d.due}</strong> khách đến hẹn hôm nay • Đã chốt <strong>${d.won}</strong> đơn</li>`;
      }).join("") || `<li>Chưa chia khách riêng — bấm nút <strong>👥 Đội Sale</strong> trên đầu trang để chia nhanh SĐT cho Leon &amp; Sully.</li>`;

      const hotAct = registerActionPayload({ type: "jump_tab", tab: "hot" });
      const followAct = registerActionPayload({ type: "jump_tab", tab: "follow" });
      actions.push({ id: hotAct, label: `🔥 Mở Hot Leads (${stats.counts.hot})`, aqua: true });
      actions.push({ id: followAct, label: "🎯 Mở Góc Sale Follow" });

      return {
        html: `
          <p>Tình hình gọi hàng thực tế trên CRM lúc này:</p>
          <ul>
            <li>📞 <strong>Hôm nay đã gọi:</strong> <strong>${stats.callsToday}</strong> cuộc (Để đều đặn chốt ~${targetDealsWeek} đơn/tuần đạt mốc \$2,000, mỗi ngày chỉ cần giữ nhịp bấm khoảng <strong>${targetCallsDay} cuộc gọi</strong>).</li>
            <li>⏰ <strong>Khách cần gọi lại hôm nay:</strong> <strong>${stats.dueToday}</strong> khách</li>
            <li>🔥 <strong>Đang chăm:</strong> <strong>${stats.counts.hot}</strong> Rất tiềm năng (Hot) • <strong>${stats.counts.warm}</strong> Tiềm năng vừa (Warm) • <strong>${stats.counts.callback}</strong> Gọi lại sau</li>
            <li>🎉 <strong>Đã chốt thành công:</strong> <strong>${stats.counts.won}</strong> đơn — Doanh thu: <strong>$${stats.wonRevenue.toLocaleString("en-US")}</strong> (Tỷ lệ chốt: <strong>${stats.convRate}%</strong>)</li>
          </ul>
          <p><strong>Theo nhân viên phụ trách:</strong></p>
          <ul>${repLines}</ul>
        `,
        actions
      };
    }

    // 10. Bảng giá các gói dịch vụ Simple Marketing US
    if (/(gia|goi dich vu|package|pos|ello|review|website|seo|149|279|397|499|749|1399)/.test(norm)) {
      const pkgList = PACKAGES.map((p) => `<li><strong>$${p.price.toLocaleString("en-US")}</strong> — <strong>${esc(p.name)}</strong>: ${esc(p.short)}</li>`).join("");
      const invAct = registerActionPayload({ type: "open_invoice", leadId: lead ? lead.id : null });
      actions.push({ id: invAct, label: "🧾 Mở Tạo Invoice Báo Giá", aqua: true });
      return {
        html: `
          <p>Bảng giá các gói bên mình đang bán tốt nhất cho tiệm Nail Mỹ (tất cả đều <strong>không hợp đồng ràng buộc, không phí ẩn</strong>):</p>
          <ul>${pkgList}</ul>
        `,
        actions
      };
    }

    // 11. Hướng dẫn thao tác nhanh trên CRM
    if (/(huong dan|cach dung|su dung|tinh nang|invoice|hostinger|kho anh|poster|qr|dong bo|import|export|tai lieu|pdf|word)/.test(norm)) {
      const kbAct = registerActionPayload({ type: "open_kb" });
      const invAct = registerActionPayload({ type: "open_invoice", leadId: lead ? lead.id : null });
      actions.push({ id: kbAct, label: "📚 Mở Kho Tài Liệu AI (PDF/Word/Ảnh)", aqua: true });
      actions.push({ id: invAct, label: "🧾 Mở Tạo Invoice" });

      return {
        html: `
          <p>Cách dùng nhanh các mục trên Simple CRM:</p>
          <ul>
            <li><strong>📚 Nạp tài liệu dạy thêm cho AI:</strong> Bấm nút <strong>📚 Tài liệu Sale</strong> ngay trên thanh chat này → chọn <strong>➕ Nạp tài liệu</strong> → thả file <strong>PDF, Word (.docx/.doc) hoặc Ảnh chụp</strong> vào là AI tự đọc chữ và nhớ luôn.</li>
            <li><strong>💎 Kết nối Gemini AI Ultra:</strong> Bấm biểu tượng <strong>⚙️</strong> góc trên khung chat để dán mã kết nối từ tài khoản Google AI của bạn.</li>
            <li><strong>🧾 Xuất Invoice &amp; Gửi Mail Công Ty:</strong> Bấm <strong>🧾 Tạo Invoice</strong> → chọn khách → bấm <strong>✉️ Viết &amp; Gửi Email Khách</strong> (hỗ trợ bấm <code>Ctrl + V</code> dán ảnh mã QR thanh toán thẳng vào thư).</li>
            <li><strong>🖼️ Kho Ảnh:</strong> Lưu Poster theo từng thư mục để copy 1 chạm gửi SMS/Zalo hoặc đính kèm vào Email.</li>
          </ul>
        `,
        actions
      };
    }

    // 12. Khi đang ghim 1 khách hàng cụ thể — gợi ý ngắn gọn bước đi sát nhất
    if (lead) {
      const nextStep = {
        raw: "Khách này chưa gọi lần nào. Cứ gọi mở lời gọn 45 giây hỏi thăm lượng khách đầu tuần Thứ 2–Thứ 4 rồi xin gửi tin nhắn gói thử 50 đánh giá ($149).",
        callback: "Khách đang hẹn gọi lại. Nhấc máy nhắc nhẹ cuộc nói chuyện hôm trước xem anh/chị đã kịp ngó qua tin nhắn bảng giá $149 chưa.",
        low: "Khách chưa cần gấp. Gửi nhẹ 1 tấm ảnh kết quả tiệm mẫu từ Kho Ảnh qua SMS/Email để giữ liên lạc, đừng giục mua.",
        warm: "Khách đã ưng ý tưởng rồi! Gửi Email báo giá gói $149 / $397 từ hộp thư công ty rồi gọi lại gỡ nốt tâm lý sợ hợp đồng là chốt được.",
        hot: "🔥 Khách đang rất kết! Xuất sẵn Invoice PDF gửi qua Mail Hostinger kèm mã QR thanh toán để dứt điểm đơn hôm nay luôn.",
        won: "🎉 Khách đã mua hàng! Nhớ hỏi thăm hiệu quả và nhờ anh/chị giới thiệu thêm bạn bè mở tiệm Nail ở khu khác hoặc nâng cấp gói 6 tháng có máy Ello POS.",
        lost: "Khách này đã đưa vào mục Lưu trữ / Từ chối."
      }[lead.status] || "Hãy gọi hỏi nhanh tình hình Google Maps hiện tại của tiệm.";

      const openId = registerActionPayload({ type: "open_drawer", leadId: lead.id });
      const loopAskId = registerActionPayload({
        type: "ask_ai",
        prompt: "Khách này đang bảo để suy nghĩ thêm, cho mình lời thoại tự nhiên để chốt nhẹ gói $149"
      });
      actions.push({ id: openId, label: "📞 Mở bảng gọi khách này", aqua: true });
      actions.push({ id: loopAskId, label: "🔄 Cách chốt khi khách bảo 'Để suy nghĩ'" });

      return {
        html: `
          <p>Đang xem <strong>${esc(salonCall)}</strong> (${esc(lead._formattedPhone)} • ${esc(lead.stateCode || "US")} • Đã gọi ${lead.callCount || 0} lần):</p>
          <p>👉 <strong>Bước nên làm ngay:</strong> ${esc(nextStep)}</p>
          <p>Cần mình viết luôn lời mở đầu, tin nhắn SMS, Email hay cách trả lời câu từ chối nào của <strong>${esc(ownerCall)}</strong> thì nhắn thẳng vào dưới nhé!</p>
        `,
        actions
      };
    }

    const kbOpenAct = registerActionPayload({ type: "open_kb" });
    const dueId = registerActionPayload({ type: "jump_due" });
    actions.push({ id: kbOpenAct, label: "📚 Nạp thêm PDF / Word / Ảnh cho AI", aqua: true });
    actions.push({ id: dueId, label: `⏰ Khách hẹn hôm nay (${stats.dueToday})` });

    return {
      html: `
        <p>Chào <strong>${esc(rep)}</strong>! Cần xử lý ca khách nào bạn cứ nhắn tự nhiên như nói chuyện hàng ngày nhé — ví dụ:</p>
        <ul>
          <li><em>"Khách bảo đang bận làm khách hoặc để hỏi ông xã thì nói sao?"</em></li>
          <li><em>"Viết giúp tin nhắn SMS hoặc Email tiếng Anh gửi gói \$149 cho tiệm này"</em></li>
          <li><em>"Giờ này bên Mỹ gọi bang nào chủ tiệm dễ bắt máy nhất?"</em></li>
        </ul>
        <p>💡 Muốn dạy thêm giáo trình hay kịch bản riêng cho mình, bấm <strong>"📚 Tài liệu Sale"</strong> ở trên để tải trực tiếp file <strong>PDF, Word hoặc Ảnh</strong> lên nhé!</p>
      `,
      actions
    };
  }

  function stripHtmlToPlain(html) {
    const tmp = document.createElement("div");
    tmp.innerHTML = html || "";
    return (tmp.textContent || tmp.innerText || "").replace(/\s+\n/g, "\n").trim();
  }

  function formatInlineMd(escapedLine) {
    return escapedLine
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^\*])\*([^\*\n]+)\*/g, "$1<em>$2</em>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");
  }

  function formatCloudReplyToHtml(rawText) {
    const safe = esc(rawText || "").trim();
    if (!safe) return "<p>(Không có phản hồi)</p>";
    const lines = safe.split(/\r?\n/);
    const out = [];
    let listType = null;
    let paraLines = [];

    const flushPara = () => {
      if (paraLines.length > 0) {
        out.push(`<p>${paraLines.map(formatInlineMd).join("<br/>")}</p>`);
        paraLines = [];
      }
    };
    const flushList = () => {
      if (listType) {
        out.push(`</${listType}>`);
        listType = null;
      }
    };

    for (const rawLn of lines) {
      const ln = rawLn.trim();
      if (!ln) {
        flushPara();
        flushList();
        continue;
      }
      const hMatch = ln.match(/^#{1,4}\s+(.+)$/);
      if (hMatch) {
        flushPara();
        flushList();
        out.push(`<p><strong>${formatInlineMd(hMatch[1])}</strong></p>`);
        continue;
      }
      const ulMatch = ln.match(/^[\*\-•]\s+(.+)$/);
      if (ulMatch) {
        flushPara();
        if (listType !== "ul") {
          flushList();
          listType = "ul";
          out.push("<ul>");
        }
        out.push(`<li>${formatInlineMd(ulMatch[1])}</li>`);
        continue;
      }
      const olMatch = ln.match(/^\d+[\.\)]\s+(.+)$/);
      if (olMatch) {
        flushPara();
        if (listType !== "ol") {
          flushList();
          listType = "ol";
          out.push("<ol>");
        }
        out.push(`<li>${formatInlineMd(olMatch[1])}</li>`);
        continue;
      }
      flushList();
      paraLines.push(ln);
    }
    flushPara();
    flushList();
    return out.join("");
  }

  function buildNormalizedConversationMessages(priorHistory, currentUserText) {
    const cleaned = [];
    for (const m of priorHistory) {
      if (m.isWelcome) continue;
      if (m.role !== "user" && m.role !== "assistant") continue;
      const content = (m.rawText || "").trim();
      if (!content) continue;
      if (cleaned.length === 0 && m.role === "assistant") continue;
      const prev = cleaned[cleaned.length - 1];
      if (prev && prev.role === m.role) {
        prev.content += "\n\n" + content;
      } else {
        cleaned.push({ role: m.role, content });
      }
    }
    const trimmed = cleaned.slice(-8);
    while (trimmed.length > 0 && trimmed[0].role === "assistant") {
      trimmed.shift();
    }
    const last = trimmed[trimmed.length - 1];
    if (last && last.role === "user") {
      last.content += "\n\n" + currentUserText;
    } else {
      trimmed.push({ role: "user", content: currentUserText });
    }
    return trimmed;
  }

  async function callCloudAiIfConfigured(userText, priorHistory) {
    const pref = localStorage.getItem(LS_AI_PROVIDER) || serverAiInfo.serverProvider || "gemini_ultra";
    if (pref === "builtin") return null;

    const localKey = (localStorage.getItem(LS_AI_LOCAL_KEY) || "").trim();
    const systemPrompt = buildSystemPromptForCloud(userText);
    const recentMsgs = buildNormalizedConversationMessages(priorHistory || [], userText);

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
            if (data.modelUsed) serverAiInfo.activeModel = data.modelUsed;
            return { text: data.reply, model: data.modelUsed || "Gemini AI" };
          }
        }
      } catch (e) {}
    }

    if (!localKey) return null;
    const useGemini = pref !== "openai" && (pref.startsWith("gemini") || isLikelyGeminiKey(localKey));

    if (useGemini) {
      const contents = recentMsgs.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }]
      }));
      const cascade = pref === "gemini_flash"
        ? ["gemini-3.5-flash-lite", "gemini-3-flash-preview", "gemini-3.1-flash-lite", "gemini-2.5-flash"]
        : ["gemini-3-flash-preview", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-2.5-pro", "gemini-2.5-flash"];

      for (const modelName of cascade) {
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(localKey)}`;
          const res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents,
              generationConfig: { temperature: 0.7, maxOutputTokens: 4096 }
            })
          });
          if (res.ok) {
            const data = await res.json();
            const parts = (data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
            let txt = parts.filter((p) => !p.thought).map((p) => p.text || "").join("").trim();
            if (!txt) txt = parts.map((p) => p.text || "").join("").trim();
            if (txt) {
              serverAiInfo.activeModel = modelName;
              return { text: txt, model: modelName };
            }
          }
        } catch (e) {}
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
          temperature: 0.7,
          messages: [{ role: "system", content: systemPrompt }, ...recentMsgs]
        })
      });
      if (res.ok) {
        const data = await res.json();
        const txt = data && data.choices && data.choices[0] && data.choices[0].message
          ? data.choices[0].message.content
          : "";
        if (txt) return { text: txt, model };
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
        time: m.time,
        engineLabel: m.engineLabel || "",
        isWelcome: Boolean(m.isWelcome)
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
        isWelcome: true,
        engineLabel: "Gemini AI",
        time: nowTimeLabel(),
        rawText: "",
        html: `
          <p>Chào <strong>${esc(rep)}</strong> 👋! Đang vướng ca khách nào hay cần tư vấn hướng chốt, soạn nhanh câu trả lời, SMS, Email cho chủ tiệm thì cứ hỏi thẳng mình nhé.</p>
          <p>Mình sẽ kết hợp trực tiếp <strong>tài liệu bạn đã nạp</strong> cùng trí tuệ <strong>Gemini AI</strong> để suy luận theo đúng tình huống thực tế của từng khách!</p>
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
      const botTag = m.engineLabel ? `Trợ lý Sale (${m.engineLabel})` : "Trợ lý Sale";
      return `
        <div class="ai-msg ${isUser ? "ai-msg-user" : "ai-msg-bot"}">
          <div class="ai-msg-avatar">${isUser ? "👤" : "🤖"}</div>
          <div>
            <div class="ai-msg-bubble">
              ${m.html}
              ${actHtml}
            </div>
            <div class="ai-msg-meta">${isUser ? "Bạn" : esc(botTag)} • ${esc(m.time || "")}</div>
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

    const priorSnapshot = chatHistory.slice();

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
    let engineLabel = "Nội bộ";

    try {
      const cloudRes = await callCloudAiIfConfigured(text, priorSnapshot);
      if (cloudRes && cloudRes.text) {
        botRaw = cloudRes.text;
        botHtml = formatCloudReplyToHtml(cloudRes.text);
        engineLabel = cloudRes.model ? `💎 ${cloudRes.model}` : "💎 Gemini AI";
        const copyId = registerActionPayload({ type: "copy", text: cloudRes.text });
        botActions.push({ id: copyId, label: "📋 Copy nội dung", aqua: true });
        const lead = getActiveLead();
        if (lead && /(subject:|dear |hi |best regards|simple marketing us)/i.test(cloudRes.text)) {
          const mailId = registerActionPayload({
            type: "open_mail",
            leadId: lead.id,
            subject: `Google Maps Growth Details for ${lead.salonName || "Your Salon"} — Simple Marketing US`,
            bodyText: cloudRes.text
          });
          botActions.push({ id: mailId, label: "✉️ Đưa vào Mail Hostinger" });
        }
      } else {
        await new Promise((r) => setTimeout(r, 160));
        const built = generateSmartBuiltinReply(text);
        botHtml = built.html;
        botRaw = stripHtmlToPlain(built.html);
        botActions = built.actions || [];
        engineLabel = "Chế độ ngoại tuyến";
      }
    } catch (err) {
      const built = generateSmartBuiltinReply(text);
      botHtml = built.html;
      botRaw = stripHtmlToPlain(built.html);
      botActions = built.actions || [];
      engineLabel = "Chế độ ngoại tuyến";
    }

    if (typingEl && typingEl.parentNode) typingEl.parentNode.removeChild(typingEl);

    chatHistory.push({
      role: "assistant",
      time: nowTimeLabel(),
      rawText: botRaw,
      html: botHtml,
      actions: botActions,
      engineLabel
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
          bridge.toast("📋 Đã copy nội dung vào Clipboard!");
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

  function resetAddKbForm() {
    pendingUploadMeta = { fileType: "text", fileName: "", thumbDataUrl: "" };
    if (dom.aiKbTitleInput) dom.aiKbTitleInput.value = "";
    if (dom.aiKbContentInput) dom.aiKbContentInput.value = "";
    if (dom.aiKbFileInput) dom.aiKbFileInput.value = "";
    setKbParseStatus("", false);
    renderKbPreviewThumb("", "");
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

  function openSettingsDrawer() {
    if (!dom.aiSettingsBox) return;
    const nextHidden = !dom.aiSettingsBox.hidden;
    dom.aiSettingsBox.hidden = nextHidden;
    if (!nextHidden) {
      if (dom.aiKnowledgeBox) dom.aiKnowledgeBox.hidden = true;
      if (dom.aiLeadPickerBox) dom.aiLeadPickerBox.hidden = true;
      const savedProv = localStorage.getItem(LS_AI_PROVIDER) || serverAiInfo.serverProvider || "gemini_ultra";
      if (dom.aiProviderSelect) {
        dom.aiProviderSelect.value = ["gemini_ultra", "gemini_flash", "openai", "builtin"].includes(savedProv)
          ? savedProv
          : "gemini_ultra";
      }
      if (dom.aiApiKeyInput) {
        dom.aiApiKeyInput.value = "";
        const localKey = (localStorage.getItem(LS_AI_LOCAL_KEY) || "").trim();
        if (serverAiInfo.hasServerKey) {
          dom.aiApiKeyInput.placeholder = `✅ Đã lưu mã trên máy chủ (${serverAiInfo.maskedKey || "Gemini Key"}) — Dán mã mới nếu muốn đổi`;
        } else if (localKey) {
          dom.aiApiKeyInput.placeholder = `✅ Đã lưu mã trên trình duyệt (${localKey.slice(0, 4)}...${localKey.slice(-4)})`;
        } else {
          dom.aiApiKeyInput.placeholder = "Dán mã AIza... từ tài khoản Google Gemini AI Ultra của bạn vào đây...";
        }
      }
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
          autoPrompt: "Xem nhanh khách này giúp mình và gợi ý câu nói tự nhiên để gọi chốt bước tiếp theo"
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
        if (bridge) bridge.toast("✨ Đã làm mới khung chat");
      });
    }

    // Mở cài đặt kết nối Gemini AI Ultra
    if (dom.btnToggleAiSettings) dom.btnToggleAiSettings.addEventListener("click", openSettingsDrawer);
    if (dom.aiEngineStatusPill) {
      dom.aiEngineStatusPill.style.cursor = "pointer";
      dom.aiEngineStatusPill.addEventListener("click", openSettingsDrawer);
    }
    if (dom.btnOpenAiStudioKey) {
      dom.btnOpenAiStudioKey.addEventListener("click", () => {
        window.open("https://aistudio.google.com/apikey", "_blank", "noopener,noreferrer");
        if (dom.aiApiKeyInput) setTimeout(() => dom.aiApiKeyInput.focus(), 120);
      });
    }

    // Kho Tài Liệu Kỹ Năng Sale (PDF, Word, Ảnh, Ctrl+V, Kéo thả)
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
        resetAddKbForm();
        if (dom.aiAddKbForm) dom.aiAddKbForm.hidden = true;
      });
    }
    if (dom.aiKbFileInput) {
      dom.aiKbFileInput.addEventListener("change", (e) => {
        if (e.target.files && e.target.files.length > 0) {
          handleTrainingFiles(e.target.files);
        }
      });
    }
    if (dom.aiKbDropzone) {
      dom.aiKbDropzone.addEventListener("click", (e) => {
        if (e.target.closest("input")) return;
        if (dom.aiKbFileInput) dom.aiKbFileInput.click();
      });
      dom.aiKbDropzone.addEventListener("dragover", (e) => {
        e.preventDefault();
        dom.aiKbDropzone.classList.add("is-dragover");
      });
      dom.aiKbDropzone.addEventListener("dragleave", () => {
        dom.aiKbDropzone.classList.remove("is-dragover");
      });
      dom.aiKbDropzone.addEventListener("drop", (e) => {
        e.preventDefault();
        dom.aiKbDropzone.classList.remove("is-dragover");
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          handleTrainingFiles(e.dataTransfer.files);
        }
      });
    }
    // Hỗ trợ bấm Ctrl + V dán trực tiếp ảnh chụp màn hình vào form nạp tài liệu AI
    document.addEventListener("paste", (e) => {
      if (!isOpen() || !dom.aiKnowledgeBox || dom.aiKnowledgeBox.hidden || !dom.aiAddKbForm || dom.aiAddKbForm.hidden) {
        return;
      }
      const items = (e.clipboardData && e.clipboardData.items) ? Array.from(e.clipboardData.items) : [];
      const imgFiles = [];
      for (const it of items) {
        if (it.kind === "file" && it.type.startsWith("image/")) {
          const f = it.getAsFile();
          if (f) imgFiles.push(new File([f], `anh-dan-${Date.now()}.png`, { type: f.type }));
        }
      }
      if (imgFiles.length > 0) {
        e.preventDefault();
        handleTrainingFiles(imgFiles);
      }
    });

    if (dom.btnSaveCustomKb) {
      dom.btnSaveCustomKb.addEventListener("click", () => {
        const kb = getKB();
        if (!kb) return;
        const title = (dom.aiKbTitleInput ? dom.aiKbTitleInput.value : "").trim();
        const content = (dom.aiKbContentInput ? dom.aiKbContentInput.value : "").trim();
        if (!title || !content) {
          if (bridge) bridge.toast("⚠️ Vui lòng chọn file (PDF/Word/Ảnh) hoặc nhập Tên & Nội dung tài liệu!");
          return;
        }
        kb.addCustomDoc({
          title,
          content,
          fileType: pendingUploadMeta.fileType,
          fileName: pendingUploadMeta.fileName,
          thumbDataUrl: pendingUploadMeta.thumbDataUrl
        });
        resetAddKbForm();
        if (dom.aiAddKbForm) dom.aiAddKbForm.hidden = true;
        renderKnowledgeDrawer();
        if (bridge) bridge.toast(`📚 Đã nạp tài liệu "${title}" cho AI học xong!`);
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
            handleUserSend(found.promptAsk || `Áp dụng tài liệu "${found.title}" cho khách hàng này`);
          }
          return;
        }
        const delBtn = e.target.closest("[data-del-kb]");
        if (delBtn) {
          const kb = getKB();
          if (!kb) return;
          kb.deleteCustomDoc(delBtn.dataset.delKb);
          renderKnowledgeDrawer();
          if (bridge) bridge.toast("🗑️ Đã xóa tài liệu khỏi bộ nhớ AI");
        }
      });
    }

    if (dom.btnSaveAiSettings) {
      dom.btnSaveAiSettings.addEventListener("click", async () => {
        const prov = (dom.aiProviderSelect ? dom.aiProviderSelect.value : "") || "gemini_ultra";
        const keyVal = (dom.aiApiKeyInput ? dom.aiApiKeyInput.value : "").trim();
        const origBtnText = dom.btnSaveAiSettings.textContent;
        dom.btnSaveAiSettings.disabled = true;
        dom.btnSaveAiSettings.textContent = "⏳ Đang kiểm tra kết nối...";

        localStorage.setItem(LS_AI_PROVIDER, prov);
        if (keyVal) localStorage.setItem(LS_AI_LOCAL_KEY, keyVal);

        let verifiedModel = "";
        let verifyFailedMsg = "";

        if (serverAiInfo.cfgUrl) {
          try {
            const res = await fetch(serverAiInfo.cfgUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ provider: prov, apiKey: keyVal, verify: true })
            });
            if (res.ok) {
              const d = await res.json();
              if (d && d.ok) {
                serverAiInfo.hasServerKey = Boolean(d.hasServerKey);
                serverAiInfo.serverProvider = prov;
                serverAiInfo.maskedKey = d.maskedKey || "";
                if (d.verified && d.bestModel) verifiedModel = d.bestModel;
                if (keyVal && !d.verified && d.verifyError) verifyFailedMsg = d.verifyError;
              }
            }
          } catch (e) {}
        }

        // Kiểm tra trực tiếp từ trình duyệt nếu chạy trên GitHub Pages tĩnh
        const effectiveKey = keyVal || (localStorage.getItem(LS_AI_LOCAL_KEY) || "").trim();
        if (!verifiedModel && isLikelyGeminiKey(effectiveKey) && prov !== "builtin" && prov !== "openai") {
          try {
            const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&key=${encodeURIComponent(effectiveKey)}`);
            if (r.ok) {
              const d = await r.json();
              const names = (d.models || []).map((m) => m.name || "");
              verifiedModel = names.includes("models/gemini-3-flash-preview")
                ? "gemini-3-flash-preview"
                : "gemini-3.5-flash-lite";
              verifyFailedMsg = "";
            } else {
              verifyFailedMsg = "Mã kết nối chưa hợp lệ";
            }
          } catch (e) {}
        }

        dom.btnSaveAiSettings.disabled = false;
        dom.btnSaveAiSettings.textContent = origBtnText;
        refreshEngineStatusPill();

        if (dom.aiVerifyBadge) {
          if (verifyFailedMsg) {
            dom.aiVerifyBadge.hidden = false;
            dom.aiVerifyBadge.className = "ai-verify-badge is-warn";
            dom.aiVerifyBadge.textContent = `⚠️ Không xác thực được mã vừa nhập — vui lòng kiểm tra lại mã AIza... từ Google AI Studio.`;
            return;
          }
          if (verifiedModel || serverAiInfo.hasServerKey) {
            dom.aiVerifyBadge.hidden = false;
            dom.aiVerifyBadge.className = "ai-verify-badge is-ok";
            dom.aiVerifyBadge.textContent = `✅ Đã kết nối trực tiếp tài khoản Gemini (${verifiedModel || "Gemini 2.5 Pro / Ultra"})!`;
          }
        }

        setTimeout(() => {
          if (dom.aiSettingsBox) dom.aiSettingsBox.hidden = true;
        }, 650);
        if (bridge) {
          bridge.toast(verifiedModel
            ? `💎 Đã kết nối thành công ${verifiedModel} từ tài khoản Google của bạn!`
            : "✅ Đã lưu chế độ trí tuệ AI Support!");
        }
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
          bridge.toast(`🎯 Đang hỗ trợ khách: ${lead.salonName || lead._formattedPhone}`);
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
    const runBackendSync = () => {
      detectAiServerBackend();
      const kb = getKB();
      if (kb && typeof kb.syncWithServer === "function") {
        kb.syncWithServer().then((synced) => {
          if (synced) {
            updateKnowledgeBadge();
            if (dom.aiKnowledgeBox && !dom.aiKnowledgeBox.hidden) renderKnowledgeDrawer();
          }
        });
      }
    };
    runBackendSync();
    window.addEventListener("simplecrm:backend-ready", runBackendSync);
  }

  function buildOfflineTailoredNba(lead) {
    const rep = bridge ? bridge.getRepName() : "Leon";
    const ownerCall = lead && lead.ownerName ? lead.ownerName : "anh/chị";
    const ownerEn = lead && lead.ownerName ? lead.ownerName.replace(/^(anh|chi|chị|co|cô|chu|chú|mr\.?|ms\.?|mrs\.?)\s+/i, "").trim() || "there" : "there";
    const salonCall = lead && lead.salonName ? lead.salonName.replace(/\s*\[MẪU\]/i, "").trim() : "tiệm Nail của mình";
    const salonEn = lead && lead.salonName ? lead.salonName.replace(/\s*\[MẪU\]/i, "").trim() : "your salon";
    const stCode = (lead && lead.stateCode) || "US";
    const tags = Array.isArray(lead && lead.tags) ? lead.tags : [];
    const logs = Array.isArray(lead && lead.callLogs) ? lead.callLogs : [];
    const combinedHistory = removeTones(tags.join(" ") + " " + logs.map((g) => g.note || "").join(" "));
    const callCount = Number(lead && lead.callCount) || logs.length || 0;
    const lastLogNote = logs[0] && logs[0].note ? logs[0].note : "";

    let analysis = "";
    let openingScript = "";
    let smsText = "";

    if (/(ben khac|dang dung|cong ty cu)/.test(combinedHistory)) {
      analysis = `Lịch sử ${callCount} lần gọi & thẻ ghi chú cho thấy ${salonCall} đang chạy dịch vụ bên công ty khác. Điểm chốt: Không bảo khách bỏ bên cũ, mà tách gói lẻ 50 Google Reviews ($149 một lần, không hợp đồng tháng) làm gói cộng thêm để kéo điểm sao Maps.`;
      openingScript = `"Hi ${ownerCall}! Em ${rep} bên Simple Marketing US hôm trước có nói chuyện với mình nè. Em biết ${salonCall} đang có bên chạy quảng cáo rồi nên em không chào gói tháng đâu — em chỉ gọi gợi ý ${ownerCall} thử riêng gói lẻ 50 đánh giá 5 sao thật ($149 một lần duy nhất, bảo hành vĩnh viễn không tụt) để kéo điểm sao vượt mấy tiệm quanh khu ${stCode}. ${ownerCall} thử gói nhỏ này so hiệu quả thực tế luôn tuần này nha?"`;
      smsText = `Chào ${ownerCall}, em ${rep} bên Simple Marketing US nhắn cho ${salonCall} nè! Bên mình cứ giữ bên quảng cáo hiện tại bình thường, lấy thêm gói lẻ 50 Google Reviews 5★ thật ($149 làm 1 lần, KHÔNG hợp đồng tháng, bảo hành vĩnh viễn) để đẩy Top Maps khu ${stCode} cực kỳ hợp. Rảnh tay nhắn lại em lên đơn thử cho tiệm nha!`;
    } else if (/(hoi chong|hoi ong xa|hoi vo|suy nghi|chan chu|che dat|gia cao)/.test(combinedHistory)) {
      analysis = `Khách đã nghe tư vấn (${callCount} lần gọi) nhưng còn lưỡng lự / bàn với gia đình hoặc ngại chi phí. Điểm chốt: Gỡ hoàn toàn rủi ro bằng phép so sánh "$149 chỉ bằng 2 bộ móng bột, không hợp đồng tháng, bảo hành không tụt".`;
      openingScript = `"Hi ${ownerCall}, em ${rep} bên Simple Marketing US gọi lại thăm ${salonCall} như hẹn nè! Hôm trước ${ownerCall} có bàn thêm ở nhà chưa ạ? Thật sự gói 50 đánh giá 5 sao này chỉ có $149 một lần — bằng đúng 2 bộ móng bột của tiệm thôi, không ràng buộc hợp đồng tháng nào cả mà bảo hành vĩnh viễn. Hay chị em mình mở hàng thử gói nhỏ $149 này trước luôn hôm nay để kéo khách Mỹ đầu tuần về tiệm nha ${ownerCall}?"`;
      smsText = `Hi ${ownerCall}, em ${rep} bên Simple Marketing US nè! Gói mở hàng 50 Google Reviews 5★ thật cho ${salonCall} chỉ $149 một lần duy nhất (Không hợp đồng tháng - Bảo hành vĩnh viễn không tụt - Xuất Invoice công ty Mỹ rõ ràng). ${ownerCall} nhắn em email hoặc xác nhận để đội kỹ thuật triển khai cho tiệm luôn nhé!`;
    } else if (/(quan tam|bang gia|xin gui sms|xin gui email)/.test(combinedHistory) || (lead && (lead.status === "warm" || lead.status === "hot"))) {
      const pkgTarget = (lead && lead.dealPackage) || "50 Google Reviews 5★ ($149) / Marketing 3 Tháng ($397)";
      analysis = `Khách đang ở nhóm Tiềm năng (${(lead && lead.status || "").toUpperCase()}) và đã xin bảng giá / thông tin${lastLogNote ? ' ("' + lastLogNote.slice(0, 75) + '")' : ""}. Điểm chốt: Hỏi thẳng xem khách nghiêng về gói trải nghiệm $149 hay gói chăm sóc 3–6 tháng tặng Ello POS rồi xin Email xuất Invoice luôn.`;
      openingScript = `"Hi ${ownerCall}! Em ${rep} bên Simple Marketing US gọi lại cho ${salonCall} nè. Hôm trước em có gửi bảng giá qua máy cho mình xem đó, với tình hình lượng khách hiện tại của tiệm ở ${stCode} thì ${ownerCall} thấy mở hàng trước gói 50 Reviews $149 hay làm luôn gói 3 tháng $397 cho đồng bộ? Để em xuất Invoice gửi qua hộp thư cho ${ownerCall} kiểm tra luôn nha!"`;
      smsText = `Chào ${ownerCall}, em ${rep} bên Simple Marketing US! Em nhắn lại thông tin gói ${pkgTarget} dành cho ${salonCall} (Cam kết No Contract, không phí ẩn, bảo hành trọn đời). ${ownerCall} chốt gói nào nhắn lại giúp em để em xuất Invoice & kích hoạt lên Maps trong hôm nay luôn nha!`;
    } else if (/(dang lam khach|khong bat may|gap tho|goi lai)/.test(combinedHistory) || callCount >= 1) {
      analysis = `Đã liên hệ ${callCount} lần (khách bận làm khách / gặp thợ hoặc chưa trao đổi sâu). Điểm chốt: Mở lời cực gọn trong 15 giây, tôn trọng thời gian của chủ tiệm, chạm thẳng nỗi đau vắng khách Thứ 2–Thứ 4.`;
      openingScript = `"Hi ${ownerCall}! Em là ${rep} bên Simple Marketing US ở Houston gọi lại nhanh cho ${salonCall} nè — hôm trước gọi lúc tiệm đang đông khách quá nên em không dám làm phiền. Cho em xin đúng 45 giây thôi: bên em đang có gói phủ 50 đánh giá 5 sao thật đẩy Top Google Maps khu ${stCode} chỉ $149 một lần, không hợp đồng tháng, kéo khách Mỹ walk-in mấy ngày đầu tuần rất tốt. ${ownerCall} đang rảnh tay nghe em chia sẻ nhanh 1 chút được không?"`;
      smsText = `Chào ${ownerCall}, em ${rep} bên Simple Marketing US vừa gọi cho ${salonCall} mà chắc mình đang bận làm khách! Em gửi trước gói trải nghiệm 50 Google Reviews 5★ thật chỉ $149 (Bảo hành vĩnh viễn, không hợp đồng tháng) giúp tiệm kéo khách Mỹ quanh khu ${stCode}. Rảnh tay ${ownerCall} nhắn lại em tư vấn 2 phút nha!`;
    } else {
      analysis = `Khách mới tại khu vực ${stCode} (chưa có lịch sử từ chối). Điểm chốt: Chào tươi tỉnh như người quen trong nghề, khen vị trí tiệm trên Google Maps và hỏi thăm lượng khách ngày thường đầu tuần.`;
      openingScript = `"Hi ${ownerCall}! Em là ${rep} gọi từ Simple Marketing US bên Texas nè. Hôm nay ${salonCall} mình đông khách không ạ? Em gọi nhanh vì vừa xem Google Maps khu ${stCode}, thấy vị trí ${salonCall} rất đẹp để đẩy lên Top 3 đón khách Mỹ trắng tìm tiệm Nail quanh đó. Mấy ngày đầu tuần Thứ 2–Thứ 4 tiệm mình đã kín ghế thợ chưa, hay chủ yếu đông cuối tuần thôi ${ownerCall}?"`;
      smsText = `Chào ${ownerCall}, em ${rep} bên Simple Marketing US (Houston, TX - 713-972-6667)! Bên em chuyên đẩy Top Google Maps cho tiệm Nail Mỹ không hợp đồng tháng — gói mở hàng 50 Google Reviews 5★ thật bảo hành vĩnh viễn chỉ $149. Rảnh tay ${ownerCall} nhắn em gửi mẫu kết quả mấy tiệm khu ${stCode} mình xem thử nha!`;
    }

    const emailSubject = `${salonEn !== "your salon" ? salonEn + " — " : ""}Google Maps Top-3 Growth Plan (No Contract) | Simple Marketing US`;
    const emailBody = [
      `Hi ${ownerEn},`,
      ``,
      `Thank you for connecting with us regarding ${salonEn}! Based on our conversation, here is the best no-contract option to boost your local walk-in traffic on Google Maps:`,
      ``,
      `• 50 Authentic 5-Star Google Reviews (Lifetime Non-Drop Warranty) — $149 USD one-time`,
      `• 3-Month Complete Salon Digital Marketing & Maps SEO — $397 USD`,
      `• 6-Month Growth Package + Free Ello POS Check-in System — $749 USD`,
      ``,
      `Zero monthly contract, no hidden fees, and no cancellation fees. Simply reply to this email or text/call me at 713-972-6667 so we can get started for ${salonEn} this week!`,
      ``,
      `Best regards,`,
      `${rep} — Simple Marketing US`,
      `Phone: 713-972-6667 | Email: info@simplemarketingus.com`
    ].join("\n");

    return {
      analysis,
      openingScript,
      smsText,
      emailSubject,
      emailBody,
      engineLabel: "⚡ AI Phân Tích Thực Chiến"
    };
  }

  function parseStructuredNbaResponse(rawText, fallbackObj, modelLabel) {
    if (!rawText || !rawText.trim()) return fallbackObj;
    const grab = (tagA, nextTags) => {
      const re = new RegExp("\\[" + tagA + "\\]\\s*([\\s\\S]*?)(?=" + nextTags.map((t) => "\\[" + t + "\\]").join("|") + "|$)", "i");
      const m = rawText.match(re);
      return m && m[1] ? m[1].trim() : "";
    };
    const analysis = grab("PHAN_TICH", ["MO_LOI", "SMS", "EMAIL_SUBJECT", "EMAIL_BODY"]);
    const openingScript = grab("MO_LOI", ["SMS", "EMAIL_SUBJECT", "EMAIL_BODY"]);
    const smsText = grab("SMS", ["EMAIL_SUBJECT", "EMAIL_BODY"]);
    const emailSubject = grab("EMAIL_SUBJECT", ["EMAIL_BODY"]);
    const emailBody = grab("EMAIL_BODY", []);

    if (!openingScript && !smsText) {
      return {
        analysis: fallbackObj.analysis,
        openingScript: rawText.trim(),
        smsText: fallbackObj.smsText,
        emailSubject: fallbackObj.emailSubject,
        emailBody: fallbackObj.emailBody,
        engineLabel: modelLabel || "💎 Gemini AI"
      };
    }

    return {
      analysis: analysis || fallbackObj.analysis,
      openingScript: openingScript || fallbackObj.openingScript,
      smsText: smsText || fallbackObj.smsText,
      emailSubject: (emailSubject || fallbackObj.emailSubject).replace(/^Subject:\s*/i, "").trim(),
      emailBody: emailBody || fallbackObj.emailBody,
      engineLabel: modelLabel || "💎 Gemini AI"
    };
  }

  async function analyzeLeadNextBestAction(lead) {
    if (!lead) return null;
    const prevPinned = pinnedLeadId;
    pinnedLeadId = lead.id;
    updateContextBar();

    const fallback = buildOfflineTailoredNba(lead);
    const logs = Array.isArray(lead.callLogs) ? lead.callLogs : [];
    const tags = Array.isArray(lead.tags) ? lead.tags : [];
    const recs = Array.isArray(lead.callRecordings) ? lead.callRecordings : [];

    const historyDump = logs.length > 0
      ? logs.slice(0, 10).map((lg, idx) => `Lần ${logs.length - idx} [${lg.at || ""}] (${lg.by || "Sale"}): ${lg.note || ""}`).join("\n")
      : "Chưa có lịch sử gọi trước đó (Khách mới).";

    const recDump = recs.length > 0
      ? "\nGhi chú ghi âm cuộc gọi của khách này:\n" + recs.map((r) => `- ${r.title || "Ghi âm"}: ${r.note || ""}`).join("\n")
      : "";

    const nbaPrompt = [
      `Hãy đọc toàn bộ hồ sơ, Quick Tags và lịch sử các lần gọi trước của khách hàng tiệm Nail này để gợi ý chiến lược chốt đơn cá nhân hóa (Next-Best-Action):`,
      `- Tên tiệm: ${lead.salonName || "(Chưa biết tên tiệm)"} | Chủ tiệm: ${lead.ownerName || "(Chưa biết tên chủ)"}`,
      `- SĐT: ${lead._formattedPhone || lead.phone} | Bang/Khu vực: ${lead.stateCode || ""} - ${lead.region || ""}`,
      `- Trạng thái hiện tại: ${lead.status} | Tổng số lần đã gọi: ${lead.callCount || logs.length}`,
      `- Các thẻ Quick Tags đã gắn: ${tags.length > 0 ? tags.join(", ") : "(Chưa gắn thẻ)"}`,
      lead.followUpAt ? `- Lịch hẹn gọi lại: ${lead.followUpAt}` : "",
      lead.dealPackage || lead.dealValue ? `- Gói/Giá đang trao đổi: ${lead.dealPackage || ""} ($${lead.dealValue || 0})` : "",
      `- Chi tiết toàn bộ lịch sử gọi trước:\n${historyDump}${recDump}`,
      ``,
      `Hãy trả lời ĐÚNG THEO 5 NHÃN ĐỊNH DẠNG SAU (không thêm lời dẫn thừa bên ngoài nhãn):`,
      `[PHAN_TICH]`,
      `(2 câu ngắn gọn chỉ ra tâm lý hiện tại của khách từ lịch sử gọi + Quick Tags và hướng đánh trúng điểm chốt)`,
      `[MO_LOI]`,
      `(Lời thoại mở đầu tự nhiên 15-25 giây bằng tiếng Việt đời thường, gọi đúng tên chủ/tên tiệm và nhắc khéo chi tiết lần gọi trước để chốt bước tiếp theo)`,
      `[SMS]`,
      `(1 tin nhắn SMS/Zalo ngắn gọn cá nhân hóa gửi ngay sau cuộc gọi hoặc khi khách bận)`,
      `[EMAIL_SUBJECT]`,
      `(Tiêu đề Email tiếng Anh chuyên nghiệp cho tiệm này)`,
      `[EMAIL_BODY]`,
      `(Nội dung Email tiếng Anh ngắn gọn, cá nhân hóa cho tiệm này từ Simple Marketing US, nhấn mạnh No Contract & Lifetime Warranty)`
    ].filter(Boolean).join("\n");

    try {
      const cloudRes = await callCloudAiIfConfigured(nbaPrompt, []);
      pinnedLeadId = prevPinned;
      updateContextBar();
      if (cloudRes && cloudRes.text) {
        return parseStructuredNbaResponse(
          cloudRes.text,
          fallback,
          cloudRes.model ? `💎 ${cloudRes.model}` : "💎 Gemini AI"
        );
      }
    } catch (e) {
      pinnedLeadId = prevPinned;
      updateContextBar();
    }
    return fallback;
  }

  window.SimpleCRMAISupport = {
    init,
    openPanel,
    closePanel,
    isOpen,
    analyzeLeadNextBestAction,
    refreshKnowledgeUI: () => {
      updateKnowledgeBadge();
      if (dom.aiKnowledgeBox && !dom.aiKnowledgeBox.hidden) renderKnowledgeDrawer();
    },
    notifyDrawerChanged: () => {
      updateContextBar();
    }
  };
})();
