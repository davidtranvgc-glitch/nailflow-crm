// ==========================================================================
// Cầu Nối Đồng Bộ 2 Chiều Tự Động: Simple CRM Cold Call <-> Simple CRM Vận Hành
// Loại bỏ 100% thao tác nhập lại thông tin khi chốt đơn & tự nhận tiến độ ngược về Sale
// ==========================================================================

(function () {
  "use strict";

  const LS_WON_OUTBOX_KEY = "simple_crm_won_outbox_v1";
  const LS_FULFILLMENT_STATUS_MAP = "simple_crm_fulfillment_status_map_v1";
  const LS_CLOUD_URL = "nailflow_cloud_db_url";
  const LS_CLOUD_ROOM = "nailflow_cloud_room";

  let bridgeChannel = null;
  let reverseUpdateListener = null;

  function normalizePhone10(raw) {
    const d = String(raw || "").replace(/\D/g, "");
    if (d.length === 11 && d.startsWith("1")) return d.slice(1);
    if (d.length > 10) return d.slice(-10);
    return d;
  }

  function escapeHtmlSafe(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getFulfillmentAppUrl(targetClientOrLeadId) {
    let base = "http://127.0.0.1:8896/";
    const host = window.location.hostname || "";
    const path = window.location.pathname || "";
    const isHostingerSubfolder =
      path.includes("/sale/") ||
      path.endsWith("/sale") ||
      (host && !host.endsWith("github.io") && host !== "127.0.0.1" && host !== "localhost" && window.location.protocol !== "file:");

    if (isHostingerSubfolder) {
      base = "../ops/";
    } else if (host.endsWith("github.io")) {
      base = window.location.origin + "/nail-fulfillment-crm/";
    } else if (window.location.protocol === "file:") {
      base = "../nail-fulfillment-crm/index.html";
    }

    const qs = new URLSearchParams();
    if (!isHostingerSubfolder) {
      const dbUrl =
        (localStorage.getItem(LS_CLOUD_URL) || "").trim() ||
        ((window.NAILFLOW_FIREBASE_DEFAULT && window.NAILFLOW_FIREBASE_DEFAULT.databaseURL) || "").trim();
      const room =
        (localStorage.getItem(LS_CLOUD_ROOM) || "").trim() ||
        ((window.NAILFLOW_FIREBASE_DEFAULT && window.NAILFLOW_FIREBASE_DEFAULT.room) || "nailflow-7445-main");
      if (dbUrl) {
        qs.set("cloud", dbUrl);
        qs.set("room", room);
      }
    }
    const qStr = qs.toString() ? "?" + qs.toString() : "";
    const hashStr = targetClientOrLeadId ? "#client=" + encodeURIComponent(targetClientOrLeadId) : "";
    return base + qStr + hashStr;
  }

  function buildHandoverPayload(lead, extra = {}) {
    const tagsPart =
      Array.isArray(lead.tags) && lead.tags.length > 0
        ? "Đặc điểm chủ tiệm: " + lead.tags.join(", ") + "."
        : "";

    const historyPart = Array.isArray(lead.callLogs)
      ? lead.callLogs
          .slice(0, 3)
          .map((lg) => (lg.by ? "[" + lg.by + "] " : "") + (lg.note || ""))
          .filter(Boolean)
          .join("\n")
      : "";

    const handoverNotes = [extra.handoverNote || "", tagsPart, historyPart]
      .filter((x) => String(x || "").trim() !== "")
      .join("\n");

    return {
      external_lead_id: lead.id,
      salonName: lead.salonName || ("Tiệm Nail " + (lead._formattedPhone || lead.phone || "")),
      ownerName: lead.ownerName || "Chủ tiệm",
      phone: lead.phone || "",
      email: lead.email || "",
      address: lead.region || "",
      stateCode: lead.stateCode || "",
      salesRep: lead.assignedTo || lead.updatedBy || "Leon",
      packageName: lead.dealPackage || "Google Maps Review Lẻ - 50 Reviews",
      dealValue: Number(lead.dealValue) || 0,
      paymentStatus: extra.paymentStatus || lead.paymentStatus || "Đã thanh toán",
      googleMapsUrl: extra.googleMapsUrl || lead.googleMapsUrl || "",
      salesHandoverNotes: handoverNotes || "Khách chốt đơn từ CRM Sale Cold Call chuyển sang.",
      wonAt: lead.wonAt || new Date().toISOString()
    };
  }

  async function pushClosedWonDeal(lead, extra = {}) {
    if (!lead || lead.isDemo || String(lead.id || "").startsWith("DEMO_")) return;
    const payload = buildHandoverPayload(lead, extra);

    // 1. Lưu vào Outbox LocalStorage dùng chung Origin (GitHub Pages / Local)
    try {
      const raw = localStorage.getItem(LS_WON_OUTBOX_KEY);
      const map = raw ? JSON.parse(raw) || {} : {};
      map[lead.id || normalizePhone10(lead.phone)] = payload;
      localStorage.setItem(LS_WON_OUTBOX_KEY, JSON.stringify(map));
    } catch (_) {}

    // 2. Bắn tức thì (< 5ms) qua BroadcastChannel cho tab CRM Vận Hành đang mở
    if (bridgeChannel) {
      try {
        bridgeChannel.postMessage({
          type: "CLOSED_WON_DEAL",
          payload
        });
      } catch (_) {}
    }

    // 3. Bắn thẳng lên Hostinger PHP API (api.php?action=fulfillment_intake) để đồng bộ mọi máy tức thì
    if (window.location.protocol.startsWith("http") && !(window.location.hostname || "").endsWith("github.io")) {
      try {
        fetch("api.php?action=fulfillment_intake", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        }).catch(() => {});
      } catch (_) {}
    }

    // 4. Bắn HTTP Webhook sang cổng 8896 nếu đang chạy Local trên Windows
    if (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost" || window.location.protocol === "file:") {
      try {
        fetch("http://127.0.0.1:8896/api/webhook/closed-deal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        }).catch(() => {});
      } catch (_) {}
    }
  }

  async function revokeClosedWonDeal(lead) {
    if (!lead) return;
    const extId = String(lead.id || "").trim();
    const normPhone = normalizePhone10(lead.phone);

    // 1. Xóa ngay khỏi Outbox & Status Map trên LocalStorage
    try {
      const rawOut = localStorage.getItem(LS_WON_OUTBOX_KEY);
      if (rawOut) {
        const outMap = JSON.parse(rawOut) || {};
        if (extId) delete outMap[extId];
        if (normPhone) delete outMap[normPhone];
        for (const k of Object.keys(outMap)) {
          const it = outMap[k];
          if (it && ((extId && it.external_lead_id === extId) || (normPhone && normalizePhone10(it.phone) === normPhone))) {
            delete outMap[k];
          }
        }
        localStorage.setItem(LS_WON_OUTBOX_KEY, JSON.stringify(outMap));
      }
    } catch (_) {}

    try {
      const rawSt = localStorage.getItem(LS_FULFILLMENT_STATUS_MAP);
      if (rawSt) {
        const stMap = JSON.parse(rawSt) || {};
        if (extId) delete stMap["id:" + extId];
        if (normPhone) delete stMap["phone:" + normPhone];
        localStorage.setItem(LS_FULFILLMENT_STATUS_MAP, JSON.stringify(stMap));
      }
    } catch (_) {}

    // 2. Bắn tín hiệu gỡ tức thì (< 5ms) sang tab CRM Nội Bộ đang mở
    if (bridgeChannel) {
      try {
        bridgeChannel.postMessage({
          type: "REVOKE_CLOSED_WON_DEAL",
          external_lead_id: extId,
          phone: normPhone
        });
      } catch (_) {}
    }

    // 3. Gọi API thu hồi hồ sơ trên Server đồng bộ Online & cổng 8896 Nội Bộ
    const revokePayload = JSON.stringify({ external_lead_id: extId, phone: normPhone });
    try {
      const srvBase = (window.NailCRMDB && typeof window.NailCRMDB.getServerBaseUrl === "function")
        ? (window.NailCRMDB.getServerBaseUrl() || "").trim().replace(/\/+$/, "")
        : "";
      const isGhPages = (window.location.hostname || "").endsWith("github.io");
      if (srvBase) {
        fetch(`${srvBase}/api/fulfillment-revoke`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: revokePayload
        }).catch(() => {});
      } else if (!isGhPages && window.location.protocol !== "file:") {
        fetch("/api/fulfillment-revoke", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: revokePayload
        }).catch(() => {});
      }
    } catch (_) {}

    if (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost" || window.location.protocol === "file:") {
      try {
        fetch("http://127.0.0.1:8896/api/webhook/revoke-deal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: revokePayload
        }).catch(() => {});
      } catch (_) {}
    }
  }

  function readSharedStatusMap() {
    try {
      const raw = localStorage.getItem(LS_FULFILLMENT_STATUS_MAP);
      if (raw) return JSON.parse(raw) || {};
    } catch (_) {}
    return {};
  }

  function getFulfillmentStatus(lead) {
    if (!lead) return null;
    const map = readSharedStatusMap();
    const normPhone = normalizePhone10(lead.phone);
    const fromMap =
      (lead.id && map["id:" + lead.id]) ||
      (normPhone && map["phone:" + normPhone]) ||
      null;

    if (fromMap && lead.fulfillment) {
      return (fromMap.updatedAt || "") >= (lead.fulfillment.updatedAt || "")
        ? fromMap
        : lead.fulfillment;
    }
    return fromMap || lead.fulfillment || null;
  }

  function renderFulfillmentBadgeHtml(lead, isCompactTable = true) {
    if (!lead || lead.status !== "won") return "";
    const st = getFulfillmentStatus(lead);
    const targetRef = (st && st.fulfillmentId) || lead.id || normalizePhone10(lead.phone);
    const openUrl = getFulfillmentAppUrl(targetRef);

    if (!st) {
      return `
        <div style="margin-top:5px;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 9px;border-radius:9px;background:#F0F9FF;border:1px solid #BAE6FD;font-size:12px;font-weight:700;color:#0369A1;">
          <span>🚀 Đã nối sang CRM Vận Hành</span>
          <a href="${escapeHtmlSafe(openUrl)}" target="_blank" rel="noopener" style="color:#1D39CF;text-decoration:none;font-weight:800;">Mở thẻ Vận hành ↗</a>
        </div>
      `;
    }

    const stageBg =
      st.stage === "active"
        ? "background:#ECFDF5;border-color:#A7F3D0;color:#065F46;"
        : st.stage === "setup"
        ? "background:#EEF2FF;border-color:#C7D2FE;color:#3730A3;"
        : "background:#F0F9FF;border-color:#BAE6FD;color:#075985;";

    const payText = st.paymentStatus === "Đã thanh toán" ? "✓ Đã TT" : "⏳ Chờ TT";
    const taskText = `${st.completedTasks || 0}/${st.totalTasks || 0} việc`;
    const ratingText = st.currentRating > 0 ? ` • ⭐ ${st.currentRating}` : "";
    const posText = st.shippingStatus ? ` • POS: ${escapeHtmlSafe(st.shippingStatus)}` : "";
    const warnText = st.isExpiringRed
      ? ` • 🔴 Còn ${st.daysUntilExpiry}d`
      : st.isStagnantOrange
      ? " • 🟠 Đang nghẽn"
      : "";

    return `
      <div style="margin-top:5px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;padding:${isCompactTable ? "5px 9px" : "8px 11px"};border-radius:10px;border:1px solid;${stageBg}font-size:12px;font-weight:700;">
        <span>🚀 ${escapeHtmlSafe(st.stageLabel || "Vận hành")} • ${payText} • ${taskText}${ratingText}${posText}${warnText}</span>
        <a href="${escapeHtmlSafe(openUrl)}" target="_blank" rel="noopener" onclick="event.stopPropagation();" style="color:#1D39CF;text-decoration:underline;font-weight:800;white-space:nowrap;">Xem tiến độ ↗</a>
      </div>
    `;
  }

  function initChannel() {
    if (typeof window.BroadcastChannel === "function") {
      bridgeChannel = new BroadcastChannel("simple_crm_bridge_v1");
      bridgeChannel.onmessage = (event) => {
        const msg = event.data;
        if (!msg) return;
        if (msg.type === "FULFILLMENT_STATUS_UPDATED" && msg.snapshot) {
          if (typeof reverseUpdateListener === "function") {
            reverseUpdateListener(msg.snapshot);
          }
        } else if (msg.type === "FULFILLMENT_STATUS_FULL_SYNC") {
          if (typeof reverseUpdateListener === "function") {
            reverseUpdateListener(null);
          }
        }
      };
    }

    window.addEventListener("storage", (e) => {
      if (e.key === LS_FULFILLMENT_STATUS_MAP && typeof reverseUpdateListener === "function") {
        reverseUpdateListener(null);
      }
    });

    // Cập nhật link cho nút Header "🚀 CRM Vận Hành"
    const bindHeaderBtn = () => {
      const btn = document.getElementById("btnOpenFulfillmentHeader");
      if (btn) {
        btn.addEventListener("click", () => {
          window.open(getFulfillmentAppUrl(), "_blank", "noopener");
        });
      }
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", bindHeaderBtn);
    } else {
      bindHeaderBtn();
    }
  }

  initChannel();

  window.NailFulfillmentBridge = {
    getFulfillmentAppUrl,
    pushClosedWonDeal,
    revokeClosedWonDeal,
    getFulfillmentStatus,
    renderFulfillmentBadgeHtml,
    onReverseUpdate: (fn) => {
      reverseUpdateListener = fn;
    }
  };
})();
