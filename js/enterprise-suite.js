// ==========================================================================
// Simple CRM — Enterprise Systems Suite (3 Priority Pillars)
// 1. RBAC Multi-User Accounts & Individual 6-Digit PINs + Immutable Audit Trail
//    + Anti-Export / Anti-Delete / Anti-Commission-Tamper Locks for Sale Role
// 2. Focus Power Dialer Mode (Full-Screen 1-Salon Cockpit + Hotkeys 1–5
//    + 3-Second Auto-Next Countdown + Dynamic 10s Cold Call Script)
// 3. Delta Sync & SQLite WAL Telemetry Monitor + 30-Day .json.gz Backup UI
// ==========================================================================
(function () {
  "use strict";

  const LS_LOCAL_RBAC_USERS = "simple_crm_local_rbac_users_v1";
  const LS_LOCAL_ACTIVE_USER = "simple_crm_auth_user_v1";
  const LS_LOCAL_AUDIT = "simple_crm_local_audit_v1";
  const LS_SIDEBAR_COLLAPSED = "simple_crm_sidebar_collapsed_v1";
  const LS_LOCAL_WEBHOOKS = "simple_crm_local_webhooks_v1";
  const MASTER_PIN_FALLBACK = "219920";

  let ctx = null;
  let currentUser = { id: "usr_admin_leon", name: "Leon", role: "admin", isAdmin: true };
  let rbacUsersCache = [];
  let auditLogsCache = [];
  let isPhpBackend = false;

  // Focus Power Dialer state
  let pdOpen = false;
  let pdQueue = [];
  let pdIndex = 0;
  let pdSessionStats = { dialed: 0, connected: 0, hotWarm: 0, skipped: 0 };
  let pdAutoNext = true;
  let pdCountdownTimer = null;
  let pdCountdownSec = 0;
  let pdVoiceRec = null;
  let pdVoiceActive = false;

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function detectPhpApiMode() {
    if (window.NailCRMDB && typeof window.NailCRMDB.getSyncState === "function") {
      const st = window.NailCRMDB.getSyncState();
      if (st && st.mode === "server_php") return true;
    }
    const p = window.location.pathname || "";
    return p.includes("/crm/sale") || p.includes("/crm/ops");
  }

  function readLocalRbacUsers() {
    try {
      const raw = localStorage.getItem(LS_LOCAL_RBAC_USERS);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr) && arr.length > 0) return arr;
      }
    } catch (_) {}
    const def = [
      { id: "usr_admin_leon", name: "Leon", role: "admin", pinHint: "219920", active: true, protected: true, createdAt: "2026-01-01T00:00:00Z" },
      { id: "usr_sale_sully", name: "Sully", role: "sale", pinHint: "112233", active: true, protected: false, createdAt: "2026-01-01T00:00:00Z" }
    ];
    try { localStorage.setItem(LS_LOCAL_RBAC_USERS, JSON.stringify(def)); } catch (_) {}
    return def;
  }

  function writeLocalRbacUsers(users) {
    try { localStorage.setItem(LS_LOCAL_RBAC_USERS, JSON.stringify(users)); } catch (_) {}
  }

  function readLocalAuditLogs() {
    try {
      const raw = localStorage.getItem(LS_LOCAL_AUDIT);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr;
      }
    } catch (_) {}
    return [];
  }

  function recordLocalAudit(action, target, summary) {
    const entry = {
      id: "aud_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      at: new Date().toISOString(),
      actor: currentUser.name || "Leon",
      role: currentUser.role || "admin",
      action: String(action || "event"),
      target: String(target || ""),
      summary: String(summary || "")
    };
    const logs = readLocalAuditLogs();
    logs.unshift(entry);
    if (logs.length > 200) logs.length = 200;
    try { localStorage.setItem(LS_LOCAL_AUDIT, JSON.stringify(logs)); } catch (_) {}
    auditLogsCache = logs;
    return entry;
  }

  function loadInitialUser() {
    if (window.SimpleCRMPinGate && typeof window.SimpleCRMPinGate.getCurrentUser === "function") {
      const u = window.SimpleCRMPinGate.getCurrentUser();
      if (u && u.name) {
        currentUser = {
          id: u.id || "usr_staff",
          name: u.name,
          role: u.role || "sale",
          isAdmin: Boolean(u.isAdmin || u.role === "admin")
        };
        return;
      }
    }
    try {
      const raw = localStorage.getItem(LS_LOCAL_ACTIVE_USER);
      if (raw) {
        const u = JSON.parse(raw);
        if (u && u.name && u.role) {
          currentUser = {
            id: u.id || "usr_staff",
            name: u.name,
            role: u.role,
            isAdmin: Boolean(u.isAdmin || u.role === "admin")
          };
          return;
        }
      }
    } catch (_) {}
    currentUser = { id: "usr_admin_leon", name: "Leon", role: "admin", isAdmin: true };
  }

  function isAdmin() {
    return Boolean(currentUser && (currentUser.isAdmin || currentUser.role === "admin"));
  }

  function setActiveUserLocal(u) {
    currentUser = {
      id: u.id || "usr_staff",
      name: u.name || "Staff",
      role: u.role || "sale",
      isAdmin: Boolean(u.isAdmin || u.role === "admin")
    };
    window.SimpleCRMAuthUser = currentUser;
    try {
      localStorage.setItem(LS_LOCAL_ACTIVE_USER, JSON.stringify(currentUser));
      if (window.NailCRMDB && typeof window.NailCRMDB.setRepName === "function") {
        window.NailCRMDB.setRepName(currentUser.name);
      }
    } catch (_) {}
    applyRbacGuardsToUI();
    renderRbacSettingsPanel();
    const repLabel = document.getElementById("repNameText");
    if (repLabel) repLabel.textContent = currentUser.name;
  }

  // ==================== 1. RBAC UI ENFORCEMENT (ANTI-EXPORT / ANTI-DELETE / ANTI-TAMPER) ====================
  function applyRbacGuardsToUI() {
    const admin = isAdmin();
    document.body.classList.toggle("rbac-role-sale", !admin);
    document.body.classList.toggle("rbac-role-admin", admin);

    const exportBtn = document.getElementById("btnOpenExport");
    const resetBtn = document.getElementById("btnToolFactoryReset");
    const clearDemoBtn = document.getElementById("btnToolClearDemo");
    const execForecastBtn = document.getElementById("btnOpenExecForecastSidebar");
    const commEditLink = document.querySelector(".kpi-comm-edit-link");
    const commCard = document.getElementById("kpiCommissionCard");

    const lockEl = (node, lockTitle) => {
      if (!node) return;
      if (!admin) {
        node.setAttribute("data-rbac-locked", "1");
        node.setAttribute("aria-disabled", "true");
        node.title = lockTitle;
        node.classList.add("is-rbac-locked");
      } else {
        node.removeAttribute("data-rbac-locked");
        node.removeAttribute("aria-disabled");
        node.classList.remove("is-rbac-locked");
      }
    };

    lockEl(exportBtn, "🔒 Chỉ tài khoản Admin mới được phép Export danh sách SĐT khách hàng");
    lockEl(resetBtn, "🔒 Chỉ tài khoản Admin mới được phép Reset kho dữ liệu gốc");
    lockEl(clearDemoBtn, "🔒 Chỉ tài khoản Admin mới được phép dọn kho dữ liệu");
    lockEl(execForecastBtn, "🔒 Trung tâm Dự báo Dòng tiền & Giờ vàng chỉ dành cho tài khoản Admin");
    if (commEditLink) {
      commEditLink.textContent = admin ? "✏️ Sửa tay →" : "🔒 Chỉ Admin";
      lockEl(commEditLink, "🔒 Chỉ Admin mới có quyền chỉnh sửa mức hoa hồng thủ công");
    }
    if (commCard) {
      commCard.classList.toggle("is-rbac-readonly", !admin);
    }

    // Khóa các nút Khôi phục & Tải Backup trong danh sách Daily Backups khi là Sale
    document.querySelectorAll("[data-restore-daily], [data-dl-daily]").forEach((btn) => {
      lockEl(btn, "🔒 Chỉ tài khoản Admin mới có quyền tải xuống hoặc khôi phục bản sao lưu");
    });

    // Hiển thị nhãn vai trò hiện tại trong modal Cài đặt
    const rolePill = document.getElementById("rbacCurrentUserPill");
    if (rolePill) {
      const icon = admin ? "🛡️" : currentUser.role === "ops" ? "🚀" : "👤";
      rolePill.textContent = `${icon} ${currentUser.name} • ${String(currentUser.role || "sale").toUpperCase()}`;
      rolePill.className = "rbac-role-pill " + (admin ? "is-admin" : "is-sale");
    }
  }

  function installCaptureGuards() {
    // Capture-phase click guard: chặn tuyệt đối thao tác bị khóa quyền ngay cả trước khi listener gốc chạy
    document.addEventListener(
      "click",
      (e) => {
        if (isAdmin()) return;
        const lockedTarget = e.target.closest(
          "#btnOpenExport, #btnToolFactoryReset, #btnToolClearDemo, #btnOpenExecForecastSidebar, [data-restore-daily], [data-dl-daily], #btnSaveCommissionModal, #btnAddManualCommAdj, [data-del-comm-adj]"
        );
        if (lockedTarget) {
          e.preventDefault();
          e.stopImmediatePropagation();
          recordLocalAudit("rbac_blocked", lockedTarget.id || "action", `Chặn thao tác nhạy cảm từ tài khoản ${currentUser.name} (${currentUser.role})`);
          if (ctx && ctx.toast) {
            ctx.toast("🔒 Chỉ tài khoản Admin mới có quyền Export data, Khôi phục Backup hoặc Chỉnh sửa Hoa hồng!");
          }
          return;
        }
        // Chặn mở modal sửa hoa hồng khi là Sale
        const commCard = e.target.closest("#kpiCommissionCard, .kpi-comm-edit-link");
        if (commCard) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (ctx && ctx.toast) {
            ctx.toast("🔒 Mục chỉnh sửa Hoa hồng chỉ dành cho tài khoản Admin.");
          }
        }
      },
      true
    );
  }

  // ==================== 2. RBAC USERS, AUDIT TRAIL & DELTA SYNC TELEMETRY IN SETTINGS ====================
  async function fetchRbacAndAuditData() {
    isPhpBackend = detectPhpApiMode();
    if (isPhpBackend) {
      try {
        const who = await fetch("api.php?action=whoami", { cache: "no-store" });
        if (who.ok) {
          const wj = await who.json();
          if (wj && wj.ok && wj.user) {
            currentUser = wj.user;
            applyRbacGuardsToUI();
          }
        }
        if (isAdmin()) {
          const [uRes, aRes] = await Promise.all([
            fetch("api.php?action=rbac_users", { cache: "no-store" }),
            fetch("api.php?action=audit_log&limit=80", { cache: "no-store" })
          ]);
          if (uRes.ok) {
            const uj = await uRes.json();
            if (uj && uj.ok && Array.isArray(uj.users)) rbacUsersCache = uj.users;
          }
          if (aRes.ok) {
            const aj = await aRes.json();
            if (aj && aj.ok && Array.isArray(aj.logs)) auditLogsCache = aj.logs;
          }
        }
      } catch (_) {}
    } else {
      rbacUsersCache = readLocalRbacUsers();
      auditLogsCache = readLocalAuditLogs();
    }
    renderRbacSettingsPanel();
  }

  function renderSyncTelemetryBar() {
    const el = document.getElementById("enterpriseSyncTelemetryBar");
    if (!el || !window.NailCRMDB) return;
    const st = window.NailCRMDB.getSyncState();
    const tel = (st && st.telemetry) || {};
    const engineLabel =
      tel.storageEngine === "sqlite_wal"
        ? "SQLite WAL + Delta Sync"
        : st.mode === "server_php"
        ? "Hostinger PHP + Delta Sync"
        : st.mode === "server_ps"
        ? "Realtime Server + Delta Sync"
        : "IndexedDB Cục Bộ";
    const msText = tel.lastSyncMs > 0 ? `${tel.lastSyncMs}ms` : "Sẵn sàng";
    el.innerHTML = `
      <span class="ent-tel-chip is-primary">⚡ Động cơ: <strong>${escapeHtml(engineLabel)}</strong></span>
      <span class="ent-tel-chip">🔒 Optimistic Locking: <strong>row_version</strong></span>
      <span class="ent-tel-chip">⏱️ Độ trễ gần nhất: <strong>${escapeHtml(msText)}</strong></span>
      <span class="ent-tel-chip">📦 Backup nén: <strong>.json.gz (30 ngày)</strong></span>
    `;
  }

  function renderRbacSettingsPanel() {
    renderSyncTelemetryBar();
    applyRbacGuardsToUI();

    const usersBody = document.getElementById("rbacUsersTableBody");
    const adminWrap = document.getElementById("rbacAdminManagementWrap");
    const saleNotice = document.getElementById("rbacSaleLockedNotice");
    const auditBody = document.getElementById("rbacAuditLogList");
    const previewBtn = document.getElementById("btnRbacTogglePreviewRole");

    if (adminWrap) adminWrap.hidden = !isAdmin();
    if (saleNotice) saleNotice.hidden = isAdmin();
    if (previewBtn) {
      previewBtn.textContent = isAdmin() ? "👤 Xem thử quyền Sale (Khóa Export)" : "🛡️ Quay lại quyền Admin (Leon)";
    }

    if (usersBody && isAdmin()) {
      const list = rbacUsersCache.length ? rbacUsersCache : readLocalRbacUsers();
      usersBody.innerHTML = list
        .map((u) => {
          const rBadge =
            u.role === "admin"
              ? '<span class="rbac-tag is-admin">ADMIN</span>'
              : u.role === "ops"
              ? '<span class="rbac-tag is-ops">OPS</span>'
              : '<span class="rbac-tag is-sale">SALE</span>';
          const statusTxt = u.active !== false ? '<span class="rbac-st-on">● Hoạt động</span>' : '<span class="rbac-st-off">○ Đã khóa</span>';
          const actions = u.protected
            ? '<span class="rbac-protected-lbl">Admin gốc (219920)</span>'
            : `<button type="button" class="btn btn-ghost btn-xs" data-rbac-toggle="${escapeHtml(u.id)}">${u.active !== false ? "🔒 Khóa" : "🔓 Mở"}</button>
               <button type="button" class="btn btn-danger-soft btn-xs" data-rbac-del="${escapeHtml(u.id)}">Xóa</button>`;
          return `
            <tr>
              <td><strong>${escapeHtml(u.name)}</strong></td>
              <td>${rBadge}</td>
              <td>${statusTxt}</td>
              <td style="text-align:right;white-space:nowrap;">${actions}</td>
            </tr>
          `;
        })
        .join("");
    }

    if (auditBody) {
      const logs = auditLogsCache.length ? auditLogsCache : readLocalAuditLogs();
      if (!logs.length) {
        auditBody.innerHTML = '<div class="daily-backup-empty">Chưa có bản ghi nhật ký kiểm soát nào. Mọi thao tác đăng nhập, chốt đơn, phân quyền và khôi phục sẽ tự động lưu tại đây.</div>';
      } else {
        auditBody.innerHTML = logs
          .slice(0, 30)
          .map((lg) => {
            const dt = lg.at ? new Date(lg.at).toLocaleString("vi-VN") : "";
            return `
              <div class="audit-row">
                <div class="audit-row-top">
                  <span class="audit-actor">${escapeHtml(lg.actor)} <small>(${escapeHtml(String(lg.role || "").toUpperCase())})</small></span>
                  <span class="audit-action-code">${escapeHtml(lg.action)}</span>
                  <span class="audit-time">${escapeHtml(dt)}</span>
                </div>
                <div class="audit-summary">${escapeHtml(lg.summary)}</div>
              </div>
            `;
          })
          .join("");
      }
    }
  }

  async function handleSaveRbacUserForm(e) {
    e.preventDefault();
    if (!isAdmin()) return;
    const nameIn = document.getElementById("rbacNewUserName");
    const roleIn = document.getElementById("rbacNewUserRole");
    const pinIn = document.getElementById("rbacNewUserPin");
    const name = String((nameIn && nameIn.value) || "").trim();
    const role = String((roleIn && roleIn.value) || "sale");
    const pin = String((pinIn && pinIn.value) || "").replace(/\D/g, "");
    if (!name) {
      if (ctx && ctx.toast) ctx.toast("⚠️ Vui lòng nhập tên nhân viên.");
      return;
    }
    if (pin.length !== 6) {
      if (ctx && ctx.toast) ctx.toast("⚠️ Mã PIN nhân viên phải gồm đúng 6 chữ số (VD: 112233).");
      return;
    }

    if (isPhpBackend) {
      try {
        const res = await fetch("api.php?action=rbac_users", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ op: "upsert", name, role, pin })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          if (ctx && ctx.toast) ctx.toast("❌ " + (data.error || "Không thể lưu tài khoản."));
          return;
        }
        rbacUsersCache = data.users || [];
        if (ctx && ctx.toast) ctx.toast(`✅ Đã cấp tài khoản ${name} (${role.toUpperCase()}) với mã PIN riêng 6 số!`);
        if (nameIn) nameIn.value = "";
        if (pinIn) pinIn.value = "";
        await fetchRbacAndAuditData();
        return;
      } catch (_) {}
    }

    const users = readLocalRbacUsers();
    if (users.some((u) => u.pinHint === pin)) {
      if (ctx && ctx.toast) ctx.toast("⚠️ Mã PIN 6 số này đã được dùng cho tài khoản khác!");
      return;
    }
    const newId = "usr_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5);
    users.push({ id: newId, name, role, pinHint: pin, active: true, protected: false, createdAt: new Date().toISOString() });
    writeLocalRbacUsers(users);
    rbacUsersCache = users;
    recordLocalAudit("rbac_create_user", newId, `Tạo tài khoản nhân viên ${name} (${role.toUpperCase()})`);
    if (nameIn) nameIn.value = "";
    if (pinIn) pinIn.value = "";
    renderRbacSettingsPanel();
    if (ctx && ctx.toast) ctx.toast(`✅ Đã tạo tài khoản ${name} (${role.toUpperCase()})!`);
  }

  async function handleRbacTableClick(e) {
    if (!isAdmin()) return;
    const togBtn = e.target.closest("[data-rbac-toggle]");
    const delBtn = e.target.closest("[data-rbac-del]");
    if (!togBtn && !delBtn) return;

    const uid = togBtn ? togBtn.getAttribute("data-rbac-toggle") : delBtn.getAttribute("data-rbac-del");
    const op = togBtn ? "toggle_active" : "delete";

    if (isPhpBackend) {
      try {
        const res = await fetch("api.php?action=rbac_users", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ op, id: uid })
        });
        const data = await res.json();
        if (res.ok && data.ok) {
          rbacUsersCache = data.users || [];
          await fetchRbacAndAuditData();
          if (ctx && ctx.toast) ctx.toast(op === "delete" ? "🗑️ Đã xóa tài khoản nhân viên." : "✅ Đã cập nhật trạng thái tài khoản.");
        } else if (ctx && ctx.toast) {
          ctx.toast("❌ " + (data.error || "Thao tác không hợp lệ."));
        }
        return;
      } catch (_) {}
    }

    const users = readLocalRbacUsers();
    const idx = users.findIndex((u) => u.id === uid);
    if (idx < 0 || users[idx].protected) return;
    if (op === "delete") {
      const n = users[idx].name;
      users.splice(idx, 1);
      recordLocalAudit("rbac_delete_user", uid, `Xóa tài khoản ${n}`);
    } else {
      users[idx].active = users[idx].active === false ? true : false;
      recordLocalAudit("rbac_toggle_user", uid, `${users[idx].active ? "Mở khóa" : "Tạm khóa"} tài khoản ${users[idx].name}`);
    }
    writeLocalRbacUsers(users);
    rbacUsersCache = users;
    renderRbacSettingsPanel();
    if (ctx && ctx.toast) ctx.toast(op === "delete" ? "🗑️ Đã xóa tài khoản." : "✅ Đã cập nhật trạng thái khóa tài khoản.");
  }

  function injectEnterpriseSettingsPanels() {
    const toolsList = document.querySelector("#dataToolsModalBackdrop .data-tools-list");
    if (!toolsList || document.getElementById("enterpriseRbacPanel")) return;

    const panel = document.createElement("div");
    panel.id = "enterpriseRbacPanel";
    panel.className = "enterprise-rbac-panel";
    panel.innerHTML = `
      <div class="ent-panel-head">
        <div>
          <strong>🛡️ Phân Quyền Tài Khoản (RBAC), Mã PIN Riêng &amp; Nhật Ký Kiểm Soát</strong>
          <p>Admin quản lý toàn hệ thống (Export, Khôi phục Backup, Sửa hoa hồng). Tài khoản Sale bị khóa Export hàng loạt, Xóa khách và Sửa tay hoa hồng.</p>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <span id="rbacCurrentUserPill" class="rbac-role-pill is-admin">🛡️ Leon • ADMIN</span>
          <button type="button" class="btn btn-soft-blue btn-xs" id="btnRbacTogglePreviewRole">👤 Xem thử quyền Sale (Khóa Export)</button>
        </div>
      </div>

      <div id="enterpriseSyncTelemetryBar" class="ent-telemetry-bar"></div>

      <div id="rbacSaleLockedNotice" class="rbac-sale-notice" hidden>
        🔒 Bạn đang ở chế độ tài khoản <strong>SALE</strong>: Nút <em>Export danh sách</em>, <em>Khôi phục Backup</em>, <em>Reset gốc</em> và <em>Sửa tay Hoa hồng</em> đã tự động khóa để bảo vệ dữ liệu công ty.
      </div>

      <div id="rbacAdminManagementWrap" class="rbac-admin-wrap">
        <form id="rbacAddUserForm" class="rbac-add-form">
          <input type="text" id="rbacNewUserName" placeholder="Tên nhân viên (VD: Sully, Minh...)" required />
          <select id="rbacNewUserRole">
            <option value="sale">👤 Sale (Khóa Export &amp; Xóa)</option>
            <option value="ops">🚀 Vận Hành / AM (Ops)</option>
            <option value="admin">🛡️ Quản Trị (Admin)</option>
          </select>
          <input type="text" id="rbacNewUserPin" inputmode="numeric" maxlength="6" placeholder="PIN 6 số (VD: 112233)" required />
          <button type="submit" class="btn btn-primary-save btn-xs">＋ Cấp PIN nhân viên</button>
        </form>

        <div class="rbac-table-wrap">
          <table class="rbac-users-table">
            <thead>
              <tr>
                <th>Nhân sự</th>
                <th>Vai trò</th>
                <th>Trạng thái</th>
                <th style="text-align:right;">Quản trị</th>
              </tr>
            </thead>
            <tbody id="rbacUsersTableBody"></tbody>
          </table>
        </div>

        <details class="rbac-audit-details">
          <summary>📜 Nhật Ký Kiểm Soát Hệ Thống (Audit Trail — Không thể chỉnh sửa)</summary>
          <div id="rbacAuditLogList" class="rbac-audit-list"></div>
        </details>

        <details class="rbac-audit-details" id="webhookConfigDetails">
          <summary>🔗 Cổng Kết Nối Outgoing Webhook (Slack • Zapier • Asana • HubSpot)</summary>
          <form id="outgoingWebhookForm" class="webhook-cfg-form">
            <label class="wh-toggle-row">
              <input type="checkbox" id="whChkEnabled" />
              <span><strong>Kích hoạt tự động bắn Webhook 24/7 từ máy chủ Hostinger</strong></span>
            </label>
            <div class="wh-grid">
              <label>
                <span>Slack Incoming Webhook URL (https://hooks.slack.com/...)</span>
                <input type="url" id="whInputSlack" placeholder="https://hooks.slack.com/services/..." />
              </label>
              <label>
                <span>Zapier / Make / Custom Webhook URL (Nối Asana, HubSpot, Sheets...)</span>
                <input type="url" id="whInputZapier" placeholder="https://hooks.zapier.com/hooks/catch/..." />
              </label>
            </div>
            <div class="wh-events-row">
              <label><input type="checkbox" id="whEvWon" checked /> 🎉 Chốt đơn Closed Won</label>
              <label><input type="checkbox" id="whEvReply" checked /> 📩 Khách phản hồi Email</label>
              <label><input type="checkbox" id="whEvSupport" checked /> 🔴 Support khẩn cấp</label>
            </div>
            <div class="wh-actions-row">
              <button type="submit" class="btn btn-primary-save btn-xs">💾 Lưu cấu hình Webhook</button>
              <button type="button" class="btn btn-soft-blue btn-xs" id="btnTestOutgoingWebhook">⚡ Gửi Test Webhook</button>
              <span id="whStatusText" class="wh-status-hint"></span>
            </div>
          </form>
        </details>
      </div>
    `;

    const backupPanel = toolsList.querySelector(".daily-backup-panel");
    if (backupPanel) {
      toolsList.insertBefore(panel, backupPanel);
    } else {
      toolsList.prepend(panel);
    }

    const addForm = document.getElementById("rbacAddUserForm");
    if (addForm) addForm.addEventListener("submit", handleSaveRbacUserForm);
    const tblBody = document.getElementById("rbacUsersTableBody");
    if (tblBody) tblBody.addEventListener("click", handleRbacTableClick);

    // Outgoing Webhook (Slack / Zapier / Asana / HubSpot) Form
    const whForm = document.getElementById("outgoingWebhookForm");
    const whTestBtn = document.getElementById("btnTestOutgoingWebhook");
    if (whForm) whForm.addEventListener("submit", handleSaveWebhookConfig);
    if (whTestBtn) whTestBtn.addEventListener("click", handleTestOutgoingWebhook);
    loadWebhookConfigToForm();

    const previewBtn = document.getElementById("btnRbacTogglePreviewRole");
    if (previewBtn) {
      previewBtn.addEventListener("click", () => {
        if (isAdmin()) {
          setActiveUserLocal({ id: "usr_sale_preview", name: "Sully (Sale)", role: "sale", isAdmin: false });
          recordLocalAudit("rbac_role_preview", "sale", "Admin bật chế độ kiểm thử phân quyền Sale");
          if (ctx && ctx.toast) ctx.toast("🔒 Đã chuyển sang chế độ xem quyền SALE — Export & Khôi phục Backup đã bị khóa!");
        } else {
          // Nếu đang trên Hostinger có PIN Gate thật và user gốc không phải admin thì mở PIN Gate; ngược lại quay về Admin Leon
          const realPinUser = window.SimpleCRMPinGate && window.SimpleCRMPinGate.getCurrentUser ? window.SimpleCRMPinGate.getCurrentUser() : null;
          if (isPhpBackend && realPinUser && !realPinUser.isAdmin) {
            if (window.SimpleCRMPinGate) window.SimpleCRMPinGate.lockNow();
            return;
          }
          setActiveUserLocal({ id: "usr_admin_leon", name: "Leon", role: "admin", isAdmin: true });
          if (ctx && ctx.toast) ctx.toast("🛡️ Đã trở về toàn quyền ADMIN (Leon).");
        }
      });
    }
  }

  // ==================== 3. FOCUS POWER DIALER MODE (1-SALON COCKPIT + HOTKEYS 1-5 + 3S AUTO-NEXT) ====================
  function ensurePowerDialerDOM() {
    if (document.getElementById("focusPowerDialerOverlay")) return;
    const overlay = document.createElement("div");
    overlay.id = "focusPowerDialerOverlay";
    overlay.className = "pd-overlay";
    overlay.hidden = true;
    overlay.innerHTML = `
      <div class="pd-shell" role="dialog" aria-modal="true" aria-labelledby="pdTitle">
        <header class="pd-topbar">
          <div class="pd-top-left">
            <span class="pd-badge-live">🎧 FOCUS POWER DIALER</span>
            <strong id="pdTitle" class="pd-queue-counter">Số 1 / 0</strong>
            <div class="pd-session-pills">
              <span class="pd-stat-pill">📞 Đã gọi: <strong id="pdStatDialed">0</strong></span>
              <span class="pd-stat-pill is-warm">🔥 Tiềm năng: <strong id="pdStatHotWarm">0</strong></span>
            </div>
          </div>
          <div class="pd-top-right">
            <label class="pd-autonext-toggle" title="Tự động đếm ngược 3 giây rồi chuyển sang số tiếp theo ngay sau khi bấm kết quả 1–5">
              <input type="checkbox" id="pdChkAutoNext" checked />
              <span>⚡ Tự nhảy số sau 3s</span>
            </label>
            <button type="button" class="btn btn-ghost btn-xs" id="pdBtnPrev" title="Số trước (Phím ←)">← Trước</button>
            <button type="button" class="btn btn-ghost btn-xs" id="pdBtnNext" title="Bỏ qua sang số tiếp theo (Phím →)">Bỏ qua →</button>
            <button type="button" class="btn btn-soft-blue btn-xs" id="pdBtnOpenFullDrawer">📋 Hồ sơ chi tiết</button>
            <button type="button" class="drawer-close" id="pdBtnClose" title="Đóng Power Dialer (Esc)">✕</button>
          </div>
        </header>

        <div id="pdCountdownBanner" class="pd-countdown-banner" hidden>
          <span id="pdCountdownText">⏭️ Tự động chuyển sang số tiếp theo trong <strong>3s</strong>...</span>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-ghost btn-xs" id="pdBtnPauseCountdown">⏸️ Tạm dừng (Space)</button>
            <button type="button" class="btn btn-primary-save btn-xs" id="pdBtnJumpNow">⏭️ Sang số tiếp ngay</button>
          </div>
        </div>

        <div class="pd-body">
          <!-- Cột Trái: Thẻ Tiệm Nail Tập Trung Tuyệt Đối -->
          <section class="pd-focus-card">
            <div class="pd-card-meta-row">
              <span id="pdStatePill" class="pd-state-chip">US</span>
              <span id="pdClockPill" class="pd-clock-chip">🕒 --:--</span>
              <span id="pdStagePill" class="pd-stage-chip">Kho Data Mới</span>
              <span id="pdCallCountPill" class="pd-callcount-chip">📞 0 lần gọi</span>
            </div>

            <div class="pd-phone-hero" id="pdPhoneHero">(000) 000-0000</div>
            <div class="pd-sub-region" id="pdSubRegion">Khu vực Mỹ</div>

            <div class="pd-primary-call-bar">
              <button type="button" class="pd-btn-call-hero" id="pdBtnCallNow">📞 Gọi Ngay (VoIP)</button>
              <button type="button" class="pd-btn-sec" id="pdBtnCopyPhone">📋 Copy</button>
              <button type="button" class="pd-btn-sec" id="pdBtnSmsTemplate">💬 Mẫu SMS</button>
              <button type="button" class="pd-btn-sec is-rc" id="pdBtnRcSms">🟠 RC SMS</button>
              <button type="button" class="pd-btn-sec" id="pdBtnProposal" title="Tạo Link Báo Giá Ký Tay Online 1 chạm">✍️ Báo Giá</button>
              <button type="button" class="pd-btn-sec" id="pdBtnOnboarding" title="Tạo Link Form Setup 1-Chạm trên simplemarketingus.com">📋 Form Setup</button>
            </div>

            <div class="pd-quick-edit-grid">
              <label>
                <span>Tên tiệm Nail (tự lưu)</span>
                <input type="text" id="pdInputSalon" placeholder="VD: Luxury Nails &amp; Spa..." />
              </label>
              <label>
                <span>Tên chủ tiệm (tự lưu)</span>
                <input type="text" id="pdInputOwner" placeholder="VD: Chị Lan / Anh Hùng..." />
              </label>
            </div>

            <div class="pd-note-box">
              <div class="pd-note-head">
                <strong>📝 Ghi chú nhanh cuộc gọi này (tự lưu kèm khi bấm phím 1–5)</strong>
                <button type="button" class="btn btn-ghost btn-xs" id="pdBtnVoiceNote">🎙️ Nói ghi chú</button>
              </div>
              <textarea id="pdInputNote" rows="2" placeholder="Nhập hoặc bấm 🎙️ đọc nhanh nội dung khách vừa trao đổi..."></textarea>
            </div>

            <div class="pd-history-box">
              <div class="pd-history-title">🕒 Lịch sử gọi gần nhất</div>
              <div id="pdRecentLogs" class="pd-recent-logs"></div>
            </div>
          </section>

          <!-- Cột Phải: Post-Call Macro 1-Chạm + 5 Phím Tắt Kết Quả + Kịch Bản Mở Lời 10 Giây -->
          <aside class="pd-side-panel">
            <div class="pd-disp-card pcm-pd-card" id="pdMacrosMount"></div>

            <div class="pd-disp-card">
              <div class="pd-disp-head">
                <strong>⚡ Chọn Kết Quả 1-Chạm (Bấm phím số 1 → 5 trên bàn phím)</strong>
                <label class="pd-sms-opt">
                  <input type="checkbox" id="pdChkOpenSmsOn3" checked />
                  <span>Tự mở Mẫu SMS khi bấm [3]</span>
                </label>
              </div>

              <div class="pd-disp-grid">
                <button type="button" class="pd-disp-btn is-cb" data-pd-disp="1">
                  <kbd>1</kbd>
                  <div>
                    <strong>📵 Không nghe máy / Voicemail</strong>
                    <span>Ghi log gọi nhỡ → Chuyển Gọi lại sau</span>
                  </div>
                </button>
                <button type="button" class="pd-disp-btn is-busy" data-pd-disp="2">
                  <kbd>2</kbd>
                  <div>
                    <strong>💅 Bận làm khách • Hẹn gọi lại (+3 giờ)</strong>
                    <span>Tự đặt lịch hẹn +3h → Chuyển Gọi lại sau</span>
                  </div>
                </button>
                <button type="button" class="pd-disp-btn is-warm" data-pd-disp="3">
                  <kbd>3</kbd>
                  <div>
                    <strong>💬 Quan tâm • Gửi SMS / Bảng giá</strong>
                    <span>Gắn tag Bảng giá → Tiềm năng vừa (SLA 48h)</span>
                  </div>
                </button>
                <button type="button" class="pd-disp-btn is-hot" data-pd-disp="4">
                  <kbd>4</kbd>
                  <div>
                    <strong>🔥 Rất Tiềm Năng (Hot Lead)</strong>
                    <span>Ưu tiên chốt nóng → Rất tiềm năng (SLA 24h)</span>
                  </div>
                </button>
                <button type="button" class="pd-disp-btn is-lost" data-pd-disp="5">
                  <kbd>5</kbd>
                  <div>
                    <strong>🚫 Sai số / Từ chối / Không nhu cầu</strong>
                    <span>Đóng số → Lưu trữ / Loại bỏ</span>
                  </div>
                </button>
              </div>
            </div>

            <div class="pd-script-card">
              <div class="pd-script-title">🗣️ Kịch Bản Mở Lời 10 Giây (Tự cá nhân hóa)</div>
              <div id="pdScriptContent" class="pd-script-body"></div>
            </div>
          </aside>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    document.getElementById("pdBtnClose").addEventListener("click", closePowerDialer);
    document.getElementById("pdBtnPrev").addEventListener("click", () => navigatePowerDialer(-1));
    document.getElementById("pdBtnNext").addEventListener("click", () => {
      pdSessionStats.skipped++;
      navigatePowerDialer(1);
    });
    document.getElementById("pdBtnPauseCountdown").addEventListener("click", cancelPdCountdown);
    document.getElementById("pdBtnJumpNow").addEventListener("click", () => {
      cancelPdCountdown();
      navigatePowerDialer(1);
    });
    document.getElementById("pdChkAutoNext").addEventListener("change", (e) => {
      pdAutoNext = Boolean(e.target.checked);
      if (!pdAutoNext) cancelPdCountdown();
    });
    document.getElementById("pdBtnOpenFullDrawer").addEventListener("click", () => {
      const lead = getActivePdLead();
      closePowerDialer();
      if (lead && ctx && ctx.openCallDrawer) ctx.openCallDrawer(lead.id);
    });

    document.getElementById("pdBtnCallNow").addEventListener("click", () => {
      const lead = getActivePdLead();
      if (!lead) return;
      if (window.SimpleCRMPowerTools && typeof window.SimpleCRMPowerTools.launchCall === "function") {
        window.SimpleCRMPowerTools.launchCall(lead.phone);
      } else {
        window.location.href = `tel:+1${lead.phone}`;
      }
      if (ctx && ctx.toast) ctx.toast(`📞 Đang mở cuộc gọi tới ${lead._formattedPhone || lead.phone}...`);
    });

    document.getElementById("pdBtnCopyPhone").addEventListener("click", (e) => {
      const lead = getActivePdLead();
      if (lead && ctx && ctx.copyText) ctx.copyText(`+1${lead.phone}`, e.currentTarget);
    });

    document.getElementById("pdBtnSmsTemplate").addEventListener("click", () => {
      const lead = getActivePdLead();
      if (!lead) return;
      cancelPdCountdown();
      if (window.SimpleCRMPowerTools && typeof window.SimpleCRMPowerTools.openSmsModal === "function") {
        window.SimpleCRMPowerTools.openSmsModal(lead.id);
      }
    });

    document.getElementById("pdBtnRcSms").addEventListener("click", (e) => {
      const lead = getActivePdLead();
      if (!lead) return;
      if (window.SimpleCRMSalesPowerTools && typeof window.SimpleCRMSalesPowerTools.launchRingCentralSmsDirect === "function") {
        window.SimpleCRMSalesPowerTools.launchRingCentralSmsDirect(lead, "", e);
      } else {
        window.location.assign(`rcapp://r/sms?type=new&number=+1${lead.phone}`);
      }
    });

    document.getElementById("pdBtnProposal").addEventListener("click", () => {
      const lead = getActivePdLead();
      if (!lead) return;
      cancelPdCountdown();
      if (window.SimpleCRMGrowthEngine && window.SimpleCRMGrowthEngine.openProposalModal) {
        window.SimpleCRMGrowthEngine.openProposalModal(lead.id);
      }
    });

    document.getElementById("pdBtnOnboarding").addEventListener("click", () => {
      const lead = getActivePdLead();
      if (!lead) return;
      cancelPdCountdown();
      if (window.SimpleCRMGrowthEngine && window.SimpleCRMGrowthEngine.openOnboardingModal) {
        window.SimpleCRMGrowthEngine.openOnboardingModal(lead.id);
      }
    });

    // Tự động lưu Tên tiệm & Tên chủ tiệm khi gõ xong trong Power Dialer
    const saveInlineField = async () => {
      const lead = getActivePdLead();
      if (!lead || !ctx || !ctx.persistLead) return;
      const sal = (document.getElementById("pdInputSalon").value || "").trim();
      const own = (document.getElementById("pdInputOwner").value || "").trim();
      if (sal !== (lead.salonName || "") || own !== (lead.ownerName || "")) {
        lead.salonName = sal;
        lead.ownerName = own;
        await ctx.persistLead(lead);
        renderPdScript(lead);
      }
    };
    document.getElementById("pdInputSalon").addEventListener("change", saveInlineField);
    document.getElementById("pdInputOwner").addEventListener("change", saveInlineField);

    // Voice-to-Text trong Power Dialer
    document.getElementById("pdBtnVoiceNote").addEventListener("click", togglePdVoice);

    // 5 nút kết quả 1-Chạm
    overlay.querySelectorAll("[data-pd-disp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        applyPowerDialerDisposition(btn.getAttribute("data-pd-disp"));
      });
    });

    // Phím tắt toàn cục khi đang mở Power Dialer
    document.addEventListener("keydown", (e) => {
      if (!pdOpen) return;
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : "";
      const isTyping = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target && e.target.isContentEditable);
      if (e.key === "Escape") {
        e.preventDefault();
        closePowerDialer();
        return;
      }
      if (isTyping) return;
      if (e.altKey && ["1", "2", "3", "4", "5"].includes(e.key)) {
        const macros = window.SimpleCRMPostCallMacros ? window.SimpleCRMPostCallMacros.getMacros() : [];
        const hit = macros[parseInt(e.key, 10) - 1];
        if (hit) {
          e.preventDefault();
          runPowerDialerMacro(hit.id, e);
          return;
        }
      }
      if (!e.altKey && !e.ctrlKey && !e.metaKey && ["1", "2", "3", "4", "5"].includes(e.key)) {
        e.preventDefault();
        applyPowerDialerDisposition(e.key);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        cancelPdCountdown();
        pdSessionStats.skipped++;
        navigatePowerDialer(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        cancelPdCountdown();
        navigatePowerDialer(-1);
      } else if (e.code === "Space" && pdCountdownTimer) {
        e.preventDefault();
        cancelPdCountdown();
      }
    });
  }

  function togglePdVoice() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const btn = document.getElementById("pdBtnVoiceNote");
    const noteEl = document.getElementById("pdInputNote");
    if (!SR) {
      if (ctx && ctx.toast) ctx.toast("⚠️ Trình duyệt này chưa hỗ trợ ghi âm giọng nói thành chữ.");
      return;
    }
    if (pdVoiceActive && pdVoiceRec) {
      try { pdVoiceRec.stop(); } catch (_) {}
      pdVoiceActive = false;
      if (btn) btn.textContent = "🎙️ Nói ghi chú";
      return;
    }
    pdVoiceRec = new SR();
    pdVoiceRec.lang = "vi-VN";
    pdVoiceRec.continuous = false;
    pdVoiceRec.interimResults = false;
    pdVoiceActive = true;
    if (btn) btn.textContent = "🔴 Đang nghe...";
    pdVoiceRec.onresult = (ev) => {
      const txt = ev.results && ev.results[0] && ev.results[0][0] ? ev.results[0][0].transcript : "";
      if (txt && noteEl) {
        noteEl.value = (noteEl.value ? noteEl.value.trim() + " " : "") + txt.trim();
      }
    };
    pdVoiceRec.onend = () => {
      pdVoiceActive = false;
      if (btn) btn.textContent = "🎙️ Nói ghi chú";
    };
    pdVoiceRec.onerror = () => {
      pdVoiceActive = false;
      if (btn) btn.textContent = "🎙️ Nói ghi chú";
    };
    try { pdVoiceRec.start(); } catch (_) {}
  }

  function getActivePdLead() {
    if (!pdQueue.length || pdIndex < 0 || pdIndex >= pdQueue.length) return null;
    const id = pdQueue[pdIndex];
    return ctx && ctx.getLeadById ? ctx.getLeadById(id) : null;
  }

  function renderPdScript(lead) {
    const el = document.getElementById("pdScriptContent");
    if (!el || !lead) return;
    const ownerCall = lead.ownerName ? lead.ownerName : "anh/chị chủ tiệm";
    const salonCall = lead.salonName ? `tiệm ${lead.salonName}` : "tiệm Nail mình";
    const rep = currentUser.name || (window.NailCRMDB ? window.NailCRMDB.getRepName() : "Leon");
    el.innerHTML = `
      <p><strong>1. Mở lời thân thiện (5s):</strong> "Dạ alo, em chào <strong>${escapeHtml(ownerCall)}</strong> ạ. Em là <strong>${escapeHtml(rep)}</strong> gọi từ Simple Marketing US chuyên hỗ trợ tăng khách Google Maps &amp; POS cho tiệm Nail ở bang <strong>${escapeHtml(lead.stateCode || "mình")}</strong>."</p>
      <p><strong>2. Gợi mở nhu cầu (5s):</strong> "Em xem trên Google Maps thấy <strong>${escapeHtml(salonCall)}</strong> làm đẹp mà lượng review đang ít hơn vài tiệm gần đó. Bên em có gói tăng 50–100 review thật &amp; kéo khách mới không ràng buộc hợp đồng — em nhắn bảng giá qua số cell cho ${escapeHtml(ownerCall)} xem thử lúc rảnh nhé?"</p>
    `;
  }

  function renderPowerDialerCard() {
    const lead = getActivePdLead();
    const total = pdQueue.length;
    const counterEl = document.getElementById("pdTitle");
    if (counterEl) counterEl.textContent = total > 0 ? `Số ${pdIndex + 1} / ${total.toLocaleString("vi-VN")}` : "Hết danh sách";

    const dialedEl = document.getElementById("pdStatDialed");
    const hwEl = document.getElementById("pdStatHotWarm");
    if (dialedEl) dialedEl.textContent = String(pdSessionStats.dialed);
    if (hwEl) hwEl.textContent = String(pdSessionStats.hotWarm);

    if (!lead) {
      if (ctx && ctx.toast) ctx.toast("🎉 Bạn đã gọi hết toàn bộ danh sách trong hàng đợi!");
      closePowerDialer();
      return;
    }

    const stageLabels = {
      raw: "Kho Data Mới",
      callback: "Gọi Lại Sau",
      low: "Ít Tiềm Năng",
      warm: "Tiềm Năng Vừa",
      hot: "Rất Tiềm Năng",
      won: "Chốt Thành Công",
      lost: "Lưu Trữ / Loại Bỏ"
    };

    document.getElementById("pdPhoneHero").textContent = lead._formattedPhone || lead.phone || "";
    document.getElementById("pdStatePill").textContent = lead.stateCode || "US";
    document.getElementById("pdSubRegion").textContent = lead.region || "Hoa Kỳ";
    document.getElementById("pdStagePill").textContent = stageLabels[lead.status] || lead.status;
    document.getElementById("pdCallCountPill").textContent = `📞 ${lead.callCount || 0} lần gọi`;

    // Tính giờ địa phương Mỹ của tiệm trực tiếp từ NailAreaEngine
    const clockPill = document.getElementById("pdClockPill");
    if (clockPill && window.NailAreaEngine && typeof window.NailAreaEngine.lookupAreaInfo === "function") {
      const area = window.NailAreaEngine.lookupAreaInfo(lead.phone || "");
      const iana = lead._ianaTz || area.ianaTz || "America/Chicago";
      const tzShort = lead._tzShort || area.tzShort || "CT";
      const ti = window.NailAreaEngine.getLocalTimeStatus(iana);
      const openFlag = Boolean(ti && ti.isOpenNow);
      clockPill.textContent = `${openFlag ? "🟢" : "🟡"} ${ti ? ti.timeText : "--:--"} (${tzShort}) • ${ti ? ti.label : "Giờ Mỹ"}`;
      clockPill.className = "pd-clock-chip " + (openFlag ? "is-open" : "is-closed");
    } else if (clockPill) {
      clockPill.textContent = `🕒 ${lead.timezone || "US Time"}`;
    }

    document.getElementById("pdInputSalon").value = lead.salonName || "";
    document.getElementById("pdInputOwner").value = lead.ownerName || "";
    document.getElementById("pdInputNote").value = "";

    const logsEl = document.getElementById("pdRecentLogs");
    const logs = Array.isArray(lead.callLogs) ? lead.callLogs : [];
    if (!logs.length) {
      logsEl.innerHTML = '<div class="pd-log-empty">Chưa có lịch sử cuộc gọi trước đó.</div>';
    } else {
      logsEl.innerHTML = logs
        .slice(0, 3)
        .map((lg) => {
          const dt = lg.at ? new Date(lg.at).toLocaleString("vi-VN") : "";
          return `<div class="pd-log-row"><span class="pd-log-at">${escapeHtml(dt)} • <strong>${escapeHtml(lg.by || "")}</strong></span><div>${escapeHtml(lg.note || "")}</div></div>`;
        })
        .join("");
    }

    renderPdScript(lead);

    const pdMacrosMount = document.getElementById("pdMacrosMount");
    if (pdMacrosMount && window.SimpleCRMPostCallMacros && window.SimpleCRMPostCallMacros.renderPowerDialerMacros) {
      window.SimpleCRMPostCallMacros.renderPowerDialerMacros(pdMacrosMount, (macroId, evObj) => {
        runPowerDialerMacro(macroId, evObj);
      });
    }
  }

  async function runPowerDialerMacro(macroId, eventObj) {
    const lead = getActivePdLead();
    if (!lead || !window.SimpleCRMPostCallMacros) return;
    cancelPdCountdown();
    const noteEl = document.getElementById("pdInputNote");
    const res = await window.SimpleCRMPostCallMacros.executeMacro(macroId, lead.id, {
      salonName: (document.getElementById("pdInputSalon") || {}).value,
      ownerName: (document.getElementById("pdInputOwner") || {}).value,
      extraNote: noteEl ? noteEl.value : "",
      clearNoteEl: noteEl,
      eventObj,
      onAfterPersist: (updatedLead) => {
        pdSessionStats.dialed++;
        if (updatedLead.status === "warm" || updatedLead.status === "hot") {
          pdSessionStats.connected++;
          pdSessionStats.hotWarm++;
        }
        recordLocalAudit("power_dialer_macro", updatedLead.id, `Macro ${macroId} → ${(updatedLead.status || "").toUpperCase()}`);
      }
    });
    renderPowerDialerCard();
    if (res && !res.openedFollowupUi) {
      startPdCountdown();
    }
  }

  function cancelPdCountdown() {
    if (pdCountdownTimer) {
      clearInterval(pdCountdownTimer);
      pdCountdownTimer = null;
    }
    const banner = document.getElementById("pdCountdownBanner");
    if (banner) banner.hidden = true;
  }

  function startPdCountdown() {
    cancelPdCountdown();
    if (!pdAutoNext) return;
    if (pdIndex + 1 >= pdQueue.length) return;
    pdCountdownSec = 3;
    const banner = document.getElementById("pdCountdownBanner");
    const textEl = document.getElementById("pdCountdownText");
    if (banner) banner.hidden = false;
    if (textEl) textEl.innerHTML = `⏭️ Đã lưu kết quả! Tự chuyển sang số tiếp theo trong <strong>${pdCountdownSec}s</strong>...`;
    pdCountdownTimer = setInterval(() => {
      pdCountdownSec--;
      if (pdCountdownSec <= 0) {
        cancelPdCountdown();
        navigatePowerDialer(1);
      } else if (textEl) {
        textEl.innerHTML = `⏭️ Đã lưu kết quả! Tự chuyển sang số tiếp theo trong <strong>${pdCountdownSec}s</strong>...`;
      }
    }, 1000);
  }

  function navigatePowerDialer(step) {
    cancelPdCountdown();
    const nextIdx = pdIndex + step;
    if (nextIdx < 0) return;
    if (nextIdx >= pdQueue.length) {
      if (ctx && ctx.toast) ctx.toast("🎉 Đã hoàn thành toàn bộ danh sách gọi liên tiếp!");
      closePowerDialer();
      return;
    }
    pdIndex = nextIdx;
    renderPowerDialerCard();
  }

  async function applyPowerDialerDisposition(code) {
    const lead = getActivePdLead();
    if (!lead || !ctx || !ctx.persistLead) return;
    cancelPdCountdown();

    const customNote = (document.getElementById("pdInputNote").value || "").trim();
    const sal = (document.getElementById("pdInputSalon").value || "").trim();
    const own = (document.getElementById("pdInputOwner").value || "").trim();
    lead.salonName = sal;
    lead.ownerName = own;

    const nowIso = new Date().toISOString();
    const rep = currentUser.name || (window.NailCRMDB ? window.NailCRMDB.getRepName() : "Leon");
    const tags = Array.isArray(lead.tags) ? [...lead.tags] : [];
    const addTag = (t) => { if (t && !tags.includes(t)) tags.push(t); };

    let nextStatus = lead.status || "raw";
    let noteSummary = "";
    let shouldOpenSms = false;

    if (code === "1") {
      nextStatus = "callback";
      addTag("Không bắt máy");
      noteSummary = "📵 [Power Dialer] Gọi không nghe máy / Voicemail";
    } else if (code === "2") {
      nextStatus = "callback";
      addTag("Đang làm khách - gọi lại");
      const fuDate = new Date(Date.now() + 3 * 3600 * 1000);
      lead.followUpAt = fuDate.toISOString();
      noteSummary = "💅 [Power Dialer] Chủ tiệm đang bận làm khách — tự hẹn gọi lại sau 3 giờ";
    } else if (code === "3") {
      nextStatus = "warm";
      addTag("Quan tâm bảng giá");
      lead.lastCaredAt = Date.now();
      pdSessionStats.connected++;
      pdSessionStats.hotWarm++;
      noteSummary = "💬 [Power Dialer] Khách quan tâm — gửi SMS bảng giá (Tiềm năng vừa • SLA 48h)";
      const chkSms = document.getElementById("pdChkOpenSmsOn3");
      shouldOpenSms = Boolean(chkSms && chkSms.checked);
    } else if (code === "4") {
      nextStatus = "hot";
      addTag("Rất tiềm năng");
      lead.lastCaredAt = Date.now();
      pdSessionStats.connected++;
      pdSessionStats.hotWarm++;
      noteSummary = "🔥 [Power Dialer] Chủ tiệm có nhu cầu rõ rệt — xếp Rất tiềm năng (SLA 24h)";
    } else if (code === "5") {
      nextStatus = "lost";
      noteSummary = "🚫 [Power Dialer] Sai số / Từ chối / Không có nhu cầu";
    }

    const finalNote = customNote ? `${noteSummary} — ${customNote}` : noteSummary;
    lead.status = nextStatus;
    lead.tags = tags;
    lead.callCount = (Number(lead.callCount) || 0) + 1;
    lead.lastCalledAt = nowIso;
    lead.assignedTo = lead.assignedTo || rep;
    lead.updatedAt = nowIso;
    lead.updatedBy = rep;
    if (!Array.isArray(lead.callLogs)) lead.callLogs = [];
    lead.callLogs.unshift({
      id: "log_pd_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
      at: nowIso,
      by: rep,
      note: finalNote,
      tags: tags.slice(0, 4),
      stageTo: nextStatus
    });

    pdSessionStats.dialed++;
    await ctx.persistLead(lead);
    recordLocalAudit("power_dialer_call", lead.id, `${lead._formattedPhone || lead.phone} → ${nextStatus.toUpperCase()}`);

    if (ctx && ctx.toast) {
      ctx.toast(`✅ Đã ghi kết quả & chuyển ${lead._formattedPhone || lead.phone} → ${nextStatus.toUpperCase()}`);
    }

    if (shouldOpenSms && window.SimpleCRMSalesPowerTools && typeof window.SimpleCRMSalesPowerTools.openQuickSmsModal === "function") {
      window.SimpleCRMSalesPowerTools.openQuickSmsModal(lead.id, { templateId: "tpl_pricing_50rev" });
      renderPowerDialerCard();
      return;
    }

    renderPowerDialerCard();
    startPdCountdown();
  }

  function openPowerDialer() {
    if (!ctx || !ctx.getFilteredLeads) return;
    const list = ctx.getFilteredLeads();
    if (!list || !list.length) {
      if (ctx.toast) ctx.toast("Danh sách hiện tại đang trống!");
      return;
    }
    ensurePowerDialerDOM();
    pdQueue = list.map((l) => l.id);
    const startIdx = typeof ctx.getPageStartIndex === "function" ? ctx.getPageStartIndex() : 0;
    pdIndex = Math.min(Math.max(0, startIdx), pdQueue.length - 1);
    pdSessionStats = { dialed: 0, connected: 0, hotWarm: 0, skipped: 0 };
    pdOpen = true;
    const ov = document.getElementById("focusPowerDialerOverlay");
    if (ov) ov.hidden = false;
    renderPowerDialerCard();
  }

  function closePowerDialer() {
    cancelPdCountdown();
    pdOpen = false;
    const ov = document.getElementById("focusPowerDialerOverlay");
    if (ov) ov.hidden = true;
  }

  async function loadWebhookConfigToForm() {
    let cfg = { enabled: false, slackUrl: "", zapierUrl: "", onClosedWon: true, onEmailReply: true, onUrgentSupport: true };
    if (isPhpBackend && isAdmin()) {
      try {
        const res = await fetch("api.php?action=outgoing_webhooks", { cache: "no-store" });
        if (res.ok) {
          const d = await res.json();
          if (d && d.ok && d.config) cfg = Object.assign(cfg, d.config);
        }
      } catch (_) {}
    } else {
      try {
        const raw = localStorage.getItem(LS_LOCAL_WEBHOOKS);
        if (raw) cfg = Object.assign(cfg, JSON.parse(raw) || {});
      } catch (_) {}
    }
    const enEl = document.getElementById("whChkEnabled");
    const slEl = document.getElementById("whInputSlack");
    const zpEl = document.getElementById("whInputZapier");
    const wEl = document.getElementById("whEvWon");
    const rEl = document.getElementById("whEvReply");
    const sEl = document.getElementById("whEvSupport");
    if (enEl) enEl.checked = Boolean(cfg.enabled);
    if (slEl) slEl.value = cfg.slackUrl || "";
    if (zpEl) zpEl.value = cfg.zapierUrl || "";
    if (wEl) wEl.checked = cfg.onClosedWon !== false;
    if (rEl) rEl.checked = cfg.onEmailReply !== false;
    if (sEl) sEl.checked = cfg.onUrgentSupport !== false;
  }

  async function handleSaveWebhookConfig(e) {
    e.preventDefault();
    if (!isAdmin()) return;
    const payload = {
      op: "save",
      enabled: Boolean(document.getElementById("whChkEnabled") && document.getElementById("whChkEnabled").checked),
      slackUrl: String((document.getElementById("whInputSlack") && document.getElementById("whInputSlack").value) || "").trim(),
      zapierUrl: String((document.getElementById("whInputZapier") && document.getElementById("whInputZapier").value) || "").trim(),
      onClosedWon: Boolean(document.getElementById("whEvWon") && document.getElementById("whEvWon").checked),
      onEmailReply: Boolean(document.getElementById("whEvReply") && document.getElementById("whEvReply").checked),
      onUrgentSupport: Boolean(document.getElementById("whEvSupport") && document.getElementById("whEvSupport").checked)
    };
    try { localStorage.setItem(LS_LOCAL_WEBHOOKS, JSON.stringify(payload)); } catch (_) {}
    const stEl = document.getElementById("whStatusText");
    if (isPhpBackend) {
      try {
        const res = await fetch("api.php?action=outgoing_webhooks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (res.ok && data.ok) {
          if (stEl) stEl.textContent = "✅ Đã lưu trực tiếp lên máy chủ Hostinger!";
          if (ctx && ctx.toast) ctx.toast("✅ Đã lưu cấu hình Outgoing Webhook (Slack / Zapier)!");
          return;
        }
      } catch (_) {}
    }
    recordLocalAudit("webhook_config", "outgoing_webhooks", `Cập nhật Webhook (${payload.enabled ? "BẬT" : "TẮT"})`);
    if (stEl) stEl.textContent = "✅ Đã lưu cấu hình Webhook!";
    if (ctx && ctx.toast) ctx.toast("✅ Đã lưu cấu hình Outgoing Webhook!");
  }

  async function handleTestOutgoingWebhook() {
    if (!isAdmin()) return;
    const stEl = document.getElementById("whStatusText");
    const slackUrl = String((document.getElementById("whInputSlack") && document.getElementById("whInputSlack").value) || "").trim();
    const zapierUrl = String((document.getElementById("whInputZapier") && document.getElementById("whInputZapier").value) || "").trim();
    if (!slackUrl && !zapierUrl) {
      if (stEl) stEl.textContent = "⚠️ Nhập ít nhất 1 đường link Slack hoặc Zapier Webhook (https://...) trước khi test.";
      return;
    }
    if (stEl) stEl.textContent = "⏳ Đang gửi tín hiệu kiểm thử...";
    if (isPhpBackend) {
      try {
        const res = await fetch("api.php?action=outgoing_webhooks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ op: "test" })
        });
        const data = await res.json();
        if (res.ok && data.ok) {
          const r = (data.testResult && data.testResult.results) || {};
          const summary = Object.entries(r).map(([k, v]) => `${k.toUpperCase()}: ${v.ok ? "OK (" + v.code + ")" : "Lỗi (" + (v.error || v.code) + ")"}`).join(" • ");
          if (stEl) stEl.textContent = summary || "✅ Đã gửi test!";
          if (ctx && ctx.toast) ctx.toast("⚡ Kết quả Test Webhook: " + (summary || "Đã gửi"));
          return;
        }
      } catch (_) {}
    }
    if (stEl) stEl.textContent = "✅ Đã lưu URL — khi chạy trên Hostinger (/crm/), máy chủ PHP sẽ gửi trực tiếp 24/7 không bị chặn CORS.";
    if (ctx && ctx.toast) ctx.toast("ℹ️ Cấu hình Webhook sẵn sàng — sẽ gửi tự động khi chạy trên máy chủ Hostinger PHP!");
  }

  // ==================== 4. COLLAPSIBLE ENTERPRISE SIDEBAR (218PX <-> 58PX ICON RAIL) ====================
  function applySidebarCollapsedState(collapsed) {
    const shell = document.querySelector(".crm-workspace-shell");
    const ico = document.getElementById("sidebarCollapseIcon");
    const lbl = document.getElementById("sidebarCollapseLabel");
    if (shell) shell.classList.toggle("is-sidebar-collapsed", Boolean(collapsed));
    if (ico) ico.textContent = collapsed ? "◨" : "◧";
    if (lbl) lbl.textContent = collapsed ? "Mở rộng" : "Thu gọn thanh";
    try { localStorage.setItem(LS_SIDEBAR_COLLAPSED, collapsed ? "1" : "0"); } catch (_) {}
  }

  function initCollapsibleSidebar() {
    const btn = document.getElementById("btnToggleSidebarRail");
    if (!btn) return;
    let saved = false;
    try { saved = localStorage.getItem(LS_SIDEBAR_COLLAPSED) === "1"; } catch (_) {}
    applySidebarCollapsedState(saved);
    btn.addEventListener("click", () => {
      const shell = document.querySelector(".crm-workspace-shell");
      const next = !(shell && shell.classList.contains("is-sidebar-collapsed"));
      applySidebarCollapsedState(next);
    });
  }

  function init(options) {
    ctx = options || {};
    loadInitialUser();
    injectEnterpriseSettingsPanels();
    initCollapsibleSidebar();
    installCaptureGuards();
    applyRbacGuardsToUI();

    window.addEventListener("simplecrm:auth-changed", (ev) => {
      if (ev && ev.detail && ev.detail.name) {
        currentUser = {
          id: ev.detail.id || "usr_staff",
          name: ev.detail.name,
          role: ev.detail.role || "sale",
          isAdmin: Boolean(ev.detail.isAdmin || ev.detail.role === "admin")
        };
        applyRbacGuardsToUI();
        renderRbacSettingsPanel();
      }
    });

    window.addEventListener("simplecrm:backend-ready", () => {
      fetchRbacAndAuditData();
    });

    const dataToolsBtn = document.getElementById("btnOpenDataTools");
    if (dataToolsBtn) {
      dataToolsBtn.addEventListener("click", () => {
        fetchRbacAndAuditData();
        setTimeout(applyRbacGuardsToUI, 250);
      });
    }

    // Tự áp dụng lại lock lên danh sách backup sau khi render async
    const backupWrap = document.getElementById("dailyBackupsListWrap");
    if (backupWrap && typeof MutationObserver !== "undefined") {
      new MutationObserver(() => applyRbacGuardsToUI()).observe(backupWrap, { childList: true, subtree: true });
    }

    setTimeout(fetchRbacAndAuditData, 600);
  }

  window.SimpleCRMEnterprise = {
    init,
    openPowerDialer,
    closePowerDialer,
    isAdmin,
    getCurrentUser: () => Object.assign({}, currentUser),
    recordAudit: recordLocalAudit,
    refreshPanel: fetchRbacAndAuditData
  };
})();
