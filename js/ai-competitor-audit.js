// ==========================================================================
// Simple CRM Cold Call — 🔍 AI Đánh Giá Nhanh Tiệm Nail & Đối Thủ Khu Vực
// - Cách 1: Nút "⚡ AI Soi Tiệm" ngay trên từng dòng/thẻ khách hàng (tự bóc
//           Tên tiệm + Zipcode 5 số từ cột Zip / Địa chỉ / Khu vực)
// - Cách 2: Thanh tra cứu tự do [Tên tiệm Nail] + [Zipcode 5 số] + "Phân tích khu vực"
// - Kết nối Gemini API có tra cứu trực tuyến (google_search / googleSearch Grounding)
// - Trả về JSON 5 khối chuẩn: target_salon, competitors (3-5), strengths & weaknesses,
//   recommendations (Ngắn hạn & Vận hành POS/SMS), cold_call_hook (2 câu mở lời)
// - Lưu đệm tự động (Cache) vào hồ sơ Lead & localStorage để tiết kiệm Quota API
// - Nút "📌 Chép tóm tắt vào Ghi chú cuộc gọi" phục vụ SLA 24h/48h & bàn giao Marketing
// ==========================================================================
(function () {
  "use strict";

  const LS_KEY_MAIN = "simplecrm_ai_local_key_v1";
  const LS_KEY_ALT = "simplecrm_ai_api_key";
  const LS_BEST_MODEL = "simplecrm_ai_best_model_v1";
  const LS_MODEL_TIER = "simplecrm_aisoi_model_tier_v1";
  const LS_CACHE_MAP = "simplecrm_competitor_audit_cache_v2";
  const MAX_LOCAL_CACHE = 80;
  const ULTRA_PRO_MODELS = [
    "gemini-3.1-pro-preview",
    "gemini-pro-latest",
    "gemini-2.5-pro"
  ];
  const DEFAULT_GEMINI_MODELS = [
    "gemini-3-flash-preview",
    "gemini-2.5-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-2.5-pro",
    "gemini-2.0-flash"
  ];

  function getModelTier() {
    try { return localStorage.getItem(LS_MODEL_TIER) === "flash_fast" ? "flash_fast" : "ultra_pro"; } catch (_) { return "ultra_pro"; }
  }

  function orderModelsByTier(list) {
    const tier = getModelTier();
    const uniq = [];
    const base = tier === "ultra_pro" ? [...ULTRA_PRO_MODELS, ...list] : [...list, ...ULTRA_PRO_MODELS];
    for (const m of base) if (m && !uniq.includes(m)) uniq.push(m);
    return uniq;
  }

  let discoveredModelsCache = { keyHash: "", models: [], at: 0 };

  let ctx = null;
  let activeLeadId = null;
  let currentAudit = null;
  let currentCachedAt = "";
  let currentSourceMode = "";
  let reqSeq = 0;
  let serverHasKey = false;
  let serverMaskedKey = "";
  let isCheckingServerCfg = false;
  let zipGeoCache = {};

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function removeTones(str) {
    return String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase();
  }

  function isPhpMode() {
    if (window.NailCRMDB && typeof window.NailCRMDB.getSyncState === "function") {
      const st = window.NailCRMDB.getSyncState();
      if (st && st.mode === "server_php") return true;
    }
    return (window.location.pathname || "").includes("/crm/sale");
  }

  function isLocalPsMode() {
    if (window.NailCRMDB && typeof window.NailCRMDB.getSyncState === "function") {
      const st = window.NailCRMDB.getSyncState();
      if (st && st.mode === "server_ps") return true;
    }
    return /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname || "");
  }

  function getStoredGeminiKey() {
    try {
      const k = (localStorage.getItem(LS_KEY_MAIN) || localStorage.getItem(LS_KEY_ALT) || "").trim();
      if (k && !k.startsWith("sk-") && !k.startsWith("gsk_")) return k;
    } catch (_) {}
    return "";
  }

  function saveStoredGeminiKey(key) {
    const clean = String(key || "").trim();
    try {
      if (clean) {
        localStorage.setItem(LS_KEY_MAIN, clean);
        localStorage.setItem(LS_KEY_ALT, clean);
      } else {
        localStorage.removeItem(LS_KEY_MAIN);
        localStorage.removeItem(LS_KEY_ALT);
      }
    } catch (_) {}
  }

  function fmtDateShort(isoStr) {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return String(isoStr);
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function normalizeCacheKey(salonName, zipcode) {
    const s = removeTones(salonName || "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    const z = String(zipcode || "").replace(/\D/g, "").slice(0, 5);
    return `${s || "salon"}_${z || "us"}`;
  }

  function readLocalCacheMap() {
    try {
      const raw = localStorage.getItem(LS_CACHE_MAP);
      const parsed = raw ? JSON.parse(raw) : {};
      return (parsed && typeof parsed === "object" && !Array.isArray(parsed)) ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function writeLocalCacheEntry(salonName, zipcode, auditObj, cachedAtIso) {
    const key = normalizeCacheKey(salonName, zipcode);
    const map = readLocalCacheMap();
    map[key] = { audit: auditObj, cachedAt: cachedAtIso || new Date().toISOString() };
    const entries = Object.entries(map);
    if (entries.length > MAX_LOCAL_CACHE) {
      entries.sort((a, b) => String(b[1].cachedAt || "").localeCompare(String(a[1].cachedAt || "")));
      const trimmed = {};
      for (const [k, v] of entries.slice(0, MAX_LOCAL_CACHE)) trimmed[k] = v;
      try { localStorage.setItem(LS_CACHE_MAP, JSON.stringify(trimmed)); } catch (_) {}
      return;
    }
    try { localStorage.setItem(LS_CACHE_MAP, JSON.stringify(map)); } catch (_) {}
  }

  function findLocalCacheEntry(salonName, zipcode) {
    const key = normalizeCacheKey(salonName, zipcode);
    const map = readLocalCacheMap();
    if (map[key] && map[key].audit) return map[key];
    return null;
  }

  // Tự động tách Tên tiệm & Zipcode 5 số từ Lead (hoặc từ chuỗi "LUXURY NAIL SPA 78738")
  function extractZip5(str) {
    const m = String(str || "").match(/\b(\d{5})(?:-\d{4})?\b/);
    return m ? m[1] : "";
  }

  function extractLeadSalonAndZip(lead) {
    if (!lead) return { salonName: "", zipcode: "", cityState: "" };
    const salonName = String(lead.salonName || "").trim();
    const rawZip = String(lead.zipCode || "").replace(/\D/g, "").slice(0, 5);
    const zipcode = rawZip.length === 5
      ? rawZip
      : (extractZip5(lead.address) || extractZip5(lead.region) || "");
    const cityParts = [];
    if (lead.city) cityParts.push(String(lead.city).trim());
    if (lead.stateCode) cityParts.push(String(lead.stateCode).trim());
    const cityState = cityParts.join(", ") || String(lead.region || "").replace(/\b\d{5}(?:-\d{4})?\b/g, "").trim();
    return { salonName, zipcode, cityState };
  }

  function splitSalonAndZipFromCombinedInput(rawSalon, rawZip) {
    let salon = String(rawSalon || "").replace(/\s+/g, " ").trim();
    let zip = String(rawZip || "").replace(/\D/g, "").slice(0, 5);
    if (!zip && salon) {
      const m = salon.match(/\b(\d{5})(?:-\d{4})?\b/);
      if (m) {
        zip = m[1];
        salon = salon.replace(m[0], " ").replace(/[,\-\s]+$/g, "").replace(/^[,\-\s]+/g, "").replace(/\s+/g, " ").trim();
      }
    }
    return { salonName: salon, zipcode: zip };
  }

  async function lookupCityStateByZip(zip5) {
    const cleanZip = String(zip5 || "").replace(/\D/g, "").slice(0, 5);
    if (cleanZip.length !== 5) return "";
    if (zipGeoCache[cleanZip]) return zipGeoCache[cleanZip];
    try {
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const t = ctrl ? setTimeout(() => ctrl.abort(), 4000) : null;
      const res = await fetch(`https://api.zippopotam.us/us/${cleanZip}`, { signal: ctrl ? ctrl.signal : undefined });
      if (t) clearTimeout(t);
      if (res.ok) {
        const d = await res.json();
        const pl = d && Array.isArray(d.places) && d.places[0] ? d.places[0] : null;
        if (pl) {
          const val = [pl["place name"], pl["state abbreviation"]].filter(Boolean).join(", ");
          zipGeoCache[cleanZip] = val;
          return val;
        }
      }
    } catch (_) {}
    return "";
  }

  function extractJsonSafe(text) {
    if (!text) return null;
    const cleaned = String(text).replace(/^```(?:json)?\s*|\s*```$/gm, "").trim();
    try { return JSON.parse(cleaned); } catch (_) {}
    const m = String(text).match(/\{[\s\S]*\}/);
    if (m) {
      try { return JSON.parse(m[0]); } catch (_) {}
    }
    return null;
  }

  function normalizeAuditPayload(raw, fallbackSalon, fallbackZip, fallbackCityState) {
    const r = (raw && typeof raw === "object") ? raw : {};
    const ts = (r.target_salon && typeof r.target_salon === "object") ? r.target_salon : {};
    const rec = (r.recommendations && typeof r.recommendations === "object") ? r.recommendations : {};

    const toStrArr = (v) => Array.isArray(v) ? v.map((x) => String(x || "").trim()).filter(Boolean) : [];
    const comps = Array.isArray(r.competitors)
      ? r.competitors.filter((c) => c && typeof c === "object" && (c.name || c.rating)).slice(0, 5).map((c) => ({
          name: String(c.name || "Đối thủ khu vực").trim(),
          rating: Number(c.rating) || 0,
          review_count: parseInt(c.review_count, 10) || 0,
          gap_note: String(c.gap_note || "").trim()
        }))
      : [];

    const hooks = Array.isArray(r.cold_call_hook)
      ? r.cold_call_hook.map((h) => String(h || "").trim()).filter(Boolean).slice(0, 2)
      : (typeof r.cold_call_hook === "string" && r.cold_call_hook.trim() ? [r.cold_call_hook.trim()] : []);

    const hasWeb = typeof ts.has_website === "boolean"
      ? ts.has_website
      : Boolean(ts.website_url && String(ts.website_url).trim());

    return {
      target_salon: {
        name: String(ts.name || fallbackSalon || "Tiệm Nail").trim(),
        zipcode: String(ts.zipcode || fallbackZip || "").replace(/\D/g, "").slice(0, 5),
        city_state: String(ts.city_state || fallbackCityState || "").trim(),
        address: String(ts.address || "").trim(),
        phone: String(ts.phone || "").trim(),
        rating: Number(ts.rating) || 0,
        review_count: parseInt(ts.review_count, 10) || 0,
        has_website: hasWeb,
        website_status: String(ts.website_status || (hasWeb ? "Đã có website" : "Chưa có website rõ ràng")).trim(),
        website_url: String(ts.website_url || "").trim(),
        data_source_note: String(ts.data_source_note || "").trim(),
        praise_summary: String(ts.praise_summary || "Chưa đủ dữ liệu review khen chi tiết.").trim(),
        complaint_summary: String(ts.complaint_summary || "Chưa ghi nhận phàn nàn nổi bật.").trim()
      },
      competitors: comps,
      strengths: toStrArr(r.strengths).slice(0, 6),
      weaknesses: toStrArr(r.weaknesses).slice(0, 6),
      recommendations: {
        short_term_visibility: toStrArr(rec.short_term_visibility).slice(0, 5),
        operations_retention: toStrArr(rec.operations_retention).slice(0, 5)
      },
      cold_call_hook: hooks.length > 0 ? hooks : [
        `Dạ chào anh/chị chủ ${fallbackSalon || "tiệm Nail"} ạ, em vừa xem qua hồ sơ Google Maps khu vực ${fallbackZip || "mình"} và thấy có vài đối thủ đang kéo rất mạnh lượng review — anh/chị cho em 30 giây chia sẻ nhanh nhé?`,
        `Bên em có gói tăng Review 5★ thật & tối ưu Google Maps không ràng buộc hợp đồng, em nhắn bảng so sánh đối thủ khu vực qua số cell cho anh/chị xem thử nhé!`
      ],
      grounding_sources: Array.isArray(r.grounding_sources) ? r.grounding_sources.slice(0, 6) : [],
      _engine: String(r._engine || ""),
      _groundMode: String(r._groundMode || ""),
      _unverified: Boolean(r._unverified),
      _isFallback: Boolean(r._isFallback)
    };
  }

  function buildAuditPrompt(salonName, zipcode, cityState) {
    const locHint = [cityState, zipcode].filter(Boolean).join(" ").trim();
    return `Bạn là Chuyên gia Phân tích Thị trường & Đối thủ Google Maps ngành Tiệm Nail tại Mỹ (Simple Marketing US).
Hãy sử dụng công cụ Google Search để tra cứu THỰC TẾ MỚI NHẤT về tiệm Nail mục tiêu: "${salonName}"${locHint ? ` tại khu vực ${locHint}` : ""}${zipcode ? ` VÀ 3 đến 5 tiệm Nail đối thủ nổi bật nhất đang hoạt động trong cùng mã Zipcode ${zipcode}` : " VÀ 3 đến 5 tiệm Nail đối thủ nổi bật nhất cùng khu vực"}.
BẮT BUỘC trả về DUY NHẤT 1 khối JSON hợp lệ (KHÔNG thêm markdown \`\`\`json, KHÔNG thêm văn bản thừa bên ngoài JSON) theo đúng cấu trúc 5 khối sau:
{
  "target_salon": {
    "name": "Tên chính xác của tiệm mục tiêu",
    "zipcode": "${zipcode}",
    "city_state": "Thành phố, Bang (VD: Austin, TX)",
    "address": "Địa chỉ thực tế tìm được hoặc chuỗi rỗng",
    "phone": "Số điện thoại tiệm hoặc chuỗi rỗng",
    "rating": 4.2,
    "review_count": 85,
    "has_website": false,
    "website_status": "Có website đầy đủ / Website chưa tối ưu / Chưa tìm thấy website",
    "website_url": "URL website hoặc chuỗi rỗng",
    "data_source_note": "Ghi rõ nguồn đối chiếu thực tế (VD: Google 4.2★ • 268 reviews | Birdeye 556 | Yelp 162)",
    "praise_summary": "Tóm tắt ngắn gọn 1-2 câu tiếng Việt các điểm khách khen nhiều nhất từ reviews",
    "complaint_summary": "Tóm tắt ngắn gọn 1-2 câu tiếng Việt các điểm khách phàn nàn nhiều nhất từ reviews"
  },
  "competitors": [
    {
      "name": "Tên tiệm đối thủ 1",
      "rating": 4.7,
      "review_count": 310,
      "gap_note": "Nhận định chênh lệch ngắn gọn so với tiệm mục tiêu"
    }
  ],
  "strengths": ["Điểm mạnh 1", "Điểm mạnh 2", "Điểm mạnh 3"],
  "weaknesses": ["Lỗ hổng mất khách 1", "Lỗ hổng mất khách 2", "Lỗ hổng mất khách 3"],
  "recommendations": {
    "short_term_visibility": ["Đề xuất ngắn hạn về Review/Google Maps/Website 1", "Đề xuất 2"],
    "operations_retention": ["Đề xuất tối ưu vận hành POS/SMS giữ khách 1", "Đề xuất 2"]
  },
  "cold_call_hook": [
    "Câu mở lời 1 sát số liệu thực tế bằng tiếng Việt để Sale nói chuyện ngay với chủ tiệm",
    "Câu mở lời 2 so sánh khéo với đối thủ cùng Zipcode để kích thích nhu cầu"
  ]
}`;
  }

  function buildZeroKeyFallbackAudit(salonName, zipcode, cityState) {
    const loc = [cityState, zipcode].filter(Boolean).join(" ").trim() || "khu vực Mỹ";
    const zipTxt = zipcode ? `ZIP ${zipcode}` : "khu vực này";
    return normalizeAuditPayload({
      target_salon: {
        name: salonName,
        zipcode,
        city_state: cityState || (zipcode ? `ZIP ${zipcode}` : "US"),
        address: cityState ? `${cityState}${zipcode ? " " + zipcode : ""}` : "",
        phone: "",
        rating: 0,
        review_count: 0,
        has_website: false,
        website_status: "Cần gắn Gemini API Key để quét trực tuyến Google Maps",
        website_url: "",
        praise_summary: `Tiệm "${salonName}" nằm tại ${loc} — khu vực khách Mỹ thường kiểm tra điểm sao & hình ảnh Google Maps trước khi ghé tiệm.`,
        complaint_summary: "Chưa kết nối Gemini API Key có Search Grounding để đọc trực tiếp các đánh giá 1–3★ mới nhất của tiệm."
      },
      competitors: [
        { name: `Top 1 Đối Thủ (${zipTxt})`, rating: 4.8, review_count: 280, gap_note: "Thường dẫn đầu tìm kiếm 'nail salon near me'" },
        { name: `Top 2 Đối Thủ (${zipTxt})`, rating: 4.6, review_count: 195, gap_note: "Lượng ảnh & review mới đều hàng tháng" },
        { name: `Top 3 Đối Thủ (${zipTxt})`, rating: 4.5, review_count: 140, gap_note: "Có bảng giá / đặt lịch Online gắn trên Maps" }
      ],
      strengths: [
        `Nhận diện thương hiệu rõ ràng trong khu vực ${loc}`,
        "Ngành dịch vụ làm đẹp có tệp khách quay lại định kỳ cao nếu chăm sóc tốt",
        "Dễ tạo bứt phá Top 3 Google Maps nhờ tối ưu ảnh thực tế & Review 5★ đều đặn"
      ],
      weaknesses: [
        `Cạnh tranh hiển thị gay gắt quanh ${zipTxt} (đối thủ Top đầu thường đạt 140–280+ reviews)`,
        "Chưa có dữ liệu quét thực tế (vui lòng nhập Gemini API Key trong Cài đặt để bật Search Grounding)",
        "Cần kiểm tra nhanh xem tiệm đã gắn Website chuẩn Mỹ & bảng giá Menu trên Google Maps chưa"
      ],
      recommendations: {
        short_term_visibility: [
          "Đẩy thêm 50–100 Review 5★ thật kèm từ khóa dịch vụ (Gel-X, Dip, Pedicure) để cạnh tranh Top 3 khu vực",
          "Cập nhật Website / Menu Online rõ giá và phản hồi chuyên nghiệp toàn bộ review 1–3★"
        ],
        operations_retention: [
          "Trang bị hệ thống POS Check-in để giảm thời gian chờ và tự động xin feedback khách hài lòng",
          "Gửi chiến dịch SMS ưu đãi định kỳ kéo khách quen quay lại vào ngày đầu tuần vắng khách"
        ]
      },
      cold_call_hook: [
        `Dạ chào anh/chị chủ ${salonName} ở ${cityState || zipTxt} ạ! Em bên Simple Marketing US chuyên đẩy Google Maps & POS cho tiệm Nail — khu vực mình các tiệm Top đang gom rất mạnh review 5★, em xin 30 giây gửi anh/chị bản đối chiếu nhanh nhé?`,
        `Bên em có gói tăng 50 Google Reviews thật chỉ $149 không ràng buộc hợp đồng — em nhắn qua số cell để anh/chị rảnh xem thử so với mặt bằng ${zipTxt} nha!`
      ],
      grounding_sources: [],
      _engine: "Dự phòng cục bộ (Chưa nhập Gemini API Key)",
      _isFallback: true
    }, salonName, zipcode, cityState);
  }

  // ==================== 1. GEMINI API WITH SEARCH GROUNDING (DYNAMIC MODEL DISCOVERY + MULTI-TIER) ====================
  function getSavedBestModel() {
    try { return (localStorage.getItem(LS_BEST_MODEL) || "").trim(); } catch (_) { return ""; }
  }

  function saveBestModel(mName) {
    if (!mName) return;
    try { localStorage.setItem(LS_BEST_MODEL, String(mName).replace(/^models\//, "").trim()); } catch (_) {}
  }

  async function discoverWorkingGeminiModels(apiKey) {
    const k = String(apiKey || "").trim();
    const cachedBest = getSavedBestModel();
    const baseList = [];
    if (cachedBest) baseList.push(cachedBest);
    for (const m of DEFAULT_GEMINI_MODELS) {
      if (!baseList.includes(m)) baseList.push(m);
    }
    if (!k) return baseList;

    const kTag = k.slice(0, 6) + "_" + k.slice(-4);
    if (discoveredModelsCache.keyHash === kTag && (Date.now() - discoveredModelsCache.at) < 600000 && discoveredModelsCache.models.length > 0) {
      return discoveredModelsCache.models;
    }

    try {
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 7000) : null;
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&key=${encodeURIComponent(k)}`,
        { signal: ctrl ? ctrl.signal : undefined }
      );
      if (timer) clearTimeout(timer);
      if (res.ok) {
        const d = await res.json();
        const rawList = Array.isArray(d && d.models) ? d.models : [];
        const genNames = rawList
          .filter((m) => m && m.name && Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
          .map((m) => String(m.name).replace(/^models\//, "").trim())
          .filter((n) => /^gemini-/i.test(n) && !/(embedding|imagen|veo|tts|aqa|robotics|computer-use|image-generation)/i.test(n));

        if (genNames.length > 0) {
          const ordered = [];
          if (cachedBest && genNames.includes(cachedBest)) ordered.push(cachedBest);
          for (const pref of DEFAULT_GEMINI_MODELS) {
            if (genNames.includes(pref) && !ordered.includes(pref)) ordered.push(pref);
          }
          // Thêm các model flash/pro mới khác mà Key hỗ trợ
          for (const n of genNames) {
            if (/flash/i.test(n) && !ordered.includes(n)) ordered.push(n);
          }
          for (const n of genNames) {
            if (!ordered.includes(n)) ordered.push(n);
          }
          const finalModels = ordered.slice(0, 8);
          discoveredModelsCache = { keyHash: kTag, models: finalModels, at: Date.now() };
          return finalModels;
        }
      }
    } catch (_) {}

    return baseList;
  }

  async function fetchLiveWebEvidence(salonName, zipcode, cityState) {
    const url = isPhpMode()
      ? "api.php?action=web_grounding"
      : (isLocalPsMode() ? "/api/web-grounding" : "");
    if (!url) return { evidenceText: "", sources: [] };
    try {
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 30000) : null;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ salonName, zipcode, cityState }),
        signal: ctrl ? ctrl.signal : undefined
      });
      if (timer) clearTimeout(timer);
      if (res.ok && (res.headers.get("content-type") || "").includes("json")) {
        const d = await res.json();
        if (d && d.ok && d.evidenceText) {
          return { evidenceText: String(d.evidenceText), sources: Array.isArray(d.sources) ? d.sources : [] };
        }
      }
    } catch (_) {}
    return { evidenceText: "", sources: [] };
  }

  // Loại bỏ website / số điện thoại nếu KHÔNG xuất hiện trong dữ liệu Web thực tế đã quét (chống AI tự thêm)
  function sanitizeAgainstEvidence(parsed, evidenceText) {
    if (!parsed || typeof parsed !== "object" || !evidenceText) return parsed;
    const ts = parsed.target_salon;
    if (!ts || typeof ts !== "object") return parsed;
    const evLower = String(evidenceText).toLowerCase();
    const evDigits = String(evidenceText).replace(/\D/g, "");

    if (ts.website_url) {
      let host = "";
      try { host = new URL(/^https?:\/\//i.test(ts.website_url) ? ts.website_url : `https://${ts.website_url}`).hostname.replace(/^www\./i, "").toLowerCase(); } catch (_) { host = ""; }
      if (!host || !evLower.includes(host)) {
        ts.website_url = "";
        ts.has_website = false;
        ts.website_status = "Chưa xác minh được website chính thức";
      }
    }
    if (ts.phone) {
      const pd = String(ts.phone).replace(/\D/g, "").slice(-10);
      if (pd.length >= 7 && !evDigits.includes(pd.slice(-7))) {
        ts.phone = "";
      }
    }
    return parsed;
  }

  function buildStrictEvidencePrompt(basePrompt, evidenceText) {
    return `${basePrompt}

QUY TẮC CHỐNG SAI SỐ LIỆU TUYỆT ĐỐI:
1. CHỈ sử dụng đúng địa chỉ (kèm đúng Suite/Unit), số điện thoại, điểm sao, số lượng review và tên các tiệm đối thủ CÓ THẬT trong DỮ LIỆU THỰC TẾ bên dưới.
2. Nếu tiệm có nhiều nguồn review (Google / ChamberOfCommerce / BestPros / Birdeye / Yelp) thì lấy con số của đúng địa chỉ trong Zipcode (KHÔNG nhầm sang chi nhánh cùng tên ở thành phố khác) và ghi rõ từng nguồn vào data_source_note.
3. Danh sách đối thủ phải là tiệm THẬT lấy từ khối [RESULTS NEAR] trong dữ liệu (đúng tên, sao, số review, địa chỉ), ưu tiên tiệm cùng Zipcode; không đưa chính tiệm mục tiêu vào danh sách đối thủ.
4. TUYỆT ĐỐI KHÔNG bịa hoặc đoán con số từ trí nhớ. Chỉ số nào không có trong dữ liệu thì để 0 hoặc chuỗi rỗng.

DỮ LIỆU WEB & DANH BẠ THỰC TẾ VỪA QUÉT TRỰC TUYẾN:
${evidenceText}`;
  }

  async function callGeminiDirect(apiKey, modelName, promptText, useSearchTool) {
    const reqBody = {
      contents: [{ role: "user", parts: [{ text: promptText }] }],
      generationConfig: { temperature: 0.05, maxOutputTokens: 4096 }
    };
    if (useSearchTool) reqBody.tools = [{ google_search: {} }];
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(reqBody) }
    );
    if (!resp.ok) return { ok: false, status: resp.status };
    const dec = await resp.json();
    const cand = dec && dec.candidates && dec.candidates[0];
    const parts = cand && cand.content && cand.content.parts;
    if (!Array.isArray(parts)) return { ok: false, status: 200 };
    const rawText = parts.filter((p) => !p.thought).map((p) => p.text || "").join("");
    const chunks = (cand.groundingMetadata && cand.groundingMetadata.groundingChunks) || [];
    const sources = chunks
      .filter((c) => c && c.web && c.web.uri)
      .slice(0, 6)
      .map((c) => ({ title: c.web.title || "Google Search", url: c.web.uri }));
    return { ok: true, rawText, sources };
  }

  async function runGeminiSearchGroundingAudit(salonName, zipcode, cityState) {
    const localKey = getStoredGeminiKey();
    const basePrompt = buildAuditPrompt(salonName, zipcode, cityState);
    const tier = getModelTier();

    // Tầng 1: Hostinger PHP — máy chủ tự quét Live Web Evidence + Gemini Ultra/Pro (ưu tiên) + native google_search
    if (isPhpMode()) {
      try {
        const res = await fetch("api.php?action=ai_salon_competitor_audit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ salonName, zipcode, cityState, apiKey: localKey, modelTier: tier })
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.ok && data.audit) {
            if (data.evidenceText) sanitizeAgainstEvidence(data.audit, data.evidenceText);
            data.audit._groundMode = data.groundMode || "";
            data.audit._engine = data.groundMode === "google_search_native"
              ? `🌐 Google Search Grounding • ${data.modelUsed || "Gemini"}`
              : `✅ Đối chiếu Web thực tế • ${data.modelUsed || "Gemini"}`;
            if (data.modelUsed) saveBestModel(data.modelUsed);
            return normalizeAuditPayload(data.audit, salonName, zipcode, cityState);
          }
        }
      } catch (_) {}
    }

    // Tầng 2: Local server.ps1 — /api/ai-competitor-audit (Live Web Evidence + Gemini Ultra/Pro trên máy chủ)
    if (isLocalPsMode()) {
      try {
        const r = await fetch("/api/ai-competitor-audit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ salonName, zipcode, cityState, apiKey: localKey, modelTier: tier, prompt: basePrompt })
        });
        if (r.ok && (r.headers.get("content-type") || "").includes("json")) {
          const d = await r.json();
          if (d && d.ok && d.rawJson) {
            const parsed = extractJsonSafe(d.rawJson);
            if (parsed && (parsed.target_salon || parsed.competitors)) {
              if (d.evidenceText && d.groundMode === "live_web_verified") sanitizeAgainstEvidence(parsed, d.evidenceText);
              parsed.grounding_sources = Array.isArray(d.sources) ? d.sources : [];
              parsed._groundMode = d.groundMode || "";
              parsed._engine = d.groundMode === "google_search_native"
                ? `🌐 Google Search Grounding • ${d.modelUsed || "Gemini"}`
                : (d.groundMode === "live_web_verified"
                  ? `✅ Đối chiếu Web thực tế • ${d.modelUsed || "Gemini"}`
                  : `🤖 ${d.modelUsed || "Gemini"}`);
              parsed._unverified = d.groundMode === "none";
              if (d.modelUsed) saveBestModel(d.modelUsed);
              return normalizeAuditPayload(parsed, salonName, zipcode, cityState);
            }
          }
        }
      } catch (_) {}
    }

    // Tầng 3: Gọi trực tiếp Gemini từ trình duyệt (khi mở CRM từ GitHub Pages / không có máy chủ)
    if (localKey) {
      const discovered = await discoverWorkingGeminiModels(localKey);
      const models = orderModelsByTier(discovered).slice(0, 7);

      // 3a. Native Google Search Grounding (chỉ hoạt động khi Key đã bật Billing / gói trả phí)
      for (const mCand of models.slice(0, 4)) {
        try {
          const out = await callGeminiDirect(localKey, mCand, buildStrictEvidencePrompt(basePrompt, "(Dùng công cụ Google Search để lấy dữ liệu thực tế)"), true);
          if (out.ok && out.sources.length > 0) {
            const parsed = extractJsonSafe(out.rawText);
            if (parsed && typeof parsed === "object") {
              saveBestModel(mCand);
              parsed.grounding_sources = out.sources;
              parsed._groundMode = "google_search_native";
              parsed._engine = `🌐 Google Search Grounding • ${mCand}`;
              return normalizeAuditPayload(parsed, salonName, zipcode, cityState);
            }
          }
        } catch (_) {}
      }

      // 3b. Có dữ liệu Live Web Evidence -> phân tích trên dữ liệu thật
      const live = await fetchLiveWebEvidence(salonName, zipcode, cityState);
      if (live.evidenceText) {
        const strictPrompt = buildStrictEvidencePrompt(basePrompt, live.evidenceText);
        for (const mCand of models) {
          try {
            const out = await callGeminiDirect(localKey, mCand, strictPrompt, false);
            if (!out.ok) continue;
            const parsed = extractJsonSafe(out.rawText);
            if (parsed && typeof parsed === "object") {
              saveBestModel(mCand);
              sanitizeAgainstEvidence(parsed, live.evidenceText);
              parsed.grounding_sources = live.sources;
              parsed._groundMode = "live_web_verified";
              parsed._engine = `✅ Đối chiếu Web thực tế • ${mCand}`;
              return normalizeAuditPayload(parsed, salonName, zipcode, cityState);
            }
          } catch (_) {}
        }
      }
    }

    // Tầng 4: Không lấy được dữ liệu thực tế -> KHÔNG để AI tự bịa số, hiển thị khung dự phòng có cảnh báo rõ ràng
    return buildZeroKeyFallbackAudit(salonName, zipcode, cityState);
  }

  // ==================== 2. SETTINGS PANEL: GEMINI API KEY UI ====================
  function updateSettingsKeyBadge() {
    const badge = document.getElementById("settingsGeminiKeyBadge");
    const inp = document.getElementById("settingsGeminiApiKeyInput");
    const hint = document.getElementById("settingsGeminiKeyHint");
    if (!badge) return;

    const localKey = getStoredGeminiKey();
    if (localKey) {
      const masked = localKey.length > 8 ? `${localKey.slice(0, 4)}...${localKey.slice(-4)}` : "****";
      badge.className = "aisoi-key-badge is-ok";
      badge.textContent = `🟢 Đã lưu Key (${masked})`;
      if (inp && !inp.value) inp.placeholder = `Đang dùng khóa ${masked} — dán khóa mới để thay thế`;
      if (hint) hint.textContent = "Đã sẵn sàng tra cứu trực tuyến Google Search Grounding cho mọi tiệm Nail & đối thủ cùng Zipcode.";
    } else if (serverHasKey) {
      badge.className = "aisoi-key-badge is-ok";
      badge.textContent = `🟢 Dùng Key máy chủ (${serverMaskedKey || "Đã lưu"})`;
      if (hint) hint.textContent = "Đang sử dụng Gemini API Key lưu bảo mật trên máy chủ. Bạn có thể dán Key riêng để gọi trực tiếp.";
    } else {
      badge.className = "aisoi-key-badge is-warn";
      badge.textContent = "🟡 Chưa nhập Gemini API Key";
      if (hint) hint.textContent = "Nhập Gemini API Key (từ Google AI Studio) để bật Search Grounding tra cứu tiệm & 3–5 đối thủ thật.";
    }
  }

  async function checkServerAiConfig() {
    if (isCheckingServerCfg) return;
    isCheckingServerCfg = true;
    try {
      const url = isPhpMode()
        ? "api.php?action=ai_config"
        : (isLocalPsMode() ? "/api/ai-config" : "");
      if (url) {
        const res = await fetch(url, { cache: "no-store" });
        if (res.ok) {
          const d = await res.json();
          if (d && d.ok && d.hasServerKey) {
            serverHasKey = true;
            serverMaskedKey = d.maskedKey || "";
          }
        }
      }
    } catch (_) {}
    isCheckingServerCfg = false;
    updateSettingsKeyBadge();
  }

  function injectGeminiSettingsCard() {
    const toolsList = document.querySelector("#dataToolsModalBackdrop .data-tools-list");
    if (!toolsList || document.getElementById("settingsGeminiKeyCard")) return;

    const card = document.createElement("div");
    card.id = "settingsGeminiKeyCard";
    card.className = "aisoi-settings-card";
    card.innerHTML = `
      <div class="aisoi-settings-head">
        <div>
          <strong>🤖 Kết Nối Google Gemini API Key (Search Grounding Trực Tuyến)</strong>
          <p id="settingsGeminiKeyHint">Nhập Gemini API Key để tính năng "⚡ AI Soi Tiệm" tra cứu trực tiếp Google Maps &amp; 3–5 đối thủ cùng Zipcode.</p>
        </div>
        <span id="settingsGeminiKeyBadge" class="aisoi-key-badge is-warn">🟡 Chưa nhập Gemini API Key</span>
      </div>
      <div class="aisoi-settings-row">
        <div class="aisoi-key-input-wrap">
          <input type="password" id="settingsGeminiApiKeyInput" placeholder="Dán Gemini API Key (VD: AIzaSy...)" autocomplete="off" />
          <button type="button" id="btnToggleShowGeminiKey" class="aisoi-eye-btn" title="Hiện / Ẩn API Key">👁️</button>
        </div>
        <button type="button" class="btn btn-primary-save btn-xs" id="btnSaveSettingsGeminiKey">💾 Lưu Gemini Key</button>
        <button type="button" class="btn btn-soft-blue btn-xs" id="btnTestSettingsGeminiKey">🧪 Kiểm tra Key</button>
        <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" class="btn btn-ghost btn-xs">↗ Lấy Key</a>
      </div>
      <div id="settingsGeminiTestMsg" class="aisoi-test-msg" hidden></div>
    `;
    toolsList.prepend(card);

    const inp = document.getElementById("settingsGeminiApiKeyInput");
    const eyeBtn = document.getElementById("btnToggleShowGeminiKey");
    const saveBtn = document.getElementById("btnSaveSettingsGeminiKey");
    const testBtn = document.getElementById("btnTestSettingsGeminiKey");
    const msgEl = document.getElementById("settingsGeminiTestMsg");

    const curKey = getStoredGeminiKey();
    if (curKey && inp) inp.value = curKey;

    if (eyeBtn && inp) {
      eyeBtn.addEventListener("click", () => {
        inp.type = inp.type === "password" ? "text" : "password";
        eyeBtn.textContent = inp.type === "password" ? "👁️" : "🙈";
      });
    }

    if (saveBtn && inp) {
      saveBtn.addEventListener("click", async () => {
        const val = inp.value.trim();
        saveStoredGeminiKey(val);
        if (val) {
          const url = isPhpMode()
            ? "api.php?action=ai_config"
            : (isLocalPsMode() ? "/api/ai-config" : "");
          if (url) {
            try {
              const r = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ provider: "gemini_ultra", apiKey: val })
              });
              if (r.ok) {
                const d = await r.json();
                if (d && d.hasServerKey) {
                  serverHasKey = true;
                  serverMaskedKey = d.maskedKey || "";
                }
              }
            } catch (_) {}
          }
        }
        updateSettingsKeyBadge();
        if (msgEl) {
          msgEl.hidden = false;
          msgEl.className = "aisoi-test-msg is-ok";
          msgEl.textContent = val
            ? "✅ Đã lưu Gemini API Key (đồng bộ cho cả AI Soi Tiệm, AI Support & Audit Reviews)!"
            : "ℹ️ Đã xóa Gemini API Key khỏi trình duyệt.";
        }
        if (ctx && ctx.toast) ctx.toast(val ? "✅ Đã lưu Gemini API Key thành công!" : "ℹ️ Đã xóa Gemini API Key khỏi trình duyệt.");
      });
    }

    if (testBtn && inp) {
      testBtn.addEventListener("click", async () => {
        const testKey = (inp.value || getStoredGeminiKey()).trim();
        if (!testKey && !serverHasKey) {
          if (msgEl) {
            msgEl.hidden = false;
            msgEl.className = "aisoi-test-msg is-err";
            msgEl.textContent = "⚠️ Vui lòng dán Gemini API Key trước khi kiểm tra.";
          }
          return;
        }
        testBtn.disabled = true;
        testBtn.textContent = "⏳ Đang tự dò model & kiểm tra...";
        try {
          let workingModel = "";
          let lastStatus = 0;
          let lastErrDetail = "";

          // Bước 1: Dò danh sách model khả dụng trực tiếp từ Google Gemini API cho đúng Key này (hỗ trợ cả AIza* và AQ.*)
          if (testKey) {
            discoveredModelsCache = { keyHash: "", models: [], at: 0 };
            const candidates = await discoverWorkingGeminiModels(testKey);
            for (const mName of candidates) {
              try {
                const r = await fetch(
                  `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mName)}:generateContent?key=${encodeURIComponent(testKey)}`,
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      contents: [{ role: "user", parts: [{ text: "Reply strictly: OK" }] }],
                      generationConfig: { maxOutputTokens: 16 }
                    })
                  }
                );
                lastStatus = r.status;
                if (r.ok) {
                  workingModel = mName;
                  break;
                }
                try {
                  const errBody = await r.json();
                  if (errBody && errBody.error && errBody.error.message) {
                    lastErrDetail = errBody.error.message;
                  }
                } catch (_) {}
                // Nếu lỗi 401/403 (Key sai/bị khóa quyền) thì dừng sớm không cần thử thêm model khác
                if (r.status === 401 || r.status === 403) break;
              } catch (netErr) {
                lastErrDetail = netErr.message || String(netErr);
              }
            }
          }

          // Bước 2: Fallback kiểm tra qua máy chủ nội bộ (/api/ai-config hoặc api.php?action=ai_config) nếu trình duyệt bị chặn CORS/mạng
          if (!workingModel) {
            const cfgUrl = isPhpMode()
              ? "api.php?action=ai_config"
              : (isLocalPsMode() ? "/api/ai-config" : "");
            if (cfgUrl) {
              try {
                const sr = await fetch(cfgUrl, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ provider: "gemini_ultra", apiKey: testKey, verify: true })
                });
                if (sr.ok) {
                  const sd = await sr.json();
                  if (sd && sd.verified) {
                    workingModel = sd.bestModel || "gemini-3-flash-preview";
                    if (sd.hasServerKey) {
                      serverHasKey = true;
                      serverMaskedKey = sd.maskedKey || serverMaskedKey;
                    }
                  } else if (sd && sd.verifyError && !lastErrDetail) {
                    lastErrDetail = sd.verifyError;
                  }
                }
              } catch (_) {}
            }
          }

          if (msgEl) {
            msgEl.hidden = false;
            if (workingModel) {
              if (testKey) saveStoredGeminiKey(testKey);
              saveBestModel(workingModel);
              updateSettingsKeyBadge();
              // Đồng bộ luôn Key mới lên máy chủ nếu có
              const syncUrl = isPhpMode() ? "api.php?action=ai_config" : (isLocalPsMode() ? "/api/ai-config" : "");
              if (syncUrl && testKey) {
                try {
                  await fetch(syncUrl, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ provider: "gemini_ultra", apiKey: testKey })
                  });
                } catch (_) {}
              }
              msgEl.className = "aisoi-test-msg is-ok";
              msgEl.textContent = `✅ Kết nối Gemini API thành công! (Model: ${workingModel}) — Sẵn sàng bật Search Grounding tra cứu trực tuyến.`;
            } else {
              msgEl.className = "aisoi-test-msg is-err";
              const detailTxt = lastErrDetail ? ` (${String(lastErrDetail).slice(0, 140)})` : "";
              msgEl.textContent = `❌ Không kết nối được Gemini API${lastStatus ? ` (HTTP ${lastStatus})` : ""}${detailTxt} — vui lòng kiểm tra lại Key hoặc Quota.`;
            }
          }
        } catch (err) {
          if (msgEl) {
            msgEl.hidden = false;
            msgEl.className = "aisoi-test-msg is-err";
            msgEl.textContent = `❌ Lỗi mạng khi kiểm tra Key: ${err.message || err}`;
          }
        } finally {
          testBtn.disabled = false;
          testBtn.textContent = "🧪 Kiểm tra Key";
        }
      });
    }

    updateSettingsKeyBadge();
  }

  // ==================== 3. FREE LOOKUP BAR (CÁCH 2) & SIDEBAR / DRAWER TRIGGERS ====================
  function mountFreeLookupBar() {
    const wsCard = document.getElementById("workspaceCard");
    const filterBar = wsCard ? wsCard.querySelector(".filter-toolbar") : null;
    if (!wsCard || document.getElementById("freeCompetitorLookupBar")) return;

    const bar = document.createElement("form");
    bar.id = "freeCompetitorLookupBar";
    bar.className = "aisoi-free-bar";
    bar.autocomplete = "off";
    bar.innerHTML = `
      <div class="aisoi-free-lbl">🔍 <strong>AI Soi Tiệm &amp; Đối Thủ:</strong></div>
      <input type="text" id="freeLookupSalonInput" placeholder="Tên tiệm Nail (VD: Luxury Nail Spa)..." aria-label="Tên tiệm Nail cần soi" />
      <input type="text" id="freeLookupZipInput" maxlength="10" inputmode="numeric" placeholder="Zipcode 5 số (VD: 78738)" aria-label="Zipcode 5 số tại Mỹ" />
      <button type="submit" class="btn btn-primary-save btn-xs" id="btnFreeLookupAnalyze">🔍 Phân tích khu vực</button>
    `;

    if (filterBar) {
      wsCard.insertBefore(bar, filterBar);
    } else {
      wsCard.appendChild(bar);
    }

    const salonInp = document.getElementById("freeLookupSalonInput");
    const zipInp = document.getElementById("freeLookupZipInput");

    // Tự động tách mã ZIP 5 số nếu Sale dán cả cụm "LUXURY NAIL SPA 78738" vào ô Tên tiệm
    if (salonInp && zipInp) {
      const autoSplit = () => {
        const res = splitSalonAndZipFromCombinedInput(salonInp.value, zipInp.value);
        if (res.zipcode && !zipInp.value.trim()) {
          salonInp.value = res.salonName;
          zipInp.value = res.zipcode;
        }
      };
      salonInp.addEventListener("blur", autoSplit);
      salonInp.addEventListener("paste", () => setTimeout(autoSplit, 25));
    }

    bar.addEventListener("submit", (e) => {
      e.preventDefault();
      const parsed = splitSalonAndZipFromCombinedInput(salonInp ? salonInp.value : "", zipInp ? zipInp.value : "");
      if (!parsed.salonName) {
        if (ctx && ctx.toast) ctx.toast("⚠️ Vui lòng nhập Tên tiệm Nail (VD: Luxury Nail Spa) để phân tích khu vực.");
        if (salonInp) salonInp.focus();
        return;
      }
      if (salonInp) salonInp.value = parsed.salonName;
      if (zipInp && parsed.zipcode) zipInp.value = parsed.zipcode;
      openFreeLookup(parsed.salonName, parsed.zipcode, false);
    });
  }

  function mountSidebarAndDrawerButtons() {
    // 1. Nút nhanh ở Left Sidebar
    const audBtn = document.getElementById("btnOpenAuditHeader") || document.getElementById("btnOpenSmsTemplatesHeader");
    if (audBtn && !document.getElementById("btnOpenAiCompetitorSidebar")) {
      const sbBtn = document.createElement("button");
      sbBtn.type = "button";
      sbBtn.id = "btnOpenAiCompetitorSidebar";
      sbBtn.className = "btn btn-soft-blue";
      sbBtn.title = "Mở ngăn trượt AI Đánh Giá Nhanh Tiệm Nail & Đối Thủ Cùng Zipcode";
      sbBtn.innerHTML = `<span class="sb-nav-ico">⚡</span> <span>AI Soi Tiệm</span>`;
      sbBtn.addEventListener("click", () => {
        const activeId = ctx && ctx.getActiveDrawerLeadId ? ctx.getActiveDrawerLeadId() : null;
        if (activeId) openForLead(activeId);
        else openFreeLookup("", "", false);
      });
      audBtn.insertAdjacentElement("afterend", sbBtn);
    }

    // 2. Nút nhanh trong Call Drawer
    const drawerBar = document.querySelector("#callDrawer .drawer-one-touch-bar");
    if (drawerBar && !document.getElementById("btnDrawerAiSoiTiem")) {
      const dBtn = document.createElement("button");
      dBtn.type = "button";
      dBtn.id = "btnDrawerAiSoiTiem";
      dBtn.className = "btn-big-copy aisoi-drawer-btn";
      dBtn.title = "AI tra cứu trực tuyến tiệm này & 3–5 đối thủ cùng Zipcode";
      dBtn.innerHTML = "⚡ AI Soi Tiệm";
      dBtn.addEventListener("click", () => {
        const activeId = ctx && ctx.getActiveDrawerLeadId ? ctx.getActiveDrawerLeadId() : null;
        if (activeId) openForLead(activeId);
        else openFreeLookup("", "", false);
      });
      drawerBar.appendChild(dBtn);
    }
  }

  // ==================== 4. SLIDE-OVER PANEL UI & RENDERER ====================
  function ensureSlideOverDOM() {
    if (document.getElementById("aiCompetitorSlideOver")) return;

    const backdrop = document.createElement("div");
    backdrop.id = "aiCompetitorBackdrop";
    backdrop.className = "aisoi-backdrop";
    backdrop.hidden = true;
    backdrop.addEventListener("click", closeSlideOver);
    document.body.appendChild(backdrop);

    const panel = document.createElement("aside");
    panel.id = "aiCompetitorSlideOver";
    panel.className = "aisoi-slideover";
    panel.setAttribute("aria-hidden", "true");
    panel.innerHTML = `
      <header class="aisoi-header">
        <div class="aisoi-header-top">
          <div class="aisoi-title-group">
            <h2>🔍 AI Đánh Giá Nhanh Tiệm Nail &amp; Đối Thủ Khu Vực</h2>
            <span id="aisoiLeadCtxPill" class="aisoi-lead-pill" hidden></span>
          </div>
          <button type="button" class="drawer-close" id="btnCloseAiCompetitor" title="Đóng ngăn trượt (Esc)">✕</button>
        </div>

        <form id="aisoiPanelSearchForm" class="aisoi-panel-form" autocomplete="off">
          <input type="text" id="aisoiInputSalon" placeholder="Tên tiệm Nail (VD: Luxury Nail Spa)..." />
          <input type="text" id="aisoiInputZip" maxlength="10" inputmode="numeric" placeholder="Zipcode 5 số (VD: 78738)" />
          <button type="submit" class="btn btn-primary-save btn-xs" id="btnAisoiRun">Phân tích khu vực</button>
        </form>
        <div class="aisoi-tier-row">
          <span>🧠 Động cơ AI:</span>
          <select id="aisoiModelTierSelect" title="Chọn động cơ Gemini phân tích">
            <option value="ultra_pro">💎 Gemini Ultra / Pro (Chính xác nhất)</option>
            <option value="flash_fast">⚡ Gemini Flash (Nhanh)</option>
          </select>
          <small>Luôn đối chiếu dữ liệu Web thực tế trước khi phân tích — không bịa số liệu.</small>
        </div>

        <div id="aisoiStatusStrip" class="aisoi-status-strip" hidden>
          <span id="aisoiCacheStatusText"></span>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-soft-blue btn-xs" id="btnAisoiOpenSettings" hidden>⚙️ Nhập Gemini API Key</button>
            <button type="button" class="btn btn-ghost btn-xs" id="btnAisoiForceRefresh">🔄 Phân tích lại</button>
          </div>
        </div>
      </header>

      <div id="aisoiBody" class="aisoi-body">
        <div class="aisoi-empty-box">
          <strong>Nhập Tên tiệm Nail + Zipcode 5 số</strong> để AI tra cứu trực tuyến điểm sao, review, website và so sánh với 3–5 tiệm đối thủ trong cùng khu vực.
        </div>
      </div>

      <footer class="aisoi-footer" id="aisoiFooter" hidden>
        <button type="button" class="btn btn-ghost btn-xs" id="btnAisoiCopyHooks">📋 Copy câu mở lời</button>
        <button type="button" class="btn btn-primary-save" id="btnCopyAuditToCallNote">📌 Chép tóm tắt vào Ghi chú cuộc gọi</button>
      </footer>
    `;
    document.body.appendChild(panel);

    const tierSel = document.getElementById("aisoiModelTierSelect");
    if (tierSel) {
      tierSel.value = getModelTier();
      tierSel.addEventListener("change", () => {
        try { localStorage.setItem(LS_MODEL_TIER, tierSel.value); } catch (_) {}
        if (ctx && ctx.toast) ctx.toast(tierSel.value === "ultra_pro" ? "💎 Đã chọn Gemini Ultra / Pro — bấm 🔄 Phân tích lại để áp dụng." : "⚡ Đã chọn Gemini Flash (Nhanh).");
      });
    }

    document.getElementById("btnCloseAiCompetitor").addEventListener("click", closeSlideOver);
    document.getElementById("btnAisoiOpenSettings").addEventListener("click", () => {
      closeSlideOver();
      const cfgBtn = document.getElementById("btnOpenDataTools");
      if (cfgBtn) cfgBtn.click();
      setTimeout(() => {
        const kInp = document.getElementById("settingsGeminiApiKeyInput");
        if (kInp) kInp.focus();
      }, 150);
    });

    document.getElementById("btnAisoiForceRefresh").addEventListener("click", () => {
      const s = (document.getElementById("aisoiInputSalon").value || "").trim();
      const z = (document.getElementById("aisoiInputZip").value || "").replace(/\D/g, "").slice(0, 5);
      if (!s) {
        document.getElementById("aisoiInputSalon").focus();
        return;
      }
      runAnalysis(s, z, true);
    });

    document.getElementById("aisoiPanelSearchForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const rawS = document.getElementById("aisoiInputSalon").value;
      const rawZ = document.getElementById("aisoiInputZip").value;
      const parsed = splitSalonAndZipFromCombinedInput(rawS, rawZ);
      if (!parsed.salonName) {
        if (ctx && ctx.toast) ctx.toast("⚠️ Vui lòng nhập Tên tiệm Nail cần phân tích.");
        document.getElementById("aisoiInputSalon").focus();
        return;
      }
      document.getElementById("aisoiInputSalon").value = parsed.salonName;
      if (parsed.zipcode) document.getElementById("aisoiInputZip").value = parsed.zipcode;
      runAnalysis(parsed.salonName, parsed.zipcode, false);
    });

    document.getElementById("btnAisoiCopyHooks").addEventListener("click", (e) => {
      if (!currentAudit || !Array.isArray(currentAudit.cold_call_hook)) return;
      const txt = currentAudit.cold_call_hook.map((h, i) => `Câu ${i + 1}: ${h}`).join("\n");
      if (ctx && ctx.copyText) ctx.copyText(txt, e.currentTarget);
      if (ctx && ctx.toast) ctx.toast("📋 Đã copy 2 câu mở lời Cold Call!");
    });

    document.getElementById("btnCopyAuditToCallNote").addEventListener("click", saveSummaryToCallNote);

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && panel.classList.contains("is-open")) {
        closeSlideOver();
      }
    });
  }

  function showSlideOver() {
    ensureSlideOverDOM();
    document.getElementById("aiCompetitorBackdrop").hidden = false;
    const panel = document.getElementById("aiCompetitorSlideOver");
    panel.classList.add("is-open");
    panel.setAttribute("aria-hidden", "false");
  }

  function closeSlideOver() {
    const bd = document.getElementById("aiCompetitorBackdrop");
    const panel = document.getElementById("aiCompetitorSlideOver");
    if (bd) bd.hidden = true;
    if (panel) {
      panel.classList.remove("is-open");
      panel.setAttribute("aria-hidden", "true");
    }
  }

  function updateLeadPillUI() {
    const pill = document.getElementById("aisoiLeadCtxPill");
    if (!pill) return;
    const lead = activeLeadId && ctx && ctx.getLeadById ? ctx.getLeadById(activeLeadId) : null;
    if (lead) {
      pill.hidden = false;
      pill.textContent = `💅 Gắn Lead: ${lead.salonName || lead._formattedPhone || lead.phone}`;
    } else {
      pill.hidden = true;
      pill.textContent = "";
    }
  }

  function renderLoadingState(salonName, zipcode) {
    const body = document.getElementById("aisoiBody");
    const footer = document.getElementById("aisoiFooter");
    const strip = document.getElementById("aisoiStatusStrip");
    if (footer) footer.hidden = true;
    if (strip) strip.hidden = true;
    if (!body) return;
    body.innerHTML = `
      <div class="aisoi-loading-box">
        <div class="zip-skel-spinner"></div>
        <strong>🔎 Đang quét dữ liệu Web thực tế & phân tích "${esc(salonName)}"${zipcode ? ` (ZIP ${esc(zipcode)})` : ""}...</strong>
        <span>Bước 1: Đối chiếu Google / Birdeye / Yelp / Chamber → Bước 2: ${getModelTier() === "ultra_pro" ? "Gemini Ultra / Pro" : "Gemini Flash"} phân tích tiệm & 3–5 đối thủ thật (10–25 giây).</span>
      </div>
    `;
  }

  function renderAuditResult(audit, cachedAtIso, sourceMode) {
    currentAudit = audit;
    currentCachedAt = cachedAtIso || new Date().toISOString();
    currentSourceMode = sourceMode || "live";

    const body = document.getElementById("aisoiBody");
    const footer = document.getElementById("aisoiFooter");
    const strip = document.getElementById("aisoiStatusStrip");
    const statusText = document.getElementById("aisoiCacheStatusText");
    const cfgBtn = document.getElementById("btnAisoiOpenSettings");

    if (strip && statusText) {
      strip.hidden = false;
      const cacheLabel = sourceMode === "lead_cache"
        ? `💾 Đã lưu đệm trên hồ sơ Lead (${fmtDateShort(currentCachedAt)}) • 0 tốn Quota`
        : (sourceMode === "local_cache"
          ? `💾 Đã lưu đệm trình duyệt (${fmtDateShort(currentCachedAt)}) • 0 tốn Quota`
          : `✨ Vừa tra cứu lúc ${fmtDateShort(currentCachedAt)} • ${audit._engine || "Gemini AI"}`);
      statusText.textContent = cacheLabel;
    }
    if (cfgBtn) cfgBtn.hidden = !audit._isFallback;
    if (footer) footer.hidden = false;
    if (!body) return;

    const ts = audit.target_salon || {};
    const comps = Array.isArray(audit.competitors) ? audit.competitors : [];
    const strengths = Array.isArray(audit.strengths) ? audit.strengths : [];
    const weaknesses = Array.isArray(audit.weaknesses) ? audit.weaknesses : [];
    const recShort = (audit.recommendations && audit.recommendations.short_term_visibility) || [];
    const recOps = (audit.recommendations && audit.recommendations.operations_retention) || [];
    const hooks = Array.isArray(audit.cold_call_hook) ? audit.cold_call_hook : [];
    const sources = Array.isArray(audit.grounding_sources) ? audit.grounding_sources : [];

    // Dựng bảng so sánh: gộp Tiệm mục tiêu (tô nổi bật) + 3-5 Đối thủ cùng Zipcode
    const targetRevNum = Number(ts.review_count) || 0;
    const compareRows = [
      {
        isTarget: true,
        name: ts.name || "Tiệm đang soi",
        rating: Number(ts.rating) || 0,
        review_count: targetRevNum,
        gap_note: ts.website_status || "Tiệm mục tiêu"
      },
      ...comps
    ];

    const ratingHtml = ts.rating > 0
      ? `<span class="aisoi-star-pill">★ ${Number(ts.rating).toFixed(1)}</span>`
      : `<span class="aisoi-star-pill is-na">★ Chưa rõ</span>`;
    const revHtml = ts.review_count > 0
      ? `<span class="aisoi-meta-pill">💬 ${Number(ts.review_count).toLocaleString("en-US")} reviews</span>`
      : `<span class="aisoi-meta-pill">💬 Chưa rõ số review</span>`;
    const webHtml = ts.has_website && ts.website_url
      ? `<a href="${esc(ts.website_url)}" target="_blank" rel="noopener" class="aisoi-meta-pill is-web">🌐 ${esc(ts.website_url.replace(/^https?:\/\//i, "").slice(0, 32))}</a>`
      : `<span class="aisoi-meta-pill ${ts.has_website ? "is-web" : "is-warn"}">🌐 ${esc(ts.website_status || "Chưa có website")}</span>`;

    body.innerHTML = `
      ${audit._isFallback ? `
        <div class="aisoi-nokey-banner">
          <strong>⚠️ Chưa lấy được dữ liệu thực tế — đây là khung ước lượng, KHÔNG phải số liệu thật!</strong>
          <span>Kiểm tra Gemini API Key trong <em>"⚙️ Cài đặt"</em> hoặc kết nối máy chủ (Hostinger / server cục bộ) rồi bấm <em>"🔄 Phân tích lại"</em>.</span>
        </div>
      ` : ""}
      ${audit._unverified ? `
        <div class="aisoi-nokey-banner">
          <strong>⚠️ Chưa đối chiếu được nguồn Web — hãy kiểm tra lại số liệu trên Google Maps trước khi nói với khách.</strong>
        </div>
      ` : ""}

      <!-- KHỐI 1: THÔNG TIN & REVIEW TIỆM MỤC TIÊU -->
      <section class="aisoi-block aisoi-target-card">
        <div class="aisoi-target-top">
          <div>
            <div class="aisoi-target-eyebrow">🎯 HỒ SƠ TIỆM MỤC TIÊU ${ts.zipcode ? `• ZIP ${esc(ts.zipcode)}` : ""}</div>
            <h3>${esc(ts.name || "Tiệm Nail")}</h3>
            <div class="aisoi-target-sub">
              ${ts.address ? `<span>📍 ${esc(ts.address)}</span>` : (ts.city_state ? `<span>📍 ${esc(ts.city_state)}</span>` : "")}
              ${ts.phone ? `<span>📞 ${esc(ts.phone)}</span>` : ""}
            </div>
          </div>
          <div class="aisoi-target-badges">
            ${ratingHtml}
            ${revHtml}
            ${webHtml}
          </div>
        </div>
        ${ts.data_source_note ? `<div class="aisoi-source-note">📊 Nguồn đối chiếu: ${esc(ts.data_source_note)}</div>` : ""}
        <div class="aisoi-review-split">
          <div class="aisoi-rev-box is-praise">
            <strong>💚 Điểm khách khen (Reviews)</strong>
            <p>${esc(ts.praise_summary)}</p>
          </div>
          <div class="aisoi-rev-box is-complaint">
            <strong>💬 Điểm khách phàn nàn (Reviews)</strong>
            <p>${esc(ts.complaint_summary)}</p>
          </div>
        </div>
      </section>

      <!-- KHỐI 2: BẢNG SO SÁNH ĐỐI THỦ CÙNG ZIPCODE (TÔ NỔI BẬT DÒNG TIỆM MỤC TIÊU) -->
      <section class="aisoi-block">
        <div class="aisoi-block-title">🏆 Bảng So Sánh Đối Thủ Cùng Zipcode ${ts.zipcode ? `(${esc(ts.zipcode)})` : ""}</div>
        <div class="aisoi-table-wrap">
          <table class="comp-compare-table">
            <thead>
              <tr>
                <th>Tiệm Nail Khu Vực</th>
                <th style="width:76px;text-align:center;">Sao</th>
                <th style="width:88px;text-align:right;">Reviews</th>
                <th>Chênh Lệch / Nhận Định</th>
              </tr>
            </thead>
            <tbody>
              ${compareRows.map((row) => {
                if (row.isTarget) {
                  return `<tr class="comp-target-highlight">
                    <td><strong>${esc(row.name)}</strong><br /><span class="comp-target-tag">🎯 Tiệm đang soi</span></td>
                    <td style="text-align:center;"><strong>${row.rating > 0 ? row.rating.toFixed(1) + "★" : "—"}</strong></td>
                    <td style="text-align:right;"><strong>${row.review_count > 0 ? row.review_count.toLocaleString("en-US") : "—"}</strong></td>
                    <td>${esc(row.gap_note)}</td>
                  </tr>`;
                }
                let diffHtml = "";
                if (row.review_count > 0 && targetRevNum > 0) {
                  const diff = row.review_count - targetRevNum;
                  diffHtml = diff > 0
                    ? `<span class="comp-diff-neg">Hơn +${diff} reviews</span>`
                    : (diff < 0 ? `<span class="comp-diff-pos">Kém ${Math.abs(diff)} reviews</span>` : `<span class="comp-diff-eq">Ngang bằng</span>`);
                }
                return `<tr>
                  <td>${esc(row.name)}</td>
                  <td style="text-align:center;">${row.rating > 0 ? row.rating.toFixed(1) + "★" : "—"}</td>
                  <td style="text-align:right;">${row.review_count > 0 ? row.review_count.toLocaleString("en-US") : "—"}</td>
                  <td>${diffHtml ? `${diffHtml} • ` : ""}${esc(row.gap_note)}</td>
                </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
      </section>

      <!-- KHỐI 3: THẺ XANH (ĐIỂM MẠNH) / THẺ CAM (ĐIỂM YẾU) -->
      <div class="aisoi-swot-grid">
        <section class="aisoi-card-strengths">
          <h4>🟢 Điểm Mạnh Hiện Tại (${strengths.length})</h4>
          <ul>
            ${strengths.length ? strengths.map((s) => `<li>${esc(s)}</li>`).join("") : "<li>Chưa có dữ liệu điểm mạnh cụ thể.</li>"}
          </ul>
        </section>
        <section class="aisoi-card-weaknesses">
          <h4>🟠 Điểm Yếu &amp; Lỗ Hổng Mất Khách (${weaknesses.length})</h4>
          <ul>
            ${weaknesses.length ? weaknesses.map((w) => `<li>${esc(w)}</li>`).join("") : "<li>Chưa ghi nhận lỗ hổng lớn.</li>"}
          </ul>
        </section>
      </div>

      <!-- KHỐI 4: ĐỀ XUẤT CẢI THIỆN 2 NHÓM -->
      <section class="aisoi-block">
        <div class="aisoi-block-title">🛠️ Đề Xuất Cải Thiện (2 Nhóm Trọng Tâm)</div>
        <div class="aisoi-rec-grid">
          <div class="aisoi-rec-box">
            <strong>🚀 Ngắn hạn: Hiển thị, Review &amp; Website</strong>
            <ul>
              ${recShort.length ? recShort.map((r) => `<li>${esc(r)}</li>`).join("") : "<li>Tối ưu Google Maps & đẩy đều review 5★.</li>"}
            </ul>
          </div>
          <div class="aisoi-rec-box is-ops">
            <strong>⚙️ Vận hành: POS &amp; SMS Giữ Khách</strong>
            <ul>
              ${recOps.length ? recOps.map((r) => `<li>${esc(r)}</li>`).join("") : "<li>Triển khai hệ thống check-in POS & SMS chăm sóc khách cũ.</li>"}
            </ul>
          </div>
        </div>
      </section>

      <!-- KHỐI 5: 2 CÂU MỞ LỜI COLD CALL SÁT SỐ LIỆU -->
      <section class="aisoi-hook-card">
        <div class="aisoi-hook-head">
          <strong>🗣️ 2 Câu Mở Lời Cold Call Gợi Ý (Sát Số Liệu Thực Tế)</strong>
          <button type="button" class="btn btn-soft-emerald btn-xs" id="btnInlineCopyHooks">📋 Copy nhanh</button>
        </div>
        <div class="aisoi-hooks-list">
          ${hooks.map((h, i) => `
            <div class="aisoi-hook-item">
              <span class="aisoi-hook-num">Câu ${i + 1}</span>
              <p>${esc(h)}</p>
            </div>
          `).join("")}
        </div>
      </section>

      ${sources.length > 0 ? `
        <div class="aisoi-sources-strip">
          <span>🌐 Nguồn Google Search:</span>
          ${sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>`).join(" • ")}
        </div>
      ` : ""}
    `;

    const inlineCopyBtn = document.getElementById("btnInlineCopyHooks");
    if (inlineCopyBtn) {
      inlineCopyBtn.addEventListener("click", () => {
        const txt = hooks.map((h, i) => `Câu ${i + 1}: ${h}`).join("\n");
        if (ctx && ctx.copyText) ctx.copyText(txt, inlineCopyBtn);
        if (ctx && ctx.toast) ctx.toast("📋 Đã copy 2 câu mở lời Cold Call!");
      });
    }
  }

  // ==================== 5. ACTIONS: RUN, CACHE, COPY SUMMARY TO CALL NOTE ====================
  // Bản cache cũ (trước khi có cơ chế đối chiếu Web) có thể chứa số liệu AI tự đoán -> bỏ qua & phân tích lại
  function isVerifiedAudit(a) {
    if (!a || typeof a !== "object" || a._isFallback || a._unverified) return false;
    return a._groundMode === "google_search_native" || a._groundMode === "live_web_verified";
  }

  async function runAnalysis(salonName, zipcode, forceRefresh) {
    const mySeq = ++reqSeq;
    const cleanSalon = String(salonName || "").trim();
    const cleanZip = String(zipcode || "").replace(/\D/g, "").slice(0, 5);
    if (!cleanSalon) return;

    const lead = activeLeadId && ctx && ctx.getLeadById ? ctx.getLeadById(activeLeadId) : null;
    const leadGeo = lead ? extractLeadSalonAndZip(lead) : { cityState: "" };

    // Kiểm tra cache trước khi gọi API để tiết kiệm Quota tuyệt đối (chỉ dùng cache đã được đối chiếu dữ liệu thực tế)
    if (!forceRefresh) {
      if (lead && isVerifiedAudit(lead.aiSalonCompetitorAudit) && normalizeCacheKey(lead.aiSalonCompetitorAudit.target_salon && lead.aiSalonCompetitorAudit.target_salon.name, lead.aiSalonCompetitorAudit.target_salon && lead.aiSalonCompetitorAudit.target_salon.zipcode) === normalizeCacheKey(cleanSalon, cleanZip)) {
        renderAuditResult(lead.aiSalonCompetitorAudit, lead.aiAuditCachedAt || "", "lead_cache");
        return;
      }
      const localHit = findLocalCacheEntry(cleanSalon, cleanZip);
      if (localHit && isVerifiedAudit(localHit.audit)) {
        renderAuditResult(localHit.audit, localHit.cachedAt, "local_cache");
        // Đồng bộ cache vào hồ sơ Lead nếu đang gắn Lead chưa có cache
        if (lead && !isVerifiedAudit(lead.aiSalonCompetitorAudit) && ctx && ctx.persistLead) {
          lead.aiSalonCompetitorAudit = localHit.audit;
          lead.aiAuditCachedAt = localHit.cachedAt;
          if (!lead.salonName) lead.salonName = cleanSalon;
          if (cleanZip && !lead.zipCode) lead.zipCode = cleanZip;
          await ctx.persistLead(lead);
        }
        return;
      }
    }

    renderLoadingState(cleanSalon, cleanZip);

    let cityState = leadGeo.cityState || "";
    if (!cityState && cleanZip.length === 5) {
      cityState = await lookupCityStateByZip(cleanZip);
    }

    const result = await runGeminiSearchGroundingAudit(cleanSalon, cleanZip, cityState);
    if (mySeq !== reqSeq) return;

    const cachedAtIso = new Date().toISOString();
    // Chỉ cache bền vững khi là kết quả đã đối chiếu dữ liệu thực tế (tránh lưu số liệu ước lượng)
    if (isVerifiedAudit(result)) {
      writeLocalCacheEntry(cleanSalon, cleanZip, result, cachedAtIso);
    }

    if (lead && ctx && ctx.persistLead && isVerifiedAudit(result)) {
      lead.aiSalonCompetitorAudit = result;
      lead.aiAuditCachedAt = cachedAtIso;
      if (!lead.salonName) lead.salonName = result.target_salon.name || cleanSalon;
      if (cleanZip && !lead.zipCode) lead.zipCode = cleanZip;
      lead.updatedAt = cachedAtIso;
      await ctx.persistLead(lead);
    }

    renderAuditResult(result, cachedAtIso, "live");
    if (ctx && ctx.toast) {
      ctx.toast(result._isFallback
        ? "⚠️ Chưa lấy được dữ liệu thực tế — đang hiển thị khung ước lượng."
        : `✅ Đã phân tích xong "${result.target_salon.name}" & đối thủ cùng khu vực!`
      );
    }
  }

  function buildConciseSummaryForNote(audit) {
    if (!audit) return "";
    const ts = audit.target_salon || {};
    const comps = Array.isArray(audit.competitors) ? audit.competitors : [];
    const topComp = comps.reduce((best, cur) => ((Number(cur.review_count) || 0) > (Number(best && best.review_count) || 0) ? cur : best), null);
    const wkTop = (audit.weaknesses || []).slice(0, 2).join("; ");
    const recTop = ((audit.recommendations && audit.recommendations.short_term_visibility) || [])[0] || "";
    const hook1 = (audit.cold_call_hook || [])[0] || "";

    const lines = [
      `📌 [AI Soi Tiệm & Đối Thủ — ${fmtDateShort(currentCachedAt)}] ${ts.name || ""}${ts.zipcode ? ` (ZIP ${ts.zipcode})` : ""}`,
      `• Tiệm: ${ts.rating > 0 ? ts.rating.toFixed(1) + "★" : "Chưa rõ ★"} | ${ts.review_count > 0 ? ts.review_count + " reviews" : "Chưa rõ review"} | Web: ${ts.website_status || "—"}`
    ];
    if (topComp) {
      lines.push(`• Đối thủ mạnh nhất: ${topComp.name} (${topComp.rating > 0 ? topComp.rating.toFixed(1) + "★" : "—"}, ${topComp.review_count || 0} reviews)`);
    }
    if (wkTop) lines.push(`• Lỗ hổng chính: ${wkTop}`);
    if (recTop) lines.push(`• Đề xuất ngắn hạn: ${recTop}`);
    if (hook1) lines.push(`• Câu mở lời gợi ý: ${hook1}`);
    return lines.join("\n");
  }

  async function saveSummaryToCallNote(e) {
    if (!currentAudit) return;
    const summaryText = buildConciseSummaryForNote(currentAudit);
    if (ctx && ctx.copyText) ctx.copyText(summaryText, e && e.currentTarget);

    // Chèn trực tiếp vào ô Ghi chú cuộc gọi nếu Call Drawer đang mở
    const drawerNoteEl = document.getElementById("drawerNoteInput");
    const callDrawer = document.getElementById("callDrawer");
    const isDrawerOpen = callDrawer && callDrawer.getAttribute("aria-hidden") === "false";
    if (drawerNoteEl && isDrawerOpen) {
      const cur = drawerNoteEl.value.trim();
      drawerNoteEl.value = cur ? `${cur}\n\n${summaryText}` : summaryText;
    }

    const lead = activeLeadId && ctx && ctx.getLeadById ? ctx.getLeadById(activeLeadId) : null;
    if (lead && ctx && ctx.persistLead) {
      const nowIso = new Date().toISOString();
      const repName = (window.NailCRMDB && window.NailCRMDB.getRepName) ? window.NailCRMDB.getRepName() : "Leon";
      if (!Array.isArray(lead.callLogs)) lead.callLogs = [];
      lead.callLogs.unshift({
        id: `log_aisoi_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        at: nowIso,
        by: repName,
        note: summaryText,
        tags: Array.isArray(lead.tags) ? [...lead.tags] : [],
        stageTo: lead.status,
        isSystemOnly: true
      });
      lead.updatedAt = nowIso;
      lead.updatedBy = repName;
      await ctx.persistLead(lead);
      if (ctx && ctx.toast) ctx.toast("📌 Đã lưu tóm tắt AI vào Ghi chú cuộc gọi & copy vào Clipboard!");
      return;
    }

    if (ctx && ctx.toast) {
      ctx.toast(isDrawerOpen
        ? "📌 Đã chèn tóm tắt AI vào ô Ghi chú cuộc gọi & copy Clipboard!"
        : "📋 Đã copy tóm tắt AI — mở khách bất kỳ để dán vào Ghi chú!"
      );
    }
  }

  function openForLead(leadId, opts) {
    ensureSlideOverDOM();
    const forceRefresh = Boolean(opts && opts.forceRefresh);
    const lead = leadId && ctx && ctx.getLeadById ? ctx.getLeadById(leadId) : null;
    activeLeadId = lead ? lead.id : null;
    updateLeadPillUI();

    const ext = extractLeadSalonAndZip(lead);
    const sInp = document.getElementById("aisoiInputSalon");
    const zInp = document.getElementById("aisoiInputZip");
    sInp.value = ext.salonName || "";
    zInp.value = ext.zipcode || "";

    showSlideOver();

    // 1. Nếu đã có Cache đã đối chiếu dữ liệu thực tế trong hồ sơ Lead & không ép làm mới -> mở 0ms tức thì!
    if (lead && isVerifiedAudit(lead.aiSalonCompetitorAudit) && !forceRefresh) {
      const cTs = lead.aiSalonCompetitorAudit.target_salon || {};
      if (!sInp.value && cTs.name) sInp.value = cTs.name;
      if (!zInp.value && cTs.zipcode) zInp.value = cTs.zipcode;
      renderAuditResult(lead.aiSalonCompetitorAudit, lead.aiAuditCachedAt || "", "lead_cache");
      return;
    }

    // 2. Nếu có đủ Tên tiệm (và Zipcode hoặc khu vực bang) -> chạy phân tích ngay không cần gõ lại!
    if (ext.salonName && (ext.zipcode || ext.cityState)) {
      runAnalysis(ext.salonName, ext.zipcode, forceRefresh);
      return;
    }

    // 3. Lead chưa nhập tên tiệm -> nhắc nhẹ & focus ô Tên tiệm
    document.getElementById("aisoiStatusStrip").hidden = true;
    document.getElementById("aisoiFooter").hidden = true;
    document.getElementById("aisoiBody").innerHTML = `
      <div class="aisoi-empty-box">
        <strong>💅 Lead này chưa có Tên tiệm Nail trong hồ sơ!</strong>
        <p style="margin:6px 0 0;color:#475569;">Hỏi nhanh tên tiệm + Zipcode 5 số của khách (khu vực gợi ý: <strong>${esc(ext.cityState || "Mỹ")}</strong>), nhập vào 2 ô phía trên rồi bấm <strong>"Phân tích khu vực"</strong> — hệ thống sẽ tự lưu tên tiệm, ZIP và bản đánh giá AI vào hồ sơ khách này.</p>
      </div>
    `;
    setTimeout(() => sInp.focus(), 100);
  }

  function openFreeLookup(salonName, zipcode, forceRefresh) {
    ensureSlideOverDOM();
    activeLeadId = null;
    updateLeadPillUI();

    const parsed = splitSalonAndZipFromCombinedInput(salonName, zipcode);
    const sInp = document.getElementById("aisoiInputSalon");
    const zInp = document.getElementById("aisoiInputZip");
    sInp.value = parsed.salonName || "";
    zInp.value = parsed.zipcode || "";

    showSlideOver();

    if (parsed.salonName) {
      runAnalysis(parsed.salonName, parsed.zipcode, Boolean(forceRefresh));
    } else {
      document.getElementById("aisoiStatusStrip").hidden = true;
      document.getElementById("aisoiFooter").hidden = true;
      document.getElementById("aisoiBody").innerHTML = `
        <div class="aisoi-empty-box">
          <strong>🔍 Tra cứu nhanh bất kỳ tiệm Nail nào tại Mỹ</strong>
          <p style="margin:6px 0 0;color:#475569;">Nhập <strong>Tên tiệm Nail</strong> + <strong>Zipcode 5 số</strong> (VD: <code>Luxury Nail Spa</code> + <code>78738</code>) vào thanh trên và bấm <strong>"Phân tích khu vực"</strong>.</p>
        </div>
      `;
      setTimeout(() => sInp.focus(), 100);
    }
  }

  function init(options) {
    ctx = options || {};
    injectGeminiSettingsCard();
    mountFreeLookupBar();
    mountSidebarAndDrawerButtons();
    ensureSlideOverDOM();
    checkServerAiConfig();
  }

  window.SimpleCRMAiCompetitorAudit = {
    init,
    openForLead,
    openFreeLookup,
    closeSlideOver,
    getStoredGeminiKey,
    extractLeadSalonAndZip
  };
})();
