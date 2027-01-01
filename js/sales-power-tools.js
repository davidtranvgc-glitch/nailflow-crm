// ==========================================================================
// Simple CRM Cold Call — Sales Power Tools Module (Non-Destructive Upgrade)
//   1. ☎️ Tùy chọn đầu gọi VoIP mặc định theo từng Sale (RingCentral Desktop / Web / tel: / Zoom)
//   2. 💬 Bộ Mẫu Tin Nhắn SMS / Zalo 1-Chạm (5 tình huống chuẩn Nail Mỹ + Gắn ảnh từ Kho Ảnh)
//   3. 🎙️ Ghi chú cuộc gọi bằng Giọng nói trực tiếp trên trình duyệt (Voice-to-Text Việt + Anh)
//   4. 🧠 AI Gợi ý cách chốt riêng cho từng khách (AI Next-Best-Action đọc lịch sử gọi + Quick Tags)
//   5. 🎧 Lưu Link Ghi Âm cuộc gọi chốt hay (Đào tạo Sale mới & Nạp làm tài liệu cho AI Support)
// ==========================================================================
(function () {
  "use strict";

  const LS_VOIP_GLOBAL = "simplecrm_voip_pref_v1";
  const LS_VOICE_LANG = "simplecrm_voice_lang_v1";
  const LS_VOICE_AUTOSAVE = "simplecrm_voice_autosave_v1";
  const LS_CUSTOM_SMS_TPLS_LEGACY = "simplecrm_sale_sms_templates_v1";
  const LS_ALL_SMS_TPLS = "simplecrm_sale_sms_all_templates_v2";
  const LS_DIRECT_AUTOSAVE_PREF = "simplecrm_sale_sms_direct_autosave_v1";

  const VOIP_PROVIDERS = [
    {
      id: "ringcentral_app",
      shortLabel: "RingCentral App",
      btnLabel: "🟠 Gọi RingCentral (+1)",
      badgeIcon: "🟠",
      title: "RingCentral Desktop App (Máy tính Windows / Mac)",
      desc: "Bấm 1 chạm mở thẳng ứng dụng RingCentral trên máy tính (rcapp://r/call?number=+1...) & tự copy sẵn SĐT."
    },
    {
      id: "ringcentral_tel",
      shortLabel: "RingCentral (tel:)",
      btnLabel: "🟠 Gọi RingCentral (+1)",
      badgeIcon: "🟠",
      title: "RingCentral đặt làm trình gọi mặc định hệ điều hành (tel:+1...)",
      desc: "Dùng khi bạn đã đặt RingCentral làm ứng dụng gọi mặc định cho giao thức tel: trên Windows/Mac hoặc tiện ích Chrome."
    },
    {
      id: "ringcentral_web",
      shortLabel: "RingCentral Web",
      btnLabel: "🌐 Gọi RC Web (+1)",
      badgeIcon: "🌐",
      title: "RingCentral Web (app.ringcentral.com trên trình duyệt)",
      desc: "Tự động copy số +1XXXXXXXXXX vào bộ nhớ tạm và mở / chuyển sang cửa sổ RingCentral Web để dán gọi ngay."
    },
    {
      id: "tel_default",
      shortLabel: "Gọi mặc định (tel:)",
      btnLabel: "📞 Gọi Ngay (+1)",
      badgeIcon: "📞",
      title: "Ứng dụng Điện thoại mặc định trên thiết bị (tel:+1...)",
      desc: "Phù hợp khi gọi bằng điện thoại di động, iPhone Continuity trên Mac, Windows Phone Link, MicroSIP hoặc Zoiper."
    },
    {
      id: "zoom_phone",
      shortLabel: "Zoom Phone",
      btnLabel: "🔵 Gọi Zoom (+1)",
      badgeIcon: "🔵",
      title: "Zoom Phone Desktop (zoomphonecall:+1...)",
      desc: "Mở trực tiếp ứng dụng Zoom Phone trên máy tính kèm số +1 của tiệm Nail."
    },
    {
      id: "custom_uri",
      shortLabel: "VoIP Tùy chỉnh",
      btnLabel: "☎️ Gọi VoIP (+1)",
      badgeIcon: "☎️",
      title: "Phần mềm VoIP khác (Tùy chỉnh cấu trúc URI)",
      desc: "Dùng biến {e164} cho +1XXXXXXXXXX hoặc {phone10} cho 10 số Mỹ (VD: callto:{e164} hoặc sip:{e164})."
    }
  ];

  const BUILTIN_SMS_TEMPLATES = [
    {
      id: "tpl_missed_busy",
      icon: "📵",
      shortTab: "1. Vừa gọi nhỡ / Bận khách",
      title: "Vừa gọi nhỡ / Chủ tiệm đang bận làm khách",
      vi: "Chào {{ownerCall}}, em là {{repName}} bên Simple Marketing US (Houston, TX) vừa gọi vào số {{salonCall}} mà chắc mình đang bận làm khách nên em không dám làm phiền lâu! Bên em đang có gói phủ 50 Google Reviews 5★ thật đẩy Top Google Maps khu {{stateCode}} chỉ $149 (bảo hành vĩnh viễn, KHÔNG hợp đồng tháng). Khi nào vắng khách {{ownerCall}} nhắn lại em gửi mẫu tham khảo nha!",
      en: "Hi {{ownerEn}}! This is {{repName}} from Simple Marketing US in Houston, TX. I just gave {{salonEn}} a quick call—saw you might be busy with clients! Wanted to share our popular 50 Authentic 5-Star Google Reviews special ($149 one-time, Lifetime Non-Drop Warranty, NO monthly contract) to boost your Google Maps ranking. Text me back whenever you have a free minute!"
    },
    {
      id: "tpl_pricing_50rev",
      icon: "⭐",
      shortTab: "2. Bảng giá 50 Reviews ($149)",
      title: "Gửi bảng giá Gói Google Maps Reviews (Không hợp đồng)",
      vi: "Chào {{ownerCall}}, em {{repName}} bên Simple Marketing US gửi {{salonCall}} bảng giá đẩy đánh giá 5★ thật trên Google Maps (Người dùng Mỹ thật lên rải đều tự nhiên — Bảo hành vĩnh viễn không tụt — KHÔNG hợp đồng tháng):\n• Gói trải nghiệm 30 Reviews 5★: $109\n• Gói phổ biến nhất 50 Reviews 5★: $149\n• Gói bứt phá Top khu vực 100 Reviews 5★: $279\n{{ownerCall}} muốn mở hàng thử gói nào trước nhắn em lên đơn cho tiệm luôn nha! (Hotline: 713-972-6667)",
      en: "Hi {{ownerEn}}, here is our Google Maps 5-Star Review Growth pricing for {{salonEn}} from Simple Marketing US (100% Real Local Profiles • Lifetime Non-Drop Warranty • Zero Monthly Contract):\n• 30 Google Reviews: $109\n• 50 Google Reviews (Most Popular): $149\n• 100 Google Reviews: $279\nLet me know which package works best for {{salonEn}} so we can get started this week! — {{repName}} (713-972-6667)"
    },
    {
      id: "tpl_pricing_combo",
      icon: "💅",
      shortTab: "3. Gói 3–6 Tháng + Ello POS",
      title: "Gửi bảng giá Gói Marketing Tổng Thể & Tặng Máy Ello POS",
      vi: "Chào {{ownerCall}}, em {{repName}} bên Simple Marketing US gửi nhanh các gói chăm sóc tổng thể kéo khách Mỹ cho {{salonCall}} (Cam kết No Contract - Không phí ẩn):\n• Gói Marketing 3 Tháng (SEO Top Maps + Quản lý Fanpage + Thiết kế Poster lễ): $397\n• Gói 6 Tháng + TẶNG Trọn Bộ Máy Check-in Ello POS: $749\n• Gói VIP 12 Tháng + TẶNG Trọn Bộ Ello POS: $1,399\nEm có đính kèm hình ảnh sản phẩm/bảng giá bên dưới, {{ownerCall}} xem qua cần hỏi thêm chỗ nào nhắn em ngay nhé!",
      en: "Hi {{ownerEn}}! Here is a quick overview of our Complete Nail Salon Growth Packages for {{salonEn}} (No Contract, No Hidden Fees):\n• 3-Month Digital Marketing & Google Maps SEO: $397\n• 6-Month Growth Package + FREE Ello POS System Bundle: $749\n• 12-Month VIP Package + FREE Ello POS System Bundle: $1,399\nFeel free to text or call me at 713-972-6667 with any questions! — {{repName}}, Simple Marketing US"
    },
    {
      id: "tpl_callback_appt",
      icon: "⏰",
      shortTab: "4. Hẹn gọi lại",
      title: "Xác nhận lịch hẹn gọi lại trao đổi khi tiệm vắng khách",
      vi: "Dạ chào {{ownerCall}}, em là {{repName}} bên Simple Marketing US vừa trao đổi với mình ở {{salonCall}} nè! Đúng hẹn {{callbackTime}} lúc tiệm thư thả khách hơn em xin phép gọi lại trao đổi nhanh 2 phút về hướng đẩy Top Google Maps cho tiệm mình nha. Chúc {{salonCall}} hôm nay đắt khách ạ!",
      en: "Hi {{ownerEn}}, thanks for speaking with me briefly! As promised, I'll give you a quick 2-minute call back {{callbackTimeEn}} when {{salonEn}} is less busy so we can go over the Google Maps growth plan. Have a busy and wonderful day at the salon! — {{repName}}, Simple Marketing US"
    },
    {
      id: "tpl_payment_remind",
      icon: "💳",
      shortTab: "5. Nhắc thanh toán / Invoice",
      title: "Nhắc kiểm tra Invoice & Thanh toán để kích hoạt dịch vụ",
      vi: "Chào {{ownerCall}}, em {{repName}} bên Simple Marketing US nhắn cho {{salonCall}} nè! Em đã gửi Invoice gói {{dealPackage}} ({{dealAmount}}) qua hộp thư của mình rồi ạ. Khi nào {{ownerCall}} hoàn tất thanh toán qua link trên Invoice (hoặc ACH Citibank) thì nhắn em 1 tiếng để đội kỹ thuật bên em kích hoạt chạy cho {{salonCall}} ngay trong ngày luôn nha!",
      en: "Hi {{ownerEn}}! Just a friendly follow-up from {{repName}} at Simple Marketing US — we sent over the invoice for {{salonEn}}'s {{dealPackage}} ({{dealAmount}}). Once payment is completed via the online link or ACH, just reply here so our fulfillment team can activate your salon's campaign right away! (713-972-6667)"
    }
  ];

  let bridge = null;
  let smsModalState = {
    leadId: null,
    selectedTplId: "tpl_missed_busy",
    lang: "vi",
    attachedMediaId: "",
    mediaFolderFilter: "ALL",
    autoLog: true,
    directAutoSaveTpl: true,
    editingTemplate: false,
    lastFocusedEditorId: "customSmsViInput"
  };

  let allSmsTemplates = [];
  let deletedSmsTplIds = {};
  let smsServerUrl = "";
  let smsAutoSaveTimer = null;
  let smsHeartbeatTimer = null;
  let smsHasDirtyServerPush = false;
  let smsLastSavedTimeText = "";
  const smsLeadDrafts = new Map();
  const smsTabChannel = typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("simplecrm_sale_sms_tpls_v2")
    : null;
  const nbaCacheByLeadId = new Map();

  // Voice-to-Text state
  let speechRec = null;
  let isListening = false;
  let activeVoiceTargetId = "drawerNoteInput";
  let voiceBaseText = "";
  let voiceFinalAccum = "";

  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function formatDateTimeShort(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  // ==================== 1. QUẢN LÝ ĐẦU GỌI VOIP / RINGCENTRAL THEO TỪNG SALE ====================
  function getVoipStorageKey() {
    const rep = bridge ? bridge.getRepName() : "Leon";
    return `${LS_VOIP_GLOBAL}_${rep}`;
  }

  function getVoipSettings() {
    const def = {
      provider: "ringcentral_app",
      smsProtocol: "rcapp_sms_new",
      autoCopyPlus1: true,
      customUriTemplate: "callto:{e164}"
    };
    try {
      const rawRep = localStorage.getItem(getVoipStorageKey());
      const rawGlobal = localStorage.getItem(LS_VOIP_GLOBAL);
      const parsed = rawRep ? JSON.parse(rawRep) : (rawGlobal ? JSON.parse(rawGlobal) : null);
      if (!parsed) {
        // Mặc định ban đầu: giữ tel_default nếu chưa chọn, nhưng SMS luôn dùng chuẩn rcapp://r/sms?type=new&number=+1...
        return { provider: "tel_default", smsProtocol: "rcapp_sms_new", autoCopyPlus1: true, customUriTemplate: "callto:{e164}" };
      }
      return Object.assign({}, def, parsed);
    } catch (_) {
      return { provider: "tel_default", smsProtocol: "rcapp_sms_new", autoCopyPlus1: true, customUriTemplate: "callto:{e164}" };
    }
  }

  function saveVoipSettings(next) {
    const merged = Object.assign(getVoipSettings(), next || {});
    try {
      localStorage.setItem(getVoipStorageKey(), JSON.stringify(merged));
      localStorage.setItem(LS_VOIP_GLOBAL, JSON.stringify(merged));
    } catch (_) {}
    refreshVoipBadgesUI();
    return merged;
  }

  function getProviderMeta(providerId) {
    return VOIP_PROVIDERS.find((p) => p.id === providerId) || VOIP_PROVIDERS[3];
  }

  function buildVoipCallHref(phone10) {
    const clean10 = String(phone10 || "").replace(/\D/g, "").slice(-10);
    if (!clean10) return "#";
    const e164 = `+1${clean10}`;
    const cfg = getVoipSettings();

    if (cfg.provider === "ringcentral_app") {
      return `rcapp://r/call?number=${encodeURIComponent(e164)}`;
    }
    if (cfg.provider === "ringcentral_web") {
      return "https://app.ringcentral.com/";
    }
    if (cfg.provider === "zoom_phone") {
      return `zoomphonecall:${e164}`;
    }
    if (cfg.provider === "custom_uri") {
      const tpl = (cfg.customUriTemplate || "tel:{e164}").trim();
      return tpl.replace(/\{e164\}/g, e164).replace(/\{phone10\}/g, clean10);
    }
    return `tel:${e164}`;
  }

  function buildVoipSmsHref(phone10, messageBody) {
    const clean10 = String(phone10 || "").replace(/\D/g, "").slice(-10);
    if (!clean10) return "#";
    const e164 = `+1${clean10}`;
    const cfg = getVoipSettings();
    const smsMode = cfg.provider === "ringcentral_web" ? "rc_web" : (cfg.smsProtocol || "rcapp_sms_new");
    const cleanText = String(messageBody || "").trim();
    const encodedBody = cleanText ? encodeURIComponent(cleanText) : "";
    // Tránh vượt giới hạn độ dài URI Windows khiến App RingCentral báo "Sorry, we aren't able to open the link"
    const canAttachContent = encodedBody.length > 0 && encodedBody.length <= 520;

    if (smsMode === "rc_web") {
      return canAttachContent
        ? `https://app.ringcentral.com/r/sms?type=new&number=${e164}&content=${encodedBody}`
        : `https://app.ringcentral.com/r/sms?type=new&number=${e164}`;
    }
    if (smsMode === "rcmobile_sms") {
      return `rcmobile://sms?number=${e164}`;
    }
    if (smsMode === "native_sms") {
      return canAttachContent ? `sms:${e164}?&body=${encodedBody}` : `sms:${e164}`;
    }
    // Chuẩn chính thức RingCentral Unified Desktop App (BẮT BUỘC có type=new)
    return canAttachContent
      ? `rcapp://r/sms?type=new&number=${e164}&content=${encodedBody}`
      : `rcapp://r/sms?type=new&number=${e164}`;
  }

  function launchRingCentralSmsDirect(leadOrPhone, messageBody, eventObj) {
    // Ngăn trình duyệt chạy link href cũ trước khi đồng bộ xong
    if (eventObj && typeof eventObj.preventDefault === "function") {
      eventObj.preventDefault();
    }
    const rawPhone = typeof leadOrPhone === "object" && leadOrPhone ? leadOrPhone.phone : leadOrPhone;
    const clean10 = String(rawPhone || "").replace(/\D/g, "").slice(-10);
    if (!clean10) return;
    const e164 = `+1${clean10}`;
    const text = String(messageBody || "").trim();

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text || e164).catch(() => {});
    }

    const cfg = getVoipSettings();
    const smsMode = cfg.provider === "ringcentral_web" ? "rc_web" : (cfg.smsProtocol || "rcapp_sms_new");
    const rcSmsHref = buildVoipSmsHref(clean10, text);

    if (smsMode === "rc_web") {
      window.open(rcSmsHref, "SimpleCRMRingCentralWeb", "noopener");
      if (bridge && bridge.toast) {
        bridge.toast(`🌐 Đã mở khung SMS RingCentral Web tới ${e164} (Đã copy sẵn ${text ? "nội dung SMS" : "SĐT"})!`);
      }
      return;
    }

    try {
      window.location.assign(rcSmsHref);
    } catch (_) {
      window.location.href = rcSmsHref;
    }

    if (bridge && bridge.toast) {
      const longMsgNote = text && encodeURIComponent(text).length > 520
        ? " — Tin nhắn dài đã tự Copy sẵn, bấm Ctrl+V dán vào ô chat để gửi!"
        : (text ? " (Đã tự điền & copy sẵn nội dung phòng khi cần Ctrl+V)!" : "!");
      bridge.toast(`🟠 Đang mở khung nhắn tin RingCentral tới ${e164}${longMsgNote}`);
    }
  }

  async function triggerVoipCall(lead, eventObj) {
    if (!lead || !lead.phone) return;
    if (lead.dnc_or_invalid) {
      if (eventObj) eventObj.preventDefault();
      if (bridge && bridge.toast) {
        bridge.toast("🚫 Số này đã bị KHÓA (Cờ Đỏ DNC / Số hỏng) — Không thể gọi! Mở thẻ chi tiết nếu cần mở khóa.");
      }
      return;
    }
    const clean10 = String(lead.phone).replace(/\D/g, "").slice(-10);
    const e164 = `+1${clean10}`;
    const cfg = getVoipSettings();
    const meta = getProviderMeta(cfg.provider);

    if (cfg.autoCopyPlus1 && navigator.clipboard && navigator.clipboard.writeText) {
      try { await navigator.clipboard.writeText(e164); } catch (_) {}
    }

    if (window.SimpleCRMRingCentralAIRecorder && typeof window.SimpleCRMRingCentralAIRecorder.notifyOutboundCallTriggered === "function") {
      window.SimpleCRMRingCentralAIRecorder.notifyOutboundCallTriggered(lead);
    }

    if (cfg.provider === "ringcentral_web") {
      if (eventObj) eventObj.preventDefault();
      window.open("https://app.ringcentral.com/", "SimpleCRMRingCentralWeb", "noopener");
      if (bridge) bridge.toast(`🌐 Đã copy ${e164} & mở RingCentral Web — bấm Ctrl+V để gọi ngay!`);
      return;
    }

    const targetHref = buildVoipCallHref(clean10);
    if (eventObj) {
      const anchor = eventObj.currentTarget || (eventObj.target && eventObj.target.closest("a"));
      if (anchor && anchor.tagName === "A") {
        anchor.href = targetHref;
      } else {
        eventObj.preventDefault();
        window.location.href = targetHref;
      }
    } else {
      window.location.href = targetHref;
    }

    if (cfg.provider === "ringcentral_app" && bridge) {
      bridge.toast(`${meta.badgeIcon} Đang mở RingCentral gọi ${lead.salonName || lead._formattedPhone} (Đã copy sẵn ${e164})`);
    }
  }

  function refreshVoipBadgesUI() {
    const cfg = getVoipSettings();
    const meta = getProviderMeta(cfg.provider);

    const hdrLabel = document.getElementById("voipHeaderLabel");
    if (hdrLabel) {
      hdrLabel.textContent = `${meta.badgeIcon} ${meta.shortLabel}`;
    }
    const drawerCallLink = document.getElementById("drawerCallLink");
    if (drawerCallLink) {
      const activeId = bridge ? bridge.getActiveDrawerLeadId() : null;
      const lead = activeId && bridge ? bridge.getLeadById(activeId) : null;
      if (lead && lead.dnc_or_invalid) {
        drawerCallLink.innerHTML = "🔒 Đã khóa DNC";
        drawerCallLink.href = "#";
        drawerCallLink.classList.add("is-dnc-btn");
      } else {
        drawerCallLink.innerHTML = meta.btnLabel;
        drawerCallLink.classList.remove("is-dnc-btn");
        if (lead) {
          drawerCallLink.href = buildVoipCallHref(lead.phone);
        }
      }
    }
    const drawerVoipMini = document.getElementById("btnDrawerVoipConfig");
    if (drawerVoipMini) {
      drawerVoipMini.textContent = `⚙️ Đầu gọi: ${meta.shortLabel}`;
    }
  }

  function openVoipModal() {
    const modal = document.getElementById("voipModalBackdrop");
    if (!modal) return;
    const cfg = getVoipSettings();
    const rep = bridge ? bridge.getRepName() : "Leon";
    const repBadge = document.getElementById("voipActiveRepName");
    if (repBadge) repBadge.textContent = rep;

    const listEl = document.getElementById("voipProvidersList");
    if (listEl) {
      listEl.innerHTML = VOIP_PROVIDERS.map((p) => {
        const checked = cfg.provider === p.id;
        return `
          <label class="voip-option-card ${checked ? "is-selected" : ""}" data-voip-card="${esc(p.id)}">
            <input type="radio" name="voipProviderRadio" value="${esc(p.id)}" ${checked ? "checked" : ""} />
            <div class="voip-option-main">
              <div class="voip-option-title">${esc(p.badgeIcon)} <strong>${esc(p.title)}</strong></div>
              <div class="voip-option-desc">${esc(p.desc)}</div>
            </div>
          </label>
        `;
      }).join("");
    }

    const customWrap = document.getElementById("voipCustomUriWrap");
    const customInput = document.getElementById("voipCustomUriInput");
    if (customInput) customInput.value = cfg.customUriTemplate || "callto:{e164}";
    if (customWrap) customWrap.hidden = cfg.provider !== "custom_uri";

    // Bổ sung bộ chọn kiểu mở khung SMS RingCentral (xử lý tương thích mọi phiên bản App RingCentral Desktop/Web)
    let smsProtoWrap = document.getElementById("voipSmsProtoWrap");
    if (!smsProtoWrap && listEl && listEl.parentNode) {
      smsProtoWrap = document.createElement("div");
      smsProtoWrap.id = "voipSmsProtoWrap";
      smsProtoWrap.className = "form-field";
      smsProtoWrap.style.marginTop = "12px";
      smsProtoWrap.innerHTML = `
        <label for="voipSmsProtocolSelect">🟠 Kiểu liên kết mở khung nhắn tin SMS RingCentral:</label>
        <select id="voipSmsProtocolSelect" class="filter-select" style="width:100%;max-width:100%;height:38px;">
          <option value="rcapp_sms_new">🟠 RingCentral Desktop App chuẩn mới (rcapp://r/sms?type=new&amp;number=+1...)</option>
          <option value="rcmobile_sms">📱 RingCentral Handler dự phòng (rcmobile://sms?number=+1...)</option>
          <option value="rc_web">🌐 RingCentral Web trên trình duyệt (app.ringcentral.com — 100% không lỗi link)</option>
          <option value="native_sms">💬 Giao thức SMS mặc định máy tính (sms:+1...)</option>
        </select>
        <small style="color:#64748B;font-size:12px;margin-top:4px;display:block;">Mẹo: Nếu App RingCentral trên máy bạn báo không mở được link, hãy thử chuyển sang <strong>rcmobile://</strong> hoặc <strong>RingCentral Web</strong>.</small>
      `;
      listEl.insertAdjacentElement("afterend", smsProtoWrap);
    }
    const smsProtoSel = document.getElementById("voipSmsProtocolSelect");
    if (smsProtoSel) smsProtoSel.value = cfg.smsProtocol || "rcapp_sms_new";

    const chkCopy = document.getElementById("chkVoipAutoCopy");
    if (chkCopy) chkCopy.checked = Boolean(cfg.autoCopyPlus1);

    modal.hidden = false;
  }

  function closeVoipModal() {
    const modal = document.getElementById("voipModalBackdrop");
    if (modal) modal.hidden = true;
  }

  // ==================== 2. BỘ MẪU TIN NHẮN SMS / ZALO 1-CHẠM (SỬA MỌI MẪU & TỰ ĐỘNG LƯU) ====================
  function cloneBuiltinTemplates() {
    return BUILTIN_SMS_TEMPLATES.map((t) => Object.assign({}, t, {
      isCustom: false,
      isEditedBuiltin: false,
      updatedAt: "2026-01-01T00:00:00.000Z"
    }));
  }

  function nowTimeHMS() {
    const d = new Date();
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  }

  function updateSmsAutoSaveBadges(stateMode, customLabel) {
    const hdrPill = document.getElementById("smsAutoSaveHeaderPill");
    const edtPill = document.getElementById("smsEditorLiveStatus");
    const txt = customLabel || (
      stateMode === "saving"
        ? "⏳ Đang tự động lưu..."
        : (smsLastSavedTimeText ? `✓ Đã tự động lưu • ${smsLastSavedTimeText}` : "✓ Tự động lưu mẫu")
    );
    for (const pill of [hdrPill, edtPill]) {
      if (!pill) continue;
      pill.textContent = txt;
      pill.classList.toggle("is-saving", stateMode === "saving");
      pill.classList.toggle("is-saved", stateMode !== "saving");
    }
  }

  function mergeSmsTemplateStore(existingList, incomingList, incomingDeletedMap) {
    const delMap = Object.assign({}, deletedSmsTplIds, incomingDeletedMap || {});
    const builtinMap = new Map(BUILTIN_SMS_TEMPLATES.map((b) => [b.id, b]));
    const byId = new Map();

    for (const b of cloneBuiltinTemplates()) {
      byId.set(b.id, b);
    }

    const applyList = (arr) => {
      if (!Array.isArray(arr)) return;
      for (const item of arr) {
        if (!item || !item.id) continue;
        const isBuiltin = builtinMap.has(item.id);
        if (!isBuiltin && delMap[item.id]) {
          const delAt = String(delMap[item.id] || "");
          const itemAt = String(item.updatedAt || "");
          if (!delAt || itemAt <= delAt) continue;
          delete delMap[item.id];
        }
        const prev = byId.get(item.id);
        if (!prev) {
          byId.set(item.id, Object.assign({
            icon: "✨",
            shortTab: item.title || "Mẫu mới",
            title: item.title || item.shortTab || "Mẫu mới",
            vi: item.vi || "",
            en: item.en || "",
            isCustom: !isBuiltin,
            updatedAt: item.updatedAt || "2026-01-02T00:00:00.000Z"
          }, item, { isCustom: !isBuiltin }));
        } else {
          const pTime = String(prev.updatedAt || "");
          const nTime = String(item.updatedAt || "2026-01-02T00:00:00.000Z");
          if (nTime >= pTime) {
            const origBuiltin = builtinMap.get(item.id);
            const isEdited = origBuiltin
              ? (item.vi !== origBuiltin.vi || item.en !== origBuiltin.en || (item.shortTab || item.title) !== origBuiltin.shortTab)
              : false;
            byId.set(item.id, Object.assign({}, prev, item, {
              isCustom: !isBuiltin,
              isEditedBuiltin: Boolean(isBuiltin && (item.isEditedBuiltin || isEdited)),
              updatedAt: nTime
            }));
          }
        }
      }
    };

    applyList(existingList);
    applyList(incomingList);

    deletedSmsTplIds = delMap;
    const ordered = [];
    for (const b of BUILTIN_SMS_TEMPLATES) {
      if (byId.has(b.id)) ordered.push(byId.get(b.id));
    }
    for (const [id, tpl] of byId.entries()) {
      if (!builtinMap.has(id) && !deletedSmsTplIds[id]) {
        ordered.push(tpl);
      }
    }
    return ordered;
  }

  function loadCustomSmsTemplates() {
    try {
      const prefDirect = localStorage.getItem(LS_DIRECT_AUTOSAVE_PREF);
      smsModalState.directAutoSaveTpl = prefDirect === null ? true : prefDirect === "1";
    } catch (_) {}

    let loadedV2 = null;
    let loadedDel = {};
    try {
      const rawV2 = localStorage.getItem(LS_ALL_SMS_TPLS);
      if (rawV2) {
        const parsed = JSON.parse(rawV2);
        if (parsed && Array.isArray(parsed.templates)) {
          loadedV2 = parsed.templates;
          loadedDel = parsed.deletedIds || {};
        } else if (Array.isArray(parsed)) {
          loadedV2 = parsed;
        }
      }
    } catch (_) {}

    let legacyList = [];
    try {
      const rawLegacy = localStorage.getItem(LS_CUSTOM_SMS_TPLS_LEGACY);
      if (rawLegacy) {
        const arr = JSON.parse(rawLegacy);
        if (Array.isArray(arr)) legacyList = arr;
      }
    } catch (_) {}

    deletedSmsTplIds = loadedDel;
    allSmsTemplates = mergeSmsTemplateStore(loadedV2 || [], legacyList, loadedDel);
    persistSmsTemplatesLocalOnly();
  }

  function persistSmsTemplatesLocalOnly() {
    try {
      localStorage.setItem(LS_ALL_SMS_TPLS, JSON.stringify({
        updatedAt: new Date().toISOString(),
        templates: allSmsTemplates,
        deletedIds: deletedSmsTplIds
      }));
    } catch (_) {}
  }

  function pushSmsTemplatesToServerAsync() {
    if (!smsServerUrl) {
      smsHasDirtyServerPush = true;
      return;
    }
    smsHasDirtyServerPush = false;
    fetch(smsServerUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        templates: allSmsTemplates,
        deletedIds: deletedSmsTplIds
      })
    }).catch(() => {
      smsHasDirtyServerPush = true;
    });
  }

  function commitSmsTemplatesSave(notifyTabs) {
    persistSmsTemplatesLocalOnly();
    smsLastSavedTimeText = nowTimeHMS();
    updateSmsAutoSaveBadges("saved");
    pushSmsTemplatesToServerAsync();
    if (notifyTabs !== false && smsTabChannel) {
      try {
        smsTabChannel.postMessage({
          type: "SMS_TEMPLATES_UPDATED",
          templates: allSmsTemplates,
          deletedIds: deletedSmsTplIds
        });
      } catch (_) {}
    }
  }

  function scheduleSmsTemplateAutoSave(immediate) {
    if (smsAutoSaveTimer) {
      clearTimeout(smsAutoSaveTimer);
      smsAutoSaveTimer = null;
    }
    if (immediate) {
      commitSmsTemplatesSave(true);
      return;
    }
    updateSmsAutoSaveBadges("saving");
    smsAutoSaveTimer = setTimeout(() => {
      smsAutoSaveTimer = null;
      commitSmsTemplatesSave(true);
    }, 350);
  }

  function flushPendingSmsAutoSaveNow() {
    if (smsAutoSaveTimer) {
      clearTimeout(smsAutoSaveTimer);
      smsAutoSaveTimer = null;
      commitSmsTemplatesSave(true);
    } else if (smsHasDirtyServerPush && smsServerUrl) {
      pushSmsTemplatesToServerAsync();
    }
  }

  async function detectSmsTemplatesBackend() {
    if (window.location.protocol === "file:" || (window.location.hostname || "").endsWith("github.io")) return;
    const candidates = ["api.php?action=sale_sms_templates", "/api/sale-sms-templates"];
    for (const url of candidates) {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (res.ok && (res.headers.get("content-type") || "").includes("application/json")) {
          const data = await res.json();
          if (data && data.ok) {
            smsServerUrl = url;
            if (Array.isArray(data.templates) && data.templates.length > 0) {
              allSmsTemplates = mergeSmsTemplateStore(allSmsTemplates, data.templates, data.deletedIds || {});
              persistSmsTemplatesLocalOnly();
              const modal = document.getElementById("smsTemplateModalBackdrop");
              if (modal && !modal.hidden && !smsModalState.editingTemplate) {
                renderQuickSmsModal();
              }
            } else {
              // Đẩy bộ mẫu hiện có lên Server lần đầu để đồng bộ các máy khác
              pushSmsTemplatesToServerAsync();
            }
            return;
          }
        }
      } catch (_) {}
    }
  }

  function getAllSmsTemplates() {
    if (!allSmsTemplates || allSmsTemplates.length === 0) {
      loadCustomSmsTemplates();
    }
    return allSmsTemplates;
  }

  function reverseInterpolateEditedPreview(editedText, lead, lang) {
    let out = String(editedText || "");
    const rep = bridge ? bridge.getRepName() : "";
    const ownerRaw = (lead && lead.ownerName || "").trim();
    const salonRaw = (lead && lead.salonName || "").replace(/\s*\[MẪU\]/i, "").trim();
    const stateCode = (lead && lead.stateCode && lead.stateCode !== "Khác") ? lead.stateCode : "";

    const replaceExact = (needle, token) => {
      if (!needle || needle.length < 2) return;
      const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      out = out.replace(new RegExp(escaped, "g"), token);
    };

    if (lang === "en") {
      if (salonRaw) replaceExact(salonRaw, "{{salonEn}}");
      else replaceExact("your salon", "{{salonEn}}");

      if (ownerRaw) {
        const ownerEn = ownerRaw.replace(/^(anh|chi|chị|co|cô|chu|chú|bac|bác|mr\.?|ms\.?|mrs\.?)\s+/i, "").trim().split(/\s+/)[0];
        if (ownerEn && ownerEn.toLowerCase() !== "there") replaceExact(ownerEn, "{{ownerEn}}");
      } else {
        out = out.replace(/\bHi there\b/g, "Hi {{ownerEn}}");
      }
    } else {
      if (salonRaw) {
        replaceExact(`tiệm ${salonRaw}`, "{{salonCall}}");
        replaceExact(salonRaw, "{{salonName}}");
      } else {
        replaceExact("tiệm Nail của mình", "{{salonCall}}");
      }

      if (ownerRaw) {
        replaceExact(ownerRaw, "{{ownerCall}}");
      } else {
        replaceExact("anh/chị", "{{ownerCall}}");
      }

      if (stateCode) {
        replaceExact(`khu ${stateCode}`, "khu {{stateCode}}");
      } else {
        replaceExact("khu Mỹ", "khu {{stateCode}}");
      }
    }

    if (rep && rep.length >= 2) {
      replaceExact(`em là ${rep}`, "em là {{repName}}");
      replaceExact(`em ${rep}`, "em {{repName}}");
      replaceExact(`is ${rep} from`, "is {{repName}} from");
      replaceExact(`— ${rep}`, "— {{repName}}");
    }
    return out;
  }

  function interpolateSmsBody(rawText, lead) {
    if (!rawText) return "";
    const rep = bridge ? bridge.getRepName() : "Leon";
    const ownerRaw = (lead && lead.ownerName || "").trim();
    const salonRaw = (lead && lead.salonName || "").replace(/\s*\[MẪU\]/i, "").trim();

    const ownerCall = ownerRaw || "anh/chị";
    const ownerEn = ownerRaw
      ? (ownerRaw.replace(/^(anh|chi|chị|co|cô|chu|chú|bac|bác|mr\.?|ms\.?|mrs\.?)\s+/i, "").trim().split(/\s+/)[0] || "there")
      : "there";
    const salonCall = salonRaw ? `tiệm ${salonRaw}` : "tiệm Nail của mình";
    const salonEn = salonRaw || "your salon";
    const stateCode = (lead && lead.stateCode && lead.stateCode !== "Khác") ? lead.stateCode : "Mỹ";
    const phoneFmt = (lead && lead._formattedPhone) || (lead && lead.phone) || "";

    let cbTimeVi = "vào đầu tuần lúc vắng khách";
    let cbTimeEn = "early next week when the salon is quieter";
    if (lead && lead.followUpAt) {
      const dt = new Date(lead.followUpAt);
      if (!isNaN(dt.getTime())) {
        cbTimeVi = `lúc ${pad2(dt.getHours())}:${pad2(dt.getMinutes())} ngày ${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}`;
        cbTimeEn = `on ${dt.toLocaleDateString("en-US", { month: "short", day: "numeric" })} around ${dt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
      }
    }

    const dealPkg = (lead && lead.dealPackage) || "50 Google Reviews 5★";
    const dealAmtVal = Number(lead && lead.dealValue) || 149;
    const dealAmount = "$" + dealAmtVal.toLocaleString("en-US");

    return String(rawText)
      .replace(/\{\{ownerCall\}\}/g, ownerCall)
      .replace(/\{\{ownerName\}\}/g, ownerCall)
      .replace(/\{\{ownerEn\}\}/g, ownerEn)
      .replace(/\{\{salonCall\}\}/g, salonCall)
      .replace(/\{\{salonName\}\}/g, salonRaw || "tiệm Nail mình")
      .replace(/\{\{salonEn\}\}/g, salonEn)
      .replace(/\{\{stateCode\}\}/g, stateCode)
      .replace(/\{\{repName\}\}/g, rep)
      .replace(/\{\{phone\}\}/g, phoneFmt)
      .replace(/\{\{callbackTime\}\}/g, cbTimeVi)
      .replace(/\{\{callbackTimeEn\}\}/g, cbTimeEn)
      .replace(/\{\{dealPackage\}\}/g, dealPkg)
      .replace(/\{\{dealAmount\}\}/g, dealAmount);
  }

  function pickDefaultTemplateForLead(lead) {
    if (!lead) return "tpl_missed_busy";
    if (lead.status === "won" || lead.status === "hot") return "tpl_payment_remind";
    if (lead.status === "warm") return "tpl_pricing_50rev";
    if (lead.followUpAt) return "tpl_callback_appt";
    const tagsStr = Array.isArray(lead.tags) ? lead.tags.join(" ").toLowerCase() : "";
    if (tagsStr.includes("bảng giá") || tagsStr.includes("sms")) return "tpl_pricing_50rev";
    return "tpl_missed_busy";
  }

  function openQuickSmsModal(leadId, opts) {
    const o = opts || {};
    const modal = document.getElementById("smsTemplateModalBackdrop");
    if (!modal || !bridge) return;

    const targetId = leadId || bridge.getActiveDrawerLeadId();
    const lead = targetId ? bridge.getLeadById(targetId) : null;

    smsModalState.leadId = lead ? lead.id : null;
    smsModalState.editingTemplate = Boolean(o.editMode);
    const allTpls = getAllSmsTemplates();
    const desiredId = o.templateId || pickDefaultTemplateForLead(lead);
    smsModalState.selectedTplId = allTpls.some((t) => t.id === desiredId)
      ? desiredId
      : (allTpls[0] ? allTpls[0].id : "tpl_missed_busy");

    const mediaItems = bridge.getMediaItems ? bridge.getMediaItems() : [];
    if (!smsModalState.attachedMediaId && mediaItems.length > 0) {
      smsModalState.attachedMediaId = "";
    }

    renderQuickSmsModal(o.prefillBody || "");
    modal.hidden = false;
  }

  function closeQuickSmsModal() {
    flushPendingSmsAutoSaveNow();
    smsModalState.editingTemplate = false;
    const modal = document.getElementById("smsTemplateModalBackdrop");
    if (modal) modal.hidden = true;
  }

  function openEditorForActiveSmsTemplate() {
    const allTpls = getAllSmsTemplates();
    const activeTpl = allTpls.find((t) => t.id === smsModalState.selectedTplId) || allTpls[0];
    if (!activeTpl) return;

    smsModalState.selectedTplId = activeTpl.id;
    smsModalState.editingTemplate = true;
    renderQuickSmsModal();

    const titleIn = document.getElementById("customSmsTitleInput");
    const viIn = document.getElementById("customSmsViInput");
    const enIn = document.getElementById("customSmsEnInput");
    if (titleIn) titleIn.value = activeTpl.shortTab || activeTpl.title || "";
    if (viIn) viIn.value = activeTpl.vi || "";
    if (enIn) enIn.value = activeTpl.en || "";

    const heading = document.getElementById("smsEditBoxHeading");
    if (heading) {
      heading.textContent = activeTpl.isCustom
        ? `✏️ Đang sửa mẫu riêng: "${activeTpl.shortTab || activeTpl.title}" (Tự động lưu)`
        : `✏️ Đang sửa mẫu gốc: "${activeTpl.shortTab || activeTpl.title}" (Tự động lưu)`;
    }

    const btnDel = document.getElementById("btnDeleteEditingSmsTpl");
    const btnReset = document.getElementById("btnResetBuiltinSmsTpl");
    if (btnDel) btnDel.hidden = !activeTpl.isCustom;
    if (btnReset) {
      const orig = BUILTIN_SMS_TEMPLATES.find((b) => b.id === activeTpl.id);
      btnReset.hidden = Boolean(activeTpl.isCustom || !orig);
    }
  }

  function createAndOpenNewCustomSmsTemplate() {
    flushPendingSmsAutoSaveNow();
    const customCount = getAllSmsTemplates().filter((t) => t.isCustom).length + 1;
    const defaultName = `Mẫu riêng #${customCount}`;
    const nowIso = new Date().toISOString();
    const newTpl = {
      id: "tpl_custom_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
      icon: "✨",
      shortTab: defaultName,
      title: defaultName,
      vi: "Chào {{ownerCall}}, em {{repName}} bên Simple Marketing US nhắn cho {{salonCall}} nè! ",
      en: "Hi {{ownerEn}}, this is {{repName}} from Simple Marketing US following up for {{salonEn}}! ",
      isCustom: true,
      updatedAt: nowIso
    };
    allSmsTemplates.push(newTpl);
    smsModalState.selectedTplId = newTpl.id;
    commitSmsTemplatesSave(true);
    openEditorForActiveSmsTemplate();
    const titleIn = document.getElementById("customSmsTitleInput");
    if (titleIn) {
      setTimeout(() => {
        titleIn.focus();
        titleIn.select();
      }, 30);
    }
    if (bridge) {
      bridge.toast(`✨ Đã tạo "${defaultName}" — bạn sửa tên & nội dung, hệ thống sẽ tự động lưu ngay!`);
    }
  }

  function renderSmsSituationTabsOnly() {
    const tabsEl = document.getElementById("smsSituationTabs");
    if (!tabsEl) return;
    const allTpls = getAllSmsTemplates();
    const activeTpl = allTpls.find((t) => t.id === smsModalState.selectedTplId) || allTpls[0];

    tabsEl.innerHTML = allTpls.map((t) => {
      const isAct = activeTpl && t.id === activeTpl.id;
      const editSpan = `<span class="sms-tpl-edit" data-edit-smstpl="${esc(t.id)}" title="Sửa mẫu này (Tự động lưu)">✏️</span>`;
      const delSpan = t.isCustom
        ? `<span class="sms-tpl-del" data-del-smstpl="${esc(t.id)}" title="Xóa mẫu tự tạo này">✕</span>`
        : "";
      return `
        <button type="button" class="sms-sit-tab ${isAct ? "active" : ""}" data-sms-tpl="${esc(t.id)}">
          <span class="sms-sit-label">${esc(t.icon || "💬")} ${esc(t.shortTab || t.title)}</span>
          ${editSpan}
          ${delSpan}
        </button>
      `;
    }).join("") + `
      <button type="button" class="sms-sit-tab sms-sit-add" id="btnSmsNewCustomTab" title="Tạo mẫu tin nhắn mới (Tự động lưu)">
        ➕ Tạo mẫu mới
      </button>
    `;
  }

  function renderQuickSmsModal(overrideDraftText) {
    if (!bridge) return;
    const lead = smsModalState.leadId ? bridge.getLeadById(smsModalState.leadId) : null;
    const allTpls = getAllSmsTemplates();
    const activeTpl = allTpls.find((t) => t.id === smsModalState.selectedTplId) || allTpls[0];
    if (activeTpl && smsModalState.selectedTplId !== activeTpl.id) {
      smsModalState.selectedTplId = activeTpl.id;
    }

    const subEl = document.getElementById("smsModalLeadSubtitle");
    if (subEl) {
      if (lead) {
        const parts = [
          lead.salonName ? `💅 ${lead.salonName}` : "Chưa có tên tiệm",
          lead.ownerName ? `👤 ${lead.ownerName}` : "Chưa có tên chủ",
          `📱 +1 ${lead._formattedPhone}`,
          lead.stateCode ? `📍 ${lead.stateCode}` : ""
        ].filter(Boolean);
        subEl.textContent = parts.join(" • ");
      } else {
        subEl.textContent = "Chế độ quản lý & chỉnh sửa mẫu tin nhắn nhanh (Mọi chỉnh sửa đều tự động lưu)";
      }
    }

    renderSmsSituationTabsOnly();
    updateSmsAutoSaveBadges("saved");

    // Language toggle state
    const btnVi = document.getElementById("btnSmsLangVi");
    const btnEn = document.getElementById("btnSmsLangEn");
    if (btnVi) btnVi.classList.toggle("active", smsModalState.lang === "vi");
    if (btnEn) btnEn.classList.toggle("active", smsModalState.lang === "en");

    const customForm = document.getElementById("smsCustomCreateBox");
    const composeBox = document.getElementById("smsComposeMainBox");
    if (customForm && composeBox) {
      customForm.hidden = !smsModalState.editingTemplate;
      composeBox.hidden = smsModalState.editingTemplate;
    }

    if (!smsModalState.editingTemplate) {
      const textarea = document.getElementById("smsPreviewTextarea");
      if (textarea) {
        const draftKey = `${smsModalState.leadId || "NO_LEAD"}__${activeTpl ? activeTpl.id : ""}__${smsModalState.lang}`;
        if (overrideDraftText) {
          textarea.value = overrideDraftText;
        } else if (!smsModalState.directAutoSaveTpl && smsLeadDrafts.has(draftKey)) {
          textarea.value = smsLeadDrafts.get(draftKey);
        } else if (activeTpl) {
          const rawBody = smsModalState.lang === "en" ? (activeTpl.en || activeTpl.vi) : (activeTpl.vi || activeTpl.en);
          textarea.value = interpolateSmsBody(rawBody, lead);
        }
      }
    }

    const chkAutoLog = document.getElementById("chkSmsAutoLog");
    if (chkAutoLog) chkAutoLog.checked = Boolean(smsModalState.autoLog);

    const chkDirectSave = document.getElementById("chkSmsAutoSaveDirect");
    if (chkDirectSave) chkDirectSave.checked = Boolean(smsModalState.directAutoSaveTpl);

    // Nút mở trực tiếp App RingCentral gửi SMS
    const btnLaunchSmsApp = document.getElementById("btnLaunchNativeSms");
    if (btnLaunchSmsApp) {
      const cfg = getVoipSettings();
      btnLaunchSmsApp.innerHTML = cfg.provider === "ringcentral_web"
        ? "🌐 Gửi qua RingCentral Web (+1)"
        : "🟠 Gửi Trực Tiếp Qua RingCentral (+1)";
      btnLaunchSmsApp.disabled = !lead;
    }

    renderSmsMediaStrip();
  }

  function renderSmsMediaStrip() {
    if (!bridge) return;
    const folders = bridge.getMediaFolders ? bridge.getMediaFolders() : [];
    const items = bridge.getMediaItems ? bridge.getMediaItems() : [];

    const folderSelect = document.getElementById("smsMediaFolderSelect");
    if (folderSelect) {
      const curF = smsModalState.mediaFolderFilter || "ALL";
      let optsHtml = `<option value="ALL" ${curF === "ALL" ? "selected" : ""}>🖼️ Tất cả Kho Ảnh (${items.length})</option>`;
      for (const f of folders) {
        const cnt = items.filter((x) => x.folderId === f.id).length;
        optsHtml += `<option value="${esc(f.id)}" ${curF === f.id ? "selected" : ""}>${esc(f.icon || "📁")} ${esc(f.name)} (${cnt})</option>`;
      }
      folderSelect.innerHTML = optsHtml;
    }

    const filteredItems = items.filter((it) => {
      if (!smsModalState.mediaFolderFilter || smsModalState.mediaFolderFilter === "ALL") return true;
      return it.folderId === smsModalState.mediaFolderFilter;
    });

    const stripEl = document.getElementById("smsMediaThumbsStrip");
    const selectedPreviewEl = document.getElementById("smsSelectedImageBar");
    const btnCopyImg = document.getElementById("btnSmsCopySelectedImage");

    const selectedItem = items.find((x) => x.id === smsModalState.attachedMediaId) || null;
    if (!selectedItem) smsModalState.attachedMediaId = "";

    if (stripEl) {
      if (filteredItems.length === 0) {
        stripEl.innerHTML = `
          <div class="sms-media-empty">
            Chưa có ảnh Poster/Bảng giá trong mục này — bấm <strong>"🖼️ Mở Kho Ảnh"</strong> góc phải để tải ảnh lên (hỗ trợ dán Ctrl+V).
          </div>
        `;
      } else {
        stripEl.innerHTML = filteredItems.slice(0, 24).map((it) => {
          const isSel = it.id === smsModalState.attachedMediaId;
          return `
            <button type="button" class="sms-media-thumb ${isSel ? "is-selected" : ""}" data-pick-sms-img="${esc(it.id)}" title="${esc(it.name)}">
              <img src="${it.dataUrl}" alt="${esc(it.name)}" loading="lazy" />
              <span>${isSel ? "✓ " : ""}${esc(it.name)}</span>
            </button>
          `;
        }).join("");
      }
    }

    if (selectedPreviewEl) {
      if (selectedItem) {
        selectedPreviewEl.hidden = false;
        selectedPreviewEl.innerHTML = `
          <div class="sms-sel-img-left">
            <img src="${selectedItem.dataUrl}" alt="${esc(selectedItem.name)}" />
            <div>
              <strong>🖼️ Ảnh đính kèm: ${esc(selectedItem.name)}</strong>
              <span>Bấm "🖼️ Copy Ảnh Đính Kèm" rồi nhấn Ctrl + V vào Zalo / RingCentral / iMessage để gửi kèm tin nhắn!</span>
            </div>
          </div>
          <button type="button" class="btn btn-ghost btn-xs" id="btnClearSmsSelectedImg">✕ Bỏ chọn ảnh</button>
        `;
      } else {
        selectedPreviewEl.hidden = true;
        selectedPreviewEl.innerHTML = "";
      }
    }

    if (btnCopyImg) {
      btnCopyImg.hidden = !selectedItem;
    }
  }

  async function recordSmsLogIfEnabled(actionPrefix) {
    if (!smsModalState.autoLog || !smsModalState.leadId || !bridge) return;
    const allTpls = getAllSmsTemplates();
    const activeTpl = allTpls.find((t) => t.id === smsModalState.selectedTplId);
    const tplLabel = activeTpl ? (activeTpl.shortTab || activeTpl.title) : "Tin nhắn Follow-up";
    const items = bridge.getMediaItems ? bridge.getMediaItems() : [];
    const selImg = items.find((x) => x.id === smsModalState.attachedMediaId);
    const imgSuffix = selImg ? ` (Kèm ảnh: ${selImg.name})` : "";
    await bridge.appendQuickLog(
      smsModalState.leadId,
      `💬 ${actionPrefix} mẫu [${tplLabel} - ${smsModalState.lang === "en" ? "EN" : "VI"}]${imgSuffix}`,
      true
    );
  }

  // ==================== 3. VOICE-TO-TEXT (GHI CHÚ CUỘC GỌI BẰNG GIỌNG NÓI) ====================
  function getVoiceLang() {
    return localStorage.getItem(LS_VOICE_LANG) || "vi-VN";
  }

  function setVoiceLang(langCode) {
    localStorage.setItem(LS_VOICE_LANG, langCode);
    refreshVoiceUiState();
    if (isListening) {
      stopVoiceDictation(false);
      setTimeout(() => startVoiceDictation(activeVoiceTargetId), 160);
    }
  }

  function isVoiceAutoSaveEnabled() {
    return localStorage.getItem(LS_VOICE_AUTOSAVE) === "1";
  }

  function refreshVoiceUiState() {
    const lang = getVoiceLang();
    const btnDictate = document.getElementById("btnVoiceDictate");
    const btnLang = document.getElementById("btnVoiceLangToggle");
    const statusBar = document.getElementById("voiceStatusBanner");
    const chkAuto = document.getElementById("chkVoiceAutoSaveLog");

    if (btnLang) {
      btnLang.innerHTML = lang === "en-US" ? "🇺🇸 Giọng: English" : "🇻🇳 Giọng: Tiếng Việt";
      btnLang.title = "Bấm để chuyển ngôn ngữ nhận diện giọng nói (Tiếng Việt ↔ Tiếng Anh)";
    }
    if (chkAuto) {
      chkAuto.checked = isVoiceAutoSaveEnabled();
    }
    if (btnDictate) {
      btnDictate.classList.toggle("is-recording", isListening);
      btnDictate.innerHTML = isListening
        ? "⏹️ Dừng nói"
        : "🎙️ Nói ghi chú";
    }
    if (statusBar) {
      statusBar.hidden = !isListening;
      if (isListening) {
        statusBar.innerHTML = `
          <span class="voice-pulse-dot"></span>
          <span><strong>Đang nghe (${lang === "en-US" ? "English" : "Tiếng Việt"})...</strong> Đọc thẳng kết quả cuộc gọi, hệ thống tự gõ thành chữ!</span>
        `;
      }
    }
  }

  function startVoiceDictation(targetInputId) {
    const SpeechAPI = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechAPI) {
      if (bridge) {
        bridge.toast("⚠️ Trình duyệt này chưa hỗ trợ nhận diện giọng nói trực tiếp — hãy mở bằng Google Chrome hoặc Microsoft Edge!");
      }
      return;
    }

    if (isListening) {
      stopVoiceDictation(true);
      return;
    }

    const targetEl = document.getElementById(targetInputId || "drawerNoteInput");
    if (!targetEl) return;

    activeVoiceTargetId = targetEl.id;
    voiceBaseText = (targetEl.value || "").trim();
    voiceFinalAccum = "";

    try {
      speechRec = new SpeechAPI();
      speechRec.lang = getVoiceLang();
      speechRec.continuous = true;
      speechRec.interimResults = true;

      speechRec.onstart = () => {
        isListening = true;
        refreshVoiceUiState();
      };

      speechRec.onresult = (event) => {
        let interimTranscript = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            voiceFinalAccum += (voiceFinalAccum ? " " : "") + piece.trim();
          } else {
            interimTranscript += piece;
          }
        }
        const spokenTotal = [voiceFinalAccum, interimTranscript.trim()].filter(Boolean).join(" ");
        const combined = [voiceBaseText, spokenTotal].filter(Boolean).join(voiceBaseText ? " • " : "");
        const elNow = document.getElementById(activeVoiceTargetId);
        if (elNow) {
          elNow.value = combined;
          elNow.dispatchEvent(new Event("input", { bubbles: true }));
        }
      };

      speechRec.onerror = (ev) => {
        isListening = false;
        refreshVoiceUiState();
        if (ev && ev.error === "not-allowed" && bridge) {
          bridge.toast("🎙️ Vui lòng bấm 'Cho phép (Allow)' quyền Micro trên thanh địa chỉ trình duyệt để nói ghi chú!");
        }
      };

      speechRec.onend = () => {
        const wasListening = isListening;
        isListening = false;
        refreshVoiceUiState();
        if (wasListening && activeVoiceTargetId === "drawerNoteInput" && isVoiceAutoSaveEnabled()) {
          const noteEl = document.getElementById("drawerNoteInput");
          if (noteEl && noteEl.value.trim() && bridge && bridge.saveActiveDrawerCallLog) {
            bridge.saveActiveDrawerCallLog();
          }
        }
      };

      speechRec.start();
    } catch (err) {
      isListening = false;
      refreshVoiceUiState();
      if (bridge) bridge.toast("⚠️ Không thể bật Micro: " + (err.message || err));
    }
  }

  function stopVoiceDictation(allowAutoSave) {
    if (!allowAutoSave) {
      isListening = false;
    }
    if (speechRec) {
      try { speechRec.stop(); } catch (_) {}
      speechRec = null;
    }
    isListening = false;
    refreshVoiceUiState();
  }

  // ==================== 4. AI NEXT-BEST-ACTION TRONG HỒ SƠ KHÁCH HÀNG ====================
  function renderDrawerNbaSection(lead) {
    const slot = document.getElementById("drawerNbaResultBox");
    const btnRun = document.getElementById("btnRunLeadNba");
    if (!slot) return;

    if (!lead) {
      slot.hidden = true;
      slot.innerHTML = "";
      return;
    }

    const cached = nbaCacheByLeadId.get(lead.id);
    if (!cached) {
      slot.hidden = true;
      slot.innerHTML = "";
      if (btnRun) {
        btnRun.innerHTML = "✨ AI Đọc Lịch Sử &amp; Gợi Ý Mở Lời Chốt";
        btnRun.disabled = false;
      }
      return;
    }

    if (btnRun) {
      btnRun.innerHTML = "🔄 Phân tích lại";
      btnRun.disabled = false;
    }

    slot.hidden = false;
    slot.innerHTML = `
      <div class="nba-card-inner">
        <div class="nba-engine-row">
          <span class="nba-engine-pill">${esc(cached.engineLabel || "💎 Gemini AI")}</span>
          <span class="nba-meta-hint">Đã đọc ${lead.callCount || (lead.callLogs ? lead.callLogs.length : 0)} lần gọi &amp; ${(lead.tags || []).length} Quick Tags</span>
        </div>

        <div class="nba-block nba-insight">
          <div class="nba-block-title">🎯 Điểm mấu chốt từ lịch sử gọi</div>
          <p>${esc(cached.analysis)}</p>
        </div>

        <div class="nba-block nba-opening">
          <div class="nba-block-head">
            <div class="nba-block-title">🗣️ Lần gọi lại này nên mở lời thế nào để chốt?</div>
            <button type="button" class="btn-nba-mini" data-nba-act="copy-script">📋 Copy lời mở đầu</button>
          </div>
          <div class="nba-script-quote">${esc(cached.openingScript)}</div>
        </div>

        <div class="nba-block nba-sms">
          <div class="nba-block-head">
            <div class="nba-block-title">💬 Tin nhắn SMS / Email cá nhân hóa đi kèm</div>
            <div class="nba-mini-btns">
              <button type="button" class="btn-nba-mini" data-nba-act="copy-sms">📋 Copy SMS</button>
              <button type="button" class="btn-nba-mini is-aqua" data-nba-act="open-sms-modal">💬 Mở kèm Kho Ảnh</button>
              <button type="button" class="btn-nba-mini is-purple" data-nba-act="open-email-modal">✉️ Đưa vào Mail</button>
            </div>
          </div>
          <div class="nba-sms-quote">${esc(cached.smsText)}</div>
        </div>
      </div>
    `;
  }

  async function runLeadNextBestAction() {
    if (!bridge || !window.SimpleCRMAISupport || !window.SimpleCRMAISupport.analyzeLeadNextBestAction) return;
    const leadId = bridge.getActiveDrawerLeadId();
    const lead = leadId ? bridge.getLeadById(leadId) : null;
    if (!lead) return;

    const btnRun = document.getElementById("btnRunLeadNba");
    const slot = document.getElementById("drawerNbaResultBox");
    if (btnRun) {
      btnRun.disabled = true;
      btnRun.innerHTML = "⏳ AI đang đọc lịch sử gọi...";
    }
    if (slot) {
      slot.hidden = false;
      slot.innerHTML = `<div class="nba-loading">🤖 Đang tổng hợp toàn bộ lịch sử gọi, Quick Tags &amp; kịch bản chốt cho <strong>${esc(lead.salonName || lead._formattedPhone)}</strong>...</div>`;
    }

    const res = await window.SimpleCRMAISupport.analyzeLeadNextBestAction(lead);
    if (res) {
      nbaCacheByLeadId.set(lead.id, res);
    }
    renderDrawerNbaSection(lead);
  }

  // ==================== 5. GHI ÂM CUỘC GỌI CHỐT HAY (ĐÀO TẠO SALE & NẠP CHO AI SUPPORT) ====================
  function isDirectAudioUrl(url) {
    return /\.(mp3|wav|m4a|ogg|aac|webm)(\?.*)?$/i.test(String(url || "").trim());
  }

  function pushRecordingIntoAiKnowledge(lead, rec) {
    const kb = window.SimpleCRMSalesKB;
    if (!kb || typeof kb.addCustomDoc !== "function") return null;

    const salonInfo = [
      lead && lead.salonName ? `Tiệm: ${lead.salonName}` : "",
      lead && lead.ownerName ? `Chủ: ${lead.ownerName}` : "",
      lead && lead._formattedPhone ? `SĐT: ${lead._formattedPhone}` : "",
      lead && lead.stateCode ? `Bang: ${lead.stateCode}` : "",
      lead && lead.dealPackage ? `Gói chốt: ${lead.dealPackage} ($${lead.dealValue || 0})` : ""
    ].filter(Boolean).join(" | ");

    const recentNotes = lead && Array.isArray(lead.callLogs) && lead.callLogs.length > 0
      ? lead.callLogs.slice(0, 4).map((g) => `- ${g.note}`).join("\n")
      : "";

    const docTitle = `🎧 [Ghi âm chốt mẫu] ${rec.title || (lead && lead.salonName) || "Cuộc gọi thực chiến"}`;
    const docContent = [
      `TÌNH HUỐNG CUỘC GỌI THỰC CHIẾN (${rec.rep || "Sale"}): ${rec.title || ""}`,
      salonInfo ? `THÔNG TIN KHÁCH HÀNG: ${salonInfo}` : "",
      `LINK GHI ÂM RINGCENTRAL / VOIP: ${rec.url}`,
      rec.note ? `BÀI HỌC & LỜI THOẠI CHỐT ĐẮT GIÁ:\n${rec.note}` : "",
      recentNotes ? `BỐI CẢNH LỊCH SỬ CUỘC GỌI:\n${recentNotes}` : ""
    ].filter(Boolean).join("\n\n");

    const added = kb.addCustomDoc({
      title: docTitle,
      content: docContent,
      fileType: "audio_recording",
      fileName: rec.url
    });

    if (window.SimpleCRMAISupport && typeof window.SimpleCRMAISupport.refreshKnowledgeUI === "function") {
      window.SimpleCRMAISupport.refreshKnowledgeUI();
    }
    return added;
  }

  function renderDrawerRecordingsSection(lead) {
    const countEl = document.getElementById("drawerRecCountBadge");
    const listEl = document.getElementById("drawerRecordingsList");
    if (!listEl) return;

    const recs = (lead && Array.isArray(lead.callRecordings)) ? lead.callRecordings : [];
    if (countEl) countEl.textContent = `${recs.length} file`;

    if (recs.length === 0) {
      listEl.innerHTML = `
        <div class="rec-empty-hint">
          Chưa có link ghi âm nào cho khách này. Dán link ghi âm từ <strong>RingCentral / Google Drive</strong> của các cuộc gọi chốt hay để đào tạo Sale mới &amp; nạp cho AI học!
        </div>
      `;
      return;
    }

    listEl.innerHTML = recs.map((rc) => {
      const audioPlayer = isDirectAudioUrl(rc.url)
        ? `<audio controls preload="none" src="${esc(rc.url)}" class="rec-audio-player"></audio>`
        : "";
      const aiTag = rc.pushedToAi
        ? `<span class="rec-ai-synced-pill">🤖 Đã nạp AI Support</span>`
        : `<button type="button" class="btn-rec-mini is-ai" data-rec-act="push-ai" data-rec-id="${esc(rc.id)}">🤖 Nạp vào AI Support</button>`;

      return `
        <div class="rec-item-card">
          <div class="rec-item-top">
            <div>
              <strong class="rec-item-title">🎧 ${esc(rc.title || "Ghi âm cuộc gọi thực chiến")}</strong>
              <div class="rec-item-meta">👤 ${esc(rc.rep || "Sale")} • ${esc(formatDateTimeShort(rc.at))}</div>
            </div>
            <div class="rec-item-actions">
              <a href="${esc(rc.url)}" target="_blank" rel="noopener noreferrer" class="btn-rec-mini is-play">▶️ Mở nghe ↗</a>
              ${aiTag}
              <button type="button" class="btn-rec-mini is-del" data-rec-act="delete" data-rec-id="${esc(rc.id)}" title="Xóa link ghi âm này">🗑️</button>
            </div>
          </div>
          ${rc.note ? `<div class="rec-item-note">${esc(rc.note)}</div>` : ""}
          ${audioPlayer}
        </div>
      `;
    }).join("");
  }

  function collectAllRecordingsAcrossCrm() {
    if (!bridge) return [];
    const allLeads = bridge.getAllLeads() || [];
    const out = [];
    for (let i = 0; i < allLeads.length; i++) {
      const l = allLeads[i];
      if (Array.isArray(l.callRecordings) && l.callRecordings.length > 0) {
        for (const rc of l.callRecordings) {
          if (rc && rc.url) {
            out.push({ lead: l, rec: rc });
          }
        }
      }
    }
    out.sort((a, b) => String(b.rec.at || "").localeCompare(String(a.rec.at || "")));
    return out;
  }

  function openRecordingsTrainingHub() {
    const modal = document.getElementById("recordingsHubModalBackdrop");
    if (!modal) return;
    renderRecordingsTrainingHub("");
    modal.hidden = false;
  }

  function closeRecordingsTrainingHub() {
    const modal = document.getElementById("recordingsHubModalBackdrop");
    if (modal) modal.hidden = true;
  }

  function renderRecordingsTrainingHub(query) {
    const listEl = document.getElementById("recordingsHubList");
    const countBadge = document.getElementById("recordingsHubTotalBadge");
    if (!listEl) return;

    const all = collectAllRecordingsAcrossCrm();
    if (countBadge) countBadge.textContent = `${all.length} cuộc gọi mẫu`;

    const q = (query || "").trim().toLowerCase();
    const filtered = q
      ? all.filter(({ lead, rec }) => {
          const hay = `${rec.title || ""} ${rec.note || ""} ${rec.rep || ""} ${lead.salonName || ""} ${lead.ownerName || ""} ${lead.phone || ""}`.toLowerCase();
          return hay.includes(q);
        })
      : all;

    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state" style="padding:32px 18px;">
          <div class="empty-icon">🎧</div>
          <h3>${q ? "Không tìm thấy file ghi âm khớp từ khóa" : "Chưa có ghi âm cuộc gọi chốt mẫu nào"}</h3>
          <p>Mở bất kỳ hồ sơ khách hàng nào → mục <strong>"🎧 Ghi âm cuộc gọi RingCentral &amp; Đào tạo Sale"</strong> → dán link ghi âm để xây dựng thư viện đào tạo thực chiến cho đội Sale &amp; AI Support!</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = filtered.map(({ lead, rec }) => {
      const salonLabel = lead.salonName ? `${lead.salonName} (${lead._formattedPhone})` : lead._formattedPhone;
      const audioHtml = isDirectAudioUrl(rec.url)
        ? `<audio controls preload="none" src="${esc(rec.url)}" class="rec-audio-player"></audio>`
        : "";
      return `
        <article class="rechub-card">
          <div class="rechub-top">
            <div>
              <div class="rechub-title">🎧 ${esc(rec.title || "Cuộc gọi chốt mẫu")}</div>
              <div class="rechub-sub">
                <strong>👩‍💼 Sale: ${esc(rec.rep || "Leon")}</strong>
                <span>• Khách: ${esc(salonLabel)} (${esc(lead.stateCode || "US")})</span>
                ${lead.dealValue ? `<span>• 🎉 HĐ: $${Number(lead.dealValue).toLocaleString("en-US")}</span>` : ""}
                <span>• ${esc(formatDateTimeShort(rec.at))}</span>
              </div>
            </div>
            <div class="rechub-actions">
              <a href="${esc(rec.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-soft-blue btn-xs">▶️ Nghe Ghi Âm ↗</a>
              <button type="button" class="btn btn-soft-aqua btn-xs" data-hub-push-ai="${esc(rec.id)}" data-hub-lead="${esc(lead.id)}">
                ${rec.pushedToAi ? "✓ Đã nạp AI (Nạp lại)" : "🤖 Nạp cho AI học"}
              </button>
              <button type="button" class="btn btn-ghost btn-xs" data-hub-open-lead="${esc(lead.id)}">📂 Mở hồ sơ khách</button>
            </div>
          </div>
          ${rec.note ? `<div class="rechub-note">💡 <strong>Bài học / Lời thoại chốt:</strong> ${esc(rec.note)}</div>` : ""}
          ${audioHtml}
        </article>
      `;
    }).join("");
  }

  // ==================== EVENT BINDINGS ====================
  function bindEvents() {
    // 1. VoIP / RingCentral Modal
    const btnOpenVoip = document.getElementById("btnOpenVoipSettings");
    const btnDrawerVoip = document.getElementById("btnDrawerVoipConfig");
    const btnCloseVoip = document.getElementById("btnCloseVoipModal");
    const btnSaveVoip = document.getElementById("btnSaveVoipModal");
    const voipBackdrop = document.getElementById("voipModalBackdrop");
    const voipList = document.getElementById("voipProvidersList");

    if (btnOpenVoip) btnOpenVoip.addEventListener("click", openVoipModal);
    if (btnDrawerVoip) btnDrawerVoip.addEventListener("click", openVoipModal);
    if (btnCloseVoip) btnCloseVoip.addEventListener("click", closeVoipModal);
    if (voipBackdrop) {
      voipBackdrop.addEventListener("click", (e) => {
        if (e.target === voipBackdrop) closeVoipModal();
      });
    }
    if (voipList) {
      voipList.addEventListener("change", (e) => {
        const radio = e.target.closest('input[name="voipProviderRadio"]');
        if (!radio) return;
        voipList.querySelectorAll(".voip-option-card").forEach((c) => {
          c.classList.toggle("is-selected", c.dataset.voipCard === radio.value);
        });
        const customWrap = document.getElementById("voipCustomUriWrap");
        if (customWrap) customWrap.hidden = radio.value !== "custom_uri";
      });
    }
    if (btnSaveVoip) {
      btnSaveVoip.addEventListener("click", () => {
        const checked = document.querySelector('input[name="voipProviderRadio"]:checked');
        const prov = checked ? checked.value : "ringcentral_app";
        const chkCopy = document.getElementById("chkVoipAutoCopy");
        const customInput = document.getElementById("voipCustomUriInput");
        const smsProtoSel = document.getElementById("voipSmsProtocolSelect");
        const saved = saveVoipSettings({
          provider: prov,
          smsProtocol: (smsProtoSel && smsProtoSel.value) || "rcapp_sms_new",
          autoCopyPlus1: chkCopy ? chkCopy.checked : true,
          customUriTemplate: (customInput && customInput.value.trim()) || "callto:{e164}"
        });
        closeVoipModal();
        const meta = getProviderMeta(saved.provider);
        if (bridge) {
          bridge.toast(`${meta.badgeIcon} Đã đặt đầu gọi mặc định: ${meta.shortLabel}!`);
          if (bridge.rerenderTable) bridge.rerenderTable();
        }
      });
    }

    // Drawer Big Call Link uses VoIP engine
    const drawerCallLink = document.getElementById("drawerCallLink");
    if (drawerCallLink) {
      drawerCallLink.addEventListener("click", (e) => {
        if (!bridge) return;
        const lid = bridge.getActiveDrawerLeadId();
        const lead = lid ? bridge.getLeadById(lid) : null;
        if (lead) triggerVoipCall(lead, e);
      });
    }

    // 2. Quick SMS / Zalo Follow-up Templates Modal
    const btnDrawerSms = document.getElementById("drawerSmsLink");
    if (btnDrawerSms) {
      btnDrawerSms.addEventListener("click", (e) => {
        e.preventDefault();
        const lid = bridge ? bridge.getActiveDrawerLeadId() : null;
        openQuickSmsModal(lid);
      });
    }
    const btnHeaderSms = document.getElementById("btnOpenSmsTemplatesHeader");
    if (btnHeaderSms) {
      btnHeaderSms.addEventListener("click", () => {
        const lid = bridge ? bridge.getActiveDrawerLeadId() : null;
        openQuickSmsModal(lid);
      });
    }

    const smsBackdrop = document.getElementById("smsTemplateModalBackdrop");
    const btnCloseSms = document.getElementById("btnCloseSmsModal");
    if (btnCloseSms) btnCloseSms.addEventListener("click", closeQuickSmsModal);
    if (smsBackdrop) {
      smsBackdrop.addEventListener("click", (e) => {
        if (e.target === smsBackdrop) closeQuickSmsModal();
      });
    }

    const smsTabs = document.getElementById("smsSituationTabs");
    if (smsTabs) {
      smsTabs.addEventListener("click", (e) => {
        const delBtn = e.target.closest("[data-del-smstpl]");
        if (delBtn) {
          e.stopPropagation();
          const delId = delBtn.dataset.delSmstpl;
          const target = allSmsTemplates.find((t) => t.id === delId);
          if (target && !window.confirm(`Xóa mẫu tin nhắn "${target.shortTab || target.title}"?`)) return;
          deletedSmsTplIds[delId] = new Date().toISOString();
          allSmsTemplates = allSmsTemplates.filter((t) => t.id !== delId);
          commitSmsTemplatesSave(true);
          if (smsModalState.selectedTplId === delId) {
            smsModalState.selectedTplId = allSmsTemplates[0] ? allSmsTemplates[0].id : "tpl_missed_busy";
            smsModalState.editingTemplate = false;
          }
          renderQuickSmsModal();
          if (bridge) bridge.toast("🗑️ Đã xóa mẫu tin nhắn.");
          return;
        }
        const editIcon = e.target.closest("[data-edit-smstpl]");
        if (editIcon) {
          e.stopPropagation();
          flushPendingSmsAutoSaveNow();
          smsModalState.selectedTplId = editIcon.dataset.editSmstpl;
          openEditorForActiveSmsTemplate();
          return;
        }
        if (e.target.closest("#btnSmsNewCustomTab")) {
          createAndOpenNewCustomSmsTemplate();
          return;
        }
        const tabBtn = e.target.closest("[data-sms-tpl]");
        if (tabBtn) {
          flushPendingSmsAutoSaveNow();
          const nextId = tabBtn.dataset.smsTpl;
          const wasEditing = smsModalState.editingTemplate;
          smsModalState.selectedTplId = nextId;
          if (wasEditing) {
            openEditorForActiveSmsTemplate();
          } else {
            renderQuickSmsModal();
          }
        }
      });
    }

    const btnEditActiveTpl = document.getElementById("btnEditActiveSmsTpl");
    if (btnEditActiveTpl) {
      btnEditActiveTpl.addEventListener("click", () => {
        flushPendingSmsAutoSaveNow();
        openEditorForActiveSmsTemplate();
      });
    }

    const btnVi = document.getElementById("btnSmsLangVi");
    const btnEn = document.getElementById("btnSmsLangEn");
    if (btnVi) {
      btnVi.addEventListener("click", () => {
        flushPendingSmsAutoSaveNow();
        smsModalState.lang = "vi";
        renderQuickSmsModal();
      });
    }
    if (btnEn) {
      btnEn.addEventListener("click", () => {
        flushPendingSmsAutoSaveNow();
        smsModalState.lang = "en";
        renderQuickSmsModal();
      });
    }

    const chkSmsLog = document.getElementById("chkSmsAutoLog");
    if (chkSmsLog) {
      chkSmsLog.addEventListener("change", () => {
        smsModalState.autoLog = chkSmsLog.checked;
      });
    }

    const chkDirectSave = document.getElementById("chkSmsAutoSaveDirect");
    if (chkDirectSave) {
      chkDirectSave.addEventListener("change", () => {
        smsModalState.directAutoSaveTpl = chkDirectSave.checked;
        try {
          localStorage.setItem(LS_DIRECT_AUTOSAVE_PREF, chkDirectSave.checked ? "1" : "0");
        } catch (_) {}
      });
    }

    // Gõ trực tiếp vào ô nội dung #smsPreviewTextarea -> Tự động lưu thẳng vào mẫu đang chọn!
    const previewTa = document.getElementById("smsPreviewTextarea");
    if (previewTa) {
      previewTa.addEventListener("input", () => {
        const activeTpl = allSmsTemplates.find((t) => t.id === smsModalState.selectedTplId);
        if (!activeTpl) return;
        const lead = (smsModalState.leadId && bridge) ? bridge.getLeadById(smsModalState.leadId) : null;
        const draftKey = `${smsModalState.leadId || "NO_LEAD"}__${activeTpl.id}__${smsModalState.lang}`;
        smsLeadDrafts.set(draftKey, previewTa.value);

        if (smsModalState.directAutoSaveTpl) {
          const templatedText = reverseInterpolateEditedPreview(previewTa.value, lead, smsModalState.lang);
          if (smsModalState.lang === "en") {
            activeTpl.en = templatedText;
          } else {
            activeTpl.vi = templatedText;
          }
          if (!activeTpl.isCustom) activeTpl.isEditedBuiltin = true;
          activeTpl.updatedAt = new Date().toISOString();
          scheduleSmsTemplateAutoSave(false);
        }
      });
      previewTa.addEventListener("blur", () => {
        flushPendingSmsAutoSaveNow();
      });
    }

    const folderSelect = document.getElementById("smsMediaFolderSelect");
    if (folderSelect) {
      folderSelect.addEventListener("change", () => {
        smsModalState.mediaFolderFilter = folderSelect.value || "ALL";
        renderSmsMediaStrip();
      });
    }

    const btnOpenGalleryFromSms = document.getElementById("btnSmsOpenFullGallery");
    if (btnOpenGalleryFromSms) {
      btnOpenGalleryFromSms.addEventListener("click", () => {
        if (bridge && bridge.openGallery) bridge.openGallery();
      });
    }

    const stripEl = document.getElementById("smsMediaThumbsStrip");
    if (stripEl) {
      stripEl.addEventListener("click", (e) => {
        const thumb = e.target.closest("[data-pick-sms-img]");
        if (!thumb) return;
        const imgId = thumb.dataset.pickSmsImg;
        smsModalState.attachedMediaId = (smsModalState.attachedMediaId === imgId) ? "" : imgId;
        renderSmsMediaStrip();
      });
    }

    const selImgBar = document.getElementById("smsSelectedImageBar");
    if (selImgBar) {
      selImgBar.addEventListener("click", (e) => {
        if (e.target.closest("#btnClearSmsSelectedImg")) {
          smsModalState.attachedMediaId = "";
          renderSmsMediaStrip();
        }
      });
    }

    const btnCopySmsText = document.getElementById("btnSmsCopyTextNow");
    if (btnCopySmsText) {
      btnCopySmsText.addEventListener("click", async () => {
        const ta = document.getElementById("smsPreviewTextarea");
        const text = (ta && ta.value || "").trim();
        if (!text) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
        }
        await recordSmsLogIfEnabled("Đã copy tin nhắn SMS/Zalo");
        if (bridge) bridge.toast("📋 Đã copy nội dung tin nhắn vào Clipboard!");
      });
    }

    const btnCopySmsImg = document.getElementById("btnSmsCopySelectedImage");
    if (btnCopySmsImg) {
      btnCopySmsImg.addEventListener("click", async () => {
        if (!bridge || !smsModalState.attachedMediaId) return;
        const items = bridge.getMediaItems ? bridge.getMediaItems() : [];
        const item = items.find((x) => x.id === smsModalState.attachedMediaId);
        if (item && bridge.copyMediaImage) {
          await bridge.copyMediaImage(item);
        }
      });
    }

    const btnLaunchSms = document.getElementById("btnLaunchNativeSms");
    if (btnLaunchSms) {
      btnLaunchSms.addEventListener("click", async (e) => {
        if (!bridge || !smsModalState.leadId) {
          if (bridge && bridge.toast) bridge.toast("ℹ️ Hãy bấm mở Mẫu SMS từ 1 dòng khách hàng để điền sẵn SĐT gửi qua RingCentral.");
          return;
        }
        const lead = bridge.getLeadById(smsModalState.leadId);
        if (!lead) return;
        const ta = document.getElementById("smsPreviewTextarea");
        const text = (ta && ta.value || "").trim();
        // Kích hoạt mở App RingCentral đồng bộ NGAY trong user gesture trước khi ghi log IndexedDB
        launchRingCentralSmsDirect(lead, text, e);
        await recordSmsLogIfEnabled("Đã gửi SMS qua RingCentral");
      });
    }

    // Live Auto-Save Editor cho mọi Mẫu SMS (cả Mẫu mới & 5 Mẫu gốc)
    const titleIn = document.getElementById("customSmsTitleInput");
    const viIn = document.getElementById("customSmsViInput");
    const enIn = document.getElementById("customSmsEnInput");

    const syncActiveTemplateFromEditorInputs = (immediate) => {
      const activeTpl = allSmsTemplates.find((t) => t.id === smsModalState.selectedTplId);
      if (!activeTpl) return;
      const nextTitle = (titleIn && titleIn.value || "").trim() || activeTpl.shortTab || "Mẫu tin nhắn";
      const nextVi = viIn ? viIn.value : activeTpl.vi;
      const nextEn = enIn ? enIn.value : activeTpl.en;

      activeTpl.shortTab = nextTitle;
      activeTpl.title = nextTitle;
      activeTpl.vi = nextVi;
      activeTpl.en = nextEn || nextVi;
      if (!activeTpl.isCustom) activeTpl.isEditedBuiltin = true;
      activeTpl.updatedAt = new Date().toISOString();

      renderSmsSituationTabsOnly();
      scheduleSmsTemplateAutoSave(Boolean(immediate));
    };

    for (const editorField of [titleIn, viIn, enIn]) {
      if (!editorField) continue;
      if (editorField === viIn || editorField === enIn) {
        editorField.addEventListener("focus", () => {
          smsModalState.lastFocusedEditorId = editorField.id;
        });
      }
      editorField.addEventListener("input", () => syncActiveTemplateFromEditorInputs(false));
      editorField.addEventListener("blur", () => flushPendingSmsAutoSaveNow());
    }

    // Chèn nhanh biến {{ownerCall}}, {{salonCall}}... vào vị trí con trỏ
    const customBox = document.getElementById("smsCustomCreateBox");
    if (customBox) {
      customBox.addEventListener("click", (e) => {
        const chip = e.target.closest("[data-insert-smsvar]");
        if (!chip) return;
        const token = chip.dataset.insertSmsvar || "";
        const targetField = document.getElementById(smsModalState.lastFocusedEditorId) || viIn;
        if (!targetField) return;
        const start = targetField.selectionStart ?? targetField.value.length;
        const end = targetField.selectionEnd ?? targetField.value.length;
        targetField.value = targetField.value.slice(0, start) + token + targetField.value.slice(end);
        targetField.focus();
        const cursor = start + token.length;
        targetField.setSelectionRange(cursor, cursor);
        syncActiveTemplateFromEditorInputs(false);
      });
    }

    const btnDeleteEditing = document.getElementById("btnDeleteEditingSmsTpl");
    if (btnDeleteEditing) {
      btnDeleteEditing.addEventListener("click", () => {
        const activeTpl = allSmsTemplates.find((t) => t.id === smsModalState.selectedTplId);
        if (!activeTpl || !activeTpl.isCustom) return;
        if (!window.confirm(`Xóa mẫu tin nhắn "${activeTpl.shortTab || activeTpl.title}"?`)) return;
        deletedSmsTplIds[activeTpl.id] = new Date().toISOString();
        allSmsTemplates = allSmsTemplates.filter((t) => t.id !== activeTpl.id);
        smsModalState.editingTemplate = false;
        smsModalState.selectedTplId = allSmsTemplates[0] ? allSmsTemplates[0].id : "tpl_missed_busy";
        commitSmsTemplatesSave(true);
        renderQuickSmsModal();
        if (bridge) bridge.toast("🗑️ Đã xóa mẫu tin nhắn.");
      });
    }

    const btnResetBuiltin = document.getElementById("btnResetBuiltinSmsTpl");
    if (btnResetBuiltin) {
      btnResetBuiltin.addEventListener("click", () => {
        const activeTpl = allSmsTemplates.find((t) => t.id === smsModalState.selectedTplId);
        const orig = activeTpl ? BUILTIN_SMS_TEMPLATES.find((b) => b.id === activeTpl.id) : null;
        if (!activeTpl || !orig) return;
        if (!window.confirm(`Khôi phục nội dung mặc định ban đầu cho mẫu "${orig.shortTab}"?`)) return;
        activeTpl.shortTab = orig.shortTab;
        activeTpl.title = orig.title;
        activeTpl.vi = orig.vi;
        activeTpl.en = orig.en;
        activeTpl.isEditedBuiltin = false;
        activeTpl.updatedAt = new Date().toISOString();
        commitSmsTemplatesSave(true);
        openEditorForActiveSmsTemplate();
        if (bridge) bridge.toast(`↺ Đã khôi phục mẫu "${orig.shortTab}" về mặc định!`);
      });
    }

    const btnSaveCustomSms = document.getElementById("btnSaveCustomSms");
    if (btnSaveCustomSms) {
      btnSaveCustomSms.addEventListener("click", () => {
        syncActiveTemplateFromEditorInputs(true);
        smsModalState.editingTemplate = false;
        renderQuickSmsModal();
        if (bridge) bridge.toast("✅ Đã lưu mẫu tin nhắn thành công!");
      });
    }

    // 3. Voice-to-Text Events
    const btnDictate = document.getElementById("btnVoiceDictate");
    const btnLangToggle = document.getElementById("btnVoiceLangToggle");
    const chkVoiceAuto = document.getElementById("chkVoiceAutoSaveLog");
    const btnRecNoteVoice = document.getElementById("btnRecSummaryVoice");

    if (btnDictate) {
      btnDictate.addEventListener("click", () => startVoiceDictation("drawerNoteInput"));
    }
    if (btnRecNoteVoice) {
      btnRecNoteVoice.addEventListener("click", () => startVoiceDictation("recNoteInput"));
    }
    if (btnLangToggle) {
      btnLangToggle.addEventListener("click", () => {
        const next = getVoiceLang() === "vi-VN" ? "en-US" : "vi-VN";
        setVoiceLang(next);
        if (bridge) {
          bridge.toast(next === "en-US"
            ? "🇺🇸 Đã chuyển nhận diện giọng nói sang Tiếng Anh (en-US)"
            : "🇻🇳 Đã chuyển nhận diện giọng nói sang Tiếng Việt (vi-VN)");
        }
      });
    }
    if (chkVoiceAuto) {
      chkVoiceAuto.addEventListener("change", () => {
        localStorage.setItem(LS_VOICE_AUTOSAVE, chkVoiceAuto.checked ? "1" : "0");
      });
    }

    // 4. AI Next-Best-Action Events
    const btnRunNba = document.getElementById("btnRunLeadNba");
    if (btnRunNba) {
      btnRunNba.addEventListener("click", runLeadNextBestAction);
    }
    const nbaSlot = document.getElementById("drawerNbaResultBox");
    if (nbaSlot) {
      nbaSlot.addEventListener("click", async (e) => {
        const actBtn = e.target.closest("[data-nba-act]");
        if (!actBtn || !bridge) return;
        const lid = bridge.getActiveDrawerLeadId();
        const cached = lid ? nbaCacheByLeadId.get(lid) : null;
        if (!cached) return;

        const act = actBtn.dataset.nbaAct;
        if (act === "copy-script") {
          if (navigator.clipboard) await navigator.clipboard.writeText(cached.openingScript);
          bridge.toast("📋 Đã copy lời mở đầu gợi ý từ AI!");
        } else if (act === "copy-sms") {
          if (navigator.clipboard) await navigator.clipboard.writeText(cached.smsText);
          bridge.toast("📋 Đã copy tin nhắn SMS cá nhân hóa từ AI!");
        } else if (act === "open-sms-modal") {
          openQuickSmsModal(lid, { prefillBody: cached.smsText });
        } else if (act === "open-email-modal" && bridge.openMailWithDraft) {
          bridge.openMailWithDraft({
            leadId: lid,
            subject: cached.emailSubject,
            bodyText: cached.emailBody
          });
        }
      });
    }

    // 5. Call Recordings (RingCentral / Training / AI Support)
    const btnToggleRecForm = document.getElementById("btnToggleAddRecForm");
    const recForm = document.getElementById("drawerAddRecForm");
    const btnCancelRec = document.getElementById("btnCancelRecForm");

    if (btnToggleRecForm && recForm) {
      btnToggleRecForm.addEventListener("click", () => {
        recForm.hidden = !recForm.hidden;
        if (!recForm.hidden) {
          const urlIn = document.getElementById("recUrlInput");
          if (urlIn) setTimeout(() => urlIn.focus(), 40);
        }
      });
    }
    if (btnCancelRec && recForm) {
      btnCancelRec.addEventListener("click", () => {
        recForm.hidden = true;
      });
    }
    if (recForm) {
      recForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!bridge) return;
        const lid = bridge.getActiveDrawerLeadId();
        const lead = lid ? bridge.getLeadById(lid) : null;
        if (!lead) return;

        const urlIn = document.getElementById("recUrlInput");
        const titleIn = document.getElementById("recTitleInput");
        const noteIn = document.getElementById("recNoteInput");
        const chkPushAi = document.getElementById("chkRecPushToAi");

        const rawUrl = (urlIn && urlIn.value || "").trim();
        if (!rawUrl) {
          bridge.toast("⚠️ Vui lòng dán đường link file ghi âm (RingCentral / Google Drive / MP3)!");
          if (urlIn) urlIn.focus();
          return;
        }
        const safeUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
        const titleVal = (titleIn && titleIn.value || "").trim() || `Cuộc gọi chốt ${lead.salonName || lead._formattedPhone}`;
        const noteVal = (noteIn && noteIn.value || "").trim();
        const shouldPushAi = chkPushAi ? chkPushAi.checked : true;

        const recEntry = {
          id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          url: safeUrl,
          title: titleVal,
          note: noteVal,
          rep: bridge.getRepName(),
          at: new Date().toISOString(),
          pushedToAi: Boolean(shouldPushAi)
        };

        if (!Array.isArray(lead.callRecordings)) lead.callRecordings = [];
        lead.callRecordings.unshift(recEntry);
        await bridge.saveLead(lead);

        if (shouldPushAi) {
          pushRecordingIntoAiKnowledge(lead, recEntry);
        }

        if (urlIn) urlIn.value = "";
        if (titleIn) titleIn.value = "";
        if (noteIn) noteIn.value = "";
        recForm.hidden = true;

        renderDrawerRecordingsSection(lead);
        updateRecordingsHeaderCount();
        bridge.toast(shouldPushAi
          ? "🎧 Đã lưu link ghi âm & nạp vào Kho Tài Liệu AI Support để đào tạo Sale!"
          : "🎧 Đã lưu link ghi âm cuộc gọi vào hồ sơ khách hàng!");
      });
    }

    const drawerRecList = document.getElementById("drawerRecordingsList");
    if (drawerRecList) {
      drawerRecList.addEventListener("click", async (e) => {
        const btn = e.target.closest("[data-rec-act]");
        if (!btn || !bridge) return;
        const lid = bridge.getActiveDrawerLeadId();
        const lead = lid ? bridge.getLeadById(lid) : null;
        if (!lead || !Array.isArray(lead.callRecordings)) return;

        const recId = btn.dataset.recId;
        const act = btn.dataset.recAct;
        const target = lead.callRecordings.find((r) => r.id === recId);
        if (!target) return;

        if (act === "push-ai") {
          pushRecordingIntoAiKnowledge(lead, target);
          target.pushedToAi = true;
          await bridge.saveLead(lead);
          renderDrawerRecordingsSection(lead);
          bridge.toast("🤖 Đã nạp bài học cuộc gọi này vào Tài liệu AI Support!");
        } else if (act === "delete") {
          if (!window.confirm(`Xóa link ghi âm "${target.title}" khỏi hồ sơ khách này?`)) return;
          lead.callRecordings = lead.callRecordings.filter((r) => r.id !== recId);
          await bridge.saveLead(lead);
          renderDrawerRecordingsSection(lead);
          updateRecordingsHeaderCount();
          bridge.toast("🗑️ Đã xóa link ghi âm khỏi hồ sơ.");
        }
      });
    }

    // Recordings Training Hub Modal
    const btnOpenHubHdr = document.getElementById("btnOpenRecordingsHubHeader");
    const btnOpenHubDrawer = document.getElementById("btnOpenRecordingsHubDrawer");
    const btnCloseHub = document.getElementById("btnCloseRecordingsHub");
    const hubBackdrop = document.getElementById("recordingsHubModalBackdrop");
    const hubSearch = document.getElementById("recordingsHubSearchInput");
    const hubList = document.getElementById("recordingsHubList");

    if (btnOpenHubHdr) btnOpenHubHdr.addEventListener("click", openRecordingsTrainingHub);
    if (btnOpenHubDrawer) btnOpenHubDrawer.addEventListener("click", openRecordingsTrainingHub);
    if (btnCloseHub) btnCloseHub.addEventListener("click", closeRecordingsTrainingHub);
    if (hubBackdrop) {
      hubBackdrop.addEventListener("click", (e) => {
        if (e.target === hubBackdrop) closeRecordingsTrainingHub();
      });
    }
    if (hubSearch) {
      hubSearch.addEventListener("input", () => renderRecordingsTrainingHub(hubSearch.value));
    }
    if (hubList) {
      hubList.addEventListener("click", async (e) => {
        const openLeadBtn = e.target.closest("[data-hub-open-lead]");
        if (openLeadBtn && bridge) {
          closeRecordingsTrainingHub();
          bridge.openCallDrawer(openLeadBtn.dataset.hubOpenLead);
          return;
        }
        const pushAiBtn = e.target.closest("[data-hub-push-ai]");
        if (pushAiBtn && bridge) {
          const lead = bridge.getLeadById(pushAiBtn.dataset.hubLead);
          const rec = lead && Array.isArray(lead.callRecordings)
            ? lead.callRecordings.find((r) => r.id === pushAiBtn.dataset.hubPushAi)
            : null;
          if (lead && rec) {
            pushRecordingIntoAiKnowledge(lead, rec);
            rec.pushedToAi = true;
            await bridge.saveLead(lead);
            renderRecordingsTrainingHub(hubSearch ? hubSearch.value : "");
            bridge.toast("🤖 Đã nạp cuộc gọi mẫu vào bộ nhớ huấn luyện AI Support!");
          }
        }
      });
    }
  }

  function updateRecordingsHeaderCount() {
    const pill = document.getElementById("recordingsHeaderCount");
    if (!pill) return;
    pill.textContent = String(collectAllRecordingsAcrossCrm().length);
  }

  function onDrawerRendered(lead) {
    stopVoiceDictation(false);
    refreshVoipBadgesUI();
    refreshVoiceUiState();
    renderDrawerNbaSection(lead);
    renderDrawerRecordingsSection(lead);
  }

  function onDrawerClosed() {
    stopVoiceDictation(false);
  }

  function closeAnyOpenModal() {
    flushPendingSmsAutoSaveNow();
    const ids = ["smsTemplateModalBackdrop", "voipModalBackdrop", "recordingsHubModalBackdrop"];
    for (const id of ids) {
      const m = document.getElementById(id);
      if (m && !m.hidden) {
        if (id === "smsTemplateModalBackdrop") smsModalState.editingTemplate = false;
        m.hidden = true;
        return true;
      }
    }
    return false;
  }

  function init(crmBridge) {
    bridge = crmBridge;
    loadCustomSmsTemplates();
    detectSmsTemplatesBackend();
    bindEvents();
    refreshVoipBadgesUI();
    refreshVoiceUiState();
    updateRecordingsHeaderCount();

    if (smsTabChannel) {
      smsTabChannel.onmessage = (ev) => {
        const msg = ev.data;
        if (msg && msg.type === "SMS_TEMPLATES_UPDATED" && Array.isArray(msg.templates)) {
          allSmsTemplates = mergeSmsTemplateStore(allSmsTemplates, msg.templates, msg.deletedIds || {});
          persistSmsTemplatesLocalOnly();
          const modal = document.getElementById("smsTemplateModalBackdrop");
          if (modal && !modal.hidden && !smsModalState.editingTemplate) {
            renderQuickSmsModal();
          }
        }
      };
    }

    if (!smsHeartbeatTimer) {
      smsHeartbeatTimer = setInterval(() => {
        flushPendingSmsAutoSaveNow();
      }, 10000);
    }
    window.addEventListener("beforeunload", () => {
      flushPendingSmsAutoSaveNow();
    });

    // Nút truy cập nhanh trong ⚙️ Cài đặt cho các tính năng chạy ngầm (đã ẩn khỏi thanh Header)
    const proxySync = document.getElementById("btnProxyManualSync");
    if (proxySync) {
      proxySync.addEventListener("click", () => {
        const target = document.getElementById("btnTopQuickSyncReload");
        if (target) target.click();
      });
    }
    const proxyRep = document.getElementById("btnProxyRepName");
    if (proxyRep) {
      proxyRep.addEventListener("click", () => {
        const target = document.getElementById("btnRepName");
        if (target) target.click();
      });
    }
    const proxyVoip = document.getElementById("btnProxyVoipSettings");
    if (proxyVoip) {
      proxyVoip.addEventListener("click", () => {
        const closeDataBtn = document.getElementById("btnCloseDataTools");
        if (closeDataBtn) closeDataBtn.click();
        openVoipModal();
      });
    }
    const proxyPush = document.getElementById("btnProxyPushSettings");
    if (proxyPush) {
      proxyPush.addEventListener("click", () => {
        const closeDataBtn = document.getElementById("btnCloseDataTools");
        if (closeDataBtn) closeDataBtn.click();
        const pushBtn = document.getElementById("btnOpenPushModal");
        if (pushBtn) pushBtn.click();
      });
    }
  }

  window.SimpleCRMSalesPowerTools = {
    init,
    getVoipSettings,
    buildVoipCallHref,
    buildVoipSmsHref,
    triggerVoipCall,
    buildVoipSmsHref,
    launchRingCentralSmsDirect,
    openVoipModal,
    openQuickSmsModal,
    openRecordingsTrainingHub,
    onDrawerRendered,
    onDrawerClosed,
    onRepChanged: () => {
      refreshVoipBadgesUI();
      updateRecordingsHeaderCount();
    },
    onLeadsUpdated: () => {
      updateRecordingsHeaderCount();
    },
    invalidateLeadNba: (leadId) => {
      if (leadId) nbaCacheByLeadId.delete(leadId);
    },
    closeAnyOpenModal
  };
})();
