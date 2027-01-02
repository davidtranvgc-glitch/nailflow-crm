// ==========================================================================
// NailFlow CRM Online — Core Application Engine
// Xử lý mượt mà > 7.445 dòng Data, Auto-Routing Pipeline + Undo 5s,
// Email khách hàng, Thông báo đẩy lịch hẹn gọi lại (Push Notifications),
// Đồng bộ Online Đa Người Dùng (Shareable Link) & Excel/CSV IO
// ==========================================================================

(function () {
  "use strict";

  const STAGES = {
    raw: {
      key: "raw",
      step: "Trang 1",
      name: "Kho Data Mới",
      shortName: "Kho Data Mới",
      icon: "🧊",
      hint: "Danh sách khách chưa gọi lần nào. Ngay khi chọn Mức độ tiềm năng mới, khách sẽ tự động chuyển sang trang tương ứng."
    },
    callback: {
      key: "callback",
      step: "Trang 2",
      name: "Gọi Lại Sau",
      shortName: "Gọi Lại Sau",
      icon: "⏰",
      hint: "Khách không bắt máy hoặc đang bận làm khách. Khách hẹn gọi lại sẽ tự động bắn Thông báo đẩy khi đến giờ và đẩy lên đầu danh sách."
    },
    low: {
      key: "low",
      step: "Trang 3",
      name: "Ít Tiềm Năng",
      shortName: "Ít Tiềm Năng",
      icon: "🌱",
      hint: "Chủ tiệm đã nghe máy nhưng chưa có nhu cầu ngay hoặc còn hợp đồng bên khác — lưu trữ để nuôi dưỡng chăm sóc định kỳ."
    },
    warm: {
      key: "warm",
      step: "Trang 4",
      name: "Tiềm Năng Vừa",
      shortName: "Tiềm Năng Vừa",
      icon: "💌",
      hint: "Chủ tiệm có quan tâm, yêu cầu gửi thêm thông tin / bảng giá / demo qua SMS, Email hoặc Zalo."
    },
    hot: {
      key: "hot",
      step: "Trang 5",
      name: "Rất Tiềm Năng",
      shortName: "Rất Tiềm Năng",
      icon: "🔥",
      hint: "Hot Leads! Chủ tiệm rất thích sản phẩm/dịch vụ, đang đàm phán giá hoặc chờ thanh toán chốt đơn."
    },
    won: {
      key: "won",
      step: "Trang 6",
      name: "Chốt Thành Công 🎉",
      shortName: "Chốt Thành Công",
      icon: "🎉",
      hint: "Khách hàng đã ký hợp đồng / mua hàng thành công! Quản lý tổng giá trị hợp đồng và gói dịch vụ đã chốt."
    },
    lost: {
      key: "lost",
      step: "Trang phụ",
      name: "Lưu Trữ / Loại Bỏ",
      shortName: "Lưu Trữ / Sai Số",
      icon: "🗂️",
      hint: "Khách từ chối thẳng, đã sang tiệm nghỉ nghề hoặc số điện thoại không tồn tại — tách riêng để làm sạch danh sách gọi."
    },
    follow: {
      key: "follow",
      step: "Góc Nhân Viên Sale",
      name: "Sale Xem Lại & Follow",
      shortName: "Sale Xem Lại & Follow",
      icon: "🎯",
      hint: "Không gian làm việc riêng của từng nhân viên Sale: Xem lại toàn bộ khách đang Take Care, ưu tiên lịch hẹn hôm nay và bám sát khách Hot/Warm chờ chốt."
    },
    zipmap: {
      key: "zipmap",
      step: "Free Map • 0đ",
      name: "📍 Tìm Theo ZIP (Free Map)",
      shortName: "Tìm Theo ZIP (Free Map)",
      icon: "📍",
      hint: 'Nhập mã ZIP Mỹ 5 số (mặc định tự tìm "Nail Salon + ZIP") hoặc nhập Tên tiệm Nail bất kỳ và nhấn Enter để mở cửa sổ nhỏ Google Maps.'
    }
  };

  const STAGE_ORDER = ["raw", "callback", "low", "warm", "hot", "won", "lost"];

  const NAIL_QUICK_TAGS = [
    "Đang làm khách",
    "Gọi lại đầu tuần",
    "Xin gửi SMS",
    "Xin gửi Email",
    "Chủ tiệm thân thiện",
    "Đang dùng bên khác",
    "Không bắt máy",
    "Gặp thợ - Chưa gặp chủ",
    "Quan tâm bảng giá",
    "Hẹn gọi tối giờ Mỹ"
  ];

  const state = {
    allLeads: [],
    leadMap: new Map(),
    phoneMap: new Map(),
    salesTeam: [],
    activeTab: "raw",
    searchQuery: "",
    filterAssignee: "",
    filterState: "",
    filterTimezone: "",
    filterTag: "",
    onlyOpenNow: false,
    onlyDueToday: false,
    sortBy: "default",
    followSelectedRep: "",
    followSubFilter: "active",
    pageSize: 50,
    currentPage: 1,
    filteredLeads: [],
    lastFilterMs: 0,
    dailyGoal: 100,
    activeDrawerLeadId: null,
    autoNextOnRoute: true,
    hideDemoBanner: false,
    pendingWonContext: null,
    openInvoiceAfterWon: false,
    invoiceFrameReady: false,
    pendingInvoicePayload: null,
    activeInvoiceLeadId: null,
    mailActiveLeadId: null,
    mailActiveMode: "compose",
    mailActiveTemplate: "invoice",
    mailLastInvoicePayload: null,
    mailAttachments: [],
    mailEndpoints: { statusUrl: "", sendUrl: "", saveCfgUrl: "", inboxUrl: "", ready: false },
    mediaFolders: [],
    mediaItems: [],
    activeMediaFolderId: "ALL",
    mediaSearchQuery: "",
    galleryPickerMode: false,
    lightboxItemId: null,
    importParsed: null
  };

  const el = {};

  function cacheElements() {
    const ids = [
      "bootLoader", "bootStatus", "bootProgressBar", "dbStatusBadge",
      "btnTopQuickSyncReload", "topSyncSpinIcon", "topSyncBtnLabel", "autoSaveStatusPill",
      "pushAlertStack", "btnRepName", "repNameText",
      "btnOpenSalesReportHeader", "kpiConversionCard", "btnFollowOpenSalesReport",
      "btnOpenInvoiceHeader", "btnOpenMailHeader", "btnOpenGalleryHeader", "galleryHeaderCount", "btnOpenTeamModal",
      "btnOpenPushModal", "pushBellIcon", "pushBtnLabel", "pushStatusDot",
      "btnOpenShareModal",
      "clockET", "clockCT", "clockMT", "clockPT",
      "btnOpenAddLead", "btnOpenImport", "btnOpenExport", "btnOpenDataTools",
      "kpiCallsToday", "kpiDailyGoal", "btnEditDailyGoal", "kpiCallsProgress",
      "kpiTotalContacted", "kpiDueTodayMini", "kpiHotLeads", "kpiWarmLeads",
      "kpiCallbackLeads", "kpiWonCount", "kpiWonRevenue", "kpiAvgDeal",
      "kpiConversionRate", "kpiInterestRate",
      "demoBanner", "demoCountText", "btnRemoveDemoQuick", "btnHideDemoBanner",
      "pipelineTabs", "activeStageBadge", "activeStageHint",
      "btnQuickOpenFollowMy", "myFollowQuickCount", "btnStartPowerCall",
      "saleFollowHub", "btnFollowManageTeam", "followRepCards",
      "sfTotalActive", "sfTotalSub", "sfDueToday", "sfHotWarm", "sfWonDeals", "sfWonRevenueSub", "followSubTabs",
      "searchInput", "btnClearSearch", "filterAssignee", "filterState", "filterTimezone",
      "btnFilterOpenNow", "filterOpenNowCount",
      "filterTag", "btnFilterDueToday", "filterDueCount", "sortSelect", "btnResetFilters",
      "leadsTableBody", "emptyState", "emptyTitle", "emptyDesc", "btnEmptyAction",
      "paginationBar", "pageRangeText", "pageTotalText", "searchPerfText",
      "pageSizeSelect", "pageButtons", "pageJumpInput", "pageMaxLabel",
      "drawerBackdrop", "callDrawer", "btnPrevLead", "btnNextLead", "drawerPosLabel",
      "chkAutoNext", "btnCloseDrawer", "drawerRawPhone", "drawerCallCountBadge",
      "drawerFormattedPhone", "drawerRegionInfo", "drawerCurrentStageBadge",
      "drawerCallLink", "btnDrawerCopy10", "btnDrawerCopyPlus1", "drawerSmsLink", "btnDrawerInvoice", "btnDrawerSendMail",
      "drawerSalonName", "drawerOwnerName", "drawerEmail", "drawerEmailActions",
      "btnCopyDrawerEmail", "btnSendDrawerHostinger", "btnSendDrawerEmail",
      "drawerAssignedTo", "btnAssignToMeDrawer", "btnAddRepFromDrawer",
      "drawerRegionInput", "drawerAutosaveHint",
      "drawerDealBox", "drawerDealValueText", "drawerDealPkgText", "btnCreateWonInvoice", "btnEditWonDeal",
      "btnResetWonToRawDrawer", "btnDeleteWonTicketDrawer",
      "drawerQuickTags", "drawerNoteInput", "drawerFollowUpInput", "btnSaveCallLog",
      "drawerStageGrid", "drawerLogCountText", "drawerTimeline",
      "pushModalBackdrop", "btnClosePushModal", "pushPermBox", "pushPermTitle",
      "pushPermDesc", "btnRequestPushPerm", "chkPushEnabled", "chkPushSound",
      "chkPushPre5", "btnTestPushNow", "btnDonePushModal",
      "shareModalBackdrop", "btnCloseShareModal", "shareLivePill", "btnSyncNowManual",
      "shareCurrentLinkInput", "btnCopyShareLink", "shareCurrentLinkHint",
      "lanShareBox", "lanShareUrlText", "cloudDbUrlInput", "cloudRoomInput",
      "btnConnectCloudRoom", "btnPushAll7445Cloud", "btnDisconnectCloudRoom", "cloudStatusMsg", "btnDoneShareModal",
      "wonModalBackdrop", "wonModalTitle", "wonModalSubtitle", "wonForm",
      "wonSalonInput", "wonOwnerInput", "wonEmailInput", "wonValueInput", "wonPackageInput",
      "wonNoteInput", "btnWonAndInvoice", "btnCancelWon",
      "invoiceModalBackdrop", "invoiceModalTitle", "invoiceCurrentLeadBadge",
      "invoiceLeadSearchInput", "invoiceLeadDropdown", "btnTriggerInvoiceMailTop", "btnOpenInvoiceStandalone",
      "btnCloseInvoiceModal", "invoiceGeneratorFrame",
      "mailModalBackdrop", "mailSmtpStatusPill", "btnToggleSmtpSettings", "btnCloseMailModal",
      "mailCenterTabs", "mailComposePane", "mailMailboxPane", "mailboxFolderSummary", "btnRefreshMailbox", "mailboxItemsContainer",
      "mailLeadSearchInput", "mailLeadDropdown", "mailTemplatePills", "saleOption1Toolbar",
      "onboardingLinkToolbar", "onboardingFormUrlInput", "btnCreateNativeOnboardingLink", "btnSaveOnboardingLink", "btnUseGoogleSitesOnboardingLink", "btnTestOnboardingLink", "onboardingMailLangSelect", "onboardingLinkWarn",
      "mailSmtpSettingsBox", "smtpRelayUrlInput", "smtpUserOverrideInput", "smtpPassOverrideInput", "btnSaveSmtpSettings",
      "mailFromAddressText", "mailToInput", "btnToggleCcRow", "mailCcBccRow", "mailCcInput", "mailBccInput",
      "mailSubjectInput", "mailAttachmentsList", "mailExtraFileInput", "btnPickFromGalleryForMail", "btnAttachExtraFile", "btnJumpToInvoiceFromMail",
      "salePayLinkInput", "btnInsertPayLink", "saleQrFileInput", "btnInsertQrImage",
      "mailEditorContent", "mailSendStatusMsg", "mailModalFooter", "btnCopyRichEmail", "btnCancelMailModal", "btnSendHostingerNow",
      "galleryModalBackdrop", "galleryTotalBadge", "btnCloseGalleryModal", "galleryPickerBanner", "btnExitGalleryPicker",
      "galleryFoldersList", "addMediaFolderForm", "newFolderIconSelect", "newFolderNameInput",
      "galleryActiveFolderTitle", "galleryActiveFolderCount", "gallerySearchInput", "mediaFileInput", "btnTriggerMediaUpload",
      "galleryDropzone", "galleryGrid", "galleryEmptyState", "galleryEmptyTitle", "galleryEmptyDesc", "btnEmptyUploadTrigger",
      "galleryLightbox", "lightboxImg", "lightboxTitle", "lightboxMeta", "lightboxNoteBar",
      "lightboxCopyBtn", "lightboxMailBtn", "lightboxDownloadBtn", "btnCloseLightbox",
      "importModalBackdrop", "btnCloseImport", "importDropzone", "importFileInput",
      "btnTriggerFileSelect", "importPreviewArea", "importFileSummary",
      "mapColPhone", "mapColSalon", "mapColOwner", "mapColEmail", "mapColRegion", "mapColNote", "mapColAssignee",
      "importDuplicateMode", "importSampleTableWrap", "btnCancelImport", "btnConfirmImport",
      "exportModalBackdrop", "btnCloseExport", "exportAllCount", "exportTabName",
      "exportTabCount", "exportContactedCount", "btnCancelExport", "btnDoExportCSV", "btnDoExportXLSX",
      "addLeadModalBackdrop", "btnCloseAddLead", "addLeadForm", "newLeadPhone",
      "newLeadAreaPreview", "newLeadStage", "newLeadSalon", "newLeadOwner", "newLeadEmail", "newLeadAssignee",
      "newLeadNote", "btnCancelAddLead",
      "teamModalBackdrop", "btnCloseTeamModal", "addRepForm", "newRepNameInput",
      "teamRosterTableBody", "unassignedRawCountText", "bulkAssignQty", "bulkAssignRepSelect",
      "btnExecuteBulkAssign", "btnDoneTeamModal",
      "dataToolsModalBackdrop", "btnCloseDataTools", "btnSnapshotDailyNow", "dailyBackupsListWrap", "btnToolClearDemo",
      "btnToolRestoreDemo", "btnToolFactoryReset", "btnDoneDataTools",
      "toastContainer"
    ];
    for (const id of ids) {
      el[id] = document.getElementById(id);
    }
  }

  // ==================== HELPERS ====================
  function removeVietnameseTones(str) {
    if (!str) return "";
    return str
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase();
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

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function getLocalTodayDateStr(now) {
    const d = now || new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function toLocalDatetimeInputValue(dateObj) {
    const d = dateObj;
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function formatDateTimeVN(isoOrLocal) {
    if (!isoOrLocal) return "";
    const d = new Date(isoOrLocal);
    if (isNaN(d.getTime())) return String(isoOrLocal);
    return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function formatShortFollowUp(localDtStr, now) {
    if (!localDtStr) return { type: "none", isDueTodayOrOverdue: false, label: "" };
    const clean = localDtStr.trim();
    const datePart = clean.slice(0, 10);
    const timePart = clean.slice(11, 16) || "09:00";
    const todayStr = getLocalTodayDateStr(now);

    if (datePart < todayStr) {
      const [, m, day] = datePart.split("-");
      return { type: "overdue", isDueTodayOrOverdue: true, label: `🔥 Quá hẹn (${day}/${m} ${timePart})` };
    }
    if (datePart === todayStr) {
      const currentHm = `${pad2((now || new Date()).getHours())}:${pad2((now || new Date()).getMinutes())}`;
      if (timePart <= currentHm) {
        return { type: "overdue", isDueTodayOrOverdue: true, label: `⏰ Đến giờ gọi hôm nay (${timePart})` };
      }
      return { type: "today", isDueTodayOrOverdue: true, label: `⏰ Hẹn hôm nay ${timePart}` };
    }
    const [, m, day] = datePart.split("-");
    return { type: "upcoming", isDueTodayOrOverdue: false, label: `📅 Hẹn ${day}/${m} ${timePart}` };
  }

  function formatCurrencyUSD(num) {
    const val = Number(num) || 0;
    return "$" + val.toLocaleString("en-US", { maximumFractionDigits: 0 });
  }

  function enrichLeadRuntime(lead) {
    const area = window.NailAreaEngine.lookupAreaInfo(lead.phone);
    lead._area = area;
    lead._formattedPhone = window.NailAreaEngine.formatUSPhone(lead.phone);
    if (!lead.stateCode) lead.stateCode = area.stateCode;
    if (!lead.region) lead.region = area.regionName;
    if (lead.email === undefined) lead.email = "";
    if (lead.assignedTo === undefined) lead.assignedTo = "";
    if (lead.zipCode === undefined) lead.zipCode = "";
    if (lead.city === undefined) lead.city = "";
    if (lead.address === undefined) lead.address = "";
    if ((lead.status === "hot" || lead.status === "warm") && window.SimpleCRMSlaEngine) {
      window.SimpleCRMSlaEngine.ensureLeadLastCaredAt(lead);
    }

    const latestLog = lead.callLogs && lead.callLogs.length > 0 ? lead.callLogs[0].note : "";
    const tagsStr = Array.isArray(lead.tags) ? lead.tags.join(" ") : "";
    const rawCombined = `${lead.phone} ${lead._formattedPhone} ${lead.salonName || ""} ${lead.ownerName || ""} ${lead.email || ""} ${lead.assignedTo || ""} ${lead.address || ""} ${lead.city || ""} ${lead.zipCode || ""} ${lead.region || ""} ${lead.stateCode || ""} ${tagsStr} ${lead.dealPackage || ""} ${latestLog}`;
    lead._searchRaw = rawCombined.toLowerCase();
    lead._searchNorm = removeVietnameseTones(rawCombined);
    return lead;
  }

  // ==================== ĐỘI NGŨ SALE TAKE CARE & PHÂN BỔ DATA ====================
  function getMergedSalesTeam() {
    const curRep = window.NailCRMDB.getRepName();
    const saved = window.NailCRMDB.getSalesTeam ? window.NailCRMDB.getSalesTeam() : [];
    const set = new Set();
    if (curRep) set.add(curRep);
    for (const r of saved) {
      if (r && r.trim()) set.add(r.trim());
    }
    for (let i = 0; i < state.allLeads.length; i++) {
      const a = state.allLeads[i].assignedTo;
      if (a && a.trim()) set.add(a.trim());
    }
    state.salesTeam = Array.from(set);
    return state.salesTeam;
  }

  async function ensureRepInTeam(repName) {
    const clean = (repName || "").trim();
    if (!clean) return "";
    const current = window.NailCRMDB.getSalesTeam ? window.NailCRMDB.getSalesTeam() : [];
    if (!current.includes(clean)) {
      await window.NailCRMDB.saveSalesTeam([...current, clean]);
    }
    getMergedSalesTeam();
    return clean;
  }

  function computeSalesTeamMetrics(nowDate) {
    const now = nowDate || new Date();
    const team = getMergedSalesTeam();
    const makeEmptyStat = () => ({
      totalAssigned: 0,
      active: 0,
      rawAssigned: 0,
      nurturing: 0,
      dueToday: 0,
      hotWarm: 0,
      callbackLow: 0,
      won: 0,
      wonRevenue: 0,
      lost: 0
    });

    const byRep = {};
    for (const rep of team) {
      byRep[rep] = makeEmptyStat();
    }
    const allAssigned = makeEmptyStat();
    let unassignedTotal = 0;
    let unassignedRaw = 0;

    for (let i = 0; i < state.allLeads.length; i++) {
      const l = state.allLeads[i];
      const rep = (l.assignedTo || "").trim();
      if (!rep) {
        unassignedTotal++;
        if (l.status === "raw") unassignedRaw++;
        continue;
      }
      if (!byRep[rep]) byRep[rep] = makeEmptyStat();
      const st = byRep[rep];
      const stLead = l.status || "raw";

      st.totalAssigned++;
      allAssigned.totalAssigned++;

      if (stLead === "won") {
        const rev = Number(l.dealValue) || 0;
        st.won++;
        st.wonRevenue += rev;
        allAssigned.won++;
        allAssigned.wonRevenue += rev;
      } else if (stLead === "lost") {
        st.lost++;
        allAssigned.lost++;
      } else {
        st.active++;
        allAssigned.active++;
        if (stLead === "raw") {
          st.rawAssigned++;
          allAssigned.rawAssigned++;
        } else {
          st.nurturing++;
          allAssigned.nurturing++;
        }
        if (stLead === "hot" || stLead === "warm") {
          st.hotWarm++;
          allAssigned.hotWarm++;
        }
        if (stLead === "callback" || stLead === "low") {
          st.callbackLow++;
          allAssigned.callbackLow++;
        }
        if (l.followUpAt) {
          const fInfo = formatShortFollowUp(l.followUpAt, now);
          if (fInfo.isDueTodayOrOverdue) {
            st.dueToday++;
            allAssigned.dueToday++;
          }
        }
      }
    }

    return { team, byRep, allAssigned, unassignedTotal, unassignedRaw };
  }

  function doesLeadMatchFollowSubFilter(lead, subFilter, followUpStatus) {
    const st = lead.status || "raw";
    if (subFilter === "active") return st !== "won" && st !== "lost";
    if (subFilter === "due_today") return st !== "won" && st !== "lost" && Boolean(followUpStatus && followUpStatus.isDueTodayOrOverdue);
    if (subFilter === "hot_warm") return st === "hot" || st === "warm";
    if (subFilter === "callback_low") return st === "callback" || st === "low";
    if (subFilter === "raw_assigned") return st === "raw";
    if (subFilter === "won") return st === "won";
    if (subFilter === "lost") return st === "lost";
    return st !== "won" && st !== "lost";
  }

  async function assignLeadToRep(leadId, nextRepValue) {
    const lead = state.leadMap.get(leadId);
    if (!lead) return;

    let cleanRep = (nextRepValue || "").trim();
    if (cleanRep === "__ADD_NEW_REP__") {
      const entered = window.prompt("Nhập tên Nhân viên Sale mới để gán phụ trách khách hàng này (VD: Leon, Sully...):");
      if (!entered || !entered.trim()) {
        renderTablePage();
        if (state.activeDrawerLeadId === lead.id) renderDrawerContent();
        return;
      }
      cleanRep = await ensureRepInTeam(entered.trim());
    } else if (cleanRep) {
      await ensureRepInTeam(cleanRep);
    }

    if ((lead.assignedTo || "") === cleanRep) return;

    lead.assignedTo = cleanRep;
    lead.updatedAt = new Date().toISOString();
    lead.updatedBy = window.NailCRMDB.getRepName();
    enrichLeadRuntime(lead);
    await window.NailCRMDB.putLead(lead);

    refreshDashboardAndTabs(["follow"]);
    populateDynamicFilterOptions();
    applyFiltersAndRender();
    if (state.activeDrawerLeadId === lead.id) {
      renderDrawerContent();
    }

    const label = lead.salonName ? `${lead.salonName} (${lead._formattedPhone})` : lead._formattedPhone;
    if (cleanRep) {
      showSimpleToast(`👩‍💼 Đã gán ${label} cho ${cleanRep} Take Care & Follow!`);
    } else {
      showSimpleToast(`⚪ Đã bỏ gán Sale Take Care cho ${label}.`);
    }
  }

  function openFollowWorkspaceForRep(repName, subFilter) {
    state.activeTab = "follow";
    state.followSelectedRep = repName || window.NailCRMDB.getRepName();
    state.followSubFilter = subFilter || "active";
    state.currentPage = 1;
    applyFiltersAndRender();
  }

  function cloneLeadClean(lead) {
    const snap = {};
    for (const k in lead) {
      if (!k.startsWith("_")) {
        snap[k] = Array.isArray(lead[k]) ? JSON.parse(JSON.stringify(lead[k])) : lead[k];
      }
    }
    return snap;
  }

  function rebuildLookupMaps() {
    state.leadMap.clear();
    state.phoneMap.clear();
    for (let i = 0; i < state.allLeads.length; i++) {
      const l = state.allLeads[i];
      enrichLeadRuntime(l);
      state.leadMap.set(l.id, l);
      if (l.phone) state.phoneMap.set(l.phone, l);
    }
  }

  // ==================== US CLOCKS (4 MÚI GIỜ MỸ: 9:30 AM – 7:00 PM) ====================
  function updateUSClocks() {
    const now = new Date();
    const zones = [
      { el: el.clockET, tz: "America/New_York", label: "Bờ Đông (NY/FL/GA)" },
      { el: el.clockCT, tz: "America/Chicago", label: "Miền Trung (TX/IL)" },
      { el: el.clockMT, tz: "America/Denver", label: "Miền Núi (AZ/CO)" },
      { el: el.clockPT, tz: "America/Los_Angeles", label: "Bờ Tây - Cali (CA)" }
    ];
    const sigParts = [];
    for (const z of zones) {
      const info = window.NailAreaEngine.getLocalTimeStatus(z.tz, now);
      sigParts.push(`${info.status}:${info.goldenRank}`);
      if (!z.el) continue;
      const timeEl = z.el.querySelector(".clock-time");
      if (timeEl) timeEl.textContent = info.timeText;
      z.el.classList.toggle("is-open", Boolean(info.isOpenNow));
      z.el.classList.toggle("is-busy", !info.isOpenNow && info.status === "early");
      z.el.title = `${z.label}: ${info.timeText} (${info.label})`;
    }
    const nextGoldenSig = sigParts.join("|");
    const goldenBoundaryChanged = Boolean(state.lastGoldenSig && state.lastGoldenSig !== nextGoldenSig);
    state.lastGoldenSig = nextGoldenSig;
    if (state.allLeads && state.allLeads.length > 0 && el.filterOpenNowCount) {
      const usingGoldenSort = (state.activeTab === "raw" && state.sortBy === "default") || state.sortBy === "golden_first";
      if (state.onlyOpenNow || state.filterTimezone === "OPEN_NOW" || state.filterTimezone === "GOLDEN_NOW" || (goldenBoundaryChanged && usingGoldenSort)) {
        applyFiltersAndRender();
      } else {
        // Cập nhật số lượng tiệm đang mở cửa trực tiếp mỗi 30 giây
        let cntOpen = 0;
        const tzCache = {};
        for (let i = 0; i < state.allLeads.length; i++) {
          const l = state.allLeads[i];
          if (state.activeTab !== "follow" && l.status !== state.activeTab) continue;
          const area = l._area || window.NailAreaEngine.lookupAreaInfo(l.phone);
          const tz = area.ianaTz || "";
          if (tzCache[tz] === undefined) {
            tzCache[tz] = Boolean(window.NailAreaEngine.getLocalTimeStatus(tz, now).isOpenNow);
          }
          if (tzCache[tz]) cntOpen++;
        }
        el.filterOpenNowCount.textContent = cntOpen.toLocaleString("vi-VN");
      }
    }
  }

  // ==================== DASHBOARD & COUNTERS ====================
  function refreshDashboardAndTabs(bumpStages) {
    const now = new Date();
    const todayStr = getLocalTodayDateStr(now);

    const counts = { raw: 0, callback: 0, low: 0, warm: 0, hot: 0, won: 0, lost: 0 };
    const curRep = window.NailCRMDB.getRepName();
    let callsToday = 0;
    let totalContacted = 0;
    let wonRevenue = 0;
    let dueTodayTotal = 0;
    let dueTodayInCallback = 0;
    let assignedFollowActiveTotal = 0;
    let assignedFollowDueToday = 0;
    let myActiveFollowCount = 0;
    let demoCount = 0;

    for (let i = 0; i < state.allLeads.length; i++) {
      const l = state.allLeads[i];
      if (l.isDemo) demoCount++;
      const st = counts[l.status] !== undefined ? l.status : "raw";
      counts[st]++;

      if (st !== "raw" || l.callCount > 0) {
        totalContacted++;
      }

      if (st === "won") {
        wonRevenue += Number(l.dealValue) || 0;
      }

      if (l.assignedTo && st !== "won" && st !== "lost") {
        assignedFollowActiveTotal++;
        if (l.assignedTo === curRep) {
          myActiveFollowCount++;
        }
      }

      if (Array.isArray(l.callLogs)) {
        for (let j = 0; j < l.callLogs.length; j++) {
          const log = l.callLogs[j];
          if (log.at) {
            const logDate = getLocalTodayDateStr(new Date(log.at));
            if (logDate === todayStr && !log.isSystemOnly) {
              callsToday++;
            }
          }
        }
      }

      if (l.followUpAt && st !== "won" && st !== "lost") {
        const fInfo = formatShortFollowUp(l.followUpAt, now);
        if (fInfo.isDueTodayOrOverdue) {
          dueTodayTotal++;
          if (st === "callback") dueTodayInCallback++;
          if (l.assignedTo) assignedFollowDueToday++;
        }
      }
    }

    for (const key of STAGE_ORDER) {
      const badge = document.getElementById(`count-${key}`);
      if (badge) {
        badge.textContent = counts[key].toLocaleString("vi-VN");
        if (bumpStages && bumpStages.includes(key)) {
          badge.classList.remove("bump");
          void badge.offsetWidth;
          badge.classList.add("bump");
        }
      }
    }

    const followBadge = document.getElementById("count-follow");
    if (followBadge) {
      followBadge.textContent = assignedFollowActiveTotal.toLocaleString("vi-VN");
      if (bumpStages && bumpStages.includes("follow")) {
        followBadge.classList.remove("bump");
        void followBadge.offsetWidth;
        followBadge.classList.add("bump");
      }
    }
    const followDot = document.getElementById("dueDot-follow");
    if (followDot) followDot.hidden = assignedFollowDueToday === 0;
    if (el.myFollowQuickCount) {
      el.myFollowQuickCount.textContent = myActiveFollowCount.toLocaleString("vi-VN");
    }

    const cbDot = document.getElementById("dueDot-callback");
    if (cbDot) cbDot.hidden = dueTodayInCallback === 0;

    el.kpiCallsToday.textContent = callsToday.toLocaleString("vi-VN");
    el.kpiDailyGoal.textContent = state.dailyGoal.toLocaleString("vi-VN");
    const pctGoal = Math.min(100, Math.round((callsToday / Math.max(1, state.dailyGoal)) * 100));
    el.kpiCallsProgress.style.width = `${pctGoal}%`;
    el.kpiTotalContacted.textContent = `Đã gọi tổng: ${totalContacted.toLocaleString("vi-VN")} / ${state.allLeads.length.toLocaleString("vi-VN")} khách`;
    el.kpiDueTodayMini.textContent = `⏰ ${dueTodayTotal} hẹn hôm nay`;
    el.filterDueCount.textContent = String(dueTodayTotal);

    el.kpiHotLeads.textContent = counts.hot.toLocaleString("vi-VN");
    el.kpiWarmLeads.textContent = counts.warm.toLocaleString("vi-VN");
    el.kpiCallbackLeads.textContent = counts.callback.toLocaleString("vi-VN");

    el.kpiWonCount.textContent = counts.won.toLocaleString("vi-VN");
    el.kpiWonRevenue.textContent = formatCurrencyUSD(wonRevenue);
    const avgDeal = counts.won > 0 ? Math.round(wonRevenue / counts.won) : 0;
    el.kpiAvgDeal.textContent = `TB: ${formatCurrencyUSD(avgDeal)}/đơn`;

    const convRate = totalContacted > 0 ? ((counts.won / totalContacted) * 100).toFixed(1) : "0.0";
    const interestCount = counts.warm + counts.hot + counts.won;
    const interestRate = totalContacted > 0 ? ((interestCount / totalContacted) * 100).toFixed(1) : "0.0";
    el.kpiConversionRate.textContent = `${convRate}%`;
    el.kpiInterestRate.textContent = `${interestRate}%`;

    el.demoBanner.hidden = true;

    if (window.SimpleCRMSalesReport && typeof window.SimpleCRMSalesReport.refreshIfOpen === "function") {
      window.SimpleCRMSalesReport.refreshIfOpen();
    }
    if (window.SimpleCRMSalesIntelHub) {
      window.SimpleCRMSalesIntelHub.onDataChanged();
    }
    if (window.SimpleCRMZipMapFinder) {
      window.SimpleCRMZipMapFinder.onLeadsChanged();
    }
  }

  function populateDynamicFilterOptions() {
    const stateCounts = {};
    const stateLabels = {};
    const tagSet = new Set(NAIL_QUICK_TAGS);

    for (let i = 0; i < state.allLeads.length; i++) {
      const l = state.allLeads[i];
      const sc = l.stateCode || (l._area && l._area.stateCode) || "Khác";
      stateCounts[sc] = (stateCounts[sc] || 0) + 1;
      if (!stateLabels[sc] && l._area) {
        const baseStateName = (l._area.regionName || "").split("(")[0].trim();
        stateLabels[sc] = baseStateName || sc;
      }
      if (Array.isArray(l.tags)) {
        for (const t of l.tags) tagSet.add(t);
      }
    }

    const sortedStates = Object.keys(stateCounts).sort((a, b) => stateCounts[b] - stateCounts[a]);
    const prevState = state.filterState;
    let stateHtml = `<option value="">🌎 Tất cả Khu vực / Bang (${state.allLeads.length.toLocaleString("vi-VN")})</option>`;
    for (const sc of sortedStates) {
      const lbl = stateLabels[sc] && stateLabels[sc] !== sc ? `${sc} — ${stateLabels[sc]}` : sc;
      stateHtml += `<option value="${escapeHtml(sc)}">${escapeHtml(lbl)} (${stateCounts[sc].toLocaleString("vi-VN")})</option>`;
    }
    el.filterState.innerHTML = stateHtml;
    el.filterState.value = prevState;

    const prevTag = state.filterTag;
    let tagHtml = `<option value="">🏷️ Tất cả Quick Tags</option>`;
    for (const t of tagSet) {
      tagHtml += `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`;
    }
    el.filterTag.innerHTML = tagHtml;
    el.filterTag.value = prevTag;

    populateSalesRepSelects();
  }

  function populateSalesRepSelects() {
    const curRep = window.NailCRMDB.getRepName();
    const metrics = computeSalesTeamMetrics();
    const { team, byRep, unassignedTotal } = metrics;

    if (el.filterAssignee) {
      const prevAssignee = state.filterAssignee;
      let repFilterHtml = `<option value="">👩‍💼 Tất cả Sale Take Care</option>`;
      repFilterHtml += `<option value="__UNASSIGNED__">⚪ Chưa gán Sale (${unassignedTotal.toLocaleString("vi-VN")})</option>`;
      for (const rep of team) {
        const cnt = byRep[rep] ? byRep[rep].totalAssigned : 0;
        const meTag = rep === curRep ? " (Tôi)" : "";
        repFilterHtml += `<option value="${escapeHtml(rep)}">👩‍💼 ${escapeHtml(rep)}${meTag} (${cnt.toLocaleString("vi-VN")})</option>`;
      }
      el.filterAssignee.innerHTML = repFilterHtml;
      if (prevAssignee === "__UNASSIGNED__" || team.includes(prevAssignee)) {
        el.filterAssignee.value = prevAssignee;
      } else {
        state.filterAssignee = "";
        el.filterAssignee.value = "";
      }
    }

    let plainRepOpts = `<option value="">⚪ Chưa gán nhân viên Sale</option>`;
    for (const rep of team) {
      const meTag = rep === curRep ? " (Tôi)" : "";
      plainRepOpts += `<option value="${escapeHtml(rep)}">👩‍💼 ${escapeHtml(rep)}${meTag}</option>`;
    }

    if (el.drawerAssignedTo) {
      const activeLead = state.activeDrawerLeadId ? state.leadMap.get(state.activeDrawerLeadId) : null;
      el.drawerAssignedTo.innerHTML = plainRepOpts;
      if (activeLead) el.drawerAssignedTo.value = activeLead.assignedTo || "";
    }

    if (el.newLeadAssignee) {
      const prevNew = el.newLeadAssignee.value;
      el.newLeadAssignee.innerHTML = plainRepOpts;
      el.newLeadAssignee.value = team.includes(prevNew) ? prevNew : curRep;
    }

    if (el.bulkAssignRepSelect) {
      const prevBulk = el.bulkAssignRepSelect.value;
      let bulkHtml = "";
      for (const rep of team) {
        const meTag = rep === curRep ? " (Tôi)" : "";
        bulkHtml += `<option value="${escapeHtml(rep)}">👩‍💼 ${escapeHtml(rep)}${meTag}</option>`;
      }
      el.bulkAssignRepSelect.innerHTML = bulkHtml;
      el.bulkAssignRepSelect.value = team.includes(prevBulk) ? prevBulk : curRep;
    }
  }

  function renderSaleFollowHub(nowDate) {
    if (!el.saleFollowHub) return;
    const isFollowTab = state.activeTab === "follow";
    el.saleFollowHub.hidden = !isFollowTab;
    if (el.filterAssignee) {
      el.filterAssignee.hidden = isFollowTab;
    }
    if (el.btnQuickOpenFollowMy) {
      el.btnQuickOpenFollowMy.hidden = isFollowTab;
    }
    if (!isFollowTab) return;

    const curRep = window.NailCRMDB.getRepName();
    const metrics = computeSalesTeamMetrics(nowDate);
    const { team, byRep, allAssigned } = metrics;

    if (!state.followSelectedRep || (state.followSelectedRep !== "__ALL_ASSIGNED__" && !team.includes(state.followSelectedRep))) {
      state.followSelectedRep = team.includes(curRep) ? curRep : (team[0] || "__ALL_ASSIGNED__");
    }

    const cardsHtml = [];
    const orderedTeam = [...team].sort((a, b) => {
      if (a === curRep) return -1;
      if (b === curRep) return 1;
      return (byRep[b]?.active || 0) - (byRep[a]?.active || 0);
    });

    for (const rep of orderedTeam) {
      const st = byRep[rep] || { active: 0, dueToday: 0, hotWarm: 0, won: 0 };
      const isAct = state.followSelectedRep === rep;
      const subLeadInfo = st.dueToday > 0
        ? `<span class="sf-due-tag">⏰ ${st.dueToday} hẹn hôm nay</span>`
        : `<span>🔥 ${st.hotWarm} Hot/Warm</span>`;
      cardsHtml.push(`
        <button type="button" class="sf-rep-card ${isAct ? "active" : ""}" data-frep="${escapeHtml(rep)}">
          <div class="sf-rep-top">
            <span class="sf-rep-name">👩‍💼 ${escapeHtml(rep)}${rep === curRep ? " (Tôi)" : ""}</span>
            <span class="sf-rep-total">${st.active.toLocaleString("vi-VN")} chăm</span>
          </div>
          <div class="sf-rep-sub">
            ${subLeadInfo}
            <span>• 🎉 ${st.won} chốt</span>
          </div>
        </button>
      `);
    }

    const isAllAct = state.followSelectedRep === "__ALL_ASSIGNED__";
    cardsHtml.push(`
      <button type="button" class="sf-rep-card ${isAllAct ? "active" : ""}" data-frep="__ALL_ASSIGNED__">
        <div class="sf-rep-top">
          <span class="sf-rep-name">👥 Tất cả Đội Sale</span>
          <span class="sf-rep-total">${allAssigned.active.toLocaleString("vi-VN")} chăm</span>
        </div>
        <div class="sf-rep-sub">
          <span class="${allAssigned.dueToday > 0 ? "sf-due-tag" : ""}">⏰ ${allAssigned.dueToday} hẹn</span>
          <span>• 🔥 ${allAssigned.hotWarm} Hot/Warm</span>
        </div>
      </button>
    `);
    el.followRepCards.innerHTML = cardsHtml.join("");

    const activeStat = state.followSelectedRep === "__ALL_ASSIGNED__"
      ? allAssigned
      : (byRep[state.followSelectedRep] || { active: 0, rawAssigned: 0, nurturing: 0, dueToday: 0, hotWarm: 0, callbackLow: 0, won: 0, wonRevenue: 0, lost: 0 });

    el.sfTotalActive.textContent = activeStat.active.toLocaleString("vi-VN");
    el.sfTotalSub.textContent = `${activeStat.rawAssigned.toLocaleString("vi-VN")} mới giao • ${activeStat.nurturing.toLocaleString("vi-VN")} đang follow`;
    el.sfDueToday.textContent = activeStat.dueToday.toLocaleString("vi-VN");
    el.sfHotWarm.textContent = activeStat.hotWarm.toLocaleString("vi-VN");
    el.sfWonDeals.textContent = activeStat.won.toLocaleString("vi-VN");
    el.sfWonRevenueSub.textContent = `Doanh số: ${formatCurrencyUSD(activeStat.wonRevenue)}`;

    const subLabels = {
      active: `📋 Đang Follow (${activeStat.active.toLocaleString("vi-VN")})`,
      due_today: `⏰ Hẹn gọi hôm nay (${activeStat.dueToday.toLocaleString("vi-VN")})`,
      hot_warm: `🔥 Nóng & Vừa (${activeStat.hotWarm.toLocaleString("vi-VN")})`,
      callback_low: `📞 Gọi lại & Chăm sau (${activeStat.callbackLow.toLocaleString("vi-VN")})`,
      raw_assigned: `🧊 Mới giao - Chưa gọi (${activeStat.rawAssigned.toLocaleString("vi-VN")})`,
      won: `🎉 Đã chốt đơn (${activeStat.won.toLocaleString("vi-VN")})`,
      lost: `🗂️ Lưu trữ / Đã loại (${activeStat.lost.toLocaleString("vi-VN")})`
    };
    el.followSubTabs.querySelectorAll(".sf-sub-btn").forEach((btn) => {
      const key = btn.dataset.fsub;
      if (subLabels[key]) btn.textContent = subLabels[key];
      btn.classList.toggle("active", key === state.followSubFilter);
    });
  }

  // ==================== FILTERING, SORTING & PAGINATION ====================
  function applyFiltersAndRender() {
    const t0 = performance.now();
    const now = new Date();
    const tab = state.activeTab;

    if (window.SimpleCRMZipMapFinder) {
      window.SimpleCRMZipMapFinder.setTabActive(tab === "zipmap");
    }
    if (tab === "zipmap") {
      if (el.saleFollowHub) el.saleFollowHub.hidden = true;
      renderStageHeader();
      return;
    }

    const rawQ = state.searchQuery.trim();
    const qLower = rawQ.toLowerCase();
    const qNorm = removeVietnameseTones(rawQ);
    const qDigits = rawQ.replace(/\D/g, "");
    const isPhoneQuery = qDigits.length >= 3 && /^[\d\s()+-]+$/.test(rawQ);

    const fAssignee = state.filterAssignee;
    const fState = state.filterState;
    const fTz = state.filterTimezone;
    const fTag = state.filterTag;
    const onlyOpen = state.onlyOpenNow;
    const onlyDue = state.onlyDueToday;
    const isFollowMode = tab === "follow";

    renderSaleFollowHub(now);

    const matched = [];
    const tzStatusCache = {};
    const getCachedTzInfo = (ianaTz) => {
      const k = ianaTz || "";
      if (!tzStatusCache[k]) {
        tzStatusCache[k] = window.NailAreaEngine.getLocalTimeStatus(k, now);
      }
      return tzStatusCache[k];
    };
    let openNowInScopeCount = 0;
    let goldenNowInScopeCount = 0;
    let soonestTzWaitMins = 9999;
    let soonestTzLabel = "";

    for (let i = 0; i < state.allLeads.length; i++) {
      const l = state.allLeads[i];

      const fStatus = l.followUpAt && l.status !== "won" && l.status !== "lost"
        ? formatShortFollowUp(l.followUpAt, now)
        : { type: "none", isDueTodayOrOverdue: false, label: "" };
      l._followUpStatus = fStatus;

      if (isFollowMode) {
        const rep = (l.assignedTo || "").trim();
        if (!rep) continue;
        if (state.followSelectedRep && state.followSelectedRep !== "__ALL_ASSIGNED__" && rep !== state.followSelectedRep) {
          continue;
        }
        if (!doesLeadMatchFollowSubFilter(l, state.followSubFilter, fStatus)) {
          continue;
        }
      } else {
        if (l.status !== tab) continue;
        if (fAssignee === "__UNASSIGNED__") {
          if (l.assignedTo) continue;
        } else if (fAssignee && l.assignedTo !== fAssignee) {
          continue;
        }
      }

      if (fState && l.stateCode !== fState) continue;
      if (fTag && (!Array.isArray(l.tags) || !l.tags.includes(fTag))) continue;
      if (onlyDue && !fStatus.isDueTodayOrOverdue) continue;

      if (rawQ) {
        let hit = false;
        if (isPhoneQuery && l.phone.includes(qDigits)) {
          hit = true;
        } else if (l._searchRaw.includes(qLower) || l._searchNorm.includes(qNorm)) {
          hit = true;
        } else if (String(l.orderIndex) === rawQ.replace(/^#/, "")) {
          hit = true;
        }
        if (!hit) continue;
      }

      const area = l._area || window.NailAreaEngine.lookupAreaInfo(l.phone);
      const tzInfo = getCachedTzInfo(area.ianaTz);
      l._tzInfo = tzInfo;
      if (tzInfo.isOpenNow) {
        openNowInScopeCount++;
      }
      if (tzInfo.status === "golden") {
        goldenNowInScopeCount++;
      } else if (tzInfo.goldenRank > 0 && tzInfo.minsToNextGolden < soonestTzWaitMins) {
        soonestTzWaitMins = tzInfo.minsToNextGolden;
        soonestTzLabel = area.tzLabel || area.tzShort;
      }

      if (onlyOpen && !tzInfo.isOpenNow) continue;

      if (fTz) {
        if (fTz === "OPEN_NOW") {
          if (!tzInfo.isOpenNow) continue;
        } else if (fTz === "GOLDEN_NOW") {
          if (tzInfo.status !== "golden") continue;
        } else if (area.tzShort !== fTz) {
          continue;
        }
      }

      if ((tab === "warm" || tab === "hot") && (l.status === "warm" || l.status === "hot") && window.SimpleCRMSlaEngine) {
        l._slaInfo = window.SimpleCRMSlaEngine.getLeadSlaInfo(l, now.getTime());
      } else {
        l._slaInfo = null;
      }

      matched.push(l);
    }

    if (el.filterOpenNowCount) {
      el.filterOpenNowCount.textContent = openNowInScopeCount.toLocaleString("vi-VN");
    }
    state.lastGoldenCount = goldenNowInScopeCount;
    state.lastOpenCount = openNowInScopeCount;
    state.nextGoldenHint = soonestTzLabel && soonestTzWaitMins < 9999
      ? `${soonestTzLabel} vào giờ vàng sau ${window.NailAreaEngine.formatMinsUntilLabel(soonestTzWaitMins)}`
      : "";

    const sortMode = state.sortBy;
    const isSlaTargetTab = tab === "warm" || tab === "hot";
    const useGoldenPrioritySort = (tab === "raw" && sortMode === "default") || sortMode === "golden_first";
    const followStagePriority = { hot: 6, warm: 5, callback: 4, low: 3, raw: 2, won: 1, lost: 0 };
    matched.sort((a, b) => {
      // Ở Kho Data Mới: Đẩy số đã khóa DNC xuống cuối bảng
      if (tab === "raw") {
        const aDnc = a.dnc_or_invalid ? 1 : 0;
        const bDnc = b.dnc_or_invalid ? 1 : 0;
        if (aDnc !== bDnc) return aDnc - bDnc;
      }

      // Ở 2 tab Tiềm Năng Vừa & Rất Tiềm Năng: Tự động đẩy các thẻ quá hạn SLA lên đầu danh sách
      if (isSlaTargetTab) {
        const aSlaOver = a._slaInfo && a._slaInfo.isOverdue ? 1 : 0;
        const bSlaOver = b._slaInfo && b._slaInfo.isOverdue ? 1 : 0;
        if (aSlaOver !== bSlaOver) return bSlaOver - aSlaOver;
        if (aSlaOver === 1 && bSlaOver === 1) {
          const overDiff = (b._slaInfo.overdueMs || 0) - (a._slaInfo.overdueMs || 0);
          if (overDiff !== 0) return overDiff;
        }
      }

      if (sortMode === "order_asc") {
        return (a.orderIndex || 0) - (b.orderIndex || 0);
      }

      const aDue = a._followUpStatus && a._followUpStatus.isDueTodayOrOverdue ? 1 : 0;
      const bDue = b._followUpStatus && b._followUpStatus.isDueTodayOrOverdue ? 1 : 0;
      if (aDue !== bDue) return bDue - aDue;
      if (aDue === 1 && bDue === 1 && a.followUpAt !== b.followUpAt) {
        return a.followUpAt.localeCompare(b.followUpAt);
      }

      // Ưu tiên hiển thị theo Giờ Vàng Mỹ (mặc định tự động cho Kho Data Mới hoặc khi chọn chế độ Giờ Vàng)
      if (useGoldenPrioritySort && window.NailAreaEngine && window.NailAreaEngine.compareGoldenPriority) {
        const gDiff = window.NailAreaEngine.compareGoldenPriority(a._tzInfo, b._tzInfo);
        if (gDiff !== 0) return gDiff;
      }

      if (sortMode === "recent") {
        return (b.updatedAt || "").localeCompare(a.updatedAt || "");
      }
      if (sortMode === "calls_asc" && a.callCount !== b.callCount) {
        return a.callCount - b.callCount;
      }
      if (sortMode === "calls_desc" && a.callCount !== b.callCount) {
        return b.callCount - a.callCount;
      }
      if (sortMode === "deal_desc") {
        const diff = (Number(b.dealValue) || 0) - (Number(a.dealValue) || 0);
        if (diff !== 0) return diff;
      }
      if (sortMode === "ai_score_desc") {
        const aSc = typeof a.aiClosingScore === "number" ? a.aiClosingScore : -1;
        const bSc = typeof b.aiClosingScore === "number" ? b.aiClosingScore : -1;
        if (aSc !== bSc) return bSc - aSc;
      }

      if (isFollowMode) {
        const pDiff = (followStagePriority[b.status] || 0) - (followStagePriority[a.status] || 0);
        if (pDiff !== 0) return pDiff;
        const uDiff = (b.updatedAt || "").localeCompare(a.updatedAt || "");
        if (uDiff !== 0) return uDiff;
      }

      return (a.orderIndex || 0) - (b.orderIndex || 0);
    });

    state.filteredLeads = matched;
    state.lastFilterMs = performance.now() - t0;

    const maxPage = Math.max(1, Math.ceil(matched.length / state.pageSize));
    if (state.currentPage > maxPage) state.currentPage = maxPage;
    if (state.currentPage < 1) state.currentPage = 1;

    updateFilterResetVisibility();
    renderStageHeader();
    renderTablePage(now);
    renderPagination(maxPage);
  }

  function updateFilterResetVisibility() {
    const hasFilter = Boolean(
      state.searchQuery.trim() ||
      (state.activeTab !== "follow" && state.filterAssignee) ||
      state.filterState ||
      state.filterTimezone ||
      state.filterTag ||
      state.onlyOpenNow ||
      state.onlyDueToday
    );
    el.btnResetFilters.hidden = !hasFilter;
    el.btnClearSearch.hidden = !state.searchQuery;
    el.btnFilterDueToday.classList.toggle("active", state.onlyDueToday);
    if (el.btnFilterOpenNow) {
      el.btnFilterOpenNow.classList.toggle("active", Boolean(state.onlyOpenNow || state.filterTimezone === "OPEN_NOW"));
    }
  }

  function renderStageHeader() {
    const cfg = STAGES[state.activeTab] || STAGES.raw;
    if (state.activeTab === "follow") {
      const who = state.followSelectedRep === "__ALL_ASSIGNED__"
        ? "Toàn Bộ Đội Sale"
        : (state.followSelectedRep || window.NailCRMDB.getRepName());
      el.activeStageBadge.textContent = `🎯 Sale Follow • ${who}`;
      el.activeStageBadge.className = `stage-pill-badge stage-badge st-follow`;
    } else {
      el.activeStageBadge.textContent = `${cfg.step} • ${cfg.name}`;
      el.activeStageBadge.className = `stage-pill-badge stage-badge st-${cfg.key}`;
    }
    if (state.activeTab === "raw" && (state.sortBy === "default" || state.sortBy === "golden_first")) {
      const gCnt = Number(state.lastGoldenCount) || 0;
      const oCnt = Number(state.lastOpenCount) || 0;
      if (gCnt > 0) {
        el.activeStageHint.innerHTML = `<span class="raw-golden-pill is-live">✨ Đang ưu tiên <strong>${gCnt.toLocaleString("vi-VN")}</strong> SĐT trong Giờ Vàng Mỹ (9:30–11:30 AM &amp; 2:00–5:00 PM) lên đầu bảng</span>`;
      } else if (oCnt > 0) {
        el.activeStageHint.innerHTML = `<span class="raw-golden-pill is-open">🟢 Đang ưu tiên <strong>${oCnt.toLocaleString("vi-VN")}</strong> tiệm đang mở cửa lên đầu${state.nextGoldenHint ? ` • ${escapeHtml(state.nextGoldenHint)}` : ""}</span>`;
      } else {
        el.activeStageHint.innerHTML = `<span class="raw-golden-pill">⏳ Tự xếp múi giờ sắp vào Giờ Vàng Mỹ lên đầu${state.nextGoldenHint ? ` (${escapeHtml(state.nextGoldenHint)})` : " (ET → CT → MT → PT)"}</span>`;
      }
    } else {
      el.activeStageHint.textContent = cfg.hint;
    }

    const tabBtns = el.pipelineTabs.querySelectorAll(".pipe-tab");
    tabBtns.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === state.activeTab);
    });
  }

  function renderTablePage(nowDate) {
    const now = nowDate || new Date();
    const list = state.filteredLeads;
    const total = list.length;

    if (total === 0) {
      el.leadsTableBody.innerHTML = "";
      el.emptyState.hidden = false;
      const hasFilter = !el.btnResetFilters.hidden;
      if (hasFilter) {
        el.emptyTitle.textContent = "Không tìm thấy khách hàng khớp với bộ lọc hiện tại";
        el.emptyDesc.textContent = "Bạn có thể xóa từ khóa hoặc bộ lọc để xem toàn bộ khách hàng trong trang này.";
        el.btnEmptyAction.hidden = false;
      } else if (state.activeTab === "follow") {
        const who = state.followSelectedRep === "__ALL_ASSIGNED__" ? "Đội Sale" : state.followSelectedRep;
        el.emptyTitle.textContent = `Chưa có khách hàng nào trong mục lọc này của ${who}`;
        el.emptyDesc.textContent = "Bạn có thể gán Sale Take Care ngay trên từng dòng khách hàng hoặc bấm '➕ Thêm Sale / Chia Data' để giao SĐT mới.";
        el.btnEmptyAction.hidden = true;
      } else {
        const cfg = STAGES[state.activeTab];
        el.emptyTitle.textContent = `Chưa có khách hàng nào ở ${cfg.name}`;
        el.emptyDesc.textContent = "Khi bạn cập nhật Mức độ tiềm năng của khách hàng sang trạng thái này, khách sẽ tự động chuyển về đây.";
        el.btnEmptyAction.hidden = true;
      }
      return;
    }

    el.emptyState.hidden = true;
    const startIdx = (state.currentPage - 1) * state.pageSize;
    const endIdx = Math.min(total, startIdx + state.pageSize);
    const pageItems = list.slice(startIdx, endIdx);
    const curRep = window.NailCRMDB.getRepName();
    const teamList = getMergedSalesTeam();

    const rowsHtml = [];
    for (let i = 0; i < pageItems.length; i++) {
      const l = pageItems[i];
      const area = l._area || window.NailAreaEngine.lookupAreaInfo(l.phone);
      const timeInfo = window.NailAreaEngine.getLocalTimeStatus(area.ianaTz, now);
      const fStatus = l._followUpStatus || formatShortFollowUp(l.followUpAt, now);

      const trClasses = [];
      if (state.activeDrawerLeadId === l.id) trClasses.push("is-active-drawer");
      if (fStatus.type === "today") trClasses.push("is-due-today");
      if (fStatus.type === "overdue") trClasses.push("is-overdue");
      if (l.dnc_or_invalid) trClasses.push("is-dnc-locked");
      if (state.activeTab === "raw" && timeInfo.status === "golden" && !l.dnc_or_invalid) trClasses.push("is-golden-row");

      let slaRowBannerHtml = "";
      if ((state.activeTab === "warm" || state.activeTab === "hot") && (l.status === "warm" || l.status === "hot") && window.SimpleCRMSlaEngine) {
        const slaInfo = window.SimpleCRMSlaEngine.getLeadSlaInfo(l, now.getTime());
        if (slaInfo) {
          if (slaInfo.isOverdue) {
            trClasses.push("is-sla-overdue");
          }
          const quickDoneTrigger = slaInfo.isOverdue
            ? `<button type="button" class="btn-sla-row-fix" data-action="open-sla-care" data-id="${escapeHtml(l.id)}" title="Mở ghi nhận tương tác nhanh & bấm Đã làm để xóa báo đỏ">✅ Đã làm / Xử lý</button>`
            : "";
          slaRowBannerHtml = `<div class="sla-row-banner"><span class="sla-countdown-badge ${slaInfo.stateClass}" data-sla-badge="${escapeHtml(l.id)}">${escapeHtml(slaInfo.label)}</span>${quickDoneTrigger}</div>`;
        }
      }

      const sttDisplay = l.isDemo
        ? `<div class="stt-num">#MẪU</div><span class="demo-mini-badge">DEMO</span>`
        : `<div class="stt-num">#${l.orderIndex}</div>`;

      const salonHtml = l.salonName
        ? `<span class="salon-name-text">${escapeHtml(l.salonName)}</span>`
        : `<span class="salon-placeholder">+ Nhập tên tiệm Nail...</span>`;

      const ownerHtml = l.ownerName
        ? `<span class="owner-name-text">👤 ${escapeHtml(l.ownerName)}</span>`
        : `<span class="salon-placeholder">+ Tên chủ tiệm...</span>`;

      const emailHtml = l.email
        ? `<span class="email-name-text">✉️ ${escapeHtml(l.email)}</span>`
        : `<span class="salon-placeholder">+ Email khách hàng...</span>`;

      const mailtoQuickBtn = l.email
        ? `<button type="button" class="btn-row-hostinger" data-action="open-hostinger-mail" data-id="${escapeHtml(l.id)}" title="Soạn & gửi Mail Hostinger (info@simplemarketingus.com) tới ${escapeHtml(l.email)}">✉️ Gửi</button>`
        : "";

      const stateClass = area.isKnown ? "state-pill" : "state-pill unknown";
      const regionText = l.region || area.regionName;

      let metaBadges = "";
      if (state.activeTab === "follow") {
        const stInfo = STAGES[l.status] || STAGES.raw;
        metaBadges += `<span class="inline-stage-tag stage-badge st-${stInfo.key}">${stInfo.icon} ${escapeHtml(stInfo.shortName)}</span>`;
      }
      if (fStatus.type !== "none") {
        metaBadges += `<span class="due-badge ${fStatus.type}">${escapeHtml(fStatus.label)}</span>`;
      }
      if (window.SimpleCRMRingCentralAIRecorder) {
        metaBadges += window.SimpleCRMRingCentralAIRecorder.renderLeadScoreBadgeHtml(l);
      }
      if (window.SimpleCRMSalesIntelHub) {
        metaBadges += window.SimpleCRMSalesIntelHub.renderRowIntelBadgesHtml(l);
      }
      metaBadges += `<span class="call-count-mini ${l.callCount > 0 ? "called" : ""}">📞 ${l.callCount} lần</span>`;

      if (Array.isArray(l.tags) && l.tags.length > 0) {
        const showTags = l.tags.slice(0, 3);
        for (const tg of showTags) {
          metaBadges += `<span class="tag-mini">${escapeHtml(tg)}</span>`;
        }
        if (l.tags.length > 3) {
          metaBadges += `<span class="tag-mini">+${l.tags.length - 3}</span>`;
        }
      }

      let dealBanner = "";
      if (l.status === "won" && (l.dealValue > 0 || l.dealPackage)) {
        const fulfillHtml = window.NailFulfillmentBridge
          ? window.NailFulfillmentBridge.renderFulfillmentBadgeHtml(l, true)
          : "";
        dealBanner = `<div class="deal-won-banner">💰 ${formatCurrencyUSD(l.dealValue)} ${l.dealPackage ? "• " + escapeHtml(l.dealPackage) : ""}</div>${fulfillHtml}`;
      }

      let notePreview = "";
      if (Array.isArray(l.callLogs) && l.callLogs.length > 0) {
        const latest = l.callLogs[0];
        const byWho = latest.by ? ` • ${latest.by}` : "";
        notePreview = `<div class="latest-note-preview"><span class="latest-note-time">[${formatDateTimeVN(latest.at)}${escapeHtml(byWho)}]</span>${escapeHtml(latest.note)}</div>`;
      } else {
        notePreview = `<div class="no-note-hint">Chưa có ghi chú cuộc gọi</div>`;
      }

      let repOptionsHtml = `<option value="" ${!l.assignedTo ? "selected" : ""}>⚪ Chưa gán Sale</option>`;
      for (const rep of teamList) {
        const isSel = l.assignedTo === rep ? "selected" : "";
        repOptionsHtml += `<option value="${escapeHtml(rep)}" ${isSel}>👩‍💼 ${escapeHtml(rep)}</option>`;
      }
      repOptionsHtml += `<option value="__ADD_NEW_REP__">➕ Thêm Sale mới...</option>`;

      const repSelectClass = !l.assignedTo
        ? "rep-assign-select"
        : (l.assignedTo === curRep ? "rep-assign-select has-rep is-me" : "rep-assign-select has-rep");

      const repQuickBtnHtml = !l.assignedTo
        ? `<button type="button" class="btn-claim-lead" data-action="claim-lead" data-id="${escapeHtml(l.id)}" title="Nhận Take Care & Follow khách hàng này">🙋 Tôi nhận</button>`
        : (state.activeTab !== "follow"
          ? `<button type="button" class="btn-claim-lead" data-action="jump-rep-follow" data-rep="${escapeHtml(l.assignedTo)}" title="Mở danh sách khách hàng Follow của ${escapeHtml(l.assignedTo)}">🎯 Xem Follow →</button>`
          : "");

      let stageOptions = "";
      for (const sk of STAGE_ORDER) {
        const scfg = STAGES[sk];
        const sel = l.status === sk ? "selected" : "";
        stageOptions += `<option value="${sk}" ${sel}>${scfg.icon} ${escapeHtml(scfg.shortName)}</option>`;
      }

      const wonExtraActionsHtml = l.status === "won"
        ? `
                <button type="button" class="btn-row-reset-won" data-action="reset-won-to-raw" data-id="${escapeHtml(l.id)}" title="Khách đổi ý: Đưa về lại Kho Data Mới & tự động gỡ khỏi CRM Nội Bộ">
                  ↩ Về Mới
                </button>
                <button type="button" class="btn-row-delete-ticket" data-action="delete-ticket" data-id="${escapeHtml(l.id)}" title="Xóa hẳn ticket này khỏi CRM & tự động gỡ khỏi CRM Nội Bộ">
                  🗑️ Xóa Ticket
                </button>`
        : "";

      rowsHtml.push(`
        <tr data-id="${escapeHtml(l.id)}" class="${trClasses.join(" ")}">
          <td>${sttDisplay}</td>
          <td>
            <div class="phone-cell-wrap">
              <div class="phone-main-line">
                <span class="phone-formatted">${escapeHtml(l._formattedPhone)}</span>
                <span class="phone-raw-sub">${escapeHtml(l.phone)}</span>
              </div>
              <div class="one-touch-btns">
                <a href="${l.dnc_or_invalid ? "#" : escapeHtml(window.SimpleCRMSalesPowerTools ? window.SimpleCRMSalesPowerTools.buildVoipCallHref(l.phone) : "tel:+1" + l.phone)}" class="ot-btn ot-call ${l.dnc_or_invalid ? "is-dnc-btn" : ""}" data-action="call" data-id="${escapeHtml(l.id)}" title="${l.dnc_or_invalid ? "Số đã khóa (Cờ Đỏ DNC / Số hỏng)" : "Bấm gọi 1 chạm qua ứng dụng VoIP / RingCentral đã chọn & mở bảng ghi chú"}">
                  ${l.dnc_or_invalid ? "🔒 Khóa DNC" : "📞 Gọi"}
                </a>
                <button type="button" class="ot-btn ot-copy" data-action="copy10" data-phone="${escapeHtml(l.phone)}" title="Copy nhanh 10 chữ số (${escapeHtml(l.phone)})">
                  📋 Copy
                </button>
                <button type="button" class="ot-btn ot-copy" data-action="copyPlus1" data-phone="+1${escapeHtml(l.phone)}" title="Copy kèm mã Mỹ +1${escapeHtml(l.phone)}">
                  +1
                </button>
                <button type="button" class="ot-btn ot-sms" data-action="quick-sms" data-id="${escapeHtml(l.id)}" title="Mở Bộ Mẫu Tin Nhắn SMS / Zalo 1-Chạm tự điền Tên tiệm & Chủ tiệm kèm Kho Ảnh">
                  💬 SMS
                </button>
                <a href="${l.dnc_or_invalid ? "#" : (window.SimpleCRMSalesPowerTools && window.SimpleCRMSalesPowerTools.buildVoipSmsHref ? escapeHtml(window.SimpleCRMSalesPowerTools.buildVoipSmsHref(l.phone)) : ("rcapp://r/sms?type=new&number=+1" + escapeHtml(l.phone)))}" class="ot-btn ot-rc-sms ${l.dnc_or_invalid ? "is-dnc-btn" : ""}" data-action="rc-sms-direct" data-id="${escapeHtml(l.id)}" title="Nhắn tin SMS trực tiếp cho khách này qua ứng dụng RingCentral (+1${escapeHtml(l.phone)})">
                  🟠 RC
                </a>
              </div>
            </div>
          </td>
          <td>
            <div class="salon-cell">
              <button type="button" class="inline-edit-trigger" data-action="inline-edit" data-field="salonName" data-id="${escapeHtml(l.id)}" title="Bấm để sửa nhanh Tên tiệm Nail">
                ${salonHtml}
              </button>
              <button type="button" class="inline-edit-trigger" data-action="inline-edit" data-field="ownerName" data-id="${escapeHtml(l.id)}" title="Bấm để sửa nhanh Tên chủ tiệm">
                ${ownerHtml}
              </button>
              <div class="email-cell-row">
                <button type="button" class="inline-edit-trigger" data-action="inline-edit" data-field="email" data-id="${escapeHtml(l.id)}" title="Bấm để nhập / sửa nhanh Email khách hàng">
                  ${emailHtml}
                </button>
                ${mailtoQuickBtn}
              </div>
            </div>
          </td>
          <td>
            <div class="region-cell">
              <div class="region-top">
                <span class="${stateClass}">${escapeHtml(l.stateCode || area.stateCode)}</span>
                <span class="region-name" title="${escapeHtml(regionText)}">${escapeHtml(regionText)}</span>
              </div>
              <div class="tz-badge ${timeInfo.status === "golden" ? "is-golden" : ""}">
                <span class="tz-dot ${timeInfo.status}"></span>
                <span>${timeInfo.status === "golden" ? "✨ " : ""}${timeInfo.timeText} (${area.tzShort}) • ${timeInfo.label}</span>
              </div>
            </div>
          </td>
          <td>
            <div class="notes-cell">
              ${slaRowBannerHtml}
              ${dealBanner}
              <div class="notes-meta-row">${metaBadges}</div>
              ${notePreview}
            </div>
          </td>
          <td>
            <div class="rep-cell">
              <select class="${repSelectClass}" data-action="assign-rep" data-id="${escapeHtml(l.id)}" aria-label="Chọn nhân viên Sale Take Care">
                ${repOptionsHtml}
              </select>
              ${repQuickBtnHtml}
            </div>
          </td>
          <td>
            <div class="routing-cell">
              <select class="stage-select st-${l.status}" data-action="route-select" data-id="${escapeHtml(l.id)}" aria-label="Cập nhật mức độ tiềm năng">
                ${stageOptions}
              </select>
              <div class="routing-actions-row">
                <button type="button" class="btn-open-cockpit" data-action="open-drawer" data-id="${escapeHtml(l.id)}">
                  📝 Ghi chú (${l.callLogs ? l.callLogs.length : 0})
                </button>
                <button type="button" class="btn-row-invoice" data-action="open-invoice" data-id="${escapeHtml(l.id)}" title="Tạo Invoice chuẩn Mỹ cho khách hàng này">
                  🧾 Invoice
                </button>
                <button type="button" class="btn-row-mail-direct" data-action="open-hostinger-mail" data-id="${escapeHtml(l.id)}" title="Soạn & gửi Email trực tiếp từ info@simplemarketingus.com cho khách hàng này">
                  ✉️ Mail
                </button>${wonExtraActionsHtml}
              </div>
            </div>
          </td>
        </tr>
      `);
    }

    el.leadsTableBody.innerHTML = rowsHtml.join("");
  }

  function renderPagination(maxPage) {
    const total = state.filteredLeads.length;
    if (total === 0) {
      el.pageRangeText.textContent = "0–0";
      el.pageTotalText.textContent = "0";
      el.pageButtons.innerHTML = "";
      el.pageJumpInput.value = "1";
      el.pageMaxLabel.textContent = "/ 1";
      return;
    }

    const start = (state.currentPage - 1) * state.pageSize + 1;
    const end = Math.min(total, state.currentPage * state.pageSize);
    el.pageRangeText.textContent = `${start.toLocaleString("vi-VN")}–${end.toLocaleString("vi-VN")}`;
    el.pageTotalText.textContent = total.toLocaleString("vi-VN");
    el.searchPerfText.textContent = `(${state.lastFilterMs.toFixed(1)}ms)`;
    el.pageJumpInput.value = String(state.currentPage);
    el.pageJumpInput.max = String(maxPage);
    el.pageMaxLabel.textContent = `/ ${maxPage.toLocaleString("vi-VN")}`;

    const cur = state.currentPage;
    const btns = [];
    btns.push(`<button type="button" class="pg-btn" data-page="${cur - 1}" ${cur <= 1 ? "disabled" : ""}>← Trước</button>`);

    const pagesToShow = new Set([1, maxPage, cur - 1, cur, cur + 1]);
    if (cur <= 3) { pagesToShow.add(2); pagesToShow.add(3); pagesToShow.add(4); }
    if (cur >= maxPage - 2) { pagesToShow.add(maxPage - 1); pagesToShow.add(maxPage - 2); pagesToShow.add(maxPage - 3); }

    const sortedPages = Array.from(pagesToShow).filter((p) => p >= 1 && p <= maxPage).sort((a, b) => a - b);
    let prev = 0;
    for (const p of sortedPages) {
      if (prev && p - prev > 1) {
        btns.push(`<span class="pg-ellipsis">…</span>`);
      }
      btns.push(`<button type="button" class="pg-btn ${p === cur ? "active" : ""}" data-page="${p}">${p}</button>`);
      prev = p;
    }

    btns.push(`<button type="button" class="pg-btn" data-page="${cur + 1}" ${cur >= maxPage ? "disabled" : ""}>Sau →</button>`);
    el.pageButtons.innerHTML = btns.join("");
  }

  // ==================== INLINE EDIT TRÊN BẢNG (TÊN TIỆM / CHỦ TIỆM / EMAIL) ====================
  function startInlineEdit(buttonEl, leadId, field) {
    const lead = state.leadMap.get(leadId);
    if (!lead || buttonEl.querySelector("input")) return;

    const currentVal = lead[field] || "";
    const placeholders = {
      salonName: "Nhập tên tiệm Nail...",
      ownerName: "Nhập tên chủ tiệm...",
      email: "Nhập email khách hàng..."
    };
    const input = document.createElement("input");
    input.type = field === "email" ? "email" : "text";
    input.className = "inline-input";
    input.value = currentVal;
    input.placeholder = placeholders[field] || "";

    buttonEl.innerHTML = "";
    buttonEl.appendChild(input);
    input.focus();
    input.select();

    let committed = false;
    const commit = async () => {
      if (committed) return;
      committed = true;
      const nextVal = input.value.trim();
      if (nextVal !== currentVal) {
        lead[field] = nextVal;
        lead.updatedAt = new Date().toISOString();
        lead.updatedBy = window.NailCRMDB.getRepName();
        enrichLeadRuntime(lead);
        await window.NailCRMDB.putLead(lead);
        if (state.activeDrawerLeadId === lead.id) {
          renderDrawerContent();
        }
      }
      renderTablePage();
    };

    input.addEventListener("blur", commit);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        commit();
      } else if (e.key === "Escape") {
        committed = true;
        renderTablePage();
      }
    });
  }

  // ==================== COPY 1-CHẠM ====================
  async function copyTextWithFeedback(text, triggerBtn, doneLabel) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      if (triggerBtn) {
        const origHtml = triggerBtn.innerHTML;
        triggerBtn.classList.add("copied");
        triggerBtn.innerHTML = doneLabel || "✓ Đã copy";
        setTimeout(() => {
          triggerBtn.classList.remove("copied");
          triggerBtn.innerHTML = origHtml;
        }, 1400);
      }
    } catch (err) {
      showSimpleToast(`Đã copy: ${text}`);
    }
  }

  // ==================== AUTO-ROUTING ENGINE + 5s UNDO ====================
  async function requestStageChange(leadId, newStage, options) {
    const opts = options || {};
    const lead = state.leadMap.get(leadId);
    if (!lead) return;

    if (newStage === lead.status && !opts.forceEditWon) {
      return;
    }

    if (newStage === "won") {
      openClosedWonModal(lead, opts);
      return;
    }

    await executeAutoRoute(lead, newStage, opts);
  }

  async function executeAutoRoute(lead, newStage, opts) {
    const options = opts || {};
    const oldStage = lead.status;
    const prevSnapshot = cloneLeadClean(lead);
    const nowIso = new Date().toISOString();
    const repName = window.NailCRMDB.getRepName();

    let nextLeadIdForDrawer = null;
    if (state.activeDrawerLeadId === lead.id && state.autoNextOnRoute && oldStage !== newStage) {
      const idx = state.filteredLeads.findIndex((item) => item.id === lead.id);
      if (idx !== -1) {
        const candidate = state.filteredLeads[idx + 1] || state.filteredLeads[idx - 1] || null;
        if (candidate && candidate.id !== lead.id) {
          nextLeadIdForDrawer = candidate.id;
        }
      }
    }

    let pendingNote = options.explicitNote !== undefined ? options.explicitNote : "";
    if (!pendingNote && state.activeDrawerLeadId === lead.id && el.drawerNoteInput) {
      pendingNote = el.drawerNoteInput.value.trim();
    }

    if (state.activeDrawerLeadId === lead.id && el.drawerFollowUpInput && newStage !== "won" && newStage !== "lost") {
      const nextFollow = el.drawerFollowUpInput.value || "";
      if (nextFollow !== lead.followUpAt && window.NailPushReminder) {
        window.NailPushReminder.clearNotificationHistoryForLead(lead.id);
      }
      lead.followUpAt = nextFollow;
    }
    if (newStage === "won" || newStage === "lost") {
      lead.followUpAt = "";
    }

    if (newStage === "won" && options.wonPayload) {
      lead.salonName = options.wonPayload.salonName;
      lead.ownerName = options.wonPayload.ownerName;
      lead.email = options.wonPayload.email;
      lead.dealValue = options.wonPayload.dealValue;
      lead.dealPackage = options.wonPayload.dealPackage;
      lead.paymentStatus = options.wonPayload.paymentStatus || "Đã thanh toán";
      if (options.wonPayload.googleMapsUrl) {
        lead.googleMapsUrl = options.wonPayload.googleMapsUrl;
      }
      if (options.wonPayload.handoverNote) {
        lead.handoverNote = options.wonPayload.handoverNote;
      }
      lead.wonAt = nowIso;
    } else if (oldStage === "won" && newStage !== "won") {
      // Khách đổi ý: cho phép đưa từ Chốt Thành Công về Kho Data Mới hoặc bất kỳ trạng thái nào khác & tự động gỡ khỏi CRM Nội Bộ
      lead.wonAt = "";
      lead.dealValue = 0;
      lead.dealPackage = "";
      lead.paymentStatus = "";
      delete lead.fulfillment;
    }

    lead.status = newStage;
    if (newStage === "hot" || newStage === "warm") {
      lead.lastCaredAt = Date.now();
    }
    if (!lead.assignedTo && newStage !== "raw") {
      lead.assignedTo = repName;
    }
    lead.updatedAt = nowIso;
    lead.updatedBy = repName;

    if (pendingNote || newStage !== "raw" || oldStage !== "raw") {
      if ((lead.callCount === 0 && newStage !== "raw") || pendingNote || options.incrementCall) {
        lead.callCount = (Number(lead.callCount) || 0) + 1;
        lead.lastCalledAt = nowIso;
      }
      const revokeSuffix = (oldStage === "won" && newStage !== "won") ? " (Đã tự động thu hồi hồ sơ bên CRM Nội Bộ)" : "";
      const logEntry = {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        at: nowIso,
        by: repName,
        note: (pendingNote || `Cập nhật mức độ tiềm năng: ${STAGES[oldStage].shortName} → ${STAGES[newStage].shortName}`) + revokeSuffix,
        tags: Array.isArray(lead.tags) ? [...lead.tags] : [],
        stageFrom: oldStage,
        stageTo: newStage,
        isSystemOnly: !pendingNote && oldStage !== "raw" && oldStage !== "won" && !options.wonPayload
      };
      if (!Array.isArray(lead.callLogs)) lead.callLogs = [];
      lead.callLogs.unshift(logEntry);
    }

    if (state.activeDrawerLeadId === lead.id && el.drawerNoteInput) {
      el.drawerNoteInput.value = "";
    }

    enrichLeadRuntime(lead);
    await window.NailCRMDB.putLead(lead);

    // Nếu chuyển từ Trang 6 (Chốt Thành Công) sang trạng thái Mới hoặc trạng thái khác -> Tự động gỡ ngay khỏi CRM Nội Bộ!
    if (oldStage === "won" && newStage !== "won" && window.NailFulfillmentBridge && typeof window.NailFulfillmentBridge.revokeClosedWonDeal === "function") {
      window.NailFulfillmentBridge.revokeClosedWonDeal(lead);
    }

    if (window.NailPushReminder) {
      window.NailPushReminder.scanScheduledCallbacks();
    }
    if (window.SimpleCRMSlaEngine) {
      window.SimpleCRMSlaEngine.onLeadsChanged();
    }

    const fAfter = lead.followUpAt && newStage !== "won" && newStage !== "lost"
      ? formatShortFollowUp(lead.followUpAt, new Date())
      : { type: "none", isDueTodayOrOverdue: false, label: "" };
    const willLeaveView = state.activeTab !== "follow"
      ? oldStage !== newStage
      : !doesLeadMatchFollowSubFilter(lead, state.followSubFilter, fAfter);

    const rowEl = el.leadsTableBody.querySelector(`tr[data-id="${CSS.escape(lead.id)}"]`);
    if (rowEl && willLeaveView) {
      rowEl.classList.add("routing-out");
    }

    refreshDashboardAndTabs([oldStage, newStage, "follow"]);
    populateDynamicFilterOptions();

    setTimeout(() => {
      applyFiltersAndRender();
      if (state.activeDrawerLeadId === lead.id) {
        if (willLeaveView && state.autoNextOnRoute && nextLeadIdForDrawer) {
          openCallDrawer(nextLeadIdForDrawer);
        } else if (willLeaveView && !state.autoNextOnRoute) {
          closeCallDrawer();
        } else {
          renderDrawerContent();
        }
      }
    }, rowEl && willLeaveView ? 210 : 0);

    if (oldStage !== newStage) {
      const displayLabel = lead.salonName ? `${lead.salonName} (${lead._formattedPhone})` : lead._formattedPhone;
      showUndoRouteToast({
        leadId: lead.id,
        prevSnapshot,
        oldStage,
        newStage,
        displayLabel
      });
    }
  }

  function showUndoRouteToast({ leadId, prevSnapshot, oldStage, newStage, displayLabel }) {
    const targetCfg = STAGES[newStage];
    const oldCfg = STAGES[oldStage];
    const toast = document.createElement("div");
    toast.className = "crm-toast";

    let secLeft = 5;
    const extraWonRevokeMsg = (oldStage === "won" && newStage !== "won") ? " • Đã gỡ khỏi CRM Nội Bộ" : "";
    toast.innerHTML = `
      <div class="toast-msg">
        ${targetCfg.icon} Đã chuyển <strong>${escapeHtml(displayLabel)}</strong> sang <strong>${escapeHtml(targetCfg.shortName)}</strong>${extraWonRevokeMsg}
      </div>
      <button type="button" class="btn-toast-undo">↩ Hoàn tác (${secLeft}s)</button>
      <div class="toast-timer-bar"></div>
    `;

    el.toastContainer.appendChild(toast);
    const undoBtn = toast.querySelector(".btn-toast-undo");

    let finished = false;
    const countdown = setInterval(() => {
      secLeft--;
      if (secLeft > 0 && undoBtn) {
        undoBtn.textContent = `↩ Hoàn tác (${secLeft}s)`;
      }
    }, 1000);

    const removeToast = () => {
      if (finished) return;
      finished = true;
      clearInterval(countdown);
      toast.style.opacity = "0";
      toast.style.transform = "translateY(10px)";
      toast.style.transition = "all 0.18s ease";
      setTimeout(() => toast.remove(), 190);
    };

    const timerId = setTimeout(removeToast, 5200);

    undoBtn.addEventListener("click", async () => {
      if (finished) return;
      clearTimeout(timerId);
      removeToast();

      const lead = state.leadMap.get(leadId);
      if (!lead) return;
      for (const k of Object.keys(lead)) {
        if (!k.startsWith("_")) delete lead[k];
      }
      Object.assign(lead, prevSnapshot);
      lead.updatedAt = new Date().toISOString();
      enrichLeadRuntime(lead);
      await window.NailCRMDB.putLead(lead);

      if (oldStage === "won" && newStage !== "won" && window.NailFulfillmentBridge) {
        window.NailFulfillmentBridge.pushClosedWonDeal(lead);
      } else if (newStage === "won" && oldStage !== "won" && window.NailFulfillmentBridge && window.NailFulfillmentBridge.revokeClosedWonDeal) {
        window.NailFulfillmentBridge.revokeClosedWonDeal(lead);
      }

      refreshDashboardAndTabs([newStage, oldStage]);
      populateDynamicFilterOptions();
      applyFiltersAndRender();
      if (state.activeDrawerLeadId === lead.id) {
        renderDrawerContent();
      }
      if (window.SimpleCRMSlaEngine) {
        window.SimpleCRMSlaEngine.onLeadsChanged();
      }
      showSimpleToast(`↩ Đã hoàn tác! Khách đã quay lại ${oldCfg.shortName}.`);
    });
  }

  function showSimpleToast(message) {
    const toast = document.createElement("div");
    toast.className = "crm-toast";
    toast.innerHTML = `<div class="toast-msg">${escapeHtml(message)}</div>`;
    el.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transition = "opacity 0.2s";
      setTimeout(() => toast.remove(), 220);
    }, 2800);
  }

  // ==================== CLOSED WON CELEBRATION MODAL ====================
  function syncWonChipHighlights() {
    const curVal = String(el.wonValueInput ? el.wonValueInput.value : "").trim();
    const curPkg = String(el.wonPackageInput ? el.wonPackageInput.value : "").trim();
    document.querySelectorAll("#wonModalBackdrop .price-chip").forEach((chip) => {
      chip.classList.toggle("is-selected", curVal !== "" && chip.dataset.price === curVal);
    });
    document.querySelectorAll("#wonModalBackdrop .pkg-chip").forEach((chip) => {
      chip.classList.toggle("is-selected", curPkg !== "" && chip.dataset.pkg === curPkg);
    });
  }

  function openClosedWonModal(lead, opts) {
    state.pendingWonContext = { leadId: lead.id, prevStage: lead.status, opts: opts || {} };

    const label = lead.salonName ? `${lead.salonName} — ${lead._formattedPhone}` : `SĐT: ${lead._formattedPhone}`;
    el.wonModalSubtitle.textContent = `Tuyệt vời! Nhập Giá trị hợp đồng & Gói dịch vụ đã chốt cho ${label}.`;

    el.wonSalonInput.value = lead.salonName || "";
    el.wonOwnerInput.value = lead.ownerName || "";
    el.wonEmailInput.value = lead.email || "";
    el.wonValueInput.value = lead.dealValue > 0 ? String(lead.dealValue) : "";
    el.wonPackageInput.value = lead.dealPackage || "";

    const paySelectEl = document.getElementById("wonPaymentStatusSelect");
    if (paySelectEl) paySelectEl.value = lead.paymentStatus || "Đã thanh toán";
    const mapsInputEl = document.getElementById("wonMapsUrlInput");
    if (mapsInputEl) mapsInputEl.value = lead.googleMapsUrl || "";

    const drawerNote = state.activeDrawerLeadId === lead.id && el.drawerNoteInput
      ? el.drawerNoteInput.value.trim()
      : "";
    el.wonNoteInput.value = drawerNote;
    syncWonChipHighlights();
    if (window.SimpleCRMSalesIntelHub) {
      window.SimpleCRMSalesIntelHub.prepareWonModalCommissionBox(lead);
    }

    el.wonModalBackdrop.hidden = false;
    setTimeout(() => el.wonValueInput.focus(), 60);
  }

  function cancelClosedWonModal() {
    const ctx = state.pendingWonContext;
    state.pendingWonContext = null;
    el.wonModalBackdrop.hidden = true;
    if (ctx) {
      renderTablePage();
    }
  }

  async function submitClosedWonForm(e) {
    e.preventDefault();
    const ctx = state.pendingWonContext;
    if (!ctx) return;
    const lead = state.leadMap.get(ctx.leadId);
    if (!lead) return;

    const dealValue = Math.max(0, Number(el.wonValueInput.value) || 0);
    const dealPackage = el.wonPackageInput.value.trim() || "Gói dịch vụ Tiệm Nail";
    const salonName = el.wonSalonInput.value.trim() || lead.salonName;
    const ownerName = el.wonOwnerInput.value.trim() || lead.ownerName;
    const email = el.wonEmailInput.value.trim() || lead.email || "";
    const extraNote = el.wonNoteInput.value.trim();

    const fullWonNote = `🎉 CHỐT ĐƠN THÀNH CÔNG! Gói: ${dealPackage} — Giá trị HĐ: ${formatCurrencyUSD(dealValue)}${extraNote ? "\nGhi chú: " + extraNote : ""}`;

    const shouldOpenInvoice = Boolean(state.openInvoiceAfterWon);
    state.openInvoiceAfterWon = false;
    state.pendingWonContext = null;
    el.wonModalBackdrop.hidden = true;

    const paymentStatusEl = document.getElementById("wonPaymentStatusSelect");
    const mapsUrlEl = document.getElementById("wonMapsUrlInput");
    const paymentStatus = paymentStatusEl ? paymentStatusEl.value : "Đã thanh toán";
    const googleMapsUrl = mapsUrlEl ? mapsUrlEl.value.trim() : "";

    await executeAutoRoute(lead, "won", {
      explicitNote: fullWonNote,
      incrementCall: lead.status !== "won",
      wonPayload: {
        salonName,
        ownerName,
        email,
        dealValue,
        dealPackage,
        paymentStatus,
        googleMapsUrl,
        handoverNote: extraNote
      }
    });

    if (window.SimpleCRMSalesIntelHub) {
      window.SimpleCRMSalesIntelHub.applyPendingWonCommissionOverride(lead);
      await window.NailCRMDB.putLead(lead);
      window.SimpleCRMSalesIntelHub.onDataChanged();
    }

    if (window.NailFulfillmentBridge) {
      window.NailFulfillmentBridge.pushClosedWonDeal(lead, {
        paymentStatus,
        googleMapsUrl,
        handoverNote: extraNote
      });
      showSimpleToast("🚀 Đã tự động bàn giao hồ sơ chốt sang Cột 1 CRM Vận Hành!");
    }

    if (shouldOpenInvoice) {
      openInvoiceGeneratorModal(lead.id);
    }
  }

  // ==================== SIMPLE MARKETING US - INVOICE GENERATOR WORKSPACE ====================
  function buildInvoiceLeadPayload(lead) {
    if (!lead) return null;
    return {
      leadId: lead.id,
      salonName: lead.salonName || "",
      ownerName: lead.ownerName || "",
      phone: lead.phone || "",
      formattedPhone: lead._formattedPhone || window.NailAreaEngine.formatUSPhone(lead.phone),
      email: lead.email || "",
      region: lead.region || "",
      dealPackage: lead.dealPackage || "",
      dealValue: Number(lead.dealValue) || 0,
      status: lead.status || "raw",
      autoIncrement: true
    };
  }

  function buildStandaloneInvoiceUrl(lead) {
    if (!lead) return "invoice-generator.html";
    const p = new URLSearchParams({
      crm: "1",
      leadId: lead.id,
      salon: lead.salonName || "",
      owner: lead.ownerName || "",
      phone: lead.phone || "",
      fphone: lead._formattedPhone || "",
      email: lead.email || "",
      region: lead.region || "",
      pkg: lead.dealPackage || "",
      val: String(Number(lead.dealValue) || 0),
      status: lead.status || "raw"
    });
    return `invoice-generator.html?${p.toString()}`;
  }

  function dispatchPayloadToInvoiceIframe(payload) {
    if (!payload || !el.invoiceGeneratorFrame) return;
    if (state.invoiceFrameReady && el.invoiceGeneratorFrame.contentWindow) {
      el.invoiceGeneratorFrame.contentWindow.postMessage({
        type: "SIMPLE_CRM_LOAD_LEAD",
        payload
      }, "*");
      state.pendingInvoicePayload = null;
    } else {
      state.pendingInvoicePayload = payload;
    }
  }

  function updateInvoiceLeadBadgeUI(lead) {
    if (!el.invoiceCurrentLeadBadge || !el.btnOpenInvoiceStandalone) return;
    if (lead) {
      const label = lead.salonName
        ? `${lead.salonName} • ${lead._formattedPhone}`
        : `${lead._formattedPhone}${lead.ownerName ? " • " + lead.ownerName : ""}`;
      el.invoiceCurrentLeadBadge.textContent = `💅 ${label}`;
      el.invoiceCurrentLeadBadge.hidden = false;
      el.btnOpenInvoiceStandalone.href = buildStandaloneInvoiceUrl(lead);
    } else {
      el.invoiceCurrentLeadBadge.hidden = true;
      el.btnOpenInvoiceStandalone.href = "invoice-generator.html";
    }
  }

  function openInvoiceGeneratorModal(leadId) {
    if (!el.invoiceModalBackdrop || !el.invoiceGeneratorFrame) return;
    const lead = leadId ? state.leadMap.get(leadId) : null;
    state.activeInvoiceLeadId = lead ? lead.id : null;

    if (!el.invoiceGeneratorFrame.src || el.invoiceGeneratorFrame.src.endsWith("about:blank")) {
      state.invoiceFrameReady = false;
      el.invoiceGeneratorFrame.src = "invoice-generator.html";
    }

    updateInvoiceLeadBadgeUI(lead);
    if (el.invoiceLeadSearchInput) el.invoiceLeadSearchInput.value = "";
    if (el.invoiceLeadDropdown) el.invoiceLeadDropdown.hidden = true;

    if (lead) {
      dispatchPayloadToInvoiceIframe(buildInvoiceLeadPayload(lead));
    }

    el.invoiceModalBackdrop.hidden = false;
  }

  function closeInvoiceGeneratorModal() {
    if (!el.invoiceModalBackdrop) return;
    el.invoiceModalBackdrop.hidden = true;
    if (el.invoiceLeadDropdown) el.invoiceLeadDropdown.hidden = true;
  }

  function renderInvoiceQuickPickerResults(query) {
    if (!el.invoiceLeadDropdown) return;
    const raw = (query || "").trim();
    if (!raw) {
      el.invoiceLeadDropdown.hidden = true;
      return;
    }
    const qLow = raw.toLowerCase();
    const qNorm = removeVietnameseTones(raw);
    const qDigits = raw.replace(/\D/g, "");
    const isDigits = qDigits.length >= 3 && /^[\d\s()+-]+$/.test(raw);

    const hits = [];
    for (let i = 0; i < state.allLeads.length; i++) {
      const l = state.allLeads[i];
      if ((isDigits && l.phone.includes(qDigits)) || l._searchRaw.includes(qLow) || l._searchNorm.includes(qNorm)) {
        hits.push(l);
        if (hits.length >= 10) break;
      }
    }

    if (hits.length === 0) {
      el.invoiceLeadDropdown.innerHTML = `<div class="inv-pick-item"><span class="inv-pick-sub">Không tìm thấy khách hàng khớp "${escapeHtml(raw)}"</span></div>`;
      el.invoiceLeadDropdown.hidden = false;
      return;
    }

    el.invoiceLeadDropdown.innerHTML = hits.map((l) => {
      const title = l.salonName ? `${l.salonName} (${l._formattedPhone})` : l._formattedPhone;
      const sub = [
        l.ownerName ? `👤 ${l.ownerName}` : "",
        l.email ? `✉️ ${l.email}` : "",
        l.region || "",
        STAGES[l.status] ? STAGES[l.status].shortName : ""
      ].filter(Boolean).join(" • ");
      return `
        <button type="button" class="inv-pick-item" data-inv-lead-id="${escapeHtml(l.id)}">
          <div class="inv-pick-top">
            <span>${escapeHtml(title)}</span>
            <span style="color:#1373D6;">Điền vào Invoice →</span>
          </div>
          <div class="inv-pick-sub">${escapeHtml(sub)}</div>
        </button>
      `;
    }).join("");
    el.invoiceLeadDropdown.hidden = false;
  }

  async function handleInvoiceExportedMessage(payload) {
    if (!payload) return;
    let lead = payload.leadId ? state.leadMap.get(payload.leadId) : null;
    if (!lead && payload.clientPhone) {
      const cleanPh = window.NailAreaEngine.normalizeUSPhone(payload.clientPhone);
      if (cleanPh && state.phoneMap.has(cleanPh)) {
        lead = state.phoneMap.get(cleanPh);
      }
    }
    if (!lead) return;

    const nowIso = new Date().toISOString();
    const repName = window.NailCRMDB.getRepName();
    if (payload.clientName && !lead.salonName) lead.salonName = payload.clientName;
    if (payload.clientAttn && !lead.ownerName) lead.ownerName = payload.clientAttn;
    if (payload.clientEmail && !lead.email) lead.email = payload.clientEmail;
    lead.updatedAt = nowIso;
    lead.updatedBy = repName;

    const numericTotal = Number(payload.total !== undefined ? payload.total : payload.totalNumeric) || 0;
    const totalFormatted = "$" + numericTotal.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const summaryPkg = payload.itemsSummary
      || (Array.isArray(payload.items) && payload.items.map((it) => (it && it.title) || "").filter(Boolean).join(", "))
      || "Simple Marketing US";
    if (!Array.isArray(lead.callLogs)) lead.callLogs = [];
    lead.callLogs.unshift({
      id: `log_inv_${Date.now()}`,
      at: nowIso,
      by: repName,
      note: `🧾 Đã tạo Invoice ${payload.invNumber || ""} (${payload.format || "PDF/PNG"}) — Tổng: ${totalFormatted} • Gói: ${summaryPkg}`,
      tags: Array.isArray(lead.tags) ? [...lead.tags] : [],
      stageTo: lead.status,
      isSystemOnly: true
    });

    enrichLeadRuntime(lead);
    await window.NailCRMDB.putLead(lead);
    updateInvoiceLeadBadgeUI(lead);
    renderTablePage();
    if (state.activeDrawerLeadId === lead.id) {
      renderDrawerContent();
    }
  }

  // ==================== HOSTINGER MAIL ENGINE & AUTO-COMPOSED INVOICE EMAIL ====================
  const LS_MAIL_RELAY = "simplecrm_mail_relay_url_v1";
  const LS_MAIL_USER = "simplecrm_mail_user_v1";
  const LS_ONBOARDING_FORM_URL = "simplecrm_onboarding_form_url_v1";
  const LS_ONBOARDING_MAIL_LANG = "simplecrm_onboarding_mail_lang_v1";
  const DEFAULT_ONBOARDING_FORM_URL = "https://sites.google.com/view/simplemarketing-cngngknailsalo/full-page-embed";

  function getOnboardingFormUrl() {
    if (state.mailOnboardingUrlOverride) return state.mailOnboardingUrlOverride;
    const lead = state.mailActiveLeadId ? state.leadMap.get(state.mailActiveLeadId) : null;
    if (lead && lead.lastOnboardingUrl) return lead.lastOnboardingUrl;
    try {
      const saved = (localStorage.getItem(LS_ONBOARDING_FORM_URL) || "").trim();
      if (saved && !/sites\.google\.com\/d\/11Kza-gr3fvyuP4BcOPa7Cpz8lbV3gB8L/i.test(saved)) {
        return saved;
      }
      if (saved) localStorage.setItem(LS_ONBOARDING_FORM_URL, DEFAULT_ONBOARDING_FORM_URL);
    } catch (_) {}
    return DEFAULT_ONBOARDING_FORM_URL;
  }

  function getOnboardingMailLang() {
    try {
      return localStorage.getItem(LS_ONBOARDING_MAIL_LANG) === "en_vi" ? "en_vi" : "en";
    } catch (_) {
      return "en";
    }
  }

  // Link chế độ chỉnh sửa Google Sites (sites.google.com/d/.../edit) KHÔNG mở được với khách hàng
  function isGoogleSitesEditorUrl(url) {
    const u = String(url || "").trim();
    return /sites\.google\.com\/d\//i.test(u) || /\/edit(?:[?#].*)?$/i.test(u);
  }

  function addUsBusinessDays(baseDate, days) {
    const d = new Date(baseDate.getTime());
    let added = 0;
    while (added < days) {
      d.setDate(d.getDate() + 1);
      const wd = d.getDay();
      if (wd !== 0 && wd !== 6) added++;
    }
    return d;
  }

  function buildOnboardingCtaButtonHtml(url, label) {
    const safeUrl = escapeHtml(url);
    return [
      `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:6px 0 4px;"><tr>`,
      `<td style="border-radius:8px;background:#0F766E;">`,
      `<a href="${safeUrl}" data-onboarding-link="1" target="_blank" rel="noopener" style="display:inline-block;padding:12px 26px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;color:#FFFFFF;text-decoration:none;border-radius:8px;">${escapeHtml(label)}</a>`,
      `</td></tr></table>`
    ].join("");
  }

  // Mẫu Email mời khách điền Hồ sơ Setup (Onboarding) — văn phong business chuẩn quốc tế
  function buildOnboardingEmailTemplate(data) {
    const d = data || {};
    const salonClean = cleanDisplaySalonName(d.clientName || d.salonName);
    const hasSalon = salonClean && salonClean !== "your salon";
    const ownerRawName = String(d.clientAttn || d.ownerName || "").trim();
    const rawGreeting = extractEnglishGreetingName(ownerRawName, salonClean);
    const greetingName = (!ownerRawName && !hasSalon) || /your salon/i.test(rawGreeting) ? "Salon Owner" : rawGreeting;
    const viGreeting = greetingName === "Salon Owner" ? "Anh/Chị Chủ tiệm" : `Anh/Chị ${greetingName}`;
    const formUrl = getOnboardingFormUrl();
    const safeUrl = escapeHtml(formUrl);
    const pkgRaw = d.hasExplicitPackage === false ? "" : String(d.dealPackage || "").trim();
    const pkgPhrase = pkgRaw ? `your <strong>${escapeHtml(pkgRaw)}</strong>` : "your service package";
    const includesPos = /pos|combo|6\s*month|12\s*month|6 tháng|12 tháng/i.test(pkgRaw) || !pkgRaw;
    const dueDate = addUsBusinessDays(new Date(), 3);
    const dueEn = dueDate.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    const dueVi = `${String(dueDate.getDate()).padStart(2, "0")}/${String(dueDate.getMonth() + 1).padStart(2, "0")}/${dueDate.getFullYear()}`;

    const subject = hasSalon
      ? `Welcome to Simple Marketing US – Please Complete Your Onboarding Form (${salonClean})`
      : `Welcome to Simple Marketing US – Please Complete Your Onboarding Form`;

    const en = [
      `<div>Dear ${escapeHtml(greetingName)},</div>`,
      `<div><br></div>`,
      `<div>Welcome aboard, and thank you for choosing Simple Marketing US as your growth partner${hasSalon ? ` for <strong>${escapeHtml(salonClean)}</strong>` : ""}. We are delighted to begin work on ${pkgPhrase} and look forward to helping your salon attract more clients.</div>`,
      `<div><br></div>`,
      `<div>To ensure a smooth and timely launch, we kindly ask you to complete our short <strong>Salon Onboarding Form</strong>. It takes approximately 5–10 minutes and provides our setup team with everything required to configure your services accurately.</div>`,
      `<div><br></div>`,
      buildOnboardingCtaButtonHtml(formUrl, "Complete Onboarding Form →"),
      `<div style="font-size:12px;color:#64748B;">If the button does not work, please copy and paste this link into your browser:<br><a href="${safeUrl}" data-onboarding-link="1" target="_blank" rel="noopener">${safeUrl}</a></div>`,
      `<div><br></div>`,
      `<div><strong>To help you complete the form quickly, please have the following ready:</strong></div>`,
      `<div>• Business details: registered business name, address, phone number, and business hours</div>`,
      `<div>• Current service menu and pricing (a clear photo or PDF is perfectly fine)</div>`,
      `<div>• Salon logo, interior/exterior photos, and recent nail design photos</div>`,
      `<div>• Google Business Profile access — we will request Manager access through Google; no password is ever required</div>`,
      includesPos ? `<div>• Shipping address and on-site contact for POS equipment delivery (if your package includes a POS system)</div>` : "",
      `<div><br></div>`,
      `<div><strong>What happens next:</strong></div>`,
      `<div>1. Our onboarding team reviews your submission within one (1) business day and confirms any missing details.</div>`,
      `<div>2. Your dedicated Account Manager contacts you to confirm the launch plan and timeline.</div>`,
      `<div>3. We begin setup and keep you informed of progress at every stage.</div>`,
      `<div><br></div>`,
      `<div>We kindly request that the form be submitted by <strong>${escapeHtml(dueEn)}</strong> so we can keep your launch on schedule.</div>`,
      `<div><br></div>`,
      `<div>All information you provide is kept strictly confidential and used solely for the delivery of your services. For your security, Simple Marketing US will never ask for your email, banking, or Google account passwords.</div>`,
      `<div><br></div>`,
      `<div>Should you have any questions or require assistance completing the form, simply reply to this email or call us at 713-972-6667. We are happy to help.</div>`,
      `<div><br></div>`,
      `<div>We look forward to a successful partnership.</div>`,
      `<div><br></div>`
    ];

    const vi = getOnboardingMailLang() === "en_vi" ? [
      `<div style="border-top:1px solid #E2E8F0;margin:14px 0 10px;"></div>`,
      `<div style="font-size:12px;color:#0F766E;font-weight:bold;letter-spacing:.04em;">BẢN TIẾNG VIỆT</div>`,
      `<div><br></div>`,
      `<div>Kính gửi ${escapeHtml(viGreeting)},</div>`,
      `<div><br></div>`,
      `<div>Simple Marketing US xin cảm ơn Anh/Chị đã tin tưởng lựa chọn chúng tôi đồng hành${hasSalon ? ` cùng <strong>${escapeHtml(salonClean)}</strong>` : ""}. Để việc triển khai ${pkgRaw ? `<strong>${escapeHtml(pkgRaw)}</strong>` : "gói dịch vụ"} diễn ra nhanh chóng và chính xác, kính mong Anh/Chị dành khoảng 5–10 phút điền <strong>Phiếu Thông Tin Setup Tiệm</strong> tại đường link dưới đây:</div>`,
      `<div><br></div>`,
      buildOnboardingCtaButtonHtml(formUrl, "Điền Phiếu Thông Tin Setup →"),
      `<div><br></div>`,
      `<div>Anh/Chị vui lòng chuẩn bị sẵn: thông tin tiệm (tên, địa chỉ, số điện thoại, giờ mở cửa), bảng giá dịch vụ, logo và hình ảnh tiệm${includesPos ? ", địa chỉ nhận máy POS (nếu gói có kèm máy)" : ""}. Với Google Maps, chúng tôi sẽ gửi yêu cầu cấp quyền Quản lý qua Google — <strong>tuyệt đối không cần cung cấp mật khẩu</strong>.</div>`,
      `<div><br></div>`,
      `<div>Kính mong Anh/Chị hoàn tất trước ngày <strong>${escapeHtml(dueVi)}</strong> để đảm bảo tiến độ triển khai. Nếu cần hỗ trợ, Anh/Chị chỉ cần trả lời email này hoặc gọi 713-972-6667.</div>`,
      `<div><br></div>`,
      `<div>Trân trọng cảm ơn Anh/Chị.</div>`,
      `<div><br></div>`
    ] : [];

    const html = en.concat(vi).filter(Boolean).join("") + buildCompanySignatureHtml();
    return { subject, html };
  }

  function extractEnglishGreetingName(ownerRaw, salonRaw) {
    const owner = (ownerRaw || "").trim();
    if (owner) {
      const parenMatch = owner.match(/\(([A-Za-z][A-Za-z\s.'-]{1,24})\)/);
      if (parenMatch) {
        return parenMatch[1].trim().split(/\s+/)[0];
      }
      const stripped = owner
        .replace(/^(chị|chi|anh|cô|co|chú|chu|bác|bac|mr\.?|mrs\.?|ms\.?)\s+/i, "")
        .trim();
      if (stripped) {
        return stripped.split(/\s+/)[0];
      }
    }
    const cleanSalon = (salonRaw || "").replace(/\s*\[MẪU\]\s*/gi, "").trim();
    if (cleanSalon) {
      return `${cleanSalon} Team`;
    }
    return "there";
  }

  function cleanDisplaySalonName(salonRaw) {
    const clean = (salonRaw || "").replace(/\s*\[MẪU\]\s*/gi, "").trim();
    return clean || "your salon";
  }

  function formatInvoiceServiceSummary(items, fallbackPkg) {
    if (Array.isArray(items) && items.length > 0) {
      const valid = items.filter((it) => (it.title && it.title.trim()) || Number(it.rate) > 0);
      if (valid.length > 0) {
        const first = valid[0];
        const rawTitle = (first.title || fallbackPkg || "Digital Marketing Service").trim();
        const baseHeadline = rawTitle
          .split(/\s+-\s+/)[0]
          .replace(/\s+package$/i, "")
          .trim();
        const shortPackageLabel = baseHeadline || rawTitle.replace(/\s+package$/i, "").trim();

        const lines = valid.map((it) => {
          const t = (it.title || "Digital Marketing Service").trim();
          const mainName = t.includes(" - ") && it.description
            ? t.split(/\s+-\s+/)[0].trim()
            : t;
          const desc = (it.description || "").trim().replace(/\.+$/, "");
          return desc ? `${mainName} (${desc})` : t;
        });
        return {
          shortPackageLabel,
          fullServiceLine: lines.join("; ")
        };
      }
    }
    const pkg = (fallbackPkg || "Nail Salon Digital Marketing").trim();
    return {
      shortPackageLabel: pkg.replace(/\s+package$/i, "").trim(),
      fullServiceLine: pkg
    };
  }

  // Xây dựng nội dung Email chuẩn 100% theo mẫu Simple Marketing US (KHÔNG gắn sẵn Link & Mã QR để Sale tự chèn sau)
  function buildAutoInvoiceEmailTemplate(data) {
    const d = data || {};
    const invNumber = (d.invNumber || `INV-${new Date().getFullYear()}-001`).trim();
    const salonClean = cleanDisplaySalonName(d.clientName || d.salonName);
    const greetingName = extractEnglishGreetingName(d.clientAttn || d.ownerName, salonClean);

    const todayUs = new Date().toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
    const invDateStr = d.invDateFormatted || todayUs;
    const invTermsStr = d.invTerms || "Net 7";
    const invDueStr = d.invDueFormatted || todayUs;
    const dueWithTerms = invTermsStr && invTermsStr !== "Custom"
      ? `${invDueStr} (${invTermsStr})`
      : invDueStr;

    const svcInfo = formatInvoiceServiceSummary(d.items, d.dealPackage);
    const amountDueStr = d.amountDueFormatted
      || ("$" + (Number(d.totalNumeric || d.dealValue) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " USD");

    const subject = salonClean && salonClean !== "your salon"
      ? `Invoice ${invNumber} from Simple Marketing US - ${salonClean}`
      : `Invoice ${invNumber} from Simple Marketing US`;

    const html = [
      `<div>Hi ${escapeHtml(greetingName)},</div>`,
      `<div><br></div>`,
      `<div>Thank you for choosing Simple Marketing US for ${escapeHtml(salonClean)}. Please find attached <strong>Invoice ${escapeHtml(invNumber)}</strong> for your ${escapeHtml(svcInfo.shortPackageLabel)} package.</div>`,
      `<div><br></div>`,
      `<div>Invoice Summary</div>`,
      `<div>Invoice Number: ${escapeHtml(invNumber)}</div>`,
      `<div>Invoice Date: ${escapeHtml(invDateStr)}</div>`,
      `<div>Service: ${escapeHtml(svcInfo.fullServiceLine)}</div>`,
      `<div>Amount Due: ${escapeHtml(amountDueStr)}</div>`,
      `<div>Due Date: ${escapeHtml(dueWithTerms)}</div>`,
      `<div><br></div>`,
      `<div>You can complete your payment using either of the two convenient options below:</div>`,
      `<div><br></div>`,
      `<div><strong>Option 1: Pay Online via Payoneer (Card or Bank Debit)</strong></div>`,
      `<div id="mailOption1Slot"><br></div>`,
      `<div><br></div>`,
      `<div><strong>Option 2: ACH Bank Transfer</strong></div>`,
      `<div>Bank Name: Citibank</div>`,
      `<div>Bank Address: 111 Wall Street, New York, NY 10043, USA</div>`,
      `<div>Routing (ABA): 031100209</div>`,
      `<div>SWIFT Code: CITIUS33</div>`,
      `<div>Account Number: 70587840002848875</div>`,
      `<div>Beneficiary Name: Truong Pham Phu</div>`,
      `<div><br></div>`,
      `<div>As noted on the invoice, our service includes no contract, no hidden fees, and no cancellation fees. Once payment is completed, please feel free to reply to this email so we can confirm and get started right away for your salon.</div>`,
      `<div><br></div>`,
      `<div>If you have any questions, please reach out to us at 713-972-6667 or <a href="mailto:info@simplemarketingus.com">info@simplemarketingus.com</a>.</div>`,
      `<div><br></div>`,
      `<div>Best regards,</div>`,
      `<div><br></div>`,
      `<div>Simple Marketing US</div>`,
      `<div>Phone: 713-972-6667</div>`,
      `<div>Email: <a href="mailto:info@simplemarketingus.com">info@simplemarketingus.com</a></div>`,
      `<div>Website: <a href="https://www.simplemarketingus.com">www.simplemarketingus.com</a></div>`
    ].join("");

    return { subject, html, invNumber, amountDueStr };
  }

  function buildCompanySignatureHtml() {
    return [
      `<div>Best regards,</div>`,
      `<div><br></div>`,
      `<div>Simple Marketing US</div>`,
      `<div>Phone: 713-972-6667</div>`,
      `<div>Email: <a href="mailto:info@simplemarketingus.com">info@simplemarketingus.com</a></div>`,
      `<div>Website: <a href="https://www.simplemarketingus.com">www.simplemarketingus.com</a></div>`
    ].join("");
  }

  function buildCrmEmailTemplateByKind(kind, data) {
    if (kind === "invoice") {
      return buildAutoInvoiceEmailTemplate(data);
    }
    if (kind === "onboarding") {
      return buildOnboardingEmailTemplate(data);
    }
    const d = data || {};
    const salonClean = cleanDisplaySalonName(d.clientName || d.salonName);
    const greetingName = extractEnglishGreetingName(d.clientAttn || d.ownerName, salonClean);

    if (kind === "intro") {
      const subject = salonClean && salonClean !== "your salon"
        ? `Simple Marketing US - Salon Growth & Google Review Packages for ${salonClean}`
        : `Simple Marketing US - Digital Marketing & Salon Growth Packages`;
      const html = [
        `<div>Hi ${escapeHtml(greetingName)},</div>`,
        `<div><br></div>`,
        `<div>Thank you for taking a moment to speak with us today! As promised, here is a quick overview of our most popular growth packages tailored for <strong>${escapeHtml(salonClean)}</strong>:</div>`,
        `<div><br></div>`,
        `<div><strong>1. Nail Salon Solution Packages (No Contract, No Hidden Fees):</strong></div>`,
        `<div>• 3-Month Digital Marketing Package — <strong>$397.00 USD</strong> (Google Maps SEO, Social Media Management &amp; Custom Graphic Design)</div>`,
        `<div>• 6-Month Growth Package + Complimentary Ello POS Bundle — <strong>$749.00 USD</strong></div>`,
        `<div>• 12-Month Comprehensive Package + Free Ello POS Bundle — <strong>$1,399.00 USD</strong></div>`,
        `<div><br></div>`,
        `<div><strong>2. Google Business 5-Star Review Growth (Lifetime Non-Drop Warranty):</strong></div>`,
        `<div>• 30 Reviews: <strong>$109.00 USD</strong> | 50 Reviews: <strong>$149.00 USD</strong> | 100 Reviews: <strong>$279.00 USD</strong></div>`,
        `<div><br></div>`,
        `<div>All services come with our guarantee: <strong>no contract, no hidden fees, and no cancellation fees</strong>. Simply reply to this email or call us at 713-972-6667 and let us know which package works best for your salon so we can get started right away!</div>`,
        `<div><br></div>`,
        buildCompanySignatureHtml()
      ].join("");
      return { subject, html };
    }

    if (kind === "followup") {
      const subject = salonClean && salonClean !== "your salon"
        ? `Following up - Simple Marketing US for ${salonClean}`
        : `Following up from Simple Marketing US`;
      const html = [
        `<div>Hi ${escapeHtml(greetingName)},</div>`,
        `<div><br></div>`,
        `<div>I hope you're having a great week at <strong>${escapeHtml(salonClean)}</strong>! I wanted to quickly follow up on the service information / invoice we shared earlier and see if you have any questions before we get started.</div>`,
        `<div><br></div>`,
        `<div>Remember, all of our packages include <strong>no contract, no hidden fees, and no cancellation fees</strong>. Feel free to reply directly to this email or reach us anytime at 713-972-6667.</div>`,
        `<div><br></div>`,
        buildCompanySignatureHtml()
      ].join("");
      return { subject, html };
    }

    // "blank" custom compose
    const subject = salonClean && salonClean !== "your salon"
      ? `Simple Marketing US - ${salonClean}`
      : `Message from Simple Marketing US`;
    const html = [
      `<div>Hi ${escapeHtml(greetingName)},</div>`,
      `<div><br></div>`,
      `<div><br></div>`,
      `<div><br></div>`,
      buildCompanySignatureHtml()
    ].join("");
    return { subject, html };
  }

  function makeEndpointSetFromBase(baseRaw) {
    const base = (baseRaw || "").trim().replace(/\/+$/, "");
    if (!base) return null;
    if (/api\.php$/i.test(base)) {
      return {
        statusUrl: `${base}?action=mail_status`,
        sendUrl: `${base}?action=send_mail`,
        saveCfgUrl: `${base}?action=save_smtp_config`,
        inboxUrl: `${base}?action=mail_inbox`
      };
    }
    return {
      statusUrl: `${base}/api/mail-status`,
      sendUrl: `${base}/api/send-mail`,
      saveCfgUrl: `${base}/api/save-smtp-config`,
      inboxUrl: `${base}/api/mail-inbox`
    };
  }

  async function fetchJsonFast(url, timeoutMs) {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const tid = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs || 2800) : null;
    try {
      const res = await fetch(url, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined });
      if (!res.ok) return null;
      if (!(res.headers.get("content-type") || "").includes("application/json")) return null;
      return await res.json();
    } catch (e) {
      return null;
    } finally {
      if (tid) clearTimeout(tid);
    }
  }

  async function detectHostingerMailBackend() {
    const customRelay = (localStorage.getItem(LS_MAIL_RELAY) || "").trim().replace(/\/+$/, "");
    const defCfg = window.SIMPLECRM_MAIL_DEFAULT || {};
    const defaultHttpsRelay = (defCfg.relayUrl || "").trim().replace(/\/+$/, "");
    const candidates = [];

    if (window.location.protocol !== "file:" && !(window.location.hostname || "").endsWith("github.io")) {
      candidates.push({
        statusUrl: "api.php?action=mail_status",
        sendUrl: "api.php?action=send_mail",
        saveCfgUrl: "api.php?action=save_smtp_config",
        inboxUrl: "api.php?action=mail_inbox"
      });
      candidates.push({
        statusUrl: "/api/mail-status",
        sendUrl: "/api/send-mail",
        saveCfgUrl: "/api/save-smtp-config",
        inboxUrl: "/api/mail-inbox"
      });
    }

    if (customRelay) {
      const ep = makeEndpointSetFromBase(customRelay);
      if (ep) candidates.push(ep);
    }

    candidates.push(makeEndpointSetFromBase("http://127.0.0.1:8895"));
    if (defaultHttpsRelay) {
      candidates.push(makeEndpointSetFromBase(defaultHttpsRelay));
    }

    for (const c of candidates) {
      if (!c) continue;
      const info = await fetchJsonFast(c.statusUrl, 2800);
      if (info && info.ok) {
        state.mailEndpoints = {
          statusUrl: c.statusUrl,
          sendUrl: c.sendUrl,
          saveCfgUrl: c.saveCfgUrl,
          inboxUrl: c.inboxUrl,
          ready: true,
          configured: Boolean(info.configured),
          fromEmail: info.fromEmail || "info@simplemarketingus.com"
        };
        updateMailStatusPillUI();
        return state.mailEndpoints;
      }
    }

    state.mailEndpoints = { statusUrl: "", sendUrl: "", saveCfgUrl: "", inboxUrl: "", ready: false, configured: false, fromEmail: "info@simplemarketingus.com" };
    updateMailStatusPillUI();
    return state.mailEndpoints;
  }

  function updateMailStatusPillUI() {
    if (!el.mailSmtpStatusPill) return;
    const ep = state.mailEndpoints;
    const addr = ep.fromEmail || localStorage.getItem(LS_MAIL_USER) || "info@simplemarketingus.com";
    if (el.mailFromAddressText) el.mailFromAddressText.textContent = addr;

    if (ep.ready && ep.configured) {
      el.mailSmtpStatusPill.className = "mail-smtp-pill";
      el.mailSmtpStatusPill.textContent = `🟢 Hostinger SMTP Sẵn sàng (${addr})`;
    } else if (ep.ready && !ep.configured) {
      el.mailSmtpStatusPill.className = "mail-smtp-pill is-warn";
      el.mailSmtpStatusPill.textContent = `🟡 Cần nhập mật khẩu SMTP (⚙️ Cấu hình)`;
    } else {
      el.mailSmtpStatusPill.className = "mail-smtp-pill is-warn";
      el.mailSmtpStatusPill.textContent = `🟡 Chế độ Copy / Cần kết nối Server SMTP`;
    }
  }

  function renderMailAttachmentChips() {
    if (!el.mailAttachmentsList) return;
    if (!state.mailAttachments || state.mailAttachments.length === 0) {
      el.mailAttachmentsList.innerHTML = `<span class="mail-att-empty">Chưa có file đính kèm (Bấm '🧾 Tạo / Đính kèm Invoice PDF' để tự đính kèm hóa đơn)</span>`;
      return;
    }
    el.mailAttachmentsList.innerHTML = state.mailAttachments.map((att, idx) => `
      <span class="mail-att-chip">
        📄 ${escapeHtml(att.filename)}
        <button type="button" class="mail-att-remove" data-remove-att="${idx}" title="Gỡ file đính kèm này">✕</button>
      </span>
    `).join("");
  }

  function getCurrentMailTemplateData() {
    if (state.mailLastInvoicePayload) return state.mailLastInvoicePayload;
    const lead = state.mailActiveLeadId ? state.leadMap.get(state.mailActiveLeadId) : null;
    if (lead) {
      return {
        clientName: lead.salonName || "",
        clientAttn: lead.ownerName || "",
        clientEmail: lead.email || "",
        dealPackage: lead.dealPackage || "Nail Salon Solution - 6 Months Package",
        hasExplicitPackage: Boolean(String(lead.dealPackage || "").trim()),
        dealValue: lead.dealValue > 0 ? lead.dealValue : 749,
        items: lead.dealPackage
          ? [{ title: lead.dealPackage, description: "", qty: 1, rate: lead.dealValue || 749 }]
          : [
              {
                title: "Nail Salon Solution - 6 Months Package",
                description: "6-Month Digital Marketing & Salon Growth Package + Complimentary Ello POS System Bundle (No Contract)",
                qty: 1,
                rate: 749
              }
            ]
      };
    }
    return {};
  }

  function applyMailTemplateSelection(templateKind) {
    state.mailActiveTemplate = templateKind || "invoice";
    if (el.mailTemplatePills) {
      el.mailTemplatePills.querySelectorAll(".mail-tpl-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.mtpl === state.mailActiveTemplate);
      });
    }
    if (el.saleOption1Toolbar) {
      el.saleOption1Toolbar.hidden = state.mailActiveTemplate !== "invoice";
    }
    if (el.onboardingLinkToolbar) {
      el.onboardingLinkToolbar.hidden = state.mailActiveTemplate !== "onboarding";
      if (state.mailActiveTemplate === "onboarding") {
        if (el.onboardingFormUrlInput) el.onboardingFormUrlInput.value = getOnboardingFormUrl();
        if (el.onboardingMailLangSelect) el.onboardingMailLangSelect.value = getOnboardingMailLang();
        refreshOnboardingLinkWarning();
      }
    }
    const composed = buildCrmEmailTemplateByKind(state.mailActiveTemplate, getCurrentMailTemplateData());
    el.mailSubjectInput.value = composed.subject;
    el.mailEditorContent.innerHTML = composed.html;
  }

  function refreshOnboardingLinkWarning() {
    if (!el.onboardingLinkWarn) return;
    const val = el.onboardingFormUrlInput ? el.onboardingFormUrlInput.value : getOnboardingFormUrl();
    el.onboardingLinkWarn.hidden = !isGoogleSitesEditorUrl(val);
  }

  function saveOnboardingLinkFromToolbar() {
    const raw = (el.onboardingFormUrlInput && el.onboardingFormUrlInput.value || "").trim();
    if (!/^https?:\/\//i.test(raw)) {
      showSimpleToast("⚠️ Link Form Setup phải bắt đầu bằng https://");
      return;
    }
    try { localStorage.setItem(LS_ONBOARDING_FORM_URL, raw); } catch (_) {}
    // Cập nhật link ngay trong thư đang soạn mà không làm mất nội dung Sale đã chỉnh sửa
    if (el.mailEditorContent) {
      el.mailEditorContent.querySelectorAll("a[data-onboarding-link]").forEach((a) => {
        const isPlainUrlText = /^https?:\/\//i.test((a.textContent || "").trim());
        a.setAttribute("href", raw);
        if (isPlainUrlText) a.textContent = raw;
      });
    }
    refreshOnboardingLinkWarning();
    showSimpleToast(isGoogleSitesEditorUrl(raw)
      ? "💾 Đã lưu — Lưu ý: đây vẫn là link chế độ chỉnh sửa, khách sẽ không mở được!"
      : "💾 Đã lưu link Form Setup mặc định & cập nhật vào thư!");
  }

  async function switchMailCenterMode(mode) {
    state.mailActiveMode = mode || "compose";
    if (el.mailCenterTabs) {
      el.mailCenterTabs.querySelectorAll(".mail-mode-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.mmode === state.mailActiveMode);
      });
    }
    const isCompose = state.mailActiveMode === "compose";
    if (el.mailComposePane) el.mailComposePane.hidden = !isCompose;
    if (el.mailModalFooter) el.mailModalFooter.hidden = !isCompose;
    if (el.mailMailboxPane) el.mailMailboxPane.hidden = isCompose;

    if (!isCompose) {
      await loadHostingerMailboxFolder(state.mailActiveMode === "sent" ? "INBOX.Sent" : "INBOX");
    }
  }

  async function loadHostingerMailboxFolder(folderName) {
    if (!el.mailboxItemsContainer || !el.mailboxFolderSummary) return;
    const isSent = folderName === "INBOX.Sent";
    const label = isSent ? "Thư Đã Gửi (Hostinger Sent)" : "Hộp Thư Đến (Hostinger INBOX)";
    el.mailboxFolderSummary.textContent = `⏳ Đang tải ${label} từ info@simplemarketingus.com...`;
    el.mailboxItemsContainer.innerHTML = "";

    if (!state.mailEndpoints.ready) {
      await detectHostingerMailBackend();
    }
    if (!state.mailEndpoints.ready || !state.mailEndpoints.inboxUrl) {
      el.mailboxFolderSummary.textContent = "⚠️ Chưa kết nối được máy chủ IMAP Hostinger trực tiếp.";
      el.mailboxItemsContainer.innerHTML = `<div class="timeline-empty">Hãy khởi chạy máy chủ hoặc bấm nút <strong>🌐 Webmail</strong> góc phải trên để mở hộp thư Hostinger.</div>`;
      return;
    }

    try {
      const sep = state.mailEndpoints.inboxUrl.includes("?") ? "&" : "?";
      const res = await fetch(`${state.mailEndpoints.inboxUrl}${sep}folder=${encodeURIComponent(folderName)}`, { cache: "no-store" });
      const data = await res.json();
      if (!data || !data.ok) {
        el.mailboxFolderSummary.textContent = `❌ ${data && data.error ? data.error : "Không tải được hộp thư."}`;
        return;
      }

      const emails = Array.isArray(data.emails) ? data.emails : [];
      el.mailboxFolderSummary.textContent = `📬 ${label} • Tổng ${Number(data.total || emails.length).toLocaleString("vi-VN")} thư (Hiển thị ${emails.length} thư mới nhất)`;

      if (emails.length === 0) {
        el.mailboxItemsContainer.innerHTML = `<div class="timeline-empty">Hộp thư hiện đang trống.</div>`;
        return;
      }

      el.mailboxItemsContainer.innerHTML = emails.map((em) => {
        const peer = isSent ? `Tới: ${em.to || ""}` : `Từ: ${em.from || ""}`;
        const replyMatch = (em.from || "").match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
        const replyAddr = replyMatch ? replyMatch[1] : "";
        const replyBtn = (!isSent && replyAddr)
          ? `<button type="button" class="btn btn-soft-blue btn-xs" data-reply-email="${escapeHtml(replyAddr)}" data-reply-subj="${escapeHtml(em.subject || "")}">↩ Trả lời</button>`
          : "";
        return `
          <div class="mailbox-item ${!em.seen && !isSent ? "is-unread" : ""}" data-mail-seq="${escapeHtml(String(em.seq || ""))}" data-mail-folder="${escapeHtml(folderName)}">
            <div class="mailbox-item-main">
              <div class="mailbox-subj">${!em.seen && !isSent ? "🔵 " : ""}${escapeHtml(em.subject)}</div>
              <div class="mailbox-meta">
                <strong>${escapeHtml(peer)}</strong>
                <span>• ${escapeHtml(em.date || "")}</span>
              </div>
            </div>
            ${replyBtn}
          </div>
        `;
      }).join("");
    } catch (err) {
      el.mailboxFolderSummary.textContent = `❌ Lỗi tải hộp thư: ${err.message || err}`;
    }
  }

  function renderMailQuickPickerResults(query) {
    if (!el.mailLeadDropdown) return;
    const raw = (query || "").trim();
    if (!raw) {
      el.mailLeadDropdown.hidden = true;
      return;
    }
    const qLow = raw.toLowerCase();
    const qNorm = removeVietnameseTones(raw);
    const qDigits = raw.replace(/\D/g, "");
    const isDigits = qDigits.length >= 3 && /^[\d\s()+-]+$/.test(raw);

    const hits = [];
    for (let i = 0; i < state.allLeads.length; i++) {
      const l = state.allLeads[i];
      if ((isDigits && l.phone.includes(qDigits)) || l._searchRaw.includes(qLow) || l._searchNorm.includes(qNorm)) {
        hits.push(l);
        if (hits.length >= 10) break;
      }
    }

    if (hits.length === 0) {
      el.mailLeadDropdown.innerHTML = `<div class="inv-pick-item"><span class="inv-pick-sub">Không tìm thấy khách hàng khớp "${escapeHtml(raw)}"</span></div>`;
      el.mailLeadDropdown.hidden = false;
      return;
    }

    el.mailLeadDropdown.innerHTML = hits.map((l) => {
      const title = l.salonName ? `${l.salonName} (${l._formattedPhone})` : l._formattedPhone;
      const sub = [
        l.ownerName ? `👤 ${l.ownerName}` : "",
        l.email ? `✉️ ${l.email}` : "Chưa lưu email",
        l.region || ""
      ].filter(Boolean).join(" • ");
      return `
        <button type="button" class="inv-pick-item" data-mail-lead-id="${escapeHtml(l.id)}">
          <div class="inv-pick-top">
            <span>${escapeHtml(title)}</span>
            <span style="color:#673DE6;">Chọn gửi Mail →</span>
          </div>
          <div class="inv-pick-sub">${escapeHtml(sub)}</div>
        </button>
      `;
    }).join("");
    el.mailLeadDropdown.hidden = false;
  }

  async function openHostingerMailModal(opts) {
    const o = opts || {};
    let lead = o.leadId ? state.leadMap.get(o.leadId) : null;
    if (!lead && o.invoicePayload && o.invoicePayload.clientPhone) {
      const cleanPh = window.NailAreaEngine.normalizeUSPhone(o.invoicePayload.clientPhone);
      if (cleanPh && state.phoneMap.has(cleanPh)) {
        lead = state.phoneMap.get(cleanPh);
      }
    }
    state.mailActiveLeadId = lead ? lead.id : null;
    state.mailLastInvoicePayload = o.invoicePayload || null;
    state.mailOnboardingUrlOverride = o.onboardingUrlOverride || "";
    state.mailAttachments = [];

    if (o.invoicePayload && o.invoicePayload.pdfBase64 && o.invoicePayload.pdfFilename) {
      state.mailAttachments.push({
        filename: o.invoicePayload.pdfFilename,
        contentType: "application/pdf",
        base64: o.invoicePayload.pdfBase64
      });
    }

    const wonAndPaid = lead && lead.status === "won" && /đã thanh toán|paid/i.test(String(lead.paymentStatus || ""));
    const defaultTpl = o.template
      || (o.invoicePayload ? "invoice" : (wonAndPaid ? "onboarding" : (lead && lead.status === "won" ? "invoice" : (lead ? "intro" : "invoice"))));

    await switchMailCenterMode(o.mode || "compose");
    applyMailTemplateSelection(defaultTpl);

    const recipientEmail = o.toEmail || (o.invoicePayload && o.invoicePayload.clientEmail) || (lead && lead.email) || "";
    el.mailToInput.value = recipientEmail;
    if (o.subjectOverride) el.mailSubjectInput.value = o.subjectOverride;
    if (el.mailLeadSearchInput) el.mailLeadSearchInput.value = "";
    if (el.mailLeadDropdown) el.mailLeadDropdown.hidden = true;
    el.salePayLinkInput.value = "";
    el.mailSendStatusMsg.hidden = true;
    el.smtpRelayUrlInput.value = localStorage.getItem(LS_MAIL_RELAY) || "";
    el.smtpUserOverrideInput.value = localStorage.getItem(LS_MAIL_USER) || "info@simplemarketingus.com";

    renderMailAttachmentChips();
    el.mailModalBackdrop.hidden = false;

    await detectHostingerMailBackend();
    if (state.mailActiveMode === "compose" && !recipientEmail) {
      setTimeout(() => el.mailToInput.focus(), 60);
    }
  }

  function closeHostingerMailModal() {
    if (el.mailModalBackdrop) el.mailModalBackdrop.hidden = true;
  }

  function insertPaymentLinkIntoOption1() {
    const rawUrl = (el.salePayLinkInput.value || "").trim();
    if (!rawUrl) {
      el.salePayLinkInput.focus();
      showSimpleToast("Hãy dán đường link thanh toán Payoneer / Stripe vào ô trước!");
      return;
    }
    const safeHref = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    let slot = el.mailEditorContent.querySelector("#mailOption1Slot");
    if (!slot) {
      slot = document.createElement("div");
      slot.id = "mailOption1Slot";
      el.mailEditorContent.appendChild(slot);
    }
    // Xóa thẻ <br> trống ban đầu nếu có và chèn link thanh toán xanh chuẩn mẫu
    if (slot.innerHTML.trim() === "<br>") slot.innerHTML = "";
    const linkDiv = document.createElement("div");
    const a = document.createElement("a");
    a.href = safeHref;
    a.target = "_blank";
    a.style.color = "#1373D6";
    a.textContent = safeHref;
    linkDiv.appendChild(a);
    slot.prepend(linkDiv);
    el.salePayLinkInput.value = "";
    showSimpleToast("🔗 Đã chèn Link thanh toán vào dưới mục Option 1!");
  }

  function compressQrImageDataUrl(rawDataUrl, callback) {
    if (!rawDataUrl || !rawDataUrl.startsWith("data:image/")) {
      callback(rawDataUrl);
      return;
    }
    const imgObj = new Image();
    imgObj.onload = () => {
      const maxDim = 420;
      if (imgObj.width <= maxDim && imgObj.height <= maxDim && rawDataUrl.length < 180000) {
        callback(rawDataUrl);
        return;
      }
      const ratio = Math.min(1, maxDim / Math.max(imgObj.width, imgObj.height));
      const w = Math.max(1, Math.round(imgObj.width * ratio));
      const h = Math.max(1, Math.round(imgObj.height * ratio));
      const cvs = document.createElement("canvas");
      cvs.width = w;
      cvs.height = h;
      const ctx = cvs.getContext("2d");
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(imgObj, 0, 0, w, h);
      callback(cvs.toDataURL("image/png"));
    };
    imgObj.onerror = () => callback(rawDataUrl);
    imgObj.src = rawDataUrl;
  }

  function insertQrDataUrlIntoOption1(dataUrl) {
    if (!dataUrl) return;
    compressQrImageDataUrl(dataUrl, (optimizedUrl) => {
      let slot = el.mailEditorContent.querySelector("#mailOption1Slot");
      if (!slot) {
        slot = document.createElement("div");
        slot.id = "mailOption1Slot";
        el.mailEditorContent.appendChild(slot);
      }
      if (slot.innerHTML.trim() === "<br>") slot.innerHTML = "";
      const imgWrap = document.createElement("div");
      imgWrap.style.marginTop = "8px";
      const img = document.createElement("img");
      img.src = optimizedUrl;
      img.alt = "Payment QR Code";
      img.style.width = "180px";
      img.style.height = "auto";
      img.style.display = "block";
      imgWrap.appendChild(img);
      slot.appendChild(imgWrap);
      showSimpleToast("📷 Đã chèn ảnh Mã QR vào dưới mục Option 1!");
    });
  }

  async function copyComposedRichEmail() {
    const htmlContent = el.mailEditorContent.innerHTML;
    const plainContent = el.mailEditorContent.innerText;
    try {
      if (navigator.clipboard && window.ClipboardItem) {
        const item = new ClipboardItem({
          "text/html": new Blob([htmlContent], { type: "text/html" }),
          "text/plain": new Blob([plainContent], { type: "text/plain" })
        });
        await navigator.clipboard.write([item]);
      } else {
        await navigator.clipboard.writeText(plainContent);
      }
      showSimpleToast("📋 Đã copy toàn bộ nội dung Email (giữ nguyên chữ đậm & ảnh QR)!");
    } catch (e) {
      await copyTextWithFeedback(plainContent, el.btnCopyRichEmail, "✓ Đã copy");
    }
  }

  async function sendHostingerEmailNow() {
    const toVal = (el.mailToInput.value || "").trim();
    if (!toVal || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(toVal.split(/[,;]/)[0].trim())) {
      el.mailSendStatusMsg.hidden = false;
      el.mailSendStatusMsg.className = "mail-status-banner is-err";
      el.mailSendStatusMsg.textContent = "⚠️ Vui lòng nhập địa chỉ Email khách hàng hợp lệ ở ô 'Tới (To)'.";
      el.mailToInput.focus();
      return;
    }

    if (!state.mailEndpoints.ready) {
      await detectHostingerMailBackend();
    }
    if (!state.mailEndpoints.ready || !state.mailEndpoints.sendUrl) {
      el.mailSendStatusMsg.hidden = false;
      el.mailSendStatusMsg.className = "mail-status-banner is-err";
      el.mailSendStatusMsg.textContent = "⚠️ Không tìm thấy máy chủ gửi SMTP (server.ps1 hoặc Hosting api.php). Bạn có thể mở ⚙️ Cấu hình SMTP để nhập URL máy chủ hoặc bấm '📋 Copy Nội Dung Email' để dán vào Hostinger Webmail.";
      return;
    }

    const subjectVal = (el.mailSubjectInput.value || "").trim() || "Invoice from Simple Marketing US";
    const htmlBody = el.mailEditorContent.innerHTML;
    const textBody = el.mailEditorContent.innerText;

    el.btnSendHostingerNow.disabled = true;
    const origBtnHtml = el.btnSendHostingerNow.innerHTML;
    el.btnSendHostingerNow.innerHTML = "⏳ Đang gửi qua Hostinger SMTP...";
    el.mailSendStatusMsg.hidden = false;
    el.mailSendStatusMsg.className = "mail-status-banner";
    el.mailSendStatusMsg.textContent = "⏳ Đang kết nối SSL tới smtp.hostinger.com và gửi thư kèm tài liệu đính kèm...";

    try {
      const activeMailLead = state.mailActiveLeadId && state.leadMap.has(state.mailActiveLeadId)
        ? state.leadMap.get(state.mailActiveLeadId)
        : null;
      const reqBody = {
        by: window.NailCRMDB.getRepName(),
        leadId: activeMailLead ? activeMailLead.id : "",
        salonName: activeMailLead ? (activeMailLead.salonName || activeMailLead._formattedPhone || "") : "",
        to: toVal,
        cc: (el.mailCcInput.value || "").trim(),
        bcc: (el.mailBccInput.value || "").trim(),
        subject: subjectVal,
        htmlBody,
        textBody,
        attachments: state.mailAttachments
      };
      const overridePass = (el.smtpPassOverrideInput.value || "").trim();
      const overrideUser = (el.smtpUserOverrideInput.value || "").trim();
      if (overridePass) reqBody.smtpPass = overridePass;
      if (overrideUser) reqBody.smtpUser = overrideUser;

      const jsonBodyStr = JSON.stringify(reqBody);
      let res = null;
      try {
        res = await fetch(state.mailEndpoints.sendUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: jsonBodyStr
        });
      } catch (firstNetErr) {
        // Tự động dò lại máy chủ gửi Mail & thử gửi lại 1 lần nếu kết nối vừa thay đổi/tạm gián đoạn
        el.mailSendStatusMsg.textContent = "🔄 Đang kết nối lại máy chủ gửi Mail Hostinger và thử lại...";
        const freshEp = await detectHostingerMailBackend();
        if (freshEp && freshEp.ready && freshEp.sendUrl) {
          res = await fetch(freshEp.sendUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: jsonBodyStr
          });
        } else {
          throw firstNetErr;
        }
      }
      const data = await res.json();

      if (data && data.ok) {
        const sentSyncNote = data.savedToSent ? " (Đã lưu bản sao vào mục Sent trên Hostinger)" : "";
        el.mailSendStatusMsg.className = "mail-status-banner";
        el.mailSendStatusMsg.textContent = `✅ Đã gửi Email thành công từ ${data.fromEmail || "info@simplemarketingus.com"} tới ${toVal}!${sentSyncNote}`;

        if (window.SimpleCRMSalesIntelHub && window.SimpleCRMSalesIntelHub.registerSentEmailLocal) {
          window.SimpleCRMSalesIntelHub.registerSentEmailLocal({
            serverTracked: Boolean(data.trackId),
            trackId: data.trackId || "",
            leadId: reqBody.leadId,
            salonName: reqBody.salonName,
            to: toVal,
            subject: subjectVal,
            by: reqBody.by
          });
        }

        // Đồng bộ ngược lại Email & ghi nhận vào Timeline khách hàng trong CRM
        if (state.mailActiveLeadId && state.leadMap.has(state.mailActiveLeadId)) {
          const lead = state.leadMap.get(state.mailActiveLeadId);
          const nowIso = new Date().toISOString();
          const repName = window.NailCRMDB.getRepName();
          if (!lead.email) lead.email = toVal.split(/[,;]/)[0].trim();
          if (lead.status === "hot" || lead.status === "warm") {
            lead.lastCaredAt = Date.now();
          }
          lead.updatedAt = nowIso;
          lead.updatedBy = repName;
          const attNote = state.mailAttachments.length > 0
            ? ` (Đính kèm: ${state.mailAttachments.map((a) => a.filename).join(", ")})`
            : "";
          if (!Array.isArray(lead.callLogs)) lead.callLogs = [];
          lead.callLogs.unshift({
            id: `log_mail_${Date.now()}`,
            at: nowIso,
            by: repName,
            note: `✉️ Đã gửi Email Hostinger (${data.fromEmail || "info@simplemarketingus.com"}) tới ${toVal} — Tiêu đề: "${subjectVal}"${attNote}`,
            tags: Array.isArray(lead.tags) ? [...lead.tags] : [],
            stageTo: lead.status
          });
          enrichLeadRuntime(lead);
          await window.NailCRMDB.putLead(lead);
          refreshDashboardAndTabs();
          renderTablePage();
          if (state.activeDrawerLeadId === lead.id) renderDrawerContent();
          if (window.SimpleCRMSlaEngine) window.SimpleCRMSlaEngine.onLeadsChanged();
        }

        showSimpleToast(`✉️ Đã gửi Email thành công tới ${toVal}!`);
        setTimeout(() => {
          closeHostingerMailModal();
        }, 1400);
      } else {
        el.mailSendStatusMsg.className = "mail-status-banner is-err";
        el.mailSendStatusMsg.textContent = `❌ ${data && data.error ? data.error : "Gửi email thất bại. Vui lòng kiểm tra cấu hình SMTP."}`;
      }
    } catch (err) {
      el.mailSendStatusMsg.className = "mail-status-banner is-err";
      el.mailSendStatusMsg.textContent = `❌ Lỗi kết nối tới máy chủ gửi Mail: ${err.message || err}`;
    } finally {
      el.btnSendHostingerNow.disabled = false;
      el.btnSendHostingerNow.innerHTML = origBtnHtml;
    }
  }

  // ==================== CALL COCKPIT SLIDE-OVER DRAWER ====================
  const LS_NOTE_DRAFTS = "nailflow_note_drafts_v1";

  function readAllNoteDrafts() {
    try {
      const raw = localStorage.getItem(LS_NOTE_DRAFTS);
      if (raw) return JSON.parse(raw) || {};
    } catch (e) {}
    return {};
  }

  function saveNoteDraftForLead(leadId, text) {
    if (!leadId) return;
    try {
      const map = readAllNoteDrafts();
      const clean = (text || "").trim();
      if (clean) map[leadId] = clean;
      else delete map[leadId];
      localStorage.setItem(LS_NOTE_DRAFTS, JSON.stringify(map));
    } catch (e) {}
  }

  function getNoteDraftForLead(leadId) {
    if (!leadId) return "";
    const map = readAllNoteDrafts();
    return map[leadId] || "";
  }

  function clearNoteDraftForLead(leadId) {
    saveNoteDraftForLead(leadId, "");
  }

  async function flushActiveEditorsNow() {
    if (!state.activeDrawerLeadId) return false;
    const lead = state.leadMap.get(state.activeDrawerLeadId);
    if (!lead) return false;

    if (el.drawerNoteInput) {
      saveNoteDraftForLead(lead.id, el.drawerNoteInput.value);
    }

    const nextSalon = el.drawerSalonName ? el.drawerSalonName.value.trim() : (lead.salonName || "");
    const nextOwner = el.drawerOwnerName ? el.drawerOwnerName.value.trim() : (lead.ownerName || "");
    const nextEmail = el.drawerEmail ? el.drawerEmail.value.trim() : (lead.email || "");
    const nextRegion = el.drawerRegionInput ? el.drawerRegionInput.value.trim() : (lead.region || "");
    const nextFollow = el.drawerFollowUpInput ? (el.drawerFollowUpInput.value || "") : (lead.followUpAt || "");
    const nextRep = el.drawerAssignedTo ? (el.drawerAssignedTo.value || "") : (lead.assignedTo || "");

    const hasDiff = (
      nextSalon !== (lead.salonName || "") ||
      nextOwner !== (lead.ownerName || "") ||
      nextEmail !== (lead.email || "") ||
      (nextRegion && nextRegion !== (lead.region || "")) ||
      nextFollow !== (lead.followUpAt || "") ||
      (nextRep !== "__ADD_NEW_REP__" && nextRep !== (lead.assignedTo || ""))
    );

    if (hasDiff) {
      lead.salonName = nextSalon;
      lead.ownerName = nextOwner;
      lead.email = nextEmail;
      if (nextRegion) lead.region = nextRegion;
      lead.followUpAt = nextFollow;
      if (nextRep !== "__ADD_NEW_REP__") lead.assignedTo = nextRep;
      lead.updatedAt = new Date().toISOString();
      lead.updatedBy = window.NailCRMDB.getRepName();
      updateDrawerEmailActionVisibility(lead.email);
      enrichLeadRuntime(lead);
      await window.NailCRMDB.putLead(lead);
      renderTablePage();
      return true;
    }
    return false;
  }

  let autoSaveTimerId = null;
  function startTenSecondAutoSaveEngine() {
    if (autoSaveTimerId) clearInterval(autoSaveTimerId);
    const updateAutoSaveBadge = () => {
      const now = new Date();
      const timeStr = `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
      if (el.autoSaveStatusPill) {
        el.autoSaveStatusPill.textContent = `💾 Auto 10s • ${timeStr}`;
        el.autoSaveStatusPill.classList.add("is-flashing");
        setTimeout(() => {
          if (el.autoSaveStatusPill) el.autoSaveStatusPill.classList.remove("is-flashing");
        }, 700);
      }
      if (el.drawerAutosaveHint && state.activeDrawerLeadId) {
        el.drawerAutosaveHint.textContent = `✓ Auto-save 10s • ${timeStr}`;
      }
    };

    const runTick = async () => {
      try {
        await flushActiveEditorsNow();
        if (window.NailCRMDB && window.NailCRMDB.autoSaveHeartbeat) {
          await window.NailCRMDB.autoSaveHeartbeat();
        }
        updateAutoSaveBadge();
      } catch (e) {}
    };

    updateAutoSaveBadge();
    autoSaveTimerId = setInterval(runTick, 10000);

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        flushActiveEditorsNow();
      }
    });
    window.addEventListener("beforeunload", () => {
      if (state.activeDrawerLeadId && el.drawerNoteInput) {
        saveNoteDraftForLead(state.activeDrawerLeadId, el.drawerNoteInput.value);
      }
    });
  }

  async function renderDailyBackupsModalSection() {
    if (!el.dailyBackupsListWrap || !window.NailCRMDB.getDailyBackupsList) return;
    el.dailyBackupsListWrap.innerHTML = `<div class="daily-backup-empty">⏳ Đang tải kho lưu trữ hàng ngày...</div>`;
    try {
      const info = await window.NailCRMDB.getDailyBackupsList();
      const items = (info && Array.isArray(info.backups)) ? info.backups : [];
      if (items.length === 0) {
        el.dailyBackupsListWrap.innerHTML = `<div class="daily-backup-empty">Chưa có bản chụp ngày nào — bấm "💾 Lưu bản hôm nay ngay" để tạo ngay!</div>`;
        return;
      }
      el.dailyBackupsListWrap.innerHTML = items.slice(0, 30).map((b, idx) => {
        const isToday = idx === 0;
        const sizeKb = Math.max(1, Math.round((Number(b.sizeBytes) || 0) / 1024));
        const revStr = b.totalRevenue > 0 ? ` • 💰 ${formatCurrencyUSD(b.totalRevenue)}` : "";
        const gzTag = b.compressed ? ' <span class="daily-today-tag" style="background:#CCFBF1;color:#0F766E;">.json.gz</span>' : "";
        return `
          <div class="daily-backup-row ${isToday ? "is-today" : ""}">
            <div class="daily-backup-meta">
              <strong>📅 Ngày ${escapeHtml(b.date)} ${isToday ? '<span class="daily-today-tag">Mới nhất</span>' : ""}${gzTag}</strong>
              <span>${Number(b.leadsCount || 0).toLocaleString("vi-VN")} khách cập nhật • 🎉 ${Number(b.wonCount || 0)} đơn chốt${revStr} • ${sizeKb} KB</span>
            </div>
            <div class="daily-backup-btns">
              <button type="button" class="btn btn-soft-blue btn-xs" data-dl-daily="${escapeHtml(b.date)}">⬇️ Tải về</button>
              <button type="button" class="btn btn-ghost btn-xs" data-restore-daily="${escapeHtml(b.date)}">♻️ Khôi phục</button>
            </div>
          </div>
        `;
      }).join("");
    } catch (err) {
      el.dailyBackupsListWrap.innerHTML = `<div class="daily-backup-empty">⚠️ Không tải được danh sách backup ngày.</div>`;
    }
  }

  function openCallDrawer(leadId) {
    const lead = state.leadMap.get(leadId);
    if (!lead) return;
    if (state.activeDrawerLeadId && state.activeDrawerLeadId !== leadId && el.drawerNoteInput) {
      saveNoteDraftForLead(state.activeDrawerLeadId, el.drawerNoteInput.value);
    }
    state.activeDrawerLeadId = leadId;
    el.drawerBackdrop.hidden = false;
    el.callDrawer.classList.add("open");
    el.callDrawer.setAttribute("aria-hidden", "false");
    el.drawerNoteInput.value = getNoteDraftForLead(leadId);
    renderDrawerContent();
    renderTablePage();
    if (window.SimpleCRMAISupport) window.SimpleCRMAISupport.notifyDrawerChanged();
  }

  function closeCallDrawer() {
    state.activeDrawerLeadId = null;
    el.drawerBackdrop.hidden = true;
    el.callDrawer.classList.remove("open");
    el.callDrawer.setAttribute("aria-hidden", "true");
    renderTablePage();
    if (window.SimpleCRMAISupport) window.SimpleCRMAISupport.notifyDrawerChanged();
    if (window.SimpleCRMSalesPowerTools) window.SimpleCRMSalesPowerTools.onDrawerClosed();
  }

  function navigateDrawerLead(direction) {
    if (!state.activeDrawerLeadId) return;
    const idx = state.filteredLeads.findIndex((l) => l.id === state.activeDrawerLeadId);
    if (idx === -1) return;
    const targetIdx = idx + direction;
    if (targetIdx >= 0 && targetIdx < state.filteredLeads.length) {
      const neededPage = Math.floor(targetIdx / state.pageSize) + 1;
      if (neededPage !== state.currentPage) {
        state.currentPage = neededPage;
      }
      openCallDrawer(state.filteredLeads[targetIdx].id);
    }
  }

  function updateDrawerEmailActionVisibility(emailVal) {
    const clean = (emailVal || "").trim();
    if (clean) {
      el.drawerEmailActions.hidden = false;
      el.btnSendDrawerEmail.href = `mailto:${encodeURIComponent(clean)}?subject=${encodeURIComponent("Thông tin dịch vụ dành cho Tiệm Nail")}`;
    } else {
      el.drawerEmailActions.hidden = true;
    }
  }

  function renderDrawerContent() {
    const lead = state.leadMap.get(state.activeDrawerLeadId);
    if (!lead) return;

    const area = lead._area || window.NailAreaEngine.lookupAreaInfo(lead.phone);
    const timeInfo = window.NailAreaEngine.getLocalTimeStatus(area.ianaTz, new Date());
    const idxInList = state.filteredLeads.findIndex((l) => l.id === lead.id);

    el.drawerPosLabel.textContent = idxInList !== -1
      ? `Vị trí ${idxInList + 1} / ${state.filteredLeads.length.toLocaleString("vi-VN")}`
      : `#${lead.orderIndex}`;
    el.btnPrevLead.disabled = idxInList <= 0;
    el.btnNextLead.disabled = idxInList === -1 || idxInList >= state.filteredLeads.length - 1;

    el.drawerRawPhone.textContent = lead.phone;
    el.drawerCallCountBadge.textContent = `📞 ${lead.callCount} lần gọi`;
    el.drawerFormattedPhone.textContent = lead._formattedPhone;
    el.drawerRegionInfo.textContent = `${lead.stateCode || area.stateCode} • ${lead.region || area.regionName} • Giờ Mỹ: ${timeInfo.timeText} (${timeInfo.label})`;

    const stCfg = STAGES[lead.status] || STAGES.raw;
    el.drawerCurrentStageBadge.textContent = `${stCfg.icon} ${stCfg.shortName}`;
    el.drawerCurrentStageBadge.className = `stage-badge st-${stCfg.key}`;

    el.drawerCallLink.href = `tel:+1${lead.phone}`;
    el.drawerSmsLink.href = `sms:+1${lead.phone}`;

    el.drawerSalonName.value = lead.salonName || "";
    el.drawerOwnerName.value = lead.ownerName || "";
    el.drawerEmail.value = lead.email || "";
    updateDrawerEmailActionVisibility(lead.email);
    if (el.drawerAssignedTo) {
      populateSalesRepSelects();
      el.drawerAssignedTo.value = lead.assignedTo || "";
    }
    el.drawerRegionInput.value = lead.region || area.regionName || "";
    el.drawerFollowUpInput.value = lead.followUpAt || "";

    if (lead.status === "won") {
      el.drawerDealBox.hidden = false;
      el.drawerDealValueText.textContent = formatCurrencyUSD(lead.dealValue);
      el.drawerDealPkgText.textContent = lead.dealPackage || "";
      const fSlot = document.getElementById("drawerFulfillmentStatusSlot");
      if (fSlot && window.NailFulfillmentBridge) {
        fSlot.innerHTML = window.NailFulfillmentBridge.renderFulfillmentBadgeHtml(lead, false);
      }
    } else {
      el.drawerDealBox.hidden = true;
    }

    const activeTags = new Set(Array.isArray(lead.tags) ? lead.tags : []);
    el.drawerQuickTags.innerHTML = NAIL_QUICK_TAGS
      .map((tag) => {
        const isAct = activeTags.has(tag);
        return `<button type="button" class="qtag-btn ${isAct ? "active" : ""}" data-qtag="${escapeHtml(tag)}">${isAct ? "✓ " : "+ "}${escapeHtml(tag)}</button>`;
      })
      .join("");

    el.drawerStageGrid.innerHTML = STAGE_ORDER
      .map((sk) => {
        const sc = STAGES[sk];
        const curClass = lead.status === sk ? "is-current" : "";
        return `
          <button type="button" class="dstage-btn dstage-${sk} ${curClass}" data-dstage="${sk}">
            <span>${sc.icon} ${escapeHtml(sc.shortName)}</span>
            <span>${lead.status === sk ? "● Hiện tại" : "→"}</span>
          </button>
        `;
      })
      .join("");

    const logs = Array.isArray(lead.callLogs) ? lead.callLogs : [];
    el.drawerLogCountText.textContent = `${logs.length} lịch sử`;
    if (logs.length === 0) {
      el.drawerTimeline.innerHTML = `<div class="timeline-empty">Chưa có lịch sử cuộc gọi nào cho số điện thoại này.</div>`;
    } else {
      el.drawerTimeline.innerHTML = logs
        .map((lg, index) => {
          const callNum = logs.length - index;
          const byWho = lg.by ? ` • Bởi: ${escapeHtml(lg.by)}` : "";
          const stageBadgeText = lg.stageTo && STAGES[lg.stageTo]
            ? `<span>→ ${STAGES[lg.stageTo].icon} ${escapeHtml(STAGES[lg.stageTo].shortName)}</span>`
            : "";
          const tagsHtml = Array.isArray(lg.tags) && lg.tags.length > 0
            ? `<div class="timeline-tags">${lg.tags.map((t) => `<span class="tag-mini">${escapeHtml(t)}</span>`).join("")}</div>`
            : "";
          return `
            <div class="timeline-item">
              <div class="timeline-meta">
                <strong>Lần #${callNum} • ${formatDateTimeVN(lg.at)}${byWho}</strong>
                ${stageBadgeText}
              </div>
              <div class="timeline-note">${escapeHtml(lg.note)}</div>
              ${tagsHtml}
            </div>
          `;
        })
        .join("");
    }
    if (window.SimpleCRMSalesPowerTools) {
      window.SimpleCRMSalesPowerTools.onDrawerRendered(lead);
    }
    if (window.SimpleCRMSlaEngine) {
      window.SimpleCRMSlaEngine.renderDrawerSlaSection(lead);
    }
    if (window.SimpleCRMRingCentralAIRecorder) {
      window.SimpleCRMRingCentralAIRecorder.renderDrawerAiRecorderSection(lead);
    }
    if (window.SimpleCRMSalesIntelHub) {
      window.SimpleCRMSalesIntelHub.renderDrawerRiskAndEmailBanner(lead);
      window.SimpleCRMSalesIntelHub.renderDrawerWonCommissionLine(lead);
    }
    if (window.SimpleCRMGrowthEngine) {
      window.SimpleCRMGrowthEngine.renderDrawerGrowthSection(lead);
    }
    if (window.SimpleCRMPostCallMacros) {
      window.SimpleCRMPostCallMacros.renderDrawerMacros(lead);
    }
  }

  async function saveDrawerFieldAuto() {
    const lead = state.leadMap.get(state.activeDrawerLeadId);
    if (!lead) return;
    lead.salonName = el.drawerSalonName.value.trim();
    lead.ownerName = el.drawerOwnerName.value.trim();
    lead.email = el.drawerEmail.value.trim();
    lead.region = el.drawerRegionInput.value.trim();
    lead.updatedAt = new Date().toISOString();
    lead.updatedBy = window.NailCRMDB.getRepName();
    updateDrawerEmailActionVisibility(lead.email);
    enrichLeadRuntime(lead);
    await window.NailCRMDB.putLead(lead);

    el.drawerAutosaveHint.textContent = "✓ Đã lưu tự động";
    el.drawerAutosaveHint.classList.add("saved");
    setTimeout(() => {
      if (el.drawerAutosaveHint) {
        el.drawerAutosaveHint.textContent = "Tự động lưu";
        el.drawerAutosaveHint.classList.remove("saved");
      }
    }, 1400);

    renderTablePage();
  }

  async function toggleQuickTagOnActiveLead(tagText) {
    const lead = state.leadMap.get(state.activeDrawerLeadId);
    if (!lead) return;
    if (!Array.isArray(lead.tags)) lead.tags = [];
    const idx = lead.tags.indexOf(tagText);
    if (idx >= 0) {
      lead.tags.splice(idx, 1);
    } else {
      lead.tags.push(tagText);
      const curNote = el.drawerNoteInput.value;
      if (!curNote.includes(tagText)) {
        el.drawerNoteInput.value = curNote ? `${curNote.trim()} • ${tagText}` : tagText;
      }
      if (tagText === "Gọi lại đầu tuần" && !el.drawerFollowUpInput.value) {
        applyFollowUpPreset("monday");
      }
      if (tagText === "Xin gửi Email" && !lead.email) {
        el.drawerEmail.focus();
      }
    }
    lead.updatedAt = new Date().toISOString();
    lead.updatedBy = window.NailCRMDB.getRepName();
    enrichLeadRuntime(lead);
    await window.NailCRMDB.putLead(lead);
    populateDynamicFilterOptions();
    renderDrawerContent();
    renderTablePage();
  }

  function applyFollowUpPreset(preset) {
    const now = new Date();
    if (preset === "clear") {
      el.drawerFollowUpInput.value = "";
      saveFollowUpFromDrawer();
      return;
    }
    let target = new Date(now.getTime());
    if (preset === "1m") {
      target = new Date(now.getTime() + 60 * 1000);
    } else if (preset === "30m") {
      target = new Date(now.getTime() + 30 * 60000);
    } else if (preset === "2h") {
      target = new Date(now.getTime() + 120 * 60000);
    } else if (preset === "tomorrow") {
      target.setDate(target.getDate() + 1);
      target.setHours(9, 30, 0, 0);
    } else if (preset === "monday") {
      const day = target.getDay();
      const diffToMonday = day === 0 ? 1 : 8 - day;
      target.setDate(target.getDate() + diffToMonday);
      target.setHours(9, 30, 0, 0);
    }
    el.drawerFollowUpInput.value = toLocalDatetimeInputValue(target);
    saveFollowUpFromDrawer();
  }

  async function saveFollowUpFromDrawer() {
    const lead = state.leadMap.get(state.activeDrawerLeadId);
    if (!lead) return;
    const nextVal = el.drawerFollowUpInput.value || "";
    if (nextVal && window.NailPushReminder) {
      window.NailPushReminder.clearNotificationHistoryForLead(lead.id);
      // Tự động hỏi quyền thông báo đẩy lần đầu khi Sale đặt lịch hẹn gọi lại
      if (window.NailPushReminder.getStatus().permission === "default") {
        window.NailPushReminder.requestPermission();
      }
    }
    lead.followUpAt = nextVal;
    lead.updatedAt = new Date().toISOString();
    lead.updatedBy = window.NailCRMDB.getRepName();
    enrichLeadRuntime(lead);
    await window.NailCRMDB.putLead(lead);
    refreshDashboardAndTabs();
    applyFiltersAndRender();
    if (nextVal) {
      showSimpleToast(`🔔 Đã đặt Thông báo đẩy nhắc gọi lại lúc ${formatDateTimeVN(nextVal)}`);
    }
  }

  async function snoozeLeadCallback(leadId, minutes) {
    const lead = state.leadMap.get(leadId);
    if (!lead) return;
    const nextDate = new Date(Date.now() + (minutes || 10) * 60000);
    lead.followUpAt = toLocalDatetimeInputValue(nextDate);
    lead.updatedAt = new Date().toISOString();
    lead.updatedBy = window.NailCRMDB.getRepName();
    if (window.NailPushReminder) {
      window.NailPushReminder.clearNotificationHistoryForLead(lead.id);
    }
    enrichLeadRuntime(lead);
    await window.NailCRMDB.putLead(lead);
    refreshDashboardAndTabs();
    applyFiltersAndRender();
    if (state.activeDrawerLeadId === lead.id) renderDrawerContent();
    showSimpleToast(`💤 Đã hoãn lịch gọi lại thêm ${minutes || 10} phút cho ${lead.salonName || lead._formattedPhone}`);
  }

  async function saveManualCallLogFromDrawer() {
    const lead = state.leadMap.get(state.activeDrawerLeadId);
    if (!lead) return;
    const noteText = el.drawerNoteInput.value.trim();
    const followVal = el.drawerFollowUpInput.value || "";

    if (!noteText && (!lead.tags || lead.tags.length === 0) && !followVal) {
      el.drawerNoteInput.focus();
      showSimpleToast("Hãy nhập nội dung ghi chú hoặc bấm chọn 1 Thẻ ghi chú nhanh!");
      return;
    }

    const nowIso = new Date().toISOString();
    const repName = window.NailCRMDB.getRepName();
    if (followVal !== lead.followUpAt && window.NailPushReminder) {
      window.NailPushReminder.clearNotificationHistoryForLead(lead.id);
    }
    if (!lead.assignedTo) {
      lead.assignedTo = repName;
    }
    lead.followUpAt = followVal;
    lead.callCount = (Number(lead.callCount) || 0) + 1;
    lead.lastCalledAt = nowIso;
    if (lead.status === "hot" || lead.status === "warm") {
      lead.lastCaredAt = Date.now();
    }
    lead.updatedAt = nowIso;
    lead.updatedBy = repName;

    const finalNote = noteText || `Ghi nhận cuộc gọi (${lead.tags.join(", ") || "Đã đặt lịch hẹn"})`;
    if (!Array.isArray(lead.callLogs)) lead.callLogs = [];
    lead.callLogs.unshift({
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      at: nowIso,
      by: repName,
      note: finalNote,
      tags: Array.isArray(lead.tags) ? [...lead.tags] : [],
      stageTo: lead.status
    });

    el.drawerNoteInput.value = "";
    clearNoteDraftForLead(lead.id);
    if (window.SimpleCRMSalesPowerTools) {
      window.SimpleCRMSalesPowerTools.invalidateLeadNba(lead.id);
    }
    enrichLeadRuntime(lead);
    await window.NailCRMDB.putLead(lead);

    refreshDashboardAndTabs();
    applyFiltersAndRender();
    renderDrawerContent();
    if (window.SimpleCRMSlaEngine) {
      window.SimpleCRMSlaEngine.onLeadsChanged();
    }
    showSimpleToast(`✓ Đã lưu lịch sử cuộc gọi #${lead.callCount} cho ${lead._formattedPhone}`);
  }

  // ==================== PUSH NOTIFICATION MODAL UI ====================
  function renderPushStatusUI(status) {
    if (!status) return;
    const isGranted = status.permission === "granted" && status.enabled;
    el.btnOpenPushModal.classList.toggle("is-granted", isGranted);
    el.pushBtnLabel.textContent = isGranted ? "Thông báo: Bật" : "Thông báo đẩy";

    el.chkPushEnabled.checked = Boolean(status.enabled);
    el.chkPushSound.checked = Boolean(status.soundEnabled);
    el.chkPushPre5.checked = Boolean(status.preAlert5Min);

    if (status.permission === "granted") {
      el.pushPermBox.classList.add("perm-granted");
      el.pushPermTitle.textContent = "✅ Đã cấp quyền Thông báo đẩy Trình duyệt / Windows";
      el.pushPermDesc.textContent = "Hệ thống sẽ tự động bắn thông báo ra góc màn hình máy tính và phát chuông khi đến giờ gọi lại.";
      el.btnRequestPushPerm.hidden = true;
    } else if (status.permission === "denied") {
      el.pushPermBox.classList.remove("perm-granted");
      el.pushPermTitle.textContent = "⚠️ Trình duyệt đang chặn quyền Thông báo ngoài màn hình";
      el.pushPermDesc.textContent = "Hệ thống vẫn luôn bật Thẻ cảnh báo nổi & Chuông báo ngay trong trang CRM. Bạn có thể mở khóa biểu tượng ổ khóa trên thanh địa chỉ trình duyệt.";
      el.btnRequestPushPerm.hidden = true;
    } else {
      el.pushPermBox.classList.remove("perm-granted");
      el.pushPermTitle.textContent = "🔔 Cho phép Thông báo đẩy ra ngoài màn hình máy tính";
      el.pushPermDesc.textContent = "Bấm 'Cấp Quyền Ngay' để nhận thông báo hẹn gọi lại kể cả khi bạn đang mở tab khác hoặc phần mềm gọi điện.";
      el.btnRequestPushPerm.hidden = false;
    }
  }

  // ==================== ONLINE SHARE & MULTI-USER SYNC UI ====================
  function renderSyncBadge({ mode, label }) {
    if (!el.dbStatusBadge) return;
    if (mode === "local") {
      el.dbStatusBadge.innerHTML = `<span class="dot-live"></span> IndexedDB Bền Vững`;
    } else {
      el.dbStatusBadge.innerHTML = `<span class="dot-live"></span> 🌐 ${escapeHtml(label || "Online Sync")}`;
    }
  }

  async function openShareOnlineModal() {
    await window.NailCRMDB.refreshServerInfo();
    const syncInfo = window.NailCRMDB.getSyncState();
    const shareUrl = window.NailCRMDB.buildShareableLink();

    el.shareCurrentLinkInput.value = shareUrl;
    el.cloudDbUrlInput.value = (syncInfo.cloudConfig && syncInfo.cloudConfig.dbUrl) || "";
    el.cloudRoomInput.value = (syncInfo.cloudConfig && syncInfo.cloudConfig.room) || "nailflow-7445-main";
    const isFbConnected = Boolean(syncInfo.mode === "firebase" && syncInfo.cloudConfig.dbUrl);
    el.btnDisconnectCloudRoom.hidden = !isFbConnected;
    if (el.btnPushAll7445Cloud) el.btnPushAll7445Cloud.hidden = !isFbConnected;
    el.cloudStatusMsg.hidden = true;

    if (syncInfo.mode === "firebase") {
      el.shareLivePill.textContent = `🟢 Đang kết nối Cloud Room (${syncInfo.cloudConfig.room})`;
      el.shareCurrentLinkHint.textContent = "✨ Đường link này đã gắn sẵn mã phòng Cloud! Ai bấm vào link cũng sẽ tự động đồng bộ trực tiếp với bạn.";
    } else if (syncInfo.mode === "server_php") {
      el.shareLivePill.textContent = "🟢 Đang chạy Online 24/7 trên Hosting";
      el.shareCurrentLinkHint.textContent = "✨ Gửi trực tiếp link này cho đồng nghiệp — mọi cập nhật được đồng bộ thời gian thực qua Hosting.";
    } else if (syncInfo.mode === "server_ps") {
      const srv = syncInfo.serverInfo || {};
      if (srv.publicUrl) {
        el.shareLivePill.textContent = "🟢 Đang mở Link HTTPS Công Khai (Tunnel)";
        el.shareCurrentLinkHint.textContent = "✨ Link HTTPS quốc tế đang hoạt động! Copy gửi qua Zalo/Messenger cho bất kỳ ai dùng chung ngay.";
      } else {
        el.shareLivePill.textContent = "🟢 Đang chạy Máy Chủ Đồng Bộ Cục Bộ";
        el.shareCurrentLinkHint.textContent = "💡 Để lấy link HTTPS gửi cho người ở xa qua Internet, hãy nháy đúp file Tao-Link-Online-Chia-Se.bat (Cách 1 bên dưới).";
      }
      if (srv.lanUrl || srv.lanIp) {
        el.lanShareBox.hidden = false;
        el.lanShareUrlText.textContent = srv.lanUrl || `http://${srv.lanIp}:8895/`;
      } else {
        el.lanShareBox.hidden = true;
      }
    } else {
      el.shareLivePill.textContent = "⚪ Đang mở Offline (Chưa bật đồng bộ mạng)";
      el.shareCurrentLinkHint.textContent = "Chọn 1 trong 3 cách bên dưới để chia sẻ đường link Online cho nhiều người cùng làm việc.";
      el.lanShareBox.hidden = true;
    }

    el.shareModalBackdrop.hidden = false;
  }

  function handleRemoteDeltaArrived({ upserted, deletedIds }) {
    if (deletedIds && deletedIds.length > 0) {
      const delSet = new Set(deletedIds);
      state.allLeads = state.allLeads.filter((l) => !delSet.has(l.id));
    }

    if (upserted && upserted.length > 0) {
      for (const rLead of upserted) {
        const existing = state.leadMap.get(rLead.id);
        if (existing) {
          for (const k of Object.keys(existing)) {
            if (!k.startsWith("_")) delete existing[k];
          }
          Object.assign(existing, rLead);
          enrichLeadRuntime(existing);
        } else {
          enrichLeadRuntime(rLead);
          state.allLeads.push(rLead);
        }
      }
    }

    rebuildLookupMaps();
    refreshDashboardAndTabs();
    populateDynamicFilterOptions();

    // Không ghi đè nếu người dùng đang gõ trực tiếp vào ô inline-input trên bảng
    const activeEl = document.activeElement;
    const isInlineEditing = activeEl && activeEl.classList && activeEl.classList.contains("inline-input");
    if (!isInlineEditing) {
      applyFiltersAndRender();
    }

    if (state.activeDrawerLeadId) {
      if (!state.leadMap.has(state.activeDrawerLeadId)) {
        closeCallDrawer();
      } else {
        const isTypingInDrawer = activeEl && el.callDrawer.contains(activeEl) && (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA");
        if (!isTypingInDrawer) {
          renderDrawerContent();
        }
      }
    }

    if (window.NailPushReminder) {
      window.NailPushReminder.scanScheduledCallbacks();
    }
    if (window.SimpleCRMSlaEngine) {
      window.SimpleCRMSlaEngine.onLeadsChanged();
    }
  }

  // ==================== THÊM MỚI 1 KHÁCH HÀNG ====================
  async function handleAddNewLead(e) {
    e.preventDefault();
    const cleanPhone = window.NailAreaEngine.normalizeUSPhone(el.newLeadPhone.value);
    if (cleanPhone.length < 9) {
      showSimpleToast("Vui lòng nhập số điện thoại hợp lệ (10 chữ số Mỹ)!");
      el.newLeadPhone.focus();
      return;
    }

    if (state.phoneMap.has(cleanPhone)) {
      const exist = state.phoneMap.get(cleanPhone);
      el.addLeadModalBackdrop.hidden = true;
      state.activeTab = exist.status;
      state.searchQuery = cleanPhone;
      el.searchInput.value = cleanPhone;
      applyFiltersAndRender();
      openCallDrawer(exist.id);
      showSimpleToast(`SĐT ${exist._formattedPhone} đã có sẵn tại ${STAGES[exist.status].shortName}!`);
      return;
    }

    const maxOrder = state.allLeads.reduce((m, item) => Math.max(m, item.orderIndex || 0), 7445);
    const nowIso = new Date().toISOString();
    const repName = window.NailCRMDB.getRepName();
    const initNote = el.newLeadNote.value.trim();
    const stage = el.newLeadStage.value || "raw";

    const assignedToVal = el.newLeadAssignee ? el.newLeadAssignee.value.trim() : "";
    if (assignedToVal) {
      await ensureRepInTeam(assignedToVal);
    }

    const newLead = window.NailCRMDB.createLeadFromPhone(cleanPhone, maxOrder + 1, {
      salonName: el.newLeadSalon.value.trim(),
      ownerName: el.newLeadOwner.value.trim(),
      email: el.newLeadEmail.value.trim(),
      assignedTo: assignedToVal,
      status: stage,
      updatedAt: nowIso,
      updatedBy: repName,
      callCount: initNote ? 1 : 0,
      lastCalledAt: initNote ? nowIso : "",
      callLogs: initNote
        ? [{ id: `log_${Date.now()}`, at: nowIso, by: repName, note: initNote, tags: [], stageTo: stage }]
        : []
    });

    enrichLeadRuntime(newLead);
    state.allLeads.push(newLead);
    state.leadMap.set(newLead.id, newLead);
    state.phoneMap.set(newLead.phone, newLead);

    await window.NailCRMDB.putLead(newLead);
    el.addLeadModalBackdrop.hidden = true;
    el.addLeadForm.reset();

    if (state.activeTab !== "follow") {
      state.activeTab = stage;
    }
    refreshDashboardAndTabs([stage, "follow"]);
    populateDynamicFilterOptions();
    applyFiltersAndRender();
    showSimpleToast(`✓ Đã thêm khách hàng mới ${newLead._formattedPhone}${assignedToVal ? " • Sale: " + assignedToVal : ""}`);
  }

  // ==================== MODAL QUẢN LÝ ĐỘI SALE & CHIA DATA HÀNG LOẠT ====================
  function openTeamModal() {
    renderTeamModalContent();
    el.teamModalBackdrop.hidden = false;
  }

  function renderTeamModalContent() {
    const curRep = window.NailCRMDB.getRepName();
    const metrics = computeSalesTeamMetrics();
    const { team, byRep, unassignedRaw } = metrics;

    if (el.unassignedRawCountText) {
      el.unassignedRawCountText.textContent = unassignedRaw.toLocaleString("vi-VN");
    }
    populateSalesRepSelects();

    const rows = team.map((rep) => {
      const st = byRep[rep] || { totalAssigned: 0, active: 0, dueToday: 0, hotWarm: 0, won: 0, wonRevenue: 0 };
      const isMe = rep === curRep;
      const meBadge = isMe
        ? ` <span class="tag-mini" style="background:#DCFCE7;color:#15803D;font-weight:800;">Đang dùng</span>`
        : "";
      const switchMeBtn = !isMe
        ? `<button type="button" class="btn btn-ghost btn-xs" data-team-action="set-active-me" data-rep="${escapeHtml(rep)}" title="Chuyển tài khoản làm việc hiện tại sang tên ${escapeHtml(rep)}">👤 Chọn làm tôi</button>`
        : "";
      const removeBtn = team.length > 1 && st.totalAssigned === 0 && !isMe
        ? `<button type="button" class="btn btn-ghost btn-xs" data-team-action="remove-rep" data-rep="${escapeHtml(rep)}" title="Xóa tên nhân viên này khỏi danh sách">✕</button>`
        : "";

      return `
        <tr>
          <td><strong>👩‍💼 ${escapeHtml(rep)}</strong>${meBadge}</td>
          <td><strong>${st.totalAssigned.toLocaleString("vi-VN")}</strong> khách <span style="color:#64748B;font-size:11.5px;">(${st.active.toLocaleString("vi-VN")} đang chăm)</span></td>
          <td>${st.dueToday > 0 ? `<strong style="color:#B45309;">⏰ ${st.dueToday}</strong>` : "0"}</td>
          <td>${st.hotWarm > 0 ? `<strong style="color:#EA580C;">🔥 ${st.hotWarm}</strong>` : "0"}</td>
          <td>${st.won > 0 ? `<strong style="color:#047857;">🎉 ${st.won} (${formatCurrencyUSD(st.wonRevenue)})</strong>` : "0"}</td>
          <td>
            <div class="team-row-actions">
              <button type="button" class="btn btn-soft-blue btn-xs" data-team-action="open-follow" data-rep="${escapeHtml(rep)}">🎯 Xem &amp; Follow</button>
              ${switchMeBtn}
              ${removeBtn}
            </div>
          </td>
        </tr>
      `;
    });

    el.teamRosterTableBody.innerHTML = rows.join("");
  }

  async function handleAddNewSalesRepSubmit(e) {
    e.preventDefault();
    const rawName = el.newRepNameInput.value.trim();
    if (!rawName) return;
    const savedName = await ensureRepInTeam(rawName);
    el.newRepNameInput.value = "";
    populateDynamicFilterOptions();
    renderTeamModalContent();
    applyFiltersAndRender();
    if (el.bulkAssignRepSelect) {
      el.bulkAssignRepSelect.value = savedName;
    }
    showSimpleToast(`➕ Đã thêm nhân viên "${savedName}" vào Đội Sale!`);
  }

  async function executeBulkAssignLeads() {
    const qty = Math.max(1, Math.min(7500, parseInt(el.bulkAssignQty.value, 10) || 50));
    const targetRep = (el.bulkAssignRepSelect.value || "").trim();
    if (!targetRep) {
      showSimpleToast("Vui lòng chọn Nhân viên Sale nhận Data!");
      return;
    }

    const candidates = state.allLeads
      .filter((l) => l.status === "raw" && !l.assignedTo && !l.isDemo)
      .sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0));

    if (candidates.length === 0) {
      showSimpleToast("Hiện không còn SĐT nào chưa gán Sale trong Kho Data Mới!");
      return;
    }

    const picked = candidates.slice(0, qty);
    const nowIso = new Date().toISOString();
    const byRep = window.NailCRMDB.getRepName();

    el.btnExecuteBulkAssign.disabled = true;
    el.btnExecuteBulkAssign.textContent = "⏳ Đang giao...";

    for (const l of picked) {
      l.assignedTo = targetRep;
      l.updatedAt = nowIso;
      l.updatedBy = byRep;
      enrichLeadRuntime(l);
    }

    await window.NailCRMDB.putLeadsBatch(picked);

    el.btnExecuteBulkAssign.disabled = false;
    el.btnExecuteBulkAssign.textContent = "✅ Giao Data Ngay";

    refreshDashboardAndTabs(["follow"]);
    populateDynamicFilterOptions();
    renderTeamModalContent();
    applyFiltersAndRender();
    showSimpleToast(`✅ Đã giao ${picked.length.toLocaleString("vi-VN")} SĐT mới cho ${targetRep} Take Care!`);
  }

  // ==================== SMART IMPORT CSV / EXCEL (CÓ NHẬN DIỆN EMAIL) ====================
  function parseSimpleCSV(text) {
    const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n").filter((l) => l.trim().length > 0);
    return lines.map((line) => {
      const cells = [];
      let cur = "";
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          inQuotes = !inQuotes;
        } else if ((ch === "," || ch === ";" || ch === "\t") && !inQuotes) {
          cells.push(cur.trim());
          cur = "";
        } else {
          cur += ch;
        }
      }
      cells.push(cur.trim());
      return cells;
    });
  }

  async function handleImportFileSelected(file) {
    if (!file) return;
    try {
      let matrix = [];
      if (!/\.txt$/i.test(file.name) && !window.XLSX && window.SimpleCRMLazyLoader) {
        showSimpleToast("⏳ Đang nạp bộ đọc file Excel/CSV...");
        await window.SimpleCRMLazyLoader.ensureXlsxLoaded();
      }
      if (window.XLSX && !/\.txt$/i.test(file.name)) {
        const buf = await file.arrayBuffer();
        const wb = window.XLSX.read(buf, { type: "array" });
        const firstSheet = wb.Sheets[wb.SheetNames[0]];
        matrix = window.XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: "" });
      } else {
        const text = await file.text();
        matrix = parseSimpleCSV(text);
      }

      matrix = matrix.filter((row) => Array.isArray(row) && row.some((cell) => String(cell).trim() !== ""));
      if (matrix.length === 0) {
        showSimpleToast("File rỗng hoặc không đọc được dữ liệu!");
        return;
      }

      const firstRow = matrix[0].map((c) => String(c).trim());
      const firstCellDigits = window.NailAreaEngine.normalizeUSPhone(firstRow[0]);
      const isFirstRowData = firstCellDigits.length === 10 && /^\+?1?[\d\s().-]+$/.test(firstRow[0]);

      let headers = [];
      let dataRows = [];
      if (isFirstRowData) {
        headers = firstRow.map((_, idx) => `Cột ${String.fromCharCode(65 + idx)}`);
        dataRows = matrix;
      } else {
        headers = firstRow.map((h, idx) => h || `Cột ${String.fromCharCode(65 + idx)}`);
        dataRows = matrix.slice(1);
      }

      state.importParsed = { fileName: file.name, headers, dataRows };
      autoDetectColumnsAndRenderPreview();
    } catch (err) {
      showSimpleToast("Lỗi đọc file: " + (err.message || "Định dạng không hợp lệ"));
    }
  }

  function autoDetectColumnsAndRenderPreview() {
    const parsed = state.importParsed;
    if (!parsed) return;
    const { fileName, headers, dataRows } = parsed;

    let guessPhone = -1;
    let guessSalon = -1;
    let guessOwner = -1;
    let guessEmail = -1;
    let guessRegion = -1;
    let guessNote = -1;
    let guessAssignee = -1;

    headers.forEach((h, idx) => {
      const norm = removeVietnameseTones(h);
      if (guessPhone === -1 && /(sdt|so dien thoai|dien thoai|phone|cell|mobile|tel)/.test(norm)) guessPhone = idx;
      else if (guessEmail === -1 && /(email|e-mail|mail|thu dien tu)/.test(norm)) guessEmail = idx;
      else if (guessAssignee === -1 && /(sale|nhan vien|phu trach|takecare|take care|pic|assignee)/.test(norm)) guessAssignee = idx;
      else if (guessSalon === -1 && /(tiem|salon|shop|spa|ten tiem|business)/.test(norm)) guessSalon = idx;
      else if (guessOwner === -1 && /(chu|owner|khach|ten chu|contact|name)/.test(norm)) guessOwner = idx;
      else if (guessRegion === -1 && /(khu vuc|bang|tieu bang|state|city|region|area|dia chi)/.test(norm)) guessRegion = idx;
      else if (guessNote === -1 && /(ghi chu|note|comment|lich su)/.test(norm)) guessNote = idx;
    });

    if (guessPhone === -1) {
      let bestCol = 0;
      let bestHits = 0;
      const sampleCount = Math.min(25, dataRows.length);
      for (let c = 0; c < headers.length; c++) {
        let hits = 0;
        for (let r = 0; r < sampleCount; r++) {
          const d = window.NailAreaEngine.normalizeUSPhone(dataRows[r] ? dataRows[r][c] : "");
          if (d.length === 10) hits++;
        }
        if (hits > bestHits) {
          bestHits = hits;
          bestCol = c;
        }
      }
      guessPhone = bestCol;
    }

    const buildOpts = (selectedIdx, allowEmpty) => {
      let html = allowEmpty ? `<option value="-1">-- Bỏ qua / Tự động --</option>` : "";
      headers.forEach((h, idx) => {
        html += `<option value="${idx}" ${idx === selectedIdx ? "selected" : ""}>${escapeHtml(h)}</option>`;
      });
      return html;
    };

    el.mapColPhone.innerHTML = buildOpts(guessPhone, false);
    el.mapColSalon.innerHTML = buildOpts(guessSalon, true);
    el.mapColOwner.innerHTML = buildOpts(guessOwner, true);
    el.mapColEmail.innerHTML = buildOpts(guessEmail, true);
    el.mapColRegion.innerHTML = buildOpts(guessRegion, true);
    el.mapColNote.innerHTML = buildOpts(guessNote, true);
    if (el.mapColAssignee) {
      el.mapColAssignee.innerHTML = buildOpts(guessAssignee, true);
    }

    el.importFileSummary.innerHTML = `✅ Đã đọc file <strong>${escapeHtml(fileName)}</strong>: Phát hiện <strong>${dataRows.length.toLocaleString("vi-VN")}</strong> dòng dữ liệu &amp; <strong>${headers.length}</strong> cột.`;

    const sampleRows = dataRows.slice(0, 5);
    let tbl = `<table class="preview-mini-table"><thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>`;
    for (const r of sampleRows) {
      tbl += `<tr>${headers.map((_, ci) => `<td>${escapeHtml(r[ci] !== undefined ? r[ci] : "")}</td>`).join("")}</tr>`;
    }
    tbl += `</tbody></table>`;
    el.importSampleTableWrap.innerHTML = tbl;

    el.importPreviewArea.hidden = false;
    el.btnConfirmImport.disabled = false;
  }

  async function executeImportConfirmed() {
    const parsed = state.importParsed;
    if (!parsed) return;

    const colPhone = parseInt(el.mapColPhone.value, 10);
    const colSalon = parseInt(el.mapColSalon.value, 10);
    const colOwner = parseInt(el.mapColOwner.value, 10);
    const colEmail = parseInt(el.mapColEmail.value, 10);
    const colRegion = parseInt(el.mapColRegion.value, 10);
    const colNote = parseInt(el.mapColNote.value, 10);
    const colAssignee = el.mapColAssignee ? parseInt(el.mapColAssignee.value, 10) : -1;
    const dupMode = el.importDuplicateMode.value;

    el.btnConfirmImport.disabled = true;
    el.btnConfirmImport.textContent = "⏳ Đang xử lý Import...";

    let maxOrder = state.allLeads.reduce((m, item) => Math.max(m, item.orderIndex || 0), 7445);
    const nowIso = new Date().toISOString();
    const repName = window.NailCRMDB.getRepName();
    const toSave = [];
    const importedReps = new Set();
    let addedCount = 0;
    let mergedCount = 0;
    let skippedDup = 0;
    let invalidCount = 0;

    for (let i = 0; i < parsed.dataRows.length; i++) {
      const row = parsed.dataRows[i];
      const phone10 = window.NailAreaEngine.normalizeUSPhone(row[colPhone]);
      if (phone10.length !== 10) {
        invalidCount++;
        continue;
      }

      const salonVal = colSalon >= 0 && row[colSalon] ? String(row[colSalon]).trim() : "";
      const ownerVal = colOwner >= 0 && row[colOwner] ? String(row[colOwner]).trim() : "";
      const emailVal = colEmail >= 0 && row[colEmail] ? String(row[colEmail]).trim() : "";
      const regionVal = colRegion >= 0 && row[colRegion] ? String(row[colRegion]).trim() : "";
      const noteVal = colNote >= 0 && row[colNote] ? String(row[colNote]).trim() : "";
      const assigneeVal = colAssignee >= 0 && row[colAssignee] ? String(row[colAssignee]).trim() : "";
      if (assigneeVal) importedReps.add(assigneeVal);

      if (state.phoneMap.has(phone10)) {
        if (dupMode === "merge") {
          const exist = state.phoneMap.get(phone10);
          let changed = false;
          if (salonVal && !exist.salonName) { exist.salonName = salonVal; changed = true; }
          if (ownerVal && !exist.ownerName) { exist.ownerName = ownerVal; changed = true; }
          if (emailVal && !exist.email) { exist.email = emailVal; changed = true; }
          if (assigneeVal && !exist.assignedTo) { exist.assignedTo = assigneeVal; changed = true; }
          if (regionVal && (!exist.region || exist.region.includes("Chưa xác định"))) { exist.region = regionVal; changed = true; }
          if (noteVal) {
            if (!Array.isArray(exist.callLogs)) exist.callLogs = [];
            exist.callLogs.unshift({ id: `log_imp_${Date.now()}_${i}`, at: nowIso, by: repName, note: `[Import] ${noteVal}`, tags: [], stageTo: exist.status });
            changed = true;
          }
          if (changed) {
            exist.updatedAt = nowIso;
            exist.updatedBy = repName;
            enrichLeadRuntime(exist);
            toSave.push(exist);
            mergedCount++;
          } else {
            skippedDup++;
          }
        } else {
          skippedDup++;
        }
        continue;
      }

      maxOrder++;
      const newLead = window.NailCRMDB.createLeadFromPhone(phone10, maxOrder, {
        salonName: salonVal,
        ownerName: ownerVal,
        email: emailVal,
        assignedTo: assigneeVal,
        region: regionVal || undefined,
        status: "raw",
        updatedAt: nowIso,
        updatedBy: repName,
        callLogs: noteVal
          ? [{ id: `log_imp_${Date.now()}_${i}`, at: nowIso, by: repName, note: noteVal, tags: [], stageTo: "raw" }]
          : []
      });
      enrichLeadRuntime(newLead);
      state.allLeads.push(newLead);
      state.leadMap.set(newLead.id, newLead);
      state.phoneMap.set(newLead.phone, newLead);
      toSave.push(newLead);
      addedCount++;
    }

    for (const rName of importedReps) {
      await ensureRepInTeam(rName);
    }

    if (toSave.length > 0) {
      await window.NailCRMDB.putLeadsBatch(toSave);
    }

    el.btnConfirmImport.disabled = false;
    el.btnConfirmImport.textContent = "📥 Bắt Đầu Import Dữ Liệu";
    el.importModalBackdrop.hidden = true;
    state.importParsed = null;
    el.importPreviewArea.hidden = true;
    el.importFileInput.value = "";

    refreshDashboardAndTabs(["raw"]);
    populateDynamicFilterOptions();
    applyFiltersAndRender();

    showSimpleToast(
      `✓ Import hoàn tất: Thêm mới ${addedCount.toLocaleString("vi-VN")}, cập nhật ${mergedCount.toLocaleString("vi-VN")}, bỏ qua ${skippedDup.toLocaleString("vi-VN")} trùng${invalidCount ? `, ${invalidCount} dòng không phải SĐT 10 số` : ""}.`
    );
  }

  // ==================== EXPORT EXCEL (.XLSX) & CSV (CÓ CỘT EMAIL) ====================
  function openExportModal() {
    el.exportAllCount.textContent = state.allLeads.length.toLocaleString("vi-VN");
    el.exportTabName.textContent = STAGES[state.activeTab].shortName;
    el.exportTabCount.textContent = state.filteredLeads.length.toLocaleString("vi-VN");
    const contacted = state.allLeads.filter((l) => l.status !== "raw" || l.callCount > 0 || l.salonName || l.email).length;
    el.exportContactedCount.textContent = contacted.toLocaleString("vi-VN");
    el.exportModalBackdrop.hidden = false;
  }

  function getLeadsForExportScope() {
    const scopeEl = document.querySelector('input[name="exportScope"]:checked');
    const scope = scopeEl ? scopeEl.value : "all";
    if (scope === "current_tab") {
      return state.filteredLeads;
    }
    if (scope === "contacted_only") {
      return state.allLeads.filter((l) => l.status !== "raw" || l.callCount > 0 || l.salonName || l.email);
    }
    return [...state.allLeads].sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0));
  }

  function buildExportRows(leads) {
    return leads.map((l, idx) => {
      const area = l._area || window.NailAreaEngine.lookupAreaInfo(l.phone);
      const stCfg = STAGES[l.status] || STAGES.raw;
      const latestNote = l.callLogs && l.callLogs.length > 0 ? l.callLogs[0].note : "";
      const fullHistory = Array.isArray(l.callLogs)
        ? l.callLogs.map((lg) => `[${formatDateTimeVN(lg.at)}${lg.by ? " - " + lg.by : ""}] ${lg.note}`).join(" | ")
        : "";
      return {
        "STT": l.isDemo ? `DEMO_${idx + 1}` : l.orderIndex,
        "Số điện thoại": l.phone,
        "Định dạng Mỹ": l._formattedPhone,
        "Tên tiệm Nail": l.salonName || "",
        "Tên chủ tiệm": l.ownerName || "",
        "Email khách hàng": l.email || "",
        "Sale Take Care": l.assignedTo || "",
        "Mã Bang": l.stateCode || area.stateCode,
        "Mã ZIP": l.zipCode || "",
        "Địa chỉ": l.address || "",
        "Khu vực / Tiểu bang": l.region || area.regionName,
        "Múi giờ": area.tzShort,
        "Mức độ tiềm năng": stCfg.shortName,
        "Số lần gọi": l.callCount || 0,
        "Thẻ Quick Tags": Array.isArray(l.tags) ? l.tags.join(", ") : "",
        "Lịch hẹn gọi lại": l.followUpAt ? formatDateTimeVN(l.followUpAt) : "",
        "Giá trị HĐ ($)": l.dealValue || 0,
        "Gói dịch vụ chốt": l.dealPackage || "",
        "Người cập nhật": l.updatedBy || "",
        "Ghi chú gần nhất": latestNote,
        "Toàn bộ lịch sử gọi": fullHistory
      };
    });
  }

  function exportToCSV() {
    const leads = getLeadsForExportScope();
    const rows = buildExportRows(leads);
    if (rows.length === 0) {
      showSimpleToast("Không có dữ liệu nào để xuất!");
      return;
    }
    const headers = Object.keys(rows[0]);
    const csvLines = [headers.join(",")];
    for (const r of rows) {
      const line = headers
        .map((h) => {
          const val = String(r[h] !== undefined ? r[h] : "").replace(/"/g, '""');
          return `"${val}"`;
        })
        .join(",");
      csvLines.push(line);
    }
    const blob = new Blob(["\uFEFF" + csvLines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    triggerDownload(blob, `Simple_CRM_Backup_${getLocalTodayDateStr()}.csv`);
    el.exportModalBackdrop.hidden = true;
    showSimpleToast(`✓ Đã xuất ${rows.length.toLocaleString("vi-VN")} khách hàng ra file CSV!`);
  }

  async function exportToXLSX() {
    if (!window.XLSX && window.SimpleCRMLazyLoader) {
      showSimpleToast("⏳ Đang nạp bộ xuất file Excel (.XLSX)...");
      await window.SimpleCRMLazyLoader.ensureXlsxLoaded();
    }
    if (!window.XLSX) {
      exportToCSV();
      return;
    }
    const leads = getLeadsForExportScope();
    const rows = buildExportRows(leads);
    if (rows.length === 0) {
      showSimpleToast("Không có dữ liệu nào để xuất!");
      return;
    }

    const wb = window.XLSX.utils.book_new();
    const wsLeads = window.XLSX.utils.json_to_sheet(rows);
    wsLeads["!cols"] = [
      { wch: 8 }, { wch: 14 }, { wch: 16 }, { wch: 26 }, { wch: 18 }, { wch: 26 },
      { wch: 9 }, { wch: 30 }, { wch: 9 }, { wch: 18 }, { wch: 11 },
      { wch: 28 }, { wch: 18 }, { wch: 14 }, { wch: 32 }, { wch: 15 }, { wch: 38 }, { wch: 52 }
    ];
    window.XLSX.utils.book_append_sheet(wb, wsLeads, "Danh_Sach_Khach_Hang");

    const summaryRows = STAGE_ORDER.map((sk) => {
      const count = state.allLeads.filter((l) => l.status === sk).length;
      return {
        "Trang Pipeline": `${STAGES[sk].step} - ${STAGES[sk].shortName}`,
        "Số lượng khách": count,
        "Tỷ trọng (%)": state.allLeads.length ? ((count / state.allLeads.length) * 100).toFixed(2) + "%" : "0%"
      };
    });
    const wsSummary = window.XLSX.utils.json_to_sheet(summaryRows);
    wsSummary["!cols"] = [{ wch: 32 }, { wch: 16 }, { wch: 15 }];
    window.XLSX.utils.book_append_sheet(wb, wsSummary, "Thong_Ke_Pipeline");

    const teamMetrics = computeSalesTeamMetrics();
    const repRows = teamMetrics.team.map((rep) => {
      const st = teamMetrics.byRep[rep] || { totalAssigned: 0, active: 0, dueToday: 0, hotWarm: 0, won: 0, wonRevenue: 0 };
      return {
        "Nhân viên Sale": rep,
        "Tổng khách phụ trách": st.totalAssigned,
        "Đang Follow (Active)": st.active,
        "Hẹn gọi hôm nay": st.dueToday,
        "Khách Hot + Warm": st.hotWarm,
        "Số đơn Closed Won": st.won,
        "Tổng doanh thu ($)": st.wonRevenue
      };
    });
    const wsTeam = window.XLSX.utils.json_to_sheet(repRows);
    wsTeam["!cols"] = [{ wch: 22 }, { wch: 20 }, { wch: 20 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 20 }];
    window.XLSX.utils.book_append_sheet(wb, wsTeam, "Thong_Ke_Doi_Sale");

    window.XLSX.writeFile(wb, `Simple_CRM_Backup_${getLocalTodayDateStr()}.xlsx`);
    el.exportModalBackdrop.hidden = true;
    showSimpleToast(`✓ Đã xuất ${rows.length.toLocaleString("vi-VN")} khách hàng ra file Excel (.xlsx)!`);
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  // ==================== QUẢN LÝ DATA MẪU DEMO & RESET ====================
  async function removeDemoLeadsOnly() {
    const demoIds = state.allLeads.filter((l) => l.isDemo).map((l) => l.id);
    if (demoIds.length === 0) {
      showSimpleToast("Hiện tại không còn dữ liệu Mẫu nào — Kho đang chứa 100% dữ liệu thật!");
      return;
    }
    await window.NailCRMDB.deleteLeadsByIds(demoIds);
    await window.NailCRMDB.setMeta("include_demo", false);
    state.allLeads = state.allLeads.filter((l) => !l.isDemo);
    rebuildLookupMaps();
    if (state.activeDrawerLeadId && demoIds.includes(state.activeDrawerLeadId)) {
      closeCallDrawer();
    }
    refreshDashboardAndTabs();
    populateDynamicFilterOptions();
    applyFiltersAndRender();
    el.dataToolsModalBackdrop.hidden = true;
    showSimpleToast(`🧹 Đã xóa ${demoIds.length} khách Mẫu! Hệ thống hiện giữ chuẩn ${state.allLeads.length.toLocaleString("vi-VN")} SĐT thật.`);
  }

  async function deleteLeadTicketConfirm(leadId) {
    const lead = state.leadMap.get(leadId);
    if (!lead) return;
    const label = lead.salonName
      ? `${lead.salonName} (${lead._formattedPhone})`
      : lead._formattedPhone;
    const ok = window.confirm(
      `Bạn có chắc chắn muốn XÓA TICKET "${label}" không?\n\nTicket này sẽ bị xóa khỏi danh sách CRM và tự động gỡ khỏi CRM Nội Bộ ngay lập tức.`
    );
    if (!ok) return;

    if (window.NailFulfillmentBridge && typeof window.NailFulfillmentBridge.revokeClosedWonDeal === "function") {
      window.NailFulfillmentBridge.revokeClosedWonDeal(lead);
    }

    const oldStage = lead.status || "raw";
    await window.NailCRMDB.deleteLeadsByIds([lead.id]);
    state.allLeads = state.allLeads.filter((l) => l.id !== lead.id);
    rebuildLookupMaps();

    if (state.activeDrawerLeadId === lead.id) {
      closeCallDrawer();
    }

    refreshDashboardAndTabs([oldStage, "follow"]);
    populateDynamicFilterOptions();
    applyFiltersAndRender();
    showSimpleToast(`🗑️ Đã xóa ticket "${label}" & tự động gỡ khỏi CRM Nội Bộ!`);
  }

  async function restoreDemoLeads() {
    showSimpleToast("ℹ️ Tính năng nạp dữ liệu Mẫu Demo đã được tắt theo cài đặt hệ thống.");
  }

  async function factoryResetDatabase() {
    const ok = window.confirm(
      "Bạn có chắc chắn muốn khôi phục toàn bộ kho dữ liệu về trạng thái ban đầu (7.445 SĐT gốc tại Trang 1)? Mọi ghi chú thử nghiệm chưa Export sẽ bị xóa."
    );
    if (!ok) return;
    el.dataToolsModalBackdrop.hidden = true;
    el.bootLoader.hidden = false;
    el.bootStatus.textContent = "Đang khôi phục 7.445 SĐT gốc...";
    el.bootProgressBar.style.width = "20%";

    await window.NailCRMDB.clearAllLeads();
    await window.NailCRMDB.setMeta("seeded_v1", false);
    const fresh = await window.NailCRMDB.initAndSeedIfEmpty((done, total) => {
      el.bootProgressBar.style.width = `${Math.round((done / total) * 100)}%`;
    });

    state.allLeads = fresh;
    state.activeTab = "raw";
    state.currentPage = 1;
    state.hideDemoBanner = false;
    rebuildLookupMaps();
    refreshDashboardAndTabs();
    populateDynamicFilterOptions();
    applyFiltersAndRender();
    el.bootLoader.hidden = true;
    showSimpleToast("🔄 Đã khôi phục kho dữ liệu 7.445 SĐT về mặc định ban đầu!");
  }

  async function syncAllModulesFromOnlineNow() {
    try {
      await window.NailCRMDB.forceFullBidirectionalSync();
      const freshAll = await window.NailCRMDB.getAllLeads();
      state.allLeads = freshAll;
      rebuildLookupMaps();
      if (window.NailCRMDB.pullMediaLibrary) {
        const refreshedMedia = await window.NailCRMDB.pullMediaLibrary();
        state.mediaFolders = refreshedMedia.folders || state.mediaFolders;
        state.mediaItems = refreshedMedia.items || state.mediaItems;
        updateGalleryHeaderCount();
      }
      if (window.SimpleCRMSalesKB && typeof window.SimpleCRMSalesKB.syncWithServer === "function") {
        window.SimpleCRMSalesKB.syncWithServer().catch(() => {});
      }
      refreshDashboardAndTabs();
      populateDynamicFilterOptions();
      applyFiltersAndRender();
      if (state.activeDrawerLeadId && state.leadMap.has(state.activeDrawerLeadId)) {
        renderDrawerContent();
      }
    } catch (e) {}
  }

  // ==================== EVENT BINDINGS ====================
  function bindEvents() {
    // Đổi tên / Đăng nhập tài khoản Nhân viên Sale khi mở trang web mới hoặc làm việc chung qua Link Online
    el.btnRepName.addEventListener("click", async () => {
      const current = window.NailCRMDB.getRepName();
      const next = window.prompt("Đăng nhập / Chọn tên Nhân viên Sale của bạn (VD: Leon, Sully...) — Hệ thống sẽ đồng bộ ngay toàn bộ dữ liệu mới nhất:", current);
      if (next !== null) {
        const saved = window.NailCRMDB.setRepName(next);
        await ensureRepInTeam(saved);
        el.repNameText.textContent = saved;
        if (window.SimpleCRMSalesPowerTools) window.SimpleCRMSalesPowerTools.onRepChanged();
        await syncAllModulesFromOnlineNow();
        showSimpleToast(`👤 Đã đăng nhập tài khoản Sale: ${saved} & đồng bộ dữ liệu mới nhất!`);
      }
    });

    // Quản lý Đội Sale & Chia Data Modal
    if (el.btnOpenTeamModal) {
      el.btnOpenTeamModal.addEventListener("click", openTeamModal);
    }
    if (el.btnFollowManageTeam) {
      el.btnFollowManageTeam.addEventListener("click", openTeamModal);
    }
    const closeTeamModal = () => { el.teamModalBackdrop.hidden = true; };
    if (el.btnCloseTeamModal) el.btnCloseTeamModal.addEventListener("click", closeTeamModal);
    if (el.btnDoneTeamModal) el.btnDoneTeamModal.addEventListener("click", closeTeamModal);
    if (el.addRepForm) el.addRepForm.addEventListener("submit", handleAddNewSalesRepSubmit);
    if (el.btnExecuteBulkAssign) el.btnExecuteBulkAssign.addEventListener("click", executeBulkAssignLeads);

    if (el.teamRosterTableBody) {
      el.teamRosterTableBody.addEventListener("click", async (e) => {
        const btn = e.target.closest("[data-team-action]");
        if (!btn) return;
        const act = btn.dataset.teamAction;
        const rep = btn.dataset.rep;
        if (act === "open-follow" && rep) {
          el.teamModalBackdrop.hidden = true;
          openFollowWorkspaceForRep(rep, "active");
        } else if (act === "set-active-me" && rep) {
          const saved = window.NailCRMDB.setRepName(rep);
          el.repNameText.textContent = saved;
          state.followSelectedRep = saved;
          await syncAllModulesFromOnlineNow();
          renderTeamModalContent();
          showSimpleToast(`👤 Đã chọn làm việc dưới tên: ${saved} & đồng bộ dữ liệu mới nhất!`);
        } else if (act === "remove-rep" && rep) {
          const nextTeam = window.NailCRMDB.getSalesTeam().filter((r) => r !== rep);
          await window.NailCRMDB.saveSalesTeam(nextTeam);
          populateDynamicFilterOptions();
          renderTeamModalContent();
          applyFiltersAndRender();
          showSimpleToast(`Đã xóa "${rep}" khỏi danh sách Đội Sale.`);
        }
      });
    }

    // Nút mở nhanh "Khách Của Tôi" & sự kiện trong khu vực Sale Xem Lại & Follow
    if (el.btnQuickOpenFollowMy) {
      el.btnQuickOpenFollowMy.addEventListener("click", () => {
        openFollowWorkspaceForRep(window.NailCRMDB.getRepName(), "active");
      });
    }

    if (el.followRepCards) {
      el.followRepCards.addEventListener("click", (e) => {
        const card = e.target.closest("[data-frep]");
        if (!card) return;
        state.followSelectedRep = card.dataset.frep;
        state.currentPage = 1;
        applyFiltersAndRender();
      });
    }

    if (el.followSubTabs) {
      el.followSubTabs.addEventListener("click", (e) => {
        const subBtn = e.target.closest("[data-fsub]");
        if (!subBtn) return;
        state.followSubFilter = subBtn.dataset.fsub;
        state.currentPage = 1;
        applyFiltersAndRender();
      });
    }

    if (el.saleFollowHub) {
      el.saleFollowHub.querySelectorAll(".sf-kpi-box[data-fsub]").forEach((box) => {
        box.addEventListener("click", () => {
          state.followSubFilter = box.dataset.fsub;
          state.currentPage = 1;
          applyFiltersAndRender();
        });
      });
    }

    // Push Notifications Modal
    el.btnOpenPushModal.addEventListener("click", () => {
      if (window.NailPushReminder) renderPushStatusUI(window.NailPushReminder.getStatus());
      el.pushModalBackdrop.hidden = false;
    });
    const closePushModal = () => { el.pushModalBackdrop.hidden = true; };
    el.btnClosePushModal.addEventListener("click", closePushModal);
    el.btnDonePushModal.addEventListener("click", closePushModal);

    el.btnRequestPushPerm.addEventListener("click", async () => {
      if (!window.NailPushReminder) return;
      const perm = await window.NailPushReminder.requestPermission();
      renderPushStatusUI(window.NailPushReminder.getStatus());
      if (perm === "granted") {
        showSimpleToast("🔔 Đã bật Thông báo đẩy ngoài màn hình thành công!");
      }
    });

    el.chkPushEnabled.addEventListener("change", () => {
      window.NailPushReminder.updateSettings({ enabled: el.chkPushEnabled.checked });
    });
    el.chkPushSound.addEventListener("change", () => {
      window.NailPushReminder.updateSettings({ soundEnabled: el.chkPushSound.checked });
    });
    el.chkPushPre5.addEventListener("change", () => {
      window.NailPushReminder.updateSettings({ preAlert5Min: el.chkPushPre5.checked });
    });
    el.btnTestPushNow.addEventListener("click", async () => {
      const sample = state.filteredLeads[0] || state.allLeads[0];
      await window.NailPushReminder.sendTestNotification(sample);
      showSimpleToast("🔔 Đã bắn thử Thông báo đẩy & Chuông nhắc hẹn!");
    });

    // Share Online Modal
    el.btnOpenShareModal.addEventListener("click", openShareOnlineModal);
    const closeShareModal = () => { el.shareModalBackdrop.hidden = true; };
    el.btnCloseShareModal.addEventListener("click", closeShareModal);
    el.btnDoneShareModal.addEventListener("click", closeShareModal);

    el.btnCopyShareLink.addEventListener("click", () => {
      copyTextWithFeedback(el.shareCurrentLinkInput.value, el.btnCopyShareLink, "✓ Đã Copy Link!");
    });

    el.btnSyncNowManual.addEventListener("click", async () => {
      el.btnSyncNowManual.textContent = "⏳ Đang đồng bộ...";
      await flushActiveEditorsNow();
      await window.NailCRMDB.forceFullBidirectionalSync();
      const freshAll = await window.NailCRMDB.getAllLeads();
      state.allLeads = freshAll;
      rebuildLookupMaps();
      refreshDashboardAndTabs();
      populateDynamicFilterOptions();
      applyFiltersAndRender();
      if (window.NailCRMDB.pullMediaLibrary) {
        const refreshedMedia = await window.NailCRMDB.pullMediaLibrary();
        state.mediaFolders = refreshedMedia.folders || state.mediaFolders;
        state.mediaItems = refreshedMedia.items || state.mediaItems;
        updateGalleryHeaderCount();
        if (el.galleryModalBackdrop && !el.galleryModalBackdrop.hidden) {
          renderGalleryFolders();
          renderGalleryGrid();
        }
      }
      el.btnSyncNowManual.textContent = "🔄 Đồng bộ ngay";
      showSimpleToast("✅ Đã đồng bộ dữ liệu 2 chiều mới nhất!");
    });

    // Nút bấm nhỏ trên cùng: Đồng bộ dữ liệu Realtime 2 chiều & Tải lại trang ngay lập tức
    if (el.btnTopQuickSyncReload) {
      el.btnTopQuickSyncReload.addEventListener("click", async () => {
        el.btnTopQuickSyncReload.disabled = true;
        if (el.topSyncSpinIcon) el.topSyncSpinIcon.classList.add("is-spinning");
        if (el.topSyncBtnLabel) el.topSyncBtnLabel.textContent = "Đang đồng bộ...";
        try {
          await flushActiveEditorsNow();
          await window.NailCRMDB.forceFullBidirectionalSync();
        } catch (err) {}
        showSimpleToast("✅ Đã đồng bộ dữ liệu mới nhất — Đang tải lại trang...");
        setTimeout(() => {
          window.location.reload();
        }, 280);
      });
    }

    el.btnConnectCloudRoom.addEventListener("click", async () => {
      const urlVal = el.cloudDbUrlInput.value.trim();
      const roomVal = el.cloudRoomInput.value.trim() || "team-nail-1";
      if (!urlVal) {
        el.cloudStatusMsg.hidden = false;
        el.cloudStatusMsg.className = "cloud-status-msg is-err";
        el.cloudStatusMsg.textContent = "Vui lòng nhập URL Firebase Realtime Database (bắt đầu bằng https://...).";
        return;
      }
      el.btnConnectCloudRoom.disabled = true;
      el.btnConnectCloudRoom.textContent = "⏳ Đang kết nối...";
      const res = await window.NailCRMDB.configureCloudRoom(urlVal, roomVal);
      el.btnConnectCloudRoom.disabled = false;
      el.btnConnectCloudRoom.textContent = "☁️ Kết nối & Tạo Link";

      el.cloudStatusMsg.hidden = false;
      if (res.ok) {
        el.cloudStatusMsg.className = "cloud-status-msg";
        el.cloudStatusMsg.textContent = "✅ Kết nối Cloud thành công! Hãy bấm 'Copy Link Chia Sẻ' ở phía trên để gửi cho đồng nghiệp.";
        const newLink = window.NailCRMDB.buildShareableLink();
        el.shareCurrentLinkInput.value = newLink;
        el.btnDisconnectCloudRoom.hidden = false;
        if (el.btnPushAll7445Cloud) el.btnPushAll7445Cloud.hidden = false;
        el.shareLivePill.textContent = `🟢 Đang kết nối Cloud Room (${roomVal})`;
      } else {
        el.cloudStatusMsg.className = "cloud-status-msg is-err";
        el.cloudStatusMsg.textContent = "❌ " + (res.error || "Kết nối thất bại");
      }
    });

    if (el.btnPushAll7445Cloud) {
      el.btnPushAll7445Cloud.addEventListener("click", async () => {
        el.btnPushAll7445Cloud.disabled = true;
        el.cloudStatusMsg.hidden = false;
        el.cloudStatusMsg.className = "cloud-status-msg";
        el.cloudStatusMsg.textContent = "⏳ Đang đồng bộ toàn bộ 7.445+ SĐT lên Firebase Realtime Database (0%)...";
        const res = await window.NailCRMDB.syncAllLeadsToFirebase((done, total) => {
          const pct = Math.round((done / Math.max(1, total)) * 100);
          el.cloudStatusMsg.textContent = `⏳ Đang đồng bộ ${done.toLocaleString("vi-VN")} / ${total.toLocaleString("vi-VN")} SĐT lên Firebase (${pct}%)...`;
        });
        el.btnPushAll7445Cloud.disabled = false;
        if (res.ok) {
          el.cloudStatusMsg.textContent = `✅ Đã đồng bộ trọn vẹn ${res.count.toLocaleString("vi-VN")} khách hàng lên Firebase Realtime Database!`;
          showSimpleToast(`☁️ Đã đẩy xong ${res.count.toLocaleString("vi-VN")} khách hàng lên Firebase!`);
        } else {
          el.cloudStatusMsg.className = "cloud-status-msg is-err";
          el.cloudStatusMsg.textContent = "❌ " + (res.error || "Lỗi đồng bộ");
        }
      });
    }

    el.btnDisconnectCloudRoom.addEventListener("click", async () => {
      await window.NailCRMDB.configureCloudRoom("", "");
      openShareOnlineModal();
      showSimpleToast("Đã ngắt kết nối Cloud Room.");
    });

    // Pipeline Tabs
    el.pipelineTabs.addEventListener("click", (e) => {
      const btn = e.target.closest(".pipe-tab");
      if (!btn) return;
      const nextTab = btn.dataset.tab;
      if (nextTab && STAGES[nextTab]) {
        state.activeTab = nextTab;
        state.currentPage = 1;
        applyFiltersAndRender();
      }
    });

    document.querySelectorAll(".kpi-card[data-jump-tab]").forEach((card) => {
      card.addEventListener("click", () => {
        const target = card.dataset.jumpTab;
        if (target && STAGES[target]) {
          state.activeTab = target;
          state.currentPage = 1;
          applyFiltersAndRender();
        }
      });
    });

    el.btnEditDailyGoal.addEventListener("click", async (e) => {
      e.stopPropagation();
      const input = window.prompt("Nhập mục tiêu số cuộc gọi mỗi ngày của đội Sale:", String(state.dailyGoal));
      if (input !== null) {
        const num = parseInt(input, 10);
        if (num > 0 && num <= 10000) {
          state.dailyGoal = num;
          await window.NailCRMDB.setMeta("daily_goal", num);
          refreshDashboardAndTabs();
        }
      }
    });

    el.kpiDueTodayMini.addEventListener("click", () => {
      state.onlyDueToday = true;
      if (state.activeTab === "raw" || state.activeTab === "won" || state.activeTab === "lost") {
        state.activeTab = "callback";
      }
      state.currentPage = 1;
      applyFiltersAndRender();
    });

    el.btnRemoveDemoQuick.addEventListener("click", removeDemoLeadsOnly);
    el.btnHideDemoBanner.addEventListener("click", () => {
      state.hideDemoBanner = true;
      el.demoBanner.hidden = true;
    });

    el.btnStartPowerCall.addEventListener("click", () => {
      if (state.filteredLeads.length === 0) {
        showSimpleToast("Danh sách hiện tại đang trống!");
        return;
      }
      if (window.SimpleCRMEnterprise && typeof window.SimpleCRMEnterprise.openPowerDialer === "function") {
        window.SimpleCRMEnterprise.openPowerDialer();
        return;
      }
      const startIndex = (state.currentPage - 1) * state.pageSize;
      const firstOnPage = state.filteredLeads[startIndex] || state.filteredLeads[0];
      openCallDrawer(firstOnPage.id);
    });

    let searchTimer = null;
    el.searchInput.addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.searchQuery = el.searchInput.value;
        state.currentPage = 1;
        applyFiltersAndRender();
      }, 60);
    });

    el.btnClearSearch.addEventListener("click", () => {
      state.searchQuery = "";
      el.searchInput.value = "";
      state.currentPage = 1;
      applyFiltersAndRender();
      el.searchInput.focus();
    });

    if (el.filterAssignee) {
      el.filterAssignee.addEventListener("change", () => {
        state.filterAssignee = el.filterAssignee.value;
        state.currentPage = 1;
        applyFiltersAndRender();
      });
    }
    el.filterState.addEventListener("change", () => {
      state.filterState = el.filterState.value;
      state.currentPage = 1;
      applyFiltersAndRender();
    });
    el.filterTimezone.addEventListener("change", () => {
      state.filterTimezone = el.filterTimezone.value;
      if (state.filterTimezone === "OPEN_NOW") {
        state.onlyOpenNow = true;
      }
      state.currentPage = 1;
      applyFiltersAndRender();
    });
    if (el.btnFilterOpenNow) {
      el.btnFilterOpenNow.addEventListener("click", () => {
        state.onlyOpenNow = !state.onlyOpenNow;
        if (!state.onlyOpenNow && state.filterTimezone === "OPEN_NOW") {
          state.filterTimezone = "";
          el.filterTimezone.value = "";
        }
        state.currentPage = 1;
        applyFiltersAndRender();
      });
    }
    el.filterTag.addEventListener("change", () => {
      state.filterTag = el.filterTag.value;
      state.currentPage = 1;
      applyFiltersAndRender();
    });
    el.btnFilterDueToday.addEventListener("click", () => {
      state.onlyDueToday = !state.onlyDueToday;
      state.currentPage = 1;
      applyFiltersAndRender();
    });
    el.sortSelect.addEventListener("change", () => {
      state.sortBy = el.sortSelect.value;
      state.currentPage = 1;
      applyFiltersAndRender();
    });

    const resetAllFilters = () => {
      state.searchQuery = "";
      state.filterAssignee = "";
      state.filterState = "";
      state.filterTimezone = "";
      state.filterTag = "";
      state.onlyOpenNow = false;
      state.onlyDueToday = false;
      el.searchInput.value = "";
      if (el.filterAssignee) el.filterAssignee.value = "";
      el.filterState.value = "";
      el.filterTimezone.value = "";
      el.filterTag.value = "";
      state.currentPage = 1;
      applyFiltersAndRender();
    };
    el.btnResetFilters.addEventListener("click", resetAllFilters);
    el.btnEmptyAction.addEventListener("click", resetAllFilters);

    // Table Delegation
    el.leadsTableBody.addEventListener("click", (e) => {
      const actionEl = e.target.closest("[data-action]");
      if (!actionEl) return;
      const action = actionEl.dataset.action;

      if (action === "copy10" || action === "copyPlus1") {
        e.preventDefault();
        copyTextWithFeedback(actionEl.dataset.phone, actionEl);
      } else if (action === "call") {
        const targetLead = state.leadMap.get(actionEl.dataset.id);
        if (targetLead && targetLead.dnc_or_invalid) {
          e.preventDefault();
          showSimpleToast("🚫 Số này đã bị KHÓA (Cờ Đỏ DNC / Số hỏng)! Mở thẻ chi tiết nếu cần xem lý do hoặc mở khóa.");
          openCallDrawer(actionEl.dataset.id);
          return;
        }
        if (targetLead && window.SimpleCRMSalesPowerTools) {
          window.SimpleCRMSalesPowerTools.triggerVoipCall(targetLead, e);
        }
        openCallDrawer(actionEl.dataset.id);
      } else if (action === "quick-sms") {
        e.preventDefault();
        if (window.SimpleCRMSalesPowerTools) {
          window.SimpleCRMSalesPowerTools.openQuickSmsModal(actionEl.dataset.id);
        }
      } else if (action === "rc-sms-direct") {
        const targetLead = state.leadMap.get(actionEl.dataset.id);
        if (targetLead && targetLead.dnc_or_invalid) {
          e.preventDefault();
          showSimpleToast("🚫 Số này đã bị KHÓA (Cờ Đỏ DNC / Số hỏng)!");
          return;
        }
        if (targetLead && window.SimpleCRMSalesPowerTools) {
          window.SimpleCRMSalesPowerTools.launchRingCentralSmsDirect(targetLead, "", e);
        }
      } else if (action === "open-drawer" || action === "open-sla-care") {
        openCallDrawer(actionEl.dataset.id);
      } else if (action === "open-invoice") {
        openInvoiceGeneratorModal(actionEl.dataset.id);
      } else if (action === "open-hostinger-mail") {
        openHostingerMailModal({ leadId: actionEl.dataset.id });
      } else if (action === "inline-edit") {
        startInlineEdit(actionEl, actionEl.dataset.id, actionEl.dataset.field);
      } else if (action === "claim-lead") {
        assignLeadToRep(actionEl.dataset.id, window.NailCRMDB.getRepName());
      } else if (action === "jump-rep-follow") {
        openFollowWorkspaceForRep(actionEl.dataset.rep, "active");
      } else if (action === "reset-won-to-raw") {
        requestStageChange(actionEl.dataset.id, "raw", {
          source: "table",
          explicitNote: "🔄 Khách đổi ý — Đưa hồ sơ từ Chốt Thành Công trở về Kho Data Mới"
        });
      } else if (action === "delete-ticket") {
        deleteLeadTicketConfirm(actionEl.dataset.id);
      }
    });

    el.leadsTableBody.addEventListener("change", (e) => {
      const routeSel = e.target.closest('select[data-action="route-select"]');
      if (routeSel) {
        requestStageChange(routeSel.dataset.id, routeSel.value, { source: "table" });
        return;
      }
      const repSel = e.target.closest('select[data-action="assign-rep"]');
      if (repSel) {
        assignLeadToRep(repSel.dataset.id, repSel.value);
      }
    });

    // Pagination
    el.pageSizeSelect.addEventListener("change", () => {
      state.pageSize = parseInt(el.pageSizeSelect.value, 10) || 50;
      state.currentPage = 1;
      applyFiltersAndRender();
    });
    el.pageButtons.addEventListener("click", (e) => {
      const btn = e.target.closest(".pg-btn");
      if (!btn || btn.disabled) return;
      const p = parseInt(btn.dataset.page, 10);
      if (p >= 1) {
        state.currentPage = p;
        applyFiltersAndRender();
        window.scrollTo({ top: el.pipelineTabs.offsetTop - 70, behavior: "smooth" });
      }
    });
    el.pageJumpInput.addEventListener("change", () => {
      const p = parseInt(el.pageJumpInput.value, 10);
      if (p >= 1) {
        state.currentPage = p;
        applyFiltersAndRender();
      }
    });

    // Call Cockpit Drawer events
    el.btnCloseDrawer.addEventListener("click", closeCallDrawer);
    el.drawerBackdrop.addEventListener("click", closeCallDrawer);
    el.btnPrevLead.addEventListener("click", () => navigateDrawerLead(-1));
    el.btnNextLead.addEventListener("click", () => navigateDrawerLead(1));
    el.chkAutoNext.addEventListener("change", () => {
      state.autoNextOnRoute = el.chkAutoNext.checked;
    });

    el.btnDrawerCopy10.addEventListener("click", () => {
      const lead = state.leadMap.get(state.activeDrawerLeadId);
      if (lead) copyTextWithFeedback(lead.phone, el.btnDrawerCopy10);
    });
    el.btnDrawerCopyPlus1.addEventListener("click", () => {
      const lead = state.leadMap.get(state.activeDrawerLeadId);
      if (lead) copyTextWithFeedback(`+1${lead.phone}`, el.btnDrawerCopyPlus1);
    });

    el.btnCopyDrawerEmail.addEventListener("click", () => {
      const val = el.drawerEmail.value.trim();
      if (val) copyTextWithFeedback(val, el.btnCopyDrawerEmail, "✓ Đã copy");
    });
    if (el.btnSendDrawerHostinger) {
      el.btnSendDrawerHostinger.addEventListener("click", () => {
        if (state.activeDrawerLeadId) {
          openHostingerMailModal({ leadId: state.activeDrawerLeadId });
        }
      });
    }

    if (el.drawerAssignedTo) {
      el.drawerAssignedTo.addEventListener("change", () => {
        if (state.activeDrawerLeadId) {
          assignLeadToRep(state.activeDrawerLeadId, el.drawerAssignedTo.value);
        }
      });
    }
    if (el.btnAssignToMeDrawer) {
      el.btnAssignToMeDrawer.addEventListener("click", () => {
        if (state.activeDrawerLeadId) {
          assignLeadToRep(state.activeDrawerLeadId, window.NailCRMDB.getRepName());
        }
      });
    }
    if (el.btnAddRepFromDrawer) {
      el.btnAddRepFromDrawer.addEventListener("click", () => {
        if (state.activeDrawerLeadId) {
          assignLeadToRep(state.activeDrawerLeadId, "__ADD_NEW_REP__");
        }
      });
    }

    let drawerFieldTimer = null;
    const onDrawerInfoInput = () => {
      updateDrawerEmailActionVisibility(el.drawerEmail.value);
      clearTimeout(drawerFieldTimer);
      drawerFieldTimer = setTimeout(saveDrawerFieldAuto, 350);
    };
    el.drawerSalonName.addEventListener("input", onDrawerInfoInput);
    el.drawerOwnerName.addEventListener("input", onDrawerInfoInput);
    el.drawerEmail.addEventListener("input", onDrawerInfoInput);
    el.drawerRegionInput.addEventListener("input", onDrawerInfoInput);

    if (el.btnDrawerInvoice) {
      el.btnDrawerInvoice.addEventListener("click", () => {
        if (state.activeDrawerLeadId) {
          openInvoiceGeneratorModal(state.activeDrawerLeadId);
        }
      });
    }
    if (el.btnDrawerSendMail) {
      el.btnDrawerSendMail.addEventListener("click", () => {
        if (state.activeDrawerLeadId) {
          openHostingerMailModal({ leadId: state.activeDrawerLeadId });
        }
      });
    }
    if (el.btnCreateWonInvoice) {
      el.btnCreateWonInvoice.addEventListener("click", () => {
        if (state.activeDrawerLeadId) {
          openInvoiceGeneratorModal(state.activeDrawerLeadId);
        }
      });
    }
    el.btnEditWonDeal.addEventListener("click", () => {
      const lead = state.leadMap.get(state.activeDrawerLeadId);
      if (lead) requestStageChange(lead.id, "won", { forceEditWon: true });
    });
    if (el.btnResetWonToRawDrawer) {
      el.btnResetWonToRawDrawer.addEventListener("click", () => {
        const lead = state.leadMap.get(state.activeDrawerLeadId);
        if (lead) {
          requestStageChange(lead.id, "raw", {
            source: "drawer",
            explicitNote: "🔄 Khách đổi ý — Đưa hồ sơ từ Chốt Thành Công trở về Kho Data Mới"
          });
        }
      });
    }
    if (el.btnDeleteWonTicketDrawer) {
      el.btnDeleteWonTicketDrawer.addEventListener("click", () => {
        if (state.activeDrawerLeadId) {
          deleteLeadTicketConfirm(state.activeDrawerLeadId);
        }
      });
    }

    el.drawerQuickTags.addEventListener("click", (e) => {
      const qbtn = e.target.closest("[data-qtag]");
      if (!qbtn) return;
      toggleQuickTagOnActiveLead(qbtn.dataset.qtag);
    });

    document.querySelectorAll(".preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => applyFollowUpPreset(btn.dataset.preset));
    });
    el.drawerFollowUpInput.addEventListener("change", saveFollowUpFromDrawer);

    el.btnSaveCallLog.addEventListener("click", saveManualCallLogFromDrawer);
    el.drawerNoteInput.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        saveManualCallLogFromDrawer();
      }
    });

    el.drawerStageGrid.addEventListener("click", (e) => {
      const sbtn = e.target.closest("[data-dstage]");
      if (!sbtn || !state.activeDrawerLeadId) return;
      requestStageChange(state.activeDrawerLeadId, sbtn.dataset.dstage, { source: "drawer" });
    });

    // Closed Won Modal
    el.wonForm.addEventListener("submit", submitClosedWonForm);
    if (el.btnWonAndInvoice) {
      el.btnWonAndInvoice.addEventListener("click", () => {
        state.openInvoiceAfterWon = true;
        if (typeof el.wonForm.requestSubmit === "function") {
          el.wonForm.requestSubmit();
        } else {
          el.wonForm.dispatchEvent(new Event("submit", { cancelable: true }));
        }
      });
    }
    el.btnCancelWon.addEventListener("click", () => {
      state.openInvoiceAfterWon = false;
      cancelClosedWonModal();
    });
    const btnCloseWonTop = document.getElementById("btnCloseWonTop");
    if (btnCloseWonTop) {
      btnCloseWonTop.addEventListener("click", () => {
        state.openInvoiceAfterWon = false;
        cancelClosedWonModal();
      });
    }
    el.wonValueInput.addEventListener("input", syncWonChipHighlights);
    el.wonPackageInput.addEventListener("input", syncWonChipHighlights);
    document.querySelectorAll(".price-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        el.wonValueInput.value = chip.dataset.price;
        syncWonChipHighlights();
      });
    });
    document.querySelectorAll(".pkg-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        el.wonPackageInput.value = chip.dataset.pkg;
        if (chip.dataset.price) {
          el.wonValueInput.value = chip.dataset.price;
        }
        syncWonChipHighlights();
      });
    });

    // Invoice Generator Workspace Modal & 2-Way Message Listener
    if (el.btnOpenInvoiceHeader) {
      el.btnOpenInvoiceHeader.addEventListener("click", () => {
        openInvoiceGeneratorModal(state.activeDrawerLeadId || null);
      });
    }
    if (el.btnCloseInvoiceModal) {
      el.btnCloseInvoiceModal.addEventListener("click", closeInvoiceGeneratorModal);
    }
    if (el.invoiceLeadSearchInput) {
      el.invoiceLeadSearchInput.addEventListener("input", () => {
        renderInvoiceQuickPickerResults(el.invoiceLeadSearchInput.value);
      });
    }
    if (el.invoiceLeadDropdown) {
      el.invoiceLeadDropdown.addEventListener("click", (e) => {
        const pickBtn = e.target.closest("[data-inv-lead-id]");
        if (!pickBtn) return;
        const lead = state.leadMap.get(pickBtn.dataset.invLeadId);
        if (lead) {
          state.activeInvoiceLeadId = lead.id;
          updateInvoiceLeadBadgeUI(lead);
          dispatchPayloadToInvoiceIframe(buildInvoiceLeadPayload(lead));
          el.invoiceLeadSearchInput.value = "";
          el.invoiceLeadDropdown.hidden = true;
        }
      });
    }
    window.addEventListener("message", (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "SIMPLE_CRM_INVOICE_READY") {
        state.invoiceFrameReady = true;
        if (state.pendingInvoicePayload) {
          dispatchPayloadToInvoiceIframe(state.pendingInvoicePayload);
        }
      } else if (msg.type === "SIMPLE_CRM_INVOICE_EXPORTED") {
        handleInvoiceExportedMessage(msg.payload);
      } else if (msg.type === "SIMPLE_CRM_OPEN_HOSTINGER_MAIL") {
        handleInvoiceExportedMessage(Object.assign({}, msg.payload, { format: "Soạn Email Hostinger" }));
        openHostingerMailModal({
          leadId: (msg.payload && msg.payload.leadId) || state.activeInvoiceLeadId,
          invoicePayload: msg.payload
        });
      }
    });

    // Hostinger Mail Modal Event Listeners
    if (el.btnOpenMailHeader) {
      el.btnOpenMailHeader.addEventListener("click", () => {
        openHostingerMailModal({ leadId: state.activeDrawerLeadId || state.activeInvoiceLeadId || null });
      });
    }
    if (el.mailCenterTabs) {
      el.mailCenterTabs.addEventListener("click", (e) => {
        const tabBtn = e.target.closest("[data-mmode]");
        if (!tabBtn) return;
        switchMailCenterMode(tabBtn.dataset.mmode);
      });
    }
    if (el.mailTemplatePills) {
      el.mailTemplatePills.addEventListener("click", (e) => {
        const tplBtn = e.target.closest("[data-mtpl]");
        if (!tplBtn) return;
        applyMailTemplateSelection(tplBtn.dataset.mtpl);
      });
    }
    if (el.mailLeadSearchInput) {
      el.mailLeadSearchInput.addEventListener("input", () => {
        renderMailQuickPickerResults(el.mailLeadSearchInput.value);
      });
    }
    if (el.mailLeadDropdown) {
      el.mailLeadDropdown.addEventListener("click", (e) => {
        const pick = e.target.closest("[data-mail-lead-id]");
        if (!pick) return;
        const lead = state.leadMap.get(pick.dataset.mailLeadId);
        if (lead) {
          state.mailActiveLeadId = lead.id;
          state.mailLastInvoicePayload = null;
          state.mailOnboardingUrlOverride = "";
          if (lead.email) el.mailToInput.value = lead.email;
          applyMailTemplateSelection(state.mailActiveTemplate);
          el.mailLeadSearchInput.value = "";
          el.mailLeadDropdown.hidden = true;
        }
      });
    }
    if (el.btnRefreshMailbox) {
      el.btnRefreshMailbox.addEventListener("click", () => {
        loadHostingerMailboxFolder(state.mailActiveMode === "sent" ? "INBOX.Sent" : "INBOX");
      });
    }
    if (el.mailboxItemsContainer) {
      el.mailboxItemsContainer.addEventListener("click", async (e) => {
        const repBtn = e.target.closest("[data-reply-email]");
        if (!repBtn) return;
        const addr = repBtn.dataset.replyEmail;
        const origSubj = repBtn.dataset.replySubj || "";
        const reSubj = /^re:/i.test(origSubj) ? origSubj : `Re: ${origSubj}`;
        await switchMailCenterMode("compose");
        applyMailTemplateSelection("blank");
        el.mailToInput.value = addr;
        el.mailSubjectInput.value = reSubj;
        el.mailEditorContent.focus();
      });
    }
    if (el.btnTriggerInvoiceMailTop) {
      el.btnTriggerInvoiceMailTop.addEventListener("click", () => {
        if (el.invoiceGeneratorFrame && el.invoiceGeneratorFrame.contentWindow) {
          el.invoiceGeneratorFrame.contentWindow.postMessage({ type: "SIMPLE_CRM_TRIGGER_COMPOSE_MAIL" }, "*");
        }
      });
    }
    if (el.btnCloseMailModal) el.btnCloseMailModal.addEventListener("click", closeHostingerMailModal);
    if (el.btnCancelMailModal) el.btnCancelMailModal.addEventListener("click", closeHostingerMailModal);

    if (el.btnToggleCcRow) {
      el.btnToggleCcRow.addEventListener("click", () => {
        el.mailCcBccRow.hidden = !el.mailCcBccRow.hidden;
      });
    }
    if (el.btnToggleSmtpSettings) {
      el.btnToggleSmtpSettings.addEventListener("click", () => {
        el.mailSmtpSettingsBox.hidden = !el.mailSmtpSettingsBox.hidden;
      });
    }
    if (el.btnSaveSmtpSettings) {
      el.btnSaveSmtpSettings.addEventListener("click", async () => {
        const relayVal = (el.smtpRelayUrlInput.value || "").trim().replace(/\/+$/, "");
        const userVal = (el.smtpUserOverrideInput.value || "").trim() || "info@simplemarketingus.com";
        const passVal = (el.smtpPassOverrideInput.value || "").trim();
        if (relayVal) localStorage.setItem(LS_MAIL_RELAY, relayVal);
        else localStorage.removeItem(LS_MAIL_RELAY);
        localStorage.setItem(LS_MAIL_USER, userVal);

        const ep = await detectHostingerMailBackend();
        if (ep.ready && ep.saveCfgUrl && (passVal || userVal)) {
          try {
            await fetch(ep.saveCfgUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ user: userVal, pass: passVal, fromName: "Simple Marketing US" })
            });
            el.smtpPassOverrideInput.value = "";
            await detectHostingerMailBackend();
          } catch (e) {}
        }
        el.mailSmtpSettingsBox.hidden = true;
        showSimpleToast("✓ Đã lưu cấu hình kết nối Hostinger SMTP!");
      });
    }

    if (el.btnInsertPayLink) {
      el.btnInsertPayLink.addEventListener("click", insertPaymentLinkIntoOption1);
    }
    if (el.btnSaveOnboardingLink) {
      el.btnSaveOnboardingLink.addEventListener("click", saveOnboardingLinkFromToolbar);
    }
    if (el.btnCreateNativeOnboardingLink) {
      el.btnCreateNativeOnboardingLink.addEventListener("click", async () => {
        if (!window.SimpleCRMGrowthEngine || !window.SimpleCRMGrowthEngine.createOnboardingLinkForLead) {
          showSimpleToast("⚠️ Không tìm thấy module tạo Link Setup 1-Chạm.");
          return;
        }
        el.btnCreateNativeOnboardingLink.disabled = true;
        try {
          const lead = state.mailActiveLeadId ? state.leadMap.get(state.mailActiveLeadId) : null;
          const onb = await window.SimpleCRMGrowthEngine.createOnboardingLinkForLead({
            lead,
            email: (el.mailToInput && el.mailToInput.value || "").trim(),
            defaultLang: getOnboardingMailLang() === "en_vi" ? "en" : "en"
          });
          if (onb && onb.onboardingUrl) {
            state.mailOnboardingUrlOverride = onb.onboardingUrl;
            if (el.onboardingFormUrlInput) el.onboardingFormUrlInput.value = onb.onboardingUrl;
            if (el.mailEditorContent) {
              el.mailEditorContent.querySelectorAll("a[data-onboarding-link]").forEach((a) => {
                const isPlainUrlText = /^https?:\/\//i.test((a.textContent || "").trim());
                a.setAttribute("href", onb.onboardingUrl);
                if (isPlainUrlText) a.textContent = onb.onboardingUrl;
              });
            }
            refreshOnboardingLinkWarning();
            showSimpleToast("✨ Đã tạo Link Form Setup 1-Chạm trên simplemarketingus.com & gắn sẵn vào thư!");
          }
        } finally {
          el.btnCreateNativeOnboardingLink.disabled = false;
        }
      });
    }
    if (el.btnUseGoogleSitesOnboardingLink) {
      el.btnUseGoogleSitesOnboardingLink.addEventListener("click", () => {
        state.mailOnboardingUrlOverride = DEFAULT_ONBOARDING_FORM_URL;
        try { localStorage.setItem(LS_ONBOARDING_FORM_URL, DEFAULT_ONBOARDING_FORM_URL); } catch (_) {}
        if (el.onboardingFormUrlInput) el.onboardingFormUrlInput.value = DEFAULT_ONBOARDING_FORM_URL;
        if (el.mailEditorContent) {
          el.mailEditorContent.querySelectorAll("a[data-onboarding-link]").forEach((a) => {
            const isPlainUrlText = /^https?:\/\//i.test((a.textContent || "").trim());
            a.setAttribute("href", DEFAULT_ONBOARDING_FORM_URL);
            if (isPlainUrlText) a.textContent = DEFAULT_ONBOARDING_FORM_URL;
          });
        }
        refreshOnboardingLinkWarning();
        showSimpleToast("🌐 Đã gắn Link Form Google Sites vào thư!");
      });
    }
    if (el.onboardingFormUrlInput) {
      el.onboardingFormUrlInput.addEventListener("input", refreshOnboardingLinkWarning);
      el.onboardingFormUrlInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          saveOnboardingLinkFromToolbar();
        }
      });
    }
    if (el.btnTestOnboardingLink) {
      el.btnTestOnboardingLink.addEventListener("click", () => {
        const u = (el.onboardingFormUrlInput && el.onboardingFormUrlInput.value || "").trim() || getOnboardingFormUrl();
        window.open(u, "_blank", "noopener");
      });
    }
    if (el.onboardingMailLangSelect) {
      el.onboardingMailLangSelect.addEventListener("change", () => {
        try { localStorage.setItem(LS_ONBOARDING_MAIL_LANG, el.onboardingMailLangSelect.value === "en_vi" ? "en_vi" : "en"); } catch (_) {}
        applyMailTemplateSelection("onboarding");
        showSimpleToast(el.onboardingMailLangSelect.value === "en_vi" ? "🇻🇳 Đã thêm bản tiếng Việt bên dưới thư" : "🇺🇸 Thư chỉ dùng tiếng Anh");
      });
    }
    if (el.btnInsertQrImage && el.saleQrFileInput) {
      el.btnInsertQrImage.addEventListener("click", () => el.saleQrFileInput.click());
      el.saleQrFileInput.addEventListener("change", () => {
        const file = el.saleQrFileInput.files && el.saleQrFileInput.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => insertQrDataUrlIntoOption1(ev.target.result);
        reader.readAsDataURL(file);
        el.saleQrFileInput.value = "";
      });
    }

    // Cho phép Sale bấm Ctrl+V dán thẳng ảnh chụp Mã QR vào khung soạn thảo Email
    if (el.mailEditorContent) {
      el.mailEditorContent.addEventListener("paste", (e) => {
        const items = e.clipboardData && e.clipboardData.items;
        if (!items) return;
        for (let i = 0; i < items.length; i++) {
          if (items[i].type && items[i].type.startsWith("image/")) {
            e.preventDefault();
            const blob = items[i].getAsFile();
            if (!blob) return;
            const reader = new FileReader();
            reader.onload = (ev) => {
              compressQrImageDataUrl(ev.target.result, (optimizedUrl) => {
                const sel = window.getSelection();
                if (sel && sel.rangeCount > 0 && el.mailEditorContent.contains(sel.anchorNode)) {
                  const img = document.createElement("img");
                  img.src = optimizedUrl;
                  img.alt = "Payment QR Code";
                  img.style.width = "180px";
                  img.style.height = "auto";
                  img.style.display = "block";
                  img.style.marginTop = "8px";
                  const range = sel.getRangeAt(0);
                  range.deleteContents();
                  range.insertNode(img);
                  range.collapse(false);
                  showSimpleToast("📷 Đã dán ảnh Mã QR trực tiếp vào Email!");
                } else {
                  insertQrDataUrlIntoOption1(optimizedUrl);
                }
              });
            };
            reader.readAsDataURL(blob);
            return;
          }
        }
      });
    }

    if (el.mailAttachmentsList) {
      el.mailAttachmentsList.addEventListener("click", (e) => {
        const rm = e.target.closest("[data-remove-att]");
        if (!rm) return;
        const idx = parseInt(rm.dataset.removeAtt, 10);
        if (!isNaN(idx)) {
          state.mailAttachments.splice(idx, 1);
          renderMailAttachmentChips();
        }
      });
    }
    if (el.btnAttachExtraFile && el.mailExtraFileInput) {
      el.btnAttachExtraFile.addEventListener("click", () => el.mailExtraFileInput.click());
      el.mailExtraFileInput.addEventListener("change", () => {
        const files = el.mailExtraFileInput.files;
        if (!files || !files.length) return;
        Array.from(files).forEach((f) => {
          const reader = new FileReader();
          reader.onload = (ev) => {
            state.mailAttachments.push({
              filename: f.name,
              contentType: f.type || "application/octet-stream",
              base64: ev.target.result
            });
            renderMailAttachmentChips();
          };
          reader.readAsDataURL(f);
        });
        el.mailExtraFileInput.value = "";
      });
    }
    if (el.btnJumpToInvoiceFromMail) {
      el.btnJumpToInvoiceFromMail.addEventListener("click", () => {
        closeHostingerMailModal();
        openInvoiceGeneratorModal(state.mailActiveLeadId);
      });
    }
    if (el.btnPickFromGalleryForMail) {
      el.btnPickFromGalleryForMail.addEventListener("click", () => {
        openGalleryModal(true);
      });
    }
    if (el.btnCopyRichEmail) {
      el.btnCopyRichEmail.addEventListener("click", copyComposedRichEmail);
    }
    if (el.btnSendHostingerNow) {
      el.btnSendHostingerNow.addEventListener("click", sendHostingerEmailNow);
    }

    // ==================== KHO ẢNH (MEDIA & POSTER LIBRARY) EVENTS ====================
    if (el.btnOpenGalleryHeader) {
      el.btnOpenGalleryHeader.addEventListener("click", () => openGalleryModal(false));
    }
    if (el.btnCloseGalleryModal) {
      el.btnCloseGalleryModal.addEventListener("click", closeGalleryModal);
    }
    if (el.btnExitGalleryPicker) {
      el.btnExitGalleryPicker.addEventListener("click", closeGalleryModal);
    }
    if (el.galleryModalBackdrop) {
      el.galleryModalBackdrop.addEventListener("click", (e) => {
        if (e.target === el.galleryModalBackdrop) closeGalleryModal();
      });
    }
    if (el.addMediaFolderForm) {
      el.addMediaFolderForm.addEventListener("submit", handleCreateMediaFolder);
    }
    if (el.galleryFoldersList) {
      el.galleryFoldersList.addEventListener("click", (e) => {
        const renameBtn = e.target.closest("[data-rename-folder]");
        if (renameBtn) {
          e.stopPropagation();
          renameMediaFolder(renameBtn.dataset.renameFolder);
          return;
        }
        const delBtn = e.target.closest("[data-delete-folder]");
        if (delBtn) {
          e.stopPropagation();
          deleteMediaFolderConfirm(delBtn.dataset.deleteFolder);
          return;
        }
        const selectBtn = e.target.closest("[data-select-folder]");
        if (selectBtn) {
          state.activeMediaFolderId = selectBtn.dataset.selectFolder;
          renderGalleryFolders();
          renderGalleryGrid();
        }
      });
    }
    if (el.gallerySearchInput) {
      el.gallerySearchInput.addEventListener("input", () => {
        state.mediaSearchQuery = el.gallerySearchInput.value || "";
        renderGalleryGrid();
      });
    }
    const triggerMediaFilePicker = () => {
      if (el.mediaFileInput) el.mediaFileInput.click();
    };
    if (el.btnTriggerMediaUpload) el.btnTriggerMediaUpload.addEventListener("click", triggerMediaFilePicker);
    if (el.btnEmptyUploadTrigger) el.btnEmptyUploadTrigger.addEventListener("click", triggerMediaFilePicker);
    if (el.galleryDropzone) {
      el.galleryDropzone.addEventListener("click", triggerMediaFilePicker);
      el.galleryDropzone.addEventListener("dragover", (e) => {
        e.preventDefault();
        el.galleryDropzone.classList.add("dragover");
      });
      el.galleryDropzone.addEventListener("dragleave", () => {
        el.galleryDropzone.classList.remove("dragover");
      });
      el.galleryDropzone.addEventListener("drop", (e) => {
        e.preventDefault();
        el.galleryDropzone.classList.remove("dragover");
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          handleMediaFilesUpload(e.dataTransfer.files);
        }
      });
    }
    if (el.mediaFileInput) {
      el.mediaFileInput.addEventListener("change", () => {
        if (el.mediaFileInput.files && el.mediaFileInput.files.length > 0) {
          handleMediaFilesUpload(el.mediaFileInput.files);
          el.mediaFileInput.value = "";
        }
      });
    }
    if (el.galleryGrid) {
      el.galleryGrid.addEventListener("click", (e) => {
        const actEl = e.target.closest("[data-mact]");
        if (!actEl) return;
        const act = actEl.dataset.mact;
        const itemId = actEl.dataset.mid;
        const item = state.mediaItems.find((x) => x.id === itemId);
        if (!item) return;

        if (act === "zoom") openGalleryLightbox(item.id);
        else if (act === "edit") editMediaItemMeta(item.id);
        else if (act === "copy") copyMediaImageToClipboard(item);
        else if (act === "download") downloadMediaImage(item);
        else if (act === "attach-mail") attachMediaItemToHostingerMail(item, false);
        else if (act === "insert-mail") attachMediaItemToHostingerMail(item, true);
        else if (act === "delete") deleteMediaItemConfirm(item.id);
      });
      el.galleryGrid.addEventListener("change", (e) => {
        const moveSel = e.target.closest('select[data-mact="move-folder"]');
        if (moveSel) {
          moveMediaItemToFolder(moveSel.dataset.mid, moveSel.value);
        }
      });
    }
    if (el.btnCloseLightbox) el.btnCloseLightbox.addEventListener("click", closeGalleryLightbox);
    if (el.galleryLightbox) {
      el.galleryLightbox.addEventListener("click", (e) => {
        if (e.target === el.galleryLightbox) closeGalleryLightbox();
      });
    }
    if (el.lightboxCopyBtn) {
      el.lightboxCopyBtn.addEventListener("click", () => {
        const item = state.mediaItems.find((x) => x.id === state.lightboxItemId);
        if (item) copyMediaImageToClipboard(item);
      });
    }
    if (el.lightboxMailBtn) {
      el.lightboxMailBtn.addEventListener("click", () => {
        const item = state.mediaItems.find((x) => x.id === state.lightboxItemId);
        if (item) {
          closeGalleryLightbox();
          attachMediaItemToHostingerMail(item, false);
        }
      });
    }
    if (el.lightboxDownloadBtn) {
      el.lightboxDownloadBtn.addEventListener("click", () => {
        const item = state.mediaItems.find((x) => x.id === state.lightboxItemId);
        if (item) downloadMediaImage(item);
      });
    }
    document.addEventListener("paste", (e) => {
      if (!el.galleryModalBackdrop || el.galleryModalBackdrop.hidden) return;
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      const pastedFiles = [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.startsWith("image/")) {
          const f = items[i].getAsFile();
          if (f) pastedFiles.push(f);
        }
      }
      if (pastedFiles.length > 0) {
        e.preventDefault();
        handleMediaFilesUpload(pastedFiles);
      }
    });

    // Import Modal
    el.btnOpenImport.addEventListener("click", () => {
      if (el.dataToolsModalBackdrop) el.dataToolsModalBackdrop.hidden = true;
      el.importModalBackdrop.hidden = false;
    });
    const closeImport = () => { el.importModalBackdrop.hidden = true; };
    el.btnCloseImport.addEventListener("click", closeImport);
    el.btnCancelImport.addEventListener("click", closeImport);
    el.btnTriggerFileSelect.addEventListener("click", (e) => {
      e.stopPropagation();
      el.importFileInput.click();
    });
    el.importDropzone.addEventListener("click", () => el.importFileInput.click());
    el.importFileInput.addEventListener("change", () => {
      if (el.importFileInput.files && el.importFileInput.files[0]) {
        handleImportFileSelected(el.importFileInput.files[0]);
      }
    });
    el.importDropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      el.importDropzone.classList.add("dragover");
    });
    el.importDropzone.addEventListener("dragleave", () => {
      el.importDropzone.classList.remove("dragover");
    });
    el.importDropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      el.importDropzone.classList.remove("dragover");
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleImportFileSelected(e.dataTransfer.files[0]);
      }
    });
    el.btnConfirmImport.addEventListener("click", executeImportConfirmed);

    // Export Modal
    el.btnOpenExport.addEventListener("click", () => {
      if (el.dataToolsModalBackdrop) el.dataToolsModalBackdrop.hidden = true;
      openExportModal();
    });
    el.btnCloseExport.addEventListener("click", () => { el.exportModalBackdrop.hidden = true; });
    el.btnCancelExport.addEventListener("click", () => { el.exportModalBackdrop.hidden = true; });
    el.btnDoExportCSV.addEventListener("click", exportToCSV);
    el.btnDoExportXLSX.addEventListener("click", exportToXLSX);

    // Add Lead Modal
    el.btnOpenAddLead.addEventListener("click", () => {
      el.newLeadStage.value = (state.activeTab === "won" || state.activeTab === "lost" || state.activeTab === "follow") ? "raw" : state.activeTab;
      populateSalesRepSelects();
      if (el.newLeadAssignee) {
        const defaultRep = (state.activeTab === "follow" && state.followSelectedRep && state.followSelectedRep !== "__ALL_ASSIGNED__")
          ? state.followSelectedRep
          : window.NailCRMDB.getRepName();
        el.newLeadAssignee.value = defaultRep;
      }
      el.addLeadModalBackdrop.hidden = false;
      setTimeout(() => el.newLeadPhone.focus(), 50);
    });
    const closeAdd = () => { el.addLeadModalBackdrop.hidden = true; };
    el.btnCloseAddLead.addEventListener("click", closeAdd);
    el.btnCancelAddLead.addEventListener("click", closeAdd);
    el.newLeadPhone.addEventListener("input", () => {
      const clean = window.NailAreaEngine.normalizeUSPhone(el.newLeadPhone.value);
      if (clean.length >= 3) {
        const info = window.NailAreaEngine.lookupAreaInfo(clean);
        el.newLeadAreaPreview.textContent = `📍 Mã vùng ${info.areaCode}: ${info.stateCode} — ${info.regionName} (${info.tzLabel})`;
      } else {
        el.newLeadAreaPreview.textContent = "Nhập 3 số đầu để tự nhận diện bang...";
      }
    });
    el.addLeadForm.addEventListener("submit", handleAddNewLead);

    // Data Tools Modal & Daily Backups
    el.btnOpenDataTools.addEventListener("click", () => {
      el.dataToolsModalBackdrop.hidden = false;
      renderDailyBackupsModalSection();
    });
    el.btnCloseDataTools.addEventListener("click", () => { el.dataToolsModalBackdrop.hidden = true; });
    el.btnDoneDataTools.addEventListener("click", () => { el.dataToolsModalBackdrop.hidden = true; });
    el.btnToolClearDemo.addEventListener("click", removeDemoLeadsOnly);
    el.btnToolRestoreDemo.addEventListener("click", restoreDemoLeads);
    el.btnToolFactoryReset.addEventListener("click", factoryResetDatabase);
    if (el.btnSnapshotDailyNow) {
      el.btnSnapshotDailyNow.addEventListener("click", async () => {
        el.btnSnapshotDailyNow.disabled = true;
        el.btnSnapshotDailyNow.textContent = "⏳ Đang lưu...";
        await flushActiveEditorsNow();
        await window.NailCRMDB.triggerDailyBackupNow();
        await renderDailyBackupsModalSection();
        el.btnSnapshotDailyNow.disabled = false;
        el.btnSnapshotDailyNow.textContent = "💾 Lưu bản hôm nay ngay";
        showSimpleToast("📅 Đã lưu bản chụp dữ liệu ngày hôm nay thành công!");
      });
    }
    if (el.dailyBackupsListWrap) {
      el.dailyBackupsListWrap.addEventListener("click", async (e) => {
        const dlBtn = e.target.closest("[data-dl-daily]");
        if (dlBtn) {
          const dStr = dlBtn.dataset.dlDaily;
          const jsonText = await window.NailCRMDB.downloadDailyBackupJson(dStr);
          if (jsonText) {
            triggerDownload(new Blob([jsonText], { type: "application/json;charset=utf-8;" }), `SimpleCRM-Backup-${dStr}.json`);
            showSimpleToast(`⬇️ Đã tải bản lưu trữ ngày ${dStr}!`);
          }
          return;
        }
        const rsBtn = e.target.closest("[data-restore-daily]");
        if (rsBtn) {
          const dStr = rsBtn.dataset.restoreDaily;
          if (!window.confirm(`Khôi phục toàn bộ dữ liệu khách hàng từ bản lưu trữ ngày ${dStr}?`)) return;
          rsBtn.disabled = true;
          rsBtn.textContent = "⏳...";
          const r = await window.NailCRMDB.restoreDailyBackupByDate(dStr);
          if (r && r.ok) {
            const freshAll = await window.NailCRMDB.getAllLeads();
            state.allLeads = freshAll;
            rebuildLookupMaps();
            refreshDashboardAndTabs();
            populateDynamicFilterOptions();
            applyFiltersAndRender();
            el.dataToolsModalBackdrop.hidden = true;
            showSimpleToast(`♻️ Đã khôi phục dữ liệu từ bản lưu ngày ${dStr}!`);
          } else {
            rsBtn.disabled = false;
            rsBtn.textContent = "♻️ Khôi phục";
            showSimpleToast("⚠️ Không thể khôi phục bản lưu ngày này.");
          }
        }
      });
    }

    // Keyboard Shortcuts
    document.addEventListener("keydown", (e) => {
      const tag = (e.target && e.target.tagName) || "";
      const isTyping = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

      if (e.key === "/" && !isTyping) {
        e.preventDefault();
        el.searchInput.focus();
      } else if (e.key === "Escape") {
        if (el.galleryLightbox && !el.galleryLightbox.hidden) closeGalleryLightbox();
        else if (el.galleryModalBackdrop && !el.galleryModalBackdrop.hidden) closeGalleryModal();
        else if (window.SimpleCRMSalesPowerTools && window.SimpleCRMSalesPowerTools.closeAnyOpenModal()) { /* closed power tool modal */ }
        else if (window.SimpleCRMAISupport && window.SimpleCRMAISupport.isOpen()) window.SimpleCRMAISupport.closePanel();
        else if (!el.wonModalBackdrop.hidden) cancelClosedWonModal();
        else if (el.mailModalBackdrop && !el.mailModalBackdrop.hidden) closeHostingerMailModal();
        else if (el.invoiceModalBackdrop && !el.invoiceModalBackdrop.hidden) closeInvoiceGeneratorModal();
        else if (el.teamModalBackdrop && !el.teamModalBackdrop.hidden) el.teamModalBackdrop.hidden = true;
        else if (!el.pushModalBackdrop.hidden) el.pushModalBackdrop.hidden = true;
        else if (!el.shareModalBackdrop.hidden) el.shareModalBackdrop.hidden = true;
        else if (!el.importModalBackdrop.hidden) el.importModalBackdrop.hidden = true;
        else if (!el.exportModalBackdrop.hidden) el.exportModalBackdrop.hidden = true;
        else if (!el.addLeadModalBackdrop.hidden) el.addLeadModalBackdrop.hidden = true;
        else if (!el.dataToolsModalBackdrop.hidden) el.dataToolsModalBackdrop.hidden = true;
        else if (state.activeDrawerLeadId) closeCallDrawer();
      } else if (e.altKey && e.key === "ArrowDown" && state.activeDrawerLeadId) {
        e.preventDefault();
        navigateDrawerLead(1);
      } else if (e.altKey && e.key === "ArrowUp" && state.activeDrawerLeadId) {
        e.preventDefault();
        navigateDrawerLead(-1);
      }
    });
  }

  // ==================== KHO ẢNH (POSTER & PRODUCT MEDIA LIBRARY WITH FOLDERS) ====================
  function formatBytesShort(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  function updateGalleryHeaderCount() {
    const count = state.mediaItems.length;
    if (el.galleryHeaderCount) el.galleryHeaderCount.textContent = String(count);
    if (el.galleryTotalBadge) el.galleryTotalBadge.textContent = `${count} ảnh`;
  }

  function getMediaFolderById(folderId) {
    return state.mediaFolders.find((f) => f.id === folderId) || null;
  }

  function openGalleryModal(pickerMode) {
    state.galleryPickerMode = Boolean(pickerMode);
    if (el.galleryPickerBanner) {
      el.galleryPickerBanner.hidden = !state.galleryPickerMode;
    }
    updateGalleryHeaderCount();
    renderGalleryFolders();
    renderGalleryGrid();
    if (el.galleryModalBackdrop) {
      el.galleryModalBackdrop.hidden = false;
    }
    // Tự động kéo danh sách thư mục & ảnh mới nhất từ Online ngay khi mở Kho Ảnh
    if (window.NailCRMDB && window.NailCRMDB.pullMediaLibrary) {
      window.NailCRMDB.pullMediaLibrary().then((res) => {
        if (!res) return;
        state.mediaFolders = res.folders || state.mediaFolders;
        state.mediaItems = res.items || state.mediaItems;
        updateGalleryHeaderCount();
        if (el.galleryModalBackdrop && !el.galleryModalBackdrop.hidden) {
          renderGalleryFolders();
          renderGalleryGrid();
        }
      }).catch(() => {});
    }
  }

  function closeGalleryModal() {
    closeGalleryLightbox();
    state.galleryPickerMode = false;
    if (el.galleryPickerBanner) el.galleryPickerBanner.hidden = true;
    if (el.galleryModalBackdrop) el.galleryModalBackdrop.hidden = true;
  }

  function renderGalleryFolders() {
    if (!el.galleryFoldersList) return;
    const folderIds = new Set(state.mediaFolders.map((f) => f.id));
    const countsByFolder = new Map();
    let unassignedCount = 0;

    for (const item of state.mediaItems) {
      if (item.folderId && folderIds.has(item.folderId)) {
        countsByFolder.set(item.folderId, (countsByFolder.get(item.folderId) || 0) + 1);
      } else {
        unassignedCount++;
      }
    }

    const parts = [];
    parts.push(`
      <div class="gfolder-item ${state.activeMediaFolderId === "ALL" ? "active" : ""}">
        <button type="button" class="gfolder-main-btn" data-select-folder="ALL">
          <span class="gfolder-icon">🖼️</span>
          <span class="gfolder-name">Tất cả ảnh</span>
          <span class="gfolder-count">${state.mediaItems.length}</span>
        </button>
      </div>
    `);

    for (const f of state.mediaFolders) {
      const cnt = countsByFolder.get(f.id) || 0;
      const isAct = state.activeMediaFolderId === f.id;
      parts.push(`
        <div class="gfolder-item ${isAct ? "active" : ""}">
          <button type="button" class="gfolder-main-btn" data-select-folder="${escapeHtml(f.id)}" title="${escapeHtml(f.name)}">
            <span class="gfolder-icon">${escapeHtml(f.icon || "📁")}</span>
            <span class="gfolder-name">${escapeHtml(f.name)}</span>
            <span class="gfolder-count">${cnt}</span>
          </button>
          <div class="gfolder-actions">
            <button type="button" class="gfolder-act-btn" data-rename-folder="${escapeHtml(f.id)}" title="Đổi tên thư mục">✏️</button>
            <button type="button" class="gfolder-act-btn" data-delete-folder="${escapeHtml(f.id)}" title="Xóa thư mục (ảnh được giữ lại)">🗑️</button>
          </div>
        </div>
      `);
    }

    if (unassignedCount > 0) {
      parts.push(`
        <div class="gfolder-item ${state.activeMediaFolderId === "UNASSIGNED" ? "active" : ""}">
          <button type="button" class="gfolder-main-btn" data-select-folder="UNASSIGNED">
            <span class="gfolder-icon">📌</span>
            <span class="gfolder-name">Chưa phân loại</span>
            <span class="gfolder-count">${unassignedCount}</span>
          </button>
        </div>
      `);
    }

    el.galleryFoldersList.innerHTML = parts.join("");
  }

  function renderGalleryGrid() {
    if (!el.galleryGrid) return;
    const folderIds = new Set(state.mediaFolders.map((f) => f.id));
    const qNorm = removeVietnameseTones((state.mediaSearchQuery || "").trim());

    let activeTitle = "🖼️ Tất cả ảnh";
    if (state.activeMediaFolderId === "UNASSIGNED") {
      activeTitle = "📌 Ảnh chưa phân loại";
    } else if (state.activeMediaFolderId !== "ALL") {
      const f = getMediaFolderById(state.activeMediaFolderId);
      if (f) activeTitle = `${f.icon || "📁"} ${f.name}`;
      else state.activeMediaFolderId = "ALL";
    }

    const filtered = state.mediaItems.filter((it) => {
      if (state.activeMediaFolderId === "UNASSIGNED") {
        if (it.folderId && folderIds.has(it.folderId)) return false;
      } else if (state.activeMediaFolderId !== "ALL") {
        if (it.folderId !== state.activeMediaFolderId) return false;
      }
      if (qNorm) {
        const folderObj = getMediaFolderById(it.folderId);
        const hay = removeVietnameseTones(`${it.name || ""} ${it.note || ""} ${folderObj ? folderObj.name : ""} ${it.uploadedBy || ""}`);
        if (!hay.includes(qNorm)) return false;
      }
      return true;
    });

    if (el.galleryActiveFolderTitle) el.galleryActiveFolderTitle.textContent = activeTitle;
    if (el.galleryActiveFolderCount) el.galleryActiveFolderCount.textContent = `${filtered.length} ảnh`;
    updateGalleryHeaderCount();

    if (filtered.length === 0) {
      el.galleryGrid.innerHTML = "";
      if (el.galleryEmptyState) {
        el.galleryEmptyState.hidden = false;
        if (el.galleryEmptyTitle) {
          el.galleryEmptyTitle.textContent = qNorm
            ? "Không tìm thấy ảnh nào khớp từ khóa"
            : "Chưa có ảnh nào trong thư mục này";
        }
        if (el.galleryEmptyDesc) {
          el.galleryEmptyDesc.textContent = qNorm
            ? "Thử xóa từ khóa tìm kiếm hoặc chọn sang thư mục 'Tất cả ảnh'."
            : "Hãy tải lên Poster khuyến mãi, ảnh sản phẩm hoặc bấm Ctrl + V để dán ảnh trực tiếp vào thư mục này!";
        }
      }
      return;
    }

    if (el.galleryEmptyState) el.galleryEmptyState.hidden = true;

    const folderOptionsHtml = (selectedId) => {
      const opts = [`<option value="" ${!selectedId || !folderIds.has(selectedId) ? "selected" : ""}>📌 Chưa phân loại</option>`];
      for (const f of state.mediaFolders) {
        opts.push(`<option value="${escapeHtml(f.id)}" ${f.id === selectedId ? "selected" : ""}>${escapeHtml(f.icon || "📁")} ${escapeHtml(f.name)}</option>`);
      }
      return opts.join("");
    };

    el.galleryGrid.innerHTML = filtered.map((it) => {
      const f = getMediaFolderById(it.folderId);
      const folderBadge = f ? `${f.icon || "📁"} ${f.name}` : "📌 Chưa phân loại";
      const dimText = it.width && it.height ? `${it.width}×${it.height}` : "";
      const metaParts = [dimText, formatBytesShort(it.sizeBytes), it.uploadedBy ? `👤 ${it.uploadedBy}` : ""].filter(Boolean).join(" • ");

      const actionsHtml = state.galleryPickerMode
        ? `
          <button type="button" class="media-act-btn media-act-primary" data-mact="attach-mail" data-mid="${escapeHtml(it.id)}">📎 Đính kèm Mail</button>
          <button type="button" class="media-act-btn media-act-mail" data-mact="insert-mail" data-mid="${escapeHtml(it.id)}">🖼️ Chèn vào thư</button>
          <button type="button" class="media-act-btn" data-mact="copy" data-mid="${escapeHtml(it.id)}">📋 Copy Ảnh</button>
          <button type="button" class="media-act-btn media-act-danger" data-mact="delete" data-mid="${escapeHtml(it.id)}">🗑️ Xóa</button>
        `
        : `
          <button type="button" class="media-act-btn media-act-primary" data-mact="copy" data-mid="${escapeHtml(it.id)}" title="Copy ảnh vào Clipboard để dán nhanh vào Zalo / SMS / Messenger">📋 Copy Ảnh</button>
          <button type="button" class="media-act-btn media-act-mail" data-mact="attach-mail" data-mid="${escapeHtml(it.id)}" title="Đính kèm ảnh này vào Email Hostinger gửi khách hàng">✉️ Gửi Mail</button>
          <button type="button" class="media-act-btn" data-mact="download" data-mid="${escapeHtml(it.id)}">⬇️ Tải về</button>
          <button type="button" class="media-act-btn media-act-danger" data-mact="delete" data-mid="${escapeHtml(it.id)}">🗑️ Xóa</button>
        `;

      return `
        <article class="media-card">
          <div class="media-thumb-wrap" data-mact="zoom" data-mid="${escapeHtml(it.id)}" title="Bấm để xem ảnh phóng to">
            <img src="${it.dataUrl}" alt="${escapeHtml(it.name)}" loading="lazy" />
            <span class="media-zoom-chip">🔍 Xem lớn</span>
            <span class="media-folder-tag">${escapeHtml(folderBadge)}</span>
          </div>
          <div class="media-card-body">
            <div class="media-title-row">
              <h4 class="media-card-title">${escapeHtml(it.name)}</h4>
              <button type="button" class="media-edit-btn" data-mact="edit" data-mid="${escapeHtml(it.id)}" title="Đổi tên & ghi chú ảnh">✏️</button>
            </div>
            ${it.note ? `<p class="media-card-note">${escapeHtml(it.note)}</p>` : ""}
            <div class="media-card-meta">${escapeHtml(metaParts)}</div>
            <div class="media-move-row">
              <select class="media-move-select" data-mact="move-folder" data-mid="${escapeHtml(it.id)}" aria-label="Chuyển thư mục ảnh">
                ${folderOptionsHtml(it.folderId)}
              </select>
            </div>
            <div class="media-card-actions">${actionsHtml}</div>
          </div>
        </article>
      `;
    }).join("");
  }

  async function handleCreateMediaFolder(e) {
    e.preventDefault();
    const rawName = (el.newFolderNameInput && el.newFolderNameInput.value || "").trim();
    if (!rawName) {
      showSimpleToast("Vui lòng nhập tên thư mục ảnh!");
      return;
    }
    const icon = (el.newFolderIconSelect && el.newFolderIconSelect.value) || "📁";
    const saved = await window.NailCRMDB.saveMediaFolder({ name: rawName, icon });
    state.mediaFolders.push(saved);
    state.activeMediaFolderId = saved.id;
    if (el.newFolderNameInput) el.newFolderNameInput.value = "";
    renderGalleryFolders();
    renderGalleryGrid();
    showSimpleToast(`📂 Đã tạo thư mục "${icon} ${saved.name}"!`);
  }

  async function renameMediaFolder(folderId) {
    const folder = getMediaFolderById(folderId);
    if (!folder) return;
    const nextName = window.prompt("Nhập tên mới cho thư mục ảnh:", folder.name);
    if (nextName === null) return;
    const clean = nextName.trim();
    if (!clean) return;
    folder.name = clean;
    await window.NailCRMDB.saveMediaFolder(folder);
    renderGalleryFolders();
    renderGalleryGrid();
    showSimpleToast(`✓ Đã đổi tên thư mục thành "${folder.icon} ${folder.name}"`);
  }

  async function deleteMediaFolderConfirm(folderId) {
    const folder = getMediaFolderById(folderId);
    if (!folder) return;
    const inCount = state.mediaItems.filter((x) => x.folderId === folderId).length;
    const msg = inCount > 0
      ? `Xóa thư mục "${folder.name}"? (${inCount} ảnh bên trong vẫn được giữ an toàn ở mục Tất cả ảnh / Chưa phân loại)`
      : `Xóa thư mục trống "${folder.name}"?`;
    if (!window.confirm(msg)) return;

    await window.NailCRMDB.deleteMediaFolder(folderId, "");
    state.mediaFolders = state.mediaFolders.filter((f) => f.id !== folderId);
    for (const it of state.mediaItems) {
      if (it.folderId === folderId) it.folderId = "";
    }
    if (state.activeMediaFolderId === folderId) state.activeMediaFolderId = "ALL";
    renderGalleryFolders();
    renderGalleryGrid();
    showSimpleToast(`🗑️ Đã xóa thư mục "${folder.name}"`);
  }

  function optimizeUploadedImageFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Không thể đọc file ảnh"));
      reader.onload = (ev) => {
        const rawDataUrl = ev.target.result;
        const img = new Image();
        img.onerror = () => resolve({
          dataUrl: rawDataUrl,
          mimeType: file.type || "image/png",
          width: 0,
          height: 0,
          sizeBytes: file.size || 0
        });
        img.onload = () => {
          const maxDim = 1600;
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          const needsResize = w > maxDim || h > maxDim;
          if (needsResize) {
            const ratio = Math.min(maxDim / w, maxDim / h);
            w = Math.max(1, Math.round(w * ratio));
            h = Math.max(1, Math.round(h * ratio));
          }

          // Giữ nguyên file gốc nếu đã nhỏ gọn (< 500KB) và không vượt 1600px
          if (!needsResize && (file.size || 0) <= 500 * 1024) {
            resolve({
              dataUrl: rawDataUrl,
              mimeType: file.type || "image/png",
              width: w,
              height: h,
              sizeBytes: file.size || Math.round(rawDataUrl.length * 0.75)
            });
            return;
          }

          try {
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            const isPng = (file.type || "").toLowerCase().includes("png");
            if (!isPng) {
              ctx.fillStyle = "#FFFFFF";
              ctx.fillRect(0, 0, w, h);
            }
            ctx.drawImage(img, 0, 0, w, h);

            let outMime = isPng ? "image/png" : "image/jpeg";
            let outUrl = isPng ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.88);
            // Nếu PNG quá nặng (> 1.4MB) thì chuyển sang JPEG 0.88 để giữ kho ảnh siêu mượt
            if (isPng && outUrl.length > 1.9 * 1024 * 1024) {
              ctx.fillStyle = "#FFFFFF";
              ctx.fillRect(0, 0, w, h);
              ctx.drawImage(img, 0, 0, w, h);
              outMime = "image/jpeg";
              outUrl = canvas.toDataURL("image/jpeg", 0.88);
            }
            const estBytes = Math.round(((outUrl.split(",")[1] || "").length * 3) / 4);
            resolve({ dataUrl: outUrl, mimeType: outMime, width: w, height: h, sizeBytes: estBytes });
          } catch (err) {
            resolve({
              dataUrl: rawDataUrl,
              mimeType: file.type || "image/png",
              width: w,
              height: h,
              sizeBytes: file.size || 0
            });
          }
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  async function handleMediaFilesUpload(fileList) {
    const files = Array.from(fileList || []).filter((f) => f && f.type && f.type.startsWith("image/"));
    if (files.length === 0) {
      showSimpleToast("⚠️ Chỉ hỗ trợ tải lên các định dạng ảnh (PNG, JPG, WEBP, GIF).");
      return;
    }

    let targetFolderId = "";
    if (state.activeMediaFolderId !== "ALL" && state.activeMediaFolderId !== "UNASSIGNED") {
      targetFolderId = state.activeMediaFolderId;
    } else if (state.activeMediaFolderId === "ALL" && state.mediaFolders.length > 0) {
      targetFolderId = state.mediaFolders[0].id;
    }

    let added = 0;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      try {
        const opt = await optimizeUploadedImageFile(f);
        const cleanBase = (f.name && f.name !== "image.png" ? f.name : `Poster_${getLocalTodayDateStr()}_${pad2(new Date().getHours())}${pad2(new Date().getMinutes())}`)
          .replace(/\.[^/.]+$/, "");
        const saved = await window.NailCRMDB.saveMediaItem({
          folderId: targetFolderId,
          name: cleanBase,
          note: "",
          dataUrl: opt.dataUrl,
          mimeType: opt.mimeType,
          width: opt.width,
          height: opt.height,
          sizeBytes: opt.sizeBytes
        });
        state.mediaItems.unshift(saved);
        added++;
      } catch (err) {
        console.error("Upload media error:", err);
      }
    }

    if (added > 0) {
      renderGalleryFolders();
      renderGalleryGrid();
      const targetFolder = getMediaFolderById(targetFolderId);
      showSimpleToast(`🖼️ Đã lưu ${added} ảnh vào ${targetFolder ? `"${targetFolder.icon} ${targetFolder.name}"` : "Kho Ảnh"}!`);
    }
  }

  async function moveMediaItemToFolder(itemId, newFolderId) {
    const item = state.mediaItems.find((x) => x.id === itemId);
    if (!item) return;
    item.folderId = newFolderId || "";
    await window.NailCRMDB.saveMediaItem(item);
    renderGalleryFolders();
    renderGalleryGrid();
    const targetFolder = getMediaFolderById(item.folderId);
    showSimpleToast(`📂 Đã chuyển "${item.name}" → ${targetFolder ? `${targetFolder.icon} ${targetFolder.name}` : "Chưa phân loại"}`);
  }

  async function editMediaItemMeta(itemId) {
    const item = state.mediaItems.find((x) => x.id === itemId);
    if (!item) return;
    const nextTitle = window.prompt("Tên ảnh / Poster:", item.name);
    if (nextTitle === null) return;
    const cleanTitle = nextTitle.trim() || item.name;
    const nextNote = window.prompt("Mô tả ngắn / Gói dịch vụ (tùy chọn):", item.note || "");
    item.name = cleanTitle;
    if (nextNote !== null) item.note = nextNote.trim();
    await window.NailCRMDB.saveMediaItem(item);
    renderGalleryGrid();
    showSimpleToast(`✓ Đã cập nhật thông tin ảnh "${item.name}"`);
  }

  async function deleteMediaItemConfirm(itemId) {
    const item = state.mediaItems.find((x) => x.id === itemId);
    if (!item) return;
    if (!window.confirm(`Xóa ảnh "${item.name}" khỏi Kho Ảnh?`)) return;
    await window.NailCRMDB.deleteMediaItem(itemId);
    state.mediaItems = state.mediaItems.filter((x) => x.id !== itemId);
    if (state.lightboxItemId === itemId) closeGalleryLightbox();
    renderGalleryFolders();
    renderGalleryGrid();
    showSimpleToast(`🗑️ Đã xóa ảnh "${item.name}"`);
  }

  async function copyMediaImageToClipboard(item) {
    try {
      if (!navigator.clipboard || typeof window.ClipboardItem === "undefined") {
        throw new Error("Trình duyệt chưa hỗ trợ Copy ảnh trực tiếp");
      }
      const pngBlob = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const c = document.createElement("canvas");
          c.width = img.naturalWidth || img.width;
          c.height = img.naturalHeight || img.height;
          c.getContext("2d").drawImage(img, 0, 0);
          c.toBlob((b) => (b ? resolve(b) : reject(new Error("Blob error"))), "image/png");
        };
        img.onerror = () => reject(new Error("Image load error"));
        img.src = item.dataUrl;
      });
      await navigator.clipboard.write([new window.ClipboardItem({ "image/png": pngBlob })]);
      showSimpleToast(`📋 Đã copy ảnh "${item.name}" — bấm Ctrl + V để gửi qua Zalo / Messenger / SMS!`);
    } catch (err) {
      downloadMediaImage(item);
      showSimpleToast("⬇️ Trình duyệt hạn chế copy ảnh trực tiếp — đã tự động tải ảnh về máy!");
    }
  }

  function downloadMediaImage(item) {
    const ext = (item.mimeType || "").includes("jpeg") ? "jpg" : ((item.mimeType || "").includes("webp") ? "webp" : "png");
    const safeName = (item.name || "poster").replace(/[\\/:*?"<>|]+/g, "_");
    const a = document.createElement("a");
    a.href = item.dataUrl;
    a.download = `${safeName}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showSimpleToast(`⬇️ Đang tải xuống "${safeName}.${ext}"`);
  }

  async function attachMediaItemToHostingerMail(item, insertInline) {
    const wasMailClosed = !el.mailModalBackdrop || el.mailModalBackdrop.hidden;
    if (wasMailClosed) {
      await openHostingerMailModal({
        leadId: state.activeDrawerLeadId || undefined,
        template: "intro"
      });
    }

    if (insertInline && el.mailEditorContent) {
      const wrap = document.createElement("div");
      wrap.style.margin = "12px 0";
      const img = document.createElement("img");
      img.src = item.dataUrl;
      img.alt = item.name || "Poster";
      img.style.maxWidth = "460px";
      img.style.width = "100%";
      img.style.height = "auto";
      img.style.borderRadius = "10px";
      img.style.display = "block";
      wrap.appendChild(img);
      el.mailEditorContent.appendChild(wrap);
      closeGalleryModal();
      showSimpleToast(`🖼️ Đã chèn ảnh "${item.name}" trực tiếp vào nội dung Email!`);
      return;
    }

    const ext = (item.mimeType || "").includes("jpeg") ? "jpg" : ((item.mimeType || "").includes("webp") ? "webp" : "png");
    const safeFile = `${(item.name || "poster").replace(/[\\/:*?"<>|]+/g, "_")}.${ext}`;
    state.mailAttachments.push({
      filename: safeFile,
      contentType: item.mimeType || "image/png",
      base64: item.dataUrl
    });
    renderMailAttachmentChips();
    closeGalleryModal();
    showSimpleToast(`📎 Đã đính kèm "${safeFile}" vào Email Hostinger!`);
  }

  function openGalleryLightbox(itemId) {
    const item = state.mediaItems.find((x) => x.id === itemId);
    if (!item || !el.galleryLightbox) return;
    state.lightboxItemId = item.id;
    const f = getMediaFolderById(item.folderId);
    el.lightboxImg.src = item.dataUrl;
    el.lightboxTitle.textContent = item.name;
    el.lightboxMeta.textContent = [
      f ? `${f.icon || "📁"} ${f.name}` : "📌 Chưa phân loại",
      item.width && item.height ? `${item.width}×${item.height}px` : "",
      formatBytesShort(item.sizeBytes),
      item.createdAt ? formatDateTimeVN(item.createdAt) : ""
    ].filter(Boolean).join(" • ");
    if (el.lightboxNoteBar) {
      if (item.note) {
        el.lightboxNoteBar.textContent = `📝 Ghi chú: ${item.note}`;
        el.lightboxNoteBar.hidden = false;
      } else {
        el.lightboxNoteBar.hidden = true;
      }
    }
    el.galleryLightbox.hidden = false;
  }

  function closeGalleryLightbox() {
    state.lightboxItemId = null;
    if (el.galleryLightbox) el.galleryLightbox.hidden = true;
  }

  // ==================== BOOTSTRAP ====================
  async function boot() {
    cacheElements();
    updateUSClocks();
    setInterval(updateUSClocks, 30000);

    try {
      el.repNameText.textContent = window.NailCRMDB.getRepName();
      window.NailCRMDB.onSyncStatusChange(renderSyncBadge);
      window.NailCRMDB.onRemoteChange(handleRemoteDeltaArrived);

      const savedGoal = await window.NailCRMDB.getMeta("daily_goal");
      if (savedGoal && Number(savedGoal) > 0) {
        state.dailyGoal = Number(savedGoal);
      }

      const leads = await window.NailCRMDB.initAndSeedIfEmpty((done, total) => {
        const pct = Math.round((done / Math.max(1, total)) * 100);
        if (el.bootProgressBar) el.bootProgressBar.style.width = `${pct}%`;
        if (el.bootStatus) el.bootStatus.textContent = `Đang nạp ${done.toLocaleString("vi-VN")} / ${total.toLocaleString("vi-VN")} khách hàng...`;
      });

      state.allLeads = leads;
      rebuildLookupMaps();

      if (window.NailCRMDB.initMediaLibrary) {
        const mediaInit = await window.NailCRMDB.initMediaLibrary();
        state.mediaFolders = mediaInit.folders || [];
        state.mediaItems = mediaInit.items || [];
        updateGalleryHeaderCount();
      }

      bindEvents();
      startTenSecondAutoSaveEngine();

      if (window.SimpleCRMSalesReport) {
        window.SimpleCRMSalesReport.init({
          getAllLeads: () => state.allLeads,
          getSalesTeam: () => (window.NailCRMDB.getSalesTeam ? window.NailCRMDB.getSalesTeam() : state.salesTeam),
          getDailyGoal: () => state.dailyGoal || 100,
          toast: (msg) => showSimpleToast(msg),
          onOpenLead: (leadId) => {
            const targetLead = state.leadMap.get(leadId);
            if (targetLead) {
              state.activeTab = targetLead.status || "raw";
              state.currentPage = 1;
              applyFiltersAndRender();
              openCallDrawer(targetLead.id);
            }
          },
          onJumpToRepFollow: (repName) => {
            openFollowWorkspaceForRep(repName, "active");
          },
          onJumpToStage: (stageKey) => {
            if (STAGES[stageKey]) {
              state.activeTab = stageKey;
              state.currentPage = 1;
              applyFiltersAndRender();
            }
          }
        });
        if (el.btnOpenSalesReportHeader) {
          el.btnOpenSalesReportHeader.addEventListener("click", () => window.SimpleCRMSalesReport.open());
        }
        if (el.kpiConversionCard) {
          el.kpiConversionCard.addEventListener("click", () => window.SimpleCRMSalesReport.open());
          el.kpiConversionCard.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              window.SimpleCRMSalesReport.open();
            }
          });
        }
        if (el.btnFollowOpenSalesReport) {
          el.btnFollowOpenSalesReport.addEventListener("click", () => {
            window.SimpleCRMSalesReport.open({ rep: state.followSelectedRep || undefined });
          });
        }
      }

      refreshDashboardAndTabs();
      populateDynamicFilterOptions();
      applyFiltersAndRender();

      // Khởi tạo động cơ Thông báo đẩy (Push Notification) nhắc lịch hẹn gọi lại
      if (window.NailPushReminder) {
        await window.NailPushReminder.init({
          getLeads: () => state.allLeads,
          onOpenLead: (leadId) => {
            const targetLead = state.leadMap.get(leadId);
            if (targetLead) {
              state.activeTab = targetLead.status;
              applyFiltersAndRender();
              openCallDrawer(targetLead.id);
            }
          },
          onSnoozeLead: (leadId, mins) => {
            snoozeLeadCallback(leadId, mins);
          },
          onStatusChange: renderPushStatusUI
        });
      }

      // Khởi tạo Cổng Chat AI Support Trực Tiếp gắn ngữ cảnh thực của Simple CRM
      if (window.SimpleCRMAISupport) {
        window.SimpleCRMAISupport.init({
          getAllLeads: () => state.allLeads,
          getLeadById: (id) => state.leadMap.get(id) || null,
          getActiveDrawerLeadId: () => state.activeDrawerLeadId,
          getRepName: () => window.NailCRMDB.getRepName(),
          toast: (msg) => showSimpleToast(msg),
          openCallDrawer: (id) => openCallDrawer(id),
          openInvoice: (id) => openInvoiceGeneratorModal(id || state.activeDrawerLeadId),
          openGallery: () => openGalleryModal(false),
          jumpToTab: (tabKey) => {
            if (STAGES[tabKey]) {
              state.activeTab = tabKey;
              state.currentPage = 1;
              applyFiltersAndRender();
            }
          },
          jumpToDueToday: () => {
            state.onlyDueToday = true;
            if (state.activeTab === "raw" || state.activeTab === "won" || state.activeTab === "lost") {
              state.activeTab = "callback";
            }
            state.currentPage = 1;
            applyFiltersAndRender();
          },
          openLeadAndPrefillNote: (leadId, noteText) => {
            openCallDrawer(leadId);
            if (el.drawerNoteInput) {
              el.drawerNoteInput.value = noteText || "";
              el.drawerNoteInput.focus();
            }
            showSimpleToast("📝 Đã điền nội dung AI vào ô Ghi chú cuộc gọi!");
          },
          openMailWithDraft: async (draft) => {
            await openHostingerMailModal({
              leadId: draft.leadId || state.activeDrawerLeadId || undefined,
              template: "blank",
              subjectOverride: draft.subject || undefined
            });
            if (draft.bodyText && el.mailEditorContent) {
              const linesHtml = draft.bodyText
                .split(/\n/)
                .map((ln) => (ln.trim() ? `<div>${escapeHtml(ln)}</div>` : `<div><br></div>`))
                .join("");
              el.mailEditorContent.innerHTML = `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14.5px;color:#111827;line-height:1.6;">${linesHtml}</div>`;
            }
            showSimpleToast("✉️ Đã chuyển nội dung Email từ AI Support sang Mail Hostinger!");
          }
        });
      }

      // Khởi tạo Bộ Công Cụ Tác Nghiệp Rảnh Tay Cho Sale (VoIP RingCentral, Mẫu SMS 1-Chạm + Kho Ảnh, Voice-to-Text, AI Next-Best-Action & Ghi Âm Mẫu)
      if (window.SimpleCRMSalesPowerTools) {
        window.SimpleCRMSalesPowerTools.init({
          getAllLeads: () => state.allLeads,
          getLeadById: (id) => state.leadMap.get(id) || null,
          getActiveDrawerLeadId: () => state.activeDrawerLeadId,
          getRepName: () => window.NailCRMDB.getRepName(),
          toast: (msg) => showSimpleToast(msg),
          openCallDrawer: (id) => openCallDrawer(id),
          openGallery: () => openGalleryModal(false),
          getMediaFolders: () => state.mediaFolders,
          getMediaItems: () => state.mediaItems,
          copyMediaImage: (item) => copyMediaImageToClipboard(item),
          rerenderTable: () => renderTablePage(),
          saveActiveDrawerCallLog: () => saveManualCallLogFromDrawer(),
          saveLead: async (lead) => {
            if (!lead) return;
            lead.updatedAt = new Date().toISOString();
            lead.updatedBy = window.NailCRMDB.getRepName();
            enrichLeadRuntime(lead);
            await window.NailCRMDB.putLead(lead);
            renderTablePage();
          },
          appendQuickLog: async (leadId, noteText, isSystemOnly) => {
            const lead = state.leadMap.get(leadId);
            if (!lead || !noteText) return;
            const nowIso = new Date().toISOString();
            const repName = window.NailCRMDB.getRepName();
            if (!Array.isArray(lead.callLogs)) lead.callLogs = [];
            lead.callLogs.unshift({
              id: `log_sms_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              at: nowIso,
              by: repName,
              note: noteText,
              tags: Array.isArray(lead.tags) ? [...lead.tags] : [],
              stageTo: lead.status,
              isSystemOnly: Boolean(isSystemOnly)
            });
            if (!isSystemOnly && (lead.status === "hot" || lead.status === "warm")) {
              lead.lastCaredAt = Date.now();
            }
            lead.updatedAt = nowIso;
            lead.updatedBy = repName;
            enrichLeadRuntime(lead);
            await window.NailCRMDB.putLead(lead);
            renderTablePage();
            if (state.activeDrawerLeadId === lead.id) {
              renderDrawerContent();
            }
            if (window.SimpleCRMSlaEngine) {
              window.SimpleCRMSlaEngine.onLeadsChanged();
            }
          },
          openMailWithDraft: async (draft) => {
            await openHostingerMailModal({
              leadId: draft.leadId || state.activeDrawerLeadId || undefined,
              template: "blank",
              subjectOverride: draft.subject || undefined
            });
            if (draft.bodyText && el.mailEditorContent) {
              const linesHtml = draft.bodyText
                .split(/\n/)
                .map((ln) => (ln.trim() ? `<div>${escapeHtml(ln)}</div>` : `<div><br></div>`))
                .join("");
              el.mailEditorContent.innerHTML = `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14.5px;color:#111827;line-height:1.6;">${linesHtml}</div>`;
            }
            showSimpleToast("✉️ Đã đưa mẫu Email cá nhân hóa sang Mail Hostinger!");
          }
        });
      }

      // Khởi tạo Động cơ Kiểm soát Thời hạn Chăm sóc SLA (24h Hot / 48h Warm) & Push Thông báo nổi 30 phút/lần
      if (window.SimpleCRMSlaEngine) {
        window.SimpleCRMSlaEngine.init({
          getAllLeads: () => state.allLeads,
          getLeadById: (id) => state.leadMap.get(id) || null,
          getActiveDrawerLeadId: () => state.activeDrawerLeadId,
          getRepName: () => window.NailCRMDB.getRepName(),
          toast: (msg) => showSimpleToast(msg),
          openLeadDetail: (leadId) => {
            const target = state.leadMap.get(leadId);
            if (!target) return;
            if (state.activeTab !== target.status && (target.status === "hot" || target.status === "warm")) {
              state.activeTab = target.status;
              state.currentPage = 1;
              applyFiltersAndRender();
            }
            openCallDrawer(target.id);
          },
          persistUpdatedLead: async (lead) => {
            if (!lead) return;
            enrichLeadRuntime(lead);
            await window.NailCRMDB.putLead(lead);
            refreshDashboardAndTabs([lead.status, "follow"]);
            applyFiltersAndRender();
            if (state.activeDrawerLeadId === lead.id) {
              renderDrawerContent();
            }
          }
        });
      }

      // Khởi tạo Bộ Ghi Âm RingCentral 2 Chiều & Gemini Audio AI Tự Note + Đánh Giá Tiềm Năng Chốt
      if (window.SimpleCRMRingCentralAIRecorder) {
        window.SimpleCRMRingCentralAIRecorder.init({
          getLeadById: (id) => state.leadMap.get(id) || null,
          getActiveDrawerLeadId: () => state.activeDrawerLeadId,
          getRepName: () => window.NailCRMDB.getRepName(),
          toast: (msg) => showSimpleToast(msg),
          openCallDrawer: (id) => openCallDrawer(id),
          requestStageChange: (leadId, targetStage) => requestStageChange(leadId, targetStage, { source: "ai_recorder" }),
          autoRouteLeadFromAi: async (leadId, targetStage, aiNoteText) => {
            const target = state.leadMap.get(leadId);
            if (!target) return;
            await executeAutoRoute(target, targetStage, {
              explicitNote: aiNoteText,
              incrementCall: true
            });
          },
          persistLead: async (lead) => {
            if (!lead) return;
            enrichLeadRuntime(lead);
            await window.NailCRMDB.putLead(lead);
            refreshDashboardAndTabs([lead.status, "follow"]);
            applyFiltersAndRender();
            if (state.activeDrawerLeadId === lead.id) {
              renderDrawerContent();
            }
          }
        });
      }

      // Khởi tạo Trung tâm Email 2 Chiều & Theo dõi Mở thư, Radar Cứu Đơn AI & Bộ Đếm Hoa Hồng Sửa Tay
      if (window.SimpleCRMSalesIntelHub) {
        window.SimpleCRMSalesIntelHub.init({
          getAllLeads: () => state.allLeads,
          getLeadById: (id) => state.leadMap.get(id) || null,
          getActiveDrawerLeadId: () => state.activeDrawerLeadId,
          getRepName: () => window.NailCRMDB.getRepName(),
          getSalesTeam: () => getMergedSalesTeam(),
          toast: (msg) => showSimpleToast(msg),
          openCallDrawer: (id) => openCallDrawer(id),
          openHostingerMail: (optsOrId) => openHostingerMailModal(optsOrId && typeof optsOrId === "object" ? optsOrId : { leadId: optsOrId }),
          rerenderTable: () => renderTablePage(),
          appendQuickLog: async (leadId, noteText, isSystemOnly) => {
            const lead = state.leadMap.get(leadId);
            if (!lead || !noteText) return;
            const nowIso = new Date().toISOString();
            const repName = window.NailCRMDB.getRepName();
            if (!Array.isArray(lead.callLogs)) lead.callLogs = [];
            lead.callLogs.unshift({
              id: `log_intel_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              at: nowIso,
              by: repName,
              note: noteText,
              tags: Array.isArray(lead.tags) ? [...lead.tags] : [],
              stageTo: lead.status,
              isSystemOnly: Boolean(isSystemOnly)
            });
            if (!isSystemOnly && (lead.status === "hot" || lead.status === "warm")) {
              lead.lastCaredAt = Date.now();
            }
            lead.updatedAt = nowIso;
            lead.updatedBy = repName;
            enrichLeadRuntime(lead);
            await window.NailCRMDB.putLead(lead);
            refreshDashboardAndTabs([lead.status, "follow"]);
            renderTablePage();
            if (state.activeDrawerLeadId === lead.id) {
              renderDrawerContent();
            }
            if (window.SimpleCRMSlaEngine) {
              window.SimpleCRMSlaEngine.onLeadsChanged();
            }
          },
          persistLead: async (lead) => {
            if (!lead) return;
            enrichLeadRuntime(lead);
            await window.NailCRMDB.putLead(lead);
            refreshDashboardAndTabs([lead.status, "follow"]);
            renderTablePage();
            if (state.activeDrawerLeadId === lead.id) {
              renderDrawerContent();
            }
          }
        });
      }

      // Khởi tạo Tab "📍 Tìm Theo ZIP (Free Map)" & Lưu Nhanh Tiệm Mới 5 Giây (0đ, Không cần Google Cloud API Key)
      if (window.SimpleCRMZipMapFinder) {
        window.SimpleCRMZipMapFinder.init({
          getAllLeads: () => state.allLeads,
          getLeadById: (id) => state.leadMap.get(id) || null,
          getLeadByPhone: (phone10) => state.phoneMap.get(phone10) || null,
          toast: (msg) => showSimpleToast(msg),
          copyText: (txt, btnEl) => copyTextWithFeedback(txt, btnEl),
          openCallDrawer: (id) => openCallDrawer(id),
          persistLead: async (lead) => {
            if (!lead) return;
            lead.updatedAt = new Date().toISOString();
            lead.updatedBy = window.NailCRMDB.getRepName();
            enrichLeadRuntime(lead);
            await window.NailCRMDB.putLead(lead);
            refreshDashboardAndTabs([lead.status, "follow"]);
            populateDynamicFilterOptions();
            if (state.activeTab !== "zipmap") renderTablePage();
            if (state.activeDrawerLeadId === lead.id) renderDrawerContent();
          },
          createQuickCapturedLead: async ({ salonName, phone10, zipCode, city, stateCode, address, note }) => {
            if (state.phoneMap.has(phone10)) {
              showSimpleToast("⚠️ Số điện thoại này đã tồn tại trong kho CRM!");
              return null;
            }
            let maxOrder = 7445;
            for (let i = 0; i < state.allLeads.length; i++) {
              if ((state.allLeads[i].orderIndex || 0) > maxOrder) {
                maxOrder = state.allLeads[i].orderIndex;
              }
            }
            const nextOrder = maxOrder + 1;
            const nowIso = new Date().toISOString();
            const repName = window.NailCRMDB.getRepName();
            const regionCombined = ([city, stateCode].filter(Boolean).join(", ") + (zipCode ? ` ${zipCode}` : "")).trim();
            const logNote = note
              ? `📍 [Lưu từ Bản Đồ ZIP ${zipCode || ""}] ${note}`
              : `📍 Lưu nhanh tiệm mới từ Bản Đồ ZIP ${zipCode || ""} (${city || stateCode || "US"})`;

            const newLead = window.NailCRMDB.createLeadFromPhone(phone10, nextOrder, {
              salonName,
              zipCode: zipCode || "",
              city: city || "",
              address: address || "",
              stateCode: stateCode || undefined,
              region: regionCombined || undefined,
              status: "raw",
              updatedAt: nowIso,
              updatedBy: repName,
              callLogs: [
                {
                  id: `log_zip_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                  at: nowIso,
                  by: repName,
                  note: logNote,
                  tags: [],
                  stageTo: "raw",
                  isSystemOnly: true
                }
              ]
            });

            enrichLeadRuntime(newLead);
            state.allLeads.push(newLead);
            state.leadMap.set(newLead.id, newLead);
            state.phoneMap.set(newLead.phone, newLead);
            await window.NailCRMDB.putLead(newLead);

            refreshDashboardAndTabs(["raw"]);
            populateDynamicFilterOptions();
            showSimpleToast(`✅ Đã lưu "${salonName}" (${newLead._formattedPhone}) vào Kho Data Mới!`);
            return newLead;
          },
          deleteQuickCapturedLead: async (leadId) => {
            const lead = state.leadMap.get(leadId);
            if (!lead) return;
            await window.NailCRMDB.deleteLeadsByIds([lead.id]);
            state.allLeads = state.allLeads.filter((l) => l.id !== lead.id);
            rebuildLookupMaps();
            if (state.activeDrawerLeadId === lead.id) {
              closeCallDrawer();
            }
            refreshDashboardAndTabs(["raw", "follow"]);
            populateDynamicFilterOptions();
            showSimpleToast(`🗑️ Đã xóa "${lead.salonName || lead._formattedPhone}" khỏi danh sách!`);
          }
        });
      }

      // Khởi tạo Hệ thống Enterprise 3 Trụ cột (RBAC + Audit Log + Focus Power Dialer + Delta Sync Telemetry)
      if (window.SimpleCRMEnterprise && typeof window.SimpleCRMEnterprise.init === "function") {
        window.SimpleCRMEnterprise.init({
          getFilteredLeads: () => state.filteredLeads,
          getPageStartIndex: () => (state.currentPage - 1) * state.pageSize,
          getLeadById: (id) => state.leadMap.get(id) || null,
          openCallDrawer: (id) => openCallDrawer(id),
          copyText: (txt, btnEl) => copyTextWithFeedback(txt, btnEl),
          toast: (msg) => showSimpleToast(msg),
          persistLead: async (lead) => {
            if (!lead) return;
            enrichLeadRuntime(lead);
            await window.NailCRMDB.putLead(lead);
            refreshDashboardAndTabs([lead.status, "raw", "callback", "warm", "hot", "lost", "follow"]);
            if (state.activeTab !== "zipmap") applyFiltersAndRender();
            if (state.activeDrawerLeadId === lead.id) renderDrawerContent();
            if (window.SimpleCRMSlaEngine) {
              window.SimpleCRMSlaEngine.onLeadsChanged();
            }
          }
        });
      }

      // Khởi tạo Revenue Growth Engine (Audit Reviews AI + Mobile Proposal Ký Tay + Playbook 4 Bước + Dự Báo Dòng Tiền)
      if (window.SimpleCRMGrowthEngine && typeof window.SimpleCRMGrowthEngine.init === "function") {
        window.SimpleCRMGrowthEngine.init({
          getAllLeads: () => state.allLeads,
          getLeadById: (id) => state.leadMap.get(id) || null,
          getActiveDrawerLeadId: () => state.activeDrawerLeadId,
          openHostingerMail: (opts) => openHostingerMailModal(opts),
          copyText: (txt, btnEl) => copyTextWithFeedback(txt, btnEl),
          toast: (msg) => showSimpleToast(msg),
          persistLead: async (lead) => {
            if (!lead) return;
            enrichLeadRuntime(lead);
            await window.NailCRMDB.putLead(lead);
            refreshDashboardAndTabs([lead.status, "raw", "callback", "low", "warm", "hot", "won", "lost", "follow"]);
            if (state.activeTab !== "zipmap") applyFiltersAndRender();
            if (state.activeDrawerLeadId === lead.id) renderDrawerContent();
            if (window.SimpleCRMSlaEngine) {
              window.SimpleCRMSlaEngine.onLeadsChanged();
            }
          }
        });
      }

      // Khởi tạo Post-Call Macro 1-Chạm (Combo tự đổi trạng thái + tag + hẹn giờ Mỹ + mở SMS/Báo giá/Mail)
      if (window.SimpleCRMPostCallMacros && typeof window.SimpleCRMPostCallMacros.init === "function") {
        window.SimpleCRMPostCallMacros.init({
          getLeadById: (id) => state.leadMap.get(id) || null,
          getActiveDrawerLeadId: () => state.activeDrawerLeadId,
          openHostingerMail: (opts) => openHostingerMailModal(opts),
          openWonModalForLead: (id) => requestStageChange(id, "won", { source: "macro" }),
          toast: (msg) => showSimpleToast(msg),
          persistLead: async (lead) => {
            if (!lead) return;
            enrichLeadRuntime(lead);
            await window.NailCRMDB.putLead(lead);
            refreshDashboardAndTabs([lead.status, "raw", "callback", "low", "warm", "hot", "won", "lost", "follow"]);
            if (state.activeTab !== "zipmap") applyFiltersAndRender();
            if (state.activeDrawerLeadId === lead.id) renderDrawerContent();
            if (window.SimpleCRMSlaEngine) {
              window.SimpleCRMSlaEngine.onLeadsChanged();
            }
          }
        });
      }

      // Hỗ trợ mở thẳng khách hàng từ Push Notification (?openLead=...) hoặc liên kết ngược từ CRM Vận Hành (#lead=...)
      const urlParams = new URLSearchParams(window.location.search);
      const hashLeadId = (window.location.hash || "").startsWith("#lead=")
        ? decodeURIComponent(window.location.hash.replace("#lead=", "").trim())
        : "";
      const openLeadParam = urlParams.get("openLead") || hashLeadId;
      if (openLeadParam && state.leadMap.has(openLeadParam)) {
        const target = state.leadMap.get(openLeadParam);
        state.activeTab = target.status;
        applyFiltersAndRender();
        openCallDrawer(target.id);
      }

      // Lắng nghe đồng bộ ngược theo thời gian thực từ CRM Vận Hành (tiến độ, thanh toán, Upsell doanh số)
      if (window.NailFulfillmentBridge) {
        window.NailFulfillmentBridge.onReverseUpdate(async (snap) => {
          if (snap) {
            let hit = snap.external_lead_id ? state.leadMap.get(snap.external_lead_id) : null;
            if (!hit && snap.normalizedPhone) {
              hit = state.phoneMap.get(snap.normalizedPhone) || null;
            }
            if (hit) {
              // Chỉ nhận đồng bộ ngược tiến độ vận hành khi khách bên CRM Sale VẪN ĐANG ở trạng thái Chốt Thành Công ("won")!
              if (hit.status !== "won") {
                if (window.NailFulfillmentBridge.revokeClosedWonDeal) {
                  window.NailFulfillmentBridge.revokeClosedWonDeal(hit);
                }
                return;
              }
              let changed = false;
              const prevFulfAt = hit.fulfillment ? (hit.fulfillment.updatedAt || "") : "";
              if ((snap.updatedAt || "") !== prevFulfAt) {
                hit.fulfillment = snap;
                changed = true;
              }
              if (snap.salonName && snap.salonName !== hit.salonName) { hit.salonName = snap.salonName; changed = true; }
              if (snap.ownerName && snap.ownerName !== hit.ownerName) { hit.ownerName = snap.ownerName; changed = true; }
              if (snap.email && snap.email !== hit.email) { hit.email = snap.email; changed = true; }
              if (snap.dealValue > 0 && Number(snap.dealValue) !== Number(hit.dealValue)) { hit.dealValue = snap.dealValue; changed = true; }
              if (snap.dealPackage && snap.dealPackage !== hit.dealPackage) { hit.dealPackage = snap.dealPackage; changed = true; }
              if (changed) {
                enrichLeadRuntime(hit);
                await window.NailCRMDB.putLead(hit);
              }
            }
          }
          refreshDashboardAndTabs(["won", "follow"]);
          renderTablePage();
          if (state.activeDrawerLeadId) {
            renderDrawerContent();
          }
        });
      }
    } catch (err) {
      console.error("Boot error:", err);
      if (el.bootStatus) {
        el.bootStatus.textContent = "Lỗi khởi tạo hệ thống: " + (err.message || err);
      }
      return;
    }

    if (el.bootLoader) {
      el.bootLoader.style.opacity = "0";
      setTimeout(() => { el.bootLoader.hidden = true; }, 220);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
