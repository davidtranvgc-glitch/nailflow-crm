// ==========================================================================
// Simple CRM — Trung Tâm Báo Cáo Hiệu Suất Sale & Biểu Đồ Phân Tích Trực Quan
// Hỗ trợ lọc thời gian linh hoạt (Hôm nay, Hôm qua, 7/30 ngày, Tháng, Quý, Tùy chọn),
// So sánh kỳ trước (%), 5 Biểu đồ SVG tương tác + Tooltip & Xuất Excel đa Sheet
// ==========================================================================

(function () {
  "use strict";

  const REP_COLORS = [
    "#0F766E",
    "#14B8A6",
    "#F97316",
    "#8B5CF6",
    "#EC4899",
    "#10B981",
    "#0284C7"
  ];

  const STAGE_META = {
    won:      { label: "Chốt Thành Công 🎉", short: "Won",      color: "#10B981" },
    hot:      { label: "Rất Tiềm Năng 🔥",   short: "Hot",      color: "#F97316" },
    warm:     { label: "Tiềm Năng Vừa 💌",   short: "Warm",     color: "#EC4899" },
    callback: { label: "Gọi Lại Sau ⏰",     short: "Callback", color: "#F59E0B" },
    low:      { label: "Ít Tiềm Năng 🌱",    short: "Low",      color: "#8B5CF6" },
    lost:     { label: "Lưu Trữ / Loại 🗂️",  short: "Lost",     color: "#94A3B8" },
    raw:      { label: "Kho Data Mới 🧊",    short: "Raw",      color: "#38BDF8" }
  };

  const PRESET_LABELS = {
    today: "Hôm nay",
    yesterday: "Hôm qua",
    "7d": "7 ngày qua",
    "30d": "30 ngày qua",
    this_month: "Tháng này",
    last_month: "Tháng trước",
    this_quarter: "Quý này",
    all: "Toàn thời gian",
    custom: "Tùy chỉnh ngày"
  };

  const rptState = {
    isOpen: false,
    preset: "7d",
    dateFrom: "",
    dateTo: "",
    granularity: "day",
    repFilter: "ALL",
    includeDemo: false,
    trendMode: "calls",     // "calls" | "revenue" | "by_rep"
    repMetric: "overview",  // "overview" | "revenue" | "goal"
    geoHourMode: "hour",    // "hour" | "state"
    dealFilter: "all_high", // "all_high" | "won" | "hot" | "warm"
    lastReport: null
  };

  let hooks = {
    getAllLeads: () => [],
    getSalesTeam: () => ["Leon", "Sully"],
    getDailyGoal: () => 100,
    onOpenLead: null,
    onJumpToRepFollow: null,
    onJumpToStage: null,
    toast: null
  };

  const dom = {};

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function toYMD(d) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function formatVNDate(ymdOrDate) {
    if (!ymdOrDate) return "";
    if (typeof ymdOrDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(ymdOrDate)) {
      const [y, m, d] = ymdOrDate.split("-");
      return `${d}/${m}/${y}`;
    }
    const dt = new Date(ymdOrDate);
    if (isNaN(dt.getTime())) return "";
    return `${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}/${dt.getFullYear()}`;
  }

  function formatVNDateTime(ts) {
    if (!ts) return "—";
    const d = new Date(ts);
    if (isNaN(d.getTime())) return "—";
    return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function formatUSD(num) {
    const val = Math.round(Number(num) || 0);
    return "$" + val.toLocaleString("en-US");
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function parseStartOfDay(ymd) {
    const [y, m, d] = String(ymd).split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0).getTime();
  }

  function parseEndOfDay(ymd) {
    const [y, m, d] = String(ymd).split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1, 23, 59, 59, 999).getTime();
  }

  function computePresetDates(preset) {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endYmd = toYMD(todayStart);

    if (preset === "today") {
      return { from: endYmd, to: endYmd, defaultGranularity: "hour" };
    }
    if (preset === "yesterday") {
      const y = new Date(todayStart);
      y.setDate(y.getDate() - 1);
      const ymd = toYMD(y);
      return { from: ymd, to: ymd, defaultGranularity: "hour" };
    }
    if (preset === "7d") {
      const s = new Date(todayStart);
      s.setDate(s.getDate() - 6);
      return { from: toYMD(s), to: endYmd, defaultGranularity: "day" };
    }
    if (preset === "30d") {
      const s = new Date(todayStart);
      s.setDate(s.getDate() - 29);
      return { from: toYMD(s), to: endYmd, defaultGranularity: "day" };
    }
    if (preset === "this_month") {
      const s = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from: toYMD(s), to: endYmd, defaultGranularity: "day" };
    }
    if (preset === "last_month") {
      const s = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const e = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: toYMD(s), to: toYMD(e), defaultGranularity: "day" };
    }
    if (preset === "this_quarter") {
      const qMonth = Math.floor(now.getMonth() / 3) * 3;
      const s = new Date(now.getFullYear(), qMonth, 1);
      return { from: toYMD(s), to: endYmd, defaultGranularity: "week" };
    }
    // "all" -> Quét mốc thời gian hoạt động sớm nhất
    const leads = hooks.getAllLeads() || [];
    let minTs = todayStart.getTime() - 13 * 86400000;
    for (let i = 0; i < leads.length; i++) {
      const l = leads[i];
      if (!rptState.includeDemo && l.isDemo) continue;
      if (l.wonAt) {
        const t = Date.parse(l.wonAt);
        if (!isNaN(t) && t > 946684800000 && t < minTs) minTs = t;
      }
      if (Array.isArray(l.callLogs)) {
        for (let j = 0; j < l.callLogs.length; j++) {
          const t = Date.parse(l.callLogs[j].at);
          if (!isNaN(t) && t > 946684800000 && t < minTs) minTs = t;
        }
      }
    }
    const spanDays = Math.max(1, Math.round((todayStart.getTime() - minTs) / 86400000) + 1);
    const gran = spanDays > 90 ? "month" : spanDays > 35 ? "week" : "day";
    return { from: toYMD(new Date(minTs)), to: endYmd, defaultGranularity: gran };
  }

  function normalizeRepName(raw) {
    const s = String(raw || "").trim();
    if (!s || s === "Simple CRM") return "Chưa gán";
    return s;
  }

  function getWonTimestampAndRep(lead) {
    let wonTs = 0;
    let wonRep = lead.assignedTo || "";
    if (lead.wonAt) {
      const t = Date.parse(lead.wonAt);
      if (!isNaN(t)) wonTs = t;
    }
    if (Array.isArray(lead.callLogs)) {
      for (let j = 0; j < lead.callLogs.length; j++) {
        const lg = lead.callLogs[j];
        if (lg.stageTo === "won" && lg.at) {
          const t = Date.parse(lg.at);
          if (!isNaN(t) && (!wonTs || t > wonTs)) {
            wonTs = t;
            if (!wonRep && lg.by) wonRep = lg.by;
          }
        }
      }
    }
    if (!wonTs && (lead.updatedAt || lead.lastCalledAt)) {
      const t = Date.parse(lead.updatedAt || lead.lastCalledAt);
      if (!isNaN(t)) wonTs = t;
    }
    return {
      ts: wonTs,
      rep: normalizeRepName(wonRep || lead.updatedBy)
    };
  }

  function matchesRepFilter(repName, filterVal) {
    if (!filterVal || filterVal === "ALL") return true;
    if (filterVal === "__UNASSIGNED__") return repName === "Chưa gán" || !repName;
    return repName === filterVal;
  }

  // ==================== ĐỘNG CƠ PHÂN TÍCH DỮ LIỆU THEO KHOẢNG THỜI GIAN ====================
  function analyzePeriod(startMs, endMs, options) {
    const includeDemo = options.includeDemo;
    const repFilter = options.repFilter || "ALL";
    const granularity = options.granularity || "day";
    const allLeads = hooks.getAllLeads() || [];
    const teamRoster = hooks.getSalesTeam() || ["Leon", "Sully"];

    const daysInSpan = Math.max(1, Math.round((endMs - startMs) / 86400000));

    // Khởi tạo bảng điểm theo Sale
    const repStatsMap = new Map();
    const ensureRepStat = (name) => {
      const key = normalizeRepName(name);
      if (!repStatsMap.has(key)) {
        repStatsMap.set(key, {
          rep: key,
          assignedTotal: 0,
          callsInPeriod: 0,
          uniqueCalledSet: new Set(),
          callbackCount: 0,
          lowCount: 0,
          warmCount: 0,
          hotCount: 0,
          wonCount: 0,
          lostCount: 0,
          revenue: 0
        });
      }
      return repStatsMap.get(key);
    };
    for (const r of teamRoster) ensureRepStat(r);

    const callEvents = [];
    const touchedLeadsMap = new Map(); // leadId -> { lead, lastTs, rep }
    const wonDeals = [];
    const highlightDeals = [];
    const tagCounts = new Map();
    const hourlyBuckets = Array.from({ length: 24 }, (_, h) => ({
      hour: h,
      label: `${pad2(h)}h`,
      calls: 0,
      interested: 0,
      won: 0
    }));
    const stateStatsMap = new Map();

    for (let i = 0; i < allLeads.length; i++) {
      const lead = allLeads[i];
      if (!includeDemo && lead.isDemo) continue;

      const assignedRep = normalizeRepName(lead.assignedTo);
      if (lead.assignedTo && matchesRepFilter(assignedRep, repFilter)) {
        ensureRepStat(assignedRep).assignedTotal++;
      }

      let leadTouchedInRange = false;
      let leadLatestTouchTs = 0;
      let leadTouchRep = assignedRep;

      // 1. Duyệt Call Logs thực tế
      if (Array.isArray(lead.callLogs) && lead.callLogs.length > 0) {
        for (let j = 0; j < lead.callLogs.length; j++) {
          const lg = lead.callLogs[j];
          if (!lg || !lg.at) continue;
          const ts = Date.parse(lg.at);
          if (isNaN(ts) || ts < startMs || ts > endMs) continue;

          const callRep = normalizeRepName(lg.by || lead.assignedTo || lead.updatedBy);
          if (!matchesRepFilter(callRep, repFilter)) continue;

          if (!lg.isSystemOnly) {
            callEvents.push({
              ts,
              lead,
              rep: callRep,
              stageTo: lg.stageTo || lead.status || "raw",
              tags: Array.isArray(lg.tags) ? lg.tags : []
            });
            const rStat = ensureRepStat(callRep);
            rStat.callsInPeriod++;
            rStat.uniqueCalledSet.add(lead.id);

            const hr = new Date(ts).getHours();
            hourlyBuckets[hr].calls++;
            const stTo = lg.stageTo || lead.status;
            if (stTo === "warm" || stTo === "hot" || stTo === "won") {
              hourlyBuckets[hr].interested++;
            }
            if (stTo === "won") {
              hourlyBuckets[hr].won++;
            }

            const tagsToCount = Array.isArray(lg.tags) && lg.tags.length > 0 ? lg.tags : (lead.tags || []);
            for (const tg of tagsToCount) {
              if (tg) tagCounts.set(tg, (tagCounts.get(tg) || 0) + 1);
            }
          }

          leadTouchedInRange = true;
          if (ts > leadLatestTouchTs) {
            leadLatestTouchTs = ts;
            leadTouchRep = callRep;
          }
        }
      } else if ((lead.callCount > 0 || (lead.status && lead.status !== "raw")) && (lead.lastCalledAt || lead.updatedAt)) {
        // Fallback cho data import chưa có mảng callLogs chi tiết
        const ts = Date.parse(lead.lastCalledAt || lead.updatedAt);
        if (!isNaN(ts) && ts >= startMs && ts <= endMs && matchesRepFilter(assignedRep, repFilter)) {
          const cnt = Math.max(1, Number(lead.callCount) || 1);
          callEvents.push({
            ts,
            lead,
            rep: assignedRep,
            stageTo: lead.status || "raw",
            tags: lead.tags || [],
            weight: cnt
          });
          const rStat = ensureRepStat(assignedRep);
          rStat.callsInPeriod += cnt;
          rStat.uniqueCalledSet.add(lead.id);
          hourlyBuckets[new Date(ts).getHours()].calls += cnt;
          leadTouchedInRange = true;
          leadLatestTouchTs = ts;
        }
      }

      // 2. Kiểm tra cập nhật trạng thái / chốt đơn Won trong kỳ
      if (lead.status === "won") {
        const wInfo = getWonTimestampAndRep(lead);
        if (wInfo.ts >= startMs && wInfo.ts <= endMs && matchesRepFilter(wInfo.rep, repFilter)) {
          const val = Math.max(0, Number(lead.dealValue) || 0);
          wonDeals.push({
            ts: wInfo.ts,
            rep: wInfo.rep,
            value: val,
            pkg: lead.dealPackage || "Gói dịch vụ Simple Marketing US",
            lead
          });
          const rStat = ensureRepStat(wInfo.rep);
          rStat.wonCount++;
          rStat.revenue += val;

          leadTouchedInRange = true;
          if (wInfo.ts > leadLatestTouchTs) {
            leadLatestTouchTs = wInfo.ts;
            leadTouchRep = wInfo.rep;
          }
        }
      } else if (!leadTouchedInRange && lead.status !== "raw" && lead.updatedAt) {
        const uTs = Date.parse(lead.updatedAt);
        if (!isNaN(uTs) && uTs >= startMs && uTs <= endMs && matchesRepFilter(assignedRep, repFilter)) {
          leadTouchedInRange = true;
          leadLatestTouchTs = uTs;
        }
      }

      if (leadTouchedInRange) {
        touchedLeadsMap.set(lead.id, {
          lead,
          ts: leadLatestTouchTs,
          rep: leadTouchRep
        });

        const st = lead.status || "raw";
        const rOwner = ensureRepStat(lead.assignedTo || leadTouchRep);
        if (st === "callback") rOwner.callbackCount++;
        else if (st === "low") rOwner.lowCount++;
        else if (st === "warm") rOwner.warmCount++;
        else if (st === "hot") rOwner.hotCount++;
        else if (st === "lost") rOwner.lostCount++;

        if (st === "won" || st === "hot" || st === "warm") {
          highlightDeals.push({
            ts: leadLatestTouchTs,
            rep: normalizeRepName(lead.assignedTo || leadTouchRep),
            status: st,
            value: st === "won" ? (Number(lead.dealValue) || 0) : 0,
            lead
          });
        }

        // Thống kê theo Bang Mỹ
        const stCode = lead.stateCode || (lead._area && lead._area.stateCode) || (lead._areaInfo && lead._areaInfo.stateCode) || "US";
        const stName = lead.region ? String(lead.region).split("(")[0].trim() : ((lead._area && lead._area.regionName) ? String(lead._area.regionName).split("(")[0].trim() : stCode);
        if (!stateStatsMap.has(stCode)) {
          stateStatsMap.set(stCode, {
            code: stCode,
            name: stName || stCode,
            touched: 0,
            interested: 0,
            won: 0,
            revenue: 0
          });
        }
        const sObj = stateStatsMap.get(stCode);
        sObj.touched++;
        if (st === "warm" || st === "hot" || st === "won") sObj.interested++;
        if (st === "won") {
          sObj.won++;
          sObj.revenue += Number(lead.dealValue) || 0;
        }
      }
    }

    // Tổng hợp cơ cấu trạng thái trong kỳ
    const stageCounts = { callback: 0, low: 0, warm: 0, hot: 0, won: 0, lost: 0 };
    for (const item of touchedLeadsMap.values()) {
      const st = item.lead.status || "raw";
      if (stageCounts[st] !== undefined) {
        if (st !== "won") stageCounts[st]++;
      }
    }
    stageCounts.won = wonDeals.length;

    const totalCalls = callEvents.reduce((acc, ev) => acc + (ev.weight || 1), 0);
    const uniqueContactedCount = touchedLeadsMap.size;
    const interestedCount = stageCounts.warm + stageCounts.hot + stageCounts.won;
    const hotPlusWonCount = stageCounts.hot + stageCounts.won;
    const connectedCount = stageCounts.low + interestedCount + stageCounts.lost;
    const wonCount = wonDeals.length;
    const totalRevenue = wonDeals.reduce((acc, d) => acc + d.value, 0);
    const avgDeal = wonCount > 0 ? Math.round(totalRevenue / wonCount) : 0;
    const maxDeal = wonDeals.reduce((mx, d) => Math.max(mx, d.value), 0);
    const winRate = uniqueContactedCount > 0 ? (wonCount / uniqueContactedCount) * 100 : 0;
    const interestRate = uniqueContactedCount > 0 ? (interestedCount / uniqueContactedCount) * 100 : 0;

    // Xây dựng chuỗi thời gian (Time Buckets) theo granularity
    const buckets = buildTimeBuckets(startMs, endMs, granularity, teamRoster);
    for (const ev of callEvents) {
      const b = findBucketForTs(buckets, ev.ts, granularity);
      if (b) {
        const w = ev.weight || 1;
        b.calls += w;
        b.uniqueLeads.add(ev.lead.id);
        if (ev.stageTo === "warm" || ev.stageTo === "hot" || ev.stageTo === "won") {
          b.interestedLeads.add(ev.lead.id);
        }
        b.byRepCalls[ev.rep] = (b.byRepCalls[ev.rep] || 0) + w;
      }
    }
    for (const wd of wonDeals) {
      const b = findBucketForTs(buckets, wd.ts, granularity);
      if (b) {
        b.won += 1;
        b.revenue += wd.value;
        b.interestedLeads.add(wd.lead.id);
        b.byRepRevenue[wd.rep] = (b.byRepRevenue[wd.rep] || 0) + wd.value;
      }
    }
    for (const b of buckets) {
      b.interested = b.interestedLeads.size;
      b.uniqueCount = b.uniqueLeads.size;
    }

    // Chuyển danh sách Rep Stats thành mảng đã sắp xếp
    const repRows = Array.from(repStatsMap.values())
      .filter((r) => r.rep !== "Chưa gán" || r.callsInPeriod > 0 || r.wonCount > 0 || r.assignedTotal > 0)
      .map((r) => {
        const uniqueCalled = r.uniqueCalledSet.size;
        return {
          ...r,
          uniqueCalled,
          avgCallsPerDay: (r.callsInPeriod / daysInSpan).toFixed(1),
          winRate: uniqueCalled > 0 ? (r.wonCount / uniqueCalled) * 100 : 0
        };
      })
      .sort((a, b) => {
        if (b.revenue !== a.revenue) return b.revenue - a.revenue;
        if (b.wonCount !== a.wonCount) return b.wonCount - a.wonCount;
        return b.callsInPeriod - a.callsInPeriod;
      });

    const topTags = Array.from(tagCounts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const topStates = Array.from(stateStatsMap.values())
      .sort((a, b) => {
        if (b.revenue !== a.revenue) return b.revenue - a.revenue;
        if (b.interested !== a.interested) return b.interested - a.interested;
        return b.touched - a.touched;
      })
      .slice(0, 7);

    highlightDeals.sort((a, b) => {
      const rank = { won: 3, hot: 2, warm: 1 };
      if ((rank[b.status] || 0) !== (rank[a.status] || 0)) {
        return (rank[b.status] || 0) - (rank[a.status] || 0);
      }
      return b.ts - a.ts;
    });

    return {
      startMs,
      endMs,
      daysInSpan,
      totalCalls,
      uniqueContactedCount,
      connectedCount,
      interestedCount,
      hotPlusWonCount,
      wonCount,
      totalRevenue,
      avgDeal,
      maxDeal,
      winRate,
      interestRate,
      stageCounts,
      buckets,
      repRows,
      topTags,
      hourlyBuckets,
      topStates,
      highlightDeals
    };
  }

  function buildTimeBuckets(startMs, endMs, granularity, teamRoster) {
    const buckets = [];
    const initRepMap = () => {
      const m = {};
      for (const r of teamRoster) m[r] = 0;
      return m;
    };

    if (granularity === "hour") {
      for (let h = 0; h < 24; h++) {
        buckets.push({
          key: `H_${h}`,
          hourIndex: h,
          shortLabel: `${pad2(h)}h`,
          fullLabel: `Khung giờ ${pad2(h)}:00 – ${pad2(h)}:59`,
          calls: 0,
          interested: 0,
          won: 0,
          revenue: 0,
          uniqueLeads: new Set(),
          interestedLeads: new Set(),
          byRepCalls: initRepMap(),
          byRepRevenue: initRepMap()
        });
      }
      return buckets;
    }

    if (granularity === "month") {
      const startD = new Date(startMs);
      const cur = new Date(startD.getFullYear(), startD.getMonth(), 1);
      while (cur.getTime() <= endMs && buckets.length < 36) {
        const y = cur.getFullYear();
        const m = cur.getMonth();
        const bStart = new Date(y, m, 1, 0, 0, 0, 0).getTime();
        const bEnd = new Date(y, m + 1, 0, 23, 59, 59, 999).getTime();
        buckets.push({
          key: `${y}-${pad2(m + 1)}`,
          bStart,
          bEnd,
          shortLabel: `T${m + 1}/${String(y).slice(-2)}`,
          fullLabel: `Tháng ${pad2(m + 1)}/${y}`,
          calls: 0,
          interested: 0,
          won: 0,
          revenue: 0,
          uniqueLeads: new Set(),
          interestedLeads: new Set(),
          byRepCalls: initRepMap(),
          byRepRevenue: initRepMap()
        });
        cur.setMonth(cur.getMonth() + 1);
      }
      return buckets;
    }

    if (granularity === "week") {
      let curStart = startMs;
      let idx = 1;
      while (curStart <= endMs && buckets.length < 54) {
        const bEnd = Math.min(endMs, curStart + 7 * 86400000 - 1);
        const d1 = new Date(curStart);
        const d2 = new Date(bEnd);
        buckets.push({
          key: `W_${idx}`,
          bStart: curStart,
          bEnd,
          shortLabel: `${pad2(d1.getDate())}/${pad2(d1.getMonth() + 1)}`,
          fullLabel: `Tuần ${pad2(d1.getDate())}/${pad2(d1.getMonth() + 1)} → ${pad2(d2.getDate())}/${pad2(d2.getMonth() + 1)}/${d2.getFullYear()}`,
          calls: 0,
          interested: 0,
          won: 0,
          revenue: 0,
          uniqueLeads: new Set(),
          interestedLeads: new Set(),
          byRepCalls: initRepMap(),
          byRepRevenue: initRepMap()
        });
        curStart = bEnd + 1;
        idx++;
      }
      return buckets;
    }

    // Default: "day"
    const sDate = new Date(startMs);
    const cur = new Date(sDate.getFullYear(), sDate.getMonth(), sDate.getDate());
    while (cur.getTime() <= endMs && buckets.length < 92) {
      const bStart = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate(), 0, 0, 0, 0).getTime();
      const bEnd = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate(), 23, 59, 59, 999).getTime();
      const ymd = toYMD(cur);
      buckets.push({
        key: ymd,
        bStart,
        bEnd,
        shortLabel: `${pad2(cur.getDate())}/${pad2(cur.getMonth() + 1)}`,
        fullLabel: `Ngày ${formatVNDate(ymd)}`,
        calls: 0,
        interested: 0,
        won: 0,
        revenue: 0,
        uniqueLeads: new Set(),
        interestedLeads: new Set(),
        byRepCalls: initRepMap(),
        byRepRevenue: initRepMap()
      });
      cur.setDate(cur.getDate() + 1);
    }
    return buckets;
  }

  function findBucketForTs(buckets, ts, granularity) {
    if (granularity === "hour") {
      const hr = new Date(ts).getHours();
      return buckets[hr] || null;
    }
    for (let i = 0; i < buckets.length; i++) {
      if (ts >= buckets[i].bStart && ts <= buckets[i].bEnd) {
        return buckets[i];
      }
    }
    return buckets[buckets.length - 1] || null;
  }

  // ==================== HIỂN THỊ KPI & SO SÁNH KỲ TRƯỚC ====================
  function renderDeltaPill(elPill, currVal, prevVal, isAllTime, isCurrency) {
    if (!elPill) return;
    if (isAllTime) {
      elPill.className = "sr-delta-pill is-flat";
      elPill.textContent = "Toàn kỳ";
      return;
    }
    if (prevVal === 0 && currVal === 0) {
      elPill.className = "sr-delta-pill is-flat";
      elPill.textContent = "0% vs kỳ trước";
      return;
    }
    if (prevVal === 0 && currVal > 0) {
      elPill.className = "sr-delta-pill is-up";
      elPill.textContent = isCurrency ? `▲ Mới +${formatUSD(currVal)}` : `▲ Mới +${currVal}`;
      return;
    }
    const diffPct = Math.round(((currVal - prevVal) / prevVal) * 100);
    if (diffPct > 0) {
      elPill.className = "sr-delta-pill is-up";
      elPill.textContent = `▲ +${diffPct}%`;
    } else if (diffPct < 0) {
      elPill.className = "sr-delta-pill is-down";
      elPill.textContent = `▼ ${diffPct}%`;
    } else {
      elPill.className = "sr-delta-pill is-flat";
      elPill.textContent = "0% ngang kỳ trước";
    }
  }

  // ==================== CHART 1: BIỂU ĐỒ XU HƯỚNG SVG TƯƠNG TÁC ====================
  function buildSmoothPath(points) {
    if (points.length === 0) return "";
    if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
    let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const midX = ((p0.x + p1.x) / 2).toFixed(1);
      d += ` C ${midX} ${p0.y.toFixed(1)}, ${midX} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    return d;
  }

  function renderTrendChart(cur) {
    const wrap = dom.srTrendChartWrap;
    if (!wrap) return;
    const buckets = cur.buckets || [];
    if (buckets.length === 0) {
      wrap.innerHTML = `<div class="sr-empty-box">Chưa có mốc thời gian nào trong khoảng đã chọn.</div>`;
      return;
    }

    const W = 760;
    const H = 265;
    const padL = 48;
    const padR = rptState.trendMode === "revenue" ? 46 : 36;
    const padT = 22;
    const padB = 38;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const baseY = padT + plotH;

    const mode = rptState.trendMode;
    const team = (hooks.getSalesTeam() || ["Leon", "Sully"]).slice(0, 5);
    const stepX = plotW / Math.max(1, buckets.length);
    const labelStride = buckets.length > 20 ? Math.ceil(buckets.length / 10) : (buckets.length > 12 ? 2 : 1);

    let gridSvg = "";
    let contentSvg = "";
    let hoverZonesSvg = "";
    let legendHtml = "";

    if (mode === "calls") {
      if (dom.srTrendSubtitle) {
        dom.srTrendSubtitle.textContent = "Cột xanh: Tổng số cuộc gọi • Đường cam: Số khách quan tâm (Warm + Hot + Won)";
      }
      const maxVal = Math.max(4, ...buckets.map((b) => Math.max(b.calls, b.interested)));
      for (let g = 0; g <= 4; g++) {
        const y = baseY - (g / 4) * plotH;
        const val = Math.round((g / 4) * maxVal);
        gridSvg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#E6F0FA" stroke-dasharray="4 4" />`;
        gridSvg += `<text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11.5" font-weight="700" fill="#6882A3">${val}</text>`;
      }

      const barW = Math.max(6, Math.min(34, stepX * 0.56));
      const linePts = [];

      buckets.forEach((b, idx) => {
        const cx = padL + idx * stepX + stepX / 2;
        const barH = (b.calls / maxVal) * plotH;
        const barY = baseY - barH;

        if (b.calls > 0) {
          contentSvg += `<rect x="${(cx - barW / 2).toFixed(1)}" y="${barY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(3, barH).toFixed(1)}" rx="6" fill="url(#srGradBlueAqua)" />`;
          if (buckets.length <= 16) {
            contentSvg += `<text x="${cx.toFixed(1)}" y="${Math.max(13, barY - 5).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="800" fill="#0F766E">${b.calls}</text>`;
          }
        } else {
          contentSvg += `<rect x="${(cx - barW / 2).toFixed(1)}" y="${(baseY - 2).toFixed(1)}" width="${barW.toFixed(1)}" height="2" rx="1" fill="#DCEBFB" />`;
        }

        const iy = baseY - (b.interested / maxVal) * plotH;
        linePts.push({ x: cx, y: iy, val: b.interested });

        if (idx % labelStride === 0 || idx === buckets.length - 1) {
          gridSvg += `<text x="${cx.toFixed(1)}" y="${H - 11}" text-anchor="middle" font-size="11.2" font-weight="700" fill="#4D688B">${escapeHtml(b.shortLabel)}</text>`;
        }

        const tt = [
          `<div class='sr-tt-title'>${escapeHtml(b.fullLabel)}</div>`,
          `<div class='sr-tt-row'><span>📞 Cuộc gọi:</span><strong>${b.calls}</strong></div>`,
          `<div class='sr-tt-row'><span>👤 Khách đã gọi:</span><strong>${b.uniqueCount}</strong></div>`,
          `<div class='sr-tt-row'><span>🔥 Quan tâm (Warm/Hot/Won):</span><strong>${b.interested}</strong></div>`,
          `<div class='sr-tt-row'><span>🎉 Đơn chốt Won:</span><strong>${b.won} (${formatUSD(b.revenue)})</strong></div>`
        ].join("");
        hoverZonesSvg += `<rect class="sr-hover-zone" x="${(padL + idx * stepX).toFixed(1)}" y="${padT}" width="${stepX.toFixed(1)}" height="${plotH}" fill="transparent" data-tt="${escapeHtml(tt)}" />`;
      });

      const smoothD = buildSmoothPath(linePts);
      contentSvg += `<path d="${smoothD}" fill="none" stroke="#F97316" stroke-width="3" stroke-linecap="round" />`;
      for (const pt of linePts) {
        contentSvg += `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${pt.val > 0 ? 4.5 : 2.8}" fill="${pt.val > 0 ? "#F97316" : "#FED7AA"}" stroke="#FFFFFF" stroke-width="1.8" />`;
      }

      legendHtml = `
        <span class="sr-legend-item"><span class="sr-legend-swatch" style="background:linear-gradient(135deg,#0F766E,#14B8A6)"></span>Số cuộc gọi thực hiện</span>
        <span class="sr-legend-item"><span class="sr-legend-swatch" style="background:#F97316;border-radius:50%"></span>Khách quan tâm (Warm + Hot + Won)</span>
      `;
    } else if (mode === "revenue") {
      if (dom.srTrendSubtitle) {
        dom.srTrendSubtitle.textContent = "Cột ngọc lục bảo: Doanh thu hợp đồng ($) • Điểm xanh Cobalt: Số đơn Closed Won";
      }
      const maxRev = Math.max(500, ...buckets.map((b) => b.revenue));
      const maxWon = Math.max(2, ...buckets.map((b) => b.won));

      for (let g = 0; g <= 4; g++) {
        const y = baseY - (g / 4) * plotH;
        const val = Math.round((g / 4) * maxRev);
        const wonVal = Math.round((g / 4) * maxWon);
        gridSvg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#E6F0FA" stroke-dasharray="4 4" />`;
        gridSvg += `<text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11.2" font-weight="700" fill="#0F766E">$${val >= 1000 ? (val / 1000).toFixed(1) + "k" : val}</text>`;
        gridSvg += `<text x="${W - padR + 8}" y="${(y + 4).toFixed(1)}" text-anchor="start" font-size="11.2" font-weight="700" fill="#0F766E">${wonVal} đơn</text>`;
      }

      const barW = Math.max(6, Math.min(36, stepX * 0.56));
      const wonPts = [];

      buckets.forEach((b, idx) => {
        const cx = padL + idx * stepX + stepX / 2;
        const barH = (b.revenue / maxRev) * plotH;
        const barY = baseY - barH;

        if (b.revenue > 0) {
          contentSvg += `<rect x="${(cx - barW / 2).toFixed(1)}" y="${barY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(4, barH).toFixed(1)}" rx="6" fill="url(#srGradEmerald)" />`;
          if (buckets.length <= 14) {
            contentSvg += `<text x="${cx.toFixed(1)}" y="${Math.max(13, barY - 5).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="800" fill="#047857">${formatUSD(b.revenue)}</text>`;
          }
        } else {
          contentSvg += `<rect x="${(cx - barW / 2).toFixed(1)}" y="${(baseY - 2).toFixed(1)}" width="${barW.toFixed(1)}" height="2" rx="1" fill="#D9F3EC" />`;
        }

        const wy = baseY - (b.won / maxWon) * plotH;
        wonPts.push({ x: cx, y: wy, val: b.won });

        if (idx % labelStride === 0 || idx === buckets.length - 1) {
          gridSvg += `<text x="${cx.toFixed(1)}" y="${H - 11}" text-anchor="middle" font-size="11.2" font-weight="700" fill="#4D688B">${escapeHtml(b.shortLabel)}</text>`;
        }

        const tt = [
          `<div class='sr-tt-title'>${escapeHtml(b.fullLabel)}</div>`,
          `<div class='sr-tt-row'><span>💰 Doanh thu:</span><strong>${formatUSD(b.revenue)}</strong></div>`,
          `<div class='sr-tt-row'><span>🎉 Đơn chốt Won:</span><strong>${b.won} đơn</strong></div>`,
          `<div class='sr-tt-row'><span>📞 Tổng cuộc gọi:</span><strong>${b.calls}</strong></div>`
        ].join("");
        hoverZonesSvg += `<rect class="sr-hover-zone" x="${(padL + idx * stepX).toFixed(1)}" y="${padT}" width="${stepX.toFixed(1)}" height="${plotH}" fill="transparent" data-tt="${escapeHtml(tt)}" />`;
      });

      const smoothD = buildSmoothPath(wonPts);
      contentSvg += `<path d="${smoothD}" fill="none" stroke="#0F766E" stroke-width="2.8" stroke-linecap="round" />`;
      for (const pt of wonPts) {
        contentSvg += `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${pt.val > 0 ? 4.8 : 2.5}" fill="${pt.val > 0 ? "#0F766E" : "#BFDBFE"}" stroke="#FFFFFF" stroke-width="1.8" />`;
      }

      legendHtml = `
        <span class="sr-legend-item"><span class="sr-legend-swatch" style="background:linear-gradient(135deg,#10B981,#14B8A6)"></span>Doanh thu hợp đồng ($)</span>
        <span class="sr-legend-item"><span class="sr-legend-swatch" style="background:#0F766E;border-radius:50%"></span>Số đơn chốt (Won)</span>
      `;
    } else {
      // mode === "by_rep"
      if (dom.srTrendSubtitle) {
        dom.srTrendSubtitle.textContent = "So sánh số cuộc gọi thực hiện của từng Nhân viên Sale qua các mốc thời gian";
      }
      let maxRepCall = 4;
      for (const b of buckets) {
        for (const r of team) {
          if ((b.byRepCalls[r] || 0) > maxRepCall) maxRepCall = b.byRepCalls[r];
        }
      }

      for (let g = 0; g <= 4; g++) {
        const y = baseY - (g / 4) * plotH;
        const val = Math.round((g / 4) * maxRepCall);
        gridSvg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#E6F0FA" stroke-dasharray="4 4" />`;
        gridSvg += `<text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11.5" font-weight="700" fill="#6882A3">${val}</text>`;
      }

      const groupW = Math.min(44, stepX * 0.76);
      const subBarW = Math.max(3.5, groupW / Math.max(1, team.length) - 1.5);

      buckets.forEach((b, idx) => {
        const groupStart = padL + idx * stepX + (stepX - groupW) / 2;
        team.forEach((repName, rIdx) => {
          const val = b.byRepCalls[repName] || 0;
          const bh = (val / maxRepCall) * plotH;
          const bx = groupStart + rIdx * (subBarW + 1.5);
          const by = baseY - bh;
          const col = REP_COLORS[rIdx % REP_COLORS.length];
          if (val > 0) {
            contentSvg += `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${subBarW.toFixed(1)}" height="${Math.max(3, bh).toFixed(1)}" rx="3" fill="${col}" />`;
          } else {
            contentSvg += `<rect x="${bx.toFixed(1)}" y="${(baseY - 1.5).toFixed(1)}" width="${subBarW.toFixed(1)}" height="1.5" fill="#E2ECF7" />`;
          }
        });

        const cx = padL + idx * stepX + stepX / 2;
        if (idx % labelStride === 0 || idx === buckets.length - 1) {
          gridSvg += `<text x="${cx.toFixed(1)}" y="${H - 11}" text-anchor="middle" font-size="11.2" font-weight="700" fill="#4D688B">${escapeHtml(b.shortLabel)}</text>`;
        }

        const repLines = team.map((repName, rIdx) => {
          const c = b.byRepCalls[repName] || 0;
          const rev = b.byRepRevenue[repName] || 0;
          const dot = `<span style='display:inline-block;width:8px;height:8px;border-radius:50%;background:${REP_COLORS[rIdx % REP_COLORS.length]};margin-right:5px'></span>`;
          return `<div class='sr-tt-row'><span>${dot}${escapeHtml(repName)}:</span><strong>${c} gọi${rev > 0 ? " • " + formatUSD(rev) : ""}</strong></div>`;
        }).join("");

        const tt = `<div class='sr-tt-title'>${escapeHtml(b.fullLabel)}</div>` + repLines;
        hoverZonesSvg += `<rect class="sr-hover-zone" x="${(padL + idx * stepX).toFixed(1)}" y="${padT}" width="${stepX.toFixed(1)}" height="${plotH}" fill="transparent" data-tt="${escapeHtml(tt)}" />`;
      });

      legendHtml = team.map((repName, rIdx) => `
        <span class="sr-legend-item">
          <span class="sr-legend-swatch" style="background:${REP_COLORS[rIdx % REP_COLORS.length]}"></span>
          ${escapeHtml(repName)}
        </span>
      `).join("");
    }

    wrap.innerHTML = `
      <svg class="sr-svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Biểu đồ xu hướng theo thời gian">
        <defs>
          <linearGradient id="srGradBlueAqua" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0B2A24" />
            <stop offset="100%" stop-color="#14B8A6" />
          </linearGradient>
          <linearGradient id="srGradEmerald" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#10B981" />
            <stop offset="100%" stop-color="#14B8A6" />
          </linearGradient>
        </defs>
        ${gridSvg}
        ${contentSvg}
        ${hoverZonesSvg}
      </svg>
      <div class="sr-chart-legend">${legendHtml}</div>
    `;
  }

  // ==================== CHART 2: SO SÁNH HIỆU SUẤT TỪNG NHÂN VIÊN SALE ====================
  function renderRepComparisonChart(cur) {
    const wrap = dom.srRepCompareChartWrap;
    if (!wrap) return;
    const rows = cur.repRows || [];
    if (rows.length === 0) {
      wrap.innerHTML = `<div class="sr-empty-box">Chưa có dữ liệu hoạt động của nhân viên Sale trong kỳ này.</div>`;
      return;
    }

    const metric = rptState.repMetric;
    const maxCalls = Math.max(1, ...rows.map((r) => r.callsInPeriod));
    const maxHotWarm = Math.max(1, ...rows.map((r) => r.hotCount + r.warmCount));
    const maxWon = Math.max(1, ...rows.map((r) => r.wonCount));
    const maxRev = Math.max(1, ...rows.map((r) => r.revenue));
    const dailyGoal = Math.max(10, Number(hooks.getDailyGoal()) || 100);
    const periodCallTarget = dailyGoal * Math.max(1, cur.daysInSpan);

    const cardsHtml = rows.slice(0, 6).map((r, idx) => {
      const col = REP_COLORS[idx % REP_COLORS.length];
      const initial = (r.rep || "S").charAt(0).toUpperCase();
      const hotWarm = r.hotCount + r.warmCount;

      if (metric === "revenue") {
        const revPct = Math.round((r.revenue / maxRev) * 100);
        const sharePct = cur.totalRevenue > 0 ? Math.round((r.revenue / cur.totalRevenue) * 100) : 0;
        return `
          <div class="sr-rep-card-row">
            <div class="sr-rep-row-head">
              <span class="sr-rep-identity">
                <span class="sr-rep-avatar" style="background:${col}">${escapeHtml(initial)}</span>
                ${escapeHtml(r.rep)}
              </span>
              <span class="sr-rep-badges">
                <span class="sr-badge-mini" style="background:#DCFCE7;color:#15803D">${formatUSD(r.revenue)} (${sharePct}%)</span>
                <span class="sr-badge-mini">🎉 ${r.wonCount} đơn • Chốt ${r.winRate.toFixed(1)}%</span>
              </span>
            </div>
            <div class="sr-mbar-line">
              <span>Doanh thu</span>
              <div class="sr-mbar-track">
                <div class="sr-mbar-fill" style="width:${Math.max(4, revPct)}%;background:linear-gradient(90deg,#10B981,#14B8A6)"></div>
              </div>
              <span class="sr-mbar-val">${formatUSD(r.revenue)}</span>
            </div>
          </div>
        `;
      }

      if (metric === "goal") {
        const goalPct = Math.min(100, Math.round((r.callsInPeriod / periodCallTarget) * 100));
        const rawGoalPct = Math.round((r.callsInPeriod / periodCallTarget) * 100);
        return `
          <div class="sr-rep-card-row">
            <div class="sr-rep-row-head">
              <span class="sr-rep-identity">
                <span class="sr-rep-avatar" style="background:${col}">${escapeHtml(initial)}</span>
                ${escapeHtml(r.rep)}
              </span>
              <span class="sr-rep-badges">
                <span class="sr-badge-mini">TB ${r.avgCallsPerDay} gọi/ngày</span>
                <span class="sr-badge-mini" style="background:${rawGoalPct >= 80 ? "#DCFCE7" : "#FEF3C7"};color:${rawGoalPct >= 80 ? "#15803D" : "#B45309"}">Đạt ${rawGoalPct}% KPI</span>
              </span>
            </div>
            <div class="sr-mbar-line">
              <span>Tiến độ KPI</span>
              <div class="sr-mbar-track">
                <div class="sr-mbar-fill" style="width:${Math.max(3, goalPct)}%;background:linear-gradient(90deg,${col},#14B8A6)"></div>
              </div>
              <span class="sr-mbar-val">${r.callsInPeriod}/${periodCallTarget}</span>
            </div>
          </div>
        `;
      }

      // Default: "overview"
      const cPct = Math.round((r.callsInPeriod / maxCalls) * 100);
      const hwPct = Math.round((hotWarm / maxHotWarm) * 100);
      const wPct = Math.round((r.wonCount / maxWon) * 100);

      return `
        <div class="sr-rep-card-row">
          <div class="sr-rep-row-head">
            <span class="sr-rep-identity">
              <span class="sr-rep-avatar" style="background:${col}">${escapeHtml(initial)}</span>
              ${escapeHtml(r.rep)}
            </span>
            <span class="sr-rep-badges">
              <span class="sr-badge-mini">${formatUSD(r.revenue)}</span>
              <span class="sr-badge-mini">Tỷ lệ chốt ${r.winRate.toFixed(1)}%</span>
            </span>
          </div>
          <div class="sr-multibar-group">
            <div class="sr-mbar-line">
              <span>📞 Cuộc gọi</span>
              <div class="sr-mbar-track"><div class="sr-mbar-fill" style="width:${r.callsInPeriod > 0 ? Math.max(5, cPct) : 0}%;background:linear-gradient(90deg,#0F766E,#0B2A24)"></div></div>
              <span class="sr-mbar-val">${r.callsInPeriod}</span>
            </div>
            <div class="sr-mbar-line">
              <span>🔥 Hot + Warm</span>
              <div class="sr-mbar-track"><div class="sr-mbar-fill" style="width:${hotWarm > 0 ? Math.max(5, hwPct) : 0}%;background:linear-gradient(90deg,#F97316,#EC4899)"></div></div>
              <span class="sr-mbar-val">${hotWarm}</span>
            </div>
            <div class="sr-mbar-line">
              <span>🎉 Đơn Won</span>
              <div class="sr-mbar-track"><div class="sr-mbar-fill" style="width:${r.wonCount > 0 ? Math.max(5, wPct) : 0}%;background:linear-gradient(90deg,#10B981,#14B8A6)"></div></div>
              <span class="sr-mbar-val">${r.wonCount}</span>
            </div>
          </div>
        </div>
      `;
    }).join("");

    wrap.innerHTML = `<div class="sr-rep-bars-wrap">${cardsHtml}</div>`;
  }

  // ==================== CHART 3: PHỄU CHUYỂN ĐỔI PIPELINE ====================
  function renderFunnelChart(cur) {
    const wrap = dom.srFunnelChartWrap;
    if (!wrap) return;

    const base = Math.max(1, cur.uniqueContactedCount);
    const steps = [
      {
        stage: "callback",
        title: "1. Khách đã gọi / Tương tác",
        count: cur.uniqueContactedCount,
        pct: 100,
        grad: "linear-gradient(90deg, #0F766E, #0B2A24)"
      },
      {
        stage: "low",
        title: "2. Đã kết nối gặp tiệm",
        count: cur.connectedCount,
        pct: Math.round((cur.connectedCount / base) * 100),
        grad: "linear-gradient(90deg, #0B2A24, #14B8A6)"
      },
      {
        stage: "warm",
        title: "3. Có quan tâm (Warm + Hot + Won)",
        count: cur.interestedCount,
        pct: Math.round((cur.interestedCount / base) * 100),
        grad: "linear-gradient(90deg, #EC4899, #F97316)"
      },
      {
        stage: "hot",
        title: "4. Đàm phán Nóng (Hot + Won)",
        count: cur.hotPlusWonCount,
        pct: Math.round((cur.hotPlusWonCount / base) * 100),
        grad: "linear-gradient(90deg, #F97316, #F59E0B)"
      },
      {
        stage: "won",
        title: "5. Chốt Thành Công (Closed Won 🎉)",
        count: cur.wonCount,
        pct: Number(((cur.wonCount / base) * 100).toFixed(1)),
        grad: "linear-gradient(90deg, #10B981, #059669)"
      }
    ];

    wrap.innerHTML = `
      <div class="sr-funnel-list">
        ${steps.map((s) => `
          <div class="sr-funnel-step" data-jump-stage="${s.stage}" title="Bấm để mở trang ${escapeHtml(s.title)}">
            <div class="sr-funnel-top">
              <span>${escapeHtml(s.title)}</span>
              <span class="sr-funnel-meta">
                <strong>${s.count.toLocaleString("vi-VN")} khách</strong>
                <span class="sr-funnel-pct">${cur.uniqueContactedCount > 0 ? s.pct : 0}%</span>
              </span>
            </div>
            <div class="sr-funnel-track">
              <div class="sr-funnel-fill" style="width:${cur.uniqueContactedCount > 0 ? Math.max(s.count > 0 ? 6 : 0, Math.min(100, s.pct)) : 0}%;background:${s.grad}"></div>
            </div>
          </div>
        `).join("")}
      </div>
    `;
  }

  // ==================== CHART 4: DONUT TRẠNG THÁI & THẺ GHI CHÚ NHANH ====================
  function renderDonutAndTagsChart(cur) {
    const wrap = dom.srDonutAndTagsWrap;
    if (!wrap) return;

    const order = ["won", "hot", "warm", "callback", "low", "lost"];
    const items = order.map((k) => ({
      key: k,
      label: STAGE_META[k].short,
      full: STAGE_META[k].label,
      color: STAGE_META[k].color,
      value: cur.stageCounts[k] || 0
    }));
    const total = items.reduce((s, it) => s + it.value, 0);

    const R = 54;
    const C = 2 * Math.PI * R;
    let offset = 0;
    let circlesSvg = "";

    if (total === 0) {
      circlesSvg = `<circle cx="75" cy="75" r="${R}" fill="none" stroke="#E5EFFA" stroke-width="20" />`;
    } else {
      for (const it of items) {
        if (it.value <= 0) continue;
        const frac = it.value / total;
        const len = frac * C;
        const pct = ((frac) * 100).toFixed(1);
        const tt = `<div class='sr-tt-title'>${escapeHtml(it.full)}</div><div class='sr-tt-row'><span>Số lượng:</span><strong>${it.value} khách (${pct}%)</strong></div>`;
        circlesSvg += `
          <circle
            class="sr-hover-zone"
            cx="75" cy="75" r="${R}"
            fill="none"
            stroke="${it.color}"
            stroke-width="20"
            stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}"
            stroke-dashoffset="${(-offset).toFixed(2)}"
            transform="rotate(-90 75 75)"
            data-tt="${escapeHtml(tt)}"
          />
        `;
        offset += len;
      }
    }

    const legendRows = items.map((it) => {
      const pct = total > 0 ? Math.round((it.value / total) * 100) : 0;
      return `
        <div class="sr-dleg-row">
          <span class="sr-dleg-left">
            <span class="sr-dleg-dot" style="background:${it.color}"></span>
            <span>${escapeHtml(it.full)}</span>
          </span>
          <strong>${it.value} <small style="color:#6983A4">(${pct}%)</small></strong>
        </div>
      `;
    }).join("");

    const maxTagCnt = Math.max(1, ...(cur.topTags || []).map((t) => t.count));
    const tagsHtml = (cur.topTags && cur.topTags.length > 0)
      ? cur.topTags.slice(0, 4).map((t) => `
          <div class="sr-tag-bar-row">
            <span class="sr-tag-name" title="${escapeHtml(t.tag)}">🏷️ ${escapeHtml(t.tag)}</span>
            <div class="sr-tag-track">
              <div class="sr-tag-fill" style="width:${Math.max(8, Math.round((t.count / maxTagCnt) * 100))}%"></div>
            </div>
            <span class="sr-tag-cnt">${t.count}</span>
          </div>
        `).join("")
      : `<div style="font-size:13px;color:#6D86A6;">Chưa có thẻ ghi chú nhanh trong kỳ này.</div>`;

    wrap.innerHTML = `
      <div class="sr-donut-layout">
        <div class="sr-donut-top">
          <svg width="150" height="150" viewBox="0 0 150 150" role="img" aria-label="Biểu đồ tròn cơ cấu trạng thái">
            ${circlesSvg}
            <text x="75" y="71" text-anchor="middle" font-size="22" font-weight="900" fill="#0F2557">${total}</text>
            <text x="75" y="89" text-anchor="middle" font-size="11" font-weight="800" fill="#5F799A">Khách xử lý</text>
          </svg>
          <div class="sr-donut-legend">${legendRows}</div>
        </div>
        <div class="sr-tags-mini-box">
          <div class="sr-tags-mini-title">🏷️ Top Phản Hồi Thực Tế Khi Gọi</div>
          ${tagsHtml}
        </div>
      </div>
    `;
  }

  // ==================== CHART 5: KHUNG GIỜ VÀNG & TOP BANG MỸ ====================
  function renderHourlyAndStateChart(cur) {
    const wrap = dom.srHourlyAndStateWrap;
    if (!wrap) return;

    if (rptState.geoHourMode === "state") {
      const states = cur.topStates || [];
      if (states.length === 0) {
        wrap.innerHTML = `<div class="sr-empty-box">Chưa có dữ liệu theo tiểu bang trong kỳ đã chọn.</div>`;
        return;
      }
      const maxTouch = Math.max(1, ...states.map((s) => s.touched));
      wrap.innerHTML = `
        <div class="sr-funnel-list">
          ${states.slice(0, 5).map((s) => `
            <div class="sr-funnel-step" style="cursor:default">
              <div class="sr-funnel-top">
                <span>🇺🇸 <strong>${escapeHtml(s.code)}</strong> • ${escapeHtml(s.name)}</span>
                <span class="sr-funnel-meta">
                  <span>${s.touched} gọi</span>
                  <span class="sr-funnel-pct">🔥 ${s.interested} • ${formatUSD(s.revenue)}</span>
                </span>
              </div>
              <div class="sr-funnel-track">
                <div class="sr-funnel-fill" style="width:${Math.max(8, Math.round((s.touched / maxTouch) * 100))}%;background:linear-gradient(90deg,#0F766E,#14B8A6)"></div>
              </div>
            </div>
          `).join("")}
        </div>
      `;
      return;
    }

    // Mode: "hour" (0h..23h)
    const hrs = cur.hourlyBuckets || [];
    const maxCalls = Math.max(2, ...hrs.map((h) => h.calls));
    let bestHour = null;
    for (const h of hrs) {
      if (h.calls > 0 && (!bestHour || h.interested > bestHour.interested || (h.interested === bestHour.interested && h.calls > bestHour.calls))) {
        bestHour = h;
      }
    }

    const W = 420;
    const H = 205;
    const padL = 28;
    const padR = 10;
    const padT = 16;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const baseY = padT + plotH;
    const stepX = plotW / 24;
    const barW = Math.max(6, stepX * 0.66);

    let svgParts = "";
    for (let g = 0; g <= 3; g++) {
      const y = baseY - (g / 3) * plotH;
      const val = Math.round((g / 3) * maxCalls);
      svgParts += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#EBF3FC" />`;
      svgParts += `<text x="${padL - 5}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="10.2" font-weight="700" fill="#6E88A8">${val}</text>`;
    }

    hrs.forEach((h, idx) => {
      const cx = padL + idx * stepX + stepX / 2;
      const bh = (h.calls / maxCalls) * plotH;
      const by = baseY - bh;
      const isPeak = bestHour && bestHour.hour === h.hour;
      const fill = isPeak ? "#F97316" : (h.interested > 0 ? "#14B8A6" : "#0B2A24");

      if (h.calls > 0) {
        svgParts += `<rect x="${(cx - barW / 2).toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(3, bh).toFixed(1)}" rx="3" fill="${fill}" />`;
      } else {
        svgParts += `<rect x="${(cx - barW / 2).toFixed(1)}" y="${(baseY - 1.5).toFixed(1)}" width="${barW.toFixed(1)}" height="1.5" fill="#E3EEF9" />`;
      }

      if (idx % 3 === 0) {
        svgParts += `<text x="${cx.toFixed(1)}" y="${H - 9}" text-anchor="middle" font-size="10" font-weight="700" fill="#546E90">${h.label}</text>`;
      }

      const tt = [
        `<div class='sr-tt-title'>Khung giờ ${pad2(h.hour)}:00 – ${pad2(h.hour)}:59</div>`,
        `<div class='sr-tt-row'><span>📞 Cuộc gọi:</span><strong>${h.calls}</strong></div>`,
        `<div class='sr-tt-row'><span>🔥 Khách quan tâm:</span><strong>${h.interested}</strong></div>`,
        `<div class='sr-tt-row'><span>🎉 Đơn chốt Won:</span><strong>${h.won}</strong></div>`
      ].join("");
      svgParts += `<rect class="sr-hover-zone" x="${(padL + idx * stepX).toFixed(1)}" y="${padT}" width="${stepX.toFixed(1)}" height="${plotH}" fill="transparent" data-tt="${escapeHtml(tt)}" />`;
    });

    const peakBanner = bestHour
      ? `<div style="margin-top:8px;padding:7px 11px;border-radius:11px;background:#FFF7ED;border:1px solid #FED7AA;font-size:13px;font-weight:700;color:#9A3412;">
           🌟 Khung giờ hiệu quả nhất: <strong>${pad2(bestHour.hour)}:00 – ${pad2(bestHour.hour)}:59</strong> (${bestHour.calls} gọi • ${bestHour.interested} khách quan tâm)
         </div>`
      : `<div style="margin-top:8px;font-size:13px;color:#6882A3;text-align:center;">Ghi chú cuộc gọi để hệ thống tự động thống kê giờ vàng bắt máy cao nhất.</div>`;

    wrap.innerHTML = `
      <svg class="sr-svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Biểu đồ cuộc gọi theo khung giờ">
        ${svgParts}
      </svg>
      ${peakBanner}
    `;
  }

  // ==================== BẢNG ĐIỂM CHI TIẾT & DANH SÁCH ĐƠN HÀNG ====================
  function renderTables(cur) {
    if (dom.srRepScorecardBody && dom.srRepScorecardFoot) {
      if (cur.repRows.length === 0) {
        dom.srRepScorecardBody.innerHTML = `<tr><td colspan="12" class="sr-empty-box">Chưa có dữ liệu nhân viên Sale trong khoảng thời gian này.</td></tr>`;
        dom.srRepScorecardFoot.innerHTML = "";
      } else {
        dom.srRepScorecardBody.innerHTML = cur.repRows.map((r, idx) => {
          const col = REP_COLORS[idx % REP_COLORS.length];
          const canJump = r.rep !== "Chưa gán";
          return `
            <tr>
              <td>
                <span style="display:inline-flex;align-items:center;gap:8px;font-weight:900;">
                  <span class="sr-rep-avatar" style="background:${col};width:25px;height:25px;font-size:12.5px;">${escapeHtml(r.rep.charAt(0).toUpperCase())}</span>
                  ${escapeHtml(r.rep)}
                </span>
              </td>
              <td class="num">${r.assignedTotal.toLocaleString("vi-VN")}</td>
              <td class="num"><strong>${r.callsInPeriod.toLocaleString("vi-VN")}</strong></td>
              <td class="num">${r.uniqueCalled.toLocaleString("vi-VN")}</td>
              <td class="num">${r.avgCallsPerDay}</td>
              <td class="num">${r.callbackCount}</td>
              <td class="num">${r.warmCount}</td>
              <td class="num" style="color:#EA580C;font-weight:800;">${r.hotCount}</td>
              <td class="num" style="color:#059669;font-weight:900;">${r.wonCount}</td>
              <td class="num" style="color:#047857;font-weight:900;">${formatUSD(r.revenue)}</td>
              <td class="num"><strong>${r.winRate.toFixed(1)}%</strong></td>
              <td>
                ${canJump
                  ? `<button type="button" class="btn btn-soft-blue btn-xs" data-sr-open-rep="${escapeHtml(r.rep)}">Xem khách →</button>`
                  : `<span style="color:#94A3B8;font-size:13px;">—</span>`}
              </td>
            </tr>
          `;
        }).join("");

        dom.srRepScorecardFoot.innerHTML = `
          <tr>
            <td>TỔNG CỘNG TOÀN ĐỘI</td>
            <td class="num">${cur.repRows.reduce((s, r) => s + r.assignedTotal, 0).toLocaleString("vi-VN")}</td>
            <td class="num">${cur.totalCalls.toLocaleString("vi-VN")}</td>
            <td class="num">${cur.uniqueContactedCount.toLocaleString("vi-VN")}</td>
            <td class="num">${(cur.totalCalls / Math.max(1, cur.daysInSpan)).toFixed(1)}</td>
            <td class="num">${cur.stageCounts.callback}</td>
            <td class="num">${cur.stageCounts.warm}</td>
            <td class="num">${cur.stageCounts.hot}</td>
            <td class="num">${cur.wonCount}</td>
            <td class="num">${formatUSD(cur.totalRevenue)}</td>
            <td class="num">${cur.winRate.toFixed(1)}%</td>
            <td></td>
          </tr>
        `;
      }
    }

    if (dom.srDealsListBody) {
      let deals = cur.highlightDeals || [];
      if (rptState.dealFilter === "won") deals = deals.filter((d) => d.status === "won");
      else if (rptState.dealFilter === "hot") deals = deals.filter((d) => d.status === "hot");
      else if (rptState.dealFilter === "warm") deals = deals.filter((d) => d.status === "warm");

      if (deals.length === 0) {
        dom.srDealsListBody.innerHTML = `<tr><td colspan="8" class="sr-empty-box">Không có khách hàng nào thuộc nhóm này trong khoảng thời gian đã chọn.</td></tr>`;
      } else {
        dom.srDealsListBody.innerHTML = deals.slice(0, 60).map((d) => {
          const l = d.lead;
          const stInfo = STAGE_META[d.status] || STAGE_META.raw;
          const latestNote = (Array.isArray(l.callLogs) && l.callLogs[0] && l.callLogs[0].note) ? l.callLogs[0].note : "";
          const summaryText = d.status === "won" && l.dealPackage
            ? `📦 ${l.dealPackage}${latestNote ? " — " + latestNote : ""}`
            : (latestNote || "—");
          return `
            <tr>
              <td style="white-space:nowrap;font-weight:700;color:#486385;">${formatVNDateTime(d.ts)}</td>
              <td>
                <strong style="display:block;color:#0F2557;">${escapeHtml(l.salonName || "Chưa nhập tên tiệm")}</strong>
                <small style="color:#5E7899;">${escapeHtml(l.ownerName || "Chưa rõ tên chủ")}</small>
              </td>
              <td>
                <strong style="font-variant-numeric:tabular-nums;">${escapeHtml(l._formattedPhone || l.phone)}</strong>
                <small style="display:block;color:#6680A0;">${escapeHtml(l.stateCode || l.region || "US")}</small>
              </td>
              <td><span class="sr-badge-mini">${escapeHtml(d.rep)}</span></td>
              <td>
                <span style="display:inline-block;padding:3px 10px;border-radius:999px;font-size:12.6px;font-weight:800;background:${stInfo.color}1C;color:${stInfo.color};">
                  ${escapeHtml(stInfo.label)}
                </span>
              </td>
              <td style="max-width:310px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(summaryText)}">
                ${escapeHtml(summaryText)}
              </td>
              <td class="num" style="font-weight:900;color:${d.value > 0 ? "#047857" : "#94A3B8"};">
                ${d.value > 0 ? formatUSD(d.value) : "—"}
              </td>
              <td>
                <button type="button" class="btn btn-soft-aqua btn-xs" data-sr-open-lead="${escapeHtml(l.id)}">Mở hồ sơ →</button>
              </td>
            </tr>
          `;
        }).join("");
      }
    }
  }

  // ==================== TỔNG HỢP & CẬP NHẬT TOÀN BỘ GIAO DIỆN BÁO CÁO ====================
  function populateRepFilterDropdown() {
    if (!dom.srRepFilterSelect) return;
    const prev = rptState.repFilter || "ALL";
    const team = hooks.getSalesTeam() || ["Leon", "Sully"];
    const opts = [`<option value="ALL">👩‍💼 Tất cả Sale (${team.length})</option>`];
    for (const r of team) {
      opts.push(`<option value="${escapeHtml(r)}">👤 ${escapeHtml(r)}</option>`);
    }
    opts.push(`<option value="__UNASSIGNED__">⚪ Chưa gán Sale</option>`);
    dom.srRepFilterSelect.innerHTML = opts.join("");
    if ([...dom.srRepFilterSelect.options].some((o) => o.value === prev)) {
      dom.srRepFilterSelect.value = prev;
    } else {
      rptState.repFilter = "ALL";
      dom.srRepFilterSelect.value = "ALL";
    }
  }

  function renderAll() {
    if (!rptState.dateFrom || !rptState.dateTo) {
      const p = computePresetDates(rptState.preset);
      rptState.dateFrom = p.from;
      rptState.dateTo = p.to;
      rptState.granularity = p.defaultGranularity;
    }

    let startMs = parseStartOfDay(rptState.dateFrom);
    let endMs = parseEndOfDay(rptState.dateTo);
    if (startMs > endMs) {
      const tmp = rptState.dateFrom;
      rptState.dateFrom = rptState.dateTo;
      rptState.dateTo = tmp;
      startMs = parseStartOfDay(rptState.dateFrom);
      endMs = parseEndOfDay(rptState.dateTo);
    }

    if (dom.srDateFrom) dom.srDateFrom.value = rptState.dateFrom;
    if (dom.srDateTo) dom.srDateTo.value = rptState.dateTo;
    if (dom.srGranularitySelect) dom.srGranularitySelect.value = rptState.granularity;
    if (dom.srIncludeDemoChk) dom.srIncludeDemoChk.checked = rptState.includeDemo;

    if (dom.srPresetGroup) {
      dom.srPresetGroup.querySelectorAll(".sr-preset-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.srPreset === rptState.preset);
      });
    }

    const pLabel = PRESET_LABELS[rptState.preset] || "Tùy chỉnh";
    const rangeText = rptState.dateFrom === rptState.dateTo
      ? formatVNDate(rptState.dateFrom)
      : `${formatVNDate(rptState.dateFrom)} → ${formatVNDate(rptState.dateTo)}`;
    if (dom.srActiveRangeBadge) {
      dom.srActiveRangeBadge.textContent = `📅 ${pLabel} • ${rangeText}`;
    }

    const cur = analyzePeriod(startMs, endMs, {
      includeDemo: rptState.includeDemo,
      repFilter: rptState.repFilter,
      granularity: rptState.granularity
    });
    rptState.lastReport = cur;

    // Tính kỳ liền trước có cùng độ dài để so sánh % tăng/giảm
    const spanMs = Math.max(86400000, endMs - startMs + 1);
    const prev = analyzePeriod(startMs - spanMs, startMs - 1, {
      includeDemo: rptState.includeDemo,
      repFilter: rptState.repFilter,
      granularity: rptState.granularity
    });
    const isAllTime = rptState.preset === "all";

    // Cập nhật 6 thẻ KPI
    if (dom.srKpiCalls) dom.srKpiCalls.textContent = cur.totalCalls.toLocaleString("vi-VN");
    if (dom.srKpiCallsSub) {
      const avgDay = (cur.totalCalls / Math.max(1, cur.daysInSpan)).toFixed(1);
      dom.srKpiCallsSub.textContent = `${cur.uniqueContactedCount.toLocaleString("vi-VN")} khách đã gọi • TB ${avgDay} cuộc/ngày`;
    }
    renderDeltaPill(dom.srKpiCallsDelta, cur.totalCalls, prev.totalCalls, isAllTime, false);

    if (dom.srKpiInterested) dom.srKpiInterested.textContent = cur.interestedCount.toLocaleString("vi-VN");
    if (dom.srKpiInterestedSub) {
      dom.srKpiInterestedSub.textContent = `${cur.stageCounts.warm} Warm • ${cur.stageCounts.hot} Hot • ${cur.wonCount} Won`;
    }
    renderDeltaPill(dom.srKpiInterestedDelta, cur.interestedCount, prev.interestedCount, isAllTime, false);

    if (dom.srKpiWon) dom.srKpiWon.textContent = cur.wonCount.toLocaleString("vi-VN");
    if (dom.srKpiWonSub) {
      dom.srKpiWonSub.textContent = cur.wonCount > 0
        ? `Chốt thành công trong ${cur.daysInSpan} ngày`
        : "Chưa phát sinh đơn chốt trong kỳ";
    }
    renderDeltaPill(dom.srKpiWonDelta, cur.wonCount, prev.wonCount, isAllTime, false);

    if (dom.srKpiRevenue) dom.srKpiRevenue.textContent = formatUSD(cur.totalRevenue);
    if (dom.srKpiRevenueSub) {
      dom.srKpiRevenueSub.textContent = cur.daysInSpan > 1
        ? `TB ${formatUSD(Math.round(cur.totalRevenue / cur.daysInSpan))} / ngày`
        : "Tổng giá trị hợp đồng trong ngày";
    }
    renderDeltaPill(dom.srKpiRevenueDelta, cur.totalRevenue, prev.totalRevenue, isAllTime, true);

    if (dom.srKpiAov) dom.srKpiAov.textContent = formatUSD(cur.avgDeal);
    if (dom.srKpiMaxDealBadge) dom.srKpiMaxDealBadge.textContent = `Cao nhất: ${formatUSD(cur.maxDeal)}`;
    if (dom.srKpiAovSub) dom.srKpiAovSub.textContent = `${cur.wonCount} hợp đồng đã ký`;

    if (dom.srKpiWinRate) dom.srKpiWinRate.textContent = `${cur.winRate.toFixed(1)}%`;
    if (dom.srKpiInterestRateBadge) dom.srKpiInterestRateBadge.textContent = `Quan tâm: ${cur.interestRate.toFixed(1)}%`;
    if (dom.srKpiWinRateSub) dom.srKpiWinRateSub.textContent = `${cur.wonCount} chốt / ${cur.uniqueContactedCount} khách đã gọi`;

    // Vẽ 5 biểu đồ & 2 bảng chi tiết
    renderTrendChart(cur);
    renderRepComparisonChart(cur);
    renderFunnelChart(cur);
    renderDonutAndTagsChart(cur);
    renderHourlyAndStateChart(cur);
    renderTables(cur);
  }

  // ==================== XUẤT BÁO CÁO RA FILE EXCEL (.XLSX) ====================
  async function exportReportToExcel() {
    const cur = rptState.lastReport;
    if (!cur) return;

    if (!window.XLSX && window.SimpleCRMLazyLoader) {
      if (typeof hooks.toast === "function") hooks.toast("⏳ Đang nạp thư viện xuất Excel...");
      await window.SimpleCRMLazyLoader.ensureXlsxLoaded();
    }
    if (!window.XLSX) {
      if (typeof hooks.toast === "function") hooks.toast("⚠️ Thư viện Excel chưa sẵn sàng.");
      return;
    }

    const wb = window.XLSX.utils.book_new();

    const sheetRepData = cur.repRows.map((r) => ({
      "Nhân viên Sale": r.rep,
      "Tổng khách phụ trách": r.assignedTotal,
      "Số cuộc gọi (Trong kỳ)": r.callsInPeriod,
      "Khách đã gọi": r.uniqueCalled,
      "TB Gọi / Ngày": Number(r.avgCallsPerDay),
      "Gọi lại (Callback)": r.callbackCount,
      "Warm Leads": r.warmCount,
      "Hot Leads": r.hotCount,
      "Đơn Chốt (Won)": r.wonCount,
      "Doanh Thu (USD)": r.revenue,
      "Tỷ Lệ Chốt (%)": Number(r.winRate.toFixed(2))
    }));
    const ws1 = window.XLSX.utils.json_to_sheet(sheetRepData);
    window.XLSX.utils.book_append_sheet(wb, ws1, "HieuSuat_Sale");

    const sheetTrendData = cur.buckets.map((b) => ({
      "Mốc thời gian": b.fullLabel,
      "Tổng cuộc gọi": b.calls,
      "Khách đã gọi": b.uniqueCount || 0,
      "Khách quan tâm (Warm+Hot+Won)": b.interested,
      "Đơn Chốt (Won)": b.won,
      "Doanh Thu (USD)": b.revenue
    }));
    const ws2 = window.XLSX.utils.json_to_sheet(sheetTrendData);
    window.XLSX.utils.book_append_sheet(wb, ws2, "XuHuong_ThoiGian");

    const sheetDealsData = cur.highlightDeals.map((d) => ({
      "Thời gian": formatVNDateTime(d.ts),
      "Tên tiệm Nail": d.lead.salonName || "",
      "Chủ tiệm": d.lead.ownerName || "",
      "Số điện thoại": d.lead._formattedPhone || d.lead.phone || "",
      "Tiểu bang / Khu vực": d.lead.region || d.lead.stateCode || "",
      "Sale phụ trách": d.rep,
      "Trạng thái": (STAGE_META[d.status] && STAGE_META[d.status].short) || d.status,
      "Gói dịch vụ": d.lead.dealPackage || "",
      "Giá trị HĐ (USD)": d.value
    }));
    const ws3 = window.XLSX.utils.json_to_sheet(sheetDealsData);
    window.XLSX.utils.book_append_sheet(wb, ws3, "DonChot_Va_KhachNong");

    const fname = `SimpleCRM-BaoCaoSale-${rptState.dateFrom}_den_${rptState.dateTo}.xlsx`;
    window.XLSX.writeFile(wb, fname);
    if (typeof hooks.toast === "function") {
      hooks.toast(`📥 Đã xuất file báo cáo Excel: ${fname}`);
    }
  }

  // ==================== TOOLTIP & SỰ KIỆN TƯƠNG TÁC ====================
  function showTooltip(html, clientX, clientY) {
    const tt = dom.srChartTooltip;
    if (!tt || !html) return;
    tt.innerHTML = html;
    tt.hidden = false;
    const rect = tt.getBoundingClientRect();
    let left = clientX + 14;
    let top = clientY - rect.height - 10;
    if (left + rect.width > window.innerWidth - 12) {
      left = clientX - rect.width - 14;
    }
    if (top < 10) {
      top = clientY + 16;
    }
    tt.style.left = `${Math.max(8, left)}px`;
    tt.style.top = `${Math.max(8, top)}px`;
  }

  function hideTooltip() {
    if (dom.srChartTooltip) dom.srChartTooltip.hidden = true;
  }

  function shiftDateWindow(direction) {
    if (!rptState.dateFrom || !rptState.dateTo) return;
    const s = parseStartOfDay(rptState.dateFrom);
    const e = parseStartOfDay(rptState.dateTo);
    const days = Math.max(1, Math.round((e - s) / 86400000) + 1);
    const d1 = new Date(s);
    d1.setDate(d1.getDate() + direction * days);
    const d2 = new Date(e);
    d2.setDate(d2.getDate() + direction * days);
    rptState.preset = "custom";
    rptState.dateFrom = toYMD(d1);
    rptState.dateTo = toYMD(d2);
    renderAll();
  }

  function cacheDom() {
    const ids = [
      "salesReportModalBackdrop", "srActiveRangeBadge", "btnExportSalesReportXlsx",
      "btnRefreshSalesReport", "btnCloseSalesReportModal", "srPresetGroup",
      "btnSrPrevPeriod", "btnSrNextPeriod", "srDateFrom", "srDateTo",
      "srGranularitySelect", "srRepFilterSelect", "srIncludeDemoChk",
      "salesReportBody", "srKpiCalls", "srKpiCallsSub", "srKpiCallsDelta",
      "srKpiInterested", "srKpiInterestedSub", "srKpiInterestedDelta",
      "srKpiWon", "srKpiWonSub", "srKpiWonDelta",
      "srKpiRevenue", "srKpiRevenueSub", "srKpiRevenueDelta",
      "srKpiAov", "srKpiAovSub", "srKpiMaxDealBadge",
      "srKpiWinRate", "srKpiWinRateSub", "srKpiInterestRateBadge",
      "srTrendSubtitle", "srTrendModeTabs", "srTrendChartWrap",
      "srRepMetricTabs", "srRepCompareChartWrap",
      "srFunnelChartWrap", "srDonutAndTagsWrap",
      "srGeoHourTabs", "srHourlyAndStateWrap",
      "srRepScorecardBody", "srRepScorecardFoot",
      "srDealListTabs", "srDealsListBody", "srChartTooltip"
    ];
    for (const id of ids) {
      dom[id] = document.getElementById(id);
    }
  }

  function bindReportEvents() {
    if (!dom.salesReportModalBackdrop) return;

    dom.btnCloseSalesReportModal?.addEventListener("click", close);
    dom.salesReportModalBackdrop.addEventListener("click", (e) => {
      if (e.target === dom.salesReportModalBackdrop) close();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && rptState.isOpen) {
        close();
      }
    });

    dom.btnRefreshSalesReport?.addEventListener("click", () => {
      populateRepFilterDropdown();
      renderAll();
      if (typeof hooks.toast === "function") hooks.toast("🔄 Đã cập nhật số liệu Báo Cáo Sale mới nhất!");
    });

    dom.btnExportSalesReportXlsx?.addEventListener("click", exportReportToExcel);

    dom.srPresetGroup?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-sr-preset]");
      if (!btn) return;
      const preset = btn.dataset.srPreset;
      rptState.preset = preset;
      const p = computePresetDates(preset);
      rptState.dateFrom = p.from;
      rptState.dateTo = p.to;
      rptState.granularity = p.defaultGranularity;
      renderAll();
    });

    dom.btnSrPrevPeriod?.addEventListener("click", () => shiftDateWindow(-1));
    dom.btnSrNextPeriod?.addEventListener("click", () => shiftDateWindow(1));

    const onCustomDateChanged = () => {
      if (!dom.srDateFrom.value || !dom.srDateTo.value) return;
      rptState.preset = "custom";
      rptState.dateFrom = dom.srDateFrom.value;
      rptState.dateTo = dom.srDateTo.value;
      if (rptState.dateFrom === rptState.dateTo && rptState.granularity === "month") {
        rptState.granularity = "hour";
      }
      renderAll();
    };
    dom.srDateFrom?.addEventListener("change", onCustomDateChanged);
    dom.srDateTo?.addEventListener("change", onCustomDateChanged);

    dom.srGranularitySelect?.addEventListener("change", () => {
      rptState.granularity = dom.srGranularitySelect.value;
      renderAll();
    });

    dom.srRepFilterSelect?.addEventListener("change", () => {
      rptState.repFilter = dom.srRepFilterSelect.value;
      renderAll();
    });

    dom.srIncludeDemoChk?.addEventListener("change", () => {
      rptState.includeDemo = Boolean(dom.srIncludeDemoChk.checked);
      if (rptState.preset === "all") {
        const p = computePresetDates("all");
        rptState.dateFrom = p.from;
        rptState.dateTo = p.to;
      }
      renderAll();
    });

    dom.srTrendModeTabs?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-trend-mode]");
      if (!btn) return;
      rptState.trendMode = btn.dataset.trendMode;
      dom.srTrendModeTabs.querySelectorAll(".sr-seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
      if (rptState.lastReport) renderTrendChart(rptState.lastReport);
    });

    dom.srRepMetricTabs?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-rep-metric]");
      if (!btn) return;
      rptState.repMetric = btn.dataset.repMetric;
      dom.srRepMetricTabs.querySelectorAll(".sr-seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
      if (rptState.lastReport) renderRepComparisonChart(rptState.lastReport);
    });

    dom.srGeoHourTabs?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-gh-mode]");
      if (!btn) return;
      rptState.geoHourMode = btn.dataset.ghMode;
      dom.srGeoHourTabs.querySelectorAll(".sr-seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
      if (rptState.lastReport) renderHourlyAndStateChart(rptState.lastReport);
    });

    dom.srDealListTabs?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-deal-filter]");
      if (!btn) return;
      rptState.dealFilter = btn.dataset.dealFilter;
      dom.srDealListTabs.querySelectorAll(".sr-seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
      if (rptState.lastReport) renderTables(rptState.lastReport);
    });

    // Sự kiện rê chuột Tooltip & Click mở sâu từ biểu đồ / bảng
    dom.salesReportBody?.addEventListener("mousemove", (e) => {
      const zone = e.target.closest(".sr-hover-zone");
      if (zone && zone.dataset.tt) {
        showTooltip(zone.dataset.tt, e.clientX, e.clientY);
      } else {
        hideTooltip();
      }
    });
    dom.salesReportBody?.addEventListener("mouseleave", hideTooltip);
    dom.salesReportBody?.addEventListener("scroll", hideTooltip);

    dom.salesReportBody?.addEventListener("click", (e) => {
      const openLeadBtn = e.target.closest("[data-sr-open-lead]");
      if (openLeadBtn) {
        const lid = openLeadBtn.dataset.srOpenLead;
        close();
        if (typeof hooks.onOpenLead === "function") hooks.onOpenLead(lid);
        return;
      }

      const openRepBtn = e.target.closest("[data-sr-open-rep]");
      if (openRepBtn) {
        const rName = openRepBtn.dataset.srOpenRep;
        close();
        if (typeof hooks.onJumpToRepFollow === "function") hooks.onJumpToRepFollow(rName);
        return;
      }

      const stageJump = e.target.closest("[data-jump-stage]");
      if (stageJump) {
        const stKey = stageJump.dataset.jumpStage;
        close();
        if (typeof hooks.onJumpToStage === "function") hooks.onJumpToStage(stKey);
      }
    });
  }

  function open(opts) {
    if (!dom.salesReportModalBackdrop) cacheDom();
    if (!dom.salesReportModalBackdrop) return;

    // Tự động bật tính data mẫu nếu hệ thống đang có khách mẫu hoặc chưa có nhiều data thật
    const leads = hooks.getAllLeads() || [];
    const hasNonDemoActivity = leads.some((l) => !l.isDemo && (l.status !== "raw" || l.callCount > 0));
    const hasDemo = leads.some((l) => l.isDemo);
    if (!rptState.isOpen && !rptState.lastReport) {
      rptState.includeDemo = false;
      const p = computePresetDates(rptState.preset);
      rptState.dateFrom = p.from;
      rptState.dateTo = p.to;
      rptState.granularity = p.defaultGranularity;
    }

    if (opts && opts.rep) {
      rptState.repFilter = opts.rep;
    }
    if (opts && opts.preset) {
      rptState.preset = opts.preset;
      const p = computePresetDates(opts.preset);
      rptState.dateFrom = p.from;
      rptState.dateTo = p.to;
      rptState.granularity = p.defaultGranularity;
    }

    populateRepFilterDropdown();
    rptState.isOpen = true;
    dom.salesReportModalBackdrop.hidden = false;
    renderAll();
  }

  function close() {
    rptState.isOpen = false;
    hideTooltip();
    if (dom.salesReportModalBackdrop) dom.salesReportModalBackdrop.hidden = true;
  }

  function refreshIfOpen() {
    if (rptState.isOpen) {
      populateRepFilterDropdown();
      renderAll();
    }
  }

  function init(customHooks) {
    hooks = { ...hooks, ...(customHooks || {}) };
    cacheDom();
    bindReportEvents();
  }

  window.SimpleCRMSalesReport = {
    init,
    open,
    close,
    refreshIfOpen
  };
})();
