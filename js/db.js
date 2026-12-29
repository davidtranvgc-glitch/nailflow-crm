// ==========================================================================
// Hệ thống Lưu trữ Bền vững IndexedDB + Đồng bộ Online Đa Người Dùng (Real-time)
// Tích hợp Native Firebase Realtime Database WebSocket (< 150ms real-time sync)
// + Hỗ trợ Local Server (server.ps1) & Hosting PHP (api.php)
// ==========================================================================
(function () {
  const DB_NAME = "NailSalesCRM_Online_v1";
  const DB_NAME_FALLBACK = "NailSalesCRM_Online_v2";
  const MEDIA_DB_NAME = "NailSalesCRM_Media_v1";
  const MEDIA_DB_VERSION = 1;
  const STORE_LEADS = "leads";
  const STORE_META = "meta";
  const STORE_MEDIA_FOLDERS = "media_folders";
  const STORE_MEDIA_ITEMS = "media_items";

  const DEFAULT_MEDIA_FOLDERS = [
    { id: "fld_posters", name: "Poster Khuyến Mãi", icon: "🎨", createdAt: "2026-01-01T00:00:00.000Z" },
    { id: "fld_products", name: "Ảnh Sản Phẩm & POS", icon: "💅", createdAt: "2026-01-01T00:01:00.000Z" },
    { id: "fld_reviews", name: "Review & Feedback", icon: "⭐", createdAt: "2026-01-01T00:02:00.000Z" },
    { id: "fld_designs", name: "Mẫu Website / Design", icon: "📱", createdAt: "2026-01-01T00:03:00.000Z" }
  ];

  const LS_CLOUD_URL = "nailflow_cloud_db_url";
  const LS_CLOUD_ROOM = "nailflow_cloud_room";
  const LS_REP_NAME = "nailflow_rep_name";
  const LS_DIRTY_OUTBOX = "nailflow_dirty_outbox_v2";
  const GH_LIVE_RELAY_API = "https://api.github.com/repos/davidtranvgc-glitch/nailflow-crm/contents/live-relay.json";
  const DEFAULT_SALES_TEAM = ["Leon", "Sully"];
  const LEGACY_REP_MAP = {
    "Sale Admin": "Leon",
    "Sale Hương": "Sully",
    "Sale Tuấn": "Leon",
    "Sale Minh": "Sully",
    "Sale Lan": "Leon"
  };

  let dbInstance = null;
  let mediaDbInstance = null;
  let salesTeamCache = [...DEFAULT_SALES_TEAM];
  let syncMode = "local"; // "local" | "server_ps" | "server_php" | "firebase"
  let serverEndpoints = { ping: "", sync: "", media: "", backups: "", base: "", info: null };
  let internalMirrorSyncUrl = "";
  let cloudConfig = { dbUrl: "", room: "nailflow-7445-main" };
  let tabChannel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("nailflow_leads_realtime_v2") : null;
  const TAB_INSTANCE_ID = "tab_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);

  // Hàng đợi Outbox bền vững: lưu lại mọi thay đổi chưa kịp đẩy lên Server khi mất mạng
  function readDirtyOutbox() {
    try {
      const raw = localStorage.getItem(LS_DIRTY_OUTBOX);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          upserts: new Set(Array.isArray(parsed.upserts) ? parsed.upserts : []),
          deletes: new Set(Array.isArray(parsed.deletes) ? parsed.deletes : [])
        };
      }
    } catch (e) {}
    return { upserts: new Set(), deletes: new Set() };
  }

  function writeDirtyOutbox(box) {
    try {
      localStorage.setItem(LS_DIRTY_OUTBOX, JSON.stringify({
        upserts: Array.from(box.upserts),
        deletes: Array.from(box.deletes)
      }));
    } catch (e) {}
  }

  function markDirtyIds(upsertIds, deleteIds) {
    const box = readDirtyOutbox();
    for (const id of upsertIds || []) {
      if (id) {
        box.upserts.add(id);
        box.deletes.delete(id);
      }
    }
    for (const id of deleteIds || []) {
      if (id) {
        box.deletes.add(id);
        box.upserts.delete(id);
      }
    }
    writeDirtyOutbox(box);
  }

  function clearDirtyIds(upsertIds, deleteIds) {
    const box = readDirtyOutbox();
    for (const id of upsertIds || []) box.upserts.delete(id);
    for (const id of deleteIds || []) box.deletes.delete(id);
    writeDirtyOutbox(box);
  }

  function mergeLeadRecordsClient(localLead, remoteLead) {
    if (!localLead) return remoteLead;
    if (!remoteLead) return localLead;
    const lTime = localLead.updatedAt || "";
    const rTime = remoteLead.updatedAt || "";
    const primary = rTime >= lTime ? remoteLead : localLead;
    const secondary = rTime >= lTime ? localLead : remoteLead;

    const merged = Object.assign({}, secondary);
    for (const k of Object.keys(primary)) {
      const val = primary[k];
      if (val !== undefined && val !== null && (val !== "" || merged[k] === undefined || k === "followUpAt" || k === "status" || k === "assignedTo")) {
        merged[k] = val;
      }
    }

    // Gộp không mất dữ liệu toàn bộ lịch sử cuộc gọi (callLogs) của cả 2 máy
    const logMap = new Map();
    for (const arr of [primary.callLogs, secondary.callLogs]) {
      const list = Array.isArray(arr) ? arr : (arr && typeof arr === "object" ? Object.values(arr) : []);
      for (const lg of list) {
        if (!lg) continue;
        const key = lg.id || `${lg.at || ""}_${lg.note || ""}`;
        if (!logMap.has(key)) logMap.set(key, lg);
      }
    }
    const mergedLogs = Array.from(logMap.values()).sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
    merged.callLogs = mergedLogs;
    merged.callCount = Math.max(Number(primary.callCount) || 0, Number(secondary.callCount) || 0, mergedLogs.length);

    // Bảo vệ trạng thái khách hàng: Không bao giờ để bản ghi "raw" từ trình duyệt mới chưa đồng bộ ghi đè mất trạng thái đã chăm sóc / đã chốt Won!
    const pStatus = primary.status || "raw";
    const sStatus = secondary.status || "raw";
    if ((merged.status || "raw") === "raw" && (pStatus !== "raw" || sStatus !== "raw")) {
      const nonRaw = pStatus !== "raw" ? pStatus : sStatus;
      const explicitRevertToRaw = mergedLogs.length > 0 && mergedLogs[0].stageTo === "raw" && mergedLogs[0].stageFrom === nonRaw;
      if (!explicitRevertToRaw) {
        merged.status = nonRaw;
      }
    }
    if ((merged.status || "raw") === "raw" && (merged.wonAt || (Number(merged.dealValue) > 0 && mergedLogs[0] && mergedLogs[0].stageTo === "won"))) {
      merged.status = "won";
    }

    // Gộp Quick Tags
    const tagSet = new Set();
    for (const arr of [primary.tags, secondary.tags]) {
      const list = Array.isArray(arr) ? arr : (arr && typeof arr === "object" ? Object.values(arr) : []);
      for (const t of list) {
        const s = String(t || "").trim();
        if (s) tagSet.add(s);
      }
    }
    merged.tags = Array.from(tagSet);
    return merged;
  }

  function hasLeadDifference(a, b) {
    if (!a || !b) return true;
    const scalarKeys = [
      "status", "assignedTo", "salonName", "ownerName", "email",
      "followUpAt", "region", "stateCode", "dealValue", "dealPackage",
      "wonAt", "paymentStatus", "callCount", "lastCalledAt", "updatedAt"
    ];
    for (const k of scalarKeys) {
      if (String(a[k] ?? "") !== String(b[k] ?? "")) return true;
    }
    const aLogs = Array.isArray(a.callLogs) ? a.callLogs.length : 0;
    const bLogs = Array.isArray(b.callLogs) ? b.callLogs.length : 0;
    if (aLogs !== bLogs) return true;
    const aTags = Array.isArray(a.tags) ? a.tags.join("|") : "";
    const bTags = Array.isArray(b.tags) ? b.tags.join("|") : "";
    if (aTags !== bTags) return true;
    const aFulf = a.fulfillment ? (a.fulfillment.updatedAt || a.fulfillment.stage || "1") : "";
    const bFulf = b.fulfillment ? (b.fulfillment.updatedAt || b.fulfillment.stage || "1") : "";
    if (aFulf !== bFulf) return true;
    return false;
  }

  function applyAuthoritativeServerLead(localLead, remoteLead) {
    if (!localLead) return remoteLead;
    const applied = Object.assign({}, localLead, remoteLead);
    // Vẫn giữ lại các ghi chú callLogs cục bộ (nếu có) không mất dữ liệu
    const logMap = new Map();
    for (const arr of [remoteLead.callLogs, localLead.callLogs]) {
      const list = Array.isArray(arr) ? arr : (arr && typeof arr === "object" ? Object.values(arr) : []);
      for (const lg of list) {
        if (!lg) continue;
        const key = lg.id || `${lg.at || ""}_${lg.note || ""}`;
        if (!logMap.has(key)) logMap.set(key, lg);
      }
    }
    applied.callLogs = Array.from(logMap.values()).sort((x, y) => String(y.at || "").localeCompare(String(x.at || "")));
    applied.callCount = Math.max(Number(remoteLead.callCount) || 0, applied.callLogs.length);
    if ((applied.status || "raw") === "raw" && (applied.wonAt || (Number(applied.dealValue) > 0 && applied.callLogs[0] && applied.callLogs[0].stageTo === "won"))) {
      applied.status = "won";
    }
    return applied;
  }

  if (tabChannel) {
    tabChannel.onmessage = async (ev) => {
      const msg = ev.data;
      if (!msg || msg.sender === TAB_INSTANCE_ID) return;
      if (msg.type === "LEADS_DELTA" && typeof remoteChangeCallback === "function") {
        remoteChangeCallback({ upserted: msg.upserts || [], deletedIds: msg.deletedIds || [] });
      }
    };
  }

  // Firebase WebSocket SDK instances
  let fbApp = null;
  let fbDb = null;
  let fbRoomRef = null;
  let fbListenersAttached = false;
  let pendingRemoteBuffer = { upserted: new Map(), deletedIds: new Set(), timer: null };

  let remoteChangeCallback = null;
  let syncStatusCallback = null;
  let pollTimer = null;
  let isSyncing = false;
  let lastKnownRevision = 0;

  function normalizeTeamRoster(rawList) {
    const out = [];
    const seen = new Set();
    for (const item of rawList || []) {
      const trimmed = String(item || "").trim();
      if (!trimmed) continue;
      const mapped = LEGACY_REP_MAP[trimmed] || trimmed;
      if (!seen.has(mapped)) {
        seen.add(mapped);
        out.push(mapped);
      }
    }
    for (const defName of DEFAULT_SALES_TEAM) {
      if (!seen.has(defName)) {
        seen.add(defName);
        out.push(defName);
      }
    }
    return out;
  }

  function getRepName() {
    const saved = localStorage.getItem(LS_REP_NAME);
    if (!saved || LEGACY_REP_MAP[saved]) {
      const mapped = saved && LEGACY_REP_MAP[saved] ? LEGACY_REP_MAP[saved] : "Leon";
      localStorage.setItem(LS_REP_NAME, mapped);
      return mapped;
    }
    return saved;
  }

  function setRepName(name) {
    const clean = (name || "").trim() || "Leon";
    localStorage.setItem(LS_REP_NAME, clean);
    return clean;
  }

  function openSingleLeadsDB(name, timeoutMs) {
    return new Promise((resolve, reject) => {
      let settled = false;
      let timer = null;
      const req = indexedDB.open(name);
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            reject(new Error("IDB_OPEN_TIMEOUT"));
          }
        }, timeoutMs);
      }
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_LEADS)) {
          const store = db.createObjectStore(STORE_LEADS, { keyPath: "id" });
          store.createIndex("phone", "phone", { unique: false });
          store.createIndex("status", "status", { unique: false });
          store.createIndex("orderIndex", "orderIndex", { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: "key" });
        }
      };
      req.onblocked = () => {
        if (!settled && timeoutMs > 0) {
          settled = true;
          if (timer) clearTimeout(timer);
          reject(new Error("IDB_OPEN_BLOCKED"));
        }
      };
      req.onsuccess = (e) => {
        if (timer) clearTimeout(timer);
        const db = e.target.result;
        if (settled) {
          try { db.close(); } catch (_) {}
          return;
        }
        settled = true;
        db.onversionchange = () => {
          try { db.close(); } catch (_) {}
          if (dbInstance === db) dbInstance = null;
        };
        resolve(db);
      };
      req.onerror = (e) => {
        if (timer) clearTimeout(timer);
        if (!settled) {
          settled = true;
          reject(e.target.error || new Error("IDB_OPEN_ERROR"));
        }
      };
    });
  }

  async function openDB() {
    if (dbInstance) return dbInstance;
    try {
      dbInstance = await openSingleLeadsDB(DB_NAME, 1800);
      return dbInstance;
    } catch (err) {
      console.warn("Primary IndexedDB blocked/timed out, switching seamlessly to fallback DB:", err && err.message);
      dbInstance = await openSingleLeadsDB(DB_NAME_FALLBACK, 0);
      return dbInstance;
    }
  }

  function openMediaDB() {
    if (mediaDbInstance) return Promise.resolve(mediaDbInstance);
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(MEDIA_DB_NAME, MEDIA_DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_MEDIA_FOLDERS)) {
          db.createObjectStore(STORE_MEDIA_FOLDERS, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_MEDIA_ITEMS)) {
          const mStore = db.createObjectStore(STORE_MEDIA_ITEMS, { keyPath: "id" });
          mStore.createIndex("folderId", "folderId", { unique: false });
        }
      };
      req.onsuccess = (e) => {
        mediaDbInstance = e.target.result;
        mediaDbInstance.onversionchange = () => {
          try { mediaDbInstance.close(); } catch (_) {}
          mediaDbInstance = null;
        };
        resolve(mediaDbInstance);
      };
      req.onerror = (e) => reject(e.target.error);
    });
  }

  async function getMeta(key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_META, "readonly");
      const req = tx.objectStore(STORE_META).get(key);
      req.onsuccess = () => resolve(req.result ? req.result.value : null);
      req.onerror = () => reject(req.error);
    });
  }

  async function setMeta(key, value) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_META, "readwrite");
      tx.objectStore(STORE_META).put({ key, value });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function getAllLeads() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_LEADS, "readonly");
      const req = tx.objectStore(STORE_LEADS).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  function sanitizeForStorage(lead) {
    const copy = {};
    for (const k in lead) {
      if (!k.startsWith("_") && lead[k] !== undefined) {
        copy[k] = lead[k];
      }
    }
    if (copy.email === undefined) copy.email = "";
    if (copy.assignedTo === undefined) copy.assignedTo = "";
    if (!Array.isArray(copy.tags)) copy.tags = [];
    if (!Array.isArray(copy.callLogs)) copy.callLogs = [];
    return copy;
  }

  async function putLeadLocalOnly(lead) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_LEADS, "readwrite");
      tx.objectStore(STORE_LEADS).put(sanitizeForStorage(lead));
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function putLeadsBatchLocalOnly(leadsArray, onProgress) {
    const db = await openDB();
    const CHUNK = 1500;
    for (let i = 0; i < leadsArray.length; i += CHUNK) {
      const slice = leadsArray.slice(i, i + CHUNK);
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_LEADS, "readwrite");
        const store = tx.objectStore(STORE_LEADS);
        for (let j = 0; j < slice.length; j++) {
          store.put(sanitizeForStorage(slice[j]));
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      if (typeof onProgress === "function") {
        onProgress(Math.min(leadsArray.length, i + CHUNK), leadsArray.length);
      }
    }
    return true;
  }

  async function deleteLeadsByIdsLocalOnly(ids) {
    if (!ids || !ids.length) return true;
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_LEADS, "readwrite");
      const store = tx.objectStore(STORE_LEADS);
      for (const id of ids) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function putLead(lead) {
    lead.updatedAt = new Date().toISOString();
    if (!lead.updatedBy) lead.updatedBy = getRepName();
    const clean = sanitizeForStorage(lead);
    await putLeadLocalOnly(clean);
    markDirtyIds([clean.id], []);
    if (tabChannel) {
      try { tabChannel.postMessage({ sender: TAB_INSTANCE_ID, type: "LEADS_DELTA", upserts: [clean], deletedIds: [] }); } catch (e) {}
    }
    pushOnlineDelta([clean], []);
    return true;
  }

  async function putLeadsBatch(leadsArray, onProgress, skipRemotePush) {
    await putLeadsBatchLocalOnly(leadsArray, onProgress);
    if (!skipRemotePush) {
      const nowIso = new Date().toISOString();
      const changedOnly = leadsArray.filter(isModifiedLead).map((l) => {
        const c = sanitizeForStorage(l);
        if (!c.updatedAt) c.updatedAt = nowIso;
        return c;
      });
      if (changedOnly.length > 0) {
        markDirtyIds(changedOnly.map((x) => x.id), []);
        if (tabChannel) {
          try { tabChannel.postMessage({ sender: TAB_INSTANCE_ID, type: "LEADS_DELTA", upserts: changedOnly, deletedIds: [] }); } catch (e) {}
        }
        pushOnlineDelta(changedOnly, []);
      }
    }
    return true;
  }

  async function deleteLeadsByIds(ids) {
    await deleteLeadsByIdsLocalOnly(ids);
    if (ids && ids.length > 0) {
      markDirtyIds([], ids);
      if (tabChannel) {
        try { tabChannel.postMessage({ sender: TAB_INSTANCE_ID, type: "LEADS_DELTA", upserts: [], deletedIds: ids }); } catch (e) {}
      }
      pushOnlineDelta([], ids);
    }
    return true;
  }

  // Đẩy TOÀN BỘ 7.445+ dữ liệu lên Firebase Realtime Database theo lô (theo yêu cầu đồng bộ toàn bộ data SĐT)
  async function syncAllLeadsToFirebase(onProgress) {
    if (syncMode !== "firebase" || !cloudConfig.dbUrl) {
      return { ok: false, error: "Chưa kết nối Firebase Realtime Database." };
    }
    const all = await getAllLeads();
    const base = `${cloudConfig.dbUrl}/nailflow_rooms/${encodeURIComponent(cloudConfig.room)}`;
    const CHUNK = 600;
    for (let i = 0; i < all.length; i += CHUNK) {
      const slice = all.slice(i, i + CHUNK);
      const patchObj = {};
      for (const item of slice) {
        patchObj[item.id] = sanitizeForStorage(item);
      }
      const res = await fetch(`${base}/leads.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patchObj)
      });
      if (!res.ok) {
        return { ok: false, error: `Lỗi ghi lô dữ liệu (${res.status})` };
      }
      if (typeof onProgress === "function") {
        onProgress(Math.min(all.length, i + CHUNK), all.length);
      }
    }
    await fetch(`${base}/meta.json`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        totalLeadsSynced: all.length,
        fullSyncedAt: new Date().toISOString(),
        syncedBy: getRepName()
      })
    });
    return { ok: true, count: all.length };
  }

  async function clearAllLeads() {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_LEADS, "readwrite");
      tx.objectStore(STORE_LEADS).clear();
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
    if (syncMode === "server_ps" || syncMode === "server_php") {
      try {
        await fetch(serverEndpoints.sync, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "reset" })
        });
      } catch (e) {}
    } else if (syncMode === "firebase" && cloudConfig.dbUrl) {
      try {
        await fetch(`${cloudConfig.dbUrl}/nailflow_rooms/${encodeURIComponent(cloudConfig.room)}/deletedIds.json`, {
          method: "DELETE"
        });
      } catch (e) {}
    }
    return true;
  }

  function isModifiedLead(l) {
    return Boolean(
      l.isDemo ||
      l.status !== "raw" ||
      l.assignedTo ||
      l.salonName ||
      l.ownerName ||
      l.email ||
      l.callCount > 0 ||
      (l.tags && l.tags.length > 0) ||
      l.followUpAt ||
      (l.callLogs && l.callLogs.length > 0) ||
      l.orderIndex > 7445
    );
  }

  function buildDemoLeads() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

    const oneHourLater = new Date(now.getTime() + 45 * 60 * 1000);
    const dueToday1 = `${todayStr}T${pad(oneHourLater.getHours())}:${pad(oneHourLater.getMinutes())}`;

    const oneHourAgo = new Date(now.getTime() - 50 * 60 * 1000);
    const dueToday2 = `${todayStr}T${pad(oneHourAgo.getHours())}:${pad(oneHourAgo.getMinutes())}`;

    const tmr = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const dueTomorrow = `${tmr.getFullYear()}-${pad(tmr.getMonth() + 1)}-${pad(tmr.getDate())}T10:30`;

    const isoNowMinus = (mins) => new Date(now.getTime() - mins * 60000).toISOString();

    return [
      {
        id: "DEMO_01",
        orderIndex: -12,
        isDemo: true,
        phone: "7145550101",
        salonName: "Luxury Bolsa Nails & Spa [MẪU]",
        ownerName: "Chị Hương (Tracy)",
        email: "tracy.bolsanails@gmail.com",
        assignedTo: "Leon",
        region: "California (Orange County / Little Saigon)",
        stateCode: "CA",
        status: "callback",
        tags: ["Đang làm khách", "Chủ tiệm thân thiện"],
        followUpAt: dueToday1,
        callCount: 2,
        lastCalledAt: isoNowMinus(95),
        updatedAt: isoNowMinus(95),
        updatedBy: "Leon",
        dealValue: 0,
        dealPackage: "",
        callLogs: [
          {
            id: "log_d1_2",
            at: isoNowMinus(95),
            by: "Leon",
            note: "Chị Hương bắt máy rất vui vẻ nhưng đang làm bột cho khách Mỹ, hẹn gọi lại trong hôm nay.",
            tags: ["Đang làm khách", "Chủ tiệm thân thiện"],
            stageTo: "callback"
          },
          {
            id: "log_d1_1",
            at: isoNowMinus(1440),
            by: "Leon",
            note: "Gọi lần 1 gặp lễ tân, báo chị chủ nghỉ thứ Tư.",
            tags: [],
            stageTo: "callback"
          }
        ]
      },
      {
        id: "DEMO_02",
        orderIndex: -11,
        isDemo: true,
        phone: "8325550102",
        salonName: "Bellaire Star Nails [MẪU]",
        ownerName: "Anh Tuấn",
        email: "tuannails.houston@yahoo.com",
        assignedTo: "Sully",
        region: "Texas (Houston)",
        stateCode: "TX",
        status: "callback",
        tags: ["Gọi lại đầu tuần"],
        followUpAt: dueToday2,
        callCount: 1,
        lastCalledAt: isoNowMinus(180),
        updatedAt: isoNowMinus(180),
        updatedBy: "Sully",
        dealValue: 0,
        dealPackage: "",
        callLogs: [
          {
            id: "log_d2_1",
            at: isoNowMinus(180),
            by: "Sully",
            note: "Tiệm đang đông khách walk-in, anh Tuấn dặn lát nữa gọi lại báo giá nhanh.",
            tags: ["Đang làm khách"],
            stageTo: "callback"
          }
        ]
      },
      {
        id: "DEMO_03",
        orderIndex: -10,
        isDemo: true,
        phone: "4045550103",
        salonName: "Peach Blossom Nail Lounge [MẪU]",
        ownerName: "Chị Thảo",
        email: "",
        assignedTo: "Leon",
        region: "Georgia (Atlanta)",
        stateCode: "GA",
        status: "callback",
        tags: ["Gọi lại đầu tuần"],
        followUpAt: dueTomorrow,
        callCount: 1,
        lastCalledAt: isoNowMinus(300),
        updatedAt: isoNowMinus(300),
        updatedBy: "Leon",
        dealValue: 0,
        dealPackage: "",
        callLogs: [
          {
            id: "log_d3_1",
            at: isoNowMinus(300),
            by: "Leon",
            note: "Không bắt máy sau 4 hồi chuông, đã để lại lời nhắn ngắn hẹn mai gọi lại.",
            tags: ["Gọi lại đầu tuần"],
            stageTo: "callback"
          }
        ]
      },
      {
        id: "DEMO_04",
        orderIndex: -9,
        isDemo: true,
        phone: "2675550104",
        salonName: "Philly Glam Nails [MẪU]",
        ownerName: "Anh Minh",
        email: "phillyglamnails@gmail.com",
        assignedTo: "Sully",
        region: "Pennsylvania (Philadelphia Metro)",
        stateCode: "PA",
        status: "low",
        tags: ["Đang dùng bên khác"],
        followUpAt: "",
        callCount: 1,
        lastCalledAt: isoNowMinus(420),
        updatedAt: isoNowMinus(420),
        updatedBy: "Sully",
        dealValue: 0,
        dealPackage: "",
        callLogs: [
          {
            id: "log_d4_1",
            at: isoNowMinus(420),
            by: "Sully",
            note: "Tiệm mới ký hợp đồng POS bên khác còn 4 tháng nữa mới hết hạn, lưu lại chăm sóc quý sau.",
            tags: ["Đang dùng bên khác"],
            stageTo: "low"
          }
        ]
      },
      {
        id: "DEMO_05",
        orderIndex: -8,
        isDemo: true,
        phone: "9165550105",
        salonName: "Golden Rose Nails & Lashes [MẪU]",
        ownerName: "Chị Lan",
        email: "",
        assignedTo: "Leon",
        region: "California (Sacramento / Elk Grove)",
        stateCode: "CA",
        status: "low",
        tags: ["Chủ tiệm thân thiện"],
        followUpAt: "",
        callCount: 1,
        lastCalledAt: isoNowMinus(1500),
        updatedAt: isoNowMinus(1500),
        updatedBy: "Leon",
        dealValue: 0,
        dealPackage: "",
        callLogs: [
          {
            id: "log_d5_1",
            at: isoNowMinus(1500),
            by: "Leon",
            note: "Mùa này tiệm hơi vắng thợ nên chưa muốn mở rộng quảng cáo ngay, nói chuyện rất lịch sự.",
            tags: ["Chủ tiệm thân thiện"],
            stageTo: "low"
          }
        ]
      },
      {
        id: "DEMO_06",
        orderIndex: -7,
        isDemo: true,
        phone: "7035550106",
        salonName: "Eden Luxe Nail Bar [MẪU]",
        ownerName: "Chị Vy (Vivian)",
        email: "vivian.edenluxe@gmail.com",
        assignedTo: "Sully",
        region: "Virginia (Arlington / Fairfax / Eden Center)",
        stateCode: "VA",
        status: "warm",
        tags: ["Xin gửi SMS", "Xin gửi Email", "Chủ tiệm thân thiện"],
        followUpAt: dueToday1,
        callCount: 2,
        lastCalledAt: isoNowMinus(60),
        updatedAt: isoNowMinus(60),
        updatedBy: "Sully",
        dealValue: 0,
        dealPackage: "",
        callLogs: [
          {
            id: "log_d6_1",
            at: isoNowMinus(60),
            by: "Sully",
            note: "Chị Vy rất quan tâm gói tăng review Google Maps cho tiệm mới sang nhượng, yêu cầu gửi bảng giá qua Email & SMS.",
            tags: ["Xin gửi SMS", "Xin gửi Email", "Chủ tiệm thân thiện"],
            stageTo: "warm"
          }
        ]
      },
      {
        id: "DEMO_07",
        orderIndex: -6,
        isDemo: true,
        phone: "4085550107",
        salonName: "Silicon Polish Spa [MẪU]",
        ownerName: "Anh Khoa (Kevin)",
        email: "kevin.siliconpolish@gmail.com",
        assignedTo: "Leon",
        region: "California (San Jose / Silicon Valley)",
        stateCode: "CA",
        status: "warm",
        tags: ["Xin gửi SMS"],
        followUpAt: "",
        callCount: 1,
        lastCalledAt: isoNowMinus(130),
        updatedAt: isoNowMinus(130),
        updatedBy: "Leon",
        dealValue: 0,
        dealPackage: "",
        callLogs: [
          {
            id: "log_d7_1",
            at: isoNowMinus(130),
            by: "Leon",
            note: "Đã gửi demo giao diện Booking Online qua email & SMS, anh Khoa hẹn bàn thêm với bà xã.",
            tags: ["Xin gửi SMS"],
            stageTo: "warm"
          }
        ]
      },
      {
        id: "DEMO_08",
        orderIndex: -5,
        isDemo: true,
        phone: "7145550108",
        salonName: "Diamond Westminster Nails [MẪU]",
        ownerName: "Chị Ngọc (Nancy)",
        email: "nancy.diamondnails@gmail.com",
        assignedTo: "Leon",
        region: "California (Orange County / Little Saigon)",
        stateCode: "CA",
        status: "hot",
        tags: ["Chủ tiệm thân thiện", "Xin gửi SMS"],
        followUpAt: dueToday1,
        callCount: 3,
        lastCalledAt: isoNowMinus(35),
        updatedAt: isoNowMinus(35),
        updatedBy: "Leon",
        dealValue: 0,
        dealPackage: "",
        callLogs: [
          {
            id: "log_d8_2",
            at: isoNowMinus(35),
            by: "Leon",
            note: "Chị Ngọc rất ưng gói Combo POS + SMS Check-in 14 bàn nail! Đang xin giảm thêm 10% phí setup năm đầu là chốt luôn.",
            tags: ["Chủ tiệm thân thiện"],
            stageTo: "hot"
          },
          {
            id: "log_d8_1",
            at: isoNowMinus(1320),
            by: "Leon",
            note: "Đã gửi video demo qua SMS, chị khen dễ bấm cho thợ lớn tuổi.",
            tags: ["Xin gửi SMS"],
            stageTo: "warm"
          }
        ]
      },
      {
        id: "DEMO_09",
        orderIndex: -4,
        isDemo: true,
        phone: "9545550109",
        salonName: "Sunshine Broward Nail Spa [MẪU]",
        ownerName: "Anh Hùng",
        email: "hung.sunshinespa@outlook.com",
        assignedTo: "Sully",
        region: "Florida (Fort Lauderdale / Broward)",
        stateCode: "FL",
        status: "hot",
        tags: ["Chủ tiệm thân thiện"],
        followUpAt: dueTomorrow,
        callCount: 2,
        lastCalledAt: isoNowMinus(75),
        updatedAt: isoNowMinus(75),
        updatedBy: "Sully",
        dealValue: 0,
        dealPackage: "",
        callLogs: [
          {
            id: "log_d9_1",
            at: isoNowMinus(75),
            by: "Sully",
            note: "Anh Hùng đồng ý gói Marketing 6 tháng cho 2 tiệm ở Florida, đang chờ kế toán kiểm tra hợp đồng qua email.",
            tags: ["Chủ tiệm thân thiện"],
            stageTo: "hot"
          }
        ]
      },
      {
        id: "DEMO_10",
        orderIndex: -3,
        isDemo: true,
        phone: "6265550110",
        salonName: "Pasadena Royal Nails & Spa [MẪU]",
        ownerName: "Chị Mai (Michelle)",
        email: "michelle.royalnails@gmail.com",
        assignedTo: "Leon",
        region: "California (Pasadena / San Gabriel Valley)",
        stateCode: "CA",
        status: "won",
        tags: ["Chủ tiệm thân thiện"],
        followUpAt: "",
        callCount: 3,
        lastCalledAt: isoNowMinus(25),
        updatedAt: isoNowMinus(25),
        updatedBy: "Leon",
        wonAt: isoNowMinus(25),
        dealValue: 1290,
        dealPackage: "Combo POS Check-in & Marketing Google Maps (12 tháng)",
        callLogs: [
          {
            id: "log_d10_1",
            at: isoNowMinus(25),
            by: "Leon",
            note: "🎉 ĐÃ CHỐT THÀNH CÔNG! Chị Mai thanh toán đủ gói $1,290/năm và nhận hóa đơn qua email.",
            tags: ["Chủ tiệm thân thiện"],
            stageTo: "won"
          }
        ]
      },
      {
        id: "DEMO_11",
        orderIndex: -2,
        isDemo: true,
        phone: "2815550111",
        salonName: "Sugar Land Orchid Nails [MẪU]",
        ownerName: "Anh Phúc",
        email: "orchidnails.tx@gmail.com",
        assignedTo: "Sully",
        region: "Texas (Houston Suburbs / Sugar Land)",
        stateCode: "TX",
        status: "won",
        tags: ["Xin gửi SMS", "Chủ tiệm thân thiện"],
        followUpAt: "",
        callCount: 2,
        lastCalledAt: isoNowMinus(110),
        updatedAt: isoNowMinus(110),
        updatedBy: "Sully",
        wonAt: isoNowMinus(110),
        dealValue: 799,
        dealPackage: "Gói Website Booking & SMS Tự Động Tiệm Nail",
        callLogs: [
          {
            id: "log_d11_1",
            at: isoNowMinus(110),
            by: "Sully",
            note: "🎉 Chốt đơn ngay cuộc gọi thứ 2 sau khi anh Phúc xem bản demo trên điện thoại ($799).",
            tags: ["Xin gửi SMS", "Chủ tiệm thân thiện"],
            stageTo: "won"
          }
        ]
      },
      {
        id: "DEMO_12",
        orderIndex: -1,
        isDemo: true,
        phone: "9195550112",
        salonName: "Số cũ đã sang tiệm [MẪU]",
        ownerName: "",
        email: "",
        assignedTo: "Sully",
        region: "North Carolina (Raleigh / Durham / Cary)",
        stateCode: "NC",
        status: "lost",
        tags: [],
        followUpAt: "",
        callCount: 1,
        lastCalledAt: isoNowMinus(210),
        updatedAt: isoNowMinus(210),
        updatedBy: "Sully",
        dealValue: 0,
        dealPackage: "",
        callLogs: [
          {
            id: "log_d12_1",
            at: isoNowMinus(210),
            by: "Sully",
            note: "Số điện thoại hiện đã đổi chủ cá nhân không còn mở tiệm Nail, chuyển vào Lưu trữ.",
            tags: [],
            stageTo: "lost"
          }
        ]
      }
    ];
  }

  function createLeadFromPhone(phone10, indexOneBased, extra) {
    const cleanPhone = window.NailAreaEngine.normalizeUSPhone(phone10);
    const area = window.NailAreaEngine.lookupAreaInfo(cleanPhone);
    const ex = extra || {};
    return {
      id: ex.id || `L_${String(indexOneBased).padStart(5, "0")}_${cleanPhone}`,
      orderIndex: typeof ex.orderIndex === "number" ? ex.orderIndex : indexOneBased,
      isDemo: Boolean(ex.isDemo),
      phone: cleanPhone,
      salonName: ex.salonName || "",
      ownerName: ex.ownerName || "",
      email: ex.email || "",
      assignedTo: ex.assignedTo || "",
      region: ex.region || area.regionName,
      stateCode: ex.stateCode || area.stateCode,
      status: ex.status || "raw",
      tags: Array.isArray(ex.tags) ? ex.tags : [],
      followUpAt: ex.followUpAt || "",
      callCount: Number(ex.callCount) || 0,
      lastCalledAt: ex.lastCalledAt || "",
      updatedAt: ex.updatedAt || "",
      updatedBy: ex.updatedBy || "",
      wonAt: ex.wonAt || "",
      dealValue: Number(ex.dealValue) || 0,
      dealPackage: ex.dealPackage || "",
      callLogs: Array.isArray(ex.callLogs) ? ex.callLogs : []
    };
  }

  // ==================== FIREBASE WEBSOCKET REAL-TIME ENGINE ====================
  function parseCloudParamsFromUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      const cloudParam = params.get("cloud");
      const roomParam = params.get("room");
      if (cloudParam) {
        let decoded = cloudParam;
        if (!/^https?:\/\//i.test(cloudParam)) {
          try { decoded = atob(cloudParam); } catch (e) {}
        }
        decoded = decoded.trim().replace(/\/+$/, "");
        if (/^https:\/\//i.test(decoded)) {
          localStorage.setItem(LS_CLOUD_URL, decoded);
          if (roomParam) localStorage.setItem(LS_CLOUD_ROOM, roomParam);
        }
      }
    } catch (e) {}

    const defCfg = window.NAILFLOW_FIREBASE_DEFAULT || {};
    const savedUrl = (localStorage.getItem(LS_CLOUD_URL) || defCfg.databaseURL || "").trim().replace(/\/+$/, "");
    const savedRoom = (localStorage.getItem(LS_CLOUD_ROOM) || defCfg.room || "nailflow-7445-main").trim();

    cloudConfig.dbUrl = savedUrl;
    cloudConfig.room = savedRoom || "nailflow-7445-main";
  }

  function detachFirebaseWebSocket() {
    if (fbRoomRef && fbListenersAttached) {
      try {
        fbRoomRef.child("leads").off();
        fbRoomRef.child("deletedIds").off();
        fbRoomRef.child("salesTeam").off();
      } catch (e) {}
      fbListenersAttached = false;
    }
  }

  function queueIncomingRemoteUpdate(leadObj, deletedId) {
    if (leadObj && leadObj.id) {
      pendingRemoteBuffer.upserted.set(leadObj.id, leadObj);
      pendingRemoteBuffer.deletedIds.delete(leadObj.id);
    }
    if (deletedId) {
      pendingRemoteBuffer.deletedIds.add(deletedId);
      pendingRemoteBuffer.upserted.delete(deletedId);
    }
    if (pendingRemoteBuffer.timer) clearTimeout(pendingRemoteBuffer.timer);
    pendingRemoteBuffer.timer = setTimeout(flushIncomingRemoteBuffer, 90);
  }

  async function flushIncomingRemoteBuffer() {
    const upserts = Array.from(pendingRemoteBuffer.upserted.values());
    const deletes = Array.from(pendingRemoteBuffer.deletedIds.values());
    pendingRemoteBuffer.upserted.clear();
    pendingRemoteBuffer.deletedIds.clear();

    if (upserts.length === 0 && deletes.length === 0) return;

    const currentAll = await getAllLeads();
    const localMap = new Map();
    for (const l of currentAll) localMap.set(l.id, l);

    const applyUpserts = [];
    const applyDeletes = [];

    for (const delId of deletes) {
      if (localMap.has(delId)) applyDeletes.push(delId);
    }

    const dirtyBox = readDirtyOutbox();
    for (const rLead of upserts) {
      if (!Array.isArray(rLead.tags)) rLead.tags = rLead.tags ? Object.values(rLead.tags) : [];
      if (!Array.isArray(rLead.callLogs)) rLead.callLogs = rLead.callLogs ? Object.values(rLead.callLogs) : [];
      const lLead = localMap.get(rLead.id);
      if (!lLead) {
        applyUpserts.push(rLead);
      } else if (!dirtyBox.upserts.has(rLead.id)) {
        if (hasLeadDifference(lLead, rLead)) {
          applyUpserts.push(applyAuthoritativeServerLead(lLead, rLead));
        }
      } else if (hasLeadDifference(lLead, rLead)) {
        applyUpserts.push(mergeLeadRecordsClient(lLead, rLead));
      }
    }

    if (applyDeletes.length > 0) await deleteLeadsByIdsLocalOnly(applyDeletes);
    if (applyUpserts.length > 0) await putLeadsBatchLocalOnly(applyUpserts);

    if ((applyDeletes.length > 0 || applyUpserts.length > 0) && typeof remoteChangeCallback === "function") {
      remoteChangeCallback({ upserted: applyUpserts, deletedIds: applyDeletes });
    }
  }

  function attachFirebaseWebSocket() {
    if (!window.firebase || !window.firebase.database || !cloudConfig.dbUrl) {
      return false;
    }
    try {
      detachFirebaseWebSocket();
      const appName = "nailflow_" + btoa(cloudConfig.dbUrl).replace(/[^a-zA-Z0-9]/g, "").slice(0, 16);
      const existingApp = window.firebase.apps.find((a) => a.name === appName);
      fbApp = existingApp || window.firebase.initializeApp({ databaseURL: cloudConfig.dbUrl }, appName);
      fbDb = fbApp.database();
      fbRoomRef = fbDb.ref(`nailflow_rooms/${cloudConfig.room}`);

      // Chỉ lắng nghe qua WebSocket các bản ghi có cập nhật (updatedAt >= "2000-01-01")
      // giúp kho Firebase lưu đủ toàn bộ 7.445 SĐT mà băng thông tải theo thời gian thực cực nhẹ (< 1KB)!
      const activeQuery = fbRoomRef.child("leads").orderByChild("updatedAt").startAt("2000-01-01");

      activeQuery.on("child_added", (snap) => {
        const val = snap.val();
        if (val && val.id) queueIncomingRemoteUpdate(val, null);
      });
      activeQuery.on("child_changed", (snap) => {
        const val = snap.val();
        if (val && val.id) queueIncomingRemoteUpdate(val, null);
      });
      fbRoomRef.child("leads").on("child_removed", (snap) => {
        if (snap.key) queueIncomingRemoteUpdate(null, snap.key);
      });
      fbRoomRef.child("deletedIds").on("child_added", (snap) => {
        if (snap.key) queueIncomingRemoteUpdate(null, snap.key);
      });
      fbRoomRef.child("salesTeam").on("value", async (snap) => {
        const arr = snap.val();
        if (Array.isArray(arr) && arr.length > 0) {
          salesTeamCache = normalizeTeamRoster(arr);
          await setMeta("sales_team_v1", salesTeamCache);
          if (typeof remoteChangeCallback === "function") {
            remoteChangeCallback({ upserted: [], deletedIds: [], salesTeamUpdated: true });
          }
        }
      });

      fbListenersAttached = true;
      return true;
    } catch (err) {
      console.warn("Firebase WebSocket fallback to REST:", err);
      return false;
    }
  }

  let cachedGhRelays = { list: [], at: 0 };
  const GH_RAW_LIVE_RELAY = "https://raw.githubusercontent.com/davidtranvgc-glitch/nailflow-crm/main/live-relay.json";

  async function discoverLiveRelayFromGithub(forceRefresh) {
    if (!forceRefresh && cachedGhRelays.list.length > 0 && (Date.now() - cachedGhRelays.at) < 45000) {
      return cachedGhRelays.list;
    }
    const urls = [];

    // 1. Tệp live-relay.json cùng thư mục (nhanh nhất, không giới hạn lượt gọi)
    if (window.location.protocol !== "file:") {
      try {
        const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
        const t = ctrl ? setTimeout(() => ctrl.abort(), 3000) : null;
        const rLocal = await fetch(`live-relay.json?t=${Date.now()}`, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined });
        if (t) clearTimeout(t);
        if (rLocal.ok) {
          const dLocal = await rLocal.json();
          if (dLocal && dLocal.relayUrl && /^https?:\/\//i.test(dLocal.relayUrl)) {
            urls.push(dLocal.relayUrl.trim().replace(/\/+$/, ""));
          }
        }
      } catch (e) {}
    }

    // 2. GitHub Raw Content (Không giới hạn 60 req/giờ như api.github.com!)
    try {
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const t = ctrl ? setTimeout(() => ctrl.abort(), 3800) : null;
      const rRaw = await fetch(`${GH_RAW_LIVE_RELAY}?t=${Date.now()}`, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined });
      if (t) clearTimeout(t);
      if (rRaw.ok) {
        const dRaw = await rRaw.json();
        if (dRaw && dRaw.relayUrl && /^https?:\/\//i.test(dRaw.relayUrl)) {
          const u = dRaw.relayUrl.trim().replace(/\/+$/, "");
          if (!urls.includes(u)) urls.push(u);
        }
      }
    } catch (e) {}

    // 3. Fallback GitHub Contents API (chỉ gọi khi chưa tìm thấy hoặc cần làm mới tức thì)
    if (urls.length === 0 || forceRefresh) {
      try {
        const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
        const t = ctrl ? setTimeout(() => ctrl.abort(), 3500) : null;
        const res = await fetch(GH_LIVE_RELAY_API, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined });
        if (t) clearTimeout(t);
        if (res.ok) {
          const meta = await res.json();
          if (meta && meta.content) {
            const decoded = JSON.parse(atob(String(meta.content).replace(/\s/g, "")));
            if (decoded && decoded.relayUrl && /^https?:\/\//i.test(decoded.relayUrl)) {
              const u = decoded.relayUrl.trim().replace(/\/+$/, "");
              if (!urls.includes(u)) urls.unshift(u);
            }
          }
        }
      } catch (e) {}
    }

    if (urls.length > 0) {
      cachedGhRelays = { list: urls, at: Date.now() };
    }
    return urls;
  }

  async function probeServerBase(base, timeoutMs) {
    const clean = (base || "").replace(/\/+$/, "");
    const pingUrl = clean ? `${clean}/api/ping` : "/api/ping";
    try {
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs || 6500) : null;
      const res = await fetch(pingUrl, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined });
      if (timer) clearTimeout(timer);
      if (res.ok && (res.headers.get("content-type") || "").includes("application/json")) {
        const data = await res.json();
        if (data && data.ok) return { base: clean, data };
      }
    } catch (e) {}
    return null;
  }

  async function detectBackendMode(forceReprobe) {
    parseCloudParamsFromUrl();
    internalMirrorSyncUrl = "";

    const host = (window.location.hostname || "").toLowerCase();
    const isGithubPages = host.endsWith("github.io");
    const isHttpsOrigin = window.location.protocol === "https:";

    // 1. Khi mở trực tiếp trên Link Tunnel (.trycloudflare.com), Localhost hoặc LAN IP:
    // Dò ngay chính Origin hiện tại với thời gian chờ rộng + tự động thử lại nếu máy chủ đang bận tải file tĩnh!
    let foundServer = null;
    if (window.location.protocol !== "file:" && !isGithubPages) {
      foundServer = await probeServerBase("", 6500);
      if (!foundServer) {
        await new Promise((r) => setTimeout(r, 420));
        foundServer = await probeServerBase("", 7500);
      }
    }

    if (!foundServer && window.location.protocol !== "file:" && !isGithubPages) {
      try {
        const resPhp = await fetch("api.php?action=ping", { cache: "no-store" });
        if (resPhp.ok && (resPhp.headers.get("content-type") || "").includes("application/json")) {
          const dataPhp = await resPhp.json();
          if (dataPhp && dataPhp.ok) {
            serverEndpoints = {
              base: "",
              ping: "api.php?action=ping",
              sync: "api.php?action=sync",
              media: "api.php?action=media",
              backups: "api.php?action=daily_backups",
              info: dataPhp
            };
            internalMirrorSyncUrl = serverEndpoints.sync;
            if (!cloudConfig.dbUrl) {
              syncMode = "server_php";
              notifySyncStatus("online", "Hosting Realtime 24/7");
              try {
                window.dispatchEvent(new CustomEvent("simplecrm:backend-ready", { detail: { mode: syncMode, base: "" } }));
              } catch (e) {}
              return syncMode;
            }
          }
        }
      } catch (e) {}
    }

    if (!foundServer) {
      const urlParams = new URLSearchParams(window.location.search);
      const paramRelay = (urlParams.get("relay") || "").trim().replace(/\/+$/, "");
      const savedRelay = (localStorage.getItem("simplecrm_mail_relay_url") || "").trim().replace(/\/+$/, "");
      const defaultRelay = ((window.SIMPLECRM_MAIL_DEFAULT && window.SIMPLECRM_MAIL_DEFAULT.relayUrl) || "").trim().replace(/\/+$/, "");
      const ghRelays = await discoverLiveRelayFromGithub(Boolean(forceReprobe));

      // Không gọi http://127.0.0.1:8895 từ trang https:// để tránh bị trình duyệt chặn Mixed Content / hỏi quyền mạng cục bộ
      const rawCandidates = [
        ...(!isHttpsOrigin ? ["http://127.0.0.1:8895"] : []),
        paramRelay,
        ...ghRelays,
        defaultRelay,
        savedRelay
      ].filter((u) => {
        if (!/^https?:\/\//i.test(u)) return false;
        if (isHttpsOrigin && /^http:\/\//i.test(u)) return false;
        return true;
      });
      const candidates = Array.from(new Set(rawCandidates));

      for (const cand of candidates) {
        let hit = await probeServerBase(cand, cand.includes("127.0.0.1") ? 2000 : 6500);
        if (!hit && !cand.includes("127.0.0.1")) {
          await new Promise((r) => setTimeout(r, 350));
          hit = await probeServerBase(cand, 7000);
        }
        if (hit) {
          foundServer = hit;
          break;
        }
      }
    }

    if (foundServer) {
      const b = foundServer.base;
      const d = foundServer.data;
      if (b && /^https:\/\//i.test(b)) {
        try {
          localStorage.setItem("simplecrm_mail_relay_url", b);
          if (window.SIMPLECRM_MAIL_DEFAULT) window.SIMPLECRM_MAIL_DEFAULT.relayUrl = b;
        } catch (e) {}
      } else if (d && d.publicUrl && /^https:\/\//i.test(d.publicUrl)) {
        try {
          localStorage.setItem("simplecrm_mail_relay_url", d.publicUrl);
          if (window.SIMPLECRM_MAIL_DEFAULT) window.SIMPLECRM_MAIL_DEFAULT.relayUrl = d.publicUrl;
        } catch (e) {}
      }

      serverEndpoints = {
        base: b,
        ping: b ? `${b}/api/ping` : "/api/ping",
        sync: b ? `${b}/api/online-sync` : "/api/online-sync",
        media: b ? `${b}/api/media` : "/api/media",
        backups: b ? `${b}/api/daily-backups` : "/api/daily-backups",
        info: Object.assign({}, d, { publicUrl: d.publicUrl || (b.startsWith("https://") ? b : "") })
      };
      internalMirrorSyncUrl = serverEndpoints.sync;
    }

    if (cloudConfig.dbUrl && /^https:\/\//i.test(cloudConfig.dbUrl)) {
      syncMode = "firebase";
      notifySyncStatus("online", internalMirrorSyncUrl ? "Cloud + CRM Nội Bộ Live" : "Firebase Cloud Live");
      try {
        window.dispatchEvent(new CustomEvent("simplecrm:backend-ready", { detail: { mode: syncMode, base: serverEndpoints.base || "" } }));
      } catch (e) {}
      return syncMode;
    }

    if (foundServer) {
      syncMode = "server_ps";
      const isDirectLocal = foundServer.base === "" || foundServer.base.includes("127.0.0.1");
      notifySyncStatus("online", isDirectLocal ? "CRM Nội Bộ Realtime" : "Realtime Online Live");
      try {
        window.dispatchEvent(new CustomEvent("simplecrm:backend-ready", { detail: { mode: syncMode, base: serverEndpoints.base || "" } }));
      } catch (e) {}
      return syncMode;
    }

    syncMode = "local";
    notifySyncStatus("local", "Lưu cục bộ (Chờ kết nối...)");
    return syncMode;
  }

  function notifySyncStatus(stateStr, label) {
    if (typeof syncStatusCallback === "function") {
      syncStatusCallback({ mode: syncMode, state: stateStr, label, serverInfo: serverEndpoints.info, cloudConfig });
    }
  }

  async function pushOnlineDelta(upserts, deletedIds) {
    const cleanUpserts = (upserts || []).map(sanitizeForStorage);
    const cleanDeletes = deletedIds || [];
    if (cleanUpserts.length === 0 && cleanDeletes.length === 0) return false;
    if (syncMode === "local") return false;

    let pushedSuccess = false;
    try {
      if (syncMode === "firebase" && cloudConfig.dbUrl) {
        if (fbRoomRef && fbListenersAttached) {
          const updates = {};
          for (const item of cleanUpserts) {
            updates[`leads/${item.id}`] = item;
            updates[`deletedIds/${item.id}`] = null;
          }
          const nowIso = new Date().toISOString();
          for (const id of cleanDeletes) {
            updates[`deletedIds/${id}`] = nowIso;
            updates[`leads/${id}`] = null;
          }
          await fbRoomRef.update(updates);
          pushedSuccess = true;
        } else {
          const base = `${cloudConfig.dbUrl}/nailflow_rooms/${encodeURIComponent(cloudConfig.room)}`;
          if (cleanUpserts.length > 0) {
            const patchMap = {};
            for (const item of cleanUpserts) patchMap[item.id] = item;
            const r1 = await fetch(`${base}/leads.json`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(patchMap)
            });
            if (r1.ok) pushedSuccess = true;
          }
          if (cleanDeletes.length > 0) {
            const delPatch = {};
            const delLeadsPatch = {};
            const nowIso = new Date().toISOString();
            for (const id of cleanDeletes) {
              delPatch[id] = nowIso;
              delLeadsPatch[id] = null;
            }
            await Promise.all([
              fetch(`${base}/deletedIds.json`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(delPatch) }),
              fetch(`${base}/leads.json`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(delLeadsPatch) })
            ]);
            pushedSuccess = true;
          }
        }

        // Đồng bộ song song về CRM Nội Bộ (server.ps1 / daily-backups) nếu có kết nối
        if (internalMirrorSyncUrl) {
          fetch(internalMirrorSyncUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "push", by: getRepName(), upserts: cleanUpserts, deletedIds: cleanDeletes })
          }).catch(() => {});
        }
      } else if (syncMode === "server_ps" || syncMode === "server_php") {
        const CHUNK = 350;
        for (let i = 0; i < Math.max(1, cleanUpserts.length); i += CHUNK) {
          const sliceUp = cleanUpserts.slice(i, i + CHUNK);
          const sliceDel = i === 0 ? cleanDeletes : [];
          const res = await fetch(serverEndpoints.sync, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "push",
              by: getRepName(),
              upserts: sliceUp,
              deletedIds: sliceDel
            })
          });
          if (res.ok) {
            const data = await res.json();
            if (data && typeof data.revision === "number") {
              lastKnownRevision = Math.max(lastKnownRevision, data.revision);
            }
            pushedSuccess = true;
          } else {
            pushedSuccess = false;
            break;
          }
        }
      }

      if (pushedSuccess) {
        clearDirtyIds(cleanUpserts.map((x) => x.id), cleanDeletes);
      }
    } catch (e) {
      pushedSuccess = false;
    }
    return pushedSuccess;
  }

  async function pullOnlineDelta(forceApply) {
    if (syncMode === "local" || isSyncing) return { changed: false, pushedCount: 0, pulledCount: 0 };
    if (syncMode === "firebase" && fbListenersAttached && !forceApply) {
      return { changed: false, pushedCount: 0, pulledCount: 0 };
    }

    isSyncing = true;
    try {
      let remotePayload = null;

      if (syncMode === "server_ps" || syncMode === "server_php") {
        const sep = serverEndpoints.sync.includes("?") ? "&" : "?";
        const res = await fetch(`${serverEndpoints.sync}${sep}since=${forceApply ? 0 : lastKnownRevision}`, { cache: "no-store" });
        if (!res.ok) return { changed: false, pushedCount: 0, pulledCount: 0 };
        remotePayload = await res.json();
        if (remotePayload && remotePayload.serverInfo) serverEndpoints.info = remotePayload.serverInfo;
        if (remotePayload && remotePayload.upToDate && !forceApply) return { changed: false, pushedCount: 0, pulledCount: 0 };
      } else if (syncMode === "firebase" && cloudConfig.dbUrl) {
        const base = `${cloudConfig.dbUrl}/nailflow_rooms/${encodeURIComponent(cloudConfig.room)}`;
        const [leadsRes, delRes] = await Promise.all([
          fetch(`${base}/leads.json?orderBy=%22updatedAt%22&startAt=%222000-01-01%22`, { cache: "no-store" }),
          fetch(`${base}/deletedIds.json`, { cache: "no-store" })
        ]);
        const leadsObj = leadsRes.ok ? (await leadsRes.json()) || {} : {};
        const delObj = delRes.ok ? (await delRes.json()) || {} : {};
        remotePayload = { revision: Date.now(), leads: leadsObj, deletedIds: delObj };
      }

      if (!remotePayload) return { changed: false, pushedCount: 0, pulledCount: 0 };
      if (typeof remotePayload.revision === "number") lastKnownRevision = remotePayload.revision;

      if (Array.isArray(remotePayload.salesTeam) && remotePayload.salesTeam.length > 0) {
        const normalizedRemote = normalizeTeamRoster(remotePayload.salesTeam);
        if (JSON.stringify(normalizedRemote) !== JSON.stringify(salesTeamCache)) {
          salesTeamCache = normalizedRemote;
          await setMeta("sales_team_v1", salesTeamCache);
        }
      }

      const remoteLeadsMap = remotePayload.leads || {};
      const remoteDeletedMap = remotePayload.deletedIds || {};

      const currentAll = await getAllLeads();
      const localMap = new Map();
      for (const l of currentAll) localMap.set(l.id, l);

      const dirtyBox = readDirtyOutbox();
      const hasInitialSynced = Boolean(await getMeta("initial_server_synced_v2"));

      const toUpsertLocal = [];
      const toDeleteLocal = [];
      const toPushUpRemote = [];

      for (const delId of Object.keys(remoteDeletedMap)) {
        if (localMap.has(delId)) toDeleteLocal.push(delId);
      }

      for (const id of Object.keys(remoteLeadsMap)) {
        if (remoteDeletedMap[id]) continue;
        const rLead = remoteLeadsMap[id];
        if (!rLead || !rLead.id) continue;
        if (!Array.isArray(rLead.tags)) rLead.tags = rLead.tags ? Object.values(rLead.tags) : [];
        if (!Array.isArray(rLead.callLogs)) rLead.callLogs = rLead.callLogs ? Object.values(rLead.callLogs) : [];
        if ((rLead.status || "raw") === "raw" && (rLead.wonAt || (Number(rLead.dealValue) > 0 && rLead.callLogs[0] && rLead.callLogs[0].stageTo === "won"))) {
          rLead.status = "won";
        }

        const lLead = localMap.get(id);
        const isLocalDirty = dirtyBox.upserts.has(id);

        if (!lLead) {
          toUpsertLocal.push(rLead);
        } else if (!isLocalDirty) {
          // Máy này KHÔNG có thay đổi Offline chờ đẩy cho khách này -> Máy chủ là nguồn chuẩn 100% (không bị chặn bởi lệch đồng hồ giữa các máy!)
          if (!hasInitialSynced || hasLeadDifference(lLead, rLead)) {
            const applied = applyAuthoritativeServerLead(lLead, rLead);
            toUpsertLocal.push(applied);
            const rLogs = Array.isArray(rLead.callLogs) ? rLead.callLogs.length : 0;
            if (hasInitialSynced && Array.isArray(applied.callLogs) && applied.callLogs.length > rLogs) {
              toPushUpRemote.push(sanitizeForStorage(applied));
            }
          }
        } else {
          // Máy này vừa có thay đổi Offline trong dirtyOutbox vừa có bản ghi trên Server -> Gộp thông minh 2 chiều
          const merged = mergeLeadRecordsClient(lLead, rLead);
          toUpsertLocal.push(merged);
          toPushUpRemote.push(sanitizeForStorage(merged));
        }
      }

      // Khi forceApply === true:
      // - Nếu là trình duyệt ĐÃ từng đồng bộ hoặc có thao tác lưu trong dirtyOutbox (VD: làm Offline khi rớt mạng), đẩy toàn bộ thay đổi lên Server!
      // - Nếu là trình duyệt MỚI TINH vừa mở trang lần đầu (!hasInitialSynced && !isDirty), TUYỆT ĐỐI KHÔNG đẩy data gốc chưa đồng bộ lên đè dữ liệu Server!
      if (forceApply) {
        const pushedIds = new Set(toPushUpRemote.map((x) => x.id));
        for (const l of currentAll) {
          if (remoteDeletedMap[l.id] || pushedIds.has(l.id)) continue;
          const isDirty = dirtyBox.upserts.has(l.id);
          const isUserEditedRealLead = hasInitialSynced && !l.isDemo && isModifiedLead(l);
          if (!isDirty && !isUserEditedRealLead) continue;

          const rLead = remoteLeadsMap[l.id];
          if (!rLead) {
            const clean = sanitizeForStorage(l);
            if (!clean.updatedAt) clean.updatedAt = new Date().toISOString();
            toPushUpRemote.push(clean);
            pushedIds.add(l.id);
          } else {
            const lTime = l.updatedAt || "";
            const rTime = rLead.updatedAt || "";
            const rLogs = Array.isArray(rLead.callLogs) ? rLead.callLogs.length : 0;
            const lLogs = Array.isArray(l.callLogs) ? l.callLogs.length : 0;
            if (isDirty || lTime > rTime || lLogs > rLogs) {
              const merged = mergeLeadRecordsClient(l, rLead);
              toPushUpRemote.push(sanitizeForStorage(merged));
              toUpsertLocal.push(merged);
              pushedIds.add(l.id);
            }
          }
        }
      }

      if (toDeleteLocal.length > 0) await deleteLeadsByIdsLocalOnly(toDeleteLocal);
      if (toUpsertLocal.length > 0) await putLeadsBatchLocalOnly(toUpsertLocal);
      if (!hasInitialSynced) {
        await setMeta("initial_server_synced_v2", true);
      }

      if (toPushUpRemote.length > 0) {
        await pushOnlineDelta(toPushUpRemote, Array.from(dirtyBox.deletes));
      }

      const didChange = toDeleteLocal.length > 0 || toUpsertLocal.length > 0;
      if (didChange && typeof remoteChangeCallback === "function") {
        remoteChangeCallback({ upserted: toUpsertLocal, deletedIds: toDeleteLocal, salesTeamUpdated: true });
      }
      return { changed: didChange, pushedCount: toPushUpRemote.length, pulledCount: toUpsertLocal.length };
    } catch (e) {
      return { changed: false, pushedCount: 0, pulledCount: 0 };
    } finally {
      isSyncing = false;
    }
  }

  let focusListenersBound = false;
  function startRealtimeSync() {
    if (pollTimer) clearInterval(pollTimer);
    detachFirebaseWebSocket();

    if (!focusListenersBound) {
      focusListenersBound = true;
      window.addEventListener("focus", () => pullOnlineDelta(false));
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") pullOnlineDelta(false);
      });
      window.addEventListener("online", () => {
        detectBackendMode(true).then(() => {
          startRealtimeSync();
          pullOnlineDelta(true);
        });
      });
    }

    if (syncMode === "local") return;

    if (syncMode === "firebase") {
      const wsOk = attachFirebaseWebSocket();
      if (!wsOk) {
        pollTimer = setInterval(() => pullOnlineDelta(false), 2000);
      }
      return;
    }

    // Đồng bộ Realtime tốc độ cao ~1.2 giây khi đang mở tab (nhẹ < 80 bytes mỗi nhịp kiểm tra revision)
    pollTimer = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      pullOnlineDelta(false);
    }, 1200);
  }

  async function configureCloudRoom(dbUrl, roomName) {
    const cleanUrl = (dbUrl || "").trim().replace(/\/+$/, "");
    const cleanRoom = (roomName || "nailflow-7445-main").trim() || "nailflow-7445-main";

    if (!cleanUrl) {
      localStorage.removeItem(LS_CLOUD_URL);
      localStorage.removeItem(LS_CLOUD_ROOM);
      detachFirebaseWebSocket();
      cloudConfig = { dbUrl: "", room: "nailflow-7445-main" };
      await detectBackendMode();
      startRealtimeSync();
      return { ok: true, mode: syncMode };
    }

    try {
      const testRes = await fetch(`${cleanUrl}/nailflow_rooms/${encodeURIComponent(cleanRoom)}/ping.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ at: new Date().toISOString(), by: getRepName() })
      });
      if (!testRes.ok) {
        return { ok: false, error: `Máy chủ trả về mã ${testRes.status}. Hãy kiểm tra Rules (read/write: true) của Firebase Realtime DB.` };
      }
    } catch (err) {
      return { ok: false, error: "Không thể kết nối tới URL Cloud Database này. Vui lòng kiểm tra lại đường dẫn HTTPS." };
    }

    localStorage.setItem(LS_CLOUD_URL, cleanUrl);
    localStorage.setItem(LS_CLOUD_ROOM, cleanRoom);
    cloudConfig = { dbUrl: cleanUrl, room: cleanRoom };
    syncMode = "firebase";
    notifySyncStatus("online", "Firebase Cloud Live");

    startRealtimeSync();
    const all = await getAllLeads();
    const modified = all.filter(isModifiedLead).map((l) => {
      const c = sanitizeForStorage(l);
      if (!c.updatedAt) c.updatedAt = new Date().toISOString();
      return c;
    });
    if (modified.length > 0) {
      await pushOnlineDelta(modified, []);
    }
    return { ok: true, mode: "firebase" };
  }

  function buildShareableLink() {
    const baseUrl = window.location.origin + window.location.pathname;
    const defCfg = window.NAILFLOW_FIREBASE_DEFAULT || {};
    // Nếu URL Firebase đã được gắn mặc định vào mã nguồn trang web, đường link chia sẻ cực gọn gàng không cần tham số!
    if (syncMode === "firebase" && defCfg.databaseURL && defCfg.databaseURL.replace(/\/+$/, "") === cloudConfig.dbUrl && (defCfg.room || "nailflow-7445-main") === cloudConfig.room) {
      return baseUrl;
    }
    if (syncMode === "firebase" && cloudConfig.dbUrl) {
      const encoded = btoa(cloudConfig.dbUrl);
      return `${baseUrl}?cloud=${encodeURIComponent(encoded)}&room=${encodeURIComponent(cloudConfig.room)}`;
    }
    if (serverEndpoints.info && serverEndpoints.info.publicUrl) {
      return serverEndpoints.info.publicUrl;
    }
    return window.location.href.split("?")[0];
  }

  async function refreshServerInfo() {
    if (syncMode === "server_ps" || syncMode === "server_php") {
      try {
        const res = await fetch(serverEndpoints.ping, { cache: "no-store" });
        if (res.ok) {
          serverEndpoints.info = await res.json();
          notifySyncStatus("online", serverEndpoints.info.publicUrl ? "Online Tunnel Sync" : "Server Đồng Bộ");
        }
      } catch (e) {}
    }
    return serverEndpoints.info;
  }

  async function initAndSeedIfEmpty(onProgress) {
    await openDB();
    await detectBackendMode();

    const savedTeam = await getMeta("sales_team_v1");
    if (Array.isArray(savedTeam) && savedTeam.length > 0) {
      salesTeamCache = normalizeTeamRoster(savedTeam);
    } else {
      salesTeamCache = [...DEFAULT_SALES_TEAM];
    }
    const curRep = getRepName();
    if (curRep && !salesTeamCache.includes(curRep)) {
      salesTeamCache.unshift(curRep);
    }
    await setMeta("sales_team_v1", salesTeamCache);

    const isSeeded = await getMeta("seeded_v1");
    const migratedLeonSully = await getMeta("migrated_leon_sully_v1");
    let existing = await getAllLeads();

    if (!isSeeded && (!existing || existing.length === 0)) {
      const rawPhones = Array.isArray(window.RAW_7445_PHONES) ? window.RAW_7445_PHONES : [];
      const toInsert = [];

      const demos = buildDemoLeads();
      for (const d of demos) toInsert.push(d);
      for (let i = 0; i < rawPhones.length; i++) {
        toInsert.push(createLeadFromPhone(rawPhones[i], i + 1));
      }

      await putLeadsBatchLocalOnly(toInsert, onProgress);
      await setMeta("seeded_v1", true);
      await setMeta("include_demo", true);
      await setMeta("migrated_leon_sully_v1", true);
      existing = toInsert;
    } else if (existing && existing.length > 0) {
      const demoDefaults = new Map(buildDemoLeads().map((d) => [d.id, d]));
      const toPatch = [];
      for (const item of existing) {
        let needPatch = false;
        if (item.email === undefined) {
          const dMatch = demoDefaults.get(item.id);
          item.email = dMatch ? dMatch.email : "";
          needPatch = true;
        }
        if (item.assignedTo === undefined) {
          const dMatch = demoDefaults.get(item.id);
          item.assignedTo = dMatch ? dMatch.assignedTo : "";
          needPatch = true;
        }
        if (!migratedLeonSully) {
          if (item.assignedTo && LEGACY_REP_MAP[item.assignedTo]) {
            if (!item.isDemo && item.status === "raw" && (!item.callCount || item.callCount === 0)) {
              item.assignedTo = "";
            } else {
              const dMatch = demoDefaults.get(item.id);
              item.assignedTo = dMatch ? dMatch.assignedTo : LEGACY_REP_MAP[item.assignedTo];
            }
            needPatch = true;
          }
          if (item.updatedBy && LEGACY_REP_MAP[item.updatedBy]) {
            const dMatch = demoDefaults.get(item.id);
            item.updatedBy = dMatch ? dMatch.updatedBy : LEGACY_REP_MAP[item.updatedBy];
            needPatch = true;
          }
          if (Array.isArray(item.callLogs)) {
            for (const lg of item.callLogs) {
              if (lg && lg.by && LEGACY_REP_MAP[lg.by]) {
                lg.by = LEGACY_REP_MAP[lg.by];
                needPatch = true;
              }
            }
          }
        }
        if (needPatch) toPatch.push(item);
      }
      if (toPatch.length > 0) await putLeadsBatchLocalOnly(toPatch);
      if (!migratedLeonSully) await setMeta("migrated_leon_sully_v1", true);
    }

    if (syncMode !== "local") {
      startRealtimeSync();
      // Luôn thực hiện đối soát 2 chiều đầy đủ ngay khi khởi động để cả dữ liệu mới từ máy bạn khác lẫn dữ liệu lưu Offline đều gộp tức thì!
      await pullOnlineDelta(true);
      existing = await getAllLeads();
    }
    await ensureLocalDailySnapshot(false);

    return existing;
  }

  // ==================== LƯU TRỮ DATA TỰ ĐỘNG MỖI NGÀY & NHỊP AUTO-SAVE 10 GIÂY ====================
  function getTodayDateKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  async function ensureLocalDailySnapshot(forceWrite) {
    try {
      const todayKey = getTodayDateKey();
      const map = (await getMeta("daily_local_snapshots_v1")) || {};
      const prev = map[todayKey];
      const nowMs = Date.now();
      if (!forceWrite && prev && prev.savedEpoch && (nowMs - prev.savedEpoch) < 60000) {
        return prev;
      }
      const all = await getAllLeads();
      const modified = all.filter((l) => !l.isDemo && isModifiedLead(l)).map(sanitizeForStorage);
      let wonCount = 0;
      let totalRevenue = 0;
      for (const m of modified) {
        if (m.status === "won") {
          wonCount++;
          totalRevenue += Number(m.dealValue) || 0;
        }
      }
      map[todayKey] = {
        date: todayKey,
        savedAt: new Date().toISOString(),
        savedEpoch: nowMs,
        leadsCount: modified.length,
        wonCount,
        totalRevenue,
        salesTeam: [...salesTeamCache],
        leads: modified
      };
      // Giữ tối đa 14 ngày gần nhất trong IndexedDB trình duyệt (trên Server giữ 90 ngày)
      const sortedDates = Object.keys(map).sort().reverse();
      for (let i = 14; i < sortedDates.length; i++) {
        delete map[sortedDates[i]];
      }
      await setMeta("daily_local_snapshots_v1", map);
      return map[todayKey];
    } catch (e) {
      return null;
    }
  }

  async function flushDirtyOutboxIfNeeded() {
    if (syncMode === "local") return false;
    const box = readDirtyOutbox();
    if (box.upserts.size === 0 && box.deletes.size === 0) return false;
    const all = await getAllLeads();
    const byId = new Map(all.map((l) => [l.id, l]));
    const upList = [];
    for (const id of box.upserts) {
      if (byId.has(id)) upList.push(sanitizeForStorage(byId.get(id)));
    }
    const delList = Array.from(box.deletes);
    return pushOnlineDelta(upList, delList);
  }

  // Được gọi tự động mỗi 10 giây (Auto-Save 10s/lần & Tự động kết nối lại nếu mạng chập chờn)
  async function autoSaveHeartbeat() {
    if (syncMode === "local") {
      const nextMode = await detectBackendMode(false);
      if (nextMode !== "local") {
        startRealtimeSync();
        await pullOnlineDelta(true);
      }
    } else {
      await flushDirtyOutboxIfNeeded();
      await pullOnlineDelta(false);
    }
    await ensureLocalDailySnapshot(false);
    return { ok: true, mode: syncMode, at: new Date().toISOString() };
  }

  // Được gọi khi bấm nút 🔄 Đồng bộ trên thanh trên cùng (đối soát đẩy + kéo 2 chiều & chụp backup ngày)
  async function forceFullBidirectionalSync() {
    await detectBackendMode(true);
    if (syncMode !== "local") {
      startRealtimeSync();
      await flushDirtyOutboxIfNeeded();
      const res = await pullOnlineDelta(true);
      if (serverEndpoints.backups) {
        fetch(serverEndpoints.backups, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "snapshot_now" })
        }).catch(() => {});
      }
      await ensureLocalDailySnapshot(true);
      return { ok: true, mode: syncMode, ...res };
    }
    await ensureLocalDailySnapshot(true);
    return { ok: false, mode: "local", pushedCount: 0, pulledCount: 0 };
  }

  function normalizeBackupsArray(rawBackups) {
    if (Array.isArray(rawBackups)) return rawBackups;
    if (rawBackups && typeof rawBackups === "object" && rawBackups.date) return [rawBackups];
    return [];
  }

  async function getDailyBackupsList() {
    await ensureLocalDailySnapshot(false);
    if (serverEndpoints.backups) {
      try {
        const res = await fetch(serverEndpoints.backups, { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (data && data.ok && data.backups !== undefined) {
            return { source: "server", backups: normalizeBackupsArray(data.backups) };
          }
        }
      } catch (e) {}
    }
    const localMap = (await getMeta("daily_local_snapshots_v1")) || {};
    const list = Object.values(localMap)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .map((s) => ({
        date: s.date,
        filename: `SimpleCRM-LocalBackup-${s.date}.json`,
        sizeBytes: JSON.stringify(s.leads || []).length,
        updatedAt: s.savedAt,
        leadsCount: s.leadsCount || 0,
        wonCount: s.wonCount || 0,
        totalRevenue: s.totalRevenue || 0
      }));
    return { source: "local", backups: list };
  }

  async function triggerDailyBackupNow() {
    const localSnap = await ensureLocalDailySnapshot(true);
    if (serverEndpoints.backups) {
      try {
        const res = await fetch(serverEndpoints.backups, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "snapshot_now" })
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.ok) return { ok: true, backups: normalizeBackupsArray(data.backups) };
        }
      } catch (e) {}
    }
    const fallback = await getDailyBackupsList();
    return { ok: Boolean(localSnap), backups: fallback.backups };
  }

  async function downloadDailyBackupJson(dateStr) {
    if (serverEndpoints.backups) {
      try {
        const sep = serverEndpoints.backups.includes("?") ? "&" : "?";
        const res = await fetch(`${serverEndpoints.backups}${sep}download=${encodeURIComponent(dateStr)}`, { cache: "no-store" });
        if (res.ok) {
          return await res.text();
        }
      } catch (e) {}
    }
    const localMap = (await getMeta("daily_local_snapshots_v1")) || {};
    if (localMap[dateStr]) {
      return JSON.stringify(localMap[dateStr], null, 2);
    }
    return "";
  }

  async function restoreDailyBackupByDate(dateStr) {
    if (serverEndpoints.backups) {
      try {
        const res = await fetch(serverEndpoints.backups, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "restore", date: dateStr })
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.ok) {
            await pullOnlineDelta(true);
            return { ok: true };
          }
        }
      } catch (e) {}
    }
    const localMap = (await getMeta("daily_local_snapshots_v1")) || {};
    if (localMap[dateStr] && Array.isArray(localMap[dateStr].leads)) {
      await putLeadsBatch(localMap[dateStr].leads, null, false);
      return { ok: true };
    }
    return { ok: false };
  }

  function getSalesTeam() {
    return [...salesTeamCache];
  }

  async function saveSalesTeam(newList) {
    const cleaned = Array.from(new Set((newList || []).map((s) => String(s || "").trim()).filter(Boolean)));
    salesTeamCache = cleaned.length > 0 ? cleaned : [...DEFAULT_SALES_TEAM];
    await setMeta("sales_team_v1", salesTeamCache);

    if (syncMode === "firebase" && cloudConfig.dbUrl) {
      try {
        if (fbRoomRef && fbListenersAttached) {
          await fbRoomRef.child("salesTeam").set(salesTeamCache);
        } else {
          await fetch(`${cloudConfig.dbUrl}/nailflow_rooms/${encodeURIComponent(cloudConfig.room)}/salesTeam.json`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(salesTeamCache)
          });
        }
      } catch (e) {}
    } else if (syncMode === "server_ps" || syncMode === "server_php") {
      try {
        await fetch(serverEndpoints.sync, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "push", salesTeam: salesTeamCache, upserts: [], deletedIds: [] })
        });
      } catch (e) {}
    }
    return salesTeamCache;
  }

  // ==================== KHO ẢNH (MEDIA FOLDERS & IMAGES — INDEXEDDB + ONLINE SYNC) ====================
  function getMediaApiUrl() {
    if ((syncMode === "server_ps" || syncMode === "server_php") && serverEndpoints.media) {
      return serverEndpoints.media;
    }
    if (syncMode === "server_ps") return "/api/media";
    if (syncMode === "server_php") return "api.php?action=media";
    return "";
  }

  async function pullMediaLibrary() {
    const db = await openMediaDB();
    let folders = await getAllMediaFoldersLocal();
    let items = await getAllMediaItemsLocal();

    const apiUrl = getMediaApiUrl();
    if (apiUrl) {
      try {
        const res = await fetch(apiUrl, { cache: "no-store" });
        if (res.ok && (res.headers.get("content-type") || "").includes("application/json")) {
          const remote = await res.json();
          if (remote && remote.ok) {
            if (Array.isArray(remote.folders) && remote.folders.length > 0) {
              await new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_MEDIA_FOLDERS, "readwrite");
                const st = tx.objectStore(STORE_MEDIA_FOLDERS);
                st.clear();
                for (const rf of remote.folders) st.put(rf);
                tx.oncomplete = () => resolve();
                tx.onerror = () => reject(tx.error);
              });
              folders = await getAllMediaFoldersLocal();
            }
            if (Array.isArray(remote.items)) {
              await new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_MEDIA_ITEMS, "readwrite");
                const st = tx.objectStore(STORE_MEDIA_ITEMS);
                st.clear();
                for (const ri of remote.items) {
                  if (ri && ri.id) st.put(ri);
                }
                tx.oncomplete = () => resolve();
                tx.onerror = () => reject(tx.error);
              });
              items = await getAllMediaItemsLocal();
            }
          }
        }
      } catch (e) {}
    } else if (syncMode === "firebase" && cloudConfig.dbUrl) {
      try {
        const base = `${cloudConfig.dbUrl}/nailflow_rooms/${encodeURIComponent(cloudConfig.room)}/media`;
        const [fRes, iRes] = await Promise.all([
          fetch(`${base}/folders.json`, { cache: "no-store" }),
          fetch(`${base}/items.json`, { cache: "no-store" })
        ]);
        const fObj = fRes.ok ? await fRes.json() : null;
        const iObj = iRes.ok ? await iRes.json() : null;
        if (fObj && typeof fObj === "object") {
          const rFolders = Object.values(fObj).filter((x) => x && x.id);
          if (rFolders.length > 0) {
            await new Promise((resolve, reject) => {
              const tx = db.transaction(STORE_MEDIA_FOLDERS, "readwrite");
              const st = tx.objectStore(STORE_MEDIA_FOLDERS);
              st.clear();
              for (const rf of rFolders) st.put(rf);
              tx.oncomplete = () => resolve();
              tx.onerror = () => reject(tx.error);
            });
            folders = await getAllMediaFoldersLocal();
          }
        }
        if (iObj !== null && typeof iObj === "object") {
          const rItems = Object.values(iObj).filter((x) => x && x.id);
          await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_MEDIA_ITEMS, "readwrite");
            const st = tx.objectStore(STORE_MEDIA_ITEMS);
            st.clear();
            for (const ri of rItems) st.put(ri);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          });
          items = await getAllMediaItemsLocal();
        }
      } catch (e) {}
    }

    return { folders, items };
  }

  async function initMediaLibrary() {
    const db = await openMediaDB();
    let folders = await getAllMediaFoldersLocal();
    if (!folders || folders.length === 0) {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_MEDIA_FOLDERS, "readwrite");
        const st = tx.objectStore(STORE_MEDIA_FOLDERS);
        for (const f of DEFAULT_MEDIA_FOLDERS) st.put(f);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
    return pullMediaLibrary();
  }

  async function getAllMediaFoldersLocal() {
    const db = await openMediaDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA_FOLDERS, "readonly");
      const req = tx.objectStore(STORE_MEDIA_FOLDERS).getAll();
      req.onsuccess = () => resolve((req.result || []).sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || "")));
      req.onerror = () => reject(req.error);
    });
  }

  async function getAllMediaItemsLocal() {
    const db = await openMediaDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA_ITEMS, "readonly");
      const req = tx.objectStore(STORE_MEDIA_ITEMS).getAll();
      req.onsuccess = () => resolve((req.result || []).sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || "")));
      req.onerror = () => reject(req.error);
    });
  }

  async function pushMediaActionToServer(payload) {
    const apiUrl = getMediaApiUrl();
    if (apiUrl) {
      try {
        await fetch(apiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
      } catch (e) {}
      return;
    }
    if (syncMode === "firebase" && cloudConfig.dbUrl) {
      try {
        const base = `${cloudConfig.dbUrl}/nailflow_rooms/${encodeURIComponent(cloudConfig.room)}/media`;
        if (payload.op === "save_folder" && payload.folder) {
          await fetch(`${base}/folders/${encodeURIComponent(payload.folder.id)}.json`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload.folder)
          });
        } else if (payload.op === "delete_folder" && payload.folderId) {
          await fetch(`${base}/folders/${encodeURIComponent(payload.folderId)}.json`, { method: "DELETE" });
        } else if (payload.op === "save_item" && payload.item) {
          await fetch(`${base}/items/${encodeURIComponent(payload.item.id)}.json`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload.item)
          });
        } else if (payload.op === "delete_item" && payload.itemId) {
          await fetch(`${base}/items/${encodeURIComponent(payload.itemId)}.json`, { method: "DELETE" });
        }
      } catch (e) {}
    }
  }

  async function saveMediaFolder(folder) {
    const db = await openMediaDB();
    const clean = {
      id: folder.id || `fld_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: (folder.name || "Thư mục mới").trim(),
      icon: folder.icon || "📁",
      createdAt: folder.createdAt || new Date().toISOString(),
      createdBy: folder.createdBy || getRepName()
    };
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA_FOLDERS, "readwrite");
      tx.objectStore(STORE_MEDIA_FOLDERS).put(clean);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
    pushMediaActionToServer({ op: "save_folder", folder: clean });
    return clean;
  }

  async function deleteMediaFolder(folderId, fallbackFolderId) {
    const db = await openMediaDB();
    const items = await getAllMediaItemsLocal();
    const moved = [];
    await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_MEDIA_FOLDERS, STORE_MEDIA_ITEMS], "readwrite");
      tx.objectStore(STORE_MEDIA_FOLDERS).delete(folderId);
      const itemStore = tx.objectStore(STORE_MEDIA_ITEMS);
      for (const it of items) {
        if (it.folderId === folderId) {
          it.folderId = fallbackFolderId || "";
          it.updatedAt = new Date().toISOString();
          itemStore.put(it);
          moved.push(it);
        }
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
    pushMediaActionToServer({ op: "delete_folder", folderId, fallbackFolderId: fallbackFolderId || "" });
    return moved.length;
  }

  async function saveMediaItem(item) {
    const db = await openMediaDB();
    const clean = {
      id: item.id || `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      folderId: item.folderId || "",
      name: (item.name || "Untitled Image").trim(),
      note: (item.note || "").trim(),
      dataUrl: item.dataUrl || "",
      mimeType: item.mimeType || "image/png",
      width: Number(item.width) || 0,
      height: Number(item.height) || 0,
      sizeBytes: Number(item.sizeBytes) || 0,
      createdAt: item.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      uploadedBy: item.uploadedBy || getRepName()
    };
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA_ITEMS, "readwrite");
      tx.objectStore(STORE_MEDIA_ITEMS).put(clean);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
    pushMediaActionToServer({ op: "save_item", item: clean });
    return clean;
  }

  async function deleteMediaItem(itemId) {
    const db = await openMediaDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA_ITEMS, "readwrite");
      tx.objectStore(STORE_MEDIA_ITEMS).delete(itemId);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
    pushMediaActionToServer({ op: "delete_item", itemId });
    return true;
  }

  window.NailCRMDB = {
    openDB,
    getMeta,
    setMeta,
    getAllLeads,
    putLead,
    putLeadsBatch,
    deleteLeadsByIds,
    clearAllLeads,
    buildDemoLeads,
    createLeadFromPhone,
    initAndSeedIfEmpty,
    getRepName,
    setRepName,
    getSalesTeam,
    saveSalesTeam,
    initMediaLibrary,
    pullMediaLibrary,
    getAllMediaFolders: getAllMediaFoldersLocal,
    getAllMediaItems: getAllMediaItemsLocal,
    saveMediaFolder,
    deleteMediaFolder,
    saveMediaItem,
    deleteMediaItem,
    getSyncState: () => ({ mode: syncMode, serverInfo: serverEndpoints.info, cloudConfig, wsConnected: fbListenersAttached, internalConnected: Boolean(internalMirrorSyncUrl), baseUrl: serverEndpoints.base || "" }),
    getServerBaseUrl: () => serverEndpoints.base || "",
    onRemoteChange: (cb) => { remoteChangeCallback = cb; },
    onSyncStatusChange: (cb) => { syncStatusCallback = cb; },
    pullOnlineDelta,
    forceFullBidirectionalSync,
    autoSaveHeartbeat,
    getDailyBackupsList,
    triggerDailyBackupNow,
    downloadDailyBackupJson,
    restoreDailyBackupByDate,
    configureCloudRoom,
    syncAllLeadsToFirebase,
    buildShareableLink,
    refreshServerInfo
  };
})();
