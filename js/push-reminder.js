// ==========================================================================
// NailFlow CRM — Callback Push Notification & Audio Chime Reminder Engine
// Tự động quét khách hàng có lịch hẹn gọi lại (followUpAt) và bắn Thông báo đẩy
// (OS Browser Notification + Service Worker + In-App Alert Card + Chuông báo)
// ==========================================================================
(function () {
  "use strict";

  const LS_PUSH_SETTINGS = "nailflow_push_settings_v1";
  const LS_NOTIFIED_LOG = "nailflow_push_notified_v1";

  let settings = {
    enabled: true,
    soundEnabled: true,
    preAlert5Min: true
  };

  let notifiedMap = {}; // key: `${leadId}|${followUpAt}|${kind}` -> timestamp
  let swRegistration = null;
  let getLeadsFn = null;
  let onOpenLeadFn = null;
  let onSnoozeLeadFn = null;
  let onStatusRenderFn = null;
  let checkTimer = null;
  let audioCtx = null;

  function loadStorage() {
    try {
      const rawSet = localStorage.getItem(LS_PUSH_SETTINGS);
      if (rawSet) {
        settings = Object.assign(settings, JSON.parse(rawSet));
      }
    } catch (e) {}
    try {
      const rawNotif = localStorage.getItem(LS_NOTIFIED_LOG);
      if (rawNotif) {
        notifiedMap = JSON.parse(rawNotif) || {};
        // Dọn dẹp log cũ quá 3 ngày để nhẹ bộ nhớ
        const cutoff = Date.now() - 3 * 86400 * 1000;
        for (const k of Object.keys(notifiedMap)) {
          if (notifiedMap[k] < cutoff) delete notifiedMap[k];
        }
      }
    } catch (e) {}
  }

  function saveSettings() {
    try {
      localStorage.setItem(LS_PUSH_SETTINGS, JSON.stringify(settings));
    } catch (e) {}
    if (typeof onStatusRenderFn === "function") onStatusRenderFn(getStatus());
  }

  function saveNotifiedMap() {
    try {
      localStorage.setItem(LS_NOTIFIED_LOG, JSON.stringify(notifiedMap));
    } catch (e) {}
  }

  async function registerServiceWorkerIfSupported() {
    if (!("serviceWorker" in navigator)) return null;
    if (window.location.protocol !== "https:" && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
      return null;
    }
    try {
      swRegistration = await navigator.serviceWorker.register("sw.js");
      navigator.serviceWorker.addEventListener("message", (event) => {
        const msg = event.data;
        if (msg && msg.type === "NAILFLOW_NOTIFICATION_ACTION" && msg.leadId) {
          if (msg.action === "snooze10" && typeof onSnoozeLeadFn === "function") {
            onSnoozeLeadFn(msg.leadId, 10);
          } else if (typeof onOpenLeadFn === "function") {
            onOpenLeadFn(msg.leadId);
          }
        }
      });
      return swRegistration;
    } catch (e) {
      return null;
    }
  }

  function getBrowserPermission() {
    if (!("Notification" in window)) return "unsupported";
    return Notification.permission; // "granted" | "denied" | "default"
  }

  async function requestPermission() {
    if (!("Notification" in window)) {
      return "unsupported";
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm === "granted") {
        settings.enabled = true;
        saveSettings();
      } else {
        if (typeof onStatusRenderFn === "function") onStatusRenderFn(getStatus());
      }
      return perm;
    } catch (e) {
      return getBrowserPermission();
    }
  }

  // Tạo âm báo chuông nhẹ nhàng chuẩn CRM bằng Web Audio API (không cần file mp3 ngoài)
  function playReminderChime() {
    if (!settings.soundEnabled) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!audioCtx) audioCtx = new AudioContextClass();
      if (audioCtx.state === "suspended") {
        audioCtx.resume();
      }
      const now = audioCtx.currentTime;
      const notes = [587.33, 880.0]; // D5 -> A5 tươi sáng, dễ chịu
      notes.forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.14);
        gain.gain.setValueAtTime(0.001, now + idx * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.14 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.42);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.14);
        osc.stop(now + idx * 0.14 + 0.45);
      });
    } catch (e) {}
  }

  async function dispatchOSNotification(title, body, leadId, tagKey) {
    if (!settings.enabled || !("Notification" in window) || Notification.permission !== "granted") {
      return false;
    }
    const options = {
      body: body,
      icon: "assets/logo.webp",
      badge: "assets/logo.webp",
      tag: tagKey || `simplecrm_${leadId}_${Date.now()}`,
      renotify: true,
      requireInteraction: true,
      data: { leadId: leadId }
    };

    try {
      if (swRegistration && swRegistration.showNotification) {
        await swRegistration.showNotification(title, Object.assign({}, options, {
          actions: [
            { action: "open", title: "📞 Mở & Gọi ngay" },
            { action: "snooze10", title: "💤 Hoãn 10 phút" }
          ]
        }));
        return true;
      }
    } catch (e) {}

    try {
      const n = new Notification(title, options);
      n.onclick = () => {
        window.focus();
        n.close();
        if (leadId && typeof onOpenLeadFn === "function") {
          onOpenLeadFn(leadId);
        }
      };
      return true;
    } catch (e) {
      return false;
    }
  }

  function renderInAppPushCard({ lead, kind, dueTimeLabel }) {
    const stack = document.getElementById("pushAlertStack");
    if (!stack) return;

    const existingCard = stack.querySelector(`[data-alert-lead="${CSS.escape(lead.id)}"]`);
    if (existingCard) existingCard.remove();

    const isPre = kind === "pre5";
    const card = document.createElement("div");
    card.className = `push-alert-card ${isPre ? "push-pre" : "push-due"}`;
    card.dataset.alertLead = lead.id;

    const formattedPhone = lead._formattedPhone || window.NailAreaEngine.formatUSPhone(lead.phone);
    const titleText = isPre ? "⏳ Sắp đến giờ hẹn gọi lại (5 phút)" : "🔔 ĐẾN GIỜ GỌI LẠI KHÁCH HÀNG!";
    const salonTitle = lead.salonName || `Khách hàng #${lead.orderIndex}`;
    const ownerSub = [lead.ownerName ? `👤 ${lead.ownerName}` : "", lead.email ? `✉️ ${lead.email}` : ""].filter(Boolean).join(" • ");
    const latestNote = lead.callLogs && lead.callLogs.length > 0 ? lead.callLogs[0].note : "Đã đặt lịch hẹn gọi lại";

    const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

    card.innerHTML = `
      <div class="push-alert-head">
        <span class="push-alert-badge">${esc(titleText)}</span>
        <span class="push-alert-time">${esc(dueTimeLabel)}</span>
      </div>
      <div class="push-alert-salon">${esc(salonTitle)}</div>
      <div class="push-alert-phone">${esc(formattedPhone)} <span class="push-raw">(${esc(lead.phone)})</span></div>
      ${ownerSub ? `<div class="push-alert-owner">${esc(ownerSub)}</div>` : ""}
      <div class="push-alert-note">${esc(latestNote)}</div>
      <div class="push-alert-actions">
        <button type="button" class="btn-push-call" data-paction="open">📞 Mở &amp; Gọi ngay</button>
        <button type="button" class="btn-push-snooze" data-paction="snooze">💤 Hoãn 10p</button>
        <button type="button" class="btn-push-dismiss" data-paction="dismiss" title="Đóng thông báo">✓ Đã xem</button>
      </div>
    `;

    card.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-paction]");
      if (!btn) return;
      const act = btn.dataset.paction;
      card.remove();
      if (act === "open" && typeof onOpenLeadFn === "function") {
        onOpenLeadFn(lead.id);
      } else if (act === "snooze" && typeof onSnoozeLeadFn === "function") {
        onSnoozeLeadFn(lead.id, 10);
      }
    });

    stack.prepend(card);
  }

  function scanScheduledCallbacks() {
    if (!settings.enabled || typeof getLeadsFn !== "function") return;
    const leads = getLeadsFn() || [];
    const nowMs = Date.now();

    for (let i = 0; i < leads.length; i++) {
      const l = leads[i];
      if (!l.followUpAt || l.status === "won" || l.status === "lost") continue;

      const dueDate = new Date(l.followUpAt);
      const dueMs = dueDate.getTime();
      if (isNaN(dueMs)) continue;

      const diffMs = dueMs - nowMs;
      const hhmm = l.followUpAt.slice(11, 16) || "";
      const formattedPhone = l._formattedPhone || window.NailAreaEngine.formatUSPhone(l.phone);
      const salonDisplay = l.salonName ? `${l.salonName}${l.ownerName ? " (" + l.ownerName + ")" : ""}` : formattedPhone;
      const latestNote = l.callLogs && l.callLogs.length > 0 ? l.callLogs[0].note : "Đến lịch hẹn gọi lại";

      // 1. Thông báo đúng giờ hẹn (hoặc trễ trong vòng 4 tiếng chưa báo lần nào)
      const dueKey = `${l.id}|${l.followUpAt}|due`;
      if (diffMs <= 0 && diffMs >= -4 * 3600 * 1000 && !notifiedMap[dueKey]) {
        notifiedMap[dueKey] = nowMs;
        saveNotifiedMap();

        playReminderChime();
        renderInAppPushCard({ lead: l, kind: "due", dueTimeLabel: `Hẹn lúc ${hhmm}` });
        dispatchOSNotification(
          `🔔 ĐẾN GIỜ GỌI LẠI: ${salonDisplay}`,
          `SĐT: ${formattedPhone}${l.email ? " • " + l.email : ""}\nGhi chú: ${latestNote}`,
          l.id,
          dueKey
        );
      }
      // 2. Thông báo nhắc sớm trước 5 phút
      else if (settings.preAlert5Min && diffMs > 0 && diffMs <= 5 * 60 * 1000) {
        const preKey = `${l.id}|${l.followUpAt}|pre5`;
        if (!notifiedMap[preKey] && !notifiedMap[dueKey]) {
          notifiedMap[preKey] = nowMs;
          saveNotifiedMap();

          playReminderChime();
          renderInAppPushCard({ lead: l, kind: "pre5", dueTimeLabel: `Hẹn lúc ${hhmm}` });
          dispatchOSNotification(
            `⏳ Còn 5 phút đến hẹn: ${salonDisplay}`,
            `SĐT: ${formattedPhone} (Hẹn ${hhmm})\nGhi chú: ${latestNote}`,
            l.id,
            preKey
          );
        }
      }
    }
  }

  async function sendTestNotification(sampleLead) {
    if (getBrowserPermission() === "default") {
      await requestPermission();
    }
    playReminderChime();
    const fakeLead = sampleLead || {
      id: "DEMO_01",
      orderIndex: 1,
      phone: "7145550101",
      _formattedPhone: "(714) 555-0101",
      salonName: "Luxury Bolsa Nails & Spa",
      ownerName: "Chị Hương (Tracy)",
      email: "tracy.bolsanails@gmail.com",
      callLogs: [{ note: "Đây là thông báo đẩy kiểm thử — Hệ thống nhắc lịch gọi lại đang hoạt động tốt!" }]
    };

    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    renderInAppPushCard({ lead: fakeLead, kind: "due", dueTimeLabel: `Test ${hhmm}` });
    await dispatchOSNotification(
      `🔔 [TEST] ĐẾN GIỜ GỌI LẠI: ${fakeLead.salonName || fakeLead._formattedPhone}`,
      `SĐT: ${fakeLead._formattedPhone || fakeLead.phone} • Hệ thống Thông báo đẩy Simple CRM đã sẵn sàng!`,
      fakeLead.id,
      `test_${Date.now()}`
    );
  }

  function clearNotificationHistoryForLead(leadId) {
    let changed = false;
    for (const k of Object.keys(notifiedMap)) {
      if (k.startsWith(leadId + "|")) {
        delete notifiedMap[k];
        changed = true;
      }
    }
    if (changed) saveNotifiedMap();
  }

  function getStatus() {
    return {
      permission: getBrowserPermission(),
      enabled: settings.enabled,
      soundEnabled: settings.soundEnabled,
      preAlert5Min: settings.preAlert5Min
    };
  }

  function updateSettings(partial) {
    settings = Object.assign(settings, partial);
    saveSettings();
    if (settings.enabled) scanScheduledCallbacks();
  }

  async function init(opts) {
    const o = opts || {};
    getLeadsFn = o.getLeads;
    onOpenLeadFn = o.onOpenLead;
    onSnoozeLeadFn = o.onSnoozeLead;
    onStatusRenderFn = o.onStatusChange;

    loadStorage();
    await registerServiceWorkerIfSupported();

    if (typeof onStatusRenderFn === "function") {
      onStatusRenderFn(getStatus());
    }

    if (checkTimer) clearInterval(checkTimer);
    checkTimer = setInterval(scanScheduledCallbacks, 10000);
    // Quét lần đầu sau 1.5s khi trang ổn định
    setTimeout(scanScheduledCallbacks, 1500);
  }

  window.NailPushReminder = {
    init,
    getStatus,
    requestPermission,
    updateSettings,
    sendTestNotification,
    scanScheduledCallbacks,
    clearNotificationHistoryForLead
  };
})();
