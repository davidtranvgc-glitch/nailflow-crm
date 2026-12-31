// ==========================================================================
// Simple CRM Cold Call — 📍 Tìm Theo ZIP (Free Map)
// - Độc lập 100%, KHÔNG quét / đối chiếu data SĐT cũ trong CRM, KHÔNG hiện form lưu tiệm
// - Sale nhập mã ZIP Mỹ (5 số) -> Tự động tìm cụm từ "Nail salon in {zipcode}"
//   và mở ngay trang Google Maps dạng cửa sổ nhỏ (popup gọn cạnh màn hình) + bản đồ trực quan
// ==========================================================================
(function () {
  "use strict";

  const LS_RECENT_ZIPS = "simplecrm_recent_zips_v2";
  const LS_LAST_ACTIVE_ZIP = "simplecrm_last_active_zip_v2";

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
  let currentZipInfo = null;
  let clockTimer = null;
  let mapSkeletonTimer = null;
  let lastPopupAtMs = 0;
  let lastPopupZip = "";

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

  // Mở ngay cửa sổ nhỏ Google Maps với cụm từ tìm kiếm "Nail salon in {zipcode}"
  // Gọi đồng bộ trực tiếp trong sự kiện Enter / Click của Sale để trình duyệt luôn cho phép bật cửa sổ nhỏ
  function openGoogleMapsSmallWindow(zip5) {
    const cleanZip = String(zip5 || "").replace(/\D/g, "").slice(0, 5);
    if (!/^\d{5}$/.test(cleanZip)) return null;

    const searchPhrase = `Nail salon in ${cleanZip}`;
    const targetUrl = `https://www.google.com/maps/search/${encodeURIComponent(searchPhrase)}`;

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
        <span class="zip-recent-lbl">⚡ Bấm mở nhanh ZIP:</span>
        ${starterZips.map((z) => `
          <button type="button" class="zip-recent-chip ${currentZipInfo && currentZipInfo.zip === z.zip ? "active" : ""}" data-quick-zip="${esc(z.zip)}" title="Tìm 'Nail salon in ${esc(z.zip)}' & mở cửa sổ nhỏ Google Maps">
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
          <button type="button" class="zip-recent-chip ${currentZipInfo && currentZipInfo.zip === z.zip ? "active" : ""}" data-quick-zip="${esc(z.zip)}" title="Tìm 'Nail salon in ${esc(z.zip)}' & mở cửa sổ nhỏ Google Maps">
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

    const timeBadgeHtml = tInfo.isWithinOpenHours
      ? `<div class="zip-info-pill is-open-hours">
           <span class="zip-dot-live"></span>
           <span>🕒 Giờ địa phương (${esc(stateAbbr)}): <strong>${esc(tInfo.timeText)}</strong> • Đang trong giờ mở cửa tiệm Nail</span>
         </div>`
      : `<div class="zip-info-pill is-closed-warn">
           <span>⚠️ Giờ địa phương (${esc(stateAbbr)}): <strong>${esc(tInfo.timeText)}</strong> • Ngoài giờ mở cửa thông thường (9:00 AM – 7:30 PM)</span>
         </div>`;

    bar.innerHTML = `
      <div class="zip-info-pill is-place">
        🔎 Đang tìm: <strong>"Nail salon in ${esc(zip)}"</strong> • <strong>${esc(city)}, ${esc(stateName)} (${esc(stateAbbr)})</strong>
      </div>
      ${timeBadgeHtml}
    `;
  }

  function updateGoogleMapEmbed(zip5, cityLabel) {
    const iframe = document.getElementById("zipGoogleMapIframe");
    const skeleton = document.getElementById("zipMapSkeleton");
    const titleEl = document.getElementById("zipMapHeaderTitle");
    const sideBtn = document.getElementById("btnOpenGmapsSideView");
    if (!iframe) return;

    const queryText = `Nail salon in ${zip5}`;
    const embedUrl = `https://maps.google.com/maps?q=${encodeURIComponent(queryText)}&t=&z=13&ie=UTF8&iwloc=&output=embed`;

    if (titleEl) {
      titleEl.innerHTML = `🗺️ Kết quả bản đồ: <strong>"Nail salon in ${esc(zip5)}"</strong>${cityLabel ? ` (${esc(cityLabel)})` : ""}`;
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
      if (skText) skText.textContent = `⏳ Đang tải bản đồ "Nail salon in ${zip5}"...`;
    }
    if (mapSkeletonTimer) clearTimeout(mapSkeletonTimer);
    mapSkeletonTimer = setTimeout(() => {
      if (skeleton) skeleton.hidden = true;
    }, 3200);

    iframe.src = embedUrl;
  }

  async function executeZipLookup(rawZip, shouldOpenSmallPopup) {
    const zip5 = String(rawZip || "").replace(/\D/g, "").slice(0, 5);
    const inputEl = document.getElementById("zipCodeSearchInput");
    const errBox = document.getElementById("zipSearchValidationMsg");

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

    // Bật ngay lập tức cửa sổ nhỏ Google Maps tìm "Nail salon in {zipcode}" ngay khi Sale nhập đủ 5 số / nhấn Enter / bấm Tìm
    if (shouldOpenSmallPopup) {
      const nowMs = Date.now();
      if (!(lastPopupZip === zip5 && (nowMs - lastPopupAtMs) < 900)) {
        lastPopupZip = zip5;
        lastPopupAtMs = nowMs;
        const popupWin = openGoogleMapsSmallWindow(zip5);
        if (bridge && bridge.toast) {
          if (popupWin) {
            bridge.toast(`🗺️ Đã tự động tìm "Nail salon in ${zip5}" & mở cửa sổ nhỏ Google Maps!`);
          } else {
            bridge.toast(`⚠️ Trình duyệt chặn popup tự động — Bấm nút "↗ Mở Lại Cửa Sổ Nhỏ Google Maps" bên phải để mở ngay!`);
          }
        }
      }
    }

    updateGoogleMapEmbed(zip5, "");

    const info = await fetchZippopotamInfo(zip5);
    if (!info.ok && info.notFound) {
      if (errBox) {
        errBox.hidden = false;
        errBox.textContent = `⚠️ Không nhận diện được thành phố cho mã ZIP "${zip5}", nhưng đã mở tìm kiếm Google Maps cho bạn.`;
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
      <!-- THANH NHẬP MÃ ZIP -> TỰ ĐỘNG TÌM "Nail salon in + zipcode" & MỞ CỬA SỔ NHỎ GOOGLE MAPS -->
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
                placeholder="Nhập ZIP Mỹ 5 số (VD: 92683) + Enter..."
                aria-label="Nhập Mã ZIP 5 chữ số tại Mỹ"
              />
            </div>
            <button type="submit" class="btn btn-primary-save zip-submit-btn" id="btnExecuteZipSearch">
              🔍 Tìm &amp; Mở Cửa Sổ Nhỏ Google Maps
            </button>
          </form>

          <div class="zip-recent-chips" id="zipRecentChipsWrap"></div>
        </div>

        <div id="zipSearchValidationMsg" class="zip-validation-msg" hidden></div>
        <div id="zipAreaInfoBar" class="zip-area-info-bar" hidden></div>
      </div>

      <!-- BẢN ĐỒ GOOGLE MAPS RỘNG TOÀN KHUNG (KHÔNG CỘT PHỤ, KHÔNG LIÊN QUAN DATA SĐT CŨ) -->
      <div class="zip-full-map-container">
        <div class="zip-map-card">
          <div class="zip-map-topbar">
            <div class="zip-map-title-wrap">
              <span class="zip-free-badge">Google Maps</span>
              <span id="zipMapHeaderTitle" class="zip-map-title">🗺️ Nhập Mã ZIP để tìm "Nail salon in + ZIP"</span>
            </div>
            <button
              type="button"
              class="btn-gmaps-sideview"
              id="btnOpenGmapsSideView"
              title="Bật cửa sổ nhỏ Google Maps tìm 'Nail salon in + ZIP' ngay cạnh màn hình"
            >
              ↗ Mở Lại Cửa Sổ Nhỏ Google Maps
            </button>
          </div>

          <div class="zip-map-frame-wrap">
            <div id="zipMapSkeleton" class="zip-map-skeleton">
              <div class="zip-skel-content">
                <div class="zip-skel-spinner"></div>
                <strong class="zip-skel-text">⏳ Đang tải bản đồ Google Maps...</strong>
                <span>Nhập mã ZIP và nhấn Enter để mở ngay cửa sổ nhỏ Google Maps xem đầy đủ các tiệm Nail</span>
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
    `;

    if (filterBar) {
      wsCard.insertBefore(sec, filterBar);
    } else {
      wsCard.appendChild(sec);
    }

    bindEvents();
    renderRecentZipsBar();
  }

  function bindEvents() {
    const searchForm = document.getElementById("zipSearchForm");
    const zipInput = document.getElementById("zipCodeSearchInput");
    const recentWrap = document.getElementById("zipRecentChipsWrap");
    const sideBtn = document.getElementById("btnOpenGmapsSideView");
    const iframe = document.getElementById("zipGoogleMapIframe");

    if (zipInput) {
      zipInput.addEventListener("input", () => {
        const cleaned = zipInput.value.replace(/\D/g, "").slice(0, 5);
        if (zipInput.value !== cleaned) zipInput.value = cleaned;
        // Vừa gõ hoặc dán đủ 5 chữ số ZIP -> tự động tìm "Nail salon in + zipcode" & mở ngay cửa sổ nhỏ Google Maps!
        if (cleaned.length === 5) {
          executeZipLookup(cleaned, true);
        }
      });
    }

    if (searchForm) {
      searchForm.addEventListener("submit", (e) => {
        e.preventDefault();
        executeZipLookup(zipInput ? zipInput.value : "", true);
      });
    }

    if (recentWrap) {
      recentWrap.addEventListener("click", (e) => {
        const chip = e.target.closest("[data-quick-zip]");
        if (!chip) return;
        const z = chip.getAttribute("data-quick-zip");
        if (z) executeZipLookup(z, true);
      });
    }

    if (sideBtn) {
      sideBtn.addEventListener("click", () => {
        const zip5 = (currentZipInfo && currentZipInfo.zip)
          || (zipInput ? zipInput.value.trim() : "")
          || "92683";
        openGoogleMapsSmallWindow(zip5);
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
      renderRecentZipsBar();
      if (!currentZipInfo) {
        const lastZip = (localStorage.getItem(LS_LAST_ACTIVE_ZIP) || "").trim();
        const recents = loadRecentZips();
        const defaultZip = /^\d{5}$/.test(lastZip)
          ? lastZip
          : (recents[0] ? recents[0].zip : "92683");
        // Nạp sẵn bản đồ nền cho đỡ trống, khi Sale nhập ZIP + Enter sẽ mở thẳng cửa sổ nhỏ Google Maps
        executeZipLookup(defaultZip, false);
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
    // Đã tách biệt hoàn toàn với data số điện thoại cũ trong CRM theo yêu cầu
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
    executeZipLookup,
    openGoogleMapsSmallWindow
  };
})();
