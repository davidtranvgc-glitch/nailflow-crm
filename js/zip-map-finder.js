// ==========================================================================
// Simple CRM Cold Call — 📍 Tìm Theo ZIP (Free Map) & 5-Second Quick Capture
// - 100% Miễn phí (0đ), KHÔNG dùng API trả phí, KHÔNG cần Google Cloud API Key
// - API mở Zippopotam.us (https://api.zippopotam.us/us/{zipcode}) + Fallback nội bộ
// - Split-View: Trái 35% (Đối chiếu kho 7.445+ số & Lưu nhanh 5s) | Phải 65% (Google Maps Embed)
// ==========================================================================
(function () {
  "use strict";

  const LS_RECENT_ZIPS = "simplecrm_recent_zips_v1";
  const LS_LAST_ACTIVE_ZIP = "simplecrm_last_active_zip_v1";

  // Bảng ánh xạ Tiểu bang Mỹ -> Múi giờ IANA chuẩn xác để tính giờ địa phương theo ZIP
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

  const STAGE_META = {
    raw: { label: "Kho Data Mới", icon: "🧊", cls: "st-raw" },
    callback: { label: "Gọi Lại Sau", icon: "⏰", cls: "st-callback" },
    low: { label: "Ít Tiềm Năng", icon: "🌱", cls: "st-low" },
    warm: { label: "Tiềm Năng Vừa", icon: "💌", cls: "st-warm" },
    hot: { label: "Rất Tiềm Năng", icon: "🔥", cls: "st-hot" },
    won: { label: "Closed Won", icon: "🎉", cls: "st-won" },
    lost: { label: "Lưu Trữ / DNC", icon: "🗂️", cls: "st-lost" }
  };

  let bridge = null;
  let zipCache = {};
  let currentZipInfo = null; // { zip, city, stateName, stateAbbr, ianaTz }
  let crmTextFilter = "";
  let clockTimer = null;
  let mapSkeletonTimer = null;
  let lastHighlightedLeadId = "";

  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeText(str) {
    if (!str) return "";
    return String(str)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase()
      .trim();
  }

  // Suy luận nhanh Tiểu bang từ 3 chữ số đầu của mã ZIP Mỹ (dùng làm Fallback offline nếu mạng chậm)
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

  function loadRecentZips() {
    try {
      const raw = localStorage.getItem(LS_RECENT_ZIPS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed
            .filter((item) => item && /^\d{5}$/.test(String(item.zip || "")))
            .slice(0, 5);
        }
      }
    } catch (_) {}
    return [];
  }

  function saveRecentZipEntry(entry) {
    if (!entry || !/^\d{5}$/.test(entry.zip)) return;
    const prev = loadRecentZips().filter((x) => x.zip !== entry.zip);
    const next = [
      {
        zip: entry.zip,
        city: entry.city || "",
        stateAbbr: entry.stateAbbr || ""
      },
      ...prev
    ].slice(0, 5);
    try {
      localStorage.setItem(LS_RECENT_ZIPS, JSON.stringify(next));
      localStorage.setItem(LS_LAST_ACTIVE_ZIP, entry.zip);
    } catch (_) {}
    renderRecentZipsBar();
  }

  // Tính giờ địa phương hiện tại của tiểu bang & kiểm tra khung mở cửa 9:00 AM - 7:30 PM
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

      // Khung giờ mở cửa thông thường của tiệm Nail: 9:00 AM (540p) - 7:30 PM (1170p)
      const isWithinOpenHours = totalMins >= 540 && totalMins <= 1170;
      return {
        ianaTz,
        timeText,
        isWithinOpenHours
      };
    } catch (_) {
      return { ianaTz, timeText: "--:--", isWithinOpenHours: true };
    }
  }

  function doesLeadBelongToZip(lead, zip5) {
    if (!lead || !zip5) return false;
    if (String(lead.zipCode || "").trim() === zip5) return true;
    const re = new RegExp(`\\b${zip5}\\b`);
    if (lead.address && re.test(String(lead.address))) return true;
    if (lead.region && re.test(String(lead.region))) return true;
    if (Array.isArray(lead.callLogs) && lead.callLogs.length > 0) {
      for (let i = 0; i < Math.min(3, lead.callLogs.length); i++) {
        if (lead.callLogs[i] && lead.callLogs[i].note && re.test(String(lead.callLogs[i].note))) {
          return true;
        }
      }
    }
    return false;
  }

  function getLeadsMatchingZip(zip5) {
    const all = (bridge && bridge.getAllLeads ? bridge.getAllLeads() : []) || [];
    if (!zip5 || !/^\d{5}$/.test(zip5)) return { inZip: [], wonInZip: [] };
    const inZip = [];
    const wonInZip = [];
    for (let i = 0; i < all.length; i++) {
      const l = all[i];
      if (doesLeadBelongToZip(l, zip5)) {
        inZip.push(l);
        if (l.status === "won") wonInZip.push(l);
      }
    }
    // Ưu tiên xếp Closed Won & Hot/Warm lên đầu, sau đó tới tiệm vừa thêm mới nhất
    const weight = { won: 6, hot: 5, warm: 4, callback: 3, low: 2, raw: 1, lost: 0 };
    inZip.sort((a, b) => {
      if (a.id === lastHighlightedLeadId) return -1;
      if (b.id === lastHighlightedLeadId) return 1;
      const wDiff = (weight[b.status] || 0) - (weight[a.status] || 0);
      if (wDiff !== 0) return wDiff;
      return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
    });
    return { inZip, wonInZip };
  }

  // Tra cứu API mở miễn phí https://api.zippopotam.us/us/{zipcode}
  async function fetchZippopotamInfo(zip5) {
    if (zipCache[zip5]) return zipCache[zip5];
    try {
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 6500) : null;
      const res = await fetch(`https://api.zippopotam.us/us/${encodeURIComponent(zip5)}`, {
        signal: ctrl ? ctrl.signal : undefined
      });
      if (timer) clearTimeout(timer);

      if (res.status === 404) {
        return { ok: false, notFound: true, zip: zip5 };
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      const place = data && Array.isArray(data.places) && data.places[0] ? data.places[0] : null;
      if (!place) {
        return { ok: false, notFound: true, zip: zip5 };
      }
      const stateAbbr = String(place["state abbreviation"] || "").trim().toUpperCase() || inferUsStateFromZipPrefix(zip5);
      const info = {
        ok: true,
        zip: zip5,
        city: String(place["place name"] || "").trim(),
        stateName: String(place["state"] || STATE_FULL_NAMES[stateAbbr] || stateAbbr).trim(),
        stateAbbr,
        lat: String(place["latitude"] || ""),
        lng: String(place["longitude"] || ""),
        fromApi: true
      };
      zipCache[zip5] = info;
      return info;
    } catch (_) {
      // Fallback ngoại tuyến thông minh để Bản đồ Google Maps & Giờ Mỹ vẫn hoạt động 100% không gián đoạn
      const fallbackAbbr = inferUsStateFromZipPrefix(zip5);
      return {
        ok: true,
        zip: zip5,
        city: `ZIP ${zip5}`,
        stateName: STATE_FULL_NAMES[fallbackAbbr] || fallbackAbbr,
        stateAbbr: fallbackAbbr,
        fromApi: false
      };
    }
  }

  function renderRecentZipsBar() {
    const wrap = document.getElementById("zipRecentChipsWrap");
    if (!wrap) return;
    const recents = loadRecentZips();
    if (recents.length === 0) {
      const starterZips = [
        { zip: "92683", city: "Westminster", stateAbbr: "CA" },
        { zip: "77072", city: "Houston", stateAbbr: "TX" },
        { zip: "30093", city: "Norcross", stateAbbr: "GA" },
        { zip: "28277", city: "Charlotte", stateAbbr: "NC" },
        { zip: "32803", city: "Orlando", stateAbbr: "FL" }
      ];
      wrap.innerHTML = `
        <span class="zip-recent-lbl">⚡ Gợi ý ZIP đông tiệm Nail:</span>
        ${starterZips.map((z) => `
          <button type="button" class="zip-recent-chip ${currentZipInfo && currentZipInfo.zip === z.zip ? "active" : ""}" data-quick-zip="${esc(z.zip)}" title="Tìm nhanh tiệm Nail tại ${esc(z.city)}, ${esc(z.stateAbbr)}">
            📍 <strong>${esc(z.zip)}</strong> <span>${esc(z.city)}, ${esc(z.stateAbbr)}</span>
          </button>
        `).join("")}
      `;
      return;
    }

    wrap.innerHTML = `
      <span class="zip-recent-lbl">🕒 ZIP tìm gần nhất:</span>
      ${recents.map((z) => {
        const sub = [z.city, z.stateAbbr].filter(Boolean).join(", ");
        return `
          <button type="button" class="zip-recent-chip ${currentZipInfo && currentZipInfo.zip === z.zip ? "active" : ""}" data-quick-zip="${esc(z.zip)}" title="Bấm để mở lại bản đồ ZIP ${esc(z.zip)}${sub ? " (" + esc(sub) + ")" : ""}">
            📍 <strong>${esc(z.zip)}</strong>${sub ? ` <span>${esc(sub)}</span>` : ""}
          </button>
        `;
      }).join("")}
    `;
  }

  function renderZipAreaSummaryBar() {
    const bar = document.getElementById("zipAreaInfoBar");
    if (!bar) return;
    if (!currentZipInfo) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;

    const { zip, city, stateName, stateAbbr } = currentZipInfo;
    const tInfo = getZipStateLocalTimeInfo(stateAbbr, new Date());
    const { inZip, wonInZip } = getLeadsMatchingZip(zip);

    const timeBadgeHtml = tInfo.isWithinOpenHours
      ? `<div class="zip-info-pill is-open-hours">
           <span class="zip-dot-live"></span>
           <span>🕒 Giờ địa phương (${esc(stateAbbr)}): <strong>${esc(tInfo.timeText)}</strong> • Đang trong khung mở cửa (9:00 AM – 7:30 PM)</span>
         </div>`
      : `<div class="zip-info-pill is-closed-warn">
           <span>⚠️ Giờ địa phương (${esc(stateAbbr)}): <strong>${esc(tInfo.timeText)}</strong> • Ngoài khung mở cửa thông thường (9:00 AM – 7:30 PM)</span>
         </div>`;

    const territoryBadgeHtml = wonInZip.length > 0
      ? `<div class="zip-info-pill is-territory-alert" title="Danh sách khách đã chốt tại ZIP này: ${esc(wonInZip.map((w) => w.salonName || w._formattedPhone).join(", "))}">
           🚨 <strong>Đã có ${wonInZip.length} khách Closed Won</strong> tại ZIP ${esc(zip)} • Đang có sẵn <strong>${inZip.length} Lead</strong> trong kho CRM
         </div>`
      : `<div class="zip-info-pill is-territory-clean">
           ✅ Chưa có khách Closed Won (0 đơn chốt) • Đang có sẵn <strong>${inZip.length} Lead</strong> thuộc ZIP ${esc(zip)} trong kho
         </div>`;

    bar.innerHTML = `
      <div class="zip-info-pill is-place">
        📍 Mã ZIP <strong>${esc(zip)}</strong>: <strong>${esc(city)}</strong>, <strong>${esc(stateName)} (${esc(stateAbbr)})</strong>
      </div>
      ${timeBadgeHtml}
      ${territoryBadgeHtml}
    `;
  }

  function updateGoogleMapEmbed(zip5, cityLabel) {
    const iframe = document.getElementById("zipGoogleMapIframe");
    const skeleton = document.getElementById("zipMapSkeleton");
    const titleEl = document.getElementById("zipMapHeaderTitle");
    const sideBtn = document.getElementById("btnOpenGmapsSideView");
    if (!iframe) return;

    const embedUrl = `https://maps.google.com/maps?q=Nail+Salon+in+${encodeURIComponent(zip5)}&t=&z=13&ie=UTF8&iwloc=&output=embed`;
    if (titleEl) {
      titleEl.innerHTML = `🗺️ Bản Đồ Tiệm Nail Khu Vực <strong>${esc(zip5)}</strong>${cityLabel ? ` — ${esc(cityLabel)}` : ""}`;
    }
    if (sideBtn) {
      sideBtn.dataset.zip = zip5;
      sideBtn.disabled = false;
    }

    if (iframe.dataset.loadedZip === zip5) return;
    iframe.dataset.loadedZip = zip5;

    if (skeleton) {
      skeleton.hidden = false;
      const skText = skeleton.querySelector(".zip-skel-text");
      if (skText) skText.textContent = `⏳ Đang tải bản đồ Google Maps các tiệm Nail tại mã ZIP ${zip5}...`;
    }
    if (mapSkeletonTimer) clearTimeout(mapSkeletonTimer);
    mapSkeletonTimer = setTimeout(() => {
      if (skeleton) skeleton.hidden = true;
    }, 3500);

    iframe.src = embedUrl;
  }

  function syncQuickCaptureLocationFields() {
    const zipIn = document.getElementById("qcZipInput");
    const cityIn = document.getElementById("qcCityInput");
    const stateIn = document.getElementById("qcStateInput");
    if (!currentZipInfo) return;
    if (zipIn) zipIn.value = currentZipInfo.zip || "";
    if (cityIn) cityIn.value = currentZipInfo.city || "";
    if (stateIn) stateIn.value = currentZipInfo.stateAbbr || "";
  }

  function renderSingleZipLeadCard(lead, badgeNote) {
    const st = STAGE_META[lead.status] || STAGE_META.raw;
    const phoneFmt = lead._formattedPhone || (window.NailAreaEngine ? window.NailAreaEngine.formatUSPhone(lead.phone) : lead.phone);
    const addrText = [lead.address, lead.city, lead.stateCode, lead.zipCode].filter(Boolean).join(", ") || lead.region || "";
    const callHref = lead.dnc_or_invalid
      ? "#"
      : (window.SimpleCRMSalesPowerTools ? window.SimpleCRMSalesPowerTools.buildVoipCallHref(lead.phone) : `tel:+1${lead.phone}`);
    const rcSmsHref = lead.dnc_or_invalid ? "#" : `rcapp://r/sms?number=%2B1${encodeURIComponent(lead.phone)}`;
    const isJustSaved = lead.id === lastHighlightedLeadId;
    const canQuickDelete = (Number(lead.orderIndex) || 0) > 7445 && lead.status === "raw";

    return `
      <div class="zip-crm-card ${lead.status === "won" ? "is-won-card" : ""} ${isJustSaved ? "is-just-saved" : ""}" data-lead-id="${esc(lead.id)}">
        <div class="zip-crm-card-top">
          <div class="zip-crm-title-group">
            <strong class="zip-crm-salon">${esc(lead.salonName || `Khách #${lead.orderIndex} (Chưa lưu tên tiệm)`)}</strong>
            ${badgeNote ? `<span class="zip-global-hit-tag">${esc(badgeNote)}</span>` : ""}
          </div>
          <span class="stage-badge ${st.cls} zip-stage-pill">${st.icon} ${esc(st.label)}</span>
        </div>

        <div class="zip-crm-phone-row">
          <span class="zip-crm-phone">${esc(phoneFmt)}</span>
          ${lead.ownerName ? `<span class="zip-crm-owner">• 👤 ${esc(lead.ownerName)}</span>` : ""}
          ${lead.assignedTo ? `<span class="zip-crm-rep">• 👩‍💼 ${esc(lead.assignedTo)}</span>` : ""}
        </div>

        ${addrText ? `<div class="zip-crm-addr">📍 ${esc(addrText)}</div>` : ""}

        <div class="zip-crm-actions">
          <a href="${esc(callHref)}" class="ot-btn ot-call ${lead.dnc_or_invalid ? "is-dnc-btn" : ""}" data-zact="call" data-id="${esc(lead.id)}" title="Gọi ngay cho tiệm này">
            ${lead.dnc_or_invalid ? "🔒 DNC" : "📞 Gọi"}
          </a>
          <a href="${esc(rcSmsHref)}" class="ot-btn ot-rc-sms" data-zact="rc-sms" data-id="${esc(lead.id)}" title="Nhắn SMS trực tiếp qua App RingCentral">
            🟠 RC
          </a>
          <button type="button" class="ot-btn ot-copy" data-zact="copy" data-phone="${esc(lead.phone)}" title="Copy nhanh 10 số điện thoại">
            📋 Copy
          </button>
          <button type="button" class="btn-zip-open-note" data-zact="open-drawer" data-id="${esc(lead.id)}" title="Mở khung ghi chú cuộc gọi & lịch sử chăm sóc">
            📝 Ghi chú (${Array.isArray(lead.callLogs) ? lead.callLogs.length : 0})
          </button>
          ${canQuickDelete ? `<button type="button" class="btn-zip-del-raw" data-zact="delete-captured" data-id="${esc(lead.id)}" title="Xóa tiệm vừa lưu nhầm khỏi Kho Data Mới">🗑️</button>` : ""}
        </div>
      </div>
    `;
  }

  function renderZipCrmList() {
    const listWrap = document.getElementById("zipCrmMatchesList");
    const countBadge = document.getElementById("zipCrmMatchCountBadge");
    if (!listWrap) return;

    const activeZip = currentZipInfo ? currentZipInfo.zip : "";
    const { inZip } = getLeadsMatchingZip(activeZip);
    if (countBadge) countBadge.textContent = String(inZip.length);

    const qRaw = crmTextFilter.trim();
    const qNorm = normalizeText(qRaw);
    const qDigits = qRaw.replace(/\D/g, "");

    let filteredInZip = inZip;
    if (qRaw) {
      filteredInZip = inZip.filter((l) => {
        const hay = normalizeText(`${l.salonName || ""} ${l.ownerName || ""} ${l.address || ""} ${l.phone || ""} ${l._formattedPhone || ""}`);
        if (qDigits.length >= 3 && String(l.phone || "").includes(qDigits)) return true;
        return hay.includes(qNorm);
      });
    }

    // Chống gọi trùng toàn kho 7.445+ số: Khi Sale gõ >= 2 ký tự tên tiệm hoặc >= 3 chữ số SĐT đang nhìn trên Bản đồ,
    // quét đối chiếu thêm cả những SĐT trong kho 7.445+ chưa gắn mã ZIP để báo ngay nếu đã tồn tại!
    let globalExtraMatches = [];
    if (qRaw.length >= 2 && bridge && bridge.getAllLeads) {
      const inZipIds = new Set(inZip.map((x) => x.id));
      const all = bridge.getAllLeads() || [];
      for (let i = 0; i < all.length; i++) {
        const l = all[i];
        if (inZipIds.has(l.id)) continue;
        const phoneMatch = qDigits.length >= 3 && String(l.phone || "").includes(qDigits);
        const nameMatch = qNorm.length >= 2 && l.salonName && normalizeText(l.salonName).includes(qNorm);
        if (phoneMatch || nameMatch) {
          globalExtraMatches.push(l);
          if (globalExtraMatches.length >= 8) break;
        }
      }
    }

    if (!activeZip) {
      listWrap.innerHTML = `
        <div class="zip-crm-empty">
          Nhập 1 mã ZIP 5 số ở trên (VD: <strong>92683</strong>, <strong>77072</strong>, <strong>30093</strong>) để tự động đối chiếu kho CRM và mở bản đồ tiệm Nail.
        </div>
      `;
      return;
    }

    let html = "";
    if (filteredInZip.length === 0 && globalExtraMatches.length === 0) {
      html = `
        <div class="zip-crm-empty">
          ${qRaw
            ? `✅ Không tìm thấy tiệm nào khớp <strong>"${esc(qRaw)}"</strong> trong ZIP ${esc(activeZip)} lẫn toàn kho 7.445+ số — Bạn có thể lưu mới ngay ở khung phía trên!`
            : `📭 Chưa có tiệm nào trong kho CRM gắn mã ZIP <strong>${esc(activeZip)}</strong>.<br/>Gõ thử vài chữ tên tiệm/SĐT vào ô lọc phía trên để kiểm tra chống trùng 7.445+ số, hoặc lưu nhanh tiệm mới từ bản đồ ở khung trên!`}
        </div>
      `;
    } else {
      if (filteredInZip.length > 0) {
        html += filteredInZip.map((l) => renderSingleZipLeadCard(l, "")).join("");
      }
      if (globalExtraMatches.length > 0) {
        html += `
          <div class="zip-global-dedupe-divider">
            🔎 Phát hiện ${globalExtraMatches.length} hồ sơ trùng tên/SĐT trong kho tổng 7.445+ số (chưa gắn ZIP ${esc(activeZip)}):
          </div>
          ${globalExtraMatches.map((l) => renderSingleZipLeadCard(l, l.stateCode ? `Kho tổng • ${l.stateCode}` : "Kho tổng")).join("")}
        `;
      }
    }

    listWrap.innerHTML = html;
  }

  function updateQuickCapturePhoneDedupeBanner() {
    const phoneIn = document.getElementById("qcPhoneInput");
    const banner = document.getElementById("qcDuplicateAlertBox");
    const saveBtn = document.getElementById("btnQuickCaptureSubmit");
    if (!phoneIn || !banner || !bridge) return;

    const clean10 = window.NailAreaEngine
      ? window.NailAreaEngine.normalizeUSPhone(phoneIn.value)
      : String(phoneIn.value || "").replace(/\D/g, "").slice(-10);

    if (clean10.length < 10) {
      banner.hidden = true;
      banner.innerHTML = "";
      if (saveBtn) saveBtn.disabled = false;
      return;
    }

    const existing = bridge.getLeadByPhone ? bridge.getLeadByPhone(clean10) : null;
    if (!existing) {
      banner.hidden = false;
      banner.className = "qc-dedupe-banner is-clean";
      banner.innerHTML = `✅ Số <strong>${esc(window.NailAreaEngine ? window.NailAreaEngine.formatUSPhone(clean10) : clean10)}</strong> chưa có trong kho CRM — Sẵn sàng lưu mới!`;
      if (saveBtn) saveBtn.disabled = false;
      return;
    }

    const st = STAGE_META[existing.status] || STAGE_META.raw;
    const activeZip = currentZipInfo ? currentZipInfo.zip : "";
    banner.hidden = false;
    banner.className = "qc-dedupe-banner is-dup";
    banner.innerHTML = `
      <div>
        ⚠️ <strong>Trùng SĐT đã có trong kho CRM!</strong><br/>
        <span>${esc(existing.salonName || `Khách #${existing.orderIndex}`)} • <strong>${st.icon} ${esc(st.label)}</strong>${existing.assignedTo ? ` • Sale: ${esc(existing.assignedTo)}` : ""}</span>
      </div>
      <div class="qc-dup-actions">
        <button type="button" class="btn btn-soft-blue btn-xs" data-qc-dup-open="${esc(existing.id)}">
          📝 Mở hồ sơ &amp; Cập nhật ZIP ${esc(activeZip)}
        </button>
      </div>
    `;
    if (saveBtn) saveBtn.disabled = true;
  }

  async function executeZipLookup(rawZip) {
    const zip5 = String(rawZip || "").replace(/\D/g, "").slice(0, 5);
    const inputEl = document.getElementById("zipCodeSearchInput");
    const errBox = document.getElementById("zipSearchValidationMsg");
    const btnSearch = document.getElementById("btnExecuteZipSearch");

    if (inputEl) inputEl.value = zip5;
    if (!/^\d{5}$/.test(zip5)) {
      if (errBox) {
        errBox.hidden = false;
        errBox.textContent = "⚠️ Vui lòng nhập đúng Mã ZIP Mỹ gồm 5 chữ số (VD: 92683, 77072, 30093).";
      }
      if (inputEl) inputEl.focus();
      return;
    }

    if (errBox) errBox.hidden = true;
    if (btnSearch) {
      btnSearch.disabled = true;
      btnSearch.innerHTML = "⏳ Đang dò ZIP...";
    }

    // Tải song song thông tin vùng từ Zippopotam.us & cập nhật ngay bản đồ Google Maps không độ trễ
    updateGoogleMapEmbed(zip5, "");

    const info = await fetchZippopotamInfo(zip5);
    if (btnSearch) {
      btnSearch.disabled = false;
      btnSearch.innerHTML = "🔍 Tìm Tiệm Nail";
    }

    if (!info.ok && info.notFound) {
      if (errBox) {
        errBox.hidden = false;
        errBox.textContent = `❌ Không tìm thấy mã ZIP "${zip5}" tại Mỹ trên hệ thống bưu chính. Hãy kiểm tra lại 5 chữ số ZIP.`;
      }
      return;
    }

    currentZipInfo = {
      zip: info.zip,
      city: info.city,
      stateName: info.stateName,
      stateAbbr: info.stateAbbr
    };

    saveRecentZipEntry(currentZipInfo);
    updateGoogleMapEmbed(zip5, `${info.city}, ${info.stateAbbr}`);
    renderZipAreaSummaryBar();
    syncQuickCaptureLocationFields();
    renderZipCrmList();
    updateQuickCapturePhoneDedupeBanner();
  }

  function openGoogleMapsSidePopup() {
    const zip5 = (currentZipInfo && currentZipInfo.zip)
      || (document.getElementById("zipCodeSearchInput") ? document.getElementById("zipCodeSearchInput").value.trim() : "")
      || "92683";
    const targetUrl = "https://www.google.com/maps/search/Nail+Salon+in+" + encodeURIComponent(zip5);
    // Mở đúng cửa sổ phụ gọn gàng bên cạnh màn hình CRM theo thông số thực chiến
    const leftPos = typeof window.screen !== "undefined" && window.screen.availWidth
      ? Math.max(0, window.screen.availWidth - 500)
      : 900;
    const win = window.open(
      targetUrl,
      "GoogleMapsSideView",
      `width=480,height=820,right=20,left=${leftPos},top=60,scrollbars=yes,resizable=yes`
    );
    if (win) {
      try { win.focus(); } catch (_) {}
    }
  }

  async function handleQuickCaptureSubmit(e) {
    e.preventDefault();
    if (!bridge || !bridge.createQuickCapturedLead) return;

    const salonIn = document.getElementById("qcSalonNameInput");
    const phoneIn = document.getElementById("qcPhoneInput");
    const addrIn = document.getElementById("qcAddressInput");
    const noteIn = document.getElementById("qcNoteInput");
    const zipIn = document.getElementById("qcZipInput");
    const cityIn = document.getElementById("qcCityInput");
    const stateIn = document.getElementById("qcStateInput");

    const salonName = (salonIn ? salonIn.value : "").trim();
    const rawPhone = (phoneIn ? phoneIn.value : "").trim();
    const clean10 = window.NailAreaEngine
      ? window.NailAreaEngine.normalizeUSPhone(rawPhone)
      : rawPhone.replace(/\D/g, "").slice(-10);

    if (!salonName) {
      if (bridge.toast) bridge.toast("⚠️ Vui lòng dán Tên tiệm Nail từ bản đồ!");
      if (salonIn) salonIn.focus();
      return;
    }
    if (clean10.length !== 10) {
      if (bridge.toast) bridge.toast("⚠️ Vui lòng nhập đúng Số điện thoại Mỹ 10 số của tiệm!");
      if (phoneIn) phoneIn.focus();
      return;
    }

    const existing = bridge.getLeadByPhone ? bridge.getLeadByPhone(clean10) : null;
    if (existing) {
      updateQuickCapturePhoneDedupeBanner();
      if (bridge.toast) bridge.toast("⚠️ Số điện thoại này đã có sẵn trong kho CRM!");
      return;
    }

    const zipCode = ((zipIn ? zipIn.value : "") || (currentZipInfo ? currentZipInfo.zip : "")).trim();
    const city = ((cityIn ? cityIn.value : "") || (currentZipInfo ? currentZipInfo.city : "")).trim();
    const stateCode = ((stateIn ? stateIn.value : "") || (currentZipInfo ? currentZipInfo.stateAbbr : "")).trim().toUpperCase();
    const address = (addrIn ? addrIn.value : "").trim();
    const note = (noteIn ? noteIn.value : "").trim();

    const created = await bridge.createQuickCapturedLead({
      salonName,
      phone10: clean10,
      zipCode,
      city,
      stateCode,
      address,
      note
    });

    if (created) {
      lastHighlightedLeadId = created.id;
      if (salonIn) salonIn.value = "";
      if (phoneIn) phoneIn.value = "";
      if (addrIn) addrIn.value = "";
      if (noteIn) noteIn.value = "";
      updateQuickCapturePhoneDedupeBanner();
      renderZipAreaSummaryBar();
      renderZipCrmList();
      if (salonIn) salonIn.focus();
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
      <!-- 1. THANH TÌM KIẾM ZIP CODE & NHẬN DIỆN KHU VỰC MIỄN PHÍ -->
      <div class="zip-top-control-panel">
        <div class="zip-search-row">
          <form id="zipSearchForm" class="zip-search-form" autocomplete="off">
            <div class="zip-input-group">
              <span class="zip-input-icon">📍</span>
              <input
                type="text"
                id="zipCodeSearchInput"
                inputmode="numeric"
                maxlength="5"
                placeholder="Nhập Mã ZIP Mỹ 5 số (VD: 92683)..."
                aria-label="Nhập Mã ZIP 5 chữ số tại Mỹ"
              />
            </div>
            <button type="submit" class="btn btn-primary-save zip-submit-btn" id="btnExecuteZipSearch">
              🔍 Tìm Tiệm Nail
            </button>
          </form>

          <div class="zip-recent-chips" id="zipRecentChipsWrap"></div>
        </div>

        <div id="zipSearchValidationMsg" class="zip-validation-msg" hidden></div>

        <!-- Thanh thông tin Thành phố, Tiểu bang, Giờ địa phương (9:00 AM - 7:30 PM) & Kiểm tra Closed Won / Lead -->
        <div id="zipAreaInfoBar" class="zip-area-info-bar" hidden></div>
      </div>

      <!-- 2. BỐ CỤC CHIA ĐÔI MÀN HÌNH (TRÁI 35%: ĐỐI CHIẾU CRM & LƯU NHANH | PHẢI 65%: BẢN ĐỒ GOOGLE MAPS) -->
      <div class="zip-split-layout">
        <!-- KHUNG BÊN TRÁI (35%): LƯU NHANH TIỆM MỚI 5 GIÂY & ĐỐI CHIẾU KHO CRM -->
        <div class="zip-left-column">
          <!-- Khung "+ Lưu Nhanh Tiệm Mới Từ Bản Đồ" (5-Second Quick Capture — bấm lưu là hiện ngay ở danh sách bên dưới) -->
          <div class="zip-panel-card zip-quick-capture-card">
            <div class="zip-panel-head">
              <div class="zip-panel-title-row">
                <strong>➕ Lưu Nhanh Tiệm Mới Từ Bản Đồ (5 Giây)</strong>
                <span class="zip-5s-pill">⚡ Tự đồng bộ Tab Data Mới</span>
              </div>
            </div>

            <form id="zipQuickCaptureForm" class="zip-qc-form" autocomplete="off">
              <div class="zip-qc-auto-loc">
                <label>
                  <span>ZIP Code</span>
                  <input type="text" id="qcZipInput" maxlength="5" placeholder="ZIP" />
                </label>
                <label class="qc-city-col">
                  <span>City (Thành phố)</span>
                  <input type="text" id="qcCityInput" placeholder="Thành phố" />
                </label>
                <label class="qc-state-col">
                  <span>State</span>
                  <input type="text" id="qcStateInput" maxlength="2" placeholder="CA" />
                </label>
              </div>

              <div class="zip-qc-row-2">
                <div class="zip-qc-field">
                  <label for="qcSalonNameInput">Tên tiệm Nail (*)</label>
                  <input type="text" id="qcSalonNameInput" placeholder="Dán tên tiệm từ Maps..." required />
                </div>
                <div class="zip-qc-field">
                  <label for="qcPhoneInput">Số điện thoại (*)</label>
                  <input type="text" id="qcPhoneInput" placeholder="(714) 888-9999" required />
                </div>
              </div>

              <div id="qcDuplicateAlertBox" class="qc-dedupe-banner" hidden></div>

              <div class="zip-qc-row-2">
                <div class="zip-qc-field">
                  <label for="qcAddressInput">Địa chỉ ngắn (Tùy chọn)</label>
                  <input type="text" id="qcAddressInput" placeholder="VD: 9121 Bolsa Ave..." />
                </div>
                <div class="zip-qc-field">
                  <label for="qcNoteInput">Ghi chú ngắn (Sao / Review)</label>
                  <input type="text" id="qcNoteInput" placeholder="VD: 4.1★ (36 reviews), chưa có web" />
                </div>
              </div>

              <button type="submit" class="btn-qc-save-lead" id="btnQuickCaptureSubmit">
                💾 Lưu vào Kho Cold Call
              </button>
            </form>
          </div>

          <!-- Danh sách tiệm thuộc ZIP này đã có trong CRM -->
          <div class="zip-panel-card zip-crm-check-card">
            <div class="zip-panel-head">
              <div class="zip-panel-title-row">
                <strong>📋 Tiệm thuộc ZIP này đã có trong CRM</strong>
                <span class="zip-count-badge" id="zipCrmMatchCountBadge">0</span>
              </div>
              <span class="zip-panel-sub">Gõ vài ký tự tên tiệm trên bản đồ để kiểm tra ngay trong kho 7.445+ số (chống gọi trùng)</span>
            </div>

            <div class="zip-mini-filter-box">
              <span class="zip-mini-search-icon">🔎</span>
              <input
                type="text"
                id="zipCrmQuickFilterInput"
                placeholder="Gõ nhanh tên tiệm / SĐT đang thấy trên bản đồ để check trùng..."
                autocomplete="off"
              />
              <button type="button" id="btnClearZipCrmFilter" class="zip-mini-clear" hidden title="Xóa chữ lọc">✕</button>
            </div>

            <div id="zipCrmMatchesList" class="zip-crm-matches-list"></div>
          </div>
        </div>

        <!-- KHUNG BÊN PHẢI (65%): BẢN ĐỒ GOOGLE MAPS TRỰC QUAN (0Đ, KHÔNG CẦN API KEY) -->
        <div class="zip-right-map-column">
          <div class="zip-map-card">
            <div class="zip-map-topbar">
              <div class="zip-map-title-wrap">
                <span class="zip-free-badge">0đ • Free Map</span>
                <span id="zipMapHeaderTitle" class="zip-map-title">🗺️ Bản Đồ Tiệm Nail Mỹ Theo Mã ZIP</span>
              </div>
              <button
                type="button"
                class="btn-gmaps-sideview"
                id="btnOpenGmapsSideView"
                title="Mở cửa sổ phụ gọn bên cạnh màn hình để xem đồng loạt SĐT bàn, giờ mở cửa, số sao & ảnh thực tế của mọi tiệm trong ZIP này"
              >
                ↗ Mở Danh Sách SĐT &amp; Review Chi Tiết
              </button>
            </div>

            <div class="zip-map-frame-wrap">
              <div id="zipMapSkeleton" class="zip-map-skeleton">
                <div class="zip-skel-Pulse"></div>
                <div class="zip-skel-content">
                  <div class="zip-skel-spinner"></div>
                  <strong class="zip-skel-text">⏳ Đang tải bản đồ Google Maps...</strong>
                  <span>Bấm vào các ghim đỏ trên bản đồ để xem tên tiệm, hoặc bấm nút góc trên để mở danh sách SĐT đầy đủ bên cạnh CRM</span>
                </div>
              </div>

              <iframe
                id="zipGoogleMapIframe"
                class="zip-google-map-iframe"
                title="Google Maps Nail Salons by US ZIP Code"
                loading="lazy"
                referrerpolicy="no-referrer-when-downgrade"
                allowfullscreen
                src="about:blank"
              ></iframe>
            </div>
          </div>
        </div>
      </div>
    `;

    if (filterBar) {
      wsCard.insertBefore(sec, filterBar);
    } else {
      wsCard.appendChild(sec);
    }

    bindEvents(sec);
    renderRecentZipsBar();
  }

  function bindEvents(sec) {
    const searchForm = document.getElementById("zipSearchForm");
    const zipInput = document.getElementById("zipCodeSearchInput");
    const recentWrap = document.getElementById("zipRecentChipsWrap");
    const filterIn = document.getElementById("zipCrmQuickFilterInput");
    const clearFilterBtn = document.getElementById("btnClearZipCrmFilter");
    const matchesList = document.getElementById("zipCrmMatchesList");
    const qcForm = document.getElementById("zipQuickCaptureForm");
    const qcPhoneIn = document.getElementById("qcPhoneInput");
    const dupBanner = document.getElementById("qcDuplicateAlertBox");
    const sideBtn = document.getElementById("btnOpenGmapsSideView");
    const iframe = document.getElementById("zipGoogleMapIframe");

    if (zipInput) {
      zipInput.addEventListener("input", () => {
        const cleaned = zipInput.value.replace(/\D/g, "").slice(0, 5);
        if (zipInput.value !== cleaned) zipInput.value = cleaned;
      });
    }

    if (searchForm) {
      searchForm.addEventListener("submit", (e) => {
        e.preventDefault();
        executeZipLookup(zipInput ? zipInput.value : "");
      });
    }

    if (recentWrap) {
      recentWrap.addEventListener("click", (e) => {
        const chip = e.target.closest("[data-quick-zip]");
        if (!chip) return;
        const z = chip.getAttribute("data-quick-zip");
        if (z) executeZipLookup(z);
      });
    }

    if (filterIn) {
      filterIn.addEventListener("input", () => {
        crmTextFilter = filterIn.value;
        if (clearFilterBtn) clearFilterBtn.hidden = !crmTextFilter;
        renderZipCrmList();
      });
    }

    if (clearFilterBtn) {
      clearFilterBtn.addEventListener("click", () => {
        crmTextFilter = "";
        if (filterIn) {
          filterIn.value = "";
          filterIn.focus();
        }
        clearFilterBtn.hidden = true;
        renderZipCrmList();
      });
    }

    if (matchesList) {
      matchesList.addEventListener("click", (e) => {
        const actEl = e.target.closest("[data-zact]");
        if (!actEl || !bridge) return;
        const act = actEl.getAttribute("data-zact");
        const id = actEl.getAttribute("data-id") || "";
        const lead = id && bridge.getLeadById ? bridge.getLeadById(id) : null;

        if (act === "copy") {
          e.preventDefault();
          const ph = actEl.getAttribute("data-phone") || "";
          if (bridge.copyText) bridge.copyText(ph, actEl);
        } else if (act === "call" && lead) {
          if (lead.dnc_or_invalid) {
            e.preventDefault();
            if (bridge.toast) bridge.toast("🚫 Số này đã bị khóa (Cờ Đỏ DNC / Số hỏng)!");
            if (bridge.openCallDrawer) bridge.openCallDrawer(lead.id);
            return;
          }
          if (window.SimpleCRMSalesPowerTools) {
            window.SimpleCRMSalesPowerTools.triggerVoipCall(lead, e);
          }
          if (bridge.openCallDrawer) bridge.openCallDrawer(lead.id);
        } else if (act === "rc-sms" && lead) {
          if (lead.dnc_or_invalid) {
            e.preventDefault();
            if (bridge.toast) bridge.toast("🚫 Số này đã bị khóa (Cờ Đỏ DNC / Số hỏng)!");
            return;
          }
          if (window.SimpleCRMSalesPowerTools) {
            window.SimpleCRMSalesPowerTools.launchRingCentralSmsDirect(lead, "", e);
          }
        } else if (act === "open-drawer" && lead) {
          if (bridge.openCallDrawer) bridge.openCallDrawer(lead.id);
        } else if (act === "delete-captured" && lead) {
          if (bridge.deleteQuickCapturedLead) {
            bridge.deleteQuickCapturedLead(lead.id);
          }
        }
      });
    }

    if (qcPhoneIn) {
      qcPhoneIn.addEventListener("input", updateQuickCapturePhoneDedupeBanner);
      qcPhoneIn.addEventListener("paste", () => setTimeout(updateQuickCapturePhoneDedupeBanner, 25));
    }

    if (dupBanner) {
      dupBanner.addEventListener("click", async (e) => {
        const dupBtn = e.target.closest("[data-qc-dup-open]");
        if (!dupBtn || !bridge) return;
        const lid = dupBtn.getAttribute("data-qc-dup-open");
        const existing = lid && bridge.getLeadById ? bridge.getLeadById(lid) : null;
        if (!existing) return;

        // Tự động bổ sung Tên tiệm / Địa chỉ / Mã ZIP vừa nhập (nếu hồ sơ cũ trong 7.445 số chưa có) rồi mở khung ghi chú!
        const salonVal = (document.getElementById("qcSalonNameInput")?.value || "").trim();
        const addrVal = (document.getElementById("qcAddressInput")?.value || "").trim();
        let touched = false;
        if (salonVal && !existing.salonName) {
          existing.salonName = salonVal;
          touched = true;
        }
        if (currentZipInfo && !existing.zipCode) {
          existing.zipCode = currentZipInfo.zip;
          if (currentZipInfo.city && !existing.city) existing.city = currentZipInfo.city;
          if (currentZipInfo.stateAbbr) existing.stateCode = currentZipInfo.stateAbbr;
          touched = true;
        }
        if (addrVal && !existing.address) {
          existing.address = addrVal;
          touched = true;
        }
        if (touched && bridge.persistLead) {
          await bridge.persistLead(existing);
        }
        lastHighlightedLeadId = existing.id;
        renderZipAreaSummaryBar();
        renderZipCrmList();
        if (bridge.openCallDrawer) bridge.openCallDrawer(existing.id);
      });
    }

    if (qcForm) {
      qcForm.addEventListener("submit", handleQuickCaptureSubmit);
    }

    if (sideBtn) {
      sideBtn.addEventListener("click", openGoogleMapsSidePopup);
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
      renderRecentZipsBar();
      if (!currentZipInfo) {
        const lastZip = (localStorage.getItem(LS_LAST_ACTIVE_ZIP) || "").trim();
        const recents = loadRecentZips();
        const defaultZip = /^\d{5}$/.test(lastZip)
          ? lastZip
          : (recents[0] ? recents[0].zip : "92683");
        executeZipLookup(defaultZip);
      } else {
        renderZipAreaSummaryBar();
        renderZipCrmList();
      }
      setTimeout(() => {
        const inp = document.getElementById("zipCodeSearchInput");
        if (inp) inp.select();
      }, 60);
    }
  }

  function onLeadsChanged() {
    const zipSec = document.getElementById("zipMapWorkspace");
    if (!zipSec || zipSec.hidden) return;
    renderZipAreaSummaryBar();
    renderZipCrmList();
    updateQuickCapturePhoneDedupeBanner();
  }

  function init(appBridge) {
    bridge = appBridge || {};
    mountWorkspaceDom();
    if (clockTimer) clearInterval(clockTimer);
    clockTimer = setInterval(() => {
      const zipSec = document.getElementById("zipMapWorkspace");
      if (zipSec && !zipSec.hidden && currentZipInfo) {
        renderZipAreaSummaryBar();
      }
    }, 30000);
  }

  window.SimpleCRMZipMapFinder = {
    init,
    setTabActive,
    onLeadsChanged,
    executeZipLookup
  };
})();
