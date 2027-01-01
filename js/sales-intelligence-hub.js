// ==========================================================================
// Simple CRM Cold Call — Sales Intelligence, Email Tracking & Commission Hub
//   1. ✉️ Đồng bộ Email 2 chiều Hostinger + Theo dõi Mở thư & Nhấp Link tức thì (Live Push)
//   2. 🟠 Liên kết nút Nhắn tin trực tiếp với App RingCentral Desktop (rcapp://r/sms)
//   3. 🛟 Next-Best-Action & Deal Risk AI: Cảnh báo sớm đơn sắp rớt + Gợi ý thời điểm & kênh cứu đơn tối ưu
//   4. 💸 Bộ đếm Hoa hồng tự động gắn với đơn Đã thu tiền (Cho phép chỉnh sửa thủ công toàn diện)
// ==========================================================================
(function () {
  "use strict";

  const LS_TRACK_REV = "simplecrm_mail_track_rev_v1";
  const LS_SEEN_INBOUND_MAIL = "simplecrm_seen_inbound_mail_v1";
  const LS_UNREAD_REPLIES = "simplecrm_unread_mail_replies_v1";
  const LS_REPLY_PUSH_ENABLED = "simplecrm_mail_reply_push_enabled_v1";
  const LS_COMMISSION_CFG = "simplecrm_commission_cfg_v1";
  const BASE_DOC_TITLE = document.title || "Simple CRM";
  const replyAlertChannel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("simplecrm_mail_reply_alerts_v1") : null;

  let bridge = null;
  let endpoints = {
    checked: false,
    trackFeedUrl: "",
    readMailBodyUrl: "",
    inboxUrl: "",
    commCfgUrl: ""
  };

  let trackedMessages = [];
  let unreadReplies = [];
  let replyPushEnabled = true;
  let lastTrackRevision = 0;
  let trackPollTimer = null;
  let inboxSyncTimer = null;
  let isCheckingInboxNow = false;
  let audioCtx = null;

  let commSettings = {
    defaultRatePct: 10,
    monthlyGoalUsd: 1000,
    repRates: {},
    manualAdjustments: [],
    updatedAt: ""
  };
  let commModalFilter = {
    period: "month", // "month" | "today" | "all"
    rep: "__ALL__"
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

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function fmtDateTimeShort(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function fmtUsd(num, allowDecimals) {
    const val = Number(num) || 0;
    const hasDec = allowDecimals && Math.abs(val - Math.round(val)) >= 0.01;
    return "$" + val.toLocaleString("en-US", {
      minimumFractionDigits: hasDec ? 2 : 0,
      maximumFractionDigits: hasDec ? 2 : 0
    });
  }

  function parseTimestampMs(val) {
    if (!val) return 0;
    if (typeof val === "number" && isFinite(val)) return val;
    const s = String(val).trim();
    if (/^\d{10,}$/.test(s)) return Number(s);
    const p = Date.parse(s);
    return isNaN(p) ? 0 : p;
  }

  function extractCleanEmail(rawStr) {
    const m = String(rawStr || "").match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
    return m ? m[1].toLowerCase() : "";
  }

  async function detectHubEndpoints() {
    if (endpoints.checked && endpoints.trackFeedUrl) return endpoints;
    if (window.location.protocol === "file:") {
      endpoints.checked = true;
      return endpoints;
    }
    const candidates = [
      {
        ping: "/api/mail-status",
        track: "/api/mail-tracking-feed",
        readBody: "/api/mail-inbox",
        inbox: "/api/mail-inbox",
        comm: "/api/commission-settings"
      },
      {
        ping: "api.php?action=mail_status",
        track: "api.php?action=mail_tracking_feed",
        readBody: "api.php?action=mail_read_body",
        inbox: "api.php?action=mail_inbox",
        comm: "api.php?action=commission_settings"
      }
    ];
    for (const c of candidates) {
      try {
        const res = await fetch(c.ping, { cache: "no-store" });
        if (res.ok) {
          endpoints = {
            checked: true,
            trackFeedUrl: c.track,
            readMailBodyUrl: c.readBody,
            inboxUrl: c.inbox,
            commCfgUrl: c.comm
          };
          return endpoints;
        }
      } catch (_) {}
    }
    endpoints.checked = true;
    return endpoints;
  }

  function playHotSignalChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtx) audioCtx = new AudioCtx();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      const now = audioCtx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        const t = now + idx * 0.09;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.exponentialRampToValueAtTime(0.13, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(t);
        osc.stop(t + 0.36);
      });
    } catch (_) {}
  }

  function playCustomerReplyChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtx) audioCtx = new AudioCtx();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      const now = audioCtx.currentTime;
      // Âm báo 3 nốt trong trẻo đặc trưng cho Email khách phản hồi (F5 -> A5 -> C6)
      [698.46, 880.0, 1046.5].forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "triangle";
        const t = now + idx * 0.11;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(t);
        osc.stop(t + 0.45);
      });
    } catch (_) {}
  }

  async function fireDesktopAlert(title, body, leadId, extraOpts) {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const opts = extraOpts || {};
    const notifOptions = {
      body,
      icon: "assets/logo.webp",
      badge: "assets/logo.webp",
      tag: opts.tag || `simplecrm_hot_${leadId || "mail"}_${Date.now()}`,
      renotify: true,
      requireInteraction: Boolean(opts.requireInteraction),
      data: { leadId: leadId || "", replyEmail: opts.replyEmail || "", replySubject: opts.replySubject || "" }
    };
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && typeof reg.showNotification === "function") {
          await reg.showNotification(title, notifOptions);
          return;
        }
      }
    } catch (_) {}
    try {
      const n = new Notification(title, notifOptions);
      n.onclick = () => {
        try { window.focus(); } catch (_) {}
        n.close();
        if (opts.onClick) {
          opts.onClick();
        } else if (opts.replyEmail && bridge && bridge.openHostingerMail) {
          bridge.openHostingerMail({
            leadId: leadId || null,
            mode: "compose",
            toEmail: opts.replyEmail,
            subjectOverride: formatReplySubject(opts.replySubject)
          });
        } else if (leadId && bridge && bridge.openCallDrawer) {
          bridge.openCallDrawer(leadId);
        }
      };
    } catch (_) {}
  }

  function formatReplySubject(subj) {
    const clean = String(subj || "").trim();
    if (!clean || clean === "(Không tiêu đề)") return "Re: Simple Marketing US";
    return /^re:/i.test(clean) ? clean : `Re: ${clean}`;
  }

  function isIgnoredSystemSender(emailAddr) {
    const em = String(emailAddr || "").trim().toLowerCase();
    if (!em || em === "info@simplemarketingus.com") return true;
    return /^(no-?reply|donotreply|do-not-reply|mailer-daemon|postmaster|bounce|notifications?|newsletter|updates|automated|support@hostinger|billing@hostinger)/i.test(em);
  }

  function stripSubjectPrefix(subj) {
    return String(subj || "").replace(/^\s*((re|fwd|fw)\s*:\s*)+/i, "").trim().toLowerCase();
  }

  function findLeadForInboundEmail(fromEmail, subjectStr) {
    const byDirect = findLeadByIdOrEmail("", fromEmail);
    if (byDirect) return byDirect;
    const cleanFrom = extractCleanEmail(fromEmail);
    const normSubj = stripSubjectPrefix(subjectStr);
    if (Array.isArray(trackedMessages) && trackedMessages.length > 0) {
      for (const m of trackedMessages) {
        if (!m) continue;
        if (cleanFrom && extractCleanEmail(m.to) === cleanFrom) {
          const hit = findLeadByIdOrEmail(m.leadId, m.to);
          if (hit) return hit;
        }
        if (normSubj && normSubj.length >= 8 && stripSubjectPrefix(m.subject) === normSubj) {
          const hit = findLeadByIdOrEmail(m.leadId, m.to);
          if (hit) return hit;
        }
      }
    }
    return null;
  }

  function loadUnreadRepliesLocal() {
    try {
      const savedPref = localStorage.getItem(LS_REPLY_PUSH_ENABLED);
      replyPushEnabled = savedPref === null ? true : savedPref !== "0";
      const raw = localStorage.getItem(LS_UNREAD_REPLIES);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) unreadReplies = arr.slice(0, 40);
      }
    } catch (_) {}
    renderUnreadReplyBadges();
  }

  function saveUnreadRepliesLocal(broadcast) {
    try {
      localStorage.setItem(LS_UNREAD_REPLIES, JSON.stringify(unreadReplies.slice(0, 40)));
    } catch (_) {}
    renderUnreadReplyBadges();
    if (broadcast && replyAlertChannel) {
      try { replyAlertChannel.postMessage({ type: "UNREAD_REPLIES_SYNC", items: unreadReplies.slice(0, 40) }); } catch (_) {}
    }
  }

  function addUnreadReplyEntry(entry) {
    if (!entry || !entry.key) return;
    if (unreadReplies.some((r) => r.key === entry.key)) return;
    unreadReplies.unshift(Object.assign({ read: false }, entry));
    if (unreadReplies.length > 40) unreadReplies.length = 40;
    saveUnreadRepliesLocal(true);
  }

  function markReplyRead(replyKey) {
    let changed = false;
    for (const r of unreadReplies) {
      if (!replyKey || r.key === replyKey) {
        if (!r.read) {
          r.read = true;
          changed = true;
        }
      }
    }
    if (changed) saveUnreadRepliesLocal(true);
  }

  function renderUnreadReplyBadges() {
    const activeUnread = unreadReplies.filter((r) => !r.read);
    const cnt = activeUnread.length;

    // 1. Gắn huy hiệu đỏ nổi trên nút "✉️ Mail Hostinger" ở thanh điều hướng trái
    const mailBtn = document.getElementById("btnOpenMailHeader");
    if (mailBtn) {
      let badge = document.getElementById("mailReplyUnreadBadge");
      if (!badge) {
        badge = document.createElement("span");
        badge.id = "mailReplyUnreadBadge";
        badge.className = "mail-reply-unread-badge";
        badge.hidden = true;
        mailBtn.appendChild(badge);
      }
      badge.hidden = cnt === 0;
      badge.textContent = cnt > 99 ? "99+" : String(cnt);
      badge.title = cnt > 0 ? `Có ${cnt} phản hồi Email mới từ khách hàng!` : "";
      mailBtn.classList.toggle("has-unread-mail-reply", cnt > 0);
    }

    // 2. Nhấp nháy số phản hồi trên tiêu đề tab trình duyệt để Sale nhận biết ngay khi ở tab khác
    if (cnt > 0) {
      document.title = `(${cnt}) 📩 Khách phản hồi Email — Simple CRM`;
    } else if (document.title.includes("Khách phản hồi Email")) {
      document.title = BASE_DOC_TITLE;
    }

    // 3. Banner danh sách phản hồi mới ngay đầu cửa sổ Mail Hostinger
    renderMailModalUnreadBanner(activeUnread);
    updateReplyPushPermissionLabels();
  }

  function renderMailModalUnreadBanner(activeUnread) {
    const mailCard = document.querySelector("#mailModalBackdrop .mail-composer-card");
    const tabsBar = document.getElementById("mailCenterTabs");
    if (!mailCard || !tabsBar) return;

    let banner = document.getElementById("mailUnreadRepliesBanner");
    if (!activeUnread || activeUnread.length === 0) {
      if (banner) banner.hidden = true;
      return;
    }
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "mailUnreadRepliesBanner";
      banner.className = "mail-unread-replies-banner";
      tabsBar.insertAdjacentElement("afterend", banner);
      banner.addEventListener("click", (e) => {
        if (e.target.closest("#btnMarkAllRepliesRead")) {
          markReplyRead("");
          return;
        }
        const repBtn = e.target.closest("[data-banner-reply-key]");
        if (repBtn) {
          const k = repBtn.getAttribute("data-banner-reply-key");
          const item = unreadReplies.find((x) => x.key === k);
          markReplyRead(k);
          if (item && bridge && bridge.openHostingerMail) {
            bridge.openHostingerMail({
              leadId: item.leadId || null,
              mode: "compose",
              toEmail: item.fromEmail,
              subjectOverride: formatReplySubject(item.subject)
            });
          }
        }
      });
    }
    banner.hidden = false;
    banner.innerHTML = `
      <div class="murb-head">
        <strong>📩 ${activeUnread.length} Khách Hàng Vừa Phản Hồi Email!</strong>
        <button type="button" class="btn btn-ghost btn-xs" id="btnMarkAllRepliesRead">✓ Đánh dấu đã đọc tất cả</button>
      </div>
      <div class="murb-list">
        ${activeUnread.slice(0, 4).map((r) => `
          <div class="murb-item">
            <div class="murb-meta">
              <strong>${esc(r.salonName || r.fromEmail)}</strong>
              <span>— ${esc(r.subject || "(Không tiêu đề)")}</span>
              <small>(${esc(fmtDateTimeShort(r.at))})</small>
            </div>
            <button type="button" class="btn btn-primary-save btn-xs" data-banner-reply-key="${esc(r.key)}">✉️ Trả lời ngay</button>
          </div>
        `).join("")}
      </div>
    `;
  }

  function updateReplyPushPermissionLabels() {
    const perm = ("Notification" in window) ? Notification.permission : "unsupported";
    const statusText = !replyPushEnabled
      ? "🔕 Thông báo phản hồi Email: Đang tắt"
      : perm === "granted"
      ? "🔔 Thông báo phản hồi Email: Đang bật (OS + Trong App)"
      : perm === "denied"
      ? "⚠️ Trình duyệt chặn OS Push (Đang bật Thông báo nổi trong App)"
      : "🔔 Bật Thông báo đẩy Desktop khi khách phản hồi Email";
    document.querySelectorAll("[data-email-reply-push-toggle]").forEach((btn) => {
      btn.textContent = statusText;
      btn.classList.toggle("is-active", replyPushEnabled && perm === "granted");
    });
  }

  async function toggleOrEnableEmailReplyPush() {
    if ("Notification" in window && Notification.permission === "default") {
      try {
        const perm = await Notification.requestPermission();
        replyPushEnabled = true;
        try { localStorage.setItem(LS_REPLY_PUSH_ENABLED, "1"); } catch (_) {}
        updateReplyPushPermissionLabels();
        if (bridge && bridge.toast) {
          bridge.toast(
            perm === "granted"
              ? "✅ Đã bật Thông báo đẩy Desktop + Chuông báo ngay khi khách hàng trả lời Email!"
              : "ℹ️ Đã bật Thông báo nổi trong ứng dụng khi khách trả lời Email."
          );
        }
        return;
      } catch (_) {}
    }
    replyPushEnabled = !replyPushEnabled;
    try { localStorage.setItem(LS_REPLY_PUSH_ENABLED, replyPushEnabled ? "1" : "0"); } catch (_) {}
    updateReplyPushPermissionLabels();
    if (bridge && bridge.toast) {
      bridge.toast(replyPushEnabled ? "🔔 Đã BẬT thông báo đẩy khi khách phản hồi Email." : "🔕 Đã tạm tắt thông báo đẩy phản hồi Email.");
    }
  }

  function findLeadByIdOrEmail(leadId, emailAddr) {
    if (!bridge) return null;
    if (leadId && bridge.getLeadById) {
      const byId = bridge.getLeadById(leadId);
      if (byId) return byId;
    }
    const cleanEm = extractCleanEmail(emailAddr);
    if (!cleanEm || !bridge.getAllLeads) return null;
    const all = bridge.getAllLeads() || [];
    for (let i = 0; i < all.length; i++) {
      if (all[i].email && String(all[i].email).trim().toLowerCase() === cleanEm) {
        return all[i];
      }
    }
    return null;
  }

  // ==========================================================================
  // 1. ĐỒNG BỘ EMAIL 2 CHIỀU & THEO DÕI MỞ THƯ / NHẤP LINK TỨC THÌ
  // ==========================================================================
  function showInstantEmailSignalCard({ lead, kind, subject, detailText, toEmail, replyKey, snippet }) {
    const stack = document.getElementById("pushAlertStack");
    if (!stack) return;

    const card = document.createElement("div");
    const isClick = kind === "click";
    const isReply = kind === "reply";
    const isProposal = kind === "proposal_accepted";
    card.className = "push-alert-card " + (isProposal ? "push-proposal-won" : (isReply ? "push-mail-reply" : "push-mail-hot"));

    const badgeTitle = isProposal
      ? "🎉✍️ KHÁCH VỪA KÝ TAY CHỐT ĐƠN ONLINE!"
      : (isClick
        ? "🔗🔥 KHÁCH VỪA NHẤP VÀO LINK TRONG EMAIL!"
        : (isReply ? "📩🔥 KHÁCH HÀNG VỪA PHẢN HỒI EMAIL!" : "👁️🔥 KHÁCH VỪA MỞ EMAIL CỦA BẠN!"));
    const salonTitle = (lead && (lead.salonName || lead._formattedPhone)) || toEmail || "Khách hàng";
    const phoneInfo = lead ? `${lead._formattedPhone || lead.phone}` : (toEmail ? toEmail : "");

    card.innerHTML = `
      <div class="push-alert-head">
        <span class="push-alert-badge ${isProposal ? "is-proposal-won" : (isReply ? "is-mail-reply" : "is-mail-hot")}">${esc(badgeTitle)}</span>
        <span class="push-alert-time">Vừa xong</span>
      </div>
      <div class="push-alert-salon">${esc(salonTitle)} ${phoneInfo && phoneInfo !== salonTitle ? `<span class="push-raw">(${esc(phoneInfo)})</span>` : ""}</div>
      <div class="push-alert-note">
        <strong>${isProposal ? "Gói chốt:" : "Tiêu đề:"}</strong> ${esc(subject || "(Không tiêu đề)")}
        ${detailText ? `<br/>${esc(detailText)}` : ""}
        ${snippet ? `<div class="push-reply-snippet">“${esc(snippet)}”</div>` : ""}
      </div>
      <div class="push-alert-actions">
        ${isReply ? `<button type="button" class="btn-push-reply-now" data-mhot-act="reply_now" data-lead-id="${esc(lead ? lead.id : "")}" data-reply-email="${esc(toEmail || (lead && lead.email) || "")}" data-reply-subj="${esc(subject || "")}" data-reply-key="${esc(replyKey || "")}">✉️ Trả lời ngay</button>` : ""}
        ${isReply ? `<button type="button" class="btn-push-inbox" data-mhot-act="open_inbox" data-reply-key="${esc(replyKey || "")}">📥 Hộp thư</button>` : ""}
        ${lead ? `<button type="button" class="btn-push-call" data-mhot-act="call" data-lead-id="${esc(lead.id)}" data-reply-key="${esc(replyKey || "")}">🟠📞 Gọi RC</button>` : ""}
        ${lead && !isReply && !isProposal ? `<button type="button" class="btn-push-rcsms" data-mhot-act="rcsms" data-lead-id="${esc(lead.id)}">🟠💬 Nhắn RC</button>` : ""}
        ${lead ? `<button type="button" class="btn-push-snooze" data-mhot-act="open" data-lead-id="${esc(lead.id)}" data-reply-key="${esc(replyKey || "")}">📝 Hồ sơ</button>` : ""}
        <button type="button" class="btn-push-dismiss" data-mhot-act="dismiss" data-reply-key="${esc(replyKey || "")}" title="Đánh dấu đã xem">${isReply || isProposal ? "✓ Đã xem" : "✕"}</button>
      </div>
    `;

    card.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-mhot-act]");
      if (!btn) return;
      const act = btn.getAttribute("data-mhot-act");
      const lid = btn.getAttribute("data-lead-id") || "";
      const rEmail = btn.getAttribute("data-reply-email") || "";
      const rSubj = btn.getAttribute("data-reply-subj") || "";
      const rKey = btn.getAttribute("data-reply-key") || "";
      const targetLead = lid && bridge && bridge.getLeadById ? bridge.getLeadById(lid) : null;
      if (rKey) markReplyRead(rKey);
      card.remove();

      if (act === "reply_now" && bridge && bridge.openHostingerMail) {
        bridge.openHostingerMail({
          leadId: targetLead ? targetLead.id : null,
          mode: "compose",
          toEmail: rEmail || (targetLead && targetLead.email) || "",
          subjectOverride: formatReplySubject(rSubj)
        });
      } else if (act === "open_inbox" && bridge && bridge.openHostingerMail) {
        bridge.openHostingerMail({ leadId: targetLead ? targetLead.id : null, mode: "inbox" });
      } else if (act === "call" && targetLead && window.SimpleCRMSalesPowerTools) {
        window.SimpleCRMSalesPowerTools.triggerVoipCall(targetLead, e);
        if (bridge.openCallDrawer) bridge.openCallDrawer(targetLead.id);
      } else if (act === "rcsms" && targetLead && window.SimpleCRMSalesPowerTools) {
        window.SimpleCRMSalesPowerTools.launchRingCentralSmsDirect(targetLead, "", e);
      } else if (act === "open" && targetLead && bridge.openCallDrawer) {
        bridge.openCallDrawer(targetLead.id);
      }
    });

    stack.prepend(card);
    // Phản hồi Email & Khách ký chốt Báo giá GIỮ GHIM trên màn hình cho tới khi Sale bấm xem/trả lời
    if (!isReply && !isProposal) {
      setTimeout(() => {
        if (card.parentNode) card.remove();
      }, 35000);
    }
  }

  async function dispatchCustomerReplyPush({ lead, fromEmail, subject, snippet, msgKey, atIso, isTestOnly }) {
    if (!replyPushEnabled && !isTestOnly) return;
    const nowIso = atIso || new Date().toISOString();
    const key = msgKey || `rep_${fromEmail}_${Date.now()}`;
    const salonLbl = (lead && (lead.salonName || lead._formattedPhone)) || fromEmail || "Khách hàng";

    addUnreadReplyEntry({
      key,
      fromEmail: fromEmail || (lead && lead.email) || "",
      subject: subject || "(Không tiêu đề)",
      snippet: snippet || "",
      leadId: lead ? lead.id : "",
      salonName: salonLbl,
      at: nowIso
    });

    if (lead && !isTestOnly) {
      lead.lastInboundEmailAt = nowIso;
      lead.lastInboundEmailSubject = subject || "(Không tiêu đề)";
      if (!Array.isArray(lead.callLogs)) lead.callLogs = [];
      if (!lead.callLogs.some((lg) => lg.inboundMsgKey === key)) {
        lead.callLogs.unshift({
          id: `log_inmail_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          inboundMsgKey: key,
          at: nowIso,
          by: "Hostinger 2-Way Mail",
          note: `📩 [Khách Trả Lời Email] Từ ${fromEmail} — Tiêu đề: "${subject || ""}"`,
          tags: Array.isArray(lead.tags) ? [...lead.tags] : [],
          stageTo: lead.status,
          isSystemOnly: true
        });
      }
      if (bridge && bridge.persistLead) await bridge.persistLead(lead);
    }

    playCustomerReplyChime();
    showInstantEmailSignalCard({
      lead,
      kind: "reply",
      subject: subject || "(Không tiêu đề)",
      toEmail: fromEmail,
      replyKey: key,
      snippet: snippet || "",
      detailText: isTestOnly
        ? `Mô phỏng phản hồi từ ${fromEmail} — Bấm "✉️ Trả lời ngay" để mở trình soạn thư phản hồi 1 chạm!`
        : `Từ: ${fromEmail} → Hộp thư info@simplemarketingus.com`
    });
    fireDesktopAlert(
      `📩 ${salonLbl} vừa phản hồi Email!`,
      `Tiêu đề: ${subject || "(Không tiêu đề)"}${snippet ? `\n"${snippet}"` : ""}\nBấm để mở & trả lời ngay!`,
      lead ? lead.id : "",
      {
        tag: `simplecrm_reply_${key}`,
        requireInteraction: true,
        replyEmail: fromEmail,
        replySubject: subject || ""
      }
    );
  }

  async function pollEmailTrackingFeed(isInitialBoot) {
    await detectHubEndpoints();
    if (!endpoints.trackFeedUrl) return;

    try {
      const since = isInitialBoot ? 0 : lastTrackRevision;
      const sep = endpoints.trackFeedUrl.includes("?") ? "&" : "?";
      const res = await fetch(`${endpoints.trackFeedUrl}${sep}since=${since}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (!data || !data.ok) return;

      const nextRev = Number(data.revision) || 0;
      if (Array.isArray(data.messages)) {
        trackedMessages = data.messages;
      }

      const savedRev = Number(localStorage.getItem(LS_TRACK_REV) || "0") || 0;
      const events = Array.isArray(data.events) ? data.events : [];

      if (isInitialBoot && savedRev === 0) {
        lastTrackRevision = nextRev;
        try { localStorage.setItem(LS_TRACK_REV, String(nextRev)); } catch (_) {}
        syncTrackedCountsOntoLeads(trackedMessages);
        renderMailTrackingTabIfOpen();
        return;
      }

      const effectiveSince = isInitialBoot ? savedRev : lastTrackRevision;
      const freshEvents = events.filter((ev) => (Number(ev.rev) || 0) > effectiveSince);

      lastTrackRevision = Math.max(lastTrackRevision, nextRev);
      try { localStorage.setItem(LS_TRACK_REV, String(lastTrackRevision)); } catch (_) {}

      syncTrackedCountsOntoLeads(trackedMessages);

      for (const ev of freshEvents) {
        const lead = findLeadByIdOrEmail(ev.leadId, ev.from || ev.to);
        if (ev.type === "proposal_accepted") {
          playCustomerReplyChime();
          const salonLbl = ev.salonName || (lead && (lead.salonName || lead._formattedPhone)) || "Tiệm Nail";
          showInstantEmailSignalCard({
            lead,
            kind: "proposal_accepted",
            subject: ev.subject || `${ev.packageName || "Gói dịch vụ"} ($${Number(ev.dealValue || 0).toLocaleString("en-US")})`,
            toEmail: ev.signerName ? `Người ký: ${ev.signerName}` : salonLbl,
            detailText: `💰 Giá trị $${Number(ev.dealValue || 0).toLocaleString("en-US")} • Đã tự động chuyển sang Closed Won & bàn giao CRM Vận Hành (/crm/ops)!`
          });
          fireDesktopAlert(
            `🎉 ${salonLbl} vừa KÝ TAY CHỐT ĐƠN ONLINE!`,
            `${ev.packageName || ""} ($${Number(ev.dealValue || 0).toLocaleString("en-US")}) — Tự đồng bộ Sale + Ops!`,
            lead ? lead.id : "",
            { tag: `simplecrm_prop_${ev.rev}`, requireInteraction: true }
          );
          if (window.NailCRMDB && typeof window.NailCRMDB.syncNow === "function") {
            try { await window.NailCRMDB.syncNow(); } catch (_) {}
          }
          continue;
        }
        if (ev.type === "reply") {
          await dispatchCustomerReplyPush({
            lead,
            fromEmail: ev.from || ev.to || "owner@nailsalon.com",
            subject: ev.subject,
            snippet: ev.snippet || "",
            msgKey: `trk_reply_${ev.tid}_${ev.rev}`,
            atIso: ev.at || new Date().toISOString(),
            isTestOnly: String(ev.tid || "").startsWith("trk_sim_")
          });
          continue;
        }
        const isClick = ev.type === "click";
        const nowIso = ev.at || new Date().toISOString();

        if (lead) {
          if (isClick) {
            lead.emailClickCount = Math.max(Number(lead.emailClickCount) || 0, Number(ev.clickCount) || 1);
            lead.lastEmailClickedAt = nowIso;
            lead.lastEmailClickedUrl = ev.url || "";
          } else {
            lead.emailOpenCount = Math.max(Number(lead.emailOpenCount) || 0, Number(ev.openCount) || 1);
            lead.lastEmailOpenedAt = nowIso;
          }
          const logNote = isClick
            ? `🔗🔥 [Theo dõi Email] Khách vừa NHẤP VÀO LINK trong Email "${ev.subject || ""}" (${ev.url || ""}) — Gọi chốt ngay!`
            : `👁️ [Theo dõi Email] Khách vừa MỞ Email "${ev.subject || ""}" (Lần mở #${ev.openCount || 1})`;

          if (!Array.isArray(lead.callLogs)) lead.callLogs = [];
          const dupKey = `${ev.tid}_${ev.type}_${ev.rev}`;
          if (!lead.callLogs.some((lg) => lg.trackEventKey === dupKey)) {
            lead.callLogs.unshift({
              id: `log_mtrack_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              trackEventKey: dupKey,
              at: nowIso,
              by: "Email Tracker",
              note: logNote,
              tags: Array.isArray(lead.tags) ? [...lead.tags] : [],
              stageTo: lead.status,
              isSystemOnly: true
            });
          }
          if (bridge && bridge.persistLead) {
            await bridge.persistLead(lead);
          }
        }

        playHotSignalChime();
        const salonLbl = (lead && (lead.salonName || lead._formattedPhone)) || ev.salonName || ev.to || "Khách hàng";
        showInstantEmailSignalCard({
          lead,
          kind: isClick ? "click" : "open",
          subject: ev.subject,
          toEmail: ev.to,
          detailText: isClick
            ? `Đã bấm vào đường link: ${ev.url || "Link thanh toán / báo giá"}`
            : `Khách đang đọc Email ngay lúc này (Mở lần #${ev.openCount || 1}) — Cơ hội vàng gọi tư vấn!`
        });
        fireDesktopAlert(
          isClick ? `🔗 ${salonLbl} vừa NHẤP LINK trong Email!` : `👁️ ${salonLbl} vừa MỞ Email!`,
          `Tiêu đề: ${ev.subject || ""}\nBấm để mở hồ sơ & gọi RingCentral chốt ngay lúc khách đang xem!`,
          lead ? lead.id : ""
        );
      }

      renderMailTrackingTabIfOpen();
      refreshRescueBadgeCount();
    } catch (_) {}
  }

  function syncTrackedCountsOntoLeads(msgList) {
    if (!Array.isArray(msgList) || !bridge) return;
    let changedTable = false;
    for (const m of msgList) {
      const lead = findLeadByIdOrEmail(m.leadId, m.to);
      if (!lead) continue;
      const oc = Number(m.openCount) || 0;
      const cc = Number(m.clickCount) || 0;
      if (oc > (Number(lead.emailOpenCount) || 0)) {
        lead.emailOpenCount = oc;
        lead.lastEmailOpenedAt = m.lastOpenedAt || lead.lastEmailOpenedAt || "";
        changedTable = true;
      }
      if (cc > (Number(lead.emailClickCount) || 0)) {
        lead.emailClickCount = cc;
        lead.lastEmailClickedAt = m.lastClickedAt || lead.lastEmailClickedAt || "";
        changedTable = true;
      }
    }
    if (changedTable && bridge.rerenderTable) {
      bridge.rerenderTable();
    }
  }

  // Quét đồng bộ chiều nhận (INBOX Hostinger -> Khớp 3 tầng & Bắn thông báo đẩy tức thì khi khách phản hồi Email)
  async function syncInboundHostingerEmailsQuietly() {
    if (isCheckingInboxNow) return;
    await detectHubEndpoints();
    if (!endpoints.inboxUrl || !bridge || !bridge.getAllLeads) return;
    isCheckingInboxNow = true;
    try {
      const sep = endpoints.inboxUrl.includes("?") ? "&" : "?";
      const res = await fetch(`${endpoints.inboxUrl}${sep}folder=INBOX`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (!data || !data.ok || !Array.isArray(data.emails)) return;

      let seenMap = {};
      try {
        seenMap = JSON.parse(localStorage.getItem(LS_SEEN_INBOUND_MAIL) || "{}") || {};
      } catch (_) {}
      const isFirstInit = Object.keys(seenMap).length === 0;
      let hasNewSeen = false;
      const nowMs = Date.now();

      for (const em of data.emails) {
        const fromClean = extractCleanEmail(em.from);
        if (isIgnoredSystemSender(fromClean)) continue;
        const msgKey = em.msgKey || `${fromClean}|${em.subject || ""}|${em.date || em.seq}`;
        if (seenMap[msgKey]) continue;

        seenMap[msgKey] = nowMs;
        hasNewSeen = true;

        const lead = findLeadForInboundEmail(fromClean, em.subject);
        const msgTsMs = em.timestampEpoch ? Number(em.timestampEpoch) * 1000 : parseTimestampMs(em.date);
        const isFreshUnreadOnFirstBoot = isFirstInit && em.seen === false && msgTsMs > 0 && (nowMs - msgTsMs) <= 30 * 60 * 1000;

        if (!isFirstInit || isFreshUnreadOnFirstBoot) {
          await dispatchCustomerReplyPush({
            lead,
            fromEmail: fromClean,
            subject: em.subject || "(Không tiêu đề)",
            snippet: em.snippet || "",
            msgKey,
            atIso: msgTsMs > 0 ? new Date(msgTsMs).toISOString() : new Date().toISOString(),
            isTestOnly: false
          });
        } else if (lead) {
          lead.lastInboundEmailSubject = em.subject || "";
        }
      }

      if (hasNewSeen) {
        // Giữ 300 khóa mới nhất để localStorage luôn nhẹ
        const entries = Object.entries(seenMap).sort((a, b) => Number(b[1]) - Number(a[1])).slice(0, 300);
        try { localStorage.setItem(LS_SEEN_INBOUND_MAIL, JSON.stringify(Object.fromEntries(entries))); } catch (_) {}
      }
    } catch (_) {
    } finally {
      isCheckingInboxNow = false;
    }
  }

  function mountMailModalTrackingTab() {
    const tabsBar = document.getElementById("mailCenterTabs");
    const mailCard = document.querySelector("#mailModalBackdrop .mail-composer-card");
    const footerEl = document.getElementById("mailModalFooter");
    if (!tabsBar || !mailCard || document.getElementById("btnMailTabTracking")) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnMailTabTracking";
    btn.className = "mail-mode-btn";
    btn.setAttribute("data-mmode", "tracking");
    btn.innerHTML = `👁️ Theo Dõi Mở Thư &amp; Click <span id="mailTrackCountPill" class="mail-track-pill">0</span>`;
    tabsBar.appendChild(btn);

    const trackPane = document.createElement("div");
    trackPane.id = "mailTrackingPane";
    trackPane.className = "modal-body mail-mailbox-body";
    trackPane.hidden = true;
    trackPane.innerHTML = `
      <div class="mailbox-toolbar" style="flex-wrap:wrap;gap:8px;">
        <span id="mailTrackSummaryText" class="mailbox-summary-text">📡 Theo dõi thời gian thực khi khách hàng <strong>Phản hồi Email</strong>, Mở Email hoặc Nhấp Link báo giá (tự kiểm tra mỗi 20 giây).</span>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn btn-soft-blue btn-xs" data-email-reply-push-toggle="1">🔔 Thông báo phản hồi Email</button>
          <button type="button" class="btn btn-danger-soft btn-xs" id="btnSimEmailReply">📩 Test Báo Phản Hồi Email</button>
          <button type="button" class="btn btn-soft-emerald btn-xs" id="btnSimEmailOpen">⚡ Test Báo Mở Thư</button>
          <button type="button" class="btn btn-soft-blue btn-xs" id="btnSimEmailClick">⚡ Test Báo Click Link</button>
          <button type="button" class="btn btn-ghost btn-xs" id="btnRefreshTrackFeed">🔄 Quét hộp thư ngay</button>
        </div>
      </div>
      <div id="mailTrackingListContainer" class="mailbox-items-list"></div>
    `;
    mailCard.insertBefore(trackPane, footerEl);

    tabsBar.addEventListener("click", (e) => {
      const mBtn = e.target.closest(".mail-mode-btn");
      if (!mBtn) return;
      const mode = mBtn.getAttribute("data-mmode");
      const composeP = document.getElementById("mailComposePane");
      const boxP = document.getElementById("mailMailboxPane");
      if (mode === "tracking") {
        e.stopImmediatePropagation();
        tabsBar.querySelectorAll(".mail-mode-btn").forEach((b) => b.classList.toggle("active", b === mBtn));
        if (composeP) composeP.hidden = true;
        if (boxP) boxP.hidden = true;
        if (footerEl) footerEl.hidden = true;
        trackPane.hidden = false;
        pollEmailTrackingFeed(false);
        renderMailTrackingTabIfOpen();
      } else {
        trackPane.hidden = true;
      }
    }, true);

    trackPane.addEventListener("click", async (e) => {
      if (e.target.closest("[data-email-reply-push-toggle]")) {
        await toggleOrEnableEmailReplyPush();
        return;
      }
      if (e.target.closest("#btnRefreshTrackFeed")) {
        await Promise.all([pollEmailTrackingFeed(false), syncInboundHostingerEmailsQuietly()]);
        if (bridge && bridge.toast) bridge.toast("🔄 Đã quét hộp thư Hostinger INBOX & cập nhật phản hồi mới nhất!");
        return;
      }
      if (e.target.closest("#btnSimEmailReply")) {
        await triggerSimulatedEmailEvent("reply");
        return;
      }
      if (e.target.closest("#btnSimEmailOpen")) {
        await triggerSimulatedEmailEvent("open");
        return;
      }
      if (e.target.closest("#btnSimEmailClick")) {
        await triggerSimulatedEmailEvent("click");
        return;
      }
      const openLeadBtn = e.target.closest("[data-trk-open-lead]");
      if (openLeadBtn && bridge && bridge.openCallDrawer) {
        const lid = openLeadBtn.getAttribute("data-trk-open-lead");
        const backdrop = document.getElementById("mailModalBackdrop");
        if (backdrop) backdrop.hidden = true;
        bridge.openCallDrawer(lid);
      }
    });
  }

  async function triggerSimulatedEmailEvent(evType) {
    const activeLeadId = bridge && bridge.getActiveDrawerLeadId ? bridge.getActiveDrawerLeadId() : "";
    const sampleLead = (activeLeadId && bridge.getLeadById ? bridge.getLeadById(activeLeadId) : null)
      || (trackedMessages[0] && findLeadByIdOrEmail(trackedMessages[0].leadId, trackedMessages[0].to))
      || null;

    if (evType === "reply") {
      await dispatchCustomerReplyPush({
        lead: sampleLead,
        fromEmail: (sampleLead && sampleLead.email) || "owner@bellanails-us.com",
        subject: "Re: Bảng giá gói 50 Google Reviews & Marketing — Simple Marketing US",
        snippet: "Chào em, chị đã xem bảng giá rồi, chiều nay 3 giờ gọi lại cho chị chốt gói 6 tháng nhé!",
        msgKey: `sim_reply_${Date.now()}`,
        atIso: new Date().toISOString(),
        isTestOnly: true
      });
      return;
    }

    await detectHubEndpoints();
    if (!endpoints.trackFeedUrl) return;
    try {
      await fetch(endpoints.trackFeedUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op: "simulate_event",
          eventType: evType,
          leadId: sampleLead ? sampleLead.id : "",
          salonName: sampleLead ? (sampleLead.salonName || sampleLead._formattedPhone) : "Bella Nails & Spa (Test)",
          to: sampleLead && sampleLead.email ? sampleLead.email : "owner@bellanails-us.com",
          subject: "Invoice & Growth Proposal from Simple Marketing US",
          url: "https://simplemarketingus.com/invoice-pay",
          by: bridge && bridge.getRepName ? bridge.getRepName() : "Leon"
        })
      });
      await pollEmailTrackingFeed(false);
    } catch (_) {}
  }

  function renderMailTrackingTabIfOpen() {
    const pill = document.getElementById("mailTrackCountPill");
    const engagedCnt = trackedMessages.filter((m) => (Number(m.openCount) || 0) > 0 || (Number(m.clickCount) || 0) > 0).length;
    if (pill) pill.textContent = String(engagedCnt);

    const pane = document.getElementById("mailTrackingPane");
    const listEl = document.getElementById("mailTrackingListContainer");
    if (!pane || pane.hidden || !listEl) return;

    if (trackedMessages.length === 0) {
      listEl.innerHTML = `<div class="timeline-empty">Chưa có Email theo dõi nào — mọi Email bạn gửi từ CRM sẽ tự động gắn Pixel theo dõi Mở thư &amp; Click link tại đây (Bấm <strong>⚡ Test Báo Mở Thư</strong> ở trên để trải nghiệm ngay!).</div>`;
      return;
    }

    listEl.innerHTML = trackedMessages.map((m) => {
      const oc = Number(m.openCount) || 0;
      const cc = Number(m.clickCount) || 0;
      const lead = findLeadByIdOrEmail(m.leadId, m.to);
      const openBadge = oc > 0
        ? `<span class="trk-pill is-open">👁️ Đã mở ${oc} lần (${esc(fmtDateTimeShort(m.lastOpenedAt))})</span>`
        : `<span class="trk-pill is-pending">⚪ Đã gửi • Chưa mở</span>`;
      const clickBadge = cc > 0
        ? `<span class="trk-pill is-click">🔗🔥 Đã nhấp Link ${cc} lần (${esc(fmtDateTimeShort(m.lastClickedAt))})</span>`
        : "";
      const leadBtn = lead
        ? `<button type="button" class="btn btn-soft-blue btn-xs" data-trk-open-lead="${esc(lead.id)}">💅 ${esc(lead.salonName || lead._formattedPhone)}</button>`
        : "";
      return `
        <div class="mailbox-item ${cc > 0 ? "is-unread" : ""}">
          <div class="mailbox-item-main">
            <div class="mailbox-subj">${esc(m.subject || "(Không tiêu đề)")}</div>
            <div class="mailbox-meta" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:4px;">
              <strong>Tới: ${esc(m.to || "")}</strong>
              <span>• Gửi lúc ${esc(fmtDateTimeShort(m.sentAt))} bởi ${esc(m.by || "Sale")}</span>
              ${openBadge}
              ${clickBadge}
            </div>
          </div>
          ${leadBtn}
        </div>
      `;
    }).join("");
  }

  // Nâng cấp danh sách Hộp thư đến / Thư đã gửi với nút "📖 Đọc thư" & Huy hiệu khớp khách hàng CRM
  function enhanceMailboxContainerIfRendered() {
    const container = document.getElementById("mailboxItemsContainer");
    if (!container || container.dataset.enhanced2way === "1") return;
    const rows = container.querySelectorAll(".mailbox-item");
    if (rows.length === 0) return;
    container.dataset.enhanced2way = "1";

    rows.forEach((row) => {
      const metaStrong = row.querySelector(".mailbox-meta strong");
      const rawPeer = metaStrong ? metaStrong.textContent : "";
      const emAddr = extractCleanEmail(rawPeer);
      const matchedLead = emAddr ? findLeadByIdOrEmail("", emAddr) : null;
      if (matchedLead && metaStrong && !row.querySelector(".crm-matched-mail-pill")) {
        const badge = document.createElement("span");
        badge.className = "trk-pill is-open crm-matched-mail-pill";
        badge.style.marginLeft = "6px";
        badge.style.cursor = "pointer";
        badge.textContent = `💅 Khớp CRM: ${matchedLead.salonName || matchedLead._formattedPhone}`;
        badge.addEventListener("click", () => {
          const backdrop = document.getElementById("mailModalBackdrop");
          if (backdrop) backdrop.hidden = true;
          if (bridge && bridge.openCallDrawer) bridge.openCallDrawer(matchedLead.id);
        });
        metaStrong.insertAdjacentElement("afterend", badge);
      }

      const seq = row.getAttribute("data-mail-seq") || "";
      const folder = row.getAttribute("data-mail-folder") || "INBOX";
      if (seq && !row.querySelector(".btn-read-mail-inline")) {
        const readBtn = document.createElement("button");
        readBtn.type = "button";
        readBtn.className = "btn btn-ghost btn-xs btn-read-mail-inline";
        readBtn.textContent = "📖 Đọc thư";
        readBtn.addEventListener("click", async () => {
          let previewBox = row.querySelector(".mailbox-inline-body-box");
          if (previewBox) {
            previewBox.hidden = !previewBox.hidden;
            readBtn.textContent = previewBox.hidden ? "📖 Đọc thư" : "🔼 Thu gọn";
            return;
          }
          previewBox = document.createElement("div");
          previewBox.className = "mailbox-inline-body-box";
          previewBox.textContent = "⏳ Đang tải nội dung Email từ Hostinger IMAP...";
          const mainCol = row.querySelector(".mailbox-item-main") || row;
          mainCol.appendChild(previewBox);
          readBtn.textContent = "🔼 Thu gọn";

          await detectHubEndpoints();
          if (endpoints.readMailBodyUrl && endpoints.readMailBodyUrl.includes("mail_read_body")) {
            try {
              const sep = endpoints.readMailBodyUrl.includes("?") ? "&" : "?";
              const r = await fetch(`${endpoints.readMailBodyUrl}${sep}folder=${encodeURIComponent(folder)}&seq=${encodeURIComponent(seq)}`, { cache: "no-store" });
              const d = await r.json();
              if (d && d.ok) {
                previewBox.textContent = d.textBody || "(Thư không có nội dung văn bản)";
                return;
              }
            } catch (_) {}
          }
          previewBox.textContent = "💡 Chế độ xem toàn văn nội dung Email IMAP 2 chiều hoạt động tự động trên Hostinger (/crm/sale). Trên máy local bạn có thể bấm nút 🌐 Webmail ở góc trên để đọc toàn văn.";
        });
        row.appendChild(readBtn);
      }
    });
  }

  async function registerSentEmailLocal(info) {
    await detectHubEndpoints();
    if (!endpoints.trackFeedUrl) return;
    if (!info || !info.serverTracked) {
      try {
        await fetch(endpoints.trackFeedUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            op: "register_sent",
            trackId: (info && info.trackId) || "",
            leadId: (info && info.leadId) || "",
            salonName: (info && info.salonName) || "",
            to: (info && info.to) || "",
            subject: (info && info.subject) || "",
            by: (info && info.by) || "Leon"
          })
        });
      } catch (_) {}
    }
    await pollEmailTrackingFeed(false);
  }

  // ==========================================================================
  // 2. NEXT-BEST-ACTION & DEAL RISK AI (CẢNH BÁO SỚM ĐƠN SẮP RỚT & GỢI Ý CỨU ĐƠN)
  // ==========================================================================
  function getOptimalUsContactTiming(lead, nowDate) {
    const now = nowDate || new Date();
    const area = lead._area || (window.NailAreaEngine ? window.NailAreaEngine.lookupAreaInfo(lead.phone) : { stateCode: "US", ianaTz: "America/Chicago", tzShort: "CT" });
    const tInfo = window.NailAreaEngine
      ? window.NailAreaEngine.getLocalTimeStatus(area.ianaTz, now)
      : { isOpenNow: true, status: "open", timeText: "10:30 AM", label: "Đang mở cửa" };

    const st = lead.stateCode || area.stateCode || "Mỹ";
    if (tInfo.status === "golden" || (tInfo.isOpenNow && /10:|11:|02:|2:|03:|3:/.test(tInfo.timeText))) {
      return {
        isNowOptimal: true,
        salonOpen: true,
        badge: `🟢 NGAY LÚC NÀY (${tInfo.timeText} giờ ${st} — Khung vắng khách)`,
        detail: `Tiệm tại ${st} đang ở khung giờ vàng vắng khách walk-in (${tInfo.timeText}). Tỷ lệ chủ tiệm rảnh nghe máy / trả lời SMS cao nhất!`
      };
    }
    if (tInfo.isOpenNow) {
      return {
        isNowOptimal: false,
        salonOpen: true,
        badge: `🟡 Tiệm đang mở (${tInfo.timeText} giờ ${st}) — Ưu tiên nhắn SMS trước, gọi lúc 2:15 PM giờ ${st}`,
        detail: `Hiện là ${tInfo.timeText} tại ${st} (khung khách walk-in đông). Nên nhắn SMS RingCentral kèm ảnh trước để không làm phiền, rồi gọi chốt lúc 2:15 PM giờ ${st}.`
      };
    }
    return {
      isNowOptimal: false,
      salonOpen: false,
      badge: `⏰ Tiệm đang đóng cửa (${tInfo.timeText} giờ ${st}) — Gọi lúc 10:00 AM giờ ${st}`,
      detail: `Hiện tại ${st} là ${tInfo.timeText} (ngoài giờ mở cửa 9:30 AM – 7:00 PM). Không nên gọi lúc này; hãy gửi trước Email/SMS hẹn 10:00 AM sáng giờ ${st}.`
    };
  }

  function evaluateLeadRiskAndRescue(lead, nowDate) {
    if (!lead || lead.dnc_or_invalid || lead.status === "won" || lead.status === "lost") return null;

    const now = nowDate || new Date();
    const nowMs = now.getTime();
    const lastTouchMs = Math.max(
      parseTimestampMs(lead.lastCaredAt),
      parseTimestampMs(lead.lastCalledAt),
      parseTimestampMs(lead.updatedAt)
    );
    const hoursSilent = lastTouchMs > 0 ? (nowMs - lastTouchMs) / 3600000 : 0;
    const lastOpenMs = parseTimestampMs(lead.lastEmailOpenedAt);
    const lastClickMs = parseTimestampMs(lead.lastEmailClickedAt);
    const lastReplyMs = parseTimestampMs(lead.lastInboundEmailAt);

    const recentNotes = Array.isArray(lead.callLogs)
      ? lead.callLogs.slice(0, 3).map((x) => String(x.note || "").toLowerCase()).join(" | ")
      : "";
    const missedStreak = Array.isArray(lead.callLogs)
      ? lead.callLogs.slice(0, 2).filter((x) => /không bắt máy|chưa bắt máy|bận|voicemail/i.test(String(x.note || ""))).length
      : 0;
    const hasHesitation = /hỏi chồng|bà xã|ông xã|hơi cao|đắt|suy nghĩ|để xem|tuần sau|còn hợp đồng/i.test(recentNotes);

    let riskScore = 0;
    let riskTier = "none"; // "hot_signal" | "critical" | "warning" | "none"
    const reasons = [];

    // 1. Tín hiệu nóng vừa Mở Email / Nhấp Link / Trả lời Mail trong 4 giờ gần nhất
    if ((lastClickMs > 0 && (nowMs - lastClickMs) <= 4 * 3600000) ||
        (lastReplyMs > 0 && (nowMs - lastReplyMs) <= 12 * 3600000) ||
        (lastOpenMs > 0 && (nowMs - lastOpenMs) <= 3 * 3600000)) {
      riskTier = "hot_signal";
      riskScore = 92;
      if (lastClickMs > 0 && (nowMs - lastClickMs) <= 4 * 3600000) {
        reasons.push("🔗🔥 Khách vừa nhấp vào Link báo giá/thanh toán trong Email nhưng chưa chốt — Liên hệ ngay kẻo nguội!");
      } else if (lastReplyMs > 0 && (nowMs - lastReplyMs) <= 12 * 3600000) {
        reasons.push("📩 Khách vừa phản hồi Email — Cần trả lời & gọi chốt ngay!");
      } else {
        reasons.push("👁️ Khách vừa mở đọc Email gần đây — Đang nhớ rõ thương hiệu Simple Marketing US!");
      }
    }

    // 2. Khách Hot / Warm có nguy cơ rớt đơn do để nguội / quá hạn SLA / khách né máy
    if (lead.status === "hot") {
      if (hoursSilent >= 24) {
        riskScore = Math.max(riskScore, Math.min(97, 78 + Math.round((hoursSilent - 24) / 3)));
        reasons.push(`🚨 Khách Rất tiềm năng đã im lặng ${Math.round(hoursSilent)}h (vượt ngưỡng vàng 24h) — nguy cơ đối thủ chốt mất hoặc khách đổi ý rất cao.`);
      } else if (hoursSilent >= 14) {
        riskScore = Math.max(riskScore, 58);
        reasons.push(`⏳ Khách Rất tiềm năng đã ${Math.round(hoursSilent)}h chưa tương tác mới — cần chạm nhẹ trước khi nguội.`);
      }
    } else if (lead.status === "warm") {
      if (hoursSilent >= 48) {
        riskScore = Math.max(riskScore, Math.min(94, 74 + Math.round((hoursSilent - 48) / 6)));
        reasons.push(`🚨 Khách Tiềm năng vừa đã quá ${Math.round(hoursSilent)}h chưa chăm lại (vượt SLA 48h).`);
      } else if (hoursSilent >= 28) {
        riskScore = Math.max(riskScore, 52);
        reasons.push(`⚠️ Đã ${Math.round(hoursSilent)}h từ lúc khách quan tâm — nên gửi thêm feedback thực tế để kéo nhiệt.`);
      }
    } else if (lead.status === "callback" && lead.followUpAt) {
      const dueMs = parseTimestampMs(lead.followUpAt);
      if (dueMs > 0 && (nowMs - dueMs) > 2 * 3600000) {
        riskScore = Math.max(riskScore, 68);
        reasons.push(`⏰ Trễ lịch hẹn gọi lại khách hơn ${Math.round((nowMs - dueMs) / 3600000)} tiếng — dễ mất uy tín nếu không nhắn xin lỗi & gọi lại.`);
      }
    }

    if ((lead.status === "hot" || lead.status === "warm") && missedStreak >= 2) {
      riskScore = Math.max(riskScore, 76);
      reasons.push("📵 Đã gọi 2 lần liên tiếp khách không bắt máy (dấu hiệu né máy sau khi nghe giá).");
    }
    if ((lead.status === "hot" || lead.status === "warm") && hasHesitation && hoursSilent >= 12) {
      riskScore = Math.max(riskScore, 72);
      reasons.push("💭 Khách còn lăn tăn giá / hỏi ý kiến người nhà — cần gửi cam kết Bảo hành vĩnh viễn & Không hợp đồng.");
    }
    if ((Number(lead.emailOpenCount) > 0 || Number(lead.emailClickCount) > 0) && hoursSilent >= 18 && riskTier !== "hot_signal") {
      riskScore = Math.max(riskScore, 75);
      reasons.push(`👁️ Khách đã mở Email ${lead.emailOpenCount || 1} lần nhưng hơn ${Math.round(hoursSilent)}h chưa chốt đơn.`);
    }

    if (riskTier !== "hot_signal") {
      if (riskScore >= 70) riskTier = "critical";
      else if (riskScore >= 48) riskTier = "warning";
      else return null;
    }

    const timing = getOptimalUsContactTiming(lead, now);

    // Chọn kênh cứu đơn tối ưu nhất
    let channelKey = "rc_sms";
    let channelLabel = "🟠💬 Nhắn SMS RingCentral + Ảnh Feedback";
    if (riskTier === "hot_signal" && timing.salonOpen && missedStreak < 2) {
      channelKey = "rc_call";
      channelLabel = "🟠📞 Gọi RingCentral Trực Tiếp Ngay";
    } else if (missedStreak >= 2 || !timing.isNowOptimal) {
      channelKey = "rc_sms";
      channelLabel = "🟠💬 Nhắn SMS RingCentral Mềm Mỏng (Không gọi dồn)";
    } else if (lead.email && !lead.emailOpenCount && lead.status === "warm") {
      channelKey = "hostinger_mail";
      channelLabel = "✉️ Gửi Email Bảng Giá & Mẫu Thực Tế (Có gắn theo dõi mở thư)";
    } else if (timing.isNowOptimal) {
      channelKey = "rc_call";
      channelLabel = "🟠📞 Gọi RingCentral (Đang đúng khung giờ vàng vắng khách)";
    }

    const ownerCall = lead.ownerName ? lead.ownerName : "anh/chị";
    const salonCall = lead.salonName ? `tiệm ${lead.salonName}` : "tiệm mình";
    const rep = bridge && bridge.getRepName ? bridge.getRepName() : "Leon";
    const st = lead.stateCode || (lead._area && lead._area.stateCode) || "khu vực mình";

    const rescueSms = hasHesitation
      ? `Chào ${ownerCall}, em ${rep} bên Simple Marketing US nhắn ngắn gọn cho ${salonCall} yên tâm nè: gói trải nghiệm 50 Google Reviews 5★ ($149) bên em hoàn toàn KHÔNG hợp đồng ràng buộc tháng và bảo hành vĩnh viễn không tụt. Nếu ${ownerCall} muốn lên thử rải tự nhiên trước khi tính gói lớn thì nhắn em giữ suất ưu đãi tuần này cho ${salonCall} nha!`
      : (riskTier === "hot_signal"
        ? `Dạ chào ${ownerCall}, em ${rep} bên Simple Marketing US nè! Không biết ${ownerCall} xem qua bảng giá/hóa đơn em gửi cho ${salonCall} có chỗ nào cần em giải thích rõ hơn hoặc chỉnh gói cho vừa ý tiệm mình không ạ?`
        : `Chào ${ownerCall}, chắc mấy nay ${salonCall} đông khách nên em ${rep} chưa tiện trao đổi thêm! Tuần này bên em đang có suất tối ưu Google Maps + 50 Reviews 5★ thật khu ${st} chỉ $149 (Không hợp đồng). Khi nào ngơi tay ${ownerCall} nhắn lại em 1 chữ để em hỗ trợ ${salonCall} nha!`);

    return {
      leadId: lead.id,
      riskTier,
      riskScore,
      reasons,
      primaryReason: reasons[0] || "Cần chăm sóc giữ nhiệt kịp thời.",
      timing,
      channelKey,
      channelLabel,
      rescueSms
    };
  }

  function collectAllAtRiskDeals() {
    if (!bridge || !bridge.getAllLeads) return [];
    const all = bridge.getAllLeads() || [];
    const now = new Date();
    const list = [];
    for (let i = 0; i < all.length; i++) {
      const l = all[i];
      if (!l || l.status === "raw" || l.status === "won" || l.status === "lost") continue;
      const ev = evaluateLeadRiskAndRescue(l, now);
      if (ev) list.push({ lead: l, risk: ev });
    }
    const tierWeight = { hot_signal: 3, critical: 2, warning: 1 };
    list.sort((a, b) => {
      const tw = (tierWeight[b.risk.riskTier] || 0) - (tierWeight[a.risk.riskTier] || 0);
      if (tw !== 0) return tw;
      return b.risk.riskScore - a.risk.riskScore;
    });
    return list;
  }

  function mountDealRescueToolbarAndModal() {
    // 1. Nút "🛟 Cứu Đơn AI" trên thanh ngữ cảnh (.stage-context-bar)
    const powerBtn = document.getElementById("btnStartPowerCall");
    if (powerBtn && powerBtn.parentNode && !document.getElementById("btnOpenDealRescueRadar")) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = "btnOpenDealRescueRadar";
      btn.className = "btn-rescue-radar-pill";
      btn.title = "Mở Radar AI Cảnh báo sớm các đơn hàng có dấu hiệu sắp rớt & Gợi ý thời điểm, kênh cứu đơn tối ưu";
      btn.innerHTML = `🛟 Cứu Đơn AI <span id="dealRescueHeaderCount" class="rescue-count-dot">0</span>`;
      powerBtn.parentNode.insertBefore(btn, powerBtn);
      btn.addEventListener("click", openDealRescueModal);
    }

    // 2. Modal Radar Cứu Đơn AI
    if (!document.getElementById("dealRescueModalBackdrop")) {
      const bd = document.createElement("div");
      bd.id = "dealRescueModalBackdrop";
      bd.className = "modal-backdrop";
      bd.hidden = true;
      bd.innerHTML = `
        <div class="modal-card modal-xl rescue-modal-card" role="dialog" aria-modal="true">
          <div class="modal-header">
            <div>
              <h2>🛟 Radar AI Cảnh Báo Rớt Đơn &amp; Gợi Ý Cứu Đơn Tối Ưu</h2>
              <p class="modal-sub">Phát hiện sớm khách Hot/Warm đang nguội dần, né máy hoặc vừa Mở Email/Click Link — Tự tính giờ mở cửa từng bang Mỹ &amp; kênh cứu đơn hiệu quả nhất.</p>
            </div>
            <button type="button" class="drawer-close" id="btnCloseDealRescueModal">✕</button>
          </div>
          <div class="modal-body" id="dealRescueModalBody" style="max-height:72vh;overflow-y:auto;"></div>
        </div>
      `;
      document.body.appendChild(bd);

      bd.addEventListener("click", async (e) => {
        if (e.target === bd || e.target.closest("#btnCloseDealRescueModal")) {
          bd.hidden = true;
          return;
        }
        const actBtn = e.target.closest("[data-rescue-act]");
        if (!actBtn || !bridge) return;
        const act = actBtn.getAttribute("data-rescue-act");
        const lid = actBtn.getAttribute("data-lead-id") || "";
        const lead = lid && bridge.getLeadById ? bridge.getLeadById(lid) : null;
        if (!lead) return;
        const ev = evaluateLeadRiskAndRescue(lead, new Date());

        if (act === "rc-sms" && window.SimpleCRMSalesPowerTools) {
          const msg = ev ? ev.rescueSms : "";
          if (bridge.appendQuickLog && msg) {
            await bridge.appendQuickLog(lead.id, `🛟 [Cứu Đơn AI - RingCentral SMS] ${msg}`, false);
          }
          await window.SimpleCRMSalesPowerTools.launchRingCentralSmsDirect(lead, msg, e);
        } else if (act === "rc-call" && window.SimpleCRMSalesPowerTools) {
          bd.hidden = true;
          window.SimpleCRMSalesPowerTools.triggerVoipCall(lead, e);
          if (bridge.openCallDrawer) bridge.openCallDrawer(lead.id);
        } else if (act === "mail" && bridge.openHostingerMail) {
          bd.hidden = true;
          bridge.openHostingerMail(lead.id);
        } else if (act === "open-card" && bridge.openCallDrawer) {
          bd.hidden = true;
          bridge.openCallDrawer(lead.id);
        }
      });
    }
  }

  function refreshRescueBadgeCount() {
    const cntEl = document.getElementById("dealRescueHeaderCount");
    const btnEl = document.getElementById("btnOpenDealRescueRadar");
    if (!cntEl) return;
    const list = collectAllAtRiskDeals();
    cntEl.textContent = String(list.length);
    if (btnEl) {
      btnEl.classList.toggle("has-alerts", list.length > 0);
    }
  }

  function openDealRescueModal() {
    mountDealRescueToolbarAndModal();
    const bd = document.getElementById("dealRescueModalBackdrop");
    const body = document.getElementById("dealRescueModalBody");
    if (!bd || !body) return;

    const items = collectAllAtRiskDeals();
    if (items.length === 0) {
      body.innerHTML = `
        <div class="rescue-empty-box">
          <div style="font-size:36px;margin-bottom:8px;">🎉</div>
          <strong>Tuyệt vời! Hiện không có đơn hàng tiềm năng nào bị cảnh báo rớt đơn.</strong>
          <p>Ngay khi có khách Rất tiềm năng / Tiềm năng vừa bị nguội quá hạn, né máy nhiều lần, hoặc vừa Mở Email / Nhấp Link báo giá chưa chốt, Radar AI sẽ tự động đưa lên đây kèm kịch bản cứu đơn 1 chạm!</p>
        </div>
      `;
    } else {
      body.innerHTML = `<div class="rescue-cards-list">` + items.map(({ lead, risk }) => {
        const tierBadge = risk.riskTier === "hot_signal"
          ? `<span class="rescue-tier-pill is-hot-sig">🔥 Tín hiệu Nóng (${risk.riskScore}%)</span>`
          : (risk.riskTier === "critical"
            ? `<span class="rescue-tier-pill is-crit">🔴 Nguy cơ rớt cao (${risk.riskScore}%)</span>`
            : `<span class="rescue-tier-pill is-warn">🟡 Cần cứu sớm (${risk.riskScore}%)</span>`);
        const salonLbl = lead.salonName || `Khách #${lead.orderIndex}`;
        return `
          <div class="rescue-deal-card tier-${esc(risk.riskTier)}">
            <div class="rescue-card-top">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                ${tierBadge}
                <strong style="font-size:16px;color:#0F172A;">${esc(salonLbl)}</strong>
                <span style="font-weight:800;color:#0F766E;">${esc(lead._formattedPhone || lead.phone)}</span>
                ${lead.ownerName ? `<span style="color:#475569;font-weight:700;">• 👤 ${esc(lead.ownerName)}</span>` : ""}
                ${lead.assignedTo ? `<span style="color:#0F766E;font-weight:700;">• 👩‍💼 ${esc(lead.assignedTo)}</span>` : ""}
              </div>
              <button type="button" class="btn btn-ghost btn-xs" data-rescue-act="open-card" data-lead-id="${esc(lead.id)}">📝 Mở hồ sơ</button>
            </div>

            <div class="rescue-reason-list">
              ${risk.reasons.map((r) => `<div>• ${esc(r)}</div>`).join("")}
            </div>

            <div class="rescue-strategy-grid">
              <div class="rescue-strat-item">
                <span class="rescue-strat-lbl">⏰ Thời điểm cứu đơn tối ưu:</span>
                <strong>${esc(risk.timing.badge)}</strong>
              </div>
              <div class="rescue-strat-item">
                <span class="rescue-strat-lbl">📡 Kênh liên hệ tối ưu:</span>
                <strong>${esc(risk.channelLabel)}</strong>
              </div>
            </div>

            <div class="rescue-sms-preview">
              <div style="font-size:12.2px;font-weight:800;color:#475569;margin-bottom:3px;">💬 Tin nhắn cứu đơn gợi ý (Tự điền thẳng qua RingCentral):</div>
              <div>"${esc(risk.rescueSms)}"</div>
            </div>

            <div class="rescue-card-actions">
              <button type="button" class="btn-rescue-rcsms" data-rescue-act="rc-sms" data-lead-id="${esc(lead.id)}">🟠💬 Gửi SMS Cứu Đơn Qua RingCentral</button>
              <button type="button" class="btn-rescue-call" data-rescue-act="rc-call" data-lead-id="${esc(lead.id)}">🟠📞 Gọi RingCentral</button>
              <button type="button" class="btn btn-soft-blue btn-xs" data-rescue-act="mail" data-lead-id="${esc(lead.id)}">✉️ Gửi Email Hostinger</button>
            </div>
          </div>
        `;
      }).join("") + `</div>`;
    }

    bd.hidden = false;
  }

  function renderDrawerRiskAndEmailBanner(lead) {
    const drawerBody = document.querySelector("#callDrawer .drawer-body");
    const nbaSec = document.querySelector("#callDrawer .drawer-nba-section") || document.getElementById("drawerRcAiSection");
    if (!drawerBody || !nbaSec) return;

    let box = document.getElementById("drawerDealRiskRescueBox");
    if (!box) {
      box = document.createElement("div");
      box.id = "drawerDealRiskRescueBox";
      box.className = "drawer-section drawer-risk-rescue-box";
      drawerBody.insertBefore(box, nbaSec);

      box.addEventListener("click", async (e) => {
        const actEl = e.target.closest("[data-drisk-act]");
        if (!actEl || !bridge) return;
        const lid = bridge.getActiveDrawerLeadId();
        const curLead = lid ? bridge.getLeadById(lid) : null;
        if (!curLead) return;
        const act = actEl.getAttribute("data-drisk-act");
        const ev = evaluateLeadRiskAndRescue(curLead, new Date());

        if (act === "send-rc-rescue" && window.SimpleCRMSalesPowerTools) {
          const msg = ev ? ev.rescueSms : "";
          if (bridge.appendQuickLog && msg) {
            await bridge.appendQuickLog(curLead.id, `🛟 [Cứu Đơn AI - RingCentral SMS] ${msg}`, false);
          }
          await window.SimpleCRMSalesPowerTools.launchRingCentralSmsDirect(curLead, msg, e);
        } else if (act === "send-rc-blank" && window.SimpleCRMSalesPowerTools) {
          await window.SimpleCRMSalesPowerTools.launchRingCentralSmsDirect(curLead, "", e);
        }
      });
    }

    // Đồng thời gắn nút "🟠 Nhắn RingCentral (+1)" trực tiếp lên thanh 1-chạm đầu Drawer nếu chưa có
    const oneTouchBar = document.querySelector("#callDrawer .drawer-one-touch-bar");
    const smsTemplateBtn = document.getElementById("drawerSmsLink");
    if (oneTouchBar && smsTemplateBtn && !document.getElementById("btnDrawerRcDirectSms")) {
      const rcBtn = document.createElement("a");
      rcBtn.id = "btnDrawerRcDirectSms";
      rcBtn.href = "#";
      rcBtn.className = "btn-big-rc-sms";
      rcBtn.title = "Mở thẳng khung nhắn tin SMS cho khách này trong ứng dụng RingCentral Desktop";
      rcBtn.innerHTML = "🟠 Nhắn RingCentral";
      oneTouchBar.insertBefore(rcBtn, smsTemplateBtn);
      rcBtn.addEventListener("click", async (e) => {
        const lid = bridge && bridge.getActiveDrawerLeadId ? bridge.getActiveDrawerLeadId() : "";
        const curLead = lid && bridge.getLeadById ? bridge.getLeadById(lid) : null;
        if (curLead && window.SimpleCRMSalesPowerTools) {
          await window.SimpleCRMSalesPowerTools.launchRingCentralSmsDirect(curLead, "", e);
        }
      });
    }
    const rcDirectLink = document.getElementById("btnDrawerRcDirectSms");
    if (rcDirectLink && lead) {
      const clean10 = String(lead.phone || "").replace(/\D/g, "").slice(-10);
      rcDirectLink.href = (window.SimpleCRMSalesPowerTools && window.SimpleCRMSalesPowerTools.buildVoipSmsHref)
        ? window.SimpleCRMSalesPowerTools.buildVoipSmsHref(clean10)
        : `rcapp://r/sms?type=new&number=+1${clean10}`;
    }

    if (!lead) {
      box.hidden = true;
      return;
    }

    const timing = getOptimalUsContactTiming(lead, new Date());
    const risk = evaluateLeadRiskAndRescue(lead, new Date());
    const openCnt = Number(lead.emailOpenCount) || 0;
    const clickCnt = Number(lead.emailClickCount) || 0;
    const hasMailActivity = openCnt > 0 || clickCnt > 0 || Boolean(lead.lastInboundEmailAt);

    if (!risk && !hasMailActivity && lead.status === "raw") {
      box.hidden = true;
      return;
    }

    box.hidden = false;
    const mailPillsHtml = hasMailActivity
      ? `<div class="drisk-mail-strip">
           ${openCnt > 0 ? `<span class="trk-pill is-open">👁️ Khách đã mở Email ${openCnt} lần (${esc(fmtDateTimeShort(lead.lastEmailOpenedAt))})</span>` : ""}
           ${clickCnt > 0 ? `<span class="trk-pill is-click">🔗🔥 Đã nhấp Link ${clickCnt} lần</span>` : ""}
           ${lead.lastInboundEmailAt ? `<span class="trk-pill is-open">📩 Đã trả lời Mail (${esc(fmtDateTimeShort(lead.lastInboundEmailAt))})</span>` : ""}
         </div>`
      : "";

    if (risk) {
      const hdrBadge = risk.riskTier === "hot_signal"
        ? `<span class="rescue-tier-pill is-hot-sig">🔥 Cơ hội chốt nóng (${risk.riskScore}%)</span>`
        : (risk.riskTier === "critical"
          ? `<span class="rescue-tier-pill is-crit">🔴 Cảnh báo sắp rớt đơn (${risk.riskScore}%)</span>`
          : `<span class="rescue-tier-pill is-warn">🟡 Cần bám sát cứu đơn (${risk.riskScore}%)</span>`);
      box.className = `drawer-section drawer-risk-rescue-box tier-${risk.riskTier}`;
      box.innerHTML = `
        <div class="drisk-head">
          <strong>🛟 AI Cảnh Báo &amp; Gợi Ý Cứu Đơn</strong>
          ${hdrBadge}
        </div>
        ${mailPillsHtml}
        <div class="drisk-reason">${esc(risk.primaryReason)}</div>
        <div class="drisk-meta">
          <div><strong>⏰ Thời điểm tối ưu:</strong> ${esc(risk.timing.badge)}</div>
          <div><strong>📡 Kênh tối ưu:</strong> ${esc(risk.channelLabel)}</div>
        </div>
        <div class="drisk-sms-box">"${esc(risk.rescueSms)}"</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn-rescue-rcsms" data-drisk-act="send-rc-rescue">🟠💬 Gửi SMS Cứu Đơn Qua RingCentral</button>
        </div>
      `;
    } else {
      box.className = "drawer-section drawer-risk-rescue-box";
      box.innerHTML = `
        <div class="drisk-head">
          <strong>⏰ Gợi Ý Khung Giờ &amp; Tín Hiệu Email</strong>
        </div>
        ${mailPillsHtml}
        <div class="drisk-meta">
          <div><strong>Giờ địa phương tiệm:</strong> ${esc(timing.badge)}</div>
        </div>
      `;
    }
  }

  function renderRowIntelBadgesHtml(lead) {
    if (!lead) return "";
    let html = "";
    const oc = Number(lead.emailOpenCount) || 0;
    const cc = Number(lead.emailClickCount) || 0;
    if (cc > 0) {
      html += `<span class="row-intel-pill is-mail-click" title="Khách đã nhấp vào đường link trong Email ${cc} lần!">🔗 Click Mail (${cc})</span>`;
    } else if (oc > 0) {
      html += `<span class="row-intel-pill is-mail-open" title="Khách đã mở đọc Email ${oc} lần">👁️ Mở Mail (${oc})</span>`;
    }
    if (lead.lastInboundEmailAt) {
      html += `<span class="row-intel-pill is-mail-reply" title="Khách đã phản hồi Email: ${esc(lead.lastInboundEmailSubject || "")}">📩 Khách trả lời Mail</span>`;
    }
    if (lead.status === "hot" || lead.status === "warm") {
      const r = evaluateLeadRiskAndRescue(lead, new Date());
      if (r && r.riskTier === "critical") {
        html += `<span class="row-intel-pill is-risk-crit" title="${esc(r.primaryReason + " | " + r.channelLabel)}">🛟 Sắp rớt (${r.riskScore}%)</span>`;
      } else if (r && r.riskTier === "hot_signal") {
        html += `<span class="row-intel-pill is-mail-click" title="${esc(r.primaryReason)}">🔥 Vừa xem Mail!</span>`;
      }
    }
    return html;
  }

  // ==========================================================================
  // 3. BỘ ĐẾM HOA HỒNG TỰ ĐỘNG GẮN VỚI ĐƠN ĐÃ THU TIỀN (CHO PHÉP SỬA THỦ CÔNG)
  // ==========================================================================
  function loadCommissionSettingsLocal() {
    try {
      const raw = localStorage.getItem(LS_COMMISSION_CFG);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          commSettings = Object.assign(commSettings, parsed);
          if (!Array.isArray(commSettings.manualAdjustments)) commSettings.manualAdjustments = [];
          if (!commSettings.repRates || typeof commSettings.repRates !== "object") commSettings.repRates = {};
        }
      }
    } catch (_) {}
  }

  async function pullCommissionSettingsServer() {
    await detectHubEndpoints();
    if (!endpoints.commCfgUrl) return;
    try {
      const res = await fetch(endpoints.commCfgUrl, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.ok && data.settings) {
        const s = data.settings;
        const srvTime = String(s.updatedAt || "");
        const locTime = String(commSettings.updatedAt || "");
        if (!locTime || srvTime >= locTime) {
          commSettings = {
            defaultRatePct: typeof s.defaultRatePct === "number" ? s.defaultRatePct : 10,
            monthlyGoalUsd: typeof s.monthlyGoalUsd === "number" ? s.monthlyGoalUsd : 1000,
            repRates: (s.repRates && typeof s.repRates === "object" && !Array.isArray(s.repRates)) ? s.repRates : {},
            manualAdjustments: Array.isArray(s.manualAdjustments) ? s.manualAdjustments : [],
            updatedAt: srvTime
          };
          try { localStorage.setItem(LS_COMMISSION_CFG, JSON.stringify(commSettings)); } catch (_) {}
          refreshCommissionKpiAndModals();
        }
      }
    } catch (_) {}
  }

  async function saveCommissionSettings() {
    commSettings.updatedAt = new Date().toISOString();
    try { localStorage.setItem(LS_COMMISSION_CFG, JSON.stringify(commSettings)); } catch (_) {}
    refreshCommissionKpiAndModals();
    await detectHubEndpoints();
    if (endpoints.commCfgUrl) {
      try {
        await fetch(endpoints.commCfgUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(commSettings)
        });
      } catch (_) {}
    }
  }

  function getRateForRep(repName) {
    const r = String(repName || "").trim();
    if (r && commSettings.repRates && typeof commSettings.repRates[r] === "number") {
      return commSettings.repRates[r];
    }
    return typeof commSettings.defaultRatePct === "number" ? commSettings.defaultRatePct : 10;
  }

  function isDealPaid(lead) {
    if (!lead || lead.status !== "won") return false;
    // Mặc định đơn Closed Won là "Đã thanh toán" trừ khi chọn rõ "Chờ thanh toán"
    return String(lead.paymentStatus || "Đã thanh toán").trim() !== "Chờ thanh toán";
  }

  function computeSingleDealCommission(lead) {
    if (!lead || lead.status !== "won") return { amount: 0, isManual: false, ratePct: 10, isPaid: false };
    const ratePct = getRateForRep(lead.assignedTo);
    const hasManual = lead.customCommissionAmount !== undefined && lead.customCommissionAmount !== null && lead.customCommissionAmount !== "";
    const autoAmt = Math.round(((Number(lead.dealValue) || 0) * ratePct)) / 100;
    const amount = hasManual ? Math.max(0, Number(lead.customCommissionAmount) || 0) : autoAmt;
    return {
      amount,
      autoAmt,
      isManual: hasManual,
      ratePct,
      isPaid: isDealPaid(lead)
    };
  }

  function isDateInPeriod(isoStr, periodKey, now) {
    if (periodKey === "all") return true;
    const d = isoStr ? new Date(isoStr) : now;
    if (isNaN(d.getTime())) return periodKey === "month";
    if (periodKey === "today") {
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    }
    // "month"
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  }

  function computeCommissionSummary(filterOpts) {
    const f = filterOpts || { period: "month", rep: "__ALL__" };
    const all = (bridge && bridge.getAllLeads ? bridge.getAllLeads() : []) || [];
    const now = new Date();

    let paidCommission = 0;
    let pendingCommission = 0;
    let todayPaidCommission = 0;
    let paidDealsCount = 0;
    let pendingDealsCount = 0;
    let manualBonusTotal = 0;
    const deals = [];

    for (let i = 0; i < all.length; i++) {
      const l = all[i];
      if (!l || l.status !== "won") continue;
      const rep = (l.assignedTo || "").trim() || "Chưa gán";
      if (f.rep && f.rep !== "__ALL__" && rep !== f.rep) continue;

      const dealTimestamp = l.wonAt || l.updatedAt || "";
      const cInfo = computeSingleDealCommission(l);

      if (cInfo.isPaid && isDateInPeriod(dealTimestamp, "today", now)) {
        todayPaidCommission += cInfo.amount;
      }

      if (!isDateInPeriod(dealTimestamp, f.period, now)) continue;

      if (cInfo.isPaid) {
        paidCommission += cInfo.amount;
        paidDealsCount++;
      } else {
        pendingCommission += cInfo.amount;
        pendingDealsCount++;
      }
      deals.push({ lead: l, comm: cInfo, rep, at: dealTimestamp });
    }

    for (const adj of commSettings.manualAdjustments || []) {
      if (!adj) continue;
      if (f.rep && f.rep !== "__ALL__" && adj.rep && adj.rep !== "__ALL__" && adj.rep !== f.rep) continue;
      if (!isDateInPeriod(adj.at, f.period, now)) continue;
      const amt = Number(adj.amount) || 0;
      manualBonusTotal += amt;
      if (isDateInPeriod(adj.at, "today", now)) {
        todayPaidCommission += amt;
      }
    }

    deals.sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));

    return {
      totalEarnedPaid: Math.max(0, paidCommission + manualBonusTotal),
      paidDealsCommissionOnly: paidCommission,
      manualBonusTotal,
      pendingCommission,
      todayPaidCommission: Math.max(0, todayPaidCommission),
      paidDealsCount,
      pendingDealsCount,
      goalUsd: Math.max(1, Number(commSettings.monthlyGoalUsd) || 1000),
      defaultRatePct: commSettings.defaultRatePct,
      deals
    };
  }

  function mountCommissionKpiAndModals() {
    // 1. Gắn Thẻ KPI #5 "💸 Hoa Hồng Đã Thu Tiền" ngay trên thanh Mini Dashboard
    const dash = document.querySelector(".mini-dashboard");
    if (dash && !document.getElementById("kpiCommissionCard")) {
      dash.classList.add("has-5-kpis");
      const card = document.createElement("div");
      card.id = "kpiCommissionCard";
      card.className = "kpi-card kpi-gold-comm";
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");
      card.title = "Bấm để xem chi tiết & chỉnh sửa thủ công Hoa hồng từng đơn đã thu tiền / thưởng nóng";
      card.innerHTML = `
        <div class="kpi-top">
          <div>
            <span class="kpi-label">💸 Hoa hồng đã thu tiền</span>
            <div class="kpi-value-row">
              <strong class="kpi-value kpi-comm-val" id="kpiPaidCommissionVal">$0</strong>
              <span class="kpi-comm-rate-pill" id="kpiCommRateBadge">10%</span>
            </div>
          </div>
          <div class="kpi-icon kpi-icon-gold">💸</div>
        </div>
        <div class="kpi-progress-track">
          <div class="kpi-progress-fill kpi-comm-progress" id="kpiCommProgressFill" style="width: 0%"></div>
        </div>
        <div class="kpi-foot">
          <span id="kpiCommPendingSub">⏳ Chờ thu: $0</span>
          <span class="kpi-comm-edit-link">✏️ Sửa tay →</span>
        </div>
      `;
      dash.appendChild(card);
      card.addEventListener("click", () => openCommissionModal());
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openCommissionModal();
        }
      });
    }

    // 2. Gắn ô Xem trước & Sửa tay Hoa hồng ngay trong Modal Chốt Đơn Thành Công (#wonForm)
    const wonForm = document.getElementById("wonForm");
    const wonNoteInput = document.getElementById("wonNoteInput");
    const wonNoteField = wonNoteInput ? wonNoteInput.closest(".form-field, .won-field") || wonNoteInput.parentNode : null;
    if (wonForm && wonNoteField && !document.getElementById("wonCommissionPreviewBox")) {
      const cBox = document.createElement("div");
      cBox.id = "wonCommissionPreviewBox";
      cBox.className = "won-comm-preview-box";
      cBox.innerHTML = `
        <div class="won-comm-left">
          <strong>💸 Hoa hồng Sale nhận (<span id="wonCommRateHint">10%</span>):</strong>
          <span id="wonCommPayStateHint" class="won-comm-pay-hint">🟢 Đã thu tiền → Cộng ngay vào Bộ đếm Hoa hồng!</span>
        </div>
        <div class="won-comm-right">
          <span class="won-comm-dollar">$</span>
          <input type="number" id="wonCustomCommissionInput" min="0" step="0.5" placeholder="Tự động" title="Để mặc định theo % hoặc gõ sửa tay trực tiếp số tiền Hoa hồng ($) của đơn này" />
        </div>
      `;
      wonNoteField.parentNode.insertBefore(cBox, wonNoteField);

      const valIn = document.getElementById("wonValueInput");
      const paySel = document.getElementById("wonPaymentStatusSelect");
      const commIn = document.getElementById("wonCustomCommissionInput");

      const updateWonLiveComm = () => {
        if (!commIn) return;
        const rep = bridge && bridge.getRepName ? bridge.getRepName() : "Leon";
        const rate = getRateForRep(rep);
        const rateEl = document.getElementById("wonCommRateHint");
        if (rateEl) rateEl.textContent = `${rate}%`;
        const dealV = Math.max(0, Number(valIn ? valIn.value : 0) || 0);
        const autoC = Math.round(dealV * rate) / 100;
        if (commIn.dataset.manualTouched !== "1") {
          commIn.value = dealV > 0 ? String(autoC) : "";
        }
        const payHint = document.getElementById("wonCommPayStateHint");
        if (payHint && paySel) {
          const paid = paySel.value !== "Chờ thanh toán";
          payHint.textContent = paid
            ? "🟢 Đã thanh toán → Cộng ngay vào Bộ đếm Hoa hồng!"
            : "⏳ Chờ thanh toán → Sẽ tự cộng ngay khi khách thanh toán";
          payHint.className = `won-comm-pay-hint ${paid ? "is-paid" : "is-pending"}`;
        }
      };

      if (commIn) {
        commIn.addEventListener("input", () => {
          commIn.dataset.manualTouched = commIn.value.trim() !== "" ? "1" : "0";
        });
      }
      if (valIn) valIn.addEventListener("input", updateWonLiveComm);
      if (paySel) paySel.addEventListener("change", updateWonLiveComm);
      document.querySelectorAll("#wonModalBackdrop .price-chip").forEach((ch) => {
        ch.addEventListener("click", () => setTimeout(updateWonLiveComm, 20));
      });
    }

    // 3. Modal Quản Lý & Chỉnh Sửa Thủ Công Hoa Hồng (#commissionModalBackdrop)
    if (!document.getElementById("commissionModalBackdrop")) {
      const bd = document.createElement("div");
      bd.id = "commissionModalBackdrop";
      bd.className = "modal-backdrop";
      bd.hidden = true;
      bd.innerHTML = `
        <div class="modal-card modal-xl comm-modal-card" role="dialog" aria-modal="true">
          <div class="modal-header">
            <div>
              <h2>💸 Bộ Đếm &amp; Quản Lý Hoa Hồng Sale (Tự Động &amp; Chỉnh Sửa Thủ Công)</h2>
              <p class="modal-sub">Tự động cộng hoa hồng ngay khi đơn chốt <strong>Đã thu tiền</strong> — Cho phép chỉnh sửa thủ công % mặc định, sửa trực tiếp số tiền ($) từng đơn hoặc cộng/trừ thưởng nóng.</p>
            </div>
            <button type="button" class="drawer-close" id="btnCloseCommissionModal">✕</button>
          </div>
          <div class="modal-body comm-modal-body" id="commissionModalBody"></div>
        </div>
      `;
      document.body.appendChild(bd);

      bd.addEventListener("click", handleCommissionModalClick);
      bd.addEventListener("change", handleCommissionModalChange);
    }
  }

  function refreshCommissionKpiAndModals() {
    // Luôn hiển thị tổng hoa hồng đã thu tiền (Toàn thời gian hoặc Tháng hiện tại — nếu tháng này = 0 mà tổng có đơn cũ thì vẫn hiện tổng thực nhận rõ ràng!)
    const monthSum = computeCommissionSummary({ period: "month", rep: "__ALL__" });
    const allSum = computeCommissionSummary({ period: "all", rep: "__ALL__" });
    const displaySum = monthSum.totalEarnedPaid > 0 || monthSum.pendingCommission > 0 ? monthSum : allSum;

    const valEl = document.getElementById("kpiPaidCommissionVal");
    const rateEl = document.getElementById("kpiCommRateBadge");
    const progEl = document.getElementById("kpiCommProgressFill");
    const subEl = document.getElementById("kpiCommPendingSub");

    if (valEl) valEl.textContent = fmtUsd(displaySum.totalEarnedPaid, true);
    if (rateEl) rateEl.textContent = `${commSettings.defaultRatePct}%`;
    if (progEl) {
      const pct = Math.min(100, Math.round((displaySum.totalEarnedPaid / displaySum.goalUsd) * 100));
      progEl.style.width = `${pct}%`;
    }
    if (subEl) {
      subEl.textContent = displaySum.pendingCommission > 0
        ? `⏳ Chờ thu: ${fmtUsd(displaySum.pendingCommission, true)}`
        : `🎯 Mục tiêu: ${fmtUsd(displaySum.goalUsd, false)}`;
    }

    const bd = document.getElementById("commissionModalBackdrop");
    if (bd && !bd.hidden) {
      renderCommissionModalContent();
    }
  }

  function openCommissionModal() {
    mountCommissionKpiAndModals();
    const bd = document.getElementById("commissionModalBackdrop");
    if (!bd) return;
    // Nếu tháng này chưa có đơn nào nhưng tổng lịch sử có đơn -> mặc định mở tab "Toàn bộ" để thấy ngay đơn hiện có
    const mSum = computeCommissionSummary({ period: "month", rep: commModalFilter.rep });
    const aSum = computeCommissionSummary({ period: "all", rep: commModalFilter.rep });
    if (mSum.deals.length === 0 && aSum.deals.length > 0) {
      commModalFilter.period = "all";
    }
    renderCommissionModalContent();
    bd.hidden = false;
  }

  function renderCommissionModalContent() {
    const body = document.getElementById("commissionModalBody");
    if (!body) return;
    const sum = computeCommissionSummary(commModalFilter);
    const teams = bridge && bridge.getSalesTeam ? bridge.getSalesTeam() : ["Leon", "Sully"];

    const repOptions = [`<option value="__ALL__" ${commModalFilter.rep === "__ALL__" ? "selected" : ""}>👥 Tất cả Đội Sale</option>`]
      .concat(teams.map((r) => `<option value="${esc(r)}" ${commModalFilter.rep === r ? "selected" : ""}>👩‍💼 ${esc(r)}</option>`))
      .join("");

    const dealsRowsHtml = sum.deals.length === 0
      ? `<tr><td colspan="5" style="text-align:center;padding:22px;color:#64748B;font-weight:700;">Chưa có đơn chốt nào trong bộ lọc thời gian này.</td></tr>`
      : sum.deals.map(({ lead, comm, rep, at }) => {
          const salonLbl = lead.salonName || lead._formattedPhone || lead.phone;
          const payBtn = comm.isPaid
            ? `<button type="button" class="comm-pay-pill is-paid" data-comm-act="toggle-paid" data-lead-id="${esc(lead.id)}" title="Bấm để đổi sang Chờ thanh toán">✓ Đã thu tiền</button>`
            : `<button type="button" class="comm-pay-pill is-pending" data-comm-act="toggle-paid" data-lead-id="${esc(lead.id)}" title="Khách đã thanh toán? Bấm 1 chạm để cộng ngay vào Hoa hồng thực nhận!">⏳ Chờ thu tiền (Bấm xác nhận)</button>`;
          const resetBtn = comm.isManual
            ? `<button type="button" class="comm-reset-auto-btn" data-comm-act="reset-auto-deal" data-lead-id="${esc(lead.id)}" title="Đưa về tính tự động ${comm.ratePct}% (${fmtUsd(comm.autoAmt, true)})">↺ ${comm.ratePct}%</button>`
            : `<span class="comm-auto-tag">Tự động ${comm.ratePct}%</span>`;

          return `
            <tr class="${comm.isPaid ? "" : "is-unpaid-row"}">
              <td>
                <strong>${esc(salonLbl)}</strong>
                <div style="font-size:12.5px;color:#64748B;">${esc(lead.dealPackage || "Gói dịch vụ")} • ${esc(fmtDateTimeShort(at))}</div>
              </td>
              <td><strong>👩‍💼 ${esc(rep)}</strong></td>
              <td><strong>${fmtUsd(lead.dealValue, false)}</strong></td>
              <td>${payBtn}</td>
              <td>
                <div class="comm-inline-edit-wrap">
                  <span class="comm-dollar-prefix">$</span>
                  <input
                    type="number"
                    class="comm-deal-amount-input ${comm.isManual ? "is-manual" : ""}"
                    data-comm-deal-input="${esc(lead.id)}"
                    min="0"
                    step="0.5"
                    value="${comm.amount}"
                    title="Sửa trực tiếp số tiền Hoa hồng ($) cho đơn này — Hệ thống tự động lưu ngay"
                  />
                  ${resetBtn}
                </div>
              </td>
            </tr>
          `;
        }).join("");

    const adjRowsHtml = (commSettings.manualAdjustments || []).length === 0
      ? `<div style="font-size:13px;color:#64748B;padding:6px 0;">Chưa có khoản thưởng nóng / điều chỉnh thủ công nào.</div>`
      : (commSettings.manualAdjustments || []).map((adj) => {
          const pos = (Number(adj.amount) || 0) >= 0;
          return `
            <div class="comm-adj-item">
              <div>
                <strong style="color:${pos ? "#059669" : "#DC2626"};">${pos ? "+" : ""}${fmtUsd(adj.amount, true)}</strong>
                <span> • ${esc(adj.note || "Thưởng / Điều chỉnh")} (${esc(adj.rep === "__ALL__" ? "Chung" : adj.rep)} • ${esc(fmtDateTimeShort(adj.at))})</span>
              </div>
              <button type="button" class="btn btn-ghost btn-xs" data-comm-act="del-adj" data-adj-id="${esc(adj.id)}">🗑️ Xóa</button>
            </div>
          `;
        }).join("");

    body.innerHTML = `
      <div class="comm-top-controls">
        <div class="comm-period-pills">
          <button type="button" class="comm-period-btn ${commModalFilter.period === "month" ? "active" : ""}" data-comm-period="month">📅 Tháng này</button>
          <button type="button" class="comm-period-btn ${commModalFilter.period === "today" ? "active" : ""}" data-comm-period="today">⚡ Hôm nay</button>
          <button type="button" class="comm-period-btn ${commModalFilter.period === "all" ? "active" : ""}" data-comm-period="all">🏆 Toàn thời gian</button>
          <select id="commFilterRepSelect" class="filter-select" style="min-height:36px;padding:5px 12px;">${repOptions}</select>
        </div>

        <div class="comm-rate-config-bar">
          <label>
            <span>% Hoa hồng mặc định:</span>
            <input type="number" id="commDefaultRateInput" min="0" max="100" step="0.5" value="${commSettings.defaultRatePct}" />
            <span>%</span>
          </label>
          <label>
            <span>🎯 Mục tiêu tháng ($):</span>
            <input type="number" id="commMonthlyGoalInput" min="10" step="50" value="${commSettings.monthlyGoalUsd}" />
          </label>
        </div>
      </div>

      <div class="comm-summary-cards">
        <div class="comm-sum-card is-earned">
          <span>💵 Đã thu tiền (Thực nhận)</span>
          <strong>${fmtUsd(sum.totalEarnedPaid, true)}</strong>
          <small>${sum.paidDealsCount} đơn đã thu tiền${sum.manualBonusTotal !== 0 ? ` (Gồm ${sum.manualBonusTotal >= 0 ? "+" : ""}${fmtUsd(sum.manualBonusTotal, true)} thưởng/điều chỉnh)` : ""}</small>
        </div>
        <div class="comm-sum-card is-pending">
          <span>⏳ Hoa hồng chờ khách thanh toán</span>
          <strong>${fmtUsd(sum.pendingCommission, true)}</strong>
          <small>${sum.pendingDealsCount} đơn đang chờ thu tiền</small>
        </div>
        <div class="comm-sum-card is-today">
          <span>🔥 Hoa hồng kiếm được hôm nay</span>
          <strong>${fmtUsd(sum.todayPaidCommission, true)}</strong>
          <small>Tạo động lực chốt &amp; thu tiền ngay trong ca!</small>
        </div>
      </div>

      <div class="comm-table-wrap">
        <table class="comm-deals-table">
          <thead>
            <tr>
              <th>Tiệm Nail &amp; Gói Dịch Vụ</th>
              <th>Sale</th>
              <th>Giá Trị HĐ</th>
              <th>Trạng Thái Thu Tiền (1-Chạm)</th>
              <th>Hoa Hồng ($) — Sửa Tay Trực Tiếp</th>
            </tr>
          </thead>
          <tbody>${dealsRowsHtml}</tbody>
        </table>
      </div>

      <div class="comm-manual-bonus-box">
        <div style="font-weight:900;color:#0F172A;margin-bottom:8px;">✨ Thưởng Nóng / Điều Chỉnh Hoa Hồng Thủ Công</div>
        <div class="comm-bonus-form">
          <select id="commBonusRepInput" class="filter-select" style="max-width:170px;">
            ${teams.map((r) => `<option value="${esc(r)}">👩‍💼 ${esc(r)}</option>`).join("")}
          </select>
          <input type="number" id="commBonusAmountInput" step="1" placeholder="Số tiền $ (VD: 50 hoặc -20)" style="max-width:210px;" />
          <input type="text" id="commBonusNoteInput" placeholder="Lý do thưởng nóng / điều chỉnh (VD: Thưởng nóng chốt gói 12 tháng)..." style="flex:1;min-width:200px;" />
          <button type="button" class="btn btn-soft-emerald btn-xs" data-comm-act="add-adj">➕ Cộng / Lưu Thủ Công</button>
        </div>
        <div class="comm-adj-list">${adjRowsHtml}</div>
      </div>
    `;
  }

  async function handleCommissionModalClick(e) {
    const bd = document.getElementById("commissionModalBackdrop");
    if (e.target === bd || e.target.closest("#btnCloseCommissionModal")) {
      if (bd) bd.hidden = true;
      return;
    }

    const pBtn = e.target.closest("[data-comm-period]");
    if (pBtn) {
      commModalFilter.period = pBtn.getAttribute("data-comm-period") || "month";
      renderCommissionModalContent();
      return;
    }

    const actBtn = e.target.closest("[data-comm-act]");
    if (!actBtn) return;
    const act = actBtn.getAttribute("data-comm-act");

    if (act === "toggle-paid") {
      const lid = actBtn.getAttribute("data-lead-id");
      const lead = lid && bridge && bridge.getLeadById ? bridge.getLeadById(lid) : null;
      if (!lead) return;
      const nextPaid = !isDealPaid(lead);
      lead.paymentStatus = nextPaid ? "Đã thanh toán" : "Chờ thanh toán";
      lead.updatedAt = new Date().toISOString();
      if (bridge.persistLead) await bridge.persistLead(lead);
      refreshCommissionKpiAndModals();
      if (bridge.toast) {
        bridge.toast(nextPaid
          ? `💸 Đã xác nhận THU TIỀN đơn ${lead.salonName || lead._formattedPhone} — Hoa hồng đã cộng ngay!`
          : `⏳ Đã chuyển đơn ${lead.salonName || lead._formattedPhone} sang Chờ thanh toán.`);
      }
      return;
    }

    if (act === "reset-auto-deal") {
      const lid = actBtn.getAttribute("data-lead-id");
      const lead = lid && bridge && bridge.getLeadById ? bridge.getLeadById(lid) : null;
      if (!lead) return;
      lead.customCommissionAmount = "";
      lead.updatedAt = new Date().toISOString();
      if (bridge.persistLead) await bridge.persistLead(lead);
      refreshCommissionKpiAndModals();
      if (bridge.toast) bridge.toast("↺ Đã đưa hoa hồng đơn hàng về tính tự động theo %!");
      return;
    }

    if (act === "add-adj") {
      const repIn = document.getElementById("commBonusRepInput");
      const amtIn = document.getElementById("commBonusAmountInput");
      const noteIn = document.getElementById("commBonusNoteInput");
      const amt = Number(amtIn ? amtIn.value : 0);
      if (!amt || !isFinite(amt)) {
        if (amtIn) amtIn.focus();
        if (bridge && bridge.toast) bridge.toast("Hãy nhập số tiền thưởng / điều chỉnh ($) khác 0!");
        return;
      }
      commSettings.manualAdjustments.unshift({
        id: `adj_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        rep: repIn ? repIn.value : "Leon",
        amount: amt,
        note: (noteIn && noteIn.value.trim()) || (amt > 0 ? "Thưởng nóng chốt đơn" : "Điều chỉnh thủ công"),
        at: new Date().toISOString()
      });
      await saveCommissionSettings();
      if (bridge && bridge.toast) bridge.toast("💸 Đã lưu khoản thưởng / điều chỉnh hoa hồng thủ công!");
      return;
    }

    if (act === "del-adj") {
      const id = actBtn.getAttribute("data-adj-id");
      commSettings.manualAdjustments = (commSettings.manualAdjustments || []).filter((x) => x.id !== id);
      await saveCommissionSettings();
    }
  }

  async function handleCommissionModalChange(e) {
    if (e.target && e.target.id === "commFilterRepSelect") {
      commModalFilter.rep = e.target.value || "__ALL__";
      renderCommissionModalContent();
      return;
    }
    if (e.target && e.target.id === "commDefaultRateInput") {
      commSettings.defaultRatePct = Math.max(0, Math.min(100, Number(e.target.value) || 0));
      await saveCommissionSettings();
      if (bridge && bridge.toast) bridge.toast(`✓ Đã lưu mức hoa hồng mặc định: ${commSettings.defaultRatePct}%`);
      return;
    }
    if (e.target && e.target.id === "commMonthlyGoalInput") {
      commSettings.monthlyGoalUsd = Math.max(10, Number(e.target.value) || 1000);
      await saveCommissionSettings();
      return;
    }
    const dealInput = e.target.closest("[data-comm-deal-input]");
    if (dealInput) {
      const lid = dealInput.getAttribute("data-comm-deal-input");
      const lead = lid && bridge && bridge.getLeadById ? bridge.getLeadById(lid) : null;
      if (!lead) return;
      const rawVal = dealInput.value.trim();
      if (rawVal === "") {
        lead.customCommissionAmount = "";
      } else {
        lead.customCommissionAmount = Math.max(0, Number(rawVal) || 0);
      }
      lead.updatedAt = new Date().toISOString();
      if (bridge.persistLead) await bridge.persistLead(lead);
      refreshCommissionKpiAndModals();
      if (bridge && bridge.toast) {
        bridge.toast(`💸 Đã lưu chỉnh sửa hoa hồng thủ công: ${fmtUsd(lead.customCommissionAmount, true)} cho ${lead.salonName || lead._formattedPhone}!`);
      }
    }
  }

  // Đọc giá trị sửa tay Hoa hồng từ Modal Chốt Đơn Thành Công (#wonModalBackdrop) khi Sale vừa bấm chốt đơn
  function applyPendingWonCommissionOverride(lead) {
    if (!lead) return;
    const commIn = document.getElementById("wonCustomCommissionInput");
    if (!commIn) return;
    if (commIn.dataset.manualTouched === "1" && commIn.value.trim() !== "") {
      lead.customCommissionAmount = Math.max(0, Number(commIn.value) || 0);
    }
    commIn.dataset.manualTouched = "0";
  }

  function prepareWonModalCommissionBox(lead) {
    const commIn = document.getElementById("wonCustomCommissionInput");
    const paySel = document.getElementById("wonPaymentStatusSelect");
    const rateEl = document.getElementById("wonCommRateHint");
    const payHint = document.getElementById("wonCommPayStateHint");
    if (!commIn || !lead) return;
    const rate = getRateForRep(lead.assignedTo || (bridge && bridge.getRepName ? bridge.getRepName() : "Leon"));
    if (rateEl) rateEl.textContent = `${rate}%`;
    const hasManual = lead.customCommissionAmount !== undefined && lead.customCommissionAmount !== null && lead.customCommissionAmount !== "";
    commIn.dataset.manualTouched = hasManual ? "1" : "0";
    if (hasManual) {
      commIn.value = String(lead.customCommissionAmount);
    } else if (lead.dealValue > 0) {
      commIn.value = String(Math.round(Number(lead.dealValue) * rate) / 100);
    } else {
      commIn.value = "";
    }
    if (payHint) {
      const paid = !paySel || paySel.value !== "Chờ thanh toán";
      payHint.textContent = paid
        ? "🟢 Đã thanh toán → Cộng ngay vào Bộ đếm Hoa hồng!"
        : "⏳ Chờ thanh toán → Sẽ tự cộng ngay khi khách thanh toán";
      payHint.className = `won-comm-pay-hint ${paid ? "is-paid" : "is-pending"}`;
    }
  }

  // Hiển thị & cho phép sửa nhanh Hoa hồng ngay trong thẻ Hợp đồng đã chốt (#drawerDealBox)
  function renderDrawerWonCommissionLine(lead) {
    const dealInfo = document.querySelector("#drawerDealBox .drawer-deal-info");
    if (!dealInfo) return;
    let slot = document.getElementById("drawerCommissionQuickLine");
    if (!lead || lead.status !== "won") {
      if (slot) slot.remove();
      return;
    }
    if (!slot) {
      slot = document.createElement("div");
      slot.id = "drawerCommissionQuickLine";
      slot.className = "drawer-comm-quick-line";
      dealInfo.appendChild(slot);
      slot.addEventListener("click", (e) => {
        if (e.target.closest("[data-open-comm-modal]")) {
          openCommissionModal();
        }
      });
    }
    const c = computeSingleDealCommission(lead);
    slot.innerHTML = `
      <span>💸 Hoa hồng Sale: <strong style="color:${c.isPaid ? "#047857" : "#B45309"};">${fmtUsd(c.amount, true)}</strong> (${c.isPaid ? "✓ Đã thu tiền" : "⏳ Chờ thu tiền"}${c.isManual ? " • Đã sửa tay" : ` • ${c.ratePct}%`})</span>
      <button type="button" class="btn-comm-mini-edit" data-open-comm-modal="1">✏️ Sửa tay</button>
    `;
  }

  function init(appBridge) {
    bridge = appBridge || {};
    loadCommissionSettingsLocal();
    loadUnreadRepliesLocal();
    mountMailModalTrackingTab();
    mountDealRescueToolbarAndModal();
    mountCommissionKpiAndModals();

    // Gắn nút bật & test Thông báo đẩy phản hồi Email vào modal Cài đặt (ngay cạnh nút Test SLA)
    const slaTestBtn = document.getElementById("btnTestSlaOverduePush");
    if (slaTestBtn && slaTestBtn.parentNode && !document.getElementById("btnTestMailReplyPushSettings")) {
      const toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "btn btn-soft-blue btn-xs";
      toggleBtn.setAttribute("data-email-reply-push-toggle", "1");
      toggleBtn.addEventListener("click", () => toggleOrEnableEmailReplyPush());

      const testReplyBtn = document.createElement("button");
      testReplyBtn.type = "button";
      testReplyBtn.id = "btnTestMailReplyPushSettings";
      testReplyBtn.className = "btn btn-soft-emerald btn-xs";
      testReplyBtn.textContent = "📩 Test Push Phản Hồi Email";
      testReplyBtn.title = "Kiểm thử ngay Thông báo đẩy nổi, âm báo, huy hiệu chưa đọc và OS Web Push khi khách trả lời Email";
      testReplyBtn.addEventListener("click", () => triggerSimulatedEmailEvent("reply"));

      slaTestBtn.insertAdjacentElement("afterend", testReplyBtn);
      slaTestBtn.insertAdjacentElement("afterend", toggleBtn);
      updateReplyPushPermissionLabels();
    }

    if (replyAlertChannel) {
      replyAlertChannel.onmessage = (ev) => {
        if (ev && ev.data && ev.data.type === "UNREAD_REPLIES_SYNC" && Array.isArray(ev.data.items)) {
          unreadReplies = ev.data.items;
          renderUnreadReplyBadges();
        }
      };
    }

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", (event) => {
        const msg = event && event.data;
        if (msg && msg.type === "NAILFLOW_NOTIFICATION_ACTION" && msg.replyEmail && bridge && bridge.openHostingerMail) {
          bridge.openHostingerMail({
            leadId: msg.leadId || null,
            mode: "compose",
            toEmail: msg.replyEmail,
            subjectOverride: formatReplySubject(msg.replySubject)
          });
        }
      });
    }

    refreshCommissionKpiAndModals();
    refreshRescueBadgeCount();

    pullCommissionSettingsServer();
    setTimeout(() => {
      pollEmailTrackingFeed(true);
      syncInboundHostingerEmailsQuietly();
    }, 1500);

    if (trackPollTimer) clearInterval(trackPollTimer);
    trackPollTimer = setInterval(() => {
      pollEmailTrackingFeed(false);
    }, 15000);

    // Quét hộp thư đến Hostinger mỗi 20 giây để phát hiện & đẩy thông báo phản hồi khách hàng gần như tức thì
    if (inboxSyncTimer) clearInterval(inboxSyncTimer);
    inboxSyncTimer = setInterval(() => {
      syncInboundHostingerEmailsQuietly();
    }, 20000);

    window.addEventListener("focus", () => {
      syncInboundHostingerEmailsQuietly();
      pollEmailTrackingFeed(false);
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        syncInboundHostingerEmailsQuietly();
        pollEmailTrackingFeed(false);
      }
    });

    // Theo dõi khi hộp thư INBOX / Sent render xong để gắn huy hiệu khớp CRM
    const mboxContainer = document.getElementById("mailboxItemsContainer");
    if (mboxContainer && typeof MutationObserver !== "undefined") {
      const obs = new MutationObserver(() => {
        mboxContainer.dataset.enhanced2way = "0";
        enhanceMailboxContainerIfRendered();
      });
      obs.observe(mboxContainer, { childList: true });
    }
  }

  window.SimpleCRMSalesIntelHub = {
    init,
    registerSentEmailLocal,
    evaluateLeadRiskAndRescue,
    renderRowIntelBadgesHtml,
    renderDrawerRiskAndEmailBanner,
    renderDrawerWonCommissionLine,
    prepareWonModalCommissionBox,
    applyPendingWonCommissionOverride,
    openCommissionModal,
    openDealRescueModal,
    triggerTestEmailReplyPush: () => triggerSimulatedEmailEvent("reply"),
    checkInboundEmailRepliesNow: () => syncInboundHostingerEmailsQuietly(),
    toggleEmailReplyPush: toggleOrEnableEmailReplyPush,
    onDataChanged: () => {
      refreshCommissionKpiAndModals();
      refreshRescueBadgeCount();
    }
  };
})();
