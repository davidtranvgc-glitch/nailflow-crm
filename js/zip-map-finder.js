// ==========================================================================
// Simple CRM Cold Call — 📍 Tìm Bản Đồ Google Maps (ZIP Code & Tên Tiệm Nail)
// - Độc lập 100%, KHÔNG quét / đối chiếu data SĐT cũ trong CRM
// - Nếu nhập Mã ZIP 5 số (VD: 92683) -> Mặc định tự tìm "Nail Salon 92683"
// - Hỗ trợ tìm kiếm mở rộng theo Tên tiệm Nail / Địa chỉ bất kỳ trên Google Maps
//   (VD: "Bellagio Nails Westminster", "Venetian Nail Spa Houston TX"...)
// - Tự động mở trang Google Maps cửa sổ nhỏ cạnh màn hình + hiển thị bản đồ trực quan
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

  let bridge = null;
  let zipCache = {};
  // currentSearchState: { rawInput, mode: 'zip'|'salon', googleQuery, zip, city, stateName, stateAbbr }
  let currentSearchState = null;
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
  // - Nếu là Mã ZIP Mỹ (VD: "92683" hoặc "92683-1234") -> Mặc định tìm "Nail Salon " + zip5
  // - Nếu là Tên tiệm Nail / Địa chỉ (VD: "Luxury Nails Houston", "Royal Nails 92683") -> Tìm trực tiếp theo tên tiệm trên Google Maps
  function parseMapSearchQuery(rawStr) {
    const clean = String(rawStr || "").replace(/\s+/g, " ").trim();
    if (!clean) return null;

    if (/^\d{5}(-\d{4})?$/.test(clean)) {
      const zip5 = clean.slice(0, 5);
      return {
        rawInput: zip5,
        mode: "zip",
        zip: zip5,
        googleQuery: `Nail Salon ${zip5}`,
        inferredState: ""
      };
    }

    // Kiểm tra nếu câu tìm tên tiệm có đính kèm mã ZIP 5 số ở cuối (VD: "Royal Nails 92683")
    const trailingZipMatch = clean.match(/\b(\d{5})(?:-\d{4})?\s*$/);
    const embeddedZip = trailingZipMatch ? trailingZipMatch[1] : "";

    // Kiểm tra nếu có viết tắt Tiểu bang Mỹ ở cuối (VD: "Venetian Nail Spa Houston TX" hoặc "Bella Nails, CA")
    let detectedState = "";
    const stateTailMatch = clean.match(/(?:,|\s)([A-Za-z]{2})\s*$/);
    if (stateTailMatch) {
      const cand = stateTailMatch[1].toUpperCase();
      if (STATE_TO_IANA_TZ[cand]) detectedState = cand;
    }

    return {
      rawInput: clean,
      mode: "salon",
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

  // Mở ngay cửa sổ nhỏ Google Maps với cụm từ tìm kiếm (Mặc định "Nail Salon + zipcode" nếu là ZIP, hoặc tên tiệm trực tiếp)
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

  function renderRecentSearchesBar() {
    const wrap = document.getElementById("zipRecentChipsWrap");
    if (!wrap) return;
    const recents = loadRecentSearches();
    const curRaw = currentSearchState ? String(currentSearchState.rawInput || "").toLowerCase() : "";

    if (recents.length === 0) {
      const starters = [
        { rawInput: "92683", mode: "zip", city: "Westminster", stateAbbr: "CA" },
        { rawInput: "77072", mode: "zip", city: "Houston", stateAbbr: "TX" },
        { rawInput: "30093", mode: "zip", city: "Norcross", stateAbbr: "GA" },
        { rawInput: "28277", mode: "zip", city: "Charlotte", stateAbbr: "NC" }
      ];
      wrap.innerHTML = `
        <span class="zip-recent-lbl">⚡ Bấm mở nhanh:</span>
        ${starters.map((z) => `
          <button type="button" class="zip-recent-chip ${curRaw === z.rawInput.toLowerCase() ? "active" : ""}" data-quick-query="${esc(z.rawInput)}" title="Tìm 'Nail Salon ${esc(z.rawInput)}' & mở cửa sổ nhỏ Google Maps">
            📍 <strong>${esc(z.rawInput)}</strong> <span>${esc(z.city)}, ${esc(z.stateAbbr)}</span>
          </button>
        `).join("")}
      `;
      return;
    }

    wrap.innerHTML = `
      <span class="zip-recent-lbl">🕒 Tìm gần nhất:</span>
      ${recents.map((item) => {
        const isZip = item.mode === "zip" || /^\d{5}$/.test(item.rawInput);
        const icon = isZip ? "📍" : "💅";
        const sub = [item.city, item.stateAbbr].filter(Boolean).join(", ");
        const tip = isZip
          ? `Tìm mặc định 'Nail Salon ${item.rawInput}' trên Google Maps`
          : `Tìm tiệm '${item.rawInput}' trên Google Maps`;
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
    const modeLabel = mode === "zip" ? "Mặc định theo ZIP" : "Tìm theo tên tiệm / địa chỉ";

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
      titleEl.innerHTML = `🗺️ Kết quả Google Maps: <strong>"${esc(googleQueryText)}"</strong>${subtitleLabel ? ` (${esc(subtitleLabel)})` : ""}`;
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

  async function executeMapLookup(rawInput, shouldOpenSmallPopup) {
    const inputEl = document.getElementById("zipCodeSearchInput");
    const clearBtn = document.getElementById("btnClearMapSearchInput");
    const errBox = document.getElementById("zipSearchValidationMsg");

    const parsed = parseMapSearchQuery(rawInput);
    if (!parsed) {
      if (errBox) {
        errBox.hidden = false;
        errBox.textContent = "⚠️ Vui lòng nhập Mã ZIP Mỹ (VD: 92683 -> tự tìm 'Nail Salon 92683') hoặc nhập Tên tiệm Nail cần tìm trên Google Maps.";
      }
      if (inputEl) inputEl.focus();
      return;
    }

    if (inputEl) inputEl.value = parsed.rawInput;
    if (clearBtn) clearBtn.hidden = !parsed.rawInput;
    if (errBox) errBox.hidden = true;

    // Mở ngay lập tức cửa sổ nhỏ Google Maps với cụm từ tìm kiếm chuẩn (Mặc định "Nail Salon + zipcode" nếu là ZIP, hoặc tên tiệm trực tiếp)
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
            bridge.toast(`⚠️ Trình duyệt chặn popup tự động — Bấm nút "↗ Mở Cửa Sổ Nhỏ Google Maps" bên phải để mở ngay!`);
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
      <!-- THANH TÌM KIẾM BẢN ĐỒ MỞ RỘNG: NHẬP MÃ ZIP (MẶC ĐỊNH "Nail Salon + ZIP") HOẶC TÊN TIỆM NAIL TRÊN GOOGLE MAPS -->
      <div class="zip-top-control-panel">
        <div class="zip-search-row">
          <form id="zipSearchForm" class="zip-search-form" autocomplete="off">
            <div class="zip-input-group">
              <span class="zip-input-icon">📍</span>
              <input
                type="text"
                id="zipCodeSearchInput"
                maxlength="120"
                placeholder="Nhập ZIP (mặc định Nail Salon + ZIP) hoặc Tên tiệm Nail..."
                aria-label="Nhập Mã ZIP Mỹ hoặc Tên tiệm Nail để tìm trên Google Maps"
              />
              <button type="button" id="btnClearMapSearchInput" class="zip-clear-input-btn" hidden title="Xóa ô tìm kiếm">✕</button>
            </div>
            <button type="submit" class="btn btn-primary-save zip-submit-btn" id="btnExecuteZipSearch">
              🔍 Tìm &amp; Mở Google Maps
            </button>
          </form>

          <div class="zip-recent-chips" id="zipRecentChipsWrap"></div>
        </div>

        <div id="zipSearchValidationMsg" class="zip-validation-msg" hidden></div>
        <div id="zipAreaInfoBar" class="zip-area-info-bar" hidden></div>
      </div>

      <!-- BẢN ĐỒ GOOGLE MAPS RỘNG TOÀN KHUNG -->
      <div class="zip-full-map-container">
        <div class="zip-map-card">
          <div class="zip-map-topbar">
            <div class="zip-map-title-wrap">
              <span class="zip-free-badge">Google Maps</span>
              <span id="zipMapHeaderTitle" class="zip-map-title">🗺️ Nhập Mã ZIP hoặc Tên tiệm Nail để tìm trên Google Maps</span>
            </div>
            <button
              type="button"
              class="btn-gmaps-sideview"
              id="btnOpenGmapsSideView"
              title="Bật cửa sổ nhỏ Google Maps ngay cạnh màn hình CRM"
            >
              ↗ Mở Cửa Sổ Nhỏ Google Maps
            </button>
          </div>

          <div class="zip-map-frame-wrap">
            <div id="zipMapSkeleton" class="zip-map-skeleton">
              <div class="zip-skel-content">
                <div class="zip-skel-spinner"></div>
                <strong class="zip-skel-text">⏳ Đang tải bản đồ Google Maps...</strong>
                <span>Nhập Mã ZIP (tự động tìm "Nail Salon + ZIP") hoặc gõ Tên tiệm Nail + Enter để mở cửa sổ nhỏ Google Maps</span>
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
    const recentWrap = document.getElementById("zipRecentChipsWrap");
    const sideBtn = document.getElementById("btnOpenGmapsSideView");
    const iframe = document.getElementById("zipGoogleMapIframe");

    if (zipInput) {
      zipInput.addEventListener("input", () => {
        if (clearBtn) clearBtn.hidden = !zipInput.value.trim();
      });
      // Nếu Sale dán trực tiếp 1 mã ZIP 5 số (Ctrl+V), tự động tìm ngay "Nail Salon + zipcode" & bật cửa sổ nhỏ!
      zipInput.addEventListener("paste", () => {
        setTimeout(() => {
          const val = (zipInput.value || "").trim();
          if (clearBtn) clearBtn.hidden = !val;
          if (/^\d{5}$/.test(val)) {
            executeMapLookup(val, true);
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
        executeMapLookup(zipInput ? zipInput.value : "", true);
      });
    }

    if (recentWrap) {
      recentWrap.addEventListener("click", (e) => {
        const chip = e.target.closest("[data-quick-query]");
        if (!chip) return;
        const q = chip.getAttribute("data-quick-query");
        if (q) executeMapLookup(q, true);
      });
    }

    if (sideBtn) {
      sideBtn.addEventListener("click", () => {
        const typed = zipInput ? zipInput.value.trim() : "";
        const parsed = parseMapSearchQuery(typed);
        const queryToOpen = parsed
          ? parsed.googleQuery
          : ((currentSearchState && currentSearchState.googleQuery) || "Nail Salon 92683");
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
        executeMapLookup(defaultQuery, false);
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
    parseMapSearchQuery,
    openGoogleMapsSmallWindow
  };
})();
