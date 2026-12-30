// ==========================================================================
// Simple CRM Cold Call — AI Lead Qualification Analyst & RingCentral 2-Way Recorder
// Triển khai chuẩn Hệ thống Phân tích Ghi âm Cuộc gọi B2B Telesales Ngành Nail Mỹ (4 Bước):
//   - Phân tách rõ 2 vai SALE vs CUSTOMER (Chỉ chấm điểm dựa trên tín hiệu lời nói/cam kết của CUSTOMER)
//   - Hiểu chuẩn ngữ cảnh Viet-lish ngành Nail Mỹ (POS/pê ô ét, Merchant/dual pricing, Maps/Review, Contract, Cell vs Landline)
//   - BƯỚC 1: Quy tắc lọc cứng (Hard Gating Rules):
//       1) Cờ Đỏ DNC / Số hỏng -> TIEM_NANG_IT + dnc_or_invalid = true (Khóa số trên CRM) + dừng chấm thang 100
//       2) Chưa tiếp cận thực chất (<15s / Voicemail / Lễ tân-Thợ / Chủ đang làm khách cúp máy trước khi nghe giải pháp & giá)
//          -> GOI_LAI_SAU + lead_score = null + trích xuất khung giờ gọi lại
//   - BƯỚC 2: Ma trận 5 Tiêu chí (Thang 100 điểm: 20 + 15 + 25 + 25 + 15) — BẮT BUỘC trích dẫn câu nói thực tế của CUSTOMER
//   - BƯỚC 3: 3 Quy tắc chống "Bẫy tín hiệu giả" (Từ chối khéo <=35đ | Hỏi xoáy/hoài nghi nhu cầu thật | Xã giao dài rỗng nhu cầu)
//   - BƯỚC 4: Phân loại cuối cùng & Gán SLA (GOI_LAI_SAU: null | TIEM_NANG_IT: null | TIEM_NANG_VUA: 48h | RAT_TIEM_NANG: 24h kèm điều kiện bắt buộc TC4>=12 hoặc cam kết lịch hẹn TC5)
// ==========================================================================
(function () {
  "use strict";

  const LS_AUTO_REC_ON_CALL = "simplecrm_rc_auto_rec_on_call_v1";
  const LS_AUTO_ROUTE_STAGE = "simplecrm_rc_ai_auto_route_v1";
  const LS_AI_LOCAL_KEY = "simplecrm_ai_local_key_v1";

  // Ánh xạ 4 nhóm chuẩn của Chuyên gia AI sang Tab trên Simple CRM
  const QUALIFICATION_BUCKETS = {
    GOI_LAI_SAU: {
      code: "GOI_LAI_SAU",
      crmStage: "callback",
      label: "⏰ Gọi Lại Sau (GOI_LAI_SAU)",
      shortLabel: "⏰ Gọi lại sau",
      slaHours: null
    },
    TIEM_NANG_IT: {
      code: "TIEM_NANG_IT",
      crmStage: "low",
      label: "🌱 Tiềm Năng Ít (TIEM_NANG_IT)",
      shortLabel: "🌱 Tiềm năng ít",
      slaHours: null
    },
    TIEM_NANG_VUA: {
      code: "TIEM_NANG_VUA",
      crmStage: "warm",
      label: "💌 Tiềm Năng Vừa (SLA 48h)",
      shortLabel: "💌 Tiềm năng vừa • SLA 48h",
      slaHours: 48
    },
    RAT_TIEM_NANG: {
      code: "RAT_TIEM_NANG",
      crmStage: "hot",
      label: "🔥 Rất Tiềm Năng (SLA 24h)",
      shortLabel: "🔥 Rất tiềm năng • SLA 24h",
      slaHours: 24
    }
  };

  const CRITERIA_META = [
    { key: "c1", max: 20, title: "TC1. Thẩm quyền & Kênh Cell trực tiếp" },
    { key: "c2", max: 15, title: "TC2. Thời lượng tương tác & Độ cởi mở" },
    { key: "c3", max: 25, title: "TC3. Nỗi đau thực tế & Độ cấp bách" },
    { key: "c4", max: 25, title: "TC4. Chiều sâu câu hỏi ngược từ khách" },
    { key: "c5", max: 15, title: "TC5. Độ sẵn sàng & Cam kết bước tiếp" }
  ];

  let bridge = null;
  let endpoints = {
    checked: false,
    uploadAudioUrl: "",
    analyzeAudioUrl: "",
    aiConfigUrl: ""
  };

  let persistentSysStream = null;
  let activeSession = null;
  let isAnalyzing = false;
  let lastAnalysisResult = null;

  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDurationMMSS(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function getAutoRecordPref() {
    const v = localStorage.getItem(LS_AUTO_REC_ON_CALL);
    return v === null ? true : v === "1";
  }

  function setAutoRecordPref(flag) {
    try { localStorage.setItem(LS_AUTO_REC_ON_CALL, flag ? "1" : "0"); } catch (_) {}
  }

  function getAutoRoutePref() {
    const v = localStorage.getItem(LS_AUTO_ROUTE_STAGE);
    return v === null ? true : v === "1";
  }

  function setAutoRoutePref(flag) {
    try { localStorage.setItem(LS_AUTO_ROUTE_STAGE, flag ? "1" : "0"); } catch (_) {}
  }

  function hasLiveSystemAudio() {
    if (!persistentSysStream) return false;
    const audioTracks = persistentSysStream.getAudioTracks();
    return audioTracks.length > 0 && audioTracks.some((t) => t.readyState === "live");
  }

  async function detectBackendEndpoints() {
    if (endpoints.checked && endpoints.analyzeAudioUrl) return endpoints;
    if (window.location.protocol === "file:") {
      endpoints.checked = true;
      return endpoints;
    }
    const candidates = [
      {
        ping: "/api/ai-config",
        upload: "/api/call-audio",
        analyze: "/api/ai-call-analyze",
        aiCfg: "/api/ai-config"
      },
      {
        ping: "api.php?action=ai_config",
        upload: "api.php?action=upload_call_audio",
        analyze: "api.php?action=ai_call_analyze",
        aiCfg: "api.php?action=ai_config"
      }
    ];
    for (const c of candidates) {
      try {
        const res = await fetch(c.ping, { method: "GET", cache: "no-store" });
        if (res.ok) {
          endpoints = {
            checked: true,
            uploadAudioUrl: c.upload,
            analyzeAudioUrl: c.analyze,
            aiCfg: c.aiCfg
          };
          return endpoints;
        }
      } catch (_) {}
    }
    endpoints.checked = true;
    return endpoints;
  }

  // ==================== SYSTEM PROMPT CHUẨN 4 BƯỚC CHUYÊN GIA AI LEAD QUALIFICATION ====================
  function buildLeadQualificationPrompt(lead, transcriptFallback, durationSec, isTranscriptOnly) {
    const prevLogs = Array.isArray(lead.callLogs) && lead.callLogs.length > 0
      ? lead.callLogs.slice(0, 3).map((l) => `- [${l.at || ""}] ${l.note || ""}`).join("\n")
      : "Chưa có lịch sử trước đó";

    return `# VAI TRÒ & NHIỆM VỤ HỆ THỐNG
Bạn là Chuyên gia AI Phân tích Ghi âm Cuộc gọi B2B Telesales (AI Lead Qualification Analyst) cho dịch vụ Marketing (Google Maps, SEO, Reviews, SMS, Website) và Hệ thống POS / Merchant Services dành cho các chủ tiệm Nail tại Mỹ.

Nhiệm vụ của bạn KHÔNG PHẢI là chấm điểm kỹ năng nhân viên Sale, mà là phân tích tín hiệu lời nói, thái độ và cam kết từ PHÍA KHÁCH HÀNG (Người nghe máy tại tiệm Nail) để đánh giá xác suất chuyển đổi thành đơn hàng (Closed Won) và xếp chính xác vào 1 trong 4 nhóm trên CRM:
1. "GOI_LAI_SAU" (Gọi lại sau)
2. "TIEM_NANG_IT" (Tiềm năng ít)
3. "TIEM_NANG_VUA" (Tiềm năng vừa - SLA chăm sóc 48h)
4. "RAT_TIEM_NANG" (Rất tiềm năng - SLA chăm sóc 24h)

# THÔNG TIN HỒ SƠ ĐANG GỌI
- SĐT tiệm trên CRM: ${lead._formattedPhone || lead.phone} (Bang: ${lead.stateCode || ""} - ${lead.region || ""})
- Tên tiệm hiện lưu: ${lead.salonName || "(Chưa rõ)"}
- Tên chủ tiệm hiện lưu: ${lead.ownerName || "(Chưa rõ)"}
- Thời lượng cuộc gọi ghi nhận: ${durationSec} giây
${transcriptFallback ? `- ${isTranscriptOnly ? "NỘI DUNG HỘI THOẠI CẦN PHÂN TÍCH" : "Bản nháp chép lời thu song song (tham khảo thêm cùng file âm thanh)"}:\n"""\n${transcriptFallback}\n"""` : ""}
- Lịch sử trước đó:
${prevLogs}

# BỐI CẢNH NGÔN NGỮ & ĐẶC THÙ GHI ÂM NGÀNH NAIL (LƯU Ý KHI NGHE / ĐỌC)
- Hội thoại thường pha trộn tiếng Việt và tiếng Anh (Viet-lish). Hiểu đúng các cụm từ chuyên ngành dù phiên âm có thể sai:
  + "POS / máy tính tiền / check-in / terminal / pinpad" (có thể bị ghi thành "pê ô ét", "pi ô ét").
  + "Merchant / credit card processing / phí cà thẻ / dual pricing / rate".
  + "Google Maps / review / sao / SEO / top khu vực".
  + "Contract / hợp đồng ràng buộc / cancel fee" (chủ tiệm Nail rất nhạy cảm).
  + "Cell / số cell / text tin nhắn" (số di động cá nhân nhận được SMS/Zalo) khác với "số tiệm / số bàn / landline" (thường không nhận được SMS).
- Trước khi đánh giá, TÁCH RÕ 2 VAI: SALE (người gọi chào dịch vụ) và CUSTOMER (người bắt máy ở tiệm Nail). CHỈ chấm điểm dựa trên phát ngôn và phản hồi của CUSTOMER.

# BƯỚC 1: QUY TẮC LỌC CỨNG (HARD GATING RULES - KIỂM TRA TRƯỚC KHI CHẤM ĐIỂM)
Kiểm tra lần lượt 2 trường hợp sau. Nếu khớp, lập tức phân loại và DỪNG chấm điểm thang 100 (đặt lead_score = null):
1. Trường hợp Cờ Đỏ (DNC / Số hỏng):
   - Khách yêu cầu gắt gao không gọi lại nữa ("Đừng gọi số này nữa", "Take me off your list", "Stop calling"), hoặc số điện thoại không còn hoạt động / không phải tiệm Nail.
   -> classification = "TIEM_NANG_IT", dnc_or_invalid = true, hard_gate_triggered = "DNC_OR_INVALID", lead_score = null, sla_hours = null.
2. Trường hợp Chưa Tiếp Cận Được Hoặc Cuộc Gọi Chưa Diễn Ra Thực Chất:
   - Đổ chuông không ai nghe, chuyển vào Voicemail / Hộp thư thoại, hoặc đứt kết nối dưới 15 giây.
   - Người nghe là Lễ tân (Front Desk) hoặc Thợ làm nail báo chủ tiệm không có ở tiệm, không có quyền quyết định.
   - Gặp đúng chủ tiệm nhưng chủ tiệm báo đang bận làm tay/chân cho khách ("Chị đang làm khách bận lắm", "I'm with a client right now") và cúp máy/hẹn gọi lại TRƯỚC KHI Sale kịp trình bày giải pháp cốt lõi và mức giá.
   -> classification = "GOI_LAI_SAU", dnc_or_invalid = false, hard_gate_triggered = "UNREACHED_OR_PRE_PITCH", lead_score = null, sla_hours = null, trích xuất callback_window (khung giờ nên gọi lại nếu có).

Chỉ khi CUSTOMER là Chủ tiệm / Quản lý có tiếng nói VÀ đã nghe được nội dung chào hàng cốt lõi thì mới đặt hard_gate_triggered = "NONE" và chuyển sang Bước 2.

# BƯỚC 2: MA TRẬN 5 TIÊU CHÍ CHẤM ĐIỂM TÍN HIỆU KHÁCH HÀNG (THANG 100 ĐIỂM)
BẮT BUỘC trích dẫn câu nói thực tế từ CUSTOMER làm bằng chứng vào customer_quote; nếu không có bằng chứng của CUSTOMER trong cuộc gọi thì BẮT BUỘC chấm 0 điểm và để customer_quote = "" (tuyệt đối không tự suy diễn).

- Tiêu chí 1 (c1 - Thẩm quyền quyết định & Kênh liên lạc trực tiếp, tối đa 20đ):
  + 0đ: Quyền hạn mơ hồ, từ chối cung cấp tên chủ và không cho kênh liên lạc cá nhân.
  + 10đ: Xác nhận là Quản lý hoặc Đồng sở hữu (cần hỏi thêm vợ/chồng/cổ đông), mới chỉ giao tiếp qua số bàn hoặc email chung của tiệm.
  + 20đ: Xác nhận là Chủ tiệm quyết định chính VÀ chủ động đọc/xác nhận số di động cá nhân (Cell phone nhận SMS/Zalo) để trao đổi trực tiếp.
- Tiêu chí 2 (c2 - Thời lượng tương tác thực chất & Độ cởi mở, tối đa 15đ):
  + 0đ: Trả lời cộc lốc 1-2 từ ("Không em", "Đủ rồi", "Busy"), tìm cách cúp máy nhanh dưới 30-45 giây.
  + 8đ: Lắng nghe trọn vẹn phần giới thiệu (1-2 phút) và trả lời đúng trọng tâm câu hỏi của Sale nhưng giọng còn dè dặt.
  + 15đ: Đối thoại hai chiều tự nhiên từ 2 phút trở lên, cởi mở chia sẻ tình hình thực tế của tiệm (lượng khách, số thợ, thời gian mở tiệm, trải nghiệm dịch vụ trước đó).
- Tiêu chí 3 (c3 - Nỗi đau thực tế & Độ cấp bách của nhu cầu, tối đa 25đ):
  + 0đ: Khẳng định tiệm đã đông khách quen ổn định, không cần thêm khách mới và hài lòng hệ thống hiện tại.
  + 12đ: Thừa nhận mong muốn cải thiện chung chung ("Có thêm khách thì tốt", "Để chị xem thử") nhưng chưa có áp lực thay đổi sớm.
  + 25đ: Bộc lộ rõ vấn đề cụ thể cần giải quyết sớm (mới khai trương/under new management; vắng khách ngày thường/mùa thấp điểm; tụt sao Google Maps/đối thủ sát vách kéo khách; bức xúc đơn vị Marketing/POS/cổng thanh toán hiện tại giá cao, lỗi máy, không hiệu quả, thiếu hỗ trợ tiếng Việt).
- Tiêu chí 4 (c4 - Chiều sâu câu hỏi ngược từ phía khách hàng, tối đa 25đ):
  + 0đ: Khách KHÔNG đặt câu hỏi nào về sản phẩm/dịch vụ.
  + 12đ: Chỉ hỏi 1-2 câu bề mặt thăm dò nhanh ("Bao nhiêu tiền một tháng?", "Công ty em ở bang nào?") rồi dừng lại.
  + 25đ: Khách CHỦ ĐỘNG hỏi sâu từ 2 câu trở lên về vận hành thực tế, điều khoản không hợp đồng, thời gian lên review/top Maps, cách gửi/cài máy POS, phí cà thẻ hoặc hỗ trợ tiếng Việt.
- Tiêu chí 5 (c5 - Độ sẵn sàng chuyển đổi & Cam kết bước tiếp theo, tối đa 15đ):
  + 0đ: Đang bị khóa hợp đồng dài hạn với đối thủ (còn trên 3-6 tháng, phí phạt cao -> đặt locked_in_long_contract = true) HOẶC từ chối ấn định thời điểm nói chuyện lại.
  + 8đ: Không kẹt hợp đồng cũ (hoặc sắp hết hạn), đồng ý nhận bảng giá/poster qua SMS xem xét nhưng chưa chốt giờ trao đổi lại cụ thể.
  + 15đ: Sau khi nghe khoảng giá vẫn tích cực VÀ tự chốt cam kết hành động/giờ hẹn rõ ràng (VD: "Nhắn qua số cell tối anh bàn với bà xã, 11h trưa mai gọi lại anh chốt", hoặc hỏi cách thanh toán/đăng ký -> đặt has_concrete_commitment = true).

# BƯỚC 3: BA QUY TẮC CHỐNG "BẪY TÍN HIỆU GIẢ" (KIỂM TRA CHÉO BẮT BUỘC)
1. Bẫy "Từ chối khéo bằng lời khen" (POLITE_BRUSH_OFF): Khách nói lịch sự ("Cứ gửi tin nhắn vô số này đi rảnh chị xem nha, cảm ơn em") nhưng (a) không cho số Cell cá nhân, (b) không đặt câu hỏi ở TC4 (c4 = 0), và (c) không thừa nhận nỗi đau ở TC3 -> Thực chất là từ chối xã giao. Đặt trap_detected = "POLITE_BRUSH_OFF", tổng điểm KHÔNG ĐƯỢC vượt quá 35 điểm (Xếp TIEM_NANG_IT).
2. Bẫy "Khách hỏi xoáy / Hoài nghi vì từng mất tiền" (SKEPTICAL_REAL_BUYER): Giọng gay gắt/nghi ngờ vì từng mất tiền oan nhưng vẫn nán lại nghe giải thích, hỏi kỹ chính sách không hợp đồng và cho số Cell nhận mẫu -> Đặt trap_detected = "SKEPTICAL_REAL_BUYER", KHÔNG trừ điểm tông giọng, chấm điểm cao ở TC3 và TC4.
3. Bẫy "Trò chuyện xã giao dài nhưng rỗng nhu cầu" (CHITCHAT_NO_NEED): Tán gẫu ngoài lề 4-6 phút nhưng quay về dịch vụ thì khẳng định chưa cần làm -> Đặt trap_detected = "CHITCHAT_NO_NEED", chỉ cho điểm TC2, đặt TC3 = 0, TC4 = 0, TC5 = 0.

# BƯỚC 4: PHÂN LOẠI CUỐI CÙNG & GÁN SLA
- "GOI_LAI_SAU": Vi phạm quy tắc tiếp cận Bước 1 (sla_hours = null).
- "TIEM_NANG_IT": Tổng điểm < 40, HOẶC locked_in_long_contract = true (kẹt hợp đồng cũ > 3 tháng chưa muốn đổi ngay), HOẶC Cờ Đỏ DNC Bước 1 (sla_hours = null).
- "TIEM_NANG_VUA": Tổng điểm từ 40 đến 70 (sla_hours = 48).
- "RAT_TIEM_NANG": Tổng điểm > 70 VÀ bắt buộc (c4 >= 12 HOẶC has_concrete_commitment = true ở TC5). Nếu tổng > 70 nhưng thiếu cả hai điều kiện trên thì BẮT BUỘC hạ xuống "TIEM_NANG_VUA" (sla_hours = 48). Nếu đạt thì sla_hours = 24.

CHỈ TRẢ VỀ ĐÚNG 1 OBJECT JSON HỢP LỆ THEO SCHEMA SAU (không bọc markdown):
{
  "hard_gate_triggered": "NONE | DNC_OR_INVALID | UNREACHED_OR_PRE_PITCH",
  "dnc_or_invalid": false,
  "hard_gate_reason": "",
  "callback_window": "",
  "detected_salon_name": "",
  "detected_owner_name": "",
  "detected_cell_phone": "",
  "locked_in_long_contract": false,
  "has_concrete_commitment": false,
  "trap_detected": "NONE | POLITE_BRUSH_OFF | SKEPTICAL_REAL_BUYER | CHITCHAT_NO_NEED",
  "trap_note": "",
  "criteria": {
    "c1": { "score": 0, "customer_quote": "" },
    "c2": { "score": 0, "customer_quote": "" },
    "c3": { "score": 0, "customer_quote": "" },
    "c4": { "score": 0, "customer_quote": "" },
    "c5": { "score": 0, "customer_quote": "" }
  },
  "lead_score": null,
  "classification": "GOI_LAI_SAU | TIEM_NANG_IT | TIEM_NANG_VUA | RAT_TIEM_NANG",
  "sla_hours": null,
  "summary_bullets": [
    "Tóm tắt ngắn gọn phản hồi & tín hiệu thực tế từ CUSTOMER..."
  ],
  "closing_reason": "1 câu kết luận súc tích vì sao xếp nhóm này",
  "suggested_quick_tags": [],
  "next_action_advice": "Hành động tiếp theo cụ thể cho Sale"
}`;
  }

  // ==================== BỘ KIỂM ĐỊNH ĐỊNH ĐỊNH (DETERMINISTIC 4-STEP VALIDATOR) ====================
  // Đảm bảo 100% mọi quy tắc Lọc cứng Bước 1, Bằng chứng CUSTOMER Bước 2, Bẫy Bước 3 & Hạ bậc Bước 4 luôn chuẩn tuyệt đối!
  function hasRealCustomerEvidence(quoteStr) {
    if (!quoteStr) return false;
    const s = String(quoteStr).trim().replace(/^["'“”]+|["'“”]+$/g, "").trim();
    if (s.length < 2) return false;
    if (/^(không có|none|n\/a|null|chưa có|không trích dẫn|không đề cập)$/i.test(s)) return false;
    return true;
  }

  function clampScore(val, max) {
    const n = Number(val);
    if (!isFinite(n) || n <= 0) return 0;
    return Math.min(max, Math.round(n));
  }

  function validateAndScoreQualification(rawObj, durationSec) {
    const raw = rawObj || {};
    const dur = Number(durationSec) || 0;
    const dncFlag = Boolean(raw.dnc_or_invalid) || raw.hard_gate_triggered === "DNC_OR_INVALID";
    const unreachedFlag = !dncFlag && (
      raw.hard_gate_triggered === "UNREACHED_OR_PRE_PITCH" ||
      raw.classification === "GOI_LAI_SAU" ||
      (dur > 0 && dur < 15 && !raw.criteria)
    );

    const bullets = Array.isArray(raw.summary_bullets) && raw.summary_bullets.length > 0
      ? raw.summary_bullets.map((b) => String(b || "").trim()).filter(Boolean)
      : (Array.isArray(raw.summaryBullets) ? raw.summaryBullets.map((b) => String(b || "").trim()).filter(Boolean) : []);

    const callbackWindow = String(raw.callback_window || "").trim();
    const detectedSalonName = String(raw.detected_salon_name || raw.detectedSalonName || "").trim();
    const detectedOwnerName = String(raw.detected_owner_name || raw.detectedOwnerName || "").trim();
    const detectedCellPhone = String(raw.detected_cell_phone || "").trim();
    const nextAction = String(raw.next_action_advice || raw.nextActionAdvice || "").trim();
    const quickTags = Array.isArray(raw.suggested_quick_tags)
      ? raw.suggested_quick_tags
      : (Array.isArray(raw.suggestedQuickTags) ? raw.suggestedQuickTags : []);

    // --- BƯỚC 1.1: CỜ ĐỎ (DNC / SỐ HỎNG) ---
    if (dncFlag) {
      return {
        hardGate: "DNC_OR_INVALID",
        dnc_or_invalid: true,
        classification: "TIEM_NANG_IT",
        crmStage: "low",
        lead_score: null,
        sla_hours: null,
        criteria: null,
        trapDetected: "NONE",
        trapNote: "",
        downgradedFromHot: false,
        callbackWindow: "",
        detectedSalonName,
        detectedOwnerName,
        detectedCellPhone: "",
        summaryBullets: bullets.length > 0 ? bullets : ["🚫 Cờ Đỏ: Khách yêu cầu không gọi lại (DNC) hoặc số điện thoại không hợp lệ / không phải tiệm Nail."],
        closingReason: String(raw.hard_gate_reason || raw.closing_reason || "Cờ Đỏ Bước 1: DNC / Số không hợp lệ — Đã khóa số trên CRM.").trim(),
        nextActionAdvice: nextAction || "Khóa số DNC trên CRM, tuyệt đối không gọi lại số này.",
        suggestedQuickTags: quickTags
      };
    }

    // --- BƯỚC 1.2: CHƯA TIẾP CẬN ĐƯỢC HOẶC CHƯA TRÌNH BÀY GIẢI PHÁP & GIÁ ---
    if (unreachedFlag) {
      return {
        hardGate: "UNREACHED_OR_PRE_PITCH",
        dnc_or_invalid: false,
        classification: "GOI_LAI_SAU",
        crmStage: "callback",
        lead_score: null,
        sla_hours: null,
        criteria: null,
        trapDetected: "NONE",
        trapNote: "",
        downgradedFromHot: false,
        callbackWindow,
        detectedSalonName,
        detectedOwnerName,
        detectedCellPhone,
        summaryBullets: bullets.length > 0 ? bullets : ["Cuộc gọi chưa tiếp cận được Chủ tiệm thực chất (Không nghe máy / Voicemail / Gặp thợ hoặc Chủ đang bận làm khách cúp máy sớm)."],
        closingReason: String(raw.hard_gate_reason || raw.closing_reason || "Bước 1: Chưa trình bày được giải pháp & giá với người quyết định — Xếp Gọi Lại Sau.").trim(),
        nextActionAdvice: nextAction || (callbackWindow ? `Đặt lịch gọi lại vào khung giờ: ${callbackWindow}` : "Gọi lại vào khung giờ vắng khách (10:00–11:30 AM giờ địa phương tiệm)."),
        suggestedQuickTags: quickTags
      };
    }

    // --- BƯỚC 2: MA TRẬN 5 TIÊU CHÍ (BẮT BUỘC BẰNG CHỨNG CUSTOMER QUOTE) ---
    const rawCrit = raw.criteria || {};
    const parsedCrit = {};
    for (const cm of CRITERIA_META) {
      const item = rawCrit[cm.key] || {};
      const quote = String(item.customer_quote || "").trim();
      const hasQuote = hasRealCustomerEvidence(quote);
      // Nếu không có trích dẫn lời nói thực tế từ CUSTOMER -> chấm 0 điểm!
      const sc = hasQuote ? clampScore(item.score, cm.max) : 0;
      parsedCrit[cm.key] = {
        score: sc,
        max: cm.max,
        title: cm.title,
        customer_quote: hasQuote ? quote : ""
      };
    }

    let trapDetected = String(raw.trap_detected || "NONE").toUpperCase();
    let trapNote = String(raw.trap_note || "").trim();

    // --- BƯỚC 3: KIỂM TRA CHÉO 3 BẪY TÍN HIỆU GIẢ ---
    // Bẫy 3: Trò chuyện xã giao dài nhưng rỗng nhu cầu -> chỉ giữ điểm TC2, đưa TC3, TC4, TC5 về 0
    if (trapDetected === "CHITCHAT_NO_NEED") {
      parsedCrit.c3.score = 0;
      parsedCrit.c4.score = 0;
      parsedCrit.c5.score = 0;
      if (!trapNote) trapNote = "Đã lọc Bẫy 3: Trò chuyện xã giao dài nhưng khách khẳng định chưa có nhu cầu (chỉ tính điểm TC2).";
    }

    let totalScore =
      parsedCrit.c1.score +
      parsedCrit.c2.score +
      parsedCrit.c3.score +
      parsedCrit.c4.score +
      parsedCrit.c5.score;

    // Bẫy 1: Từ chối khéo bằng lời khen (không cho số Cell cá nhân c1 < 20, không hỏi ngược c4 === 0, không có nỗi đau rõ c3 <= 12)
    const autoDetectedPoliteBrushOff =
      !detectedCellPhone &&
      parsedCrit.c1.score < 20 &&
      parsedCrit.c4.score === 0 &&
      parsedCrit.c3.score === 0 &&
      parsedCrit.c5.score <= 8 &&
      totalScore > 35;

    if (trapDetected === "POLITE_BRUSH_OFF" || autoDetectedPoliteBrushOff) {
      trapDetected = "POLITE_BRUSH_OFF";
      if (totalScore > 35) totalScore = 35;
      if (!trapNote) trapNote = "Đã chặn Bẫy 1 (Từ chối khéo xã giao): Khách không cho số Cell, không hỏi sâu & không có nỗi đau -> Trần tối đa 35đ.";
    } else if (trapDetected === "SKEPTICAL_REAL_BUYER" && !trapNote) {
      trapNote = "Bẫy 2 (Khách hỏi xoáy/hoài nghi vì từng mất tiền): Tín hiệu nhu cầu & ngân sách thật, giữ nguyên điểm cao TC3 & TC4.";
    }

    totalScore = Math.max(0, Math.min(100, Math.round(totalScore)));

    // --- BƯỚC 4: PHÂN LOẠI CUỐI CÙNG & GÁN THỜI HẠN CHĂM SÓC (SLA) ---
    const lockedLongContract = Boolean(raw.locked_in_long_contract);
    const hasConcreteCommitment = Boolean(raw.has_concrete_commitment) || parsedCrit.c5.score >= 15;
    let classification = "TIEM_NANG_IT";
    let slaHours = null;
    let downgradedFromHot = false;

    if (totalScore < 40 || lockedLongContract) {
      classification = "TIEM_NANG_IT";
      slaHours = null;
    } else if (totalScore <= 70) {
      classification = "TIEM_NANG_VUA";
      slaHours = 48;
    } else {
      // Tổng điểm > 70: Kiểm tra điều kiện bắt buộc TC4 >= 12 HOẶC cam kết lịch hẹn cụ thể ở TC5
      if (parsedCrit.c4.score >= 12 || hasConcreteCommitment) {
        classification = "RAT_TIEM_NANG";
        slaHours = 24;
      } else {
        classification = "TIEM_NANG_VUA";
        slaHours = 48;
        downgradedFromHot = true;
      }
    }

    const bucket = QUALIFICATION_BUCKETS[classification] || QUALIFICATION_BUCKETS.TIEM_NANG_IT;
    let reason = String(raw.closing_reason || raw.closingReason || "").trim();
    if (lockedLongContract && totalScore >= 40) {
      reason = `Khách đang kẹt hợp đồng dài hạn (>3 tháng) chưa đổi ngay -> Xếp TIEM_NANG_IT theo Bước 4. ${reason}`.trim();
    } else if (downgradedFromHot) {
      reason = `Điểm ${totalScore}/100 (>70) nhưng thiếu câu hỏi ngược TC4 (>=12đ) & chưa chốt lịch hẹn cụ thể TC5 -> Hạ xuống TIEM_NANG_VUA (SLA 48h). ${reason}`.trim();
    } else if (!reason) {
      reason = `Chấm điểm 5 tiêu chí tín hiệu CUSTOMER đạt ${totalScore}/100 -> Xếp ${bucket.code}.`;
    }

    return {
      hardGate: "NONE",
      dnc_or_invalid: false,
      locked_in_long_contract: lockedLongContract,
      has_concrete_commitment: hasConcreteCommitment,
      classification: bucket.code,
      crmStage: bucket.crmStage,
      lead_score: totalScore,
      sla_hours: slaHours,
      criteria: parsedCrit,
      trapDetected,
      trapNote,
      downgradedFromHot,
      callbackWindow,
      detectedSalonName,
      detectedOwnerName,
      detectedCellPhone,
      summaryBullets: bullets.length > 0 ? bullets : [`Phân tích 5 tiêu chí tín hiệu khách hàng đạt ${totalScore}/100 điểm.`],
      closingReason: reason,
      nextActionAdvice: nextAction || (slaHours === 24
        ? "Bám sát chốt đơn trong vòng 24h (SLA Rất tiềm năng) qua số Cell / gửi Invoice."
        : (slaHours === 48
          ? "Gửi tài liệu/bảng giá qua SMS và chăm sóc lại trong vòng 48h (SLA Tiềm năng vừa)."
          : "Lưu chăm sóc định kỳ, ưu tiên gọi các khách có tín hiệu nóng trước.")),
      suggestedQuickTags: quickTags
    };
  }

  // ==================== BỘ PHÂN TÍCH DỰ PHÒNG NỘI BỘ (KHI CHƯA GẮN GEMINI API KEY) ====================
  // Cũng tuân thủ nghiêm ngặt đúng 4 Bước: Lọc cứng Bước 1 -> 5 Tiêu chí kèm trích dẫn -> Bẫy Bước 3 -> SLA Bước 4!
  function buildHeuristicQualificationFallback(lead, transcriptText, durationSec) {
    const txt = String(transcriptText || "").trim();
    const low = txt.toLowerCase();
    const dur = Number(durationSec) || 0;

    // Bước 1.1: Cờ đỏ DNC / Số hỏng
    if (/đừng gọi|không gọi nữa|take me off|stop calling|do not call|wrong number|nhầm số|nghỉ tiệm rồi|đóng cửa luôn/i.test(low)) {
      return validateAndScoreQualification({
        hard_gate_triggered: "DNC_OR_INVALID",
        dnc_or_invalid: true,
        hard_gate_reason: "Phát hiện khách yêu cầu DNC không gọi lại hoặc báo sai số / nghỉ tiệm.",
        summary_bullets: [
          "🚫 Cờ Đỏ Bước 1: Khách yêu cầu dừng liên hệ (DNC) hoặc số điện thoại không còn là tiệm Nail hoạt động.",
          txt ? `Trích dẫn: "${txt.slice(0, 180)}"` : ""
        ].filter(Boolean),
        next_action_advice: "Hệ thống tự động gắn cờ khóa số (dnc_or_invalid = true) trên CRM."
      }, dur);
    }

    // Bước 1.2: Dưới 15s không có hội thoại sâu / Voicemail / Gặp thợ / Đang bận làm khách cúp máy trước khi báo giá
    const isFrontDeskNoOwner = /chủ không có|chủ đi vắng|owner not here|not in right now|em là thợ|chị chủ chưa vô/i.test(low);
    const isBusyPrePitch = /đang làm khách|with a client|busy lắm|bận làm tay|bận làm chân/i.test(low) && !/bao nhiêu|bảng giá|hợp đồng|contract|review|pos/i.test(low);
    if ((dur < 15 && txt.length < 30) || /voicemail|leave a message|hộp thư thoại|không bắt máy/i.test(low) || isFrontDeskNoOwner || isBusyPrePitch) {
      const cbMatch = txt.match(/(chiều|sáng|tối|mai|thứ\s*\d|\d{1,2}\s*h|\d{1,2}\s*giờ)[^.,\n]{0,25}/i);
      return validateAndScoreQualification({
        hard_gate_triggered: "UNREACHED_OR_PRE_PITCH",
        dnc_or_invalid: false,
        callback_window: cbMatch ? cbMatch[0].trim() : "",
        hard_gate_reason: "Bước 1: Cuộc gọi chưa tiếp cận được Chủ tiệm nghe giải pháp & mức giá (Voicemail / Gặp thợ / Chủ đang bận làm khách).",
        summary_bullets: [
          `Cuộc gọi (${formatDurationMMSS(dur)}) dừng ở Bước 1 — chưa diễn ra phần trao đổi giải pháp & giá với người quyết định.`,
          txt ? `Ghi nhận: "${txt.slice(0, 180)}"` : "Chưa bắt máy hoặc cuộc gọi ngắt dưới 15 giây."
        ],
        suggested_quick_tags: isBusyPrePitch ? ["Đang làm khách"] : (isFrontDeskNoOwner ? ["Gặp thợ - Chưa gặp chủ"] : ["Không bắt máy"])
      }, dur);
    }

    // Bước 2: Trích xuất câu bằng chứng từ văn bản cho 5 tiêu chí
    const sentences = txt.split(/[.!?\n]+/).map((s) => s.trim()).filter(Boolean);
    const findQuote = (regex) => sentences.find((s) => regex.test(s)) || "";

    const cellMatch = txt.match(/(?:cell|di động|nhắn qua số|text vô số)[^\d]*(\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4})/i);
    const hasOwnerConfirm = /chị là chủ|anh là chủ|tiệm của chị|tiệm của anh|i am the owner|i'm the owner|số cell của/i.test(low);
    const q1 = findQuote(/chủ|owner|quản lý|manager|cell|di động|bà xã|ông xã/i);
    const c1Score = (hasOwnerConfirm && (cellMatch || /số cell|nhắn số này nhận được/i.test(low))) ? 20 : (q1 ? 10 : 0);

    const q2 = sentences[0] || "";
    const c2Score = q2 ? (dur >= 120 || txt.length > 260 ? 15 : (dur >= 45 || txt.length > 90 ? 8 : 0)) : 0;

    const q3Urgent = findQuote(/vắng khách|tụt sao|mới sang tiệm|mới mở|new management|bên kia làm chán|phí cao|máy hay lỗi|mất tiền oan/i);
    const q3Mild = !q3Urgent ? findQuote(/thêm khách thì tốt|xem thử|cũng muốn/i) : "";
    const c3Score = q3Urgent ? 25 : (q3Mild ? 12 : 0);

    const q4Deep = findQuote(/hợp đồng|contract|cancel|bao lâu lên|bảo hành|cài máy|phí cà thẻ|dual pricing|rate|hỗ trợ tiếng việt/i);
    const q4Surface = !q4Deep ? findQuote(/bao nhiêu tiền|giá sao|ở bang nào|how much/i) : "";
    const c4Score = q4Deep ? 25 : (q4Surface ? 12 : 0);

    const lockedContract = /còn hợp đồng|kẹt contract|phạt hủy|còn \d+ tháng hợp đồng/i.test(low);
    const q5Commit = !lockedContract ? findQuote(/gọi lại anh chốt|gọi lại chị chốt|bàn với bà xã|bàn với ông xã|thanh toán sao|gửi invoice|trưa mai gọi|chiều mai gọi/i) : "";
    const q5Mild = (!lockedContract && !q5Commit) ? findQuote(/gửi tin nhắn|nhắn qua|gửi sms|text cho|gửi bảng giá/i) : "";
    const c5Score = lockedContract ? 0 : (q5Commit ? 15 : (q5Mild ? 8 : 0));

    const politeTrap = !cellMatch && c1Score < 20 && c4Score === 0 && c3Score === 0 && /cứ gửi|rảnh chị xem|cảm ơn em/i.test(low);

    return validateAndScoreQualification({
      hard_gate_triggered: "NONE",
      dnc_or_invalid: false,
      detected_cell_phone: cellMatch ? cellMatch[1] : "",
      locked_in_long_contract: lockedContract,
      has_concrete_commitment: Boolean(q5Commit),
      trap_detected: politeTrap ? "POLITE_BRUSH_OFF" : "NONE",
      criteria: {
        c1: { score: c1Score, customer_quote: q1 },
        c2: { score: c2Score, customer_quote: q2 },
        c3: { score: c3Score, customer_quote: q3Urgent || q3Mild },
        c4: { score: c4Score, customer_quote: q4Deep || q4Surface },
        c5: { score: c5Score, customer_quote: q5Commit || q5Mild }
      },
      summary_bullets: [
        txt ? `Tín hiệu khách hàng: "${txt.slice(0, 220)}"` : `Cuộc gọi thời lượng ${formatDurationMMSS(dur)} (Hãy gắn Gemini API Key để AI nghe trực tiếp file âm thanh 2 chiều).`
      ]
    }, dur);
  }

  // ==================== THU ÂM 2 CHIỀU TRỰC TIẾP TRÊN CHROME/EDGE ====================
  async function connectSystemAudioForShift() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      if (bridge && bridge.toast) {
        bridge.toast("⚠️ Trình duyệt này chưa hỗ trợ thu System Audio — hãy dùng Google Chrome hoặc Microsoft Edge trên máy tính.");
      }
      return false;
    }
    try {
      const dispStream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: 64 },
          height: { ideal: 36 },
          frameRate: { ideal: 1, max: 2 }
        },
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        },
        systemAudio: "include"
      });

      const aTracks = dispStream.getAudioTracks();
      if (!aTracks || aTracks.length === 0) {
        dispStream.getTracks().forEach((t) => t.stop());
        alert(
          "💡 Bạn chưa bật công tắc 'Chia sẻ âm thanh hệ thống' (Also share system audio)!\n\n" +
          "Để AI nghe rõ giọng Chủ tiệm Nail từ App RingCentral (chỉ bấm 1 lần đầu ca):\n" +
          "1. Chọn tab 'Toàn bộ màn hình' (Entire Screen)\n" +
          "2. Gạt bật 'Chia sẻ âm thanh hệ thống' (Also share system audio)\n" +
          "3. Bấm Chia sẻ (Share)."
        );
        refreshAllRecorderUI();
        return false;
      }

      const vTracks = dispStream.getVideoTracks();
      for (const vt of vTracks) {
        try { await vt.applyConstraints({ width: 64, height: 36, frameRate: 1 }); } catch (_) {}
      }

      if (persistentSysStream) {
        persistentSysStream.getTracks().forEach((t) => t.stop());
      }
      persistentSysStream = dispStream;

      aTracks[0].addEventListener("ended", () => {
        persistentSysStream = null;
        refreshAllRecorderUI();
      });

      if (activeSession && activeSession.mixCtx && activeSession.mixGain) {
        try {
          const sysOnly = new MediaStream(persistentSysStream.getAudioTracks());
          const sysNode = activeSession.mixCtx.createMediaStreamSource(sysOnly);
          sysNode.connect(activeSession.mixGain);
          activeSession.hasTwoWayAudio = true;
        } catch (_) {}
      }

      if (bridge && bridge.toast) {
        bridge.toast("🔊 Đã kết nối thu âm 2 chiều (SALE + CUSTOMER trên RingCentral) xuyên suốt ca làm việc!");
      }
      refreshAllRecorderUI();
      return true;
    } catch (_) {
      refreshAllRecorderUI();
      return false;
    }
  }

  function disconnectSystemAudio() {
    if (persistentSysStream) {
      persistentSysStream.getTracks().forEach((t) => t.stop());
      persistentSysStream = null;
    }
    refreshAllRecorderUI();
  }

  function pickSupportedAudioMime() {
    if (typeof MediaRecorder === "undefined") return "";
    const types = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
    for (const t of types) {
      try { if (MediaRecorder.isTypeSupported(t)) return t; } catch (_) {}
    }
    return "";
  }

  async function startCallRecording(leadId, opts) {
    const o = opts || {};
    const lead = leadId && bridge && bridge.getLeadById ? bridge.getLeadById(leadId) : null;
    if (!lead) return false;
    if (lead.dnc_or_invalid) {
      if (bridge && bridge.toast) {
        bridge.toast("🚫 Số này đang bị khóa Cờ Đỏ DNC / Số hỏng — không thể gọi!");
      }
      return false;
    }

    if (activeSession) {
      if (activeSession.leadId === lead.id) {
        showFloatingDock();
        return true;
      }
      await cancelActiveRecording(true);
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") {
      if (!o.silentIfBlocked && bridge && bridge.toast) {
        bridge.toast("⚠️ Trình duyệt chưa hỗ trợ thu trực tiếp — bạn vẫn có thể tải file ghi âm hoặc dán hội thoại để AI chấm điểm.");
      }
      return false;
    }

    let micStream = null;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
    } catch (_) {
      if (!o.silentIfBlocked && bridge && bridge.toast) {
        bridge.toast("⚠️ Vui lòng cho phép quyền Microphone trên trình duyệt để ghi âm cuộc gọi.");
      }
      openDockIdleReady(lead.id, "Cần cấp quyền Micro để bắt đầu ghi âm cuộc gọi.");
      return false;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const mixCtx = new AudioCtx();
    if (mixCtx.state === "suspended") {
      try { await mixCtx.resume(); } catch (_) {}
    }
    const mixDest = mixCtx.createMediaStreamDestination();
    const mixGain = mixCtx.createGain();
    mixGain.gain.value = 1.0;

    const analyser = mixCtx.createAnalyser();
    analyser.fftSize = 256;

    const micSource = mixCtx.createMediaStreamSource(micStream);
    micSource.connect(mixGain);

    let hasTwoWay = false;
    if (hasLiveSystemAudio()) {
      try {
        const sysAudioOnly = new MediaStream(persistentSysStream.getAudioTracks());
        const sysSource = mixCtx.createMediaStreamSource(sysAudioOnly);
        sysSource.connect(mixGain);
        hasTwoWay = true;
      } catch (_) {}
    }

    mixGain.connect(analyser);
    mixGain.connect(mixDest);

    const mimeType = pickSupportedAudioMime();
    const recOptions = { audioBitsPerSecond: 24000 };
    if (mimeType) recOptions.mimeType = mimeType;

    const chunks = [];
    let mediaRecorder = null;
    try {
      mediaRecorder = new MediaRecorder(mixDest.stream, recOptions);
    } catch (_) {
      mediaRecorder = new MediaRecorder(mixDest.stream);
    }
    mediaRecorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    let speechRec = null;
    const liveTranscriptPieces = [];
    let interimPiece = "";
    const SpeechClass = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechClass) {
      try {
        speechRec = new SpeechClass();
        speechRec.lang = "vi-VN";
        speechRec.continuous = true;
        speechRec.interimResults = true;
        speechRec.onresult = (event) => {
          let inter = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const txt = event.results[i][0].transcript;
            if (event.results[i].isFinal) liveTranscriptPieces.push(txt.trim());
            else inter += txt;
          }
          interimPiece = inter.trim();
          updateLiveTranscriptPreviewUI();
        };
        speechRec.onerror = () => {};
        speechRec.onend = () => {
          if (activeSession && activeSession.speechRec === speechRec) {
            try { speechRec.start(); } catch (_) {}
          }
        };
        speechRec.start();
      } catch (_) {
        speechRec = null;
      }
    }

    mediaRecorder.start(1000);

    activeSession = {
      leadId: lead.id,
      startMs: Date.now(),
      mediaRecorder,
      chunks,
      mimeType: mediaRecorder.mimeType || mimeType || "audio/webm",
      micStream,
      mixCtx,
      mixDest,
      mixGain,
      analyser,
      hasTwoWayAudio: hasTwoWay,
      speechRec,
      getLiveTranscript: () => [liveTranscriptPieces.filter(Boolean).join(". "), interimPiece].filter(Boolean).join(" ").trim(),
      timerId: null,
      vuRafId: null
    };

    activeSession.timerId = setInterval(updateActiveTimerUI, 1000);
    startVuMeterAnimation();
    showFloatingDock();
    refreshAllRecorderUI();
    return true;
  }

  function startVuMeterAnimation() {
    if (!activeSession || !activeSession.analyser) return;
    const analyser = activeSession.analyser;
    const dataArr = new Uint8Array(analyser.frequencyBinCount);
    const loop = () => {
      if (!activeSession) return;
      analyser.getByteFrequencyData(dataArr);
      let sum = 0;
      for (let i = 0; i < dataArr.length; i++) sum += dataArr[i];
      const avg = sum / Math.max(1, dataArr.length);
      const pct = Math.min(100, Math.max(6, Math.round((avg / 95) * 100)));
      const bar = document.getElementById("rcAiVuMeterFill");
      if (bar) bar.style.width = `${pct}%`;
      activeSession.vuRafId = requestAnimationFrame(loop);
    };
    activeSession.vuRafId = requestAnimationFrame(loop);
  }

  function cleanupActiveSessionStreams(sess) {
    if (!sess) return;
    if (sess.timerId) clearInterval(sess.timerId);
    if (sess.vuRafId) cancelAnimationFrame(sess.vuRafId);
    if (sess.speechRec) {
      const sr = sess.speechRec;
      sess.speechRec = null;
      try { sr.stop(); } catch (_) {}
    }
    if (sess.micStream) sess.micStream.getTracks().forEach((t) => t.stop());
    if (sess.mixCtx) {
      try { sess.mixCtx.close(); } catch (_) {}
    }
  }

  async function cancelActiveRecording(silent) {
    if (!activeSession) {
      hideFloatingDock();
      return;
    }
    const sess = activeSession;
    activeSession = null;
    try {
      if (sess.mediaRecorder && sess.mediaRecorder.state !== "inactive") sess.mediaRecorder.stop();
    } catch (_) {}
    cleanupActiveSessionStreams(sess);
    hideFloatingDock();
    refreshAllRecorderUI();
    if (!silent && bridge && bridge.toast) {
      bridge.toast("🗑️ Đã hủy phiên ghi âm hiện tại.");
    }
  }

  async function stopAndAnalyzeActiveCall() {
    if (!activeSession || isAnalyzing) return;
    const sess = activeSession;
    activeSession = null;

    const durationSec = Math.max(1, Math.round((Date.now() - sess.startMs) / 1000));
    const transcriptFallback = sess.getLiveTranscript ? sess.getLiveTranscript() : "";
    const leadId = sess.leadId;
    const mimeType = sess.mimeType || "audio/webm";

    const audioBlob = await new Promise((resolve) => {
      if (!sess.mediaRecorder || sess.mediaRecorder.state === "inactive") {
        resolve(new Blob(sess.chunks, { type: mimeType }));
        return;
      }
      sess.mediaRecorder.onstop = () => resolve(new Blob(sess.chunks, { type: mimeType }));
      try {
        sess.mediaRecorder.stop();
      } catch (_) {
        resolve(new Blob(sess.chunks, { type: mimeType }));
      }
    });

    cleanupActiveSessionStreams(sess);
    await processAudioOrTranscriptForLead(leadId, {
      audioBlob,
      durationSec,
      transcriptFallback,
      sourceLabel: sess.hasTwoWayAudio ? "Ghi âm 2 chiều RingCentral" : "Ghi âm cuộc gọi"
    });
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const str = String(reader.result || "");
        const comma = str.indexOf(",");
        resolve(comma >= 0 ? str.slice(comma + 1) : str);
      };
      reader.onerror = () => reject(reader.error || new Error("Blob read error"));
      reader.readAsDataURL(blob);
    });
  }

  function tryParseAiJson(rawText) {
    if (!rawText) return null;
    let s = String(rawText).trim();
    s = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    try {
      return JSON.parse(s);
    } catch (_) {
      const firstBrace = s.indexOf("{");
      const lastBrace = s.lastIndexOf("}");
      if (firstBrace >= 0 && lastBrace > firstBrace) {
        try { return JSON.parse(s.slice(firstBrace, lastBrace + 1)); } catch (__) {}
      }
    }
    return null;
  }

  async function callGeminiQualificationAnalyst(lead, base64Audio, mimeType, transcriptFallback, durationSec) {
    await detectBackendEndpoints();
    const localKey = (localStorage.getItem(LS_AI_LOCAL_KEY) || "").trim();
    const isTranscriptOnly = !base64Audio;
    const prompt = buildLeadQualificationPrompt(lead, transcriptFallback, durationSec, isTranscriptOnly);

    if (endpoints.analyzeAudioUrl) {
      try {
        const res = await fetch(endpoints.analyzeAudioUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            apiKey: localKey || "",
            mimeType: mimeType || "audio/webm",
            base64Audio: base64Audio || "",
            prompt
          })
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.ok && data.rawJson) {
            const parsed = tryParseAiJson(data.rawJson);
            if (parsed) {
              return {
                rawObj: parsed,
                engineLabel: `Gemini Qualification AI (${data.modelUsed || "gemini-2.5-flash"})`,
                usedGemini: true
              };
            }
          }
        }
      } catch (_) {}
    }

    if (localKey && !localKey.startsWith("sk-") && !localKey.startsWith("gsk_")) {
      const cleanMime = String(mimeType || "audio/webm").split(";")[0].trim() || "audio/webm";
      const parts = [{ text: prompt }];
      if (base64Audio) {
        parts.push({ inline_data: { mime_type: cleanMime, data: base64Audio } });
      }
      const body = {
        contents: [{ role: "user", parts }],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 4096,
          responseMimeType: "application/json"
        }
      };
      for (const mName of ["gemini-2.5-flash", "gemini-2.0-flash"]) {
        try {
          const u = `https://generativelanguage.googleapis.com/v1beta/models/${mName}:generateContent?key=${encodeURIComponent(localKey)}`;
          const r = await fetch(u, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
          });
          if (r.ok) {
            const dec = await r.json();
            const rParts = (dec && dec.candidates && dec.candidates[0] && dec.candidates[0].content && dec.candidates[0].content.parts) || [];
            const txt = rParts.filter((p) => !p.thought).map((p) => p.text || "").join("").trim()
              || rParts.map((p) => p.text || "").join("").trim();
            const parsed = tryParseAiJson(txt);
            if (parsed) {
              return {
                rawObj: parsed,
                engineLabel: `Gemini Qualification AI (${mName})`,
                usedGemini: true
              };
            }
          }
        } catch (_) {}
      }
    }

    return null;
  }

  async function uploadAudioToServer(leadId, recId, base64Audio, mimeType) {
    if (!base64Audio) return "";
    await detectBackendEndpoints();
    if (!endpoints.uploadAudioUrl) return "";
    try {
      const res = await fetch(endpoints.uploadAudioUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId,
          recId,
          mimeType: mimeType || "audio/webm",
          base64Audio
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.ok && data.streamUrl) return data.streamUrl;
      }
    } catch (_) {}
    return "";
  }

  function formatAuditCallLogNote(q, durationSec, sourceLabel) {
    const bucket = QUALIFICATION_BUCKETS[q.classification] || QUALIFICATION_BUCKETS.TIEM_NANG_IT;
    const scoreHeader = q.lead_score === null
      ? (q.dnc_or_invalid ? "🚫 CỜ ĐỎ DNC / KHÓA SỐ" : "⏸️ BƯỚC 1: CHƯA CHẤM ĐIỂM (Chưa tiếp cận sâu)")
      : `🎯 Điểm tín hiệu khách: ${q.lead_score}/100`;
    const slaHeader = q.sla_hours ? ` | ⏳ SLA: ${q.sla_hours}h` : "";

    const lines = [
      `🎙️ [AI Phân Tích Cuộc Gọi • ${formatDurationMMSS(durationSec)} | ${bucket.code} | ${scoreHeader}${slaHeader}]`
    ];
    for (const b of q.summaryBullets || []) {
      lines.push(`• ${b}`);
    }
    if (q.criteria) {
      const cSummary = CRITERIA_META.map((cm) => {
        const item = q.criteria[cm.key];
        return `${cm.key.toUpperCase()}: ${item ? item.score : 0}/${cm.max}`;
      }).join(" | ");
      lines.push(`📊 Ma trận 5 tiêu chí: [${cSummary}]`);
      for (const cm of CRITERIA_META) {
        const item = q.criteria[cm.key];
        if (item && item.score > 0 && item.customer_quote) {
          lines.push(`   ↳ ${cm.title} (${item.score}/${cm.max}đ): "${item.customer_quote}"`);
        }
      }
    }
    if (q.trapDetected && q.trapDetected !== "NONE" && q.trapNote) {
      lines.push(`🛡️ Kiểm tra bẫy tín hiệu: ${q.trapNote}`);
    }
    if (q.detectedCellPhone) {
      lines.push(`📱 Số Cell di động khách cung cấp: ${q.detectedCellPhone}`);
    }
    if (q.callbackWindow) {
      lines.push(`⏰ Khung giờ nên gọi lại: ${q.callbackWindow}`);
    }
    lines.push(`💡 Kết luận: ${q.closingReason}`);
    if (q.nextActionAdvice) {
      lines.push(`👉 Bước tiếp theo: ${q.nextActionAdvice}`);
    }
    return lines.join("\n");
  }

  async function processAudioOrTranscriptForLead(leadId, opts) {
    const o = opts || {};
    const lead = leadId && bridge && bridge.getLeadById ? bridge.getLeadById(leadId) : null;
    if (!lead) return;

    const audioBlob = o.audioBlob || null;
    const durationSec = Math.max(1, Number(o.durationSec) || 60);
    const mimeType = audioBlob ? (audioBlob.type || "audio/webm") : "";
    const transcriptFallback = String(o.transcriptFallback || "").trim();
    const recId = `rcai_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    isAnalyzing = true;
    showAnalyzingStateInDock(lead, durationSec);
    refreshAllRecorderUI();

    try {
      const base64Audio = audioBlob ? await blobToBase64(audioBlob) : "";
      const [uploadedUrl, gemWrap] = await Promise.all([
        base64Audio ? uploadAudioToServer(lead.id, recId, base64Audio, mimeType) : Promise.resolve(""),
        callGeminiQualificationAnalyst(lead, base64Audio, mimeType, transcriptFallback, durationSec)
      ]);

      const playbackUrl = uploadedUrl || (audioBlob ? URL.createObjectURL(audioBlob) : "");
      const qual = gemWrap && gemWrap.rawObj
        ? validateAndScoreQualification(gemWrap.rawObj, durationSec)
        : buildHeuristicQualificationFallback(lead, transcriptFallback, durationSec);

      const usedGemini = Boolean(gemWrap && gemWrap.usedGemini);
      const engineLabel = usedGemini
        ? gemWrap.engineLabel
        : "Bộ chấm điểm 4 Bước Nội bộ (Chưa gắn Gemini Key)";

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const repName = bridge && bridge.getRepName ? bridge.getRepName() : "Leon";
      const bucket = QUALIFICATION_BUCKETS[qual.classification] || QUALIFICATION_BUCKETS.TIEM_NANG_IT;

      // Tự động cập nhật Tên tiệm / Chủ tiệm nếu đang trống
      if (!lead.salonName && qual.detectedSalonName) lead.salonName = qual.detectedSalonName;
      if (!lead.ownerName && qual.detectedOwnerName) lead.ownerName = qual.detectedOwnerName;
      if (qual.detectedCellPhone) lead.personalCellPhone = qual.detectedCellPhone;

      // Gắn cờ Cờ Đỏ khóa số DNC nếu Bước 1.1 kích hoạt
      if (qual.dnc_or_invalid) {
        lead.dnc_or_invalid = true;
        lead.dncLockedAt = nowIso;
        lead.followUpAt = "";
      }

      // Gộp Quick Tags hợp lệ
      const allowedQuickTags = [
        "Đang làm khách", "Gọi lại đầu tuần", "Xin gửi SMS", "Xin gửi Email",
        "Chủ tiệm thân thiện", "Đang dùng bên khác", "Không bắt máy",
        "Gặp thợ - Chưa gặp chủ", "Quan tâm bảng giá", "Hẹn gọi tối giờ Mỹ"
      ];
      if (!Array.isArray(lead.tags)) lead.tags = [];
      for (const tg of qual.suggestedQuickTags || []) {
        const cleanTg = String(tg || "").trim();
        if (allowedQuickTags.includes(cleanTg) && !lead.tags.includes(cleanTg)) {
          lead.tags.push(cleanTg);
        }
      }

      // Lưu bản ghi âm (nếu có audio) vào lead.callRecordings
      if (playbackUrl) {
        if (!Array.isArray(lead.callRecordings)) lead.callRecordings = [];
        const scorePart = qual.lead_score !== null ? `${qual.lead_score}/100đ` : bucket.code;
        lead.callRecordings.unshift({
          id: recId,
          title: `${o.sourceLabel || "Ghi âm AI"} (${formatDurationMMSS(durationSec)}) — ${bucket.code} (${scorePart})`,
          url: playbackUrl,
          note: (qual.summaryBullets || []).map((b) => `• ${b}`).join("\n"),
          at: nowIso,
          by: repName,
          durationSec,
          aiScore: qual.lead_score
        });
      }

      // Lưu kết quả 4 Bước lên hồ sơ khách hàng
      lead.aiClassification = qual.classification;
      lead.aiClosingScore = qual.lead_score; // number (0..100) hoặc null khi dừng ở Bước 1
      lead.aiSlaHours = qual.sla_hours;
      lead.aiClosingReason = qual.closingReason;
      lead.aiRecommendedStage = qual.crmStage;
      lead.aiNextAction = qual.nextActionAdvice;
      lead.aiSummaryBullets = qual.summaryBullets;
      lead.aiCriteria = qual.criteria;
      lead.aiTrapDetected = qual.trapDetected;
      lead.aiTrapNote = qual.trapNote;
      lead.aiCallbackWindow = qual.callbackWindow;
      lead.aiAnalyzedAt = nowIso;

      const formattedNote = formatAuditCallLogNote(qual, durationSec, o.sourceLabel);
      const autoRoute = getAutoRoutePref();
      const targetStage = qual.crmStage; // "callback" | "low" | "warm" | "hot"
      const canAutoRoute = (autoRoute || qual.dnc_or_invalid) && lead.status !== "won" && targetStage && targetStage !== lead.status;

      if (!lead.assignedTo) lead.assignedTo = repName;

      if (canAutoRoute && bridge && typeof bridge.autoRouteLeadFromAi === "function") {
        await bridge.autoRouteLeadFromAi(lead.id, targetStage, formattedNote);
      } else {
        if (!Array.isArray(lead.callLogs)) lead.callLogs = [];
        lead.callLogs.unshift({
          id: `log_rcai_${nowMs}`,
          at: nowIso,
          by: repName,
          note: formattedNote,
          tags: [...lead.tags],
          stageTo: lead.status
        });
        lead.callCount = (Number(lead.callCount) || 0) + 1;
        lead.lastCalledAt = nowIso;
        if (lead.status === "hot" || lead.status === "warm") {
          lead.lastCaredAt = nowMs;
        }
        lead.updatedAt = nowIso;
        lead.updatedBy = repName;

        if (bridge && typeof bridge.persistLead === "function") {
          await bridge.persistLead(lead);
        }
      }

      if (window.SimpleCRMSalesPowerTools && typeof window.SimpleCRMSalesPowerTools.invalidateLeadNba === "function") {
        window.SimpleCRMSalesPowerTools.invalidateLeadNba(lead.id);
      }

      lastAnalysisResult = {
        leadId: lead.id,
        salonLabel: lead.salonName || lead._formattedPhone || lead.phone,
        qual,
        bucket,
        autoRouted: canAutoRoute,
        playbackUrl,
        engineLabel,
        needsGeminiKeyHint: !usedGemini
      };

      isAnalyzing = false;
      renderCompletedAnalysisInDock(lastAnalysisResult);
      refreshAllRecorderUI();
    } catch (err) {
      isAnalyzing = false;
      hideFloatingDock();
      refreshAllRecorderUI();
      if (bridge && bridge.toast) {
        bridge.toast(`⚠️ Lỗi phân tích cuộc gọi: ${err && err.message ? err.message : err}`);
      }
    }
  }

  async function handleUploadedAudioFile(leadId, fileObj) {
    if (!leadId || !fileObj) return;
    let durationEst = 45;
    try {
      durationEst = await new Promise((resolve) => {
        const tempUrl = URL.createObjectURL(fileObj);
        const aud = new Audio();
        const done = (val) => {
          URL.revokeObjectURL(tempUrl);
          resolve(val);
        };
        aud.onloadedmetadata = () => done(isFinite(aud.duration) && aud.duration > 0 ? Math.round(aud.duration) : 45);
        aud.onerror = () => done(45);
        setTimeout(() => done(45), 2500);
        aud.src = tempUrl;
      });
    } catch (_) {}

    await processAudioOrTranscriptForLead(leadId, {
      audioBlob: fileObj,
      durationSec: durationEst,
      transcriptFallback: "",
      sourceLabel: `File ghi âm (${fileObj.name.slice(0, 28)})`
    });
  }

  // ==================== GIAO DIỆN THANH GHI ÂM & SCORECARD 4 BƯỚC ====================
  function renderCriteriaBreakdownHtml(criteriaObj) {
    if (!criteriaObj) return "";
    const rows = CRITERIA_META.map((cm) => {
      const it = criteriaObj[cm.key] || { score: 0, max: cm.max, customer_quote: "" };
      const pct = Math.round((it.score / cm.max) * 100);
      const quoteHtml = it.customer_quote
        ? `<div class="rcai-crit-quote">🗣️ CUSTOMER: "${esc(it.customer_quote)}"</div>`
        : `<div class="rcai-crit-noquote">Không có phát ngôn bằng chứng từ khách (0đ)</div>`;
      return `
        <div class="rcai-crit-item ${it.score > 0 ? "has-pts" : ""}">
          <div class="rcai-crit-head">
            <span class="rcai-crit-name">${esc(cm.title)}</span>
            <strong class="rcai-crit-pts">${it.score}/${cm.max}đ</strong>
          </div>
          <div class="rcai-crit-bar"><div class="rcai-crit-fill" style="width:${pct}%"></div></div>
          ${quoteHtml}
        </div>
      `;
    }).join("");
    return `<div class="rcai-criteria-grid">${rows}</div>`;
  }

  function renderTopQualificationBadgeHtml(qual) {
    if (!qual) return "";
    if (qual.dnc_or_invalid) {
      return `<span class="rcai-score-pill is-dnc">🚫 CỜ ĐỎ DNC / KHÓA SỐ • TIEM_NANG_IT</span>`;
    }
    if (qual.lead_score === null) {
      return `<span class="rcai-score-pill is-low">⏰ GOI_LAI_SAU • Chưa chấm điểm (Bước 1)</span>`;
    }
    const cls = qual.classification === "RAT_TIEM_NANG"
      ? "is-high"
      : (qual.classification === "TIEM_NANG_VUA" ? "is-mid" : "is-low");
    const slaTxt = qual.sla_hours ? ` • SLA ${qual.sla_hours}h` : "";
    return `<span class="rcai-score-pill ${cls}">🎯 ${qual.lead_score}/100đ • ${esc(qual.classification)}${slaTxt}</span>`;
  }

  function ensureDockMounted() {
    if (document.getElementById("rcAiRecorderDock")) return;
    const dock = document.createElement("div");
    dock.id = "rcAiRecorderDock";
    dock.className = "rcai-dock";
    dock.hidden = true;
    document.body.appendChild(dock);

    if (!document.getElementById("rcAiHiddenFileInput")) {
      const fInput = document.createElement("input");
      fInput.type = "file";
      fInput.id = "rcAiHiddenFileInput";
      fInput.accept = "audio/*,.mp3,.m4a,.wav,.webm,.ogg,.mp4";
      fInput.hidden = true;
      document.body.appendChild(fInput);
      fInput.addEventListener("change", () => {
        const targetLeadId = fInput.getAttribute("data-target-lead") || (bridge && bridge.getActiveDrawerLeadId ? bridge.getActiveDrawerLeadId() : "");
        if (fInput.files && fInput.files[0] && targetLeadId) {
          handleUploadedAudioFile(targetLeadId, fInput.files[0]);
        }
        fInput.value = "";
      });
    }

    dock.addEventListener("click", async (e) => {
      const actBtn = e.target.closest("[data-rcai-act]");
      if (!actBtn) return;
      const act = actBtn.getAttribute("data-rcai-act");
      const leadId = actBtn.getAttribute("data-lead-id") || "";

      if (act === "stop-analyze") {
        await stopAndAnalyzeActiveCall();
      } else if (act === "cancel-rec") {
        await cancelActiveRecording(false);
      } else if (act === "connect-sys-audio") {
        await connectSystemAudioForShift();
      } else if (act === "start-rec-now") {
        if (leadId) await startCallRecording(leadId, { silentIfBlocked: false });
      } else if (act === "close-dock") {
        hideFloatingDock();
      } else if (act === "open-lead-drawer") {
        if (leadId && bridge && bridge.openCallDrawer) bridge.openCallDrawer(leadId);
      } else if (act === "apply-rec-stage") {
        const targetStage = actBtn.getAttribute("data-stage") || "";
        if (leadId && targetStage && bridge && bridge.requestStageChange) {
          await bridge.requestStageChange(leadId, targetStage);
          hideFloatingDock();
        }
      } else if (act === "open-ai-key-box") {
        hideFloatingDock();
        const fab = document.getElementById("aiSupportFab");
        if (fab) fab.click();
        setTimeout(() => {
          const btnSet = document.getElementById("btnToggleAiSettings");
          const box = document.getElementById("aiSettingsBox");
          if (btnSet && box && box.hidden) btnSet.click();
        }, 120);
      }
    });

    dock.addEventListener("change", (e) => {
      if (e.target && e.target.id === "chkRcAiAutoRouteDock") {
        setAutoRoutePref(Boolean(e.target.checked));
        refreshAllRecorderUI();
      }
    });
  }

  function showFloatingDock() {
    ensureDockMounted();
    const dock = document.getElementById("rcAiRecorderDock");
    if (!dock || !activeSession) return;
    const lead = bridge && bridge.getLeadById ? bridge.getLeadById(activeSession.leadId) : null;
    const title = lead ? (lead.salonName || lead._formattedPhone || lead.phone) : "Cuộc gọi RingCentral";
    const twoWay = hasLiveSystemAudio();
    const autoRoute = getAutoRoutePref();

    dock.hidden = false;
    dock.innerHTML = `
      <div class="rcai-dock-card is-recording">
        <div class="rcai-dock-top">
          <div class="rcai-rec-badge">
            <span class="rcai-rec-dot"></span>
            <strong>ĐANG GHI ÂM</strong>
            <span id="rcAiLiveTimer">00:00</span>
          </div>
          <span class="rcai-lead-name" title="${esc(title)}">${esc(title)}</span>
          <button type="button" class="rcai-btn-cancel-mini" data-rcai-act="cancel-rec" title="Hủy không lưu cuộc gọi này">✕</button>
        </div>

        <div class="rcai-vu-track">
          <div class="rcai-vu-fill" id="rcAiVuMeterFill" style="width:12%"></div>
        </div>

        <div class="rcai-source-row">
          ${twoWay
            ? `<span class="rcai-src-pill is-2way">🟢 Thu 2 chiều: SALE (Mic) + CUSTOMER (RingCentral)</span>`
            : `<span class="rcai-src-pill is-mic">🎙️ Mới thu Mic Sale</span>
               <button type="button" class="rcai-btn-add-sys" data-rcai-act="connect-sys-audio">+ 🔊 Bật thu tiếng CUSTOMER</button>`}
        </div>

        <div class="rcai-live-transcript" id="rcAiLiveTranscriptBox">Đang lắng nghe tín hiệu hội thoại...</div>

        <div class="rcai-dock-foot">
          <label class="rcai-autoroute-chk">
            <input type="checkbox" id="chkRcAiAutoRouteDock" ${autoRoute ? "checked" : ""} />
            <span>AI tự xếp nhóm (4 Bước)</span>
          </label>
          <button type="button" class="rcai-btn-stop-analyze" data-rcai-act="stop-analyze">
            ⏹️ Cúp máy &amp; Chấm Điểm AI
          </button>
        </div>
      </div>
    `;
  }

  function openDockIdleReady(leadId, helperMsg) {
    ensureDockMounted();
    const dock = document.getElementById("rcAiRecorderDock");
    const lead = leadId && bridge && bridge.getLeadById ? bridge.getLeadById(leadId) : null;
    if (!dock || !lead) return;
    const title = lead.salonName || lead._formattedPhone || lead.phone;
    dock.hidden = false;
    dock.innerHTML = `
      <div class="rcai-dock-card">
        <div class="rcai-dock-top">
          <strong>🎙️ Ghi Âm AI • ${esc(title)}</strong>
          <button type="button" class="rcai-btn-cancel-mini" data-rcai-act="close-dock">✕</button>
        </div>
        <div class="rcai-idle-msg">${esc(helperMsg || "Bấm nút bên dưới để bắt đầu ghi âm & phân tích 4 Bước cho cuộc gọi RingCentral.")}</div>
        <div class="rcai-dock-foot">
          <button type="button" class="rcai-btn-add-sys" data-rcai-act="connect-sys-audio">🔊 Nối tiếng CUSTOMER</button>
          <button type="button" class="rcai-btn-stop-analyze" data-rcai-act="start-rec-now" data-lead-id="${esc(lead.id)}">🔴 Bắt đầu Ghi Âm</button>
        </div>
      </div>
    `;
  }

  function showAnalyzingStateInDock(lead, durationSec) {
    ensureDockMounted();
    const dock = document.getElementById("rcAiRecorderDock");
    if (!dock) return;
    const title = lead ? (lead.salonName || lead._formattedPhone || lead.phone) : "";
    dock.hidden = false;
    dock.innerHTML = `
      <div class="rcai-dock-card is-analyzing">
        <div class="rcai-analyzing-row">
          <div class="rcai-spinner"></div>
          <div>
            <strong>🤖 AI đang tách vai SALE / CUSTOMER &amp; chấm 5 tiêu chí (${formatDurationMMSS(durationSec)})...</strong>
            <div class="rcai-analyzing-sub">${esc(title)} — Kiểm tra Lọc cứng Bước 1, Bằng chứng CUSTOMER &amp; Bẫy tín hiệu giả</div>
          </div>
        </div>
      </div>
    `;
  }

  function renderCompletedAnalysisInDock(res) {
    ensureDockMounted();
    const dock = document.getElementById("rcAiRecorderDock");
    if (!dock || !res || !res.qual) return;
    const q = res.qual;
    const bulletsHtml = (q.summaryBullets || []).map((b) => `<li>${esc(b)}</li>`).join("");
    const trapHtml = q.trapDetected && q.trapDetected !== "NONE" && q.trapNote
      ? `<div class="rcai-trap-banner">🛡️ ${esc(q.trapNote)}</div>`
      : "";
    const cellHtml = q.detectedCellPhone
      ? `<div class="rcai-cell-banner">📱 Số Cell cá nhân khách đọc: <strong>${esc(q.detectedCellPhone)}</strong></div>`
      : "";
    const routeInfoHtml = res.autoRouted
      ? `<div class="rcai-routed-banner">⚡ Đã xếp nhóm <strong>${esc(res.bucket.label)}</strong>${q.dnc_or_invalid ? " &amp; Khóa số DNC" : ""}</div>`
      : `<div class="rcai-suggest-row">
           <span>🤖 Kết quả phân loại: <strong>${esc(res.bucket.label)}</strong></span>
           <button type="button" class="rcai-btn-apply-stage" data-rcai-act="apply-rec-stage" data-lead-id="${esc(res.leadId)}" data-stage="${esc(q.crmStage)}">Chuyển ngay →</button>
         </div>`;
    const keyHintHtml = res.needsGeminiKeyHint
      ? `<button type="button" class="rcai-key-hint-btn" data-rcai-act="open-ai-key-box">🔑 Gắn Gemini API Key để AI nghe trực tiếp tiếng CUSTOMER 2 chiều chuẩn 100% →</button>`
      : "";

    dock.hidden = false;
    dock.innerHTML = `
      <div class="rcai-dock-card is-completed ${q.dnc_or_invalid ? "is-dnc-card" : ""}">
        <div class="rcai-dock-top">
          <div class="rcai-done-head">
            ${renderTopQualificationBadgeHtml(q)}
            <strong class="rcai-lead-name">${esc(res.salonLabel)}</strong>
          </div>
          <button type="button" class="rcai-btn-cancel-mini" data-rcai-act="close-dock" title="Đóng">✕</button>
        </div>

        ${routeInfoHtml}
        ${trapHtml}
        ${cellHtml}

        <ul class="rcai-bullets-list">${bulletsHtml}</ul>
        ${q.criteria ? `<details class="rcai-crit-details"><summary>📊 Xem bảng điểm 5 Tiêu chí &amp; Trích dẫn lời nói CUSTOMER</summary>${renderCriteriaBreakdownHtml(q.criteria)}</details>` : ""}
        <div class="rcai-reason-line">💡 ${esc(q.closingReason)}</div>
        ${q.nextActionAdvice ? `<div class="rcai-next-line">👉 <strong>Bước tiếp:</strong> ${esc(q.nextActionAdvice)}</div>` : ""}
        ${keyHintHtml}

        <div class="rcai-dock-foot">
          <span class="rcai-engine-tag">${esc(res.engineLabel)}</span>
          <button type="button" class="rcai-btn-open-card" data-rcai-act="open-lead-drawer" data-lead-id="${esc(res.leadId)}">📝 Mở Hồ sơ chi tiết</button>
        </div>
      </div>
    `;
  }

  function hideFloatingDock() {
    const dock = document.getElementById("rcAiRecorderDock");
    if (dock) dock.hidden = true;
  }

  function updateActiveTimerUI() {
    if (!activeSession) return;
    const sec = Math.floor((Date.now() - activeSession.startMs) / 1000);
    const elTimer = document.getElementById("rcAiLiveTimer");
    if (elTimer) elTimer.textContent = formatDurationMMSS(sec);
    const drTimer = document.getElementById("drawerRcAiTimer");
    if (drTimer) drTimer.textContent = formatDurationMMSS(sec);
  }

  function updateLiveTranscriptPreviewUI() {
    if (!activeSession || !activeSession.getLiveTranscript) return;
    const txt = activeSession.getLiveTranscript();
    const box = document.getElementById("rcAiLiveTranscriptBox");
    if (box && txt) box.textContent = `💬 "${txt.slice(-160)}"`;
  }

  // ==================== KHỐI PHÂN TÍCH 4 BƯỚC TRONG #callDrawer ====================
  function mountDrawerAiRecorderSection() {
    if (document.getElementById("drawerRcAiSection")) return;
    const drawerBody = document.querySelector("#callDrawer .drawer-body");
    const noteInput = document.getElementById("drawerNoteInput");
    const noteSection = noteInput ? noteInput.closest(".drawer-section") : null;
    if (!drawerBody || !noteSection) return;

    const sec = document.createElement("div");
    sec.id = "drawerRcAiSection";
    sec.className = "drawer-section drawer-rcai-section";
    drawerBody.insertBefore(sec, noteSection);

    sec.addEventListener("click", async (e) => {
      const actEl = e.target.closest("[data-drcai-act]");
      if (!actEl) return;
      const act = actEl.getAttribute("data-drcai-act");
      const leadId = bridge && bridge.getActiveDrawerLeadId ? bridge.getActiveDrawerLeadId() : "";
      const lead = leadId && bridge && bridge.getLeadById ? bridge.getLeadById(leadId) : null;
      if (!lead) return;

      if (act === "unlock-dnc") {
        lead.dnc_or_invalid = false;
        lead.updatedAt = new Date().toISOString();
        if (bridge && bridge.persistLead) await bridge.persistLead(lead);
        if (bridge && bridge.toast) bridge.toast("🔓 Đã mở khóa cờ DNC cho số điện thoại này.");
        return;
      }

      if (act === "call-and-record") {
        if (lead.dnc_or_invalid) {
          if (bridge && bridge.toast) bridge.toast("🚫 Số này đang bị khóa Cờ Đỏ DNC / Số hỏng! Bấm 'Mở khóa số' nếu muốn gọi lại.");
          return;
        }
        const e164 = `+1${String(lead.phone || "").replace(/\D/g, "").slice(-10)}`;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(e164);
        } catch (_) {}

        await startCallRecording(lead.id, { silentIfBlocked: false });

        const voipCfg = window.SimpleCRMSalesPowerTools && window.SimpleCRMSalesPowerTools.getVoipSettings
          ? window.SimpleCRMSalesPowerTools.getVoipSettings()
          : { provider: "ringcentral_app" };
        if (voipCfg.provider === "ringcentral_web") {
          window.open("https://app.ringcentral.com/", "SimpleCRMRingCentralWeb", "noopener");
        } else if (voipCfg.provider === "ringcentral_app" || voipCfg.provider === "tel_default") {
          window.location.href = `rcapp://r/call?number=${encodeURIComponent(e164)}`;
        } else if (window.SimpleCRMSalesPowerTools && window.SimpleCRMSalesPowerTools.buildVoipCallHref) {
          window.location.href = window.SimpleCRMSalesPowerTools.buildVoipCallHref(lead.phone);
        }
      } else if (act === "stop-analyze") {
        await stopAndAnalyzeActiveCall();
      } else if (act === "connect-sys") {
        await connectSystemAudioForShift();
      } else if (act === "disconnect-sys") {
        disconnectSystemAudio();
      } else if (act === "upload-file") {
        const fInput = document.getElementById("rcAiHiddenFileInput");
        if (fInput) {
          fInput.setAttribute("data-target-lead", lead.id);
          fInput.click();
        }
      } else if (act === "toggle-transcript-box") {
        const box = document.getElementById("drawerRcAiTranscriptBox");
        if (box) {
          box.hidden = !box.hidden;
          if (!box.hidden) {
            const ta = document.getElementById("drawerRcAiTranscriptInput");
            if (ta) ta.focus();
          }
        }
      } else if (act === "run-transcript-analyze") {
        const ta = document.getElementById("drawerRcAiTranscriptInput");
        const textVal = ta ? ta.value.trim() : "";
        if (!textVal) {
          if (ta) ta.focus();
          if (bridge && bridge.toast) bridge.toast("Hãy dán nội dung bản chép lời cuộc gọi / tin nhắn cần AI chấm điểm!");
          return;
        }
        await processAudioOrTranscriptForLead(lead.id, {
          audioBlob: null,
          durationSec: Math.max(20, Math.round(textVal.split(/\s+/).length / 2.2)),
          transcriptFallback: textVal,
          sourceLabel: "Phân tích Hội thoại AI"
        });
      } else if (act === "apply-ai-stage") {
        const st = actEl.getAttribute("data-stage") || "";
        if (st && bridge && bridge.requestStageChange) {
          await bridge.requestStageChange(lead.id, st);
        }
      }
    });

    sec.addEventListener("change", (e) => {
      if (e.target && e.target.id === "chkDrawerAutoRecOnCall") {
        setAutoRecordPref(Boolean(e.target.checked));
      } else if (e.target && e.target.id === "chkDrawerAiAutoRoute") {
        setAutoRoutePref(Boolean(e.target.checked));
      }
    });
  }

  function renderDrawerAiRecorderSection(lead) {
    mountDrawerAiRecorderSection();
    const sec = document.getElementById("drawerRcAiSection");
    if (!sec) return;
    if (!lead) {
      sec.hidden = true;
      return;
    }
    sec.hidden = false;

    const isRecThis = Boolean(activeSession && activeSession.leadId === lead.id);
    const twoWay = hasLiveSystemAudio();
    const autoRec = getAutoRecordPref();
    const autoRoute = getAutoRoutePref();

    const dncLockBannerHtml = lead.dnc_or_invalid
      ? `<div class="rcai-dnc-lock-banner">
           <span>🚫 <strong>SỐ ĐÃ KHÓA (Cờ Đỏ DNC / Số hỏng)</strong> — Khách yêu cầu không gọi lại hoặc số sai.</span>
           <button type="button" class="rcai-btn-unlock-dnc" data-drcai-act="unlock-dnc">🔓 Mở khóa số</button>
         </div>`
      : "";

    let aiEvalCardHtml = "";
    if (lead.aiClassification || typeof lead.aiClosingScore === "number" || lead.dnc_or_invalid) {
      const qualSnap = {
        dnc_or_invalid: Boolean(lead.dnc_or_invalid),
        classification: lead.aiClassification || (lead.status === "hot" ? "RAT_TIEM_NANG" : (lead.status === "warm" ? "TIEM_NANG_VUA" : (lead.status === "callback" ? "GOI_LAI_SAU" : "TIEM_NANG_IT"))),
        lead_score: typeof lead.aiClosingScore === "number" ? lead.aiClosingScore : null,
        sla_hours: lead.aiSlaHours || null
      };
      const bullets = Array.isArray(lead.aiSummaryBullets)
        ? lead.aiSummaryBullets.map((b) => `<li>${esc(b)}</li>`).join("")
        : "";
      const recStage = lead.aiRecommendedStage || "";
      const showApplyBtn = recStage && recStage !== lead.status && lead.status !== "won";
      const latestRec = Array.isArray(lead.callRecordings) && lead.callRecordings.length > 0 ? lead.callRecordings[0] : null;
      const bucketInfo = QUALIFICATION_BUCKETS[qualSnap.classification] || QUALIFICATION_BUCKETS.TIEM_NANG_IT;

      aiEvalCardHtml = `
        <div class="rcai-eval-box ${lead.dnc_or_invalid ? "is-dnc-box" : ""}">
          <div class="rcai-eval-head">
            ${renderTopQualificationBadgeHtml(qualSnap)}
            ${showApplyBtn
              ? `<button type="button" class="rcai-btn-apply-stage" data-drcai-act="apply-ai-stage" data-stage="${esc(recStage)}">Chuyển sang ${esc(bucketInfo.shortLabel)} →</button>`
              : ""}
          </div>
          ${lead.personalCellPhone ? `<div class="rcai-cell-banner">📱 Số Cell cá nhân: <strong>${esc(lead.personalCellPhone)}</strong></div>` : ""}
          ${lead.aiTrapDetected && lead.aiTrapDetected !== "NONE" && lead.aiTrapNote ? `<div class="rcai-trap-banner">🛡️ ${esc(lead.aiTrapNote)}</div>` : ""}
          ${bullets ? `<ul class="rcai-bullets-list">${bullets}</ul>` : ""}
          ${lead.aiCriteria ? `<details class="rcai-crit-details"><summary>📊 Chi tiết 5 Tiêu chí (100đ) &amp; Trích dẫn lời CUSTOMER</summary>${renderCriteriaBreakdownHtml(lead.aiCriteria)}</details>` : ""}
          ${lead.aiClosingReason ? `<div class="rcai-reason-line">💡 ${esc(lead.aiClosingReason)}</div>` : ""}
          ${lead.aiNextAction ? `<div class="rcai-next-line">👉 <strong>Bước tiếp:</strong> ${esc(lead.aiNextAction)}</div>` : ""}
          ${latestRec && latestRec.url ? `<audio controls preload="none" class="rcai-inline-audio" src="${esc(latestRec.url)}"></audio>` : ""}
        </div>
      `;
    }

    const sysBtnHtml = twoWay
      ? `<button type="button" class="rcai-sys-btn is-connected" data-drcai-act="disconnect-sys" title="Đang thu đủ 2 chiều SALE + CUSTOMER cho cả ca">🟢 Đã nối 2 chiều (SALE + CUSTOMER)</button>`
      : `<button type="button" class="rcai-sys-btn" data-drcai-act="connect-sys" title="Bấm 1 lần đầu ca để thu rõ giọng CUSTOMER từ App RingCentral">🔊 Bấm nối Tiếng Khách (1 lần đầu ca)</button>`;

    const mainBtnHtml = isRecThis
      ? `<button type="button" class="rcai-main-call-btn is-recording" data-drcai-act="stop-analyze">
           ⏹️ Đang ghi (<span id="drawerRcAiTimer">00:00</span>) — Cúp máy &amp; Chấm Điểm 4 Bước
         </button>`
      : `<button type="button" class="rcai-main-call-btn ${lead.dnc_or_invalid ? "is-locked-dnc" : ""}" data-drcai-act="call-and-record" ${isAnalyzing ? "disabled" : ""}>
           ${lead.dnc_or_invalid ? "🔒 Số Đã Khóa (Cờ Đỏ DNC)" : "🟠🎙️ Gọi RingCentral &amp; Ghi Âm AI (4 Bước)"}
         </button>`;

    sec.innerHTML = `
      <div class="drawer-rcai-head">
        <span class="drawer-rcai-title">🎙️ AI Phân Tích Ghi Âm &amp; Chấm Điểm Tín Hiệu Khách (4 Bước)</span>
        ${sysBtnHtml}
      </div>

      ${dncLockBannerHtml}

      <div class="drawer-rcai-actions">
        ${mainBtnHtml}
        <button type="button" class="rcai-upload-btn" data-drcai-act="upload-file" ${isAnalyzing ? "disabled" : ""} title="Tải file ghi âm (.mp3, .m4a, .wav, .webm) lên để AI chấm ma trận 5 tiêu chí">
          📤 File ghi âm
        </button>
        <button type="button" class="rcai-upload-btn" data-drcai-act="toggle-transcript-box" ${isAnalyzing ? "disabled" : ""} title="Dán đoạn hội thoại / bản chép lời cuộc gọi để AI phân tích 4 Bước">
          📝 Dán hội thoại
        </button>
      </div>

      <div id="drawerRcAiTranscriptBox" class="rcai-transcript-box" hidden>
        <textarea id="drawerRcAiTranscriptInput" rows="3" placeholder="Dán bản chép lời cuộc gọi hoặc hội thoại SALE / CUSTOMER vào đây để AI chấm ma trận 5 tiêu chí (100đ)..."></textarea>
        <div style="display:flex;justify-content:flex-end;margin-top:6px;">
          <button type="button" class="rcai-btn-apply-stage" data-drcai-act="run-transcript-analyze">🤖 Chấm Điểm Tín Hiệu Khách Ngay</button>
        </div>
      </div>

      <div class="drawer-rcai-toggles">
        <label class="rcai-toggle-lbl">
          <input type="checkbox" id="chkDrawerAutoRecOnCall" ${autoRec ? "checked" : ""} />
          <span>Tự bật Ghi âm khi bấm nút 📞 Gọi</span>
        </label>
        <label class="rcai-toggle-lbl">
          <input type="checkbox" id="chkDrawerAiAutoRoute" ${autoRoute ? "checked" : ""} />
          <span>AI tự chuyển nhóm &amp; gán SLA (24h/48h)</span>
        </label>
      </div>

      ${aiEvalCardHtml}
    `;
  }

  function refreshAllRecorderUI() {
    if (activeSession) showFloatingDock();
    const activeDrawerId = bridge && bridge.getActiveDrawerLeadId ? bridge.getActiveDrawerLeadId() : "";
    if (activeDrawerId && bridge && bridge.getLeadById) {
      renderDrawerAiRecorderSection(bridge.getLeadById(activeDrawerId));
    }
  }

  function notifyOutboundCallTriggered(lead) {
    if (!lead || lead.dnc_or_invalid || !getAutoRecordPref()) return;
    startCallRecording(lead.id, { silentIfBlocked: true });
  }

  function renderLeadScoreBadgeHtml(lead) {
    if (!lead) return "";
    if (lead.dnc_or_invalid) {
      return `<span class="ai-closing-badge is-dnc" title="Cờ Đỏ DNC / Số hỏng — Đã khóa gọi đi trên CRM">🚫 KHÓA SỐ / DNC</span>`;
    }
    if (typeof lead.aiClosingScore === "number") {
      const sc = Math.round(lead.aiClosingScore);
      const code = lead.aiClassification || (sc > 70 ? "RAT_TIEM_NANG" : (sc >= 40 ? "TIEM_NANG_VUA" : "TIEM_NANG_IT"));
      const cls = code === "RAT_TIEM_NANG" ? "is-high" : (code === "TIEM_NANG_VUA" ? "is-mid" : "is-low");
      const tip = [`Điểm tín hiệu CUSTOMER: ${sc}/100 (${code})`, lead.aiClosingReason || ""].filter(Boolean).join(" — ");
      return `<span class="ai-closing-badge ${cls}" title="${esc(tip)}">🎯 ${sc}/100đ</span>`;
    }
    if (lead.aiClassification === "GOI_LAI_SAU") {
      return `<span class="ai-closing-badge is-low" title="${esc(lead.aiClosingReason || "Bước 1: Chưa tiếp cận thực chất — Gọi lại sau")}">⏰ Gọi lại sau (Bước 1)</span>`;
    }
    return "";
  }

  function init(appBridge) {
    bridge = appBridge || {};
    ensureDockMounted();
    detectBackendEndpoints();
  }

  window.SimpleCRMRingCentralAIRecorder = {
    init,
    QUALIFICATION_BUCKETS,
    CRITERIA_META,
    validateAndScoreQualification,
    buildHeuristicQualificationFallback,
    startCallRecording,
    stopAndAnalyzeActiveCall,
    cancelActiveRecording,
    connectSystemAudioForShift,
    processAudioOrTranscriptForLead,
    handleUploadedAudioFile,
    notifyOutboundCallTriggered,
    renderDrawerAiRecorderSection,
    renderLeadScoreBadgeHtml
  };
})();
