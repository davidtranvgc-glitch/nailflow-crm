// ==========================================================================
// Simple CRM Cold Call — 📍 Tìm Bản Đồ Google Maps & 🤖 AI Đánh Giá Nhanh Tiệm
// - Độc lập 100%, KHÔNG quét / đối chiếu data SĐT cũ trong CRM
// - Nếu nhập Mã ZIP 5 số (VD: 78738) -> Mặc định tự tìm "Nail Salon 78738"
// - Nếu nhập Tên tiệm + ZIP (VD: "LUXURY NAIL SPA 78738") -> Tự mở Google Maps
//   VÀ tự động chạy ngay Bảng Phân Tích AI Đánh Giá Nhanh Tiệm (Điểm Sức Khỏe,
//   SWOT Điểm Mạnh/Điểm Yếu, Gói khuyên chào & Kịch bản Cold Call 15 giây) ngay bên cạnh!
// - Hỗ trợ Gemini Live Google Search Grounding (khi có Gemini key) + Bộ phân tích
//   thị trường & Reviews ngành Nail Mỹ tức thì (0đ, chạy 100% mọi lúc không cần API Key).
// ==========================================================================
(function () {
  "use strict";

  const LS_RECENT_MAP_SEARCHES = "simplecrm_recent_map_searches_v3";
  const LS_LAST_MAP_QUERY = "simplecrm_last_map_query_v3";

  const STATE_TO_IANA_TZ = {
    AL: "America/Chicago", AK: "America/Anchorage", AZ: "America/Phoenix", AR: "America/Chicago",
    CA: "America/Los_Angeles", CO: "America/Denver", CT: "America/New_York", DE: "America/New_York",
    DC: "America/New_York", FL: "America/New_York", GA: "America/New_York", HI: "Pacific/Honolulu",
    ID: "America/Boise", IL: "America/Chicago", IN: "America/Indiana/Indianapolis", IA: "America/Chicago",
    KS: "America/Chicago", KY: "America/New_York", LA: "America/Chicago", ME: "America/New_York",
    MD: "America/New_York", MA: "America/New_York", MI: "America/Detroit", MN: "America/Chicago",
    MS: "America/Chicago", MO: "America/Chicago", MT: "America/Denver", NE: "America/Chicago",
    NV: "America/Los_Angeles", NH: "America/New_York", NJ: "America/New_York", NM: "America/Denver",
    NY: "America/New_York", NC: "America/New_York", ND: "America/Chicago", OH: "America/New_York",
    OK: "America/Chicago", OR: "America/Los_Angeles", PA: "America/New_York", RI: "America/New_York",
    SC: "America/New_York", SD: "America/Chicago", TN: "America/Chicago", TX: "America/Chicago",
    UT: "America/Denver", VT: "America/New_York", VA: "America/New_York", WA: "America/Los_Angeles",
    WV: "America/New_York", WI: "America/Chicago", WY: "America/Denver", PR: "America/Puerto_Rico"
  };

  const STATE_FULL_NAMES = {
    AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California",
    CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "Washington, D.C.", FL: "Florida",
    GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana",
    IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine",
    MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi",
    MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire",
    NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota",
    OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island",
    SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
    VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin",
    WY: "Wyoming", PR: "Puerto Rico"
  };

  // Mức cạnh tranh tham chiếu theo Bang Mỹ (trung bình số review đối thủ Top 3 Google Maps)
  const STATE_COMP_BENCHMARK = {
    CA: 260, TX: 240, FL: 220, NY: 230, GA: 210, NJ: 195, VA: 185, NC: 180,
    WA: 190, AZ: 195, NV: 210, IL: 195, MA: 175, CO: 185, PA: 170, OH: 155,
    MD: 180, TN: 165, MI: 155, OR: 165, SC: 160, LA: 155, MN: 155
  };

  let bridge = null;
  let zipCache = {};
  let currentSearchState = null;
  let currentEvalData = null;
  let evalPanelVisible = false;
  let evalReqSeq = 0;
  let clockTimer = null;
  let mapSkeletonTimer = null;
  let lastPopupAtMs = 0;
  let lastPopupQuery = "";

  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isPhpBackendMode() {
    if (window.NailCRMDB && typeof window.NailCRMDB.getSyncState === "function") {
      const st = window.NailCRMDB.getSyncState();
      if (st && st.mode === "server_php") return true;
    }
    return (window.location.pathname || "").includes("/crm/sale");
  }

  function isLocalPsServerMode() {
    if (window.NailCRMDB && typeof window.NailCRMDB.getSyncState === "function") {
      const st = window.NailCRMDB.getSyncState();
      if (st && st.mode === "server_ps") return true;
    }
    return /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname || "");
  }

  function getSavedGeminiKey() {
    try {
      const k = (localStorage.getItem("simplecrm_ai_local_key_v1") || localStorage.getItem("simplecrm_ai_api_key") || "").trim();
      if (k && !k.startsWith("sk-") && !k.startsWith("gsk_")) return k;
    } catch (_) {}
    return "";
  }

  function inferUsStateFromZipPrefix(zip5) {
    const p = parseInt(String(zip5 || "").slice(0, 3), 10);
    if (isNaN(p)) return "CA";
    if (p >= 900 && p <= 961) return "CA";
    if (p >= 750 && p <= 799) return "TX";
    if (p === 733 || p === 885) return "TX";
    if (p >= 320 && p <= 349) return "FL";
    if (p >= 300 && p <= 319) return "GA";
    if (p === 398 || p === 399) return "GA";
    if (p >= 100 && p <= 149) return "NY";
    if (p >= 70 && p <= 89) return "NJ";
    if (p >= 150 && p <= 196) return "PA";
    if (p >= 200 && p <= 205) return "DC";
    if (p >= 206 && p <= 219) return "MD";
    if (p >= 220 && p <= 246) return "VA";
    if (p >= 270 && p <= 289) return "NC";
    if (p >= 290 && p <= 299) return "SC";
    if (p >= 350 && p <= 369) return "AL";
    if (p >= 370 && p <= 385) return "TN";
    if (p >= 386 && p <= 397) return "MS";
    if (p >= 400 && p <= 427) return "KY";
    if (p >= 430 && p <= 459) return "OH";
    if (p >= 460 && p <= 479) return "IN";
    if (p >= 480 && p <= 499) return "MI";
    if (p >= 500 && p <= 528) return "IA";
    if (p >= 530 && p <= 549) return "WI";
    if (p >= 550 && p <= 567) return "MN";
    if (p >= 600 && p <= 629) return "IL";
    if (p >= 630 && p <= 658) return "MO";
    if (p >= 660 && p <= 679) return "KS";
    if (p >= 680 && p <= 693) return "NE";
    if (p >= 700 && p <= 714) return "LA";
    if (p >= 716 && p <= 729) return "AR";
    if (p >= 730 && p <= 749) return "OK";
    if (p >= 800 && p <= 816) return "CO";
    if (p >= 820 && p <= 831) return "WY";
    if (p >= 832 && p <= 838) return "ID";
    if (p >= 840 && p <= 847) return "UT";
    if (p >= 850 && p <= 865) return "AZ";
    if (p >= 870 && p <= 884) return "NM";
    if (p >= 889 && p <= 898) return "NV";
    if (p >= 967 && p <= 968) return "HI";
    if (p >= 970 && p <= 979) return "OR";
    if (p >= 980 && p <= 994) return "WA";
    if (p >= 995 && p <= 999) return "AK";
    if (p >= 10 && p <= 27) return "MA";
    if (p >= 28 && p <= 29) return "RI";
    if (p >= 30 && p <= 38) return "NH";
    if (p >= 39 && p <= 49) return "ME";
    if (p >= 50 && p <= 59) return "VT";
    if (p >= 60 && p <= 69) return "CT";
    return "US";
  }

  // Phân tích thông minh chuỗi tìm kiếm:
  // - Nếu là Mã ZIP Mỹ (VD: "78738") -> Mặc định tìm "Nail Salon 78738"
  // - Nếu là Tên tiệm + ZIP (VD: "LUXURY NAIL SPA 78738") -> Tách salonName = "LUXURY NAIL SPA", zip = "78738", mode = "salon"
  function parseMapSearchQuery(rawStr) {
    const clean = String(rawStr || "").replace(/\s+/g, " ").trim();
    if (!clean) return null;

    if (/^\d{5}(-\d{4})?$/.test(clean)) {
      const zip5 = clean.slice(0, 5);
      return {
        rawInput: zip5,
        mode: "zip",
        salonName: "",
        zip: zip5,
        googleQuery: `Nail Salon ${zip5}`,
        inferredState: ""
      };
    }

    // Tìm mã ZIP 5 số ở bất kỳ vị trí cuối hoặc đầu chuỗi (VD: "LUXURY NAIL SPA 78738" hoặc "78738 LUXURY NAIL SPA")
    let embeddedZip = "";
    let cleanSalon = clean;
    const zipMatch = clean.match(/\b(\d{5})(?:-\d{4})?\b/);
    if (zipMatch) {
      embeddedZip = zipMatch[1];
      cleanSalon = clean.replace(zipMatch[0], " ").replace(/[,\-\s]+$/g, "").replace(/^[,\-\s]+/g, "").replace(/\s+/g, " ").trim();
    }

    // Kiểm tra viết tắt Tiểu bang Mỹ ở cuối (VD: "LUXURY NAIL SPA Austin TX")
    let detectedState = "";
    const stateTailMatch = cleanSalon.match(/(?:,|\s)([A-Za-z]{2})\s*$/);
    if (stateTailMatch) {
      const cand = stateTailMatch[1].toUpperCase();
      if (STATE_TO_IANA_TZ[cand]) {
        detectedState = cand;
        cleanSalon = cleanSalon.replace(/(?:,|\s)[A-Za-z]{2}\s*$/, "").replace(/[,\s]+$/, "").trim();
      }
    }

    return {
      rawInput: clean,
      mode: "salon",
      salonName: cleanSalon || clean,
      zip: embeddedZip,
      googleQuery: clean,
      inferredState: detectedState
    };
  }

  function loadRecentSearches() {
    try {
      const raw = localStorage.getItem(LS_RECENT_MAP_SEARCHES);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed
            .filter((item) => item && String(item.rawInput || "").trim())
            .slice(0, 6);
        }
      }
    } catch (_) {}
    return [];
  }

  function saveRecentSearchEntry(entry) {
    if (!entry || !entry.rawInput) return;
    const keyLower = entry.rawInput.toLowerCase();
    const prev = loadRecentSearches().filter((x) => String(x.rawInput || "").toLowerCase() !== keyLower);
    const next = [
      {
        rawInput: entry.rawInput,
        mode: entry.mode || "zip",
        city: entry.city || "",
        stateAbbr: entry.stateAbbr || ""
      },
      ...prev
    ].slice(0, 6);
    try {
      localStorage.setItem(LS_RECENT_MAP_SEARCHES, JSON.stringify(next));
      localStorage.setItem(LS_LAST_MAP_QUERY, entry.rawInput);
    } catch (_) {}
    renderRecentSearchesBar();
  }

  function getZipStateLocalTimeInfo(stateAbbr, nowDate) {
    const ianaTz = STATE_TO_IANA_TZ[stateAbbr] || "America/New_York";
    const now = nowDate || new Date();
    try {
      const fmt24 = new Intl.DateTimeFormat("en-US", {
        timeZone: ianaTz,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      });
      const parts = fmt24.format(now).split(":");
      let hr = parseInt(parts[0], 10);
      if (hr === 24) hr = 0;
      const minStr = parts[1] || "00";
      const min = parseInt(minStr, 10) || 0;
      const totalMins = hr * 60 + min;
      const h12 = hr % 12 === 0 ? 12 : hr % 12;
      const ampm = hr >= 12 ? "PM" : "AM";
      const timeText = `${h12}:${minStr} ${ampm}`;
      const isWithinOpenHours = totalMins >= 540 && totalMins <= 1170;
      return { ianaTz, timeText, isWithinOpenHours };
    } catch (_) {
      return { ianaTz, timeText: "--:--", isWithinOpenHours: true };
    }
  }

  async function fetchZippopotamInfo(zip5) {
    if (zipCache[zip5]) return zipCache[zip5];
    try {
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 5500) : null;
      const res = await fetch(`https://api.zippopotam.us/us/${encodeURIComponent(zip5)}`, {
        signal: ctrl ? ctrl.signal : undefined
      });
      if (timer) clearTimeout(timer);
      if (res.status === 404) {
        return { ok: false, notFound: true, zip: zip5 };
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const place = data && Array.isArray(data.places) && data.places[0] ? data.places[0] : null;
      if (!place) return { ok: false, notFound: true, zip: zip5 };
      const stateAbbr = String(place["state abbreviation"] || "").trim().toUpperCase() || inferUsStateFromZipPrefix(zip5);
      const info = {
        ok: true,
        zip: zip5,
        city: String(place["place name"] || "").trim(),
        stateName: String(place["state"] || STATE_FULL_NAMES[stateAbbr] || stateAbbr).trim(),
        stateAbbr
      };
      zipCache[zip5] = info;
      return info;
    } catch (_) {
      const fallbackAbbr = inferUsStateFromZipPrefix(zip5);
      return {
        ok: true,
        zip: zip5,
        city: `ZIP ${zip5}`,
        stateName: STATE_FULL_NAMES[fallbackAbbr] || fallbackAbbr,
        stateAbbr: fallbackAbbr
      };
    }
  }

  function openGoogleMapsSmallWindow(googleQueryText) {
    const phrase = String(googleQueryText || "").trim();
    if (!phrase) return null;

    const targetUrl = `https://www.google.com/maps/search/${encodeURIComponent(phrase)}`;
    const popW = 520;
    const popH = 820;
    const availW = typeof window.screen !== "undefined" && window.screen.availWidth ? window.screen.availWidth : 1440;
    const leftPos = Math.max(12, availW - popW - 24);
    const topPos = 60;

    const features = [
      `width=${popW}`,
      `height=${popH}`,
      `left=${leftPos}`,
      `top=${topPos}`,
      "menubar=no",
      "toolbar=no",
      "location=yes",
      "status=no",
      "scrollbars=yes",
      "resizable=yes"
    ].join(",");

    const win = window.open(targetUrl, "GoogleMapsNailSalonSmallWin", features);
    if (win) {
      try { win.focus(); } catch (_) {}
    }
    return win;
  }

  // ==========================================================================
  // AI QUICK SALON EVALUATION ENGINE (GEMINI LIVE GOOGLE SEARCH + INSTANT NLP)
  // ==========================================================================
  function pickRecommendedPackage({ rating, reviewCount, hasWebsite, competitorAvgReviews, salonName }) {
    const r = Number(rating) || 0;
    const rev = Number(reviewCount) || 0;
    const comp = Number(competitorAvgReviews) || 200;
    const isLuxuryOrSpa = /\b(luxury|spa|lounge|studio|boutique|royal|venetian|palace|resort)\b/i.test(salonName || "");

    if (rev > 0 && rev < 70 && r > 0 && r < 4.5) {
      return {
        name: "Gói Tăng 100 Google Reviews 5★ + Local SEO",
        priceUsd: 279,
        reason: `Review hiện tại (${rev}) và điểm sao (${r.toFixed(1)}★) đang thấp hơn mặt bằng Top 3 (~${comp}+ reviews) — dễ chốt gói kéo sao nhanh, không hợp đồng.`
      };
    }
    if (!hasWebsite && (isLuxuryOrSpa || rev >= 60)) {
      return {
        name: "Gói Combo 6 Tháng Marketing + Website / Ello POS",
        priceUsd: 749,
        reason: "Tiệm thuộc phân khúc Spa/Luxury nhưng thiếu Website & bảng giá chuẩn Mỹ hiển thị trên Google Maps — rất hợp nâng cấp gói Combo 6 tháng."
      };
    }
    if (rev > 0 && rev < comp * 0.65) {
      return {
        name: "Gói Tăng 50 Google Reviews 5★ (Mở hàng nhanh)",
        priceUsd: 149,
        reason: `Chi phí nhẹ \$149 không ràng buộc hợp đồng — dễ thuyết phục chủ tiệm thử hiệu quả trước khi nâng lên gói 3–6 tháng.`
      };
    }
    return {
      name: "Gói Marketing Tổng Thể 3 Tháng (Google Maps + SEO)",
      priceUsd: 397,
      reason: `Tối ưu vị trí Top 3 Google Maps tại khu vực cạnh tranh cao (~${comp}+ reviews) và duy trì lượng khách mới đều vào ngày thường.`
    };
  }

  function buildInstantLocalSalonEval(params) {
    const salonName = (params.salonName || params.query || "Tiệm Nail").trim();
    const zip = params.zip || "";
    const city = params.city || "";
    const stateCode = params.stateCode || (zip ? inferUsStateFromZipPrefix(zip) : "US");
    const locLabel = [city, stateCode].filter(Boolean).join(", ") + (zip ? ` ${zip}` : "");
    const compBench = Number(params.competitorReviews) || STATE_COMP_BENCHMARK[stateCode] || 190;

    const hasUserMetrics = (Number(params.rating) > 0) || (Number(params.reviewCount) > 0) || Boolean((params.rawReviewsText || "").trim());
    const rating = Number(params.rating) > 0 ? Number(params.rating) : 0;
    const reviewCount = Number(params.reviewCount) > 0 ? Number(params.reviewCount) : 0;
    const hasWebsite = Boolean(params.hasWebsite);
    const rawReviewsText = (params.rawReviewsText || "").trim();

    let nlp = null;
    if (window.SimpleCRMGrowthEngine && typeof window.SimpleCRMGrowthEngine.analyzeReviewsLocallyNLP === "function") {
      nlp = window.SimpleCRMGrowthEngine.analyzeReviewsLocallyNLP({
        salonName,
        stateCode,
        rating: rating || 4.3,
        reviewCount: reviewCount || 65,
        hasWebsite,
        rawReviewsText,
        competitorReviews: compBench
      });
    }

    const healthScore = nlp ? nlp.healthScore : 58;
    const missedClients = nlp ? nlp.missedClientsPerMonth : 36;
    const sentiment = (nlp && nlp.sentiment) ? nlp.sentiment : { positivePct: 74, neutralPct: 12, negativePct: 14 };
    const isLuxuryName = /\b(luxury|spa|lounge|studio|royal|venetian|palace|resort|vip)\b/i.test(salonName);

    const strengths = (nlp && Array.isArray(nlp.strengths) && nlp.strengths.length > 0 && rawReviewsText)
      ? nlp.strengths
      : [
          {
            title: isLuxuryName ? "Định vị thương hiệu Spa / Luxury cao cấp dễ hút khách chi tiêu cao" : "Tên tiệm rõ ràng, chuẩn từ khóa tìm kiếm địa phương trên Google Maps",
            evidence: locLabel
              ? `Nằm tại thị trường ${locLabel} — khu vực khách Mỹ có thói quen tìm "nail salon near me" trực tiếp trên Google Maps trước khi ghé.`
              : "Khách Mỹ có thói quen ưu tiên chọn tiệm hiển thị nổi bật trên Top 3 Google Maps."
          },
          rating >= 4.4
            ? { title: `Điểm đánh giá tốt (${rating.toFixed(1)}★) chứng tỏ tay nghề ổn định`, evidence: "Nền tảng chất lượng tốt giúp chiến dịch tăng Review 5★ và Local SEO bật Top rất nhanh." }
            : { title: "Tiềm năng tăng trưởng mạnh nếu tối ưu lại Google Business Profile", evidence: "Chỉ cần bổ sung ảnh tiệm thật, bảng giá dịch vụ và đẩy đều review mới để tăng gấp 2–3 lần lượt bấm gọi đường đi." }
        ];

    const weaknesses = (nlp && Array.isArray(nlp.weaknesses) && nlp.weaknesses.length > 0 && (rawReviewsText || hasUserMetrics))
      ? nlp.weaknesses
      : [
          {
            title: `Áp lực cạnh tranh Google Maps cao tại ${locLabel || "khu vực Mỹ"} (Top 3 ~${compBench}+ reviews)`,
            evidence: reviewCount > 0
              ? `Tiệm hiện có ${reviewCount} reviews — còn cách đối thủ Top đầu khoảng ${Math.max(25, compBench - reviewCount)} reviews.`
              : `Các tiệm Nail đứng Top 3 quanh mã ZIP ${zip || "này"} thường sở hữu từ ${compBench}+ reviews kèm ảnh dịch vụ cập nhật hàng tuần.`,
            fixSuggestion: "Triển khai gói đẩy 50–100 Review 5★ thật kèm từ khóa dịch vụ (Gel-X, Dip, Pedicure) và tối ưu Local SEO."
          },
          {
            title: hasWebsite ? "Cần tối ưu nút Đặt Lịch (Booking) & Phản hồi Review 1–3★" : "Thiếu Website chuẩn Mỹ + Bảng giá Menu rõ ràng gắn lên Google Maps",
            evidence: "Trên 68% khách Mỹ kiểm tra bảng giá, ảnh thật và review gần nhất trong 30 ngày trước khi quyết định ghé tiệm.",
            fixSuggestion: hasWebsite ? "Chuẩn hóa quy trình trả lời review tiêu cực & tự động xin review từ khách hài lòng qua POS Check-in." : "Bổ sung Website chuẩn di động + Bảng giá dịch vụ minh bạch gắn thẳng vào hồ sơ Google Maps."
          }
        ];

    const recPkg = pickRecommendedPackage({
      rating: rating || 4.3,
      reviewCount: reviewCount || 65,
      hasWebsite,
      competitorAvgReviews: compBench,
      salonName
    });

    const oppLevel = healthScore <= 58 ? "Rất Cao 🔥" : (healthScore <= 74 ? "Cao ⭐" : "Tiềm Năng Vừa");
    const metricNote = hasUserMetrics
      ? `Dựa trên số liệu đối chiếu trực tiếp (${rating > 0 ? rating.toFixed(1) + "★" : "chưa nhập sao"}${reviewCount > 0 ? ", " + reviewCount + " reviews" : ""}${nlp && nlp.reviewsAnalyzedCount > 0 ? ", AI đã đọc " + nlp.reviewsAnalyzedCount + " reviews" : ""})`
      : `Chẩn đoán nhanh thị trường khu vực ${locLabel || "Mỹ"} — bạn có thể điền nhanh ★ & số Review nhìn thấy trên bản đồ bên trái (hoặc dán Reviews) để AI cập nhật điểm chuẩn tuyệt đối`;

    return {
      foundOnline: false,
      engineLabel: rawReviewsText ? `⚡ Nail AI NLP (${nlp ? nlp.reviewsAnalyzedCount : 0} reviews)` : "⚡ Chẩn Đoán Nhanh Theo Khu Vực & Maps",
      verifiedSalonName: salonName,
      address: locLabel,
      phone: "",
      websiteUrl: "",
      hasWebsite,
      rating,
      reviewCount,
      competitorAvgReviews: compBench,
      priceLevel: isLuxuryName ? "$$" : "$$",
      healthScore,
      missedClientsPerMonth: missedClients,
      opportunityLevel: oppLevel,
      sentiment,
      executiveSummaryVi: `${salonName}${locLabel ? ` (${locLabel})` : ""} đạt ${healthScore}/100 điểm sức khỏe hiển thị. ${metricNote}. Ước tính tiệm có thể thu hút thêm ~${missedClients} khách mới/tháng nếu tối ưu Top 3 Google Maps & đẩy đều Review 5★.`,
      strengths,
      weaknesses,
      recommendedPackage: recPkg,
      coldCallHookVi: `Dạ chào anh/chị chủ tiệm ${salonName}${city ? " ở khu vực " + city : ""}${zip ? " (ZIP " + zip + ")" : ""} ạ! Em bên Simple Marketing US chuyên hỗ trợ Google Maps & POS cho tiệm Nail. Em vừa xem hồ sơ Google Maps của ${salonName}${rating > 0 && reviewCount > 0 ? ` thấy tiệm mình đang ${rating.toFixed(1)}★ với ${reviewCount} reviews` : ""} — khu vực mình các tiệm Top quanh đây đang chạy mạnh tới ${compBench}+ reviews. Bên em có gói tăng Review 5★ thật không hợp đồng chỉ từ \$149, em nhắn bản phân tích nhanh qua số cell cho anh/chị xem thử nha?`,
      smsPitchVi: `Chào anh/chị chủ ${salonName}${locLabel ? " (" + locLabel + ")" : ""}, em bên Simple Marketing US vừa phân tích nhanh Google Maps của tiệm (${healthScore}/100 điểm). Tiệm mình hoàn toàn có thể hút thêm ~${missedClients} khách mới/tháng nếu đẩy mạnh Review 5★ & tối ưu hồ sơ Maps (không hợp đồng). Anh/chị rảnh xem bảng phân tích chi tiết em gửi nhé!`,
      sources: [],
      reviewsAnalyzedCount: nlp ? (nlp.reviewsAnalyzedCount || 0) : 0,
      rawReviewsText
    };
  }

  function extractJsonFromModelText(rawText) {
    if (!rawText) return null;
    const cleaned = String(rawText).replace(/^```(?:json)?\s*|\s*```$/gm, "").trim();
    try { return JSON.parse(cleaned); } catch (_) {}
    const m = String(rawText).match(/\{[\s\S]*\}/);
    if (m) {
      try { return JSON.parse(m[0]); } catch (_) {}
    }
    return null;
  }

  async function tryLiveGeminiQuickSalonEval(params) {
    const localKey = getSavedGeminiKey();
    const locStr = [params.city, params.stateCode].filter(Boolean).join(", ") + (params.zip ? ` ${params.zip}` : "");

    // 1. Ưu tiên gọi Hostinger PHP backend (api.php?action=ai_quick_salon_eval — có Gemini + Google Search Grounding 24/7)
    if (isPhpBackendMode()) {
      try {
        const res = await fetch("api.php?action=ai_quick_salon_eval", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: params.query,
            salonName: params.salonName,
            zip: params.zip,
            city: params.city,
            stateCode: params.stateCode,
            rating: params.rating || "",
            reviewCount: params.reviewCount || "",
            rawReviewsText: params.rawReviewsText || "",
            apiKey: localKey
          })
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.ok && data.eval) {
            return Object.assign({}, data.eval, {
              engineLabel: data.grounded
                ? `🌐 Gemini Live Google Search (${data.modelUsed || "2.5-flash"})`
                : `🤖 Gemini AI (${data.modelUsed || "2.5-flash"})`
            });
          }
        }
      } catch (_) {}
    }

    // 2. Nếu có Gemini API key lưu trên trình duyệt -> gọi thẳng Gemini 2.5 Flash kèm Google Search Grounding!
    if (localKey) {
      const prompt = `Bạn là Chuyên gia Kiểm toán Google Maps & Marketing Tiệm Nail tại Mỹ (Simple Marketing US).
Hãy dùng Google Search tìm thông tin THỰC TẾ MỚI NHẤT về tiệm Nail "${params.salonName}" tại khu vực ${locStr || params.query}.
${params.rating ? `Điểm sao Sale đối chiếu: ${params.rating}★.` : ""} ${params.reviewCount ? `Số reviews: ${params.reviewCount}.` : ""}
${params.rawReviewsText ? `Reviews khách dán từ Maps:\n${params.rawReviewsText.slice(0, 20000)}` : ""}
Trả về DUY NHẤT 1 khối JSON hợp lệ (không thêm chữ thừa ngoài JSON). Lưu ý recommendedPackage BẮT BUỘC chọn 1 trong 6 gói thật của Simple Marketing US (50 Reviews $149, 100 Reviews $279, Marketing 3 Tháng $397, Website & SEO $499, Combo 6 Tháng + Ello POS $749, VIP 12 Tháng + Ello POS $1,399):
{"foundOnline":true,"verifiedSalonName":"","address":"","phone":"","websiteUrl":"","hasWebsite":false,"rating":4.3,"reviewCount":85,"competitorAvgReviews":200,"priceLevel":"$$","healthScore":62,"missedClientsPerMonth":38,"opportunityLevel":"Rất Cao 🔥","sentiment":{"positivePct":74,"neutralPct":10,"negativePct":16},"executiveSummaryVi":"","strengths":[{"title":"","evidence":""}],"weaknesses":[{"title":"","evidence":"","fixSuggestion":""}],"recommendedPackage":{"name":"Gói Marketing Tổng Thể 3 Tháng","priceUsd":397,"reason":""},"coldCallHookVi":"","smsPitchVi":""}`;

      const bestM = (localStorage.getItem("simplecrm_ai_best_model_v1") || "").trim();
      const zipModels = [bestM, "gemini-3-flash-preview", "gemini-2.5-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-2.5-pro", "gemini-2.0-flash"]
        .filter((v, idx, arr) => v && arr.indexOf(v) === idx);
      for (const mCand of zipModels) {
        try {
          const resp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mCand)}:generateContent?key=${encodeURIComponent(localKey)}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                contents: [{ role: "user", parts: [{ text: prompt }] }],
                tools: [{ google_search: {} }],
                generationConfig: { temperature: 0.2, maxOutputTokens: 4096 }
              })
            }
          );
          if (!resp.ok) continue;
          const dec = await resp.json();
          const parts = dec && dec.candidates && dec.candidates[0] && dec.candidates[0].content && dec.candidates[0].content.parts;
          if (!Array.isArray(parts)) continue;
          const txt = parts.filter((p) => !p.thought).map((p) => p.text || "").join("");
          const parsed = extractJsonFromModelText(txt);
          if (parsed && typeof parsed === "object") {
            const chunks = (dec.candidates[0].groundingMetadata && dec.candidates[0].groundingMetadata.groundingChunks) || [];
            const sources = chunks
              .filter((c) => c && c.web && c.web.uri)
              .slice(0, 5)
              .map((c) => ({ title: c.web.title || "Google Search", url: c.web.uri }));
            return Object.assign({}, parsed, {
              sources,
              engineLabel: sources.length > 0 ? `🌐 Gemini Live Google Search (${mCand})` : `🤖 Gemini AI (${mCand})`
            });
          }
        } catch (_) {}
      }
    }

    // 3. Nếu chạy server.ps1 cục bộ -> quét dữ liệu Web thực tế trước, rồi mới cho Gemini phân tích (không để AI đoán số liệu)
    if (isLocalPsServerMode()) {
      try {
        let evidenceText = "";
        let evSources = [];
        try {
          const evRes = await fetch("/api/web-grounding", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ salonName: params.salonName, zipcode: params.zip, cityState: [params.city, params.stateCode].filter(Boolean).join(", ") })
          });
          if (evRes.ok && (evRes.headers.get("content-type") || "").includes("json")) {
            const evD = await evRes.json();
            if (evD && evD.ok && evD.evidenceText) {
              evidenceText = String(evD.evidenceText);
              evSources = Array.isArray(evD.sources) ? evD.sources.slice(0, 5) : [];
            }
          }
        } catch (_) {}
        if (!evidenceText && !params.rawReviewsText && !params.rating) return null;

        const prompt = `Phân tích nhanh tiệm Nail tại Mỹ: "${params.salonName}" tại ${locStr || params.query}.${params.rating ? ` Điểm: ${params.rating}★.` : ""}${params.reviewCount ? ` Reviews: ${params.reviewCount}.` : ""}${params.rawReviewsText ? `\nReviews:\n${params.rawReviewsText.slice(0, 12000)}` : ""}
QUY TẮC: CHỈ dùng đúng địa chỉ, số điện thoại, điểm sao, số review, website có trong DỮ LIỆU THỰC TẾ bên dưới (đúng chi nhánh trong Zipcode, không nhầm sang thành phố khác). Không bịa số; thiếu thì để 0 hoặc chuỗi rỗng.
${evidenceText ? `DỮ LIỆU WEB THỰC TẾ VỪA QUÉT:\n${evidenceText}\n` : ""}
Lưu ý recommendedPackage BẮT BUỘC chọn 1 trong 6 gói thật của Simple Marketing US: 50 Google Reviews ($149), 100 Google Reviews ($279), Marketing 3 Tháng ($397), Website & Local SEO ($499), Combo 6 Tháng + Ello POS ($749), VIP 12 Tháng + Ello POS ($1,399).
Trả về DUY NHẤT 1 JSON hợp lệ: {"foundOnline":true,"verifiedSalonName":"","address":"","phone":"","websiteUrl":"","hasWebsite":false,"rating":0,"reviewCount":0,"competitorAvgReviews":${STATE_COMP_BENCHMARK[params.stateCode] || 190},"priceLevel":"$$","healthScore":60,"missedClientsPerMonth":35,"opportunityLevel":"Cao ⭐","sentiment":{"positivePct":74,"neutralPct":12,"negativePct":14},"executiveSummaryVi":"","strengths":[{"title":"","evidence":""}],"weaknesses":[{"title":"","evidence":"","fixSuggestion":""}],"recommendedPackage":{"name":"Gói Marketing Tổng Thể 3 Tháng","priceUsd":397,"reason":""},"coldCallHookVi":"","smsPitchVi":""}`;
        const r = await fetch("/api/ai-chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemPrompt: "Bạn là chuyên gia kiểm toán Google Maps cho tiệm Nail tại Mỹ. Chỉ dùng số liệu có trong dữ liệu được cung cấp. Chỉ trả về đúng 1 JSON hợp lệ.",
            messages: [{ role: "user", content: prompt }]
          })
        });
        if (r.ok) {
          const d = await r.json();
          if (d && d.ok && d.reply) {
            const parsed = extractJsonFromModelText(d.reply);
            if (parsed && parsed.executiveSummaryVi) {
              return Object.assign({}, parsed, {
                sources: evSources,
                engineLabel: evidenceText
                  ? `✅ Đối chiếu Web thực tế • ${d.modelUsed || "Gemini"}`
                  : `🤖 Gemini AI (${d.modelUsed || "Server"})`
              });
            }
          }
        }
      } catch (_) {}
    }

    return null;
  }

  function setSplitEvalVisibility(visible) {
    evalPanelVisible = Boolean(visible);
    const splitEl = document.getElementById("zipSplitLayout");
    const evalCard = document.getElementById("zipAiEvalCard");
    if (splitEl) splitEl.classList.toggle("is-eval-open", evalPanelVisible);
    if (evalCard) evalCard.hidden = !evalPanelVisible;
  }

  function renderAiEvalLoading(salonName, locLabel) {
    const body = document.getElementById("zipAiEvalBody");
    const titleEl = document.getElementById("zipAiEvalHeaderTitle");
    if (titleEl) {
      titleEl.textContent = `🤖 AI Đánh Giá Nhanh: ${salonName}`;
    }
    if (!body) return;
    body.innerHTML = `
      <div class="zip-ai-loading">
        <div class="zip-skel-spinner"></div>
        <strong>🤖 AI đang phân tích nhanh "${esc(salonName)}"${locLabel ? ` (${esc(locLabel)})` : ""}...</strong>
        <span>Đang đối chiếu khu vực ZIP, mức độ cạnh tranh, điểm mạnh/yếu &amp; gợi ý kịch bản chốt Sale.</span>
      </div>
    `;
  }

  function renderAiEvalResult(ev, searchCtx) {
    currentEvalData = ev;
    const body = document.getElementById("zipAiEvalBody");
    const titleEl = document.getElementById("zipAiEvalHeaderTitle");
    const engineBadge = document.getElementById("zipAiEngineBadge");
    if (!body || !ev) return;

    const salonDisplay = ev.verifiedSalonName || (searchCtx && searchCtx.salonName) || (searchCtx && searchCtx.rawInput) || "Tiệm Nail";
    const locLabel = [searchCtx && searchCtx.city, searchCtx && searchCtx.stateAbbr].filter(Boolean).join(", ") + (searchCtx && searchCtx.zip ? ` ${searchCtx.zip}` : "");
    const score = Math.max(0, Math.min(100, Math.round(Number(ev.healthScore) || 58)));
    const scoreClass = score >= 75 ? "is-good" : (score >= 55 ? "is-mid" : "is-low");
    const sent = ev.sentiment || { positivePct: 74, neutralPct: 12, negativePct: 14 };
    const strs = Array.isArray(ev.strengths) ? ev.strengths : [];
    const wks = Array.isArray(ev.weaknesses) ? ev.weaknesses : [];
    const recPkg = ev.recommendedPackage || { name: "Gói Marketing 3 Tháng", priceUsd: 397, reason: "Tối ưu hiển thị Google Maps & tăng khách mới." };
    const sources = Array.isArray(ev.sources) ? ev.sources : [];

    const stateAbbr = (searchCtx && searchCtx.stateAbbr) || "";
    const tInfo = stateAbbr && STATE_TO_IANA_TZ[stateAbbr] ? getZipStateLocalTimeInfo(stateAbbr, new Date()) : null;
    const timeStatusStr = tInfo
      ? `${tInfo.timeText} (${tInfo.isWithinOpenHours ? "🟢 Đang mở cửa" : "🟡 Ngoài giờ 9:00–19:30"})`
      : "Chưa xác định bang";

    if (titleEl) titleEl.textContent = `🤖 Bảng Phân Tích AI: ${salonDisplay}`;
    if (engineBadge) engineBadge.textContent = ev.engineLabel || "⚡ AI Salon Analyzer";

    const ratingDisp = Number(ev.rating) > 0 ? `${Number(ev.rating).toFixed(1)} ★` : "Xem Maps bên trái";
    const revDisp = Number(ev.reviewCount) > 0 ? `${Number(ev.reviewCount).toLocaleString("en-US")} reviews` : "Chưa nhập số review";
    const compDisp = Number(ev.competitorAvgReviews) || 190;
    const webDisp = ev.websiteUrl
      ? `<a href="${esc(ev.websiteUrl)}" target="_blank" rel="noopener" style="color:#0F766E;font-weight:700;">🌐 ${esc(ev.websiteUrl.replace(/^https?:\/\//i, "").slice(0, 32))}</a>`
      : (ev.hasWebsite ? "✅ Đã có Website" : "⚠️ Chưa có / Cần tối ưu Website");

    body.innerHTML = `
      <!-- 1. KHỐI ĐIỂM SỐ & TỔNG QUAN TỨC THÌ -->
      <div class="zip-ai-hero">
        <div class="zip-ai-score-ring ${scoreClass}">
          <strong>${score}</strong>
          <span>/ 100 điểm</span>
        </div>
        <div class="zip-ai-hero-info">
          <div class="zip-ai-hero-top">
            <strong class="zip-ai-salon-title">${esc(salonDisplay)}</strong>
            <span class="zip-ai-opp-pill">${esc(ev.opportunityLevel || "Cơ hội Cao ⭐")}</span>
          </div>
          <div class="zip-ai-meta-line">
            ${ev.address ? `<span>📍 ${esc(ev.address)}</span>` : (locLabel ? `<span>📍 ${esc(locLabel)}</span>` : "")}
            ${ev.phone ? `<span>📞 ${esc(ev.phone)}</span>` : ""}
          </div>
          <p class="zip-ai-summary">${esc(ev.executiveSummaryVi || "")}</p>
        </div>
      </div>

      <!-- 2. CHỈ SỐ CƠ HỘI NHANH (3 Ô) -->
      <div class="zip-ai-kpi-strip">
        <div class="zip-ai-kpi">
          <span class="lbl">📉 Ước hụt khách mới</span>
          <strong>~${esc(ev.missedClientsPerMonth || 35)} khách/tháng</strong>
          <small>≈ \$${((Number(ev.missedClientsPerMonth) || 35) * 55).toLocaleString("en-US")}/tháng doanh thu tiềm năng</small>
        </div>
        <div class="zip-ai-kpi">
          <span class="lbl">🎯 Gói khuyên chào chốt</span>
          <strong>${esc(recPkg.name)}</strong>
          <small>Giá tham chiếu: \$${Number(recPkg.priceUsd || 397).toLocaleString("en-US")} • Không hợp đồng</small>
        </div>
        <div class="zip-ai-kpi">
          <span class="lbl">🕒 Giờ tiệm hiện tại</span>
          <strong>${esc(stateAbbr || "US")} • ${tInfo ? esc(tInfo.timeText) : "--:--"}</strong>
          <small>${tInfo ? (tInfo.isWithinOpenHours ? "🟢 Đang khung giờ dễ gọi" : "🟡 Ngoài giờ hành chính") : "Nhập ZIP để xem giờ Mỹ"}</small>
        </div>
      </div>

      <!-- 3. BẢNG PHÂN TÍCH TIÊU CHÍ CHUẨN (SCANNABLE DIAGNOSTIC TABLE) -->
      <div class="zip-ai-table-wrap">
        <table class="zip-ai-eval-table">
          <thead>
            <tr>
              <th style="width:28%;">Hạng Mục Đánh Giá</th>
              <th style="width:34%;">Hiện Trạng Tiệm</th>
              <th>Nhận Định &amp; Cơ Hội Chốt Sale</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>⭐ Điểm Sao &amp; Reviews</strong></td>
              <td><strong>${esc(ratingDisp)}</strong> • ${esc(revDisp)}</td>
              <td>Mặt bằng Top 3 khu vực cần ~<strong>${compDisp}+ reviews</strong>. ${Number(ev.reviewCount) > 0 && Number(ev.reviewCount) < compDisp ? `<span class="zip-tag-warn">Đang hụt ~${compDisp - Number(ev.reviewCount)} reviews</span>` : "Nên duy trì review 5★ mới hàng tuần."}</td>
            </tr>
            <tr>
              <td><strong>🌐 Website &amp; Bảng Giá</strong></td>
              <td>${webDisp}</td>
              <td>${ev.hasWebsite ? "Kiểm tra tốc độ tải & nút Booking online gắn trên Google Maps." : "<span class='zip-tag-warn'>Cơ hội bán Website + Menu Online chuẩn Mỹ</span>"}</td>
            </tr>
            <tr>
              <td><strong>💬 Cảm Xúc Khách Hàng</strong></td>
              <td>
                <div class="zip-ai-sent-bar">
                  <div style="width:${sent.positivePct}%;background:#0F766E;"></div>
                  <div style="width:${sent.neutralPct}%;background:#94A3B8;"></div>
                  <div style="width:${sent.negativePct}%;background:#E11D48;"></div>
                </div>
                <small style="color:#475569;font-weight:700;">🟢 ${sent.positivePct}% • ⚪ ${sent.neutralPct}% • 🔴 ${sent.negativePct}%</small>
              </td>
              <td>${sent.negativePct >= 20 ? "<span class='zip-tag-danger'>Tỷ lệ phàn nàn cao — dễ chốt gói xử lý & kéo sao!</span>" : "Độ hài lòng khá — dễ tận dụng khách quen đẩy nhanh review 5★."}</td>
            </tr>
            <tr>
              <td><strong>📍 Khu Vực &amp; Giờ Mỹ</strong></td>
              <td>${esc(locLabel || ev.address || "Mỹ")}</td>
              <td>${esc(timeStatusStr)}</td>
            </tr>
            <tr>
              <td><strong>💡 Lý Do Chào Gói Này</strong></td>
              <td><strong>${esc(recPkg.name)}</strong></td>
              <td>${esc(recPkg.reason || "")}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 4. THANH TINH CHỈNH 1 GIÂY TỪ GOOGLE MAPS KẾ BÊN & DÁN REVIEWS ĐỌC SÂU -->
      <details class="zip-ai-refine-details" ${ev.rawReviewsText ? "open" : ""}>
        <summary>⚙️ Nhập nhanh ★ / Số Review nhìn thấy trên Maps kế bên hoặc Dán Reviews để AI phân tích sâu 100%</summary>
        <div class="zip-ai-refine-body">
          <div class="zip-ai-refine-grid">
            <label>
              <span>Điểm sao (★)</span>
              <input type="number" id="zipEvalRatingInp" step="0.1" min="1" max="5" placeholder="VD: 4.3" value="${Number(ev.rating) > 0 ? esc(ev.rating) : ""}" />
            </label>
            <label>
              <span>Tổng số Review</span>
              <input type="number" id="zipEvalRevCountInp" min="0" placeholder="VD: 84" value="${Number(ev.reviewCount) > 0 ? esc(ev.reviewCount) : ""}" />
            </label>
            <label>
              <span>Review đối thủ Top</span>
              <input type="number" id="zipEvalCompInp" min="0" value="${esc(compDisp)}" />
            </label>
            <label class="zip-ai-chk-lbl">
              <input type="checkbox" id="zipEvalHasWebChk" ${ev.hasWebsite ? "checked" : ""} />
              <span>Đã có Website</span>
            </label>
          </div>
          <textarea id="zipEvalPasteReviews" rows="3" placeholder="Tùy chọn: Copy &amp; dán nhanh 5–50 reviews của tiệm từ khung Google Maps bên trái vào đây để AI bóc tách đúng từng lời khen &amp; lời chê...">${esc(ev.rawReviewsText || "")}</textarea>
          <div class="zip-ai-refine-actions">
            <button type="button" class="btn btn-primary-save btn-xs" id="btnZipEvalRecalc">⚡ Cập Nhật Bảng Phân Tích Ngay</button>
            <button type="button" class="btn btn-soft-blue btn-xs" id="btnZipEvalRequeryAi">🌐 Quét lại bằng Gemini AI</button>
          </div>
        </div>
      </details>

      <!-- 5. 2 CỘT SWOT: ĐIỂM MẠNH VS ĐIỂM YẾU & CÁCH GỠ -->
      <div class="zip-ai-swot-grid">
        <div class="zip-ai-swot-box is-str">
          <strong>✅ Điểm Mạnh Của Tiệm (${strs.length})</strong>
          ${strs.map((s) => `
            <div class="zip-ai-swot-item">
              <strong>• ${esc(s.title)}</strong>
              ${s.evidence ? `<small>“${esc(s.evidence)}”</small>` : ""}
            </div>
          `).join("")}
        </div>
        <div class="zip-ai-swot-box is-wk">
          <strong>⚠️ Điểm Yếu / Lỗ Hổng Mất Khách (${wks.length})</strong>
          ${wks.map((w) => `
            <div class="zip-ai-swot-item">
              <strong>• ${esc(w.title)}</strong>
              ${w.evidence ? `<small>“${esc(w.evidence)}”</small>` : ""}
              ${w.fixSuggestion ? `<div class="zip-ai-fix">💡 ${esc(w.fixSuggestion)}</div>` : ""}
            </div>
          `).join("")}
        </div>
      </div>

      <!-- 6. KỊCH BẢN MỞ LỜI COLD CALL 15 GIÂY & SMS CÁ NHÂN HÓA -->
      <div class="zip-ai-script-box">
        <div class="zip-ai-script-head">
          <strong>🗣️ Kịch Bản Mở Lời Gọi Cold Call 15 Giây (Cá Nhân Hóa Riêng Cho ${esc(salonDisplay)})</strong>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-ghost btn-xs" id="btnZipCopyHook">📋 Copy Lời Thoại</button>
            <button type="button" class="btn btn-soft-blue btn-xs" id="btnZipCopySmsPitch">💬 Copy Tin Nhắn SMS</button>
          </div>
        </div>
        <p class="zip-ai-script-txt">${esc(ev.coldCallHookVi || "")}</p>
      </div>

      ${sources.length > 0 ? `
        <div class="zip-ai-sources-bar">
          <span>🔗 Nguồn đối chiếu trực tiếp:</span>
          ${sources.map((src) => `<a href="${esc(src.url)}" target="_blank" rel="noopener">${esc(src.title)}</a>`).join(" • ")}
        </div>
      ` : ""}

      <!-- 7. CHUYỂN NHANH SANG AUDIT GỬI KHÁCH & BÁO GIÁ KÝ TAY -->
      <div class="zip-ai-footer-actions">
        <button type="button" class="btn btn-soft-emerald btn-xs" id="btnZipHandoffAudit">📊 Xuất Link Audit Gửi Khách (audit.php)</button>
        <button type="button" class="btn btn-primary-save btn-xs" id="btnZipHandoffProposal">✍️ Tạo Báo Giá Ký Tay (proposal.php)</button>
      </div>
    `;

    // Gắn sự kiện cho các nút vừa render trong bảng phân tích
    const btnRecalc = document.getElementById("btnZipEvalRecalc");
    if (btnRecalc) {
      btnRecalc.addEventListener("click", () => runManualRefineEval(false));
    }
    const btnRequery = document.getElementById("btnZipEvalRequeryAi");
    if (btnRequery) {
      btnRequery.addEventListener("click", () => runManualRefineEval(true));
    }
    const btnCopyHook = document.getElementById("btnZipCopyHook");
    if (btnCopyHook) {
      btnCopyHook.addEventListener("click", () => {
        if (bridge && bridge.copyText) bridge.copyText(ev.coldCallHookVi || "", btnCopyHook);
        if (bridge && bridge.toast) bridge.toast("📋 Đã copy Kịch bản mở lời Cold Call 15 giây!");
      });
    }
    const btnCopySms = document.getElementById("btnZipCopySmsPitch");
    if (btnCopySms) {
      btnCopySms.addEventListener("click", () => {
        if (bridge && bridge.copyText) bridge.copyText(ev.smsPitchVi || "", btnCopySms);
        if (bridge && bridge.toast) bridge.toast("💬 Đã copy mẫu tin nhắn SMS cá nhân hóa!");
      });
    }
    const btnAudit = document.getElementById("btnZipHandoffAudit");
    if (btnAudit) {
      btnAudit.addEventListener("click", () => {
        if (window.SimpleCRMGrowthEngine && window.SimpleCRMGrowthEngine.openAuditModal) {
          const mapsUrl = `https://www.google.com/maps/search/${encodeURIComponent((searchCtx && searchCtx.googleQuery) || salonDisplay)}`;
          window.SimpleCRMGrowthEngine.openAuditModal(null, {
            salonName: salonDisplay,
            rating: Number(ev.rating) || 4.3,
            reviewCount: Number(ev.reviewCount) || 42,
            competitorReviews: compDisp,
            hasWebsite: Boolean(ev.hasWebsite),
            googleMapsUrl: mapsUrl,
            rawReviewsText: ev.rawReviewsText || "",
            autoRun: true
          });
        }
      });
    }
    const btnProp = document.getElementById("btnZipHandoffProposal");
    if (btnProp) {
      btnProp.addEventListener("click", () => {
        if (window.SimpleCRMGrowthEngine && window.SimpleCRMGrowthEngine.openProposalModal) {
          window.SimpleCRMGrowthEngine.openProposalModal(null, {
            salonName: salonDisplay,
            packageName: recPkg.name || "",
            dealValue: Number(recPkg.priceUsd) || 397
          });
        }
      });
    }
  }

  async function runManualRefineEval(tryLiveGemini) {
    if (!currentSearchState) return;
    const rat = parseFloat((document.getElementById("zipEvalRatingInp") || {}).value || "0") || 0;
    const rev = parseInt((document.getElementById("zipEvalRevCountInp") || {}).value || "0", 10) || 0;
    const comp = parseInt((document.getElementById("zipEvalCompInp") || {}).value || "0", 10) || 0;
    const hasW = Boolean((document.getElementById("zipEvalHasWebChk") || {}).checked);
    const pasted = ((document.getElementById("zipEvalPasteReviews") || {}).value || "").trim();

    const params = {
      query: currentSearchState.rawInput,
      salonName: currentSearchState.salonName || currentSearchState.rawInput,
      zip: currentSearchState.zip || "",
      city: currentSearchState.city || "",
      stateCode: currentSearchState.stateAbbr || "",
      rating: rat,
      reviewCount: rev,
      competitorReviews: comp,
      hasWebsite: hasW,
      rawReviewsText: pasted
    };

    if (!tryLiveGemini) {
      const updated = buildInstantLocalSalonEval(params);
      if (currentEvalData) {
        if (!updated.phone && currentEvalData.phone) updated.phone = currentEvalData.phone;
        if (!updated.websiteUrl && currentEvalData.websiteUrl) updated.websiteUrl = currentEvalData.websiteUrl;
        if (!updated.address && currentEvalData.address) updated.address = currentEvalData.address;
      }
      renderAiEvalResult(updated, currentSearchState);
      if (bridge && bridge.toast) bridge.toast("⚡ Đã cập nhật Bảng Phân Tích AI theo số liệu mới!");
      return;
    }

    await runQuickAiSalonEvaluation(currentSearchState, {
      rating: rat,
      reviewCount: rev,
      competitorReviews: comp,
      hasWebsite: hasW,
      rawReviewsText: pasted
    });
  }

  async function runQuickAiSalonEvaluation(searchCtx, overrides) {
    if (!searchCtx) return;
    const mySeq = ++evalReqSeq;
    const ov = overrides || {};
    const salonName = searchCtx.salonName || (searchCtx.mode === "zip" ? `Tiệm Nail khu vực ZIP ${searchCtx.zip}` : searchCtx.rawInput);
    const locLabel = [searchCtx.city, searchCtx.stateAbbr].filter(Boolean).join(", ") + (searchCtx.zip ? ` ${searchCtx.zip}` : "");

    setSplitEvalVisibility(true);
    renderAiEvalLoading(salonName, locLabel);

    const params = {
      query: searchCtx.rawInput,
      salonName,
      zip: searchCtx.zip || "",
      city: searchCtx.city || "",
      stateCode: searchCtx.stateAbbr || "",
      rating: ov.rating || 0,
      reviewCount: ov.reviewCount || 0,
      competitorReviews: ov.competitorReviews || 0,
      hasWebsite: Boolean(ov.hasWebsite),
      rawReviewsText: ov.rawReviewsText || ""
    };

    // Thử Gemini Live Google Search trước (nếu có key)
    let aiEval = null;
    if (searchCtx.mode === "salon" || ov.rawReviewsText) {
      aiEval = await tryLiveGeminiQuickSalonEval(params);
    }
    if (mySeq !== evalReqSeq) return;

    if (!aiEval) {
      aiEval = buildInstantLocalSalonEval(params);
    } else {
      aiEval.rawReviewsText = params.rawReviewsText || "";
    }

    renderAiEvalResult(aiEval, searchCtx);
  }

  // ==========================================================================
  // RENDERING BAR & MAP WORKSPACE
  // ==========================================================================
  function renderRecentSearchesBar() {
    const wrap = document.getElementById("zipRecentChipsWrap");
    if (!wrap) return;
    const recents = loadRecentSearches();
    const curRaw = currentSearchState ? String(currentSearchState.rawInput || "").toLowerCase() : "";

    if (recents.length === 0) {
      const starters = [
        { rawInput: "LUXURY NAIL SPA 78738", mode: "salon", city: "Austin", stateAbbr: "TX" },
        { rawInput: "92683", mode: "zip", city: "Westminster", stateAbbr: "CA" },
        { rawInput: "77072", mode: "zip", city: "Houston", stateAbbr: "TX" },
        { rawInput: "30093", mode: "zip", city: "Norcross", stateAbbr: "GA" }
      ];
      wrap.innerHTML = `
        <span class="zip-recent-lbl">⚡ Bấm thử nhanh:</span>
        ${starters.map((z) => `
          <button type="button" class="zip-recent-chip ${curRaw === z.rawInput.toLowerCase() ? "active" : ""}" data-quick-query="${esc(z.rawInput)}" title="${z.mode === "salon" ? "Tìm trên Google Maps & tự chạy AI Phân Tích Tiệm ngay!" : `Tìm 'Nail Salon ${esc(z.rawInput)}' trên Google Maps`}">
            ${z.mode === "salon" ? "🤖" : "📍"} <strong>${esc(z.rawInput)}</strong> <span>${esc(z.city)}, ${esc(z.stateAbbr)}</span>
          </button>
        `).join("")}
      `;
      return;
    }

    wrap.innerHTML = `
      <span class="zip-recent-lbl">🕒 Tìm gần nhất:</span>
      ${recents.map((item) => {
        const isZip = item.mode === "zip" || /^\d{5}$/.test(item.rawInput);
        const icon = isZip ? "📍" : "🤖";
        const sub = [item.city, item.stateAbbr].filter(Boolean).join(", ");
        const tip = isZip
          ? `Tìm mặc định 'Nail Salon ${item.rawInput}' trên Google Maps`
          : `Tìm '${item.rawInput}' & mở Bảng Phân Tích AI nhanh`;
        return `
          <button type="button" class="zip-recent-chip ${curRaw === String(item.rawInput).toLowerCase() ? "active" : ""}" data-quick-query="${esc(item.rawInput)}" title="${esc(tip)}">
            ${icon} <strong>${esc(item.rawInput)}</strong>${sub ? ` <span>${esc(sub)}</span>` : ""}
          </button>
        `;
      }).join("")}
    `;
  }

  function renderZipAreaSummaryBar() {
    const bar = document.getElementById("zipAreaInfoBar");
    if (!bar) return;
    if (!currentSearchState) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;

    const { mode, googleQuery, city, stateName, stateAbbr } = currentSearchState;
    const placeExtra = [city, stateName ? `${stateName}${stateAbbr ? ` (${stateAbbr})` : ""}` : stateAbbr].filter(Boolean).join(", ");
    const modeLabel = mode === "zip" ? "Mặc định theo ZIP" : "Tìm tiệm + AI Phân Tích Nhanh";

    let timeBadgeHtml = "";
    if (stateAbbr && STATE_TO_IANA_TZ[stateAbbr]) {
      const tInfo = getZipStateLocalTimeInfo(stateAbbr, new Date());
      timeBadgeHtml = tInfo.isWithinOpenHours
        ? `<div class="zip-info-pill is-open-hours">
             <span class="zip-dot-live"></span>
             <span>🕒 Giờ địa phương (${esc(stateAbbr)}): <strong>${esc(tInfo.timeText)}</strong> • Đang trong giờ mở cửa tiệm Nail</span>
           </div>`
        : `<div class="zip-info-pill is-closed-warn">
             <span>⚠️ Giờ địa phương (${esc(stateAbbr)}): <strong>${esc(tInfo.timeText)}</strong> • Ngoài giờ mở cửa thông thường (9:00 AM – 7:30 PM)</span>
           </div>`;
    }

    bar.innerHTML = `
      <div class="zip-info-pill is-place">
        🔎 ${esc(modeLabel)}: <strong>"${esc(googleQuery)}"</strong>${placeExtra ? ` • <strong>${esc(placeExtra)}</strong>` : ""}
      </div>
      ${timeBadgeHtml}
    `;
  }

  function updateGoogleMapEmbed(googleQueryText, subtitleLabel) {
    const iframe = document.getElementById("zipGoogleMapIframe");
    const skeleton = document.getElementById("zipMapSkeleton");
    const titleEl = document.getElementById("zipMapHeaderTitle");
    const sideBtn = document.getElementById("btnOpenGmapsSideView");
    if (!iframe || !googleQueryText) return;

    const embedUrl = `https://maps.google.com/maps?q=${encodeURIComponent(googleQueryText)}&t=&z=13&ie=UTF8&iwloc=&output=embed`;

    if (titleEl) {
      titleEl.innerHTML = `🗺️ Google Maps: <strong>"${esc(googleQueryText)}"</strong>${subtitleLabel ? ` (${esc(subtitleLabel)})` : ""}`;
    }
    if (sideBtn) {
      sideBtn.dataset.gquery = googleQueryText;
      sideBtn.disabled = false;
    }

    if (iframe.dataset.loadedQuery === googleQueryText) return;
    iframe.dataset.loadedQuery = googleQueryText;

    if (skeleton) {
      skeleton.hidden = false;
      const skText = skeleton.querySelector(".zip-skel-text");
      if (skText) skText.textContent = `⏳ Đang tải bản đồ Google Maps cho "${googleQueryText}"...`;
    }
    if (mapSkeletonTimer) clearTimeout(mapSkeletonTimer);
    mapSkeletonTimer = setTimeout(() => {
      if (skeleton) skeleton.hidden = true;
    }, 3200);

    iframe.src = embedUrl;
  }

  async function executeMapLookup(rawInput, shouldOpenSmallPopup, forceAiEval) {
    const inputEl = document.getElementById("zipCodeSearchInput");
    const clearBtn = document.getElementById("btnClearMapSearchInput");
    const errBox = document.getElementById("zipSearchValidationMsg");

    const parsed = parseMapSearchQuery(rawInput);
    if (!parsed) {
      if (errBox) {
        errBox.hidden = false;
        errBox.textContent = "⚠️ Vui lòng nhập Mã ZIP Mỹ (VD: 78738) hoặc Tên tiệm + ZIP (VD: LUXURY NAIL SPA 78738) để mở bản đồ & AI đánh giá nhanh.";
      }
      if (inputEl) inputEl.focus();
      return;
    }

    if (inputEl) inputEl.value = parsed.rawInput;
    if (clearBtn) clearBtn.hidden = !parsed.rawInput;
    if (errBox) errBox.hidden = true;

    if (shouldOpenSmallPopup) {
      const nowMs = Date.now();
      if (!(lastPopupQuery === parsed.googleQuery && (nowMs - lastPopupAtMs) < 850)) {
        lastPopupQuery = parsed.googleQuery;
        lastPopupAtMs = nowMs;
        const popupWin = openGoogleMapsSmallWindow(parsed.googleQuery);
        if (bridge && bridge.toast) {
          if (popupWin) {
            bridge.toast(`🗺️ Đã mở cửa sổ nhỏ Google Maps: "${parsed.googleQuery}"!`);
          } else {
            bridge.toast(`🗺️ Đã tải bản đồ "${parsed.googleQuery}" — Bấm "↗ Mở Cửa Sổ Nhỏ" nếu trình duyệt chặn popup!`);
          }
        }
      }
    }

    updateGoogleMapEmbed(parsed.googleQuery, "");

    let city = "";
    let stateName = "";
    let stateAbbr = parsed.inferredState || "";

    if (parsed.zip && /^\d{5}$/.test(parsed.zip)) {
      const info = await fetchZippopotamInfo(parsed.zip);
      if (info && info.ok) {
        city = info.city || "";
        stateName = info.stateName || "";
        stateAbbr = info.stateAbbr || stateAbbr;
      }
    } else if (stateAbbr && STATE_FULL_NAMES[stateAbbr]) {
      stateName = STATE_FULL_NAMES[stateAbbr];
    }

    currentSearchState = {
      rawInput: parsed.rawInput,
      mode: parsed.mode,
      salonName: parsed.salonName || "",
      googleQuery: parsed.googleQuery,
      zip: parsed.zip || "",
      city,
      stateName,
      stateAbbr
    };

    saveRecentSearchEntry(currentSearchState);
    const subLabel = [city, stateAbbr].filter(Boolean).join(", ");
    updateGoogleMapEmbed(parsed.googleQuery, subLabel);
    renderZipAreaSummaryBar();

    // Khi nhập Tên tiệm + ZIP (VD: "LUXURY NAIL SPA 78738") hoặc bấm nút "🤖 AI Đánh Giá Nhanh" -> Tự bật Bảng Phân Tích AI ngay bên cạnh bản đồ!
    if (parsed.mode === "salon" || forceAiEval) {
      runQuickAiSalonEvaluation(currentSearchState);
    } else {
      setSplitEvalVisibility(false);
    }
  }

  function mountWorkspaceDom() {
    const wsCard = document.getElementById("workspaceCard");
    const filterBar = wsCard ? wsCard.querySelector(".filter-toolbar") : null;
    if (!wsCard || document.getElementById("zipMapWorkspace")) return;

    const sec = document.createElement("div");
    sec.id = "zipMapWorkspace";
    sec.className = "zip-map-workspace";
    sec.hidden = true;
    sec.innerHTML = `
      <!-- THANH TÌM KIẾM BẢN ĐỒ MỞ RỘNG + AI ĐÁNH GIÁ NHANH TIỆM -->
      <div class="zip-top-control-panel">
        <div class="zip-search-row">
          <form id="zipSearchForm" class="zip-search-form" autocomplete="off">
            <div class="zip-input-group">
              <span class="zip-input-icon">📍</span>
              <input
                type="text"
                id="zipCodeSearchInput"
                maxlength="120"
                placeholder="Nhập ZIP (78738) hoặc Tên tiệm + ZIP (VD: LUXURY NAIL SPA 78738)..."
                aria-label="Nhập Mã ZIP Mỹ hoặc Tên tiệm Nail + ZIP để xem Maps & AI Đánh Giá Nhanh"
              />
              <button type="button" id="btnClearMapSearchInput" class="zip-clear-input-btn" hidden title="Xóa ô tìm kiếm">✕</button>
            </div>
            <button type="submit" class="btn btn-primary-save zip-submit-btn" id="btnExecuteZipSearch">
              🔍 Tìm &amp; Mở Maps
            </button>
            <button type="button" class="btn btn-soft-emerald zip-ai-trigger-btn" id="btnExecuteZipAiEval" title="AI phân tích nhanh điểm mạnh/yếu, điểm sức khỏe và kịch bản chốt Sale cho tiệm đang nhập">
              🤖 AI Đánh Giá Nhanh
            </button>
          </form>

          <div class="zip-recent-chips" id="zipRecentChipsWrap"></div>
        </div>

        <div id="zipSearchValidationMsg" class="zip-validation-msg" hidden></div>
        <div id="zipAreaInfoBar" class="zip-area-info-bar" hidden></div>
      </div>

      <!-- BỐ CỤC CHIA ĐÔI THÔNG MINH: BẢN ĐỒ GOOGLE MAPS + BẢNG PHÂN TÍCH AI ĐÁNH GIÁ NHANH TIỆM -->
      <div id="zipSplitLayout" class="zip-split-layout">
        <div class="zip-full-map-container">
          <div class="zip-map-card">
            <div class="zip-map-topbar">
              <div class="zip-map-title-wrap">
                <span class="zip-free-badge">Google Maps</span>
                <span id="zipMapHeaderTitle" class="zip-map-title">🗺️ Nhập Mã ZIP hoặc Tên tiệm Nail + ZIP (VD: LUXURY NAIL SPA 78738)</span>
              </div>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <button
                  type="button"
                  class="btn btn-soft-emerald btn-xs"
                  id="btnMapHeaderRunAiEval"
                  title="Mở Bảng Phân Tích AI Đánh Giá Nhanh cho tiệm đang tìm"
                >
                  🤖 AI Đánh Giá Tiệm
                </button>
                <button
                  type="button"
                  class="btn-gmaps-sideview"
                  id="btnOpenGmapsSideView"
                  title="Bật cửa sổ nhỏ Google Maps ngay cạnh màn hình CRM"
                >
                  ↗ Cửa Sổ Nhỏ Maps
                </button>
              </div>
            </div>

            <div class="zip-map-frame-wrap">
              <div id="zipMapSkeleton" class="zip-map-skeleton">
                <div class="zip-skel-content">
                  <div class="zip-skel-spinner"></div>
                  <strong class="zip-skel-text">⏳ Đang tải bản đồ Google Maps...</strong>
                  <span>Nhập Tên tiệm + ZIP (VD: LUXURY NAIL SPA 78738) để mở bản đồ kèm Bảng Phân Tích AI ngay lập tức!</span>
                </div>
              </div>

              <iframe
                id="zipGoogleMapIframe"
                class="zip-google-map-iframe"
                title="Google Maps Search by US ZIP Code or Nail Salon Name"
                loading="lazy"
                referrerpolicy="no-referrer-when-downgrade"
                allowfullscreen
                src="about:blank"
              ></iframe>
            </div>
          </div>
        </div>

        <!-- BẢNG PHÂN TÍCH AI ĐÁNH GIÁ NHANH TIỆM (TỰ MỞ KHI NHẬP TÊN TIỆM + ZIP) -->
        <aside id="zipAiEvalCard" class="zip-ai-eval-card" hidden>
          <div class="zip-ai-card-head">
            <div class="zip-ai-card-head-left">
              <strong id="zipAiEvalHeaderTitle">🤖 Bảng Phân Tích AI Đánh Giá Nhanh Tiệm</strong>
              <span id="zipAiEngineBadge" class="zip-ai-engine-pill">⚡ AI Salon Analyzer</span>
            </div>
            <button type="button" class="drawer-close" id="btnCloseZipAiEval" title="Thu gọn bảng phân tích AI">✕</button>
          </div>
          <div id="zipAiEvalBody" class="zip-ai-eval-body"></div>
        </aside>
      </div>
    `;

    if (filterBar) {
      wsCard.insertBefore(sec, filterBar);
    } else {
      wsCard.appendChild(sec);
    }

    bindEvents();
    renderRecentSearchesBar();
  }

  function bindEvents() {
    const searchForm = document.getElementById("zipSearchForm");
    const zipInput = document.getElementById("zipCodeSearchInput");
    const clearBtn = document.getElementById("btnClearMapSearchInput");
    const aiTriggerBtn = document.getElementById("btnExecuteZipAiEval");
    const mapHeaderAiBtn = document.getElementById("btnMapHeaderRunAiEval");
    const closeEvalBtn = document.getElementById("btnCloseZipAiEval");
    const recentWrap = document.getElementById("zipRecentChipsWrap");
    const sideBtn = document.getElementById("btnOpenGmapsSideView");
    const iframe = document.getElementById("zipGoogleMapIframe");

    if (zipInput) {
      zipInput.addEventListener("input", () => {
        if (clearBtn) clearBtn.hidden = !zipInput.value.trim();
      });
      zipInput.addEventListener("paste", () => {
        setTimeout(() => {
          const val = (zipInput.value || "").trim();
          if (clearBtn) clearBtn.hidden = !val;
          if (/^\d{5}$/.test(val)) {
            executeMapLookup(val, true, false);
          }
        }, 20);
      });
    }

    if (clearBtn && zipInput) {
      clearBtn.addEventListener("click", () => {
        zipInput.value = "";
        clearBtn.hidden = true;
        zipInput.focus();
      });
    }

    if (searchForm) {
      searchForm.addEventListener("submit", (e) => {
        e.preventDefault();
        executeMapLookup(zipInput ? zipInput.value : "", true, false);
      });
    }

    const triggerAiAction = () => {
      const typed = zipInput ? zipInput.value.trim() : "";
      if (typed) {
        executeMapLookup(typed, false, true);
      } else if (currentSearchState) {
        runQuickAiSalonEvaluation(currentSearchState);
      } else if (zipInput) {
        zipInput.focus();
      }
    };

    if (aiTriggerBtn) aiTriggerBtn.addEventListener("click", triggerAiAction);
    if (mapHeaderAiBtn) mapHeaderAiBtn.addEventListener("click", triggerAiAction);
    if (closeEvalBtn) closeEvalBtn.addEventListener("click", () => setSplitEvalVisibility(false));

    if (recentWrap) {
      recentWrap.addEventListener("click", (e) => {
        const chip = e.target.closest("[data-quick-query]");
        if (!chip) return;
        const q = chip.getAttribute("data-quick-query");
        if (q) executeMapLookup(q, false, false);
      });
    }

    if (sideBtn) {
      sideBtn.addEventListener("click", () => {
        const typed = zipInput ? zipInput.value.trim() : "";
        const parsed = parseMapSearchQuery(typed);
        const queryToOpen = parsed
          ? parsed.googleQuery
          : ((currentSearchState && currentSearchState.googleQuery) || "Nail Salon 78738");
        openGoogleMapsSmallWindow(queryToOpen);
      });
    }

    if (iframe) {
      iframe.addEventListener("load", () => {
        if (!iframe.src || iframe.src.endsWith("about:blank")) return;
        if (mapSkeletonTimer) clearTimeout(mapSkeletonTimer);
        const sk = document.getElementById("zipMapSkeleton");
        if (sk) sk.hidden = true;
      });
    }
  }

  function setTabActive(isZipTabActive) {
    mountWorkspaceDom();
    const wsCard = document.getElementById("workspaceCard");
    const zipSec = document.getElementById("zipMapWorkspace");
    if (!wsCard || !zipSec) return;

    wsCard.classList.toggle("is-zipmap-mode", Boolean(isZipTabActive));
    zipSec.hidden = !isZipTabActive;

    if (isZipTabActive) {
      renderRecentSearchesBar();
      if (!currentSearchState) {
        const lastQ = (localStorage.getItem(LS_LAST_MAP_QUERY) || "").trim();
        const recents = loadRecentSearches();
        const defaultQuery = lastQ || (recents[0] ? recents[0].rawInput : "92683");
        executeMapLookup(defaultQuery, false, false);
      } else {
        renderZipAreaSummaryBar();
      }
      setTimeout(() => {
        const inp = document.getElementById("zipCodeSearchInput");
        if (inp) {
          inp.focus();
          inp.select();
        }
      }, 60);
    }
  }

  function onLeadsChanged() {
    // Tách biệt hoàn toàn với data SĐT cũ trong CRM
  }

  function init(appBridge) {
    bridge = appBridge || {};
    mountWorkspaceDom();
    if (clockTimer) clearInterval(clockTimer);
    clockTimer = setInterval(() => {
      const zipSec = document.getElementById("zipMapWorkspace");
      if (zipSec && !zipSec.hidden && currentSearchState) {
        renderZipAreaSummaryBar();
      }
    }, 30000);
  }

  window.SimpleCRMZipMapFinder = {
    init,
    setTabActive,
    onLeadsChanged,
    executeZipLookup: executeMapLookup,
    executeMapLookup,
    runQuickAiSalonEvaluation,
    parseMapSearchQuery,
    openGoogleMapsSmallWindow
  };
})();
