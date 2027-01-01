// ==========================================================================
// Simple CRM — Revenue Growth Engine (4 Breakthrough Modules)
//   1. 📊 Salon Mini-Audit (audit.php) + AI Đọc Toàn Bộ Reviews Phân Tích Điểm Mạnh / Điểm Yếu
//   2. ✍️ Interactive Mobile Proposal & 1-Tap Digital Signature (proposal.php -> Auto Won + Ops)
//   3. 🗓️ Smart 4-Step Follow-Up Playbook (Day 0/2/5/14) + Tự Xoay Khung Giờ Vàng + Ngủ Đông 30 Ngày
//   4. 📈 Executive Revenue Forecast (Sale + Ops) & Bản Đồ Giờ Vàng Tự Học Theo Bang Mỹ (Admin)
// ==========================================================================
(function () {
  "use strict";

  const LS_AUDITS_LOCAL = "simplecrm_salon_audits_v1";
  const LS_PROPOSALS_LOCAL = "simplecrm_salon_proposals_v1";
  const LS_ZELLE_DEFAULT = "simplecrm_proposal_zelle_default_v1";

  const PLAYBOOK_STEPS = [
    { idx: 0, day: 0, short: "Ngày 0", title: "Gọi + Gửi Mini-Audit & Bảng giá SMS", channel: "RingCentral SMS", offsetDays: 0 },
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
  let activeAuditLeadId = null;
  let lastAuditObj = null;
  let activeProposalLeadId = null;
  let lastProposalObj = null;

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
    return `../${pageFile}?k=${encodeURIComponent(token)}&lang=${cleanLang}`;
  }

  // ==========================================================================
  // 1. BUILT-IN US NAIL SALON NLP FULL-REVIEW ANALYZER (AI + LOCAL FALLBACK)
  // ==========================================================================
  function splitRawReviewsText(rawText) {
    const cleaned = String(rawText || "").replace(/\r\n/g, "\n").trim();
    if (!cleaned) return [];
    // Hỗ trợ tách review dán trực tiếp từ Google Maps (phân cách bằng dòng trống, gạch ngang hoặc đánh số)
    let chunks = cleaned.split(/\n\s*\n+|\n(?=(?:\d+[\).]\s|★|⭐|\d\s*star))/i)
      .map((s) => s.replace(/\s+/g, " ").trim())
      .filter((s) => s.length >= 12);
    if (chunks.length <= 1 && cleaned.includes("\n")) {
      chunks = cleaned.split("\n").map((s) => s.trim()).filter((s) => s.length >= 12);
    }
    return chunks.slice(0, 300);
  }

  function analyzeReviewsLocallyNLP({ salonName, stateCode, rating, reviewCount, hasWebsite, rawReviewsText, competitorReviews }) {
    const reviews = splitRawReviewsText(rawReviewsText);
    const rNum = Number(rating) || 0;
    const revCnt = Number(reviewCount) || 0;
    const compCnt = Math.max(revCnt + 40, Number(competitorReviews) || 180);

    const STRENGTH_PATTERNS = [
      { key: "quality", title: "Tay nghề làm móng kỹ, bền và đẹp", re: /\b(great job|amazing|beautiful|best nail|love my nails|perfect|lasted|clean shape|neat|skilled|gorgeous|flawless|đẹp|bền|kỹ|tỉ mỉ|ưng ý)\b/i },
      { key: "clean", title: "Không gian tiệm sạch sẽ, thư giãn & vệ sinh tốt", re: /\b(very clean|super clean|spotless|sanitary|hygienic|nice atmosphere|relaxing|modern|spacious|sạch sẽ|thoáng|sang)\b/i },
      { key: "friendly", title: "Nhân viên & chủ tiệm thân thiện, nhiệt tình", re: /\b(friendly|sweet|kind|welcoming|nice staff|polite|attentive|amazing customer service|thân thiện|vui vẻ|nhiệt tình|dễ thương)\b/i },
      { key: "pedicure", title: "Dịch vụ Pedicure & Massage chân được khách đánh giá rất cao", re: /\b(pedicure|massage|spa chair|foot rub|relaxing pedi|chân|massage)\b/i },
      { key: "price", title: "Giá cả hợp lý, tương xứng chất lượng", re: /\b(reasonable price|affordable|worth the price|great price|fair price|giá hợp lý|phải chăng)\b/i }
    ];

    const WEAKNESS_PATTERNS = [
      { key: "wait", title: "Khách phàn nàn phải chờ lâu / Quá tải giờ cao điểm", re: /\b(long wait|waited|waiting|took forever|too long|appointment.*late|overbooked|understaffed|chờ lâu|đợi lâu)\b/i, fix: "Tích hợp hệ thống POS Check-in & đặt lịch Online để phân bổ thợ mượt mà, giảm phàn nàn chờ đợi." },
      { key: "rushed", title: "Bị khách chê làm vội, thiếu tỉ mỉ vào ngày đông", re: /\b(rushed|hurried|sloppy|uneven|thick|bubbly|messy|cut my cuticle|bleed|hurt|làm ẩu|vội|chảy máu|đau)\b/i, fix: "Đẩy luồng Review 5★ mới từ khách hài lòng & quy trình xin feedback riêng trước khi khách rời tiệm." },
      { key: "peel", title: "Độ bền sơn Gel / Dip / Acrylic bị phàn nàn nhanh bong", re: /\b(chipped|peeled|broke|fell off|lifted|didn't last|within a day|next day|bong|gãy|tróc)\b/i, fix: "Tối ưu phản hồi chuyên nghiệp ngay dưới review 1–3★ để khách mới thấy tiệm bảo hành tận tâm." },
      { key: "rude", title: "Thái độ lễ tân / giao tiếp chưa thân thiện gây mất điểm", re: /\b(rude|attitude|unfriendly|ignored|unprofessional|talking about me|rolled eyes|thái độ|khó chịu|lạnh nhạt)\b/i, fix: "Kịch bản phản hồi review 1★ chuẩn Mỹ giúp hóa giải ấn tượng xấu và kéo điểm sao lên nhanh." },
      { key: "price_surprise", title: "Khách băn khoăn về bảng giá / phụ phí chưa rõ ràng", re: /\b(overcharged|expensive|hidden fee|extra charge|price.*high|not worth|ripped off|đắt|tính thêm tiền|chặt chém)\b/i, fix: "Xây dựng Website + Bảng giá Menu Online minh bạch hiển thị ngay trên Google Maps." }
    ];

    const posWordRe = /\b(love|great|best|amazing|wonderful|clean|friendly|awesome|excellent|perfect|recommend|5 star|5\/5|tuyệt|đẹp|thích)\b/i;
    const negWordRe = /\b(worst|terrible|horrible|rude|never going back|waste of money|dirty|chipped|broke|rushed|waited|overcharged|1 star|1\/5|2 star|tệ|chán|không quay lại)\b/i;

    let posCnt = 0, negCnt = 0, neuCnt = 0;
    const strHits = new Map();
    const wkHits = new Map();

    for (const rv of reviews) {
      const isNeg = negWordRe.test(rv) || /\b[12]\s*(star|\/5|★)/i.test(rv);
      const isPos = posWordRe.test(rv) || /\b[45]\s*(star|\/5|★)/i.test(rv);
      if (isNeg && !isPos) negCnt++;
      else if (isPos && !isNeg) posCnt++;
      else if (isNeg && isPos) { negCnt++; }
      else neuCnt++;

      for (const sp of STRENGTH_PATTERNS) {
        if (sp.re.test(rv) && !isNeg) {
          const cur = strHits.get(sp.key) || { title: sp.title, count: 0, evidence: rv.slice(0, 145) };
          cur.count++;
          strHits.set(sp.key, cur);
        }
      }
      for (const wp of WEAKNESS_PATTERNS) {
        if (wp.re.test(rv)) {
          const cur = wkHits.get(wp.key) || { title: wp.title, count: 0, evidence: rv.slice(0, 145), fixSuggestion: wp.fix };
          cur.count++;
          wkHits.set(wp.key, cur);
        }
      }
    }

    const totalAnalyzed = reviews.length;
    let positivePct = 72, neutralPct = 14, negativePct = 14;
    if (totalAnalyzed > 0) {
      positivePct = Math.round((posCnt / totalAnalyzed) * 100);
      negativePct = Math.round((negCnt / totalAnalyzed) * 100);
      neutralPct = Math.max(0, 100 - positivePct - negativePct);
    } else if (rNum > 0) {
      positivePct = Math.min(96, Math.max(35, Math.round((rNum / 5) * 95)));
      negativePct = Math.max(4, Math.round((5 - rNum) * 28));
      neutralPct = Math.max(0, 100 - positivePct - negativePct);
    }

    // Tính Điểm Sức Khỏe Google Maps (0-100)
    let score = 42;
    if (rNum >= 4.7) score += 26;
    else if (rNum >= 4.4) score += 20;
    else if (rNum >= 4.0) score += 12;
    else if (rNum > 0) score += 5;

    if (revCnt >= 200) score += 20;
    else if (revCnt >= 100) score += 14;
    else if (revCnt >= 50) score += 8;
    else score += 2;

    if (hasWebsite) score += 10;
    if (negativePct >= 25) score -= 12;
    else if (negativePct >= 15) score -= 6;
    score = Math.max(24, Math.min(94, score));

    const gapReviews = Math.max(20, compCnt - revCnt);
    const missedClientsPerMonth = Math.max(12, Math.min(95, Math.round((100 - score) * 0.75 + (hasWebsite ? 0 : 12))));

    const strengths = Array.from(strHits.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 4)
      .map((s) => ({ title: `${s.title} (${s.count} lượt nhắc)`, evidence: s.evidence }));

    const weaknesses = Array.from(wkHits.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 4)
      .map((w) => ({ title: `${w.title} (${w.count} lượt nhắc)`, evidence: w.evidence, fixSuggestion: w.fixSuggestion }));

    if (strengths.length === 0) {
      strengths.push(
        { title: "Có tệp khách quen địa phương & vị trí tiềm năng", evidence: rNum >= 4.3 ? `Điểm trung bình ${rNum.toFixed(1)}★ chứng tỏ chất lượng tay nghề được khách tin tưởng.` : "Tiệm có sẵn hồ sơ trên Google Maps, dễ tối ưu bứt phá Top 3 khu vực." }
      );
    }
    if (revCnt < compCnt) {
      weaknesses.push({
        title: `Lượng đánh giá (${revCnt} reviews) đang thấp hơn đối thủ Top 3 (~${compCnt}+ reviews)`,
        evidence: `Chênh lệch khoảng ${gapReviews} reviews khiến Google Maps ưu tiên hiển thị đối thủ trước khi khách tìm "nail salon near me".`,
        fixSuggestion: "Triển khai gói đẩy 50–100 Review 5★ tự nhiên & tối ưu từ khóa Local SEO trong 30 ngày."
      });
    }
    if (!hasWebsite) {
      weaknesses.push({
        title: "Chưa có Website chuẩn Mỹ & Bảng giá dịch vụ rõ ràng trên Google",
        evidence: "Hơn 68% khách Mỹ kiểm tra Menu giá & hình ảnh tiệm trước khi quyết định ghé hoặc đặt lịch.",
        fixSuggestion: "Xây dựng Website chuẩn di động kèm bảng giá & nút Booking gắn trực tiếp lên Google Maps."
      });
    }

    const topWeakTitle = weaknesses[0] ? weaknesses[0].title : "lượng review còn thấp hơn đối thủ";
    const sLabel = salonName || "tiệm Nail";

    return {
      healthScore: score,
      missedClientsPerMonth,
      reviewsAnalyzedCount: totalAnalyzed,
      sentiment: { positivePct, neutralPct, negativePct },
      executiveSummaryVi: `${sLabel} đạt ${score}/100 điểm sức khỏe Google Maps${totalAnalyzed > 0 ? ` (AI đã đọc & phân tích ${totalAnalyzed} đánh giá thực tế)` : ""}. Tiệm đang có thế mạnh về dịch vụ nhưng bị điểm trừ ở "${topWeakTitle}", ước tính bỏ lỡ ~${missedClientsPerMonth} khách mới mỗi tháng vào tay các tiệm đứng Top quanh khu vực.`,
      executiveSummaryEn: `${sLabel} scores ${score}/100 on Google Maps visibility${totalAnalyzed > 0 ? ` based on ${totalAnalyzed} analyzed customer reviews` : ""}. Addressing "${topWeakTitle}" and growing 5-star review velocity can recover an estimated ~${missedClientsPerMonth} local nail clients per month.`,
      strengths,
      weaknesses,
      actionPlan: [
        `Đẩy mạnh thêm 50–100 đánh giá 5★ thật kèm hình ảnh & từ khóa dịch vụ mũi nhọn (Gel-X, Dip, Pedicure) để vượt mốc ${compCnt}+ reviews.`,
        "Phản hồi chuyên nghiệp toàn bộ đánh giá 1–3★ cũ để tạo thiện cảm tức thì với khách mới tìm trên Google.",
        hasWebsite ? "Tối ưu tốc độ Website & liên kết nút đặt lịch trực tiếp từ Google Business Profile." : "Xây dựng Website chuẩn di động + Bảng giá Menu minh bạch gắn trực tiếp lên hồ sơ Google Maps.",
        "Thiết lập hệ thống Check-in POS / SMS tự động kéo khách cũ quay lại đều đặn vào các ngày trong tuần."
      ],
      salesHookVi: `Dạ chào anh/chị chủ ${sLabel}, em vừa dùng AI đọc phân tích hồ sơ Google Maps & reviews của tiệm mình (${score}/100 điểm). Tiệm được khách khen kỹ nhưng đang bị hụt ~${missedClientsPerMonth} khách/tháng do ${topWeakTitle.toLowerCase()}. Em gửi anh/chị xem bản báo cáo phân tích chi tiết miễn phí tại đây nhé:`,
      salesHookEn: `Hi ${sLabel} owner, we just ran a quick AI Google Maps & Reviews Audit for your salon (${score}/100 score) — customers love your work, but you're missing ~${missedClientsPerMonth} local clients/mo compared to top nearby salons. Here is your free diagnostic report:`
    };
  }

  // ==========================================================================
  // 2. MODAL 1: SALON MINI-AUDIT & AI FULL-REVIEW SWOT ANALYZER
  // ==========================================================================
  function ensureAuditModalDOM() {
    if (document.getElementById("salonAuditModalBackdrop")) return;
    const bd = document.createElement("div");
    bd.id = "salonAuditModalBackdrop";
    bd.className = "modal-backdrop";
    bd.hidden = true;
    bd.innerHTML = `
      <div class="modal-card modal-lg grw-modal-card" role="dialog" aria-modal="true" aria-labelledby="auditModalTitle">
        <div class="modal-header">
          <div>
            <h2 id="auditModalTitle">📊 Chẩn Đoán Google Maps &amp; AI Đọc Toàn Bộ Reviews (SWOT)</h2>
            <p class="modal-sub">Nhập nhanh chỉ số Maps + dán toàn bộ Reviews của tiệm → AI phân tích Điểm Mạnh / Điểm Yếu &amp; xuất Link gửi chốt Sale trong 10 giây.</p>
          </div>
          <button type="button" class="drawer-close" id="btnCloseAuditModal">✕</button>
        </div>

        <div class="modal-body grw-modal-body">
          <div class="grw-form-grid-4">
            <label>
              <span>Tên tiệm Nail (*)</span>
              <input type="text" id="audSalonName" placeholder="VD: Luxury Nails &amp; Spa" />
            </label>
            <label>
              <span>Điểm sao hiện tại (★)</span>
              <input type="number" id="audRating" step="0.1" min="1" max="5" value="4.3" />
            </label>
            <label>
              <span>Tổng số Review tiệm</span>
              <input type="number" id="audReviewCount" min="0" value="42" />
            </label>
            <label>
              <span>Review đối thủ Top quanh đó</span>
              <input type="number" id="audCompReviews" min="0" value="180" />
            </label>
          </div>

          <div class="grw-form-row-inline">
            <label style="flex:1;min-width:220px;">
              <span>Link Google Maps của tiệm</span>
              <input type="url" id="audMapsUrl" placeholder="https://maps.google.com/..." />
            </label>
            <label class="grw-check-inline">
              <input type="checkbox" id="audHasWebsite" />
              <span>Đã có Website &amp; Menu rõ giá</span>
            </label>
            <button type="button" class="btn btn-soft-blue btn-xs" id="btnAudOpenMapsToCopy">🗺️ Mở Maps tiệm lấy Reviews</button>
          </div>

          <div class="grw-reviews-paste-box">
            <div class="grw-reviews-head">
              <strong>🤖 Dán toàn bộ Reviews khách hàng của tiệm tại đây (Copy trực tiếp từ Google Maps — 10 đến 200+ reviews):</strong>
              <label class="btn btn-ghost btn-xs" style="cursor:pointer;">
                📂 Nạp từ file .TXT / .CSV
                <input type="file" id="audReviewsFileInput" accept=".txt,.csv,.json" hidden />
              </label>
            </div>
            <textarea id="audRawReviewsInput" rows="5" placeholder="Dán toàn bộ các bình luận Review của khách trên Google Maps vào đây (cả review 5★ và review 1-3★)... AI sẽ đọc hết để bóc tách chính xác Điểm Mạnh, Điểm Yếu và câu chốt Sale thuyết phục nhất!"></textarea>
            <div class="grw-reviews-actions">
              <span id="audReviewCountHint" class="grw-hint-txt">0 reviews đã dán</span>
              <button type="button" class="btn btn-primary-save" id="btnRunAiReviewAudit">🤖 AI Đọc Toàn Bộ Reviews &amp; Chấm Điểm Ngay</button>
            </div>
          </div>

          <div id="audResultPreviewBox" class="grw-audit-result" hidden></div>
        </div>

        <div class="modal-actions grw-modal-footer">
          <button type="button" class="btn btn-ghost" id="btnAudOpenProposal" hidden>✍️ Chuyển Tạo Báo Giá Ký Tay →</button>
          <button type="button" class="btn btn-soft-blue" id="btnAudPreviewPage" hidden>👁️ Xem Trang Audit</button>
          <button type="button" class="btn btn-soft-emerald" id="btnAudCopyLink" hidden>🔗 Copy Link Audit (audit.php)</button>
          <button type="button" class="btn btn-primary-save" id="btnAudSendRcSms" hidden>🟠 Gửi SMS RingCentral Kèm Link</button>
        </div>
      </div>
    `;
    document.body.appendChild(bd);

    document.getElementById("btnCloseAuditModal").addEventListener("click", () => { bd.hidden = true; });
    bd.addEventListener("click", (e) => { if (e.target === bd) bd.hidden = true; });

    const rawTa = document.getElementById("audRawReviewsInput");
    rawTa.addEventListener("input", () => {
      const cnt = splitRawReviewsText(rawTa.value).length;
      document.getElementById("audReviewCountHint").textContent = `${cnt} đoạn review đã dán (${rawTa.value.length.toLocaleString("vi-VN")} ký tự)`;
    });

    document.getElementById("audReviewsFileInput").addEventListener("change", async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const txt = await f.text();
      rawTa.value = txt;
      rawTa.dispatchEvent(new Event("input"));
      e.target.value = "";
    });

    document.getElementById("btnAudOpenMapsToCopy").addEventListener("click", () => {
      const sName = (document.getElementById("audSalonName").value || "").trim();
      const lead = activeAuditLeadId && ctx && ctx.getLeadById ? ctx.getLeadById(activeAuditLeadId) : null;
      const q = sName ? `${sName} ${lead && lead.stateCode ? lead.stateCode : ""}`.trim() : `Nail Salon ${lead && lead.zipCode ? lead.zipCode : (lead && lead.region ? lead.region : "")}`;
      window.open(`https://www.google.com/maps/search/${encodeURIComponent(q)}`, "GoogleMapsReviewsCopy", "width=540,height=840,right=20,top=40");
    });

    document.getElementById("btnRunAiReviewAudit").addEventListener("click", runAiFullReviewAudit);
    document.getElementById("btnAudCopyLink").addEventListener("click", async () => {
      if (!lastAuditObj || !lastAuditObj.auditUrl) return;
      if (ctx && ctx.copyText) ctx.copyText(lastAuditObj.auditUrl, document.getElementById("btnAudCopyLink"));
      if (ctx && ctx.toast) ctx.toast("🔗 Đã copy Link Mini-Audit (audit.php) để gửi khách!");
    });
    document.getElementById("btnAudPreviewPage").addEventListener("click", () => {
      if (!lastAuditObj) return;
      openAuditPreviewWindow(lastAuditObj);
    });
    document.getElementById("btnAudSendRcSms").addEventListener("click", (e) => {
      if (!lastAuditObj) return;
      const lead = activeAuditLeadId && ctx && ctx.getLeadById ? ctx.getLeadById(activeAuditLeadId) : null;
      const hook = (lastAuditObj.aiAnalysis && lastAuditObj.aiAnalysis.salesHookVi) || "";
      const fullSms = `${hook}\n${lastAuditObj.auditUrl || ""}`.trim();
      if (lead && window.SimpleCRMSalesPowerTools && window.SimpleCRMSalesPowerTools.launchRingCentralSmsDirect) {
        window.SimpleCRMSalesPowerTools.launchRingCentralSmsDirect(lead, fullSms, e);
      } else if (ctx && ctx.copyText) {
        ctx.copyText(fullSms);
        if (ctx.toast) ctx.toast("📋 Đã copy tin nhắn kèm Link Mini-Audit!");
      }
    });
    document.getElementById("btnAudOpenProposal").addEventListener("click", () => {
      bd.hidden = true;
      openProposalModal(activeAuditLeadId);
    });
  }

  async function runAiFullReviewAudit() {
    const btn = document.getElementById("btnRunAiReviewAudit");
    const resBox = document.getElementById("audResultPreviewBox");
    const lead = activeAuditLeadId && ctx && ctx.getLeadById ? ctx.getLeadById(activeAuditLeadId) : null;
    const salonName = (document.getElementById("audSalonName").value || "").trim() || (lead && lead.salonName) || "Tiệm Nail Khách Hàng";
    const rating = parseFloat(document.getElementById("audRating").value) || 0;
    const reviewCount = parseInt(document.getElementById("audReviewCount").value, 10) || 0;
    const competitorReviews = parseInt(document.getElementById("audCompReviews").value, 10) || 180;
    const hasWebsite = Boolean(document.getElementById("audHasWebsite").checked);
    const googleMapsUrl = (document.getElementById("audMapsUrl").value || "").trim();
    const rawReviewsText = (document.getElementById("audRawReviewsInput").value || "").trim();
    const stateCode = (lead && lead.stateCode) || "US";

    btn.disabled = true;
    btn.textContent = "⏳ AI đang đọc toàn bộ Reviews & phân tích Điểm Mạnh / Yếu...";
    resBox.hidden = false;
    resBox.innerHTML = `<div class="grw-loading-box">🤖 Đang đọc &amp; bóc tách cảm xúc khách hàng cho <strong>${esc(salonName)}</strong>...</div>`;

    let aiResult = null;
    let usedEngine = "Built-in Nail AI NLP";

    // 1. Thử gọi Gemini AI thật qua api.php?action=ai_analyze_reviews (nếu có Gemini API key)
    if (isPhpMode()) {
      try {
        const localKey = localStorage.getItem("simplecrm_ai_local_key_v1") || localStorage.getItem("simplecrm_ai_api_key") || "";
        const resp = await fetch("api.php?action=ai_analyze_reviews", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ salonName, stateCode, rating, reviewCount, hasWebsite, rawReviewsText, apiKey: localKey })
        });
        if (resp.ok) {
          const data = await resp.json();
          if (data && data.ok && data.analysis) {
            aiResult = data.analysis;
            usedEngine = `Gemini AI (${data.modelUsed || "2.5-flash"})`;
          }
        }
      } catch (_) {}
    }

    // 2. Fallback thông minh phân tích trực tiếp từng review ngành Nail (chạy 100% mọi lúc không cần API Key)
    if (!aiResult) {
      aiResult = analyzeReviewsLocallyNLP({ salonName, stateCode, rating, reviewCount, hasWebsite, rawReviewsText, competitorReviews });
    }

    const token = (lead && lead.lastAuditToken) || genToken24();
    const auditRecord = {
      token,
      leadId: lead ? lead.id : "",
      salonName,
      stateCode,
      rating,
      reviewCount,
      competitorReviews,
      hasWebsite,
      googleMapsUrl,
      healthScore: aiResult.healthScore,
      missedClientsPerMonth: aiResult.missedClientsPerMonth,
      proposalToken: (lead && lead.lastProposalToken) || "",
      aiAnalysis: aiResult,
      engine: usedEngine,
      createdAt: new Date().toISOString()
    };

    let auditUrl = buildPublicCrmPageUrl("audit.php", token, "vi");
    if (isPhpMode()) {
      try {
        const sv = await fetch("api.php?action=salon_audits", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(auditRecord)
        });
        if (sv.ok) {
          const sd = await sv.json();
          if (sd && sd.ok && sd.auditUrl) auditUrl = sd.auditUrl;
        }
      } catch (_) {}
    }
    auditRecord.auditUrl = auditUrl;
    lastAuditObj = auditRecord;

    try {
      const map = JSON.parse(localStorage.getItem(LS_AUDITS_LOCAL) || "{}") || {};
      map[token] = auditRecord;
      localStorage.setItem(LS_AUDITS_LOCAL, JSON.stringify(map));
    } catch (_) {}

    if (lead && ctx && ctx.persistLead) {
      lead.lastAuditToken = token;
      lead.lastAuditScore = aiResult.healthScore;
      lead.lastAuditUrl = auditUrl;
      if (salonName && !lead.salonName) lead.salonName = salonName;
      if (!Array.isArray(lead.callLogs)) lead.callLogs = [];
      lead.callLogs.unshift({
        id: "log_aud_" + Date.now(),
        at: new Date().toISOString(),
        by: "AI Audit Engine",
        note: `📊 [AI Audit Google Maps] ${salonName}: ${aiResult.healthScore}/100 điểm (đọc ${aiResult.reviewsAnalyzedCount || 0} reviews) • Ước hụt ~${aiResult.missedClientsPerMonth} khách/tháng`,
        stageTo: lead.status,
        isSystemOnly: true
      });
      await ctx.persistLead(lead);
    }

    renderAuditResultPreview(auditRecord);
    btn.disabled = false;
    btn.textContent = "🤖 Chạy lại phân tích AI Reviews";
    ["btnAudCopyLink", "btnAudPreviewPage", "btnAudSendRcSms", "btnAudOpenProposal"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.hidden = false;
    });
    if (ctx && ctx.toast) ctx.toast(`✅ Đã phân tích xong Google Maps & Reviews (${aiResult.healthScore}/100 điểm)!`);
  }

  function renderAuditResultPreview(aud) {
    const box = document.getElementById("audResultPreviewBox");
    if (!box || !aud || !aud.aiAnalysis) return;
    const ai = aud.aiAnalysis;
    const sent = ai.sentiment || { positivePct: 70, neutralPct: 15, negativePct: 15 };
    const strs = Array.isArray(ai.strengths) ? ai.strengths : [];
    const wks = Array.isArray(ai.weaknesses) ? ai.weaknesses : [];

    box.hidden = false;
    box.innerHTML = `
      <div class="grw-aud-hero">
        <div class="grw-score-badge">${esc(ai.healthScore)}<span>/100</span></div>
        <div style="flex:1;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
            <strong style="font-size:15px;color:#0B2A24;">${esc(aud.salonName)}</strong>
            <span class="ent-tel-chip is-primary">🤖 ${esc(aud.engine || "AI Analyzer")} • Đã đọc ${esc(ai.reviewsAnalyzedCount || 0)} reviews</span>
            <span class="ent-tel-chip">📉 Ước hụt ~${esc(ai.missedClientsPerMonth)} khách/tháng</span>
          </div>
          <div style="font-size:12.8px;color:#334155;line-height:1.48;">${esc(ai.executiveSummaryVi || "")}</div>
          <div class="grw-sent-strip">
            <div style="width:${sent.positivePct}%;background:#0F766E;"></div>
            <div style="width:${sent.neutralPct}%;background:#94A3B8;"></div>
            <div style="width:${sent.negativePct}%;background:#E11D48;"></div>
          </div>
          <div style="font-size:11.6px;color:#64748B;font-weight:700;">
            🟢 Tích cực: ${sent.positivePct}% • ⚪ Trung lập: ${sent.neutralPct}% • 🔴 Phàn nàn: ${sent.negativePct}%
          </div>
        </div>
      </div>

      <div class="grw-swot-cols">
        <div class="grw-swot-box is-str">
          <strong>✅ Điểm Mạnh Nổi Bật (${strs.length})</strong>
          ${strs.map((s) => `<div class="grw-swot-li"><strong>• ${esc(s.title)}</strong>${s.evidence ? `<small>“${esc(s.evidence)}”</small>` : ""}</div>`).join("")}
        </div>
        <div class="grw-swot-box is-wk">
          <strong>⚠️ Điểm Yếu / Nguyên Nhân Mất Khách (${wks.length})</strong>
          ${wks.map((w) => `<div class="grw-swot-li"><strong>• ${esc(w.title)}</strong>${w.evidence ? `<small>“${esc(w.evidence)}”</small>` : ""}${w.fixSuggestion ? `<div class="grw-fix-line">💡 ${esc(w.fixSuggestion)}</div>` : ""}</div>`).join("")}
        </div>
      </div>

      <div class="grw-hook-box">
        <strong>💬 Câu mở lời / SMS chốt khách dựa trên điểm yếu thật:</strong>
        <div style="margin-top:4px;font-size:12.8px;color:#0B2A24;">${esc(ai.salesHookVi || "")}</div>
        <code class="grw-link-code">${esc(aud.auditUrl || "")}</code>
      </div>
    `;
  }

  function openAuditPreviewWindow(aud) {
    if (isPhpMode() && aud.auditUrl && /^https?:\/\//i.test(aud.auditUrl)) {
      window.open(aud.auditUrl, "_blank", "noopener");
      return;
    }
    const ai = aud.aiAnalysis || {};
    const sent = ai.sentiment || { positivePct: 70, neutralPct: 15, negativePct: 15 };
    const strs = (ai.strengths || []).map((s) => `<div style="background:#fff;border-radius:8px;padding:10px;margin-bottom:7px;font-size:13px;"><strong>${esc(s.title)}</strong>${s.evidence ? `<div style="font-style:italic;color:#475569;margin-top:4px;">“${esc(s.evidence)}”</div>` : ""}</div>`).join("");
    const wks = (ai.weaknesses || []).map((w) => `<div style="background:#fff;border-radius:8px;padding:10px;margin-bottom:7px;font-size:13px;"><strong>${esc(w.title)}</strong>${w.evidence ? `<div style="font-style:italic;color:#475569;margin-top:4px;">“${esc(w.evidence)}”</div>` : ""}${w.fixSuggestion ? `<div style="color:#0F766E;font-weight:700;margin-top:4px;">💡 ${esc(w.fixSuggestion)}</div>` : ""}</div>`).join("");
    const html = `<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(aud.salonName)} — Google Maps AI Audit</title><style>body{margin:0;background:#F6F8F8;color:#0F172A;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Inter',sans-serif;padding:20px 14px 44px;}.w{max-width:860px;margin:0 auto;display:flex;flex-direction:column;gap:14px;}.c{background:#fff;border:1px solid #E2E8F0;border-radius:14px;padding:18px 20px;}.hero{background:#0B2A24;color:#fff;border-radius:14px;padding:22px;display:flex;gap:20px;align-items:center;flex-wrap:wrap;}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;}@media(max-width:700px){.grid{grid-template-columns:1fr;}}</style></head><body><div class="w"><div class="c" style="border-top:3px solid #0B2A24;"><div style="font-size:11px;font-weight:800;color:#0F766E;letter-spacing:.06em;">SIMPLE MARKETING US • GOOGLE MAPS &amp; AI REVIEWS AUDIT</div><h1 style="margin:4px 0 0;font-size:21px;color:#0B2A24;">${esc(aud.salonName)}</h1></div><div class="hero"><div style="font-size:44px;font-weight:800;color:#CCFBF1;padding:12px 20px;border:2px solid #14B8A6;border-radius:14px;">${esc(ai.healthScore)}/100</div><div style="flex:1;"><div style="font-size:17px;font-weight:800;">Ước tính bỏ lỡ ~${esc(ai.missedClientsPerMonth)} khách/tháng (~$${(Number(ai.missedClientsPerMonth || 30) * 55).toLocaleString("en-US")}/tháng)</div><div style="font-size:13.5px;color:#CCFBF1;margin-top:6px;">${esc(ai.executiveSummaryVi || "")}</div></div></div><div class="c"><h2 style="margin:0 0 12px;font-size:16px;color:#0B2A24;">🤖 AI Phân Tích Điểm Mạnh &amp; Điểm Yếu (${esc(ai.reviewsAnalyzedCount || 0)} Reviews • ${sent.positivePct}% Tích cực / ${sent.negativePct}% Phàn nàn)</h2><div class="grid"><div style="background:#F0FDFA;border:1px solid #99F6E4;border-radius:10px;padding:13px;"><h3 style="margin:0 0 8px;font-size:14px;color:#0F766E;">✅ Điểm Mạnh</h3>${strs}</div><div style="background:#FFF1F2;border:1px solid #FECDD3;border-radius:10px;padding:13px;"><h3 style="margin:0 0 8px;font-size:14px;color:#BE123C;">⚠️ Điểm Yếu &amp; Giải Pháp</h3>${wks}</div></div></div></div></body></html>`;
    const w = window.open("", "_blank", "width=920,height=820");
    if (w) { w.document.open(); w.document.write(html); w.document.close(); }
  }

  function openAuditModal(leadId, prefill) {
    ensureAuditModalDOM();
    activeAuditLeadId = leadId || null;
    const lead = leadId && ctx && ctx.getLeadById ? ctx.getLeadById(leadId) : null;
    const pf = prefill && typeof prefill === "object" ? prefill : {};
    document.getElementById("audSalonName").value = pf.salonName || (lead && lead.salonName) || "";
    document.getElementById("audMapsUrl").value = pf.googleMapsUrl || (lead && lead.googleMapsUrl) || "";
    if (pf.rating !== undefined && pf.rating !== null && Number(pf.rating) > 0) {
      document.getElementById("audRating").value = String(pf.rating);
    }
    if (pf.reviewCount !== undefined && pf.reviewCount !== null && Number(pf.reviewCount) >= 0) {
      document.getElementById("audReviewCount").value = String(pf.reviewCount);
    }
    if (pf.competitorReviews !== undefined && pf.competitorReviews !== null && Number(pf.competitorReviews) > 0) {
      document.getElementById("audCompReviews").value = String(pf.competitorReviews);
    }
    if (typeof pf.hasWebsite === "boolean") {
      document.getElementById("audHasWebsite").checked = pf.hasWebsite;
    }
    const rawTa = document.getElementById("audRawReviewsInput");
    rawTa.value = pf.rawReviewsText || "";
    rawTa.dispatchEvent(new Event("input"));
    document.getElementById("audResultPreviewBox").hidden = true;
    ["btnAudCopyLink", "btnAudPreviewPage", "btnAudSendRcSms", "btnAudOpenProposal"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.hidden = true;
    });

    // Khôi phục bản Audit gần nhất của tiệm nếu đã tạo trước đó
    if (lead && lead.lastAuditToken && !pf.salonName) {
      try {
        const map = JSON.parse(localStorage.getItem(LS_AUDITS_LOCAL) || "{}") || {};
        if (map[lead.lastAuditToken]) {
          lastAuditObj = map[lead.lastAuditToken];
          renderAuditResultPreview(lastAuditObj);
          ["btnAudCopyLink", "btnAudPreviewPage", "btnAudSendRcSms", "btnAudOpenProposal"].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.hidden = false;
          });
        }
      } catch (_) {}
    }

    document.getElementById("salonAuditModalBackdrop").hidden = false;
    if (pf.autoRun) {
      setTimeout(() => runAiFullReviewAudit(), 60);
    }
  }

  // ==========================================================================
  // 3. MODAL 2: INTERACTIVE MOBILE PROPOSAL & 1-TAP DIGITAL SIGNATURE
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

        if (e.target.closest("[data-grw-open-audit]")) {
          openAuditModal(curLead.id);
        } else if (e.target.closest("[data-grw-open-proposal]")) {
          openProposalModal(curLead.id);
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
          <button type="button" class="btn btn-soft-blue btn-xs" data-grw-open-audit="1">📊 Audit AI Reviews${lead.lastAuditScore ? ` (${lead.lastAuditScore}/100)` : ""}</button>
          <button type="button" class="btn btn-soft-emerald btn-xs" data-grw-open-proposal="1">✍️ Báo Giá Ký Tay</button>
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

    const smsHeaderBtn = document.getElementById("btnOpenSmsTemplatesHeader");
    if (smsHeaderBtn && !document.getElementById("btnOpenAuditHeader")) {
      const audBtn = document.createElement("button");
      audBtn.type = "button";
      audBtn.id = "btnOpenAuditHeader";
      audBtn.className = "btn btn-soft-emerald";
      audBtn.title = "Chẩn đoán Google Maps & AI đọc toàn bộ Reviews tiệm Nail phân tích Điểm Mạnh / Yếu";
      audBtn.innerHTML = `<span class="sb-nav-ico">🤖</span> <span>Audit Reviews AI</span>`;
      audBtn.addEventListener("click", () => {
        const activeId = ctx && ctx.getActiveDrawerLeadId ? ctx.getActiveDrawerLeadId() : null;
        openAuditModal(activeId);
      });
      smsHeaderBtn.insertAdjacentElement("afterend", audBtn);
    }
  }

  function init(options) {
    ctx = options || {};
    mountSidebarGrowthButtons();
  }

  window.SimpleCRMGrowthEngine = {
    init,
    openAuditModal,
    openProposalModal,
    openExecutiveForecastModal,
    renderDrawerGrowthSection,
    analyzeReviewsLocallyNLP
  };
})();
