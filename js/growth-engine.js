// ==========================================================================
// Simple CRM — Revenue Growth Engine (4 Core Modules)
//   1. ✍️ Interactive Mobile Proposal & 1-Tap Digital Signature (proposal.php -> Auto Won + Ops)
//   2. 📋 1-Tap Branded Salon Onboarding Portal (onboarding.php on simplemarketingus.com -> Auto Sync Ops + Sale)
//   3. 🗓️ Smart 4-Step Follow-Up Playbook (Day 0/2/5/14) + Tự Xoay Khung Giờ Vàng + Ngủ Đông 30 Ngày
//   4. 📈 Executive Revenue Forecast (Sale + Ops) & Bản Đồ Giờ Vàng Tự Học Theo Bang Mỹ (Admin)
// ==========================================================================
(function () {
  "use strict";

  const LS_PROPOSALS_LOCAL = "simplecrm_salon_proposals_v1";
  const LS_ONBOARDINGS_LOCAL = "simplecrm_salon_onboardings_v1";
  const LS_ZELLE_DEFAULT = "simplecrm_proposal_zelle_default_v1";
  const DEFAULT_GOOGLE_SITES_ONBOARDING_URL = "https://sites.google.com/view/simplemarketing-cngngknailsalo/full-page-embed";

  const PLAYBOOK_STEPS = [
    { idx: 0, day: 0, short: "Ngày 0", title: "Gọi + Gửi Bảng giá & Thông tin dịch vụ SMS", channel: "RingCentral SMS", offsetDays: 0 },
    { idx: 1, day: 2, short: "Ngày 2", title: "Gọi lại lệch khung giờ + Case Study cùng bang", channel: "Call (Lệch giờ)", offsetDays: 2 },
    { idx: 2, day: 5, short: "Ngày 5", title: "Gửi Email Hostinger + Link Báo giá ký tay", channel: "Email + Proposal", offsetDays: 3 },
    { idx: 3, day: 14, short: "Ngày 14", title: "Tin nhắn Break-up nhẹ nhàng kích thích phản hồi", channel: "SMS Follow-up", offsetDays: 9 }
  ];

  const PROPOSAL_PRESETS = [
    { id: "rev50", name: "Gói Tăng 50 Google Reviews 5★ Thật", cycle: "Gói lẻ 30 ngày", price: 149, deliverables: ["Tăng 50 đánh giá 5★ thật tối ưu từ khóa dịch vụ Nail", "Tối ưu ảnh bìa, danh mục & giờ mở cửa Google Maps", "Báo cáo tiến độ trực tiếp Live Link 24/7", "Không ràng buộc hợp đồng dài hạn"] },
    { id: "rev100", name: "Gói Tăng 100 Google Reviews 5★ + Local SEO", cycle: "Gói lẻ 45 ngày", price: 279, deliverables: ["Tăng 100 đánh giá 5★ tự nhiên giúp vượt đối thủ Top 3", "Tối ưu Google Business Profile & phản hồi review cũ", "Báo cáo tiến độ trực tiếp song ngữ Việt/Anh", "Không ràng buộc hợp đồng — hỗ trợ 1-1"] },
    { id: "mkt3m", name: "Gói Marketing Tổng Thể 3 Tháng", cycle: "3 tháng", price: 397, deliverables: ["Chăm sóc & tối ưu thứ hạng Google Maps hàng tuần", "Tăng trưởng Review 5★ đều đặn + xử lý review xấu", "Thiết kế ấn phẩm khuyến mãi / bảng giá theo mùa lễ", "Báo cáo tăng trưởng định kỳ & hỗ trợ tiếng Việt 1-1"] },
    { id: "combo6m", name: "Gói Combo 6 Tháng Marketing + Hệ Thống Máy POS", cycle: "6 tháng", price: 749, deliverables: ["Full Marketing Google Maps SEO + Đẩy Review 5★ liên tục", "Trang bị hệ thống máy POS / Check-in chuyên dụng tiệm Nail", "Cài đặt menu, bảng giá & đào tạo nhân viên sử dụng tận tình", "Bảo hành kỹ thuật & Account Manager chăm sóc 1-1"] },
    { id: "combo12m", name: "Gói Combo 12 Tháng Toàn Diện + Website + POS", cycle: "12 tháng", price: 1399, deliverables: ["Website chuẩn Mỹ + Booking Online + Local SEO Top Khu Vực", "Hệ thống máy POS / Check-in + chiến dịch SMS kéo khách quay lại", "Đẩy mạnh đánh giá Google Maps 5★ & thương hiệu quanh năm", "Ưu đãi mức giá tốt nhất năm & hỗ trợ VIP 24/7"] }
  ];

  let ctx = null;
  let activeProposalLeadId = null;
  let lastProposalObj = null;
  let activeOnboardingLeadId = null;
  let lastOnboardingObj = null;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtUsd(n) {
    return "$" + Math.round(Number(n) || 0).toLocaleString("en-US");
  }

  function isPhpMode() {
    if (window.NailCRMDB && typeof window.NailCRMDB.getSyncState === "function") {
      const st = window.NailCRMDB.getSyncState();
      if (st && st.mode === "server_php") return true;
    }
    return (window.location.pathname || "").includes("/crm/sale");
  }

  function genToken24() {
    try {
      if (window.crypto && window.crypto.getRandomValues) {
        const b = new Uint8Array(12);
        window.crypto.getRandomValues(b);
        return Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");
      }
    } catch (_) {}
    return ("grw" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12)).slice(0, 24);
  }

  function buildPublicCrmPageUrl(pageFile, token, lang) {
    const cleanLang = lang === "en" ? "en" : "vi";
    const origin = window.location.protocol.startsWith("http") ? window.location.origin : "";
    const path = window.location.pathname || "";
    if (origin && (path.includes("/sale/") || path.endsWith("/sale"))) {
      const base = path.replace(/\/sale(?:\/.*)?$/, "");
      return `${origin}${base}/${pageFile}?k=${encodeURIComponent(token)}&lang=${cleanLang}`;
    }
    return `https://simplemarketingus.com/crm/${pageFile}?k=${encodeURIComponent(token)}&lang=${cleanLang}`;
  }

  // ==========================================================================
  // 1. MODAL 1: INTERACTIVE MOBILE PROPOSAL & 1-TAP DIGITAL SIGNATURE
  // ==========================================================================
  function ensureProposalModalDOM() {
    if (document.getElementById("salonProposalModalBackdrop")) return;
    const bd = document.createElement("div");
    bd.id = "salonProposalModalBackdrop";
    bd.className = "modal-backdrop";
    bd.hidden = true;
    bd.innerHTML = `
      <div class="modal-card modal-lg grw-modal-card" role="dialog" aria-modal="true" aria-labelledby="propModalTitle">
        <div class="modal-header">
          <div>
            <h2 id="propModalTitle">✍️ Tạo Link Báo Giá &amp; Ký Duyệt 1-Chạm Trên Điện Thoại (proposal.php)</h2>
            <p class="modal-sub">Khách mở link trên điện thoại → Xem gói + QR Zelle + Ký tên bằng ngón tay → Hệ thống tự chuyển Closed Won &amp; đổ thẳng sang CRM Vận Hành!</p>
          </div>
          <button type="button" class="drawer-close" id="btnCloseProposalModal">✕</button>
        </div>
        <div class="modal-body grw-modal-body">
          <div class="grw-form-grid-4">
            <label><span>Tên tiệm Nail (*)</span><input type="text" id="propSalonName" placeholder="VD: Luxury Nails" /></label>
            <label><span>Tên chủ tiệm</span><input type="text" id="propOwnerName" placeholder="VD: Chị Lan" /></label>
            <label><span>Chọn nhanh gói dịch vụ</span>
              <select id="propPresetSelect">
                ${PROPOSAL_PRESETS.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} ($${p.price})</option>`).join("")}
              </select>
            </label>
            <label><span>Giá gói (USD)</span><input type="number" id="propPrice" value="397" min="0" /></label>
          </div>

          <div class="grw-form-grid-4" style="grid-template-columns:1.5fr 1fr 1.2fr 1.2fr;">
            <label><span>Tên gói hiển thị</span><input type="text" id="propPkgName" /></label>
            <label><span>Chu kỳ gói</span><input type="text" id="propCycle" value="3 tháng" /></label>
            <label><span>Thông tin Zelle (Email / SĐT)</span><input type="text" id="propZelle" placeholder="VD: pay@simplemarketingus.com" /></label>
            <label><span>Link thanh toán Thẻ / Stripe (tùy chọn)</span><input type="url" id="propPayLink" placeholder="https://buy.stripe.com/..." /></label>
          </div>

          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:700;color:#64748B;">
            <span>Các hạng mục cam kết (mỗi dòng 1 hạng mục):</span>
            <textarea id="propDeliverablesTa" rows="4"></textarea>
          </label>

          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:700;color:#64748B;">
            <span>Ưu đãi / Cam kết đặc biệt kèm theo (tùy chọn):</span>
            <input type="text" id="propCustomNote" placeholder="VD: Tặng thêm 15 ngày chạy miễn phí nếu thanh toán trong hôm nay..." />
          </label>

          <div id="propGeneratedBox" class="grw-hook-box" hidden>
            <strong>🔗 Link Báo Giá &amp; Ký Tay Sẵn Sàng Gửi Khách (Song ngữ VI / EN):</strong>
            <code id="propGeneratedUrlCode" class="grw-link-code"></code>
          </div>
        </div>
        <div class="modal-actions grw-modal-footer">
          <button type="button" class="btn btn-soft-blue" id="btnPropPreview" hidden>👁️ Xem Trước Trang Ký Tay</button>
          <button type="button" class="btn btn-soft-emerald" id="btnPropCopyLink" hidden>📋 Copy Link Báo Giá</button>
          <button type="button" class="btn btn-soft-blue" id="btnPropSendRc" hidden>🟠 Gửi RingCentral SMS</button>
          <button type="button" class="btn btn-primary-save" id="btnGenerateProposal">✍️ Tạo Link Báo Giá &amp; Ký Duyệt Ngay</button>
        </div>
      </div>
    `;
    document.body.appendChild(bd);

    document.getElementById("btnCloseProposalModal").addEventListener("click", () => { bd.hidden = true; });
    bd.addEventListener("click", (e) => { if (e.target === bd) bd.hidden = true; });

    const presetSel = document.getElementById("propPresetSelect");
    const applyPreset = () => {
      const p = PROPOSAL_PRESETS.find((x) => x.id === presetSel.value) || PROPOSAL_PRESETS[2];
      document.getElementById("propPkgName").value = p.name;
      document.getElementById("propCycle").value = p.cycle;
      document.getElementById("propPrice").value = String(p.price);
      document.getElementById("propDeliverablesTa").value = p.deliverables.join("\n");
    };
    presetSel.addEventListener("change", applyPreset);
    applyPreset();

    document.getElementById("btnGenerateProposal").addEventListener("click", createInteractiveProposal);
    document.getElementById("btnPropCopyLink").addEventListener("click", () => {
      if (lastProposalObj && lastProposalObj.proposalUrl && ctx && ctx.copyText) {
        ctx.copyText(lastProposalObj.proposalUrl, document.getElementById("btnPropCopyLink"));
        if (ctx.toast) ctx.toast("📋 Đã copy Link Báo Giá & Ký Duyệt!");
      }
    });
    document.getElementById("btnPropPreview").addEventListener("click", () => {
      if (!lastProposalObj) return;
      openProposalPreviewWindow(lastProposalObj);
    });
    document.getElementById("btnPropSendRc").addEventListener("click", (e) => {
      if (!lastProposalObj) return;
      const lead = activeProposalLeadId && ctx && ctx.getLeadById ? ctx.getLeadById(activeProposalLeadId) : null;
      const smsTxt = `Dạ chào ${lastProposalObj.ownerName || "anh/chị"}, em gửi link xác nhận gói ${lastProposalObj.packageName} ($${lastProposalObj.dealValue}) — không ràng buộc hợp đồng. Anh/chị mở trên điện thoại ký xác nhận 1 chạm để bên em triển khai ngay nhé:\n${lastProposalObj.proposalUrl}`;
      if (lead && window.SimpleCRMSalesPowerTools && window.SimpleCRMSalesPowerTools.launchRingCentralSmsDirect) {
        window.SimpleCRMSalesPowerTools.launchRingCentralSmsDirect(lead, smsTxt, e);
      } else if (ctx && ctx.copyText) {
        ctx.copyText(smsTxt);
        if (ctx.toast) ctx.toast("📋 Đã copy tin nhắn kèm Link Báo Giá!");
      }
    });
  }

  async function createInteractiveProposal() {
    const lead = activeProposalLeadId && ctx && ctx.getLeadById ? ctx.getLeadById(activeProposalLeadId) : null;
    const salonName = (document.getElementById("propSalonName").value || "").trim() || (lead && lead.salonName) || "Tiệm Nail";
    const ownerName = (document.getElementById("propOwnerName").value || "").trim() || (lead && lead.ownerName) || "";
    const packageName = (document.getElementById("propPkgName").value || "").trim() || "Gói Marketing";
    const billingCycle = (document.getElementById("propCycle").value || "").trim() || "3 tháng";
    const dealValue = Math.max(0, Number(document.getElementById("propPrice").value) || 0);
    const zelleInfo = (document.getElementById("propZelle").value || "").trim();
    const paymentLink = (document.getElementById("propPayLink").value || "").trim();
    const customNote = (document.getElementById("propCustomNote").value || "").trim();
    const deliverables = (document.getElementById("propDeliverablesTa").value || "").split("\n").map((s) => s.trim()).filter(Boolean);

    if (zelleInfo) {
      try { localStorage.setItem(LS_ZELLE_DEFAULT, zelleInfo); } catch (_) {}
    }

    const token = genToken24();
    const propObj = {
      token,
      leadId: lead ? lead.id : "",
      salonName,
      ownerName,
      phone: (lead && lead.phone) || "",
      email: (lead && lead.email) || "",
      stateCode: (lead && lead.stateCode) || "CA",
      packageName,
      billingCycle,
      dealValue,
      deliverables,
      zelleInfo,
      paymentLink,
      customNote,
      salesRep: (window.NailCRMDB && window.NailCRMDB.getRepName) ? window.NailCRMDB.getRepName() : "Leon",
      status: "sent",
      createdAt: new Date().toISOString()
    };

    let proposalUrl = buildPublicCrmPageUrl("proposal.php", token, "vi");
    if (isPhpMode()) {
      try {
        const res = await fetch("api.php?action=salon_proposals", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(propObj)
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.ok && data.proposalUrl) proposalUrl = data.proposalUrl;
        }
      } catch (_) {}
    }
    propObj.proposalUrl = proposalUrl;
    lastProposalObj = propObj;

    try {
      const map = JSON.parse(localStorage.getItem(LS_PROPOSALS_LOCAL) || "{}") || {};
      map[token] = propObj;
      localStorage.setItem(LS_PROPOSALS_LOCAL, JSON.stringify(map));
    } catch (_) {}

    if (lead && ctx && ctx.persistLead) {
      lead.lastProposalToken = token;
      lead.lastProposalUrl = proposalUrl;
      if (!Array.isArray(lead.callLogs)) lead.callLogs = [];
      lead.callLogs.unshift({
        id: "log_prop_" + Date.now(),
        at: new Date().toISOString(),
        by: propObj.salesRep,
        note: `✍️ [Link Báo Giá Ký Tay] Đã tạo đề xuất ${packageName} (${fmtUsd(dealValue)}) cho ${salonName}`,
        stageTo: lead.status,
        isSystemOnly: true
      });
      await ctx.persistLead(lead);
    }

    document.getElementById("propGeneratedUrlCode").textContent = proposalUrl;
    document.getElementById("propGeneratedBox").hidden = false;
    ["btnPropPreview", "btnPropCopyLink", "btnPropSendRc"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.hidden = false;
    });
    if (ctx && ctx.toast) ctx.toast("✅ Đã tạo Link Báo Giá & Ký Tay 1-Chạm (proposal.php)!");
  }

  function openProposalPreviewWindow(p) {
    if (isPhpMode() && p.proposalUrl && /^https?:\/\//i.test(p.proposalUrl)) {
      window.open(p.proposalUrl, "_blank", "noopener");
      return;
    }
    const delivs = (p.deliverables || []).map((d) => `<div style="padding:8px 10px;border-radius:8px;background:#F8FAFC;border:1px solid #E2E8F0;margin-bottom:6px;font-size:13.5px;">✔ ${esc(d)}</div>`).join("");
    const html = `<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.salonName)} — Báo Giá Ký Tay</title><style>body{margin:0;background:#F6F8F8;color:#0F172A;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Inter',sans-serif;padding:20px 14px 44px;}.w{max-width:720px;margin:0 auto;display:flex;flex-direction:column;gap:14px;}.c{background:#fff;border:1px solid #E2E8F0;border-radius:14px;padding:18px 20px;}.hero{background:#0B2A24;color:#fff;border-radius:14px;padding:22px;}</style></head><body><div class="w"><div class="c" style="border-top:3px solid #0B2A24;"><div style="font-size:11px;font-weight:800;color:#0F766E;">SIMPLE MARKETING US • ĐỀ XUẤT TRIỂN KHAI DỊCH VỤ</div><h1 style="margin:4px 0 0;font-size:20px;color:#0B2A24;">${esc(p.salonName)}</h1></div><div class="hero"><div style="font-size:12px;color:#CCFBF1;font-weight:700;">✓ Không ràng buộc hợp đồng • Báo cáo tiến độ minh bạch</div><div style="font-size:20px;font-weight:800;margin-top:6px;">${esc(p.packageName)}</div><div style="font-size:36px;font-weight:800;color:#CCFBF1;margin-top:8px;">$${Number(p.dealValue || 0).toLocaleString("en-US")} <span style="font-size:14px;color:#99F6E4;">/ ${esc(p.billingCycle)}</span></div></div><div class="c"><h2 style="margin:0 0 10px;font-size:15px;color:#0B2A24;">✅ Hạng Mục Cam Kết</h2>${delivs}${p.zelleInfo ? `<div style="margin-top:10px;padding:10px;border-radius:8px;background:#F0FDFA;border:1px solid #99F6E4;font-size:13.5px;"><strong>💳 Zelle:</strong> ${esc(p.zelleInfo)}</div>` : ""}</div><div class="c"><h2 style="margin:0 0 10px;font-size:15px;color:#0B2A24;">✍️ Khung Ký Tay Trực Tiếp (Chạy đầy đủ trên Hostinger /crm/proposal.php)</h2><div style="height:110px;border:1.5px dashed #94A3B8;border-radius:10px;display:flex;align-items:center;justify-content:center;color:#94A3B8;font-size:13px;">Khách hàng ký tay bằng ngón tay tại đây → Tự chuyển Closed Won &amp; đổ sang Ops</div></div></div></body></html>`;
    const w = window.open("", "_blank", "width=820,height=800");
    if (w) { w.document.open(); w.document.write(html); w.document.close(); }
  }

  function openProposalModal(leadId, prefill) {
    ensureProposalModalDOM();
    activeProposalLeadId = leadId || null;
    const lead = leadId && ctx && ctx.getLeadById ? ctx.getLeadById(leadId) : null;
    const pf = prefill && typeof prefill === "object" ? prefill : {};
    document.getElementById("propSalonName").value = pf.salonName || (lead && lead.salonName) || "";
    document.getElementById("propOwnerName").value = pf.ownerName || (lead && lead.ownerName) || "";
    if (pf.packageName) document.getElementById("propPkgName").value = pf.packageName;
    if (pf.dealValue !== undefined && Number(pf.dealValue) > 0) document.getElementById("propPrice").value = String(pf.dealValue);
    try {
      const defZelle = localStorage.getItem(LS_ZELLE_DEFAULT) || "";
      if (defZelle && !document.getElementById("propZelle").value) {
        document.getElementById("propZelle").value = defZelle;
      }
    } catch (_) {}
    document.getElementById("propGeneratedBox").hidden = true;
    ["btnPropPreview", "btnPropCopyLink", "btnPropSendRc"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.hidden = true;
    });
    document.getElementById("salonProposalModalBackdrop").hidden = false;
  }

  // ==========================================================================
  // 2. MODAL 2: 1-TAP BRANDED SALON ONBOARDING PORTAL (onboarding.php on simplemarketingus.com)
  // ==========================================================================
  function ensureOnboardingModalDOM() {
    if (document.getElementById("salonOnboardingModalBackdrop")) return;
    const bd = document.createElement("div");
    bd.id = "salonOnboardingModalBackdrop";
    bd.className = "modal-backdrop";
    bd.hidden = true;
    bd.innerHTML = `
      <div class="modal-card modal-lg grw-modal-card" role="dialog" aria-modal="true" aria-labelledby="onbModalTitle">
        <div class="modal-header">
          <div>
            <h2 id="onbModalTitle">📋 Tạo Link Form Setup 1-Chạm Trên simplemarketingus.com (onboarding.php)</h2>
            <p class="modal-sub">Khách mở link riêng trên <strong>simplemarketingus.com</strong> → Điền thông tin tiệm &amp; tải ảnh Menu/logo (hoặc chuyển sang Form Google Sites tích hợp) → Tự đổ thẳng vào Client Vault CRM Vận Hành!</p>
          </div>
          <button type="button" class="drawer-close" id="btnCloseOnboardingModal">✕</button>
        </div>
        <div class="modal-body grw-modal-body">
          <div class="grw-form-grid-4">
            <label><span>Tên tiệm Nail (*)</span><input type="text" id="onbSalonName" placeholder="VD: Luxury Nails &amp; Spa" /></label>
            <label><span>Tên chủ tiệm</span><input type="text" id="onbOwnerName" placeholder="VD: Chị Lan / John Nguyen" /></label>
            <label><span>SĐT di động chủ tiệm</span><input type="text" id="onbPhone" placeholder="(713) 000-0000" /></label>
            <label><span>Email khách hàng</span><input type="email" id="onbEmail" placeholder="owner@salon.com" /></label>
          </div>

          <div class="grw-form-grid-4" style="grid-template-columns:1.5fr 0.9fr 1fr 1.4fr;">
            <label><span>Gói dịch vụ khách đăng ký</span><input type="text" id="onbPkgName" placeholder="VD: Gói Combo 6 Tháng + Ello POS" /></label>
            <label><span>Ngôn ngữ mở sẵn</span>
              <select id="onbDefaultLang">
                <option value="en">🇺🇸 English (Chuẩn Mỹ)</option>
                <option value="vi">🇻🇳 Tiếng Việt</option>
              </select>
            </label>
            <label class="grw-check-inline" style="margin-top:18px;">
              <input type="checkbox" id="onbIncludesPos" />
              <span>Có kèm giao máy POS</span>
            </label>
            <label><span>Link Google Sites nhúng kèm</span><input type="url" id="onbGsitesUrl" value="${esc(DEFAULT_GOOGLE_SITES_ONBOARDING_URL)}" /></label>
          </div>

          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:700;color:#64748B;">
            <span>Ghi chú / Lời nhắn riêng cho khách hàng hiển thị trên đầu Form (tùy chọn):</span>
            <input type="text" id="onbCustomNote" placeholder="VD: Anh/Chị vui lòng gửi ảnh bảng giá Menu & địa chỉ nhận máy POS trước thứ 5 để team triển khai sớm nhé..." />
          </label>

          <div id="onbGeneratedBox" class="grw-hook-box" hidden>
            <strong>🔗 Link Form Setup 1-Chạm Trên simplemarketingus.com (Song ngữ EN / VI):</strong>
            <code id="onbGeneratedUrlCode" class="grw-link-code"></code>
          </div>
        </div>
        <div class="modal-actions grw-modal-footer">
          <button type="button" class="btn btn-soft-blue" id="btnOnbPreview" hidden>👁️ Xem Trước Trang Form</button>
          <button type="button" class="btn btn-soft-emerald" id="btnOnbCopyLink" hidden>📋 Copy Link Setup</button>
          <button type="button" class="btn btn-soft-blue" id="btnOnbSendRc" hidden>🟠 Gửi RingCentral SMS</button>
          <button type="button" class="btn btn-soft-emerald" id="btnOnbSendMail" hidden>✉️ Mở Mail Nhanh (Mẫu Business)</button>
          <button type="button" class="btn btn-primary-save" id="btnGenerateOnboarding">📋 Tạo Link Form Setup 1-Chạm Ngay</button>
        </div>
      </div>
    `;
    document.body.appendChild(bd);

    document.getElementById("btnCloseOnboardingModal").addEventListener("click", () => { bd.hidden = true; });
    bd.addEventListener("click", (e) => { if (e.target === bd) bd.hidden = true; });

    document.getElementById("btnGenerateOnboarding").addEventListener("click", createInteractiveOnboardingFromModal);
    document.getElementById("btnOnbCopyLink").addEventListener("click", () => {
      if (lastOnboardingObj && lastOnboardingObj.onboardingUrl && ctx && ctx.copyText) {
        ctx.copyText(lastOnboardingObj.onboardingUrl, document.getElementById("btnOnbCopyLink"));
        if (ctx.toast) ctx.toast("📋 Đã copy Link Form Setup 1-Chạm (simplemarketingus.com)!");
      }
    });
    document.getElementById("btnOnbPreview").addEventListener("click", () => {
      if (!lastOnboardingObj) return;
      openOnboardingPreviewWindow(lastOnboardingObj);
    });
    document.getElementById("btnOnbSendRc").addEventListener("click", (e) => {
      if (!lastOnboardingObj) return;
      const lead = activeOnboardingLeadId && ctx && ctx.getLeadById ? ctx.getLeadById(activeOnboardingLeadId) : null;
      const smsTxt = lastOnboardingObj.defaultLang === "vi"
        ? `Dạ chào ${lastOnboardingObj.ownerName || "anh/chị"}, cảm ơn anh/chị đã tin tưởng Simple Marketing US cho ${lastOnboardingObj.salonName}! Anh/chị vui lòng bấm vào link dưới đây điền nhanh thông tin setup (chỉ 5 phút) để đội kỹ thuật triển khai ngay nhé:\n${lastOnboardingObj.onboardingUrl}`
        : `Hi ${lastOnboardingObj.ownerName || "there"}, welcome to Simple Marketing US! Please take 5 minutes to complete your onboarding form for ${lastOnboardingObj.salonName} so our team can start setup right away:\n${lastOnboardingObj.onboardingUrl}`;
      if (lead && window.SimpleCRMSalesPowerTools && window.SimpleCRMSalesPowerTools.launchRingCentralSmsDirect) {
        window.SimpleCRMSalesPowerTools.launchRingCentralSmsDirect(lead, smsTxt, e);
      } else if (ctx && ctx.copyText) {
        ctx.copyText(smsTxt);
        if (ctx.toast) ctx.toast("📋 Đã copy tin nhắn SMS kèm Link Form Setup!");
      }
    });
    document.getElementById("btnOnbSendMail").addEventListener("click", () => {
      if (!lastOnboardingObj) return;
      bd.hidden = true;
      if (ctx && typeof ctx.openHostingerMail === "function") {
        ctx.openHostingerMail({
          leadId: activeOnboardingLeadId || null,
          toEmail: lastOnboardingObj.email || "",
          template: "onboarding",
          onboardingUrlOverride: lastOnboardingObj.onboardingUrl
        });
      }
    });
  }

  async function createOnboardingLinkForLead(opts) {
    const o = opts || {};
    const lead = o.lead || (o.leadId && ctx && ctx.getLeadById ? ctx.getLeadById(o.leadId) : null);
    const salonName = String(o.salonName || (lead && lead.salonName) || "Nail Salon").trim();
    const ownerName = String(o.ownerName || (lead && lead.ownerName) || "").trim();
    const phone = String(o.phone || (lead && lead.phone) || "").trim();
    const email = String(o.email || (lead && lead.email) || "").trim();
    const packageName = String(o.packageName || (lead && lead.dealPackage) || "").trim();
    const defaultLang = o.defaultLang === "vi" ? "vi" : "en";
    const includesPos = o.includesPos !== undefined
      ? Boolean(o.includesPos)
      : /pos|combo|6\s*tháng|12\s*tháng|6\s*month|12\s*month/i.test(packageName);
    const googleSitesUrl = String(o.googleSitesUrl || DEFAULT_GOOGLE_SITES_ONBOARDING_URL).trim() || DEFAULT_GOOGLE_SITES_ONBOARDING_URL;
    const customNote = String(o.customNote || "").trim();

    const token = (o.reuseToken && lead && lead.lastOnboardingToken) || genToken24();
    const onbObj = {
      token,
      leadId: lead ? lead.id : "",
      salonName,
      ownerName,
      phone,
      email,
      address: (lead && lead.address) || "",
      stateCode: (lead && lead.stateCode) || "CA",
      googleMapsUrl: (lead && lead.googleMapsUrl) || "",
      packageName,
      includesPos,
      defaultLang,
      googleSitesUrl,
      customNote,
      salesRep: (window.NailCRMDB && window.NailCRMDB.getRepName) ? window.NailCRMDB.getRepName() : "Leon",
      status: "pending",
      createdAt: new Date().toISOString()
    };

    let onboardingUrl = buildPublicCrmPageUrl("onboarding.php", token, defaultLang);
    if (isPhpMode()) {
      try {
        const res = await fetch("api.php?action=salon_onboarding", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(onbObj)
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.ok && data.onboardingUrl) onboardingUrl = data.onboardingUrl;
        }
      } catch (_) {}
    }
    onbObj.onboardingUrl = onboardingUrl;
    lastOnboardingObj = onbObj;

    try {
      const map = JSON.parse(localStorage.getItem(LS_ONBOARDINGS_LOCAL) || "{}") || {};
      map[token] = onbObj;
      localStorage.setItem(LS_ONBOARDINGS_LOCAL, JSON.stringify(map));
    } catch (_) {}

    if (lead && ctx && ctx.persistLead) {
      lead.lastOnboardingToken = token;
      lead.lastOnboardingUrl = onboardingUrl;
      if (!Array.isArray(lead.callLogs)) lead.callLogs = [];
      lead.callLogs.unshift({
        id: "log_onb_link_" + Date.now(),
        at: new Date().toISOString(),
        by: onbObj.salesRep,
        note: `📋 [Link Form Setup 1-Chạm] Đã tạo link onboarding.php cho ${salonName}: ${onboardingUrl}`,
        stageTo: lead.status,
        isSystemOnly: true
      });
      await ctx.persistLead(lead);
    }

    return onbObj;
  }

  async function createInteractiveOnboardingFromModal() {
    const btn = document.getElementById("btnGenerateOnboarding");
    if (btn) btn.disabled = true;
    try {
      const onbObj = await createOnboardingLinkForLead({
        leadId: activeOnboardingLeadId,
        salonName: (document.getElementById("onbSalonName").value || "").trim(),
        ownerName: (document.getElementById("onbOwnerName").value || "").trim(),
        phone: (document.getElementById("onbPhone").value || "").trim(),
        email: (document.getElementById("onbEmail").value || "").trim(),
        packageName: (document.getElementById("onbPkgName").value || "").trim(),
        defaultLang: document.getElementById("onbDefaultLang").value,
        includesPos: Boolean(document.getElementById("onbIncludesPos").checked),
        googleSitesUrl: (document.getElementById("onbGsitesUrl").value || "").trim(),
        customNote: (document.getElementById("onbCustomNote").value || "").trim()
      });

      document.getElementById("onbGeneratedUrlCode").textContent = onbObj.onboardingUrl;
      document.getElementById("onbGeneratedBox").hidden = false;
      ["btnOnbPreview", "btnOnbCopyLink", "btnOnbSendRc", "btnOnbSendMail"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.hidden = false;
      });
      if (ctx && ctx.toast) ctx.toast("✅ Đã tạo Link Form Setup 1-Chạm trên simplemarketingus.com!");
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function openOnboardingPreviewWindow(o) {
    if (isPhpMode() && o.onboardingUrl && /^https?:\/\//i.test(o.onboardingUrl)) {
      window.open(o.onboardingUrl, "_blank", "noopener");
      return;
    }
    const isEn = o.defaultLang !== "vi";
    const gUrl = o.googleSitesUrl || DEFAULT_GOOGLE_SITES_ONBOARDING_URL;
    const html = `<!DOCTYPE html><html lang="${isEn ? "en" : "vi"}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.salonName)} — Salon Onboarding Form</title><style>body{margin:0;background:#F6F8F8;color:#0F172A;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Inter',sans-serif;padding:20px 14px 44px;}.w{max-width:780px;margin:0 auto;display:flex;flex-direction:column;gap:14px;}.c{background:#fff;border:1px solid #E2E8F0;border-radius:14px;padding:18px 20px;}.hero{background:linear-gradient(135deg,#0B2A24,#0F766E);color:#fff;border-radius:14px;padding:22px;}.btn{display:inline-block;padding:10px 18px;border-radius:9px;background:#0F766E;color:#fff;text-decoration:none;font-weight:700;font-size:13.5px;}</style></head><body><div class="w"><div class="c" style="border-top:3px solid #0B2A24;"><div style="font-size:11px;font-weight:800;color:#0F766E;">SIMPLE MARKETING US • ${isEn ? "CLIENT ONBOARDING PORTAL" : "CỔNG NỘP HỒ SƠ SETUP TIỆM"}</div><h1 style="margin:4px 0 0;font-size:20px;color:#0B2A24;">${esc(o.salonName)}</h1></div><div class="hero"><div style="font-size:12px;color:#CCFBF1;font-weight:700;">✓ ${isEn ? "Takes 5–10 Minutes • Strictly Confidential • No Passwords Required" : "Chỉ 5–10 phút • Bảo mật tuyệt đối • Không hỏi mật khẩu"}</div><div style="font-size:20px;font-weight:800;margin-top:6px;">${isEn ? "Salon Setup & Onboarding Form" : "Phiếu Thông Tin Setup Tiệm Nail"}</div><div style="font-size:13.5px;color:#CCFBF1;margin-top:5px;">${o.ownerName ? esc(o.ownerName) + " • " : ""}${o.packageName ? esc(o.packageName) : "Simple Marketing US"}</div></div><div class="c"><h2 style="margin:0 0 8px;font-size:15px;color:#0B2A24;">⚡ ${isEn ? "Live on simplemarketingus.com/crm/onboarding.php" : "Chạy trực tiếp trên simplemarketingus.com/crm/onboarding.php"}</h2><p style="font-size:13.5px;color:#475569;margin:0 0 12px;">${isEn ? "On Hostinger, clients fill out salon details, business hours, Google Maps, POS shipping, and upload menu/salon photos straight from their phone — synced automatically to your Ops CRM Client Vault." : "Khi chạy trên Hostinger, chủ tiệm điền thông tin tiệm, giờ mở cửa, Google Maps, địa chỉ nhận máy POS và chụp/tải ảnh Menu trực tiếp — tự đồng bộ thẳng vào Client Vault bên CRM Nội Bộ."}</p><code style="display:block;padding:8px 10px;border-radius:8px;background:#F0FDFA;border:1px solid #99F6E4;color:#0F766E;font-size:12.5px;word-break:break-all;margin-bottom:12px;">${esc(o.onboardingUrl)}</code><a class="btn" href="${esc(gUrl)}" target="_blank" rel="noopener">🌐 ${isEn ? "Open Embedded Google Sites Form →" : "Mở Form Google Sites Tích Hợp →"}</a></div></div></body></html>`;
    const w = window.open("", "_blank", "width=860,height=800");
    if (w) { w.document.open(); w.document.write(html); w.document.close(); }
  }

  function openOnboardingModal(leadId, prefill) {
    ensureOnboardingModalDOM();
    activeOnboardingLeadId = leadId || null;
    const lead = leadId && ctx && ctx.getLeadById ? ctx.getLeadById(leadId) : null;
    const pf = prefill && typeof prefill === "object" ? prefill : {};
    const pkgVal = pf.packageName || (lead && lead.dealPackage) || "";
    document.getElementById("onbSalonName").value = pf.salonName || (lead && lead.salonName) || "";
    document.getElementById("onbOwnerName").value = pf.ownerName || (lead && lead.ownerName) || "";
    document.getElementById("onbPhone").value = pf.phone || (lead && lead.phone) || "";
    document.getElementById("onbEmail").value = pf.email || (lead && lead.email) || "";
    document.getElementById("onbPkgName").value = pkgVal;
    document.getElementById("onbDefaultLang").value = pf.defaultLang === "vi" ? "vi" : "en";
    document.getElementById("onbIncludesPos").checked = /pos|combo|6\s*tháng|12\s*tháng|6\s*month|12\s*month/i.test(pkgVal);
    document.getElementById("onbGsitesUrl").value = pf.googleSitesUrl || DEFAULT_GOOGLE_SITES_ONBOARDING_URL;
    document.getElementById("onbCustomNote").value = pf.customNote || "";

    if (lead && lead.lastOnboardingUrl) {
      lastOnboardingObj = {
        token: lead.lastOnboardingToken || "",
        leadId: lead.id,
        salonName: lead.salonName || "Nail Salon",
        ownerName: lead.ownerName || "",
        email: lead.email || "",
        packageName: pkgVal,
        defaultLang: "en",
        googleSitesUrl: DEFAULT_GOOGLE_SITES_ONBOARDING_URL,
        onboardingUrl: lead.lastOnboardingUrl
      };
      document.getElementById("onbGeneratedUrlCode").textContent = lead.lastOnboardingUrl;
      document.getElementById("onbGeneratedBox").hidden = false;
      ["btnOnbPreview", "btnOnbCopyLink", "btnOnbSendRc", "btnOnbSendMail"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.hidden = false;
      });
    } else {
      document.getElementById("onbGeneratedBox").hidden = true;
      ["btnOnbPreview", "btnOnbCopyLink", "btnOnbSendRc", "btnOnbSendMail"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.hidden = true;
      });
    }
    document.getElementById("salonOnboardingModalBackdrop").hidden = false;
  }

  // ==========================================================================
  // 4. SMART 4-STEP FOLLOW-UP PLAYBOOK + AUTO GOLDEN-SLOT ROTATION + 30-DAY SNOOZE
  // ==========================================================================
  function computeOppositeGoldenSlotIso(lead, addDays) {
    const area = (window.NailAreaEngine && lead && lead.phone) ? window.NailAreaEngine.lookupAreaInfo(lead.phone) : null;
    const tz = (lead && lead._ianaTz) || (area && area.ianaTz) || "America/Chicago";
    const lastTs = lead && lead.lastCalledAt ? new Date(lead.lastCalledAt) : new Date();
    let lastLocalHour = 10;
    try {
      const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "2-digit", hour12: false }).formatToParts(lastTs);
      const hp = parts.find((p) => p.type === "hour");
      if (hp) lastLocalHour = parseInt(hp.value, 10) || 10;
    } catch (_) {}

    // Nếu lần gọi trước là Buổi Sáng (<12:30) -> xoay sang Giờ Vàng Chiều (14:15); ngược lại xoay sang Giờ Vàng Sáng (10:30)
    const nextSlot = lastLocalHour < 13 ? "afternoon" : "morning";
    const targetHour = nextSlot === "afternoon" ? 14 : 10;
    const targetMin = nextSlot === "afternoon" ? 15 : 30;

    // Tính ngày đích (+addDays, tránh Chủ Nhật nếu cần)
    const targetDate = new Date(Date.now() + Math.max(1, addDays || 2) * 86400 * 1000);
    // Ước lượng offset múi giờ Mỹ hiện tại
    const nowUtc = new Date();
    const tzNowStr = nowUtc.toLocaleString("en-US", { timeZone: tz });
    const offsetMs = nowUtc.getTime() - new Date(tzNowStr).getTime();
    const localTarget = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), targetHour, targetMin, 0);
    const utcScheduled = new Date(localTarget.getTime() + offsetMs);
    return {
      iso: utcScheduled.toISOString(),
      slot: nextSlot,
      label: nextSlot === "afternoon" ? "Chiều 2:15 PM giờ Mỹ (Xoay từ sáng)" : "Sáng 10:30 AM giờ Mỹ (Xoay từ chiều)"
    };
  }

  function renderDrawerGrowthSection(lead) {
    const drawerBody = document.querySelector("#callDrawer .drawer-body");
    if (!drawerBody) return;
    let sec = document.getElementById("drawerGrowthEngineSection");
    if (!lead) {
      if (sec) sec.remove();
      return;
    }
    if (!sec) {
      sec = document.createElement("div");
      sec.id = "drawerGrowthEngineSection";
      sec.className = "drawer-section grw-drawer-box";
      const firstSec = drawerBody.querySelector(".drawer-section");
      if (firstSec) drawerBody.insertBefore(sec, firstSec.nextSibling);
      else drawerBody.prepend(sec);

      sec.addEventListener("click", async (e) => {
        const lid = ctx && ctx.getActiveDrawerLeadId ? ctx.getActiveDrawerLeadId() : "";
        const curLead = lid && ctx && ctx.getLeadById ? ctx.getLeadById(lid) : null;
        if (!curLead) return;

        if (e.target.closest("[data-grw-open-proposal]")) {
          openProposalModal(curLead.id);
        } else if (e.target.closest("[data-grw-open-onboarding]")) {
          openOnboardingModal(curLead.id);
        } else if (e.target.closest("[data-grw-start-playbook]")) {
          const rot = computeOppositeGoldenSlotIso(curLead, 2);
          curLead.cadence = {
            active: true,
            stepIndex: 0,
            startedAt: new Date().toISOString(),
            nextSlotLabel: rot.label
          };
          curLead.followUpAt = rot.iso;
          if (curLead.status === "raw") curLead.status = "callback";
          if (!Array.isArray(curLead.callLogs)) curLead.callLogs = [];
          curLead.callLogs.unshift({
            id: "log_cad_" + Date.now(),
            at: new Date().toISOString(),
            by: (window.NailCRMDB && window.NailCRMDB.getRepName) ? window.NailCRMDB.getRepName() : "Leon",
            note: `🗓️ [Bật Playbook 4 Bước] Tự động xoay khung giờ hẹn: ${rot.label}`,
            stageTo: curLead.status,
            isSystemOnly: true
          });
          if (ctx.persistLead) await ctx.persistLead(curLead);
          if (ctx.toast) ctx.toast(`🗓️ Đã bật Chuỗi 4 Bước • Hẹn gọi xoay giờ: ${rot.label}!`);
        } else if (e.target.closest("[data-grw-next-step]")) {
          const curIdx = (curLead.cadence && Number(curLead.cadence.stepIndex)) || 0;
          const nextIdx = curIdx + 1;
          if (nextIdx >= PLAYBOOK_STEPS.length) {
            curLead.cadence = { active: false, stepIndex: PLAYBOOK_STEPS.length, completedAt: new Date().toISOString() };
            if (ctx.persistLead) await ctx.persistLead(curLead);
            if (ctx.toast) ctx.toast("🎉 Đã hoàn tất trọn vẹn Chuỗi 4 Bước chăm sóc khách hàng này!");
          } else {
            const stepDef = PLAYBOOK_STEPS[nextIdx];
            const rot = computeOppositeGoldenSlotIso(curLead, stepDef.offsetDays || 2);
            curLead.cadence = Object.assign({}, curLead.cadence || {}, {
              active: true,
              stepIndex: nextIdx,
              nextSlotLabel: rot.label
            });
            curLead.followUpAt = rot.iso;
            if (!Array.isArray(curLead.callLogs)) curLead.callLogs = [];
            curLead.callLogs.unshift({
              id: "log_cadstep_" + Date.now(),
              at: new Date().toISOString(),
              by: (window.NailCRMDB && window.NailCRMDB.getRepName) ? window.NailCRMDB.getRepName() : "Leon",
              note: `✅ [Playbook Bước ${nextIdx + 1}/4 — ${stepDef.short}] ${stepDef.title} • Hẹn: ${rot.label}`,
              stageTo: curLead.status
            });
            if (ctx.persistLead) await ctx.persistLead(curLead);
            if (ctx.toast) ctx.toast(`⏭️ Đã chuyển sang ${stepDef.short}: ${stepDef.title}`);
          }
        } else if (e.target.closest("[data-grw-snooze-30]")) {
          const wakeIso = new Date(Date.now() + 30 * 86400 * 1000).toISOString();
          curLead.snoozedUntil = wakeIso;
          curLead.followUpAt = wakeIso;
          curLead.status = "low";
          if (!Array.isArray(curLead.callLogs)) curLead.callLogs = [];
          curLead.callLogs.unshift({
            id: "log_snz30_" + Date.now(),
            at: new Date().toISOString(),
            by: (window.NailCRMDB && window.NailCRMDB.getRepName) ? window.NailCRMDB.getRepName() : "Leon",
            note: `🌙 [Tạm ngủ đông 30 ngày] Đã gọi ${curLead.callCount || 0} lần chưa bắt máy — tự đánh thức lại sau 30 ngày (vòng 2).`,
            stageTo: "low",
            isSystemOnly: true
          });
          if (ctx.persistLead) await ctx.persistLead(curLead);
          if (ctx.toast) ctx.toast("🌙 Đã chuyển khách sang chế độ Tạm ngủ đông 30 ngày để giữ danh sách sạch!");
        }
      });
    }

    const cad = lead.cadence || null;
    const curStep = cad ? Number(cad.stepIndex || 0) : -1;
    const needsRecycle = (Number(lead.callCount) || 0) >= 5 && (lead.status === "callback" || lead.status === "raw");

    sec.innerHTML = `
      <div class="grw-drawer-top">
        <strong>🚀 Công Cụ Chốt Sale Vượt Trội &amp; Chuỗi Chăm Sóc Tự Động</strong>
        <div class="grw-drawer-btns">
          <button type="button" class="btn btn-soft-emerald btn-xs" data-grw-open-proposal="1">✍️ Báo Giá Ký Tay</button>
          <button type="button" class="btn btn-soft-blue btn-xs" data-grw-open-onboarding="1">📋 Link Form Setup${lead.lastOnboardingUrl ? " ✓" : ""}</button>
        </div>
      </div>

      <div class="grw-playbook-strip">
        ${PLAYBOOK_STEPS.map((st, i) => {
          const cls = cad && cad.active && i === curStep ? "is-cur" : (cad && i < curStep ? "is-done" : "");
          return `<div class="grw-pb-step ${cls}"><strong>${esc(st.short)}</strong><span>${esc(st.channel)}</span></div>`;
        }).join("")}
      </div>

      <div class="grw-playbook-foot">
        ${cad && cad.active ? `
          <span class="grw-pb-hint">🎯 Đang ở <strong>${esc(PLAYBOOK_STEPS[Math.min(curStep, 3)].short)}: ${esc(PLAYBOOK_STEPS[Math.min(curStep, 3)].title)}</strong>${cad.nextSlotLabel ? ` • ${esc(cad.nextSlotLabel)}` : ""}</span>
          <button type="button" class="btn btn-primary-save btn-xs" data-grw-next-step="1">✅ Xong bước này → Bước tiếp</button>
        ` : `
          <span class="grw-pb-hint">Bật chuỗi 4 bước (Ngày 0 → 2 → 5 → 14) tự xoay khung giờ vàng Mỹ (Sáng ↔ Chiều).</span>
          <button type="button" class="btn btn-soft-blue btn-xs" data-grw-start-playbook="1">🗓️ Bật Playbook 4 Bước</button>
        `}
        ${needsRecycle ? `<button type="button" class="btn btn-ghost btn-xs" data-grw-snooze-30="1" title="Đã gọi ≥5 lần chưa bắt máy — đưa vào ngủ đông 30 ngày cho sạch hàng đợi">🌙 Ngủ đông 30 ngày</button>` : ""}
      </div>
    `;
  }

  // ==========================================================================
  // 5. MODAL 3: EXECUTIVE REVENUE FORECAST (SALE + OPS) & SELF-LEARNING GOLDEN HOURS
  // ==========================================================================
  function ensureExecutiveModalDOM() {
    if (document.getElementById("executiveForecastModalBackdrop")) return;
    const bd = document.createElement("div");
    bd.id = "executiveForecastModalBackdrop";
    bd.className = "modal-backdrop";
    bd.hidden = true;
    bd.innerHTML = `
      <div class="modal-card modal-lg grw-modal-card" style="max-width:1060px;" role="dialog" aria-modal="true" aria-labelledby="execModalTitle">
        <div class="modal-header">
          <div>
            <h2 id="execModalTitle">📈 Trung Tâm Dự Báo Dòng Tiền (Sale + Ops) &amp; Giờ Vàng Tự Học</h2>
            <p class="modal-sub">Tổng hợp dòng tiền 30 ngày tới từ Pipeline Hot/Warm, Đơn chờ thu tiền, Gia hạn bên CRM Vận Hành và Bản đồ Giờ Vàng bắt máy theo từng Bang Mỹ.</p>
          </div>
          <button type="button" class="drawer-close" id="btnCloseExecModal">✕</button>
        </div>
        <div class="modal-body grw-modal-body" id="execForecastBody">
          <div class="grw-loading-box">⏳ Đang tính toán dự báo dòng tiền &amp; phân tích giờ vàng...</div>
        </div>
      </div>
    `;
    document.body.appendChild(bd);
    document.getElementById("btnCloseExecModal").addEventListener("click", () => { bd.hidden = true; });
    bd.addEventListener("click", (e) => { if (e.target === bd) bd.hidden = true; });
  }

  async function openExecutiveForecastModal() {
    if (window.SimpleCRMEnterprise && typeof window.SimpleCRMEnterprise.isAdmin === "function" && !window.SimpleCRMEnterprise.isAdmin()) {
      if (ctx && ctx.toast) ctx.toast("🔒 Trung tâm Dự báo Dòng tiền chỉ dành cho tài khoản Admin!");
      return;
    }
    ensureExecutiveModalDOM();
    const bd = document.getElementById("executiveForecastModalBackdrop");
    const body = document.getElementById("execForecastBody");
    bd.hidden = false;

    const allLeads = (ctx && ctx.getAllLeads) ? ctx.getAllLeads() : [];
    let wonCount = 0, wonTotalRev = 0, pendingPayRev = 0, pendingPayCnt = 0;
    let hotCnt = 0, warmCnt = 0, calledTotal = 0;
    const repMap = new Map();

    // Phân tích Giờ Vàng Tự Học theo Bang x 4 khung giờ địa phương
    const stateWindowStats = new Map();
    const WIN_LABELS = ["9:30–11:30 AM", "11:30–2:00 PM", "2:00–4:30 PM", "4:30–7:00 PM"];

    for (const l of allLeads) {
      const rep = l.assignedTo || "Chưa gán";
      if (!repMap.has(rep)) repMap.set(rep, { rep, called: 0, warmHot: 0, won: 0, revenue: 0 });
      const rs = repMap.get(rep);
      const cCnt = Number(l.callCount) || 0;
      if (cCnt > 0 || l.status !== "raw") {
        calledTotal++;
        rs.called++;
      }
      if (l.status === "hot") { hotCnt++; rs.warmHot++; }
      else if (l.status === "warm") { warmCnt++; rs.warmHot++; }
      else if (l.status === "won") {
        wonCount++;
        const v = Number(l.dealValue) || 0;
        wonTotalRev += v;
        rs.won++;
        rs.revenue += v;
        if (l.paymentStatus === "Chờ thanh toán") {
          pendingPayCnt++;
          pendingPayRev += v;
        }
      }

      // Quét lịch sử cuộc gọi thực tế để học khung giờ bắt máy tốt nhất theo từng bang
      if (Array.isArray(l.callLogs) && l.callLogs.length > 0 && l.stateCode) {
        const tz = l._ianaTz || "America/Chicago";
        for (const lg of l.callLogs) {
          if (!lg || lg.isSystemOnly || !lg.at) continue;
          const dt = new Date(lg.at);
          if (isNaN(dt.getTime())) continue;
          let hr = 12, min = 0;
          try {
            const pts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(dt);
            hr = parseInt((pts.find((p) => p.type === "hour") || {}).value || "12", 10);
            min = parseInt((pts.find((p) => p.type === "minute") || {}).value || "0", 10);
          } catch (_) {}
          const mins = hr * 60 + min;
          let wIdx = 2;
          if (mins < 690) wIdx = 0;
          else if (mins < 840) wIdx = 1;
          else if (mins < 990) wIdx = 2;
          else wIdx = 3;

          const stKey = l.stateCode;
          if (!stateWindowStats.has(stKey)) {
            stateWindowStats.set(stKey, { state: stKey, total: 0, wins: [0, 0, 0, 0], hits: [0, 0, 0, 0] });
          }
          const rec = stateWindowStats.get(stKey);
          rec.total++;
          rec.wins[wIdx]++;
          const positive = ["warm", "hot", "won"].includes(lg.stageTo || l.status) || !/không bắt máy|voicemail|sai số/i.test(lg.note || "");
          if (positive) rec.hits[wIdx]++;
        }
      }
    }

    // Lấy dữ liệu Gia hạn 30 ngày từ CRM Vận Hành (/crm/ops)
    let opsSummary = { opsActiveCount: 0, opsExpiring30dCount: 0, opsExpiring30dValue: 0, opsTotalLtv: wonTotalRev };
    if (isPhpMode()) {
      try {
        const res = await fetch("api.php?action=executive_summary", { cache: "no-store" });
        if (res.ok) {
          const d = await res.json();
          if (d && d.ok) opsSummary = Object.assign(opsSummary, d);
        }
      } catch (_) {}
    } else {
      // Đọc fallback từ mirror localStorage của CRM Vận Hành nếu chạy localhost
      try {
        const rawOps = localStorage.getItem("simple_crm_fulfillment_clients_v2");
        if (rawOps) {
          const opsClients = JSON.parse(rawOps) || [];
          const in30d = Date.now() + 30 * 86400 * 1000;
          for (const c of opsClients) {
            if (!c || c.isSampleData) continue;
            opsSummary.opsTotalLtv += Number(c.lifetimeValue || c.dealValue || 0);
            if (c.stage === "active") {
              opsSummary.opsActiveCount++;
              const exp = c.expiresAt ? Date.parse(c.expiresAt) : 0;
              if (exp > 0 && exp <= in30d) {
                opsSummary.opsExpiring30dCount++;
                opsSummary.opsExpiring30dValue += Number(c.dealValue || 0);
              }
            }
          }
        }
      } catch (_) {}
    }

    const avgDeal = wonCount > 0 ? Math.round(wonTotalRev / wonCount) : 450;
    const histWinRate = calledTotal > 0 ? Math.min(0.65, Math.max(0.18, wonCount / Math.max(1, calledTotal))) : 0.25;
    const pipelineForecast = Math.round((hotCnt * 0.55 + warmCnt * 0.22) * avgDeal);
    const renewalForecast = Math.round((opsSummary.opsExpiring30dValue || 0) * 0.72);
    const total30dForecast = pipelineForecast + pendingPayRev + renewalForecast;

    const repRows = Array.from(repMap.values())
      .filter((r) => r.called > 0 || r.won > 0)
      .sort((a, b) => b.revenue - a.revenue || b.called - a.called);

    const stateRows = Array.from(stateWindowStats.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);

    body.innerHTML = `
      <div class="grw-exec-kpis">
        <div class="grw-exec-card is-primary">
          <div class="lbl">💰 Tổng Dòng Tiền Dự Báo 30 Ngày</div>
          <div class="val">${fmtUsd(total30dForecast)}</div>
          <div class="sub">Gộp Sale Pipeline + Chờ thu + Gia hạn Ops</div>
        </div>
        <div class="grw-exec-card">
          <div class="lbl">🔥 Dự Kiến Từ Hot (${hotCnt}) &amp; Warm (${warmCnt})</div>
          <div class="val">${fmtUsd(pipelineForecast)}</div>
          <div class="sub">TB đơn: ${fmtUsd(avgDeal)} • Tỷ lệ chốt: ${Math.round(histWinRate * 100)}%</div>
        </div>
        <div class="grw-exec-card">
          <div class="lbl">⏳ Đã Chốt Chờ Thu Tiền (${pendingPayCnt})</div>
          <div class="val">${fmtUsd(pendingPayRev)}</div>
          <div class="sub">Cần đôn đốc Zelle / Invoice thu ngay</div>
        </div>
        <div class="grw-exec-card">
          <div class="lbl">🔄 Dự Kiến Gia Hạn Ops 30 Ngày (${opsSummary.opsExpiring30dCount})</div>
          <div class="val">${fmtUsd(renewalForecast)}</div>
          <div class="sub">Đang Active: ${opsSummary.opsActiveCount} tiệm • LTV: ${fmtUsd(opsSummary.opsTotalLtv)}</div>
        </div>
      </div>

      <div class="grw-exec-grid-2">
        <div class="grw-exec-panel">
          <h3>👥 Phễu Chuyển Đổi Theo Từng Nhân Viên Sale</h3>
          <table class="rbac-users-table">
            <thead>
              <tr><th>Nhân sự</th><th>Đã gọi</th><th>Warm/Hot</th><th>Chốt</th><th>Tỷ lệ</th><th style="text-align:right;">Doanh thu</th></tr>
            </thead>
            <tbody>
              ${repRows.length ? repRows.map((r) => {
                const rate = r.called > 0 ? Math.round((r.won / r.called) * 100) : 0;
                return `<tr><td><strong>${esc(r.rep)}</strong></td><td>${r.called}</td><td>${r.warmHot}</td><td>${r.won}</td><td><strong>${rate}%</strong></td><td style="text-align:right;font-weight:800;color:#0F766E;">${fmtUsd(r.revenue)}</td></tr>`;
              }).join("") : '<tr><td colspan="6" style="text-align:center;color:#94A3B8;padding:14px;">Chưa có dữ liệu gọi thực tế.</td></tr>'}
            </tbody>
          </table>
        </div>

        <div class="grw-exec-panel">
          <h3>🗺️ Bản Đồ Giờ Vàng Tự Học Theo Bang Mỹ</h3>
          ${stateRows.length ? `
            <table class="rbac-users-table">
              <thead>
                <tr><th>Bang</th><th>Số cuộc</th>${WIN_LABELS.map((w) => `<th>${w}</th>`).join("")}</tr>
              </thead>
              <tbody>
                ${stateRows.map((sr) => {
                  const rates = sr.wins.map((tot, idx) => tot > 0 ? Math.round((sr.hits[idx] / tot) * 100) : -1);
                  const bestRate = Math.max(...rates);
                  return `<tr>
                    <td><strong>${esc(sr.state)}</strong></td>
                    <td>${sr.total}</td>
                    ${rates.map((rt, idx) => rt < 0
                      ? '<td style="color:#CBD5E1;">—</td>'
                      : `<td class="${rt === bestRate && rt > 0 ? "grw-best-slot" : ""}">${rt}% <small>(${sr.wins[idx]})</small></td>`
                    ).join("")}
                  </tr>`;
                }).join("")}
              </tbody>
            </table>
          ` : `<div class="daily-backup-empty">Hệ thống sẽ tự động học &amp; tô xanh khung giờ bắt máy cao nhất cho từng Bang (TX, CA, FL, GA...) ngay khi team phát sinh lịch sử gọi thực tế!</div>`}
        </div>
      </div>
    `;
  }

  // ==========================================================================
  // 6. MOUNT SIDEBAR BUTTON + POWER DIALER HOOKS + INIT
  // ==========================================================================
  function mountSidebarGrowthButtons() {
    const teamBtn = document.getElementById("btnOpenTeamModal");
    if (teamBtn && !document.getElementById("btnOpenExecForecastSidebar")) {
      const execBtn = document.createElement("button");
      execBtn.type = "button";
      execBtn.id = "btnOpenExecForecastSidebar";
      execBtn.className = "btn btn-soft-blue";
      execBtn.title = "Trung tâm Dự báo Dòng tiền 30 ngày (Sale + Ops) & Giờ Vàng Tự Học (Chỉ Admin)";
      execBtn.innerHTML = `<span class="sb-nav-ico">📈</span> <span>Dự Báo Dòng Tiền</span>`;
      execBtn.addEventListener("click", openExecutiveForecastModal);
      teamBtn.insertAdjacentElement("beforebegin", execBtn);
    }
  }

  function init(options) {
    ctx = options || {};
    mountSidebarGrowthButtons();
  }

  window.SimpleCRMGrowthEngine = {
    init,
    openProposalModal,
    openOnboardingModal,
    createOnboardingLinkForLead,
    openExecutiveForecastModal,
    renderDrawerGrowthSection
  };
})();
