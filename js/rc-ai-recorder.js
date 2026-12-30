// ==========================================================================
// Simple CRM Cold Call — RingCentral 2-Way Browser Audio Recorder & Gemini AI Call Analyzer
// Cách 2 (Không cần quyền Admin tổng đài RingCentral):
//   1. Bấm gọi -> Tự động mở App RingCentral quay số +1... đồng thời bật Thanh Ghi Âm AI
//   2. Bộ trộn Web Audio Mixer thu gộp 2 chiều: Mic của Sale + System Audio (tiếng Chủ tiệm Nail từ RingCentral)
//      (Chỉ cần nối System Audio 1 lần đầu ca là giữ luồng thu 2 chiều xuyên suốt cả ca gọi)
//   3. Vừa cúp máy (hoặc tải file ghi âm có sẵn lên) -> Gửi thẳng âm thanh sang Gemini Multimodal Audio AI:
//      - Tự động tóm tắt các điểm chính hội thoại vào Lịch sử cuộc gọi (Call Logs)
//      - Tự chấm % Khả năng chốt (0–100%) + Giải thích lý do thực tế
//      - Tự động phân loại / chuyển Tab mức độ tiềm năng (Gọi lại sau / Ít TN / Tiềm năng vừa / Rất tiềm năng)
//      - Lưu file ghi âm nén nhẹ (~180KB/phút) lên Server/Hostinger để nghe lại bất cứ lúc nào
// ==========================================================================
(function () {
  "use strict";

  const LS_AUTO_REC_ON_CALL = "simplecrm_rc_auto_rec_on_call_v1";
  const LS_AUTO_ROUTE_STAGE = "simplecrm_rc_ai_auto_route_v1";
  const LS_AI_LOCAL_KEY = "simplecrm_ai_local_key_v1";

  const STAGE_LABELS = {
    raw: "🧊 Kho Data Mới",
    callback: "⏰ Gọi Lại Sau",
    low: "🌱 Ít Tiềm Năng",
    warm: "💌 Tiềm Năng Vừa",
    hot: "🔥 Rất Tiềm Năng",
    won: "🎉 Chốt Thành Công",
    lost: "🗂️ Lưu Trữ / Loại Bỏ"
  };

  let bridge = null;
  let endpoints = {
    checked: false,
    uploadAudioUrl: "",
    analyzeAudioUrl: "",
    aiConfigUrl: ""
  };

  // Luồng System Audio giữ xuyên suốt cả ca làm việc để Sale không phải bấm chia sẻ lại mỗi cuộc gọi
  let persistentSysStream = null;
  let activeSession = null; // { leadId, startMs, timerId, vuRafId, mediaRecorder, chunks, mimeType, micStream, mixCtx, speechRec, liveTranscript }
  let isAnalyzing = false;
  let lastAnalysisResult = null; // Lưu kết quả vừa phân tích để hiển thị thẻ tóm tắt trực quan

  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDurationMMSS(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function getAutoRecordPref() {
    const v = localStorage.getItem(LS_AUTO_REC_ON_CALL);
    return v === null ? true : v === "1";
  }

  function setAutoRecordPref(flag) {
    try { localStorage.setItem(LS_AUTO_REC_ON_CALL, flag ? "1" : "0"); } catch (_) {}
  }

  function getAutoRoutePref() {
    const v = localStorage.getItem(LS_AUTO_ROUTE_STAGE);
    return v === null ? true : v === "1";
  }

  function setAutoRoutePref(flag) {
    try { localStorage.setItem(LS_AUTO_ROUTE_STAGE, flag ? "1" : "0"); } catch (_) {}
  }

  function hasLiveSystemAudio() {
    if (!persistentSysStream) return false;
    const audioTracks = persistentSysStream.getAudioTracks();
    return audioTracks.length > 0 && audioTracks.some((t) => t.readyState === "live");
  }

  async function detectBackendEndpoints() {
    if (endpoints.checked && endpoints.analyzeAudioUrl) return endpoints;
    if (window.location.protocol === "file:") {
      endpoints.checked = true;
      return endpoints;
    }
    const candidates = [
      {
        ping: "/api/ai-config",
        upload: "/api/call-audio",
        analyze: "/api/ai-call-analyze",
        aiCfg: "/api/ai-config"
      },
      {
        ping: "api.php?action=ai_config",
        upload: "api.php?action=upload_call_audio",
        analyze: "api.php?action=ai_call_analyze",
        aiCfg: "api.php?action=ai_config"
      }
    ];
    for (const c of candidates) {
      try {
        const res = await fetch(c.ping, { method: "GET", cache: "no-store" });
        if (res.ok) {
          endpoints = {
            checked: true,
            uploadAudioUrl: c.upload,
            analyzeAudioUrl: c.analyze,
            aiConfigUrl: c.aiCfg
          };
          return endpoints;
        }
      } catch (_) {}
    }
    endpoints.checked = true;
    return endpoints;
  }

  // Kết nối Âm thanh hệ thống (System Audio phát ra từ App RingCentral) 1 lần cho cả ca gọi
  async function connectSystemAudioForShift() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      if (bridge && bridge.toast) {
        bridge.toast("⚠️ Trình duyệt này không hỗ trợ thu System Audio — hãy mở trên Google Chrome hoặc Microsoft Edge máy tính.");
      }
      return false;
    }
    try {
      const dispStream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: 64 },
          height: { ideal: 36 },
          frameRate: { ideal: 1, max: 2 }
        },
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        },
        systemAudio: "include"
      });

      const aTracks = dispStream.getAudioTracks();
      if (!aTracks || aTracks.length === 0) {
        // Người dùng quên tích ô "Also share system audio / Chia sẻ âm thanh hệ thống"
        dispStream.getTracks().forEach((t) => t.stop());
        alert(
          "💡 Bạn chưa tích chọn ô 'Chia sẻ âm thanh hệ thống' (Also share system audio) ở góc dưới hộp thoại Chrome!\n\n" +
          "Cách chọn đúng (chỉ 1 lần đầu ca):\n" +
          "1. Chọn tab 'Toàn bộ màn hình' (Entire Screen)\n" +
          "2. Bật công tắc 'Chia sẻ âm thanh hệ thống' (Also share system audio)\n" +
          "3. Bấm Chia sẻ (Share) để thu rõ cả giọng Chủ tiệm Nail trên RingCentral."
        );
        refreshAllRecorderUI();
        return false;
      }

      // Giữ video track ở mức 64x36 @ 1fps siêu nhẹ để Windows Chrome duy trì luồng System Audio suốt cả ca gọi
      const vTracks = dispStream.getVideoTracks();
      for (const vt of vTracks) {
        try {
          await vt.applyConstraints({ width: 64, height: 36, frameRate: 1 });
        } catch (_) {}
      }

      if (persistentSysStream) {
        persistentSysStream.getTracks().forEach((t) => t.stop());
      }
      persistentSysStream = dispStream;

      aTracks[0].addEventListener("ended", () => {
        persistentSysStream = null;
        refreshAllRecorderUI();
      });

      // Nếu đang trong cuộc gọi ghi âm dở -> nối nóng System Audio vào bộ trộn ngay lập tức!
      if (activeSession && activeSession.mixCtx && activeSession.mixDest) {
        try {
          const sysOnly = new MediaStream(persistentSysStream.getAudioTracks());
          const sysNode = activeSession.mixCtx.createMediaStreamSource(sysOnly);
          sysNode.connect(activeSession.mixGain);
          activeSession.hasTwoWayAudio = true;
        } catch (_) {}
      }

      if (bridge && bridge.toast) {
        bridge.toast("🔊 Đã kết nối thu âm 2 chiều (Mic Sale + Tiếng khách từ RingCentral) cho suốt ca làm việc!");
      }
      refreshAllRecorderUI();
      return true;
    } catch (err) {
      refreshAllRecorderUI();
      return false;
    }
  }

  function disconnectSystemAudio() {
    if (persistentSysStream) {
      persistentSysStream.getTracks().forEach((t) => t.stop());
      persistentSysStream = null;
    }
    refreshAllRecorderUI();
  }

  function pickSupportedAudioMime() {
    if (typeof MediaRecorder === "undefined") return "";
    const types = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/ogg;codecs=opus",
      "audio/mp4"
    ];
    for (const t of types) {
      try {
        if (MediaRecorder.isTypeSupported(t)) return t;
      } catch (_) {}
    }
    return "";
  }

  // ==================== BẮT ĐẦU GHI ÂM CUỘC GỌI RINGCENTRAL ====================
  async function startCallRecording(leadId, opts) {
    const o = opts || {};
    const lead = leadId && bridge && bridge.getLeadById ? bridge.getLeadById(leadId) : null;
    if (!lead) return false;

    if (activeSession) {
      if (activeSession.leadId === lead.id) {
        showFloatingDock();
        return true;
      }
      // Nếu đang ghi dở cuộc khác thì hủy phiên rỗng hoặc chặn ghi chồng
      await cancelActiveRecording(true);
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") {
      if (!o.silentIfBlocked && bridge && bridge.toast) {
        bridge.toast("⚠️ Trình duyệt chưa hỗ trợ ghi âm trực tiếp — bạn vẫn có thể tải file ghi âm lên để AI phân tích.");
      }
      return false;
    }

    let micStream = null;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
    } catch (micErr) {
      if (!o.silentIfBlocked && bridge && bridge.toast) {
        bridge.toast("⚠️ Vui lòng cấp quyền Microphone trên trình duyệt để ghi âm cuộc gọi AI.");
      }
      openDockIdleReady(lead.id, "Cần cấp quyền Micro để bắt đầu ghi âm cuộc gọi.");
      return false;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const mixCtx = new AudioCtx();
    if (mixCtx.state === "suspended") {
      try { await mixCtx.resume(); } catch (_) {}
    }
    const mixDest = mixCtx.createMediaStreamDestination();
    const mixGain = mixCtx.createGain();
    mixGain.gain.value = 1.0;

    const analyser = mixCtx.createAnalyser();
    analyser.fftSize = 256;

    const micSource = mixCtx.createMediaStreamSource(micStream);
    micSource.connect(mixGain);

    let hasTwoWay = false;
    if (hasLiveSystemAudio()) {
      try {
        const sysAudioOnly = new MediaStream(persistentSysStream.getAudioTracks());
        const sysSource = mixCtx.createMediaStreamSource(sysAudioOnly);
        sysSource.connect(mixGain);
        hasTwoWay = true;
      } catch (_) {}
    }

    mixGain.connect(analyser);
    mixGain.connect(mixDest);

    const mimeType = pickSupportedAudioMime();
    const recOptions = { audioBitsPerSecond: 24000 };
    if (mimeType) recOptions.mimeType = mimeType;

    const chunks = [];
    let mediaRecorder = null;
    try {
      mediaRecorder = new MediaRecorder(mixDest.stream, recOptions);
    } catch (_) {
      mediaRecorder = new MediaRecorder(mixDest.stream);
    }

    mediaRecorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    // Bật song song Web Speech Recognition làm phụ đề trực tiếp & bản dự phòng
    let speechRec = null;
    let liveTranscriptPieces = [];
    let interimPiece = "";
    const SpeechClass = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechClass) {
      try {
        speechRec = new SpeechClass();
        speechRec.lang = "vi-VN";
        speechRec.continuous = true;
        speechRec.interimResults = true;
        speechRec.onresult = (event) => {
          let inter = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const txt = event.results[i][0].transcript;
            if (event.results[i].isFinal) {
              liveTranscriptPieces.push(txt.trim());
            } else {
              inter += txt;
            }
          }
          interimPiece = inter.trim();
          updateLiveTranscriptPreviewUI();
        };
        speechRec.onerror = () => {};
        speechRec.onend = () => {
          if (activeSession && activeSession.speechRec === speechRec) {
            try { speechRec.start(); } catch (_) {}
          }
        };
        speechRec.start();
      } catch (_) {
        speechRec = null;
      }
    }

    mediaRecorder.start(1000);

    activeSession = {
      leadId: lead.id,
      startMs: Date.now(),
      mediaRecorder,
      chunks,
      mimeType: mediaRecorder.mimeType || mimeType || "audio/webm",
      micStream,
      mixCtx,
      mixDest,
      mixGain,
      analyser,
      hasTwoWayAudio: hasTwoWay,
      speechRec,
      getLiveTranscript: () => {
        const joined = liveTranscriptPieces.filter(Boolean).join(". ");
        return [joined, interimPiece].filter(Boolean).join(" ").trim();
      },
      timerId: null,
      vuRafId: null
    };

    activeSession.timerId = setInterval(updateActiveTimerUI, 1000);
    startVuMeterAnimation();
    showFloatingDock();
    refreshAllRecorderUI();
    return true;
  }

  function startVuMeterAnimation() {
    if (!activeSession || !activeSession.analyser) return;
    const analyser = activeSession.analyser;
    const dataArr = new Uint8Array(analyser.frequencyBinCount);

    const loop = () => {
      if (!activeSession) return;
      analyser.getByteFrequencyData(dataArr);
      let sum = 0;
      for (let i = 0; i < dataArr.length; i++) sum += dataArr[i];
      const avg = sum / Math.max(1, dataArr.length);
      const pct = Math.min(100, Math.max(6, Math.round((avg / 95) * 100)));
      const bar = document.getElementById("rcAiVuMeterFill");
      if (bar) bar.style.width = `${pct}%`;
      activeSession.vuRafId = requestAnimationFrame(loop);
    };
    activeSession.vuRafId = requestAnimationFrame(loop);
  }

  function cleanupActiveSessionStreams(sess) {
    if (!sess) return;
    if (sess.timerId) clearInterval(sess.timerId);
    if (sess.vuRafId) cancelAnimationFrame(sess.vuRafId);
    if (sess.speechRec) {
      const sr = sess.speechRec;
      sess.speechRec = null;
      try { sr.stop(); } catch (_) {}
    }
    if (sess.micStream) {
      sess.micStream.getTracks().forEach((t) => t.stop());
    }
    if (sess.mixCtx) {
      try { sess.mixCtx.close(); } catch (_) {}
    }
  }

  async function cancelActiveRecording(silent) {
    if (!activeSession) {
      hideFloatingDock();
      return;
    }
    const sess = activeSession;
    activeSession = null;
    try {
      if (sess.mediaRecorder && sess.mediaRecorder.state !== "inactive") {
        sess.mediaRecorder.stop();
      }
    } catch (_) {}
    cleanupActiveSessionStreams(sess);
    hideFloatingDock();
    refreshAllRecorderUI();
    if (!silent && bridge && bridge.toast) {
      bridge.toast("🗑️ Đã hủy phiên ghi âm hiện tại.");
    }
  }

  // ==================== DỪNG GHI ÂM -> LƯU AUDIO & CHẠY GEMINI AI PHÂN TÍCH ====================
  async function stopAndAnalyzeActiveCall() {
    if (!activeSession || isAnalyzing) return;
    const sess = activeSession;
    activeSession = null;

    const durationSec = Math.max(1, Math.round((Date.now() - sess.startMs) / 1000));
    const transcriptFallback = sess.getLiveTranscript ? sess.getLiveTranscript() : "";
    const leadId = sess.leadId;
    const mimeType = sess.mimeType || "audio/webm";

    const audioBlob = await new Promise((resolve) => {
      if (!sess.mediaRecorder || sess.mediaRecorder.state === "inactive") {
        resolve(new Blob(sess.chunks, { type: mimeType }));
        return;
      }
      sess.mediaRecorder.onstop = () => {
        resolve(new Blob(sess.chunks, { type: mimeType }));
      };
      try {
        sess.mediaRecorder.stop();
      } catch (_) {
        resolve(new Blob(sess.chunks, { type: mimeType }));
      }
    });

    cleanupActiveSessionStreams(sess);
    await processAudioBlobForLead(leadId, audioBlob, {
      durationSec,
      transcriptFallback,
      twoWay: sess.hasTwoWayAudio,
      sourceLabel: sess.hasTwoWayAudio ? "Ghi âm 2 chiều RingCentral" : "Ghi âm cuộc gọi"
    });
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const str = String(reader.result || "");
        const comma = str.indexOf(",");
        resolve(comma >= 0 ? str.slice(comma + 1) : str);
      };
      reader.onerror = () => reject(reader.error || new Error("Blob read error"));
      reader.readAsDataURL(blob);
    });
  }

  function buildGeminiCallAnalysisPrompt(lead, transcriptFallback, durationSec) {
    const prevLogs = Array.isArray(lead.callLogs)
      ? lead.callLogs.slice(0, 4).map((l) => `- [${l.at || ""}] ${l.note || ""}`).join("\n")
      : "Chưa có lịch sử trước đó";
    const curStage = STAGE_LABELS[lead.status] || lead.status || "raw";

    return (
      "Bạn là Giám đốc Kinh doanh & Chuyên gia Phân tích Cuộc gọi Cold Call của Simple Marketing US (chuyên bán dịch vụ tăng Google Maps Reviews 5 sao $109-$279 không hợp đồng, Gói Marketing tiệm Nail Mỹ 3 tháng $397, Gói 6 tháng + Tặng máy Ello POS $749, Gói 12 tháng + Ello POS $1,399 cho các chủ tiệm Nail người Việt tại Mỹ).\n\n" +
      "Hãy NGHE KỸ file ghi âm cuộc gọi đính kèm (lưu ý hội thoại thường pha tiếng Việt và tiếng Anh ngành Nail Mỹ như walk-in, review, non-drop, POS, contract, busy, text message...) kết hợp thông tin hồ sơ hiện có:\n" +
      `- SĐT tiệm: ${lead._formattedPhone || lead.phone} (Bang: ${lead.stateCode || ""} - ${lead.region || ""})\n` +
      `- Tên tiệm hiện lưu: ${lead.salonName || "(Chưa rõ)"}\n` +
      `- Tên chủ tiệm hiện lưu: ${lead.ownerName || "(Chưa rõ)"}\n` +
      `- Trạng thái trước cuộc gọi: ${curStage}\n` +
      `- Thời lượng cuộc gọi: ${durationSec} giây\n` +
      (transcriptFallback ? `- Bản nháp giọng nói thu song song (tham khảo thêm): "${transcriptFallback}"\n` : "") +
      `- Lịch sử gọi trước đó:\n${prevLogs}\n\n` +
      "YÊU CẦU PHÂN TÍCH TRUNG THỰC, THỰC CHIẾN (KHÔNG CHẤM ĐIỂM ẢO):\n" +
      "1. Tóm tắt 3-5 gạch đầu dòng ngắn gọn, súc tích nhất về các điểm chính cuộc gọi: Đã gặp đúng Chủ tiệm hay mới gặp Thợ/Lễ tân? Khách hỏi gói nào/giá nào? Khách còn băn khoăn hay từ chối vì lý do gì? Đã hẹn bước tiếp theo thế nào?\n" +
      "2. Nếu trong cuộc gọi nghe được Tên chủ tiệm (VD: Chị Lan, Anh Tuấn...) hoặc Tên tiệm Nail, trích xuất chính xác.\n" +
      "3. Chấm điểm `closingScore` (0 đến 100) phản ánh xác suất chốt đơn THẬT:\n" +
      "   - 80..95 (`recommendedStage`: \"hot\"): Chủ tiệm quan tâm rõ, hỏi chi tiết giá/bảo hành/thời gian lên review/cách thanh toán, hoặc hẹn thời điểm cụ thể để chốt.\n" +
      "   - 50..79 (`recommendedStage`: \"warm\"): Chủ tiệm nghe thiện chí, có nhu cầu nhưng đang bận khách, chủ động xin gửi bảng giá/mẫu qua SMS, Zalo hoặc Email để xem.\n" +
      "   - 20..49 (`recommendedStage`: \"low\"): Chưa có nhu cầu ngay, đang kẹt hợp đồng bên khác, hoặc nói xã giao từ chối khéo ('cứ nhắn đó khi nào cần chị gọi').\n" +
      "   - 10..35 (`recommendedStage`: \"callback\"): Đổ chuông không bắt máy, hộp thư thoại (voicemail), chỉ gặp thợ báo chủ đi vắng, hoặc chủ đang làm khách bảo gọi lại sau.\n" +
      "   - 0..9 (`recommendedStage`: \"lost\"): Từ chối gay gắt yêu cầu đừng gọi nữa (DNC), đã sang tiệm/đóng cửa, hoặc sai số.\n\n" +
      "CHỈ TRẢ VỀ ĐÚNG 1 OBJECT JSON HỢP LỆ THEO CẤU TRÚC SAU (không bọc markdown):\n" +
      "{\n" +
      "  \"detectedSalonName\": \"\",\n" +
      "  \"detectedOwnerName\": \"\",\n" +
      "  \"summaryBullets\": [\"Ý chính 1\", \"Ý chính 2\", \"Ý chính 3\"],\n" +
      "  \"closingScore\": 65,\n" +
      "  \"closingLevel\": \"Rất cao | Khá cao | Trung bình | Thấp | Chưa gặp chủ\",\n" +
      "  \"closingReason\": \"1 câu giải thích ngắn gọn vì sao chấm mức % này\",\n" +
      "  \"recommendedStage\": \"hot | warm | low | callback | lost\",\n" +
      "  \"suggestedQuickTags\": [\"Chỉ chọn từ: Đang làm khách, Gọi lại đầu tuần, Xin gửi SMS, Xin gửi Email, Chủ tiệm thân thiện, Đang dùng bên khác, Không bắt máy, Gặp thợ - Chưa gặp chủ, Quan tâm bảng giá, Hẹn gọi tối giờ Mỹ\"],\n" +
      "  \"nextActionAdvice\": \"1 câu hành động cụ thể Sale nên làm ngay bây giờ\"\n" +
      "}"
    );
  }

  function tryParseAiJson(rawText) {
    if (!rawText) return null;
    let s = String(rawText).trim();
    s = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    try {
      return JSON.parse(s);
    } catch (_) {
      const firstBrace = s.indexOf("{");
      const lastBrace = s.lastIndexOf("}");
      if (firstBrace >= 0 && lastBrace > firstBrace) {
        try {
          return JSON.parse(s.slice(firstBrace, lastBrace + 1));
        } catch (__) {}
      }
    }
    return null;
  }

  // Bộ phân tích Nội bộ thông minh dự phòng (khi chưa gắn Gemini API Key vẫn không bao giờ lỗi!)
  function buildHeuristicFallbackAnalysis(lead, transcriptText, durationSec) {
    const txt = String(transcriptText || "").trim();
    const low = txt.toLowerCase();
    const bullets = [];
    const tags = [];
    let score = 30;
    let stage = lead.status && lead.status !== "raw" ? lead.status : "callback";
    let level = "Trung bình";
    let reason = "Đánh giá nhanh dựa trên thời lượng & từ khóa cuộc gọi (Hãy dán Gemini API Key trong AI Support để bật AI nghe sâu 2 chiều).";
    let nextAdvice = "Gửi tin nhắn Mẫu SMS 1-Chạm giới thiệu gói 50 Google Reviews ($149) để giữ kết nối.";

    if (!txt && durationSec < 12) {
      score = 18;
      stage = "callback";
      level = "Chưa gặp chủ";
      bullets.push(`Cuộc gọi ngắn (${durationSec} giây) — khả năng khách chưa bắt máy hoặc bận làm khách.`);
      tags.push("Không bắt máy");
      reason = "Thời lượng cuộc gọi dưới 12 giây, chưa ghi nhận trao đổi sâu.";
      nextAdvice = "Gửi SMS báo gọi nhỡ 1-chạm và đặt lịch gọi lại vào khung giờ tiệm vắng khách.";
    } else if (/đừng gọi|không cần đâu|sang tiệm|nghỉ làm|wrong number|stop calling|not interested/i.test(low)) {
      score = 5;
      stage = "lost";
      level = "Thấp";
      bullets.push("Khách từ chối trực tiếp hoặc số điện thoại không còn phù hợp.");
      if (txt) bullets.push(`Nội dung ghi nhận: "${txt.slice(0, 180)}"`);
      reason = "Phát hiện từ khóa từ chối thẳng / không còn kinh doanh.";
      nextAdvice = "Chuyển sang Lưu trữ / Loại bỏ để làm sạch danh sách gọi.";
    } else if (/bao nhiêu|bảng giá|bảo hành|invoice|thanh toán|zelle|50 review|100 review|ello pos|chốt|đồng ý|làm thử/i.test(low)) {
      score = 82;
      stage = "hot";
      level = "Rất cao";
      bullets.push("Khách trao đổi trực tiếp về giá gói dịch vụ / chính sách bảo hành / thanh toán.");
      bullets.push(`Nội dung ghi nhận: "${txt.slice(0, 220)}"`);
      tags.push("Quan tâm bảng giá");
      reason = "Có tín hiệu hỏi sâu về bảng giá, bảo hành hoặc phương thức triển khai.";
      nextAdvice = "Gửi ngay bảng giá / Invoice và bám sát chốt đơn trong vòng 24 giờ.";
    } else if (/nhắn tin|gửi sms|gửi mail|email|zalo|xem thử|tham khảo|text me/i.test(low)) {
      score = 62;
      stage = "warm";
      level = "Khá cao";
      bullets.push("Khách có quan tâm và đề nghị gửi thông tin / bảng giá qua tin nhắn hoặc Email.");
      bullets.push(`Nội dung ghi nhận: "${txt.slice(0, 220)}"`);
      tags.push("Xin gửi SMS");
      reason = "Khách chủ động mở kênh nhận tài liệu tham khảo qua SMS/Email.";
      nextAdvice = "Bấm 'Mẫu SMS 1-Chạm' gửi ngay bảng giá kèm hình ảnh từ Kho Ảnh.";
    } else if (/bên khác|hợp đồng|chưa cần|để xem/i.test(low)) {
      score = 28;
      stage = "low";
      level = "Thấp";
      bullets.push("Khách báo đang dùng bên khác hoặc chưa có nhu cầu triển khai ngay.");
      if (txt) bullets.push(`Nội dung ghi nhận: "${txt.slice(0, 200)}"`);
      tags.push("Đang dùng bên khác");
      reason = "Khách đang vướng dịch vụ khác hoặc từ chối khéo chưa cần ngay.";
      nextAdvice = "Lưu nhóm Ít tiềm năng để hỏi thăm lại định kỳ khi khách hết hợp đồng cũ.";
    } else {
      score = durationSec >= 45 ? 55 : 32;
      stage = durationSec >= 45 ? "warm" : "callback";
      level = durationSec >= 45 ? "Khá cao" : "Chưa gặp chủ";
      bullets.push(`Đã thực hiện cuộc gọi thời lượng ${formatDurationMMSS(durationSec)}.`);
      if (txt) {
        bullets.push(`Nội dung thu được: "${txt.slice(0, 220)}"`);
      } else {
        bullets.push("Đã lưu bản ghi âm cuộc gọi (Dán Gemini API Key trong cửa sổ AI Support để AI nghe trực tiếp tiếng khách 2 chiều).");
      }
    }

    return {
      engine: "heuristic_fallback",
      detectedSalonName: "",
      detectedOwnerName: "",
      summaryBullets: bullets,
      closingScore: score,
      closingLevel: level,
      closingReason: reason,
      recommendedStage: stage,
      suggestedQuickTags: tags,
      nextActionAdvice: nextAdvice
    };
  }

  async function callGeminiMultimodalAnalyzer(lead, base64Audio, mimeType, transcriptFallback, durationSec) {
    await detectBackendEndpoints();
    const localKey = (localStorage.getItem(LS_AI_LOCAL_KEY) || "").trim();
    const prompt = buildGeminiCallAnalysisPrompt(lead, transcriptFallback, durationSec);

    // 1. Ưu tiên gọi qua Backend (Hostinger api.php / server.ps1) để tận dụng Gemini API Key dùng chung của cả đội
    if (endpoints.analyzeAudioUrl) {
      try {
        const res = await fetch(endpoints.analyzeAudioUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            apiKey: localKey || "",
            mimeType: mimeType || "audio/webm",
            base64Audio,
            prompt
          })
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.ok && data.rawJson) {
            const parsed = tryParseAiJson(data.rawJson);
            if (parsed) {
              parsed.engine = `Gemini Audio AI (${data.modelUsed || "gemini-2.5-flash"})`;
              return parsed;
            }
          }
        }
      } catch (_) {}
    }

    // 2. Nếu có Local Gemini Key trên trình duyệt -> gọi thẳng Google Generative Language REST API
    if (localKey && !localKey.startsWith("sk-") && !localKey.startsWith("gsk_")) {
      const cleanMime = String(mimeType || "audio/webm").split(";")[0].trim() || "audio/webm";
      const body = {
        contents: [
          {
            role: "user",
            parts: [
              { text: prompt },
              { inline_data: { mime_type: cleanMime, data: base64Audio } }
            ]
          }
        ],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 2048,
          responseMimeType: "application/json"
        }
      };
      for (const mName of ["gemini-2.5-flash", "gemini-2.0-flash"]) {
        try {
          const u = `https://generativelanguage.googleapis.com/v1beta/models/${mName}:generateContent?key=${encodeURIComponent(localKey)}`;
          const r = await fetch(u, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
          });
          if (r.ok) {
            const dec = await r.json();
            const parts = (dec && dec.candidates && dec.candidates[0] && dec.candidates[0].content && dec.candidates[0].content.parts) || [];
            const txt = parts.filter((p) => !p.thought).map((p) => p.text || "").join("").trim()
              || parts.map((p) => p.text || "").join("").trim();
            const parsed = tryParseAiJson(txt);
            if (parsed) {
              parsed.engine = `Gemini Audio AI (${mName})`;
              return parsed;
            }
          }
        } catch (_) {}
      }
    }

    return null;
  }

  async function uploadAudioToServer(leadId, recId, base64Audio, mimeType) {
    await detectBackendEndpoints();
    if (!endpoints.uploadAudioUrl) return "";
    try {
      const res = await fetch(endpoints.uploadAudioUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId,
          recId,
          mimeType: mimeType || "audio/webm",
          base64Audio
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.ok && data.streamUrl) {
          return data.streamUrl;
        }
      }
    } catch (_) {}
    return "";
  }

  async function processAudioBlobForLead(leadId, audioBlob, meta) {
    const lead = leadId && bridge && bridge.getLeadById ? bridge.getLeadById(leadId) : null;
    if (!lead || !audioBlob) return;

    const m = meta || {};
    const durationSec = Math.max(1, Number(m.durationSec) || 1);
    const mimeType = audioBlob.type || "audio/webm";
    const recId = `rcai_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    isAnalyzing = true;
    showAnalyzingStateInDock(lead, durationSec);
    refreshAllRecorderUI();

    try {
      const base64Audio = await blobToBase64(audioBlob);

      // Chạy song song: Upload file ghi âm nén nhẹ lên Server/Hostinger + Gửi Gemini Multimodal Audio AI phân tích!
      const [uploadedUrl, geminiResult] = await Promise.all([
        uploadAudioToServer(lead.id, recId, base64Audio, mimeType),
        callGeminiMultimodalAnalyzer(lead, base64Audio, mimeType, m.transcriptFallback || "", durationSec)
      ]);

      const playbackUrl = uploadedUrl || URL.createObjectURL(audioBlob);
      const analysis = geminiResult || buildHeuristicFallbackAnalysis(lead, m.transcriptFallback || "", durationSec);

      // Chuẩn hóa kết quả AI
      const score = Math.max(0, Math.min(100, Math.round(Number(analysis.closingScore) || 0)));
      const validStages = ["callback", "low", "warm", "hot", "lost"];
      const recStage = validStages.includes(analysis.recommendedStage)
        ? analysis.recommendedStage
        : (score >= 78 ? "hot" : (score >= 50 ? "warm" : (score >= 25 ? "low" : "callback")));
      const bullets = Array.isArray(analysis.summaryBullets) && analysis.summaryBullets.length > 0
        ? analysis.summaryBullets.map((b) => String(b || "").trim()).filter(Boolean)
        : ["Đã ghi âm & phân tích cuộc gọi."];
      const reason = String(analysis.closingReason || "").trim() || "Đánh giá tự động từ nội dung hội thoại.";
      const nextAction = String(analysis.nextActionAdvice || "").trim();
      const level = String(analysis.closingLevel || (score >= 75 ? "Rất cao" : (score >= 50 ? "Khá cao" : "Trung bình"))).trim();

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const repName = bridge && bridge.getRepName ? bridge.getRepName() : "Leon";

      // Tự động bổ sung Tên tiệm / Tên chủ tiệm nếu hồ sơ đang trống và AI nghe rõ khách xưng tên
      const detSalon = String(analysis.detectedSalonName || "").trim();
      const detOwner = String(analysis.detectedOwnerName || "").trim();
      if (!lead.salonName && detSalon) lead.salonName = detSalon;
      if (!lead.ownerName && detOwner) lead.ownerName = detOwner;

      // Gộp Quick Tags AI gợi ý
      const allowedQuickTags = [
        "Đang làm khách", "Gọi lại đầu tuần", "Xin gửi SMS", "Xin gửi Email",
        "Chủ tiệm thân thiện", "Đang dùng bên khác", "Không bắt máy",
        "Gặp thợ - Chưa gặp chủ", "Quan tâm bảng giá", "Hẹn gọi tối giờ Mỹ"
      ];
      if (!Array.isArray(lead.tags)) lead.tags = [];
      if (Array.isArray(analysis.suggestedQuickTags)) {
        for (const tg of analysis.suggestedQuickTags) {
          const cleanTg = String(tg || "").trim();
          if (allowedQuickTags.includes(cleanTg) && !lead.tags.includes(cleanTg)) {
            lead.tags.push(cleanTg);
          }
        }
      }

      // Lưu bản ghi âm vào lead.callRecordings để nghe lại ngay trong Drawer
      if (!Array.isArray(lead.callRecordings)) lead.callRecordings = [];
      lead.callRecordings.unshift({
        id: recId,
        title: `${m.sourceLabel || "Ghi âm AI"} (${formatDurationMMSS(durationSec)}) — 🎯 Dễ chốt ${score}%`,
        url: playbackUrl,
        note: bullets.map((b) => `• ${b}`).join("\n"),
        at: nowIso,
        by: repName,
        durationSec,
        aiScore: score
      });

      // Lưu chỉ số AI đánh giá tiềm năng chốt lên hồ sơ khách hàng
      lead.aiClosingScore = score;
      lead.aiClosingLevel = level;
      lead.aiClosingReason = reason;
      lead.aiRecommendedStage = recStage;
      lead.aiNextAction = nextAction;
      lead.aiSummaryBullets = bullets;
      lead.aiAnalyzedAt = nowIso;

      // Soạn Note lịch sử cuộc gọi đầy đủ, rõ nét
      const stageTargetLabel = STAGE_LABELS[recStage] || recStage;
      const formattedAiNote =
        `🎙️ [AI Tóm Tắt Cuộc Gọi • ${formatDurationMMSS(durationSec)} | 🎯 Tỷ lệ chốt: ${score}% (${level})]\n` +
        bullets.map((b) => `• ${b}`).join("\n") +
        `\n💡 Nhận định: ${reason}` +
        (nextAction ? `\n👉 Bước kế tiếp: ${nextAction}` : "");

      const autoRoute = getAutoRoutePref();
      const canAutoRoute = autoRoute && lead.status !== "won" && recStage && recStage !== lead.status;

      if (!lead.assignedTo) lead.assignedTo = repName;

      if (canAutoRoute && bridge && typeof bridge.autoRouteLeadFromAi === "function") {
        // Chuyển thẳng khách sang Tab tiềm năng mới + Tự lưu Note AI + Hỗ trợ nút Hoàn tác 5s!
        await bridge.autoRouteLeadFromAi(lead.id, recStage, formattedAiNote);
      } else {
        // Nếu giữ nguyên Tab (hoặc đang ở chế độ Đề xuất 1 chạm): lưu Note AI trực tiếp vào Call Logs
        if (!Array.isArray(lead.callLogs)) lead.callLogs = [];
        lead.callLogs.unshift({
          id: `log_rcai_${nowMs}`,
          at: nowIso,
          by: repName,
          note: formattedAiNote,
          tags: [...lead.tags],
          stageTo: lead.status
        });
        lead.callCount = (Number(lead.callCount) || 0) + 1;
        lead.lastCalledAt = nowIso;
        if (lead.status === "hot" || lead.status === "warm") {
          lead.lastCaredAt = nowMs;
        }
        lead.updatedAt = nowIso;
        lead.updatedBy = repName;

        if (bridge && typeof bridge.persistLead === "function") {
          await bridge.persistLead(lead);
        }
      }

      if (window.SimpleCRMSalesPowerTools && typeof window.SimpleCRMSalesPowerTools.invalidateLeadNba === "function") {
        window.SimpleCRMSalesPowerTools.invalidateLeadNba(lead.id);
      }

      lastAnalysisResult = {
        leadId: lead.id,
        salonLabel: lead.salonName || lead._formattedPhone || lead.phone,
        score,
        level,
        reason,
        bullets,
        recStage,
        stageTargetLabel,
        autoRouted: canAutoRoute,
        nextAction,
        playbackUrl,
        engineLabel: analysis.engine === "heuristic_fallback"
          ? "Bộ phân tích nhanh (Chưa gắn Gemini Key)"
          : (analysis.engine || "Gemini Audio AI"),
        needsGeminiKeyHint: analysis.engine === "heuristic_fallback"
      };

      isAnalyzing = false;
      renderCompletedAnalysisInDock(lastAnalysisResult);
      refreshAllRecorderUI();
    } catch (err) {
      isAnalyzing = false;
      hideFloatingDock();
      refreshAllRecorderUI();
      if (bridge && bridge.toast) {
        bridge.toast(`⚠️ Không thể phân tích file ghi âm: ${err && err.message ? err.message : err}`);
      }
    }
  }

  // ==================== TẢI FILE GHI ÂM CÓ SẴN (.MP3 / .M4A / .WAV / .WEBM) ====================
  async function handleUploadedAudioFile(leadId, fileObj) {
    if (!leadId || !fileObj) return;
    let durationEst = 30;
    try {
      durationEst = await new Promise((resolve) => {
        const tempUrl = URL.createObjectURL(fileObj);
        const aud = new Audio();
        const done = (val) => {
          URL.revokeObjectURL(tempUrl);
          resolve(val);
        };
        aud.onloadedmetadata = () => done(isFinite(aud.duration) && aud.duration > 0 ? Math.round(aud.duration) : 30);
        aud.onerror = () => done(30);
        setTimeout(() => done(30), 2500);
        aud.src = tempUrl;
      });
    } catch (_) {}

    await processAudioBlobForLead(leadId, fileObj, {
      durationSec: durationEst,
      transcriptFallback: "",
      twoWay: true,
      sourceLabel: `File ghi âm (${fileObj.name.slice(0, 28)})`
    });
  }

  // ==================== GIAO DIỆN THANH GHI ÂM NỔI (#rcAiRecorderDock) ====================
  function ensureDockMounted() {
    if (document.getElementById("rcAiRecorderDock")) return;
    const dock = document.createElement("div");
    dock.id = "rcAiRecorderDock";
    dock.className = "rcai-dock";
    dock.hidden = true;
    document.body.appendChild(dock);

    // Input ẩn dùng chung cho tính năng tải file ghi âm có sẵn lên phân tích
    if (!document.getElementById("rcAiHiddenFileInput")) {
      const fInput = document.createElement("input");
      fInput.type = "file";
      fInput.id = "rcAiHiddenFileInput";
      fInput.accept = "audio/*,.mp3,.m4a,.wav,.webm,.ogg,.mp4";
      fInput.hidden = true;
      document.body.appendChild(fInput);
      fInput.addEventListener("change", () => {
        const targetLeadId = fInput.getAttribute("data-target-lead") || (bridge && bridge.getActiveDrawerLeadId ? bridge.getActiveDrawerLeadId() : "");
        if (fInput.files && fInput.files[0] && targetLeadId) {
          handleUploadedAudioFile(targetLeadId, fInput.files[0]);
        }
        fInput.value = "";
      });
    }

    dock.addEventListener("click", async (e) => {
      const actBtn = e.target.closest("[data-rcai-act]");
      if (!actBtn) return;
      const act = actBtn.getAttribute("data-rcai-act");
      const leadId = actBtn.getAttribute("data-lead-id") || "";

      if (act === "stop-analyze") {
        await stopAndAnalyzeActiveCall();
      } else if (act === "cancel-rec") {
        await cancelActiveRecording(false);
      } else if (act === "connect-sys-audio") {
        await connectSystemAudioForShift();
      } else if (act === "start-rec-now") {
        if (leadId) await startCallRecording(leadId, { silentIfBlocked: false });
      } else if (act === "close-dock") {
        hideFloatingDock();
      } else if (act === "open-lead-drawer") {
        if (leadId && bridge && bridge.openCallDrawer) bridge.openCallDrawer(leadId);
      } else if (act === "apply-rec-stage") {
        const targetStage = actBtn.getAttribute("data-stage") || "";
        if (leadId && targetStage && bridge && bridge.requestStageChange) {
          await bridge.requestStageChange(leadId, targetStage);
          hideFloatingDock();
        }
      } else if (act === "open-ai-key-box") {
        hideFloatingDock();
        const fab = document.getElementById("aiSupportFab");
        if (fab) fab.click();
        setTimeout(() => {
          const btnSet = document.getElementById("btnToggleAiSettings");
          const box = document.getElementById("aiSettingsBox");
          if (btnSet && box && box.hidden) btnSet.click();
        }, 120);
      }
    });

    dock.addEventListener("change", (e) => {
      if (e.target && e.target.id === "chkRcAiAutoRouteDock") {
        setAutoRoutePref(Boolean(e.target.checked));
        refreshAllRecorderUI();
      }
    });
  }

  function showFloatingDock() {
    ensureDockMounted();
    const dock = document.getElementById("rcAiRecorderDock");
    if (!dock) return;
    if (!activeSession) return;
    const lead = bridge && bridge.getLeadById ? bridge.getLeadById(activeSession.leadId) : null;
    const title = lead ? (lead.salonName || lead._formattedPhone || lead.phone) : "Cuộc gọi RingCentral";
    const twoWay = hasLiveSystemAudio();
    const autoRoute = getAutoRoutePref();

    dock.hidden = false;
    dock.innerHTML = `
      <div class="rcai-dock-card is-recording">
        <div class="rcai-dock-top">
          <div class="rcai-rec-badge">
            <span class="rcai-rec-dot"></span>
            <strong>ĐANG GHI ÂM</strong>
            <span id="rcAiLiveTimer">00:00</span>
          </div>
          <span class="rcai-lead-name" title="${esc(title)}">${esc(title)}</span>
          <button type="button" class="rcai-btn-cancel-mini" data-rcai-act="cancel-rec" title="Hủy không lưu cuộc gọi này">✕</button>
        </div>

        <div class="rcai-vu-track">
          <div class="rcai-vu-fill" id="rcAiVuMeterFill" style="width:12%"></div>
        </div>

        <div class="rcai-source-row">
          ${twoWay
            ? `<span class="rcai-src-pill is-2way">🟢 Đang thu 2 chiều: Mic Sale + Tiếng Khách (RingCentral)</span>`
            : `<span class="rcai-src-pill is-mic">🎙️ Đang thu Mic Sale</span>
               <button type="button" class="rcai-btn-add-sys" data-rcai-act="connect-sys-audio" title="Bấm chọn 'Chia sẻ âm thanh hệ thống' 1 lần để thu rõ cả tiếng Chủ tiệm Nail từ RingCentral">+ 🔊 Bật thu cả tiếng khách</button>`}
        </div>

        <div class="rcai-live-transcript" id="rcAiLiveTranscriptBox">Đang lắng nghe hội thoại...</div>

        <div class="rcai-dock-foot">
          <label class="rcai-autoroute-chk" title="Sau khi cúp máy, AI tự động chuyển khách sang đúng Tab tiềm năng (Gọi lại / Ít TN / Vừa / Rất TN)">
            <input type="checkbox" id="chkRcAiAutoRouteDock" ${autoRoute ? "checked" : ""} />
            <span>AI tự phân loại Tab</span>
          </label>
          <button type="button" class="rcai-btn-stop-analyze" data-rcai-act="stop-analyze">
            ⏹️ Cúp máy &amp; AI Phân Tích Ngay
          </button>
        </div>
      </div>
    `;
  }

  function openDockIdleReady(leadId, helperMsg) {
    ensureDockMounted();
    const dock = document.getElementById("rcAiRecorderDock");
    const lead = leadId && bridge && bridge.getLeadById ? bridge.getLeadById(leadId) : null;
    if (!dock || !lead) return;
    const title = lead.salonName || lead._formattedPhone || lead.phone;
    dock.hidden = false;
    dock.innerHTML = `
      <div class="rcai-dock-card">
        <div class="rcai-dock-top">
          <strong>🎙️ Ghi Âm AI • ${esc(title)}</strong>
          <button type="button" class="rcai-btn-cancel-mini" data-rcai-act="close-dock">✕</button>
        </div>
        <div class="rcai-idle-msg">${esc(helperMsg || "Bấm nút bên dưới để bắt đầu ghi âm & phân tích AI cho cuộc gọi RingCentral.")}</div>
        <div class="rcai-dock-foot">
          <button type="button" class="rcai-btn-add-sys" data-rcai-act="connect-sys-audio">🔊 Nối tiếng khách (System Audio)</button>
          <button type="button" class="rcai-btn-stop-analyze" data-rcai-act="start-rec-now" data-lead-id="${esc(lead.id)}">🔴 Bắt đầu Ghi Âm</button>
        </div>
      </div>
    `;
  }

  function showAnalyzingStateInDock(lead, durationSec) {
    ensureDockMounted();
    const dock = document.getElementById("rcAiRecorderDock");
    if (!dock) return;
    const title = lead ? (lead.salonName || lead._formattedPhone || lead.phone) : "";
    dock.hidden = false;
    dock.innerHTML = `
      <div class="rcai-dock-card is-analyzing">
        <div class="rcai-analyzing-row">
          <div class="rcai-spinner"></div>
          <div>
            <strong>🤖 AI đang nghe cuộc gọi (${formatDurationMMSS(durationSec)}) &amp; chấm điểm tiềm năng...</strong>
            <div class="rcai-analyzing-sub">${esc(title)} — Đang trích xuất các ý chính &amp; mức độ dễ chốt</div>
          </div>
        </div>
      </div>
    `;
  }

  function renderCompletedAnalysisInDock(res) {
    ensureDockMounted();
    const dock = document.getElementById("rcAiRecorderDock");
    if (!dock || !res) return;
    const scoreClass = res.score >= 75 ? "is-high" : (res.score >= 45 ? "is-mid" : "is-low");
    const bulletsHtml = (res.bullets || []).map((b) => `<li>${esc(b)}</li>`).join("");
    const routeInfoHtml = res.autoRouted
      ? `<div class="rcai-routed-banner">⚡ Đã tự lưu Note &amp; chuyển khách sang <strong>${esc(res.stageTargetLabel)}</strong></div>`
      : `<div class="rcai-suggest-row">
           <span>🤖 Đề xuất nhóm: <strong>${esc(res.stageTargetLabel)}</strong></span>
           <button type="button" class="rcai-btn-apply-stage" data-rcai-act="apply-rec-stage" data-lead-id="${esc(res.leadId)}" data-stage="${esc(res.recStage)}">Chuyển 1 chạm →</button>
         </div>`;
    const keyHintHtml = res.needsGeminiKeyHint
      ? `<button type="button" class="rcai-key-hint-btn" data-rcai-act="open-ai-key-box">🔑 Gắn Gemini API Key để bật AI nghe sâu 2 chiều chính xác 100% →</button>`
      : "";

    dock.hidden = false;
    dock.innerHTML = `
      <div class="rcai-dock-card is-completed">
        <div class="rcai-dock-top">
          <div class="rcai-done-head">
            <span class="rcai-score-pill ${scoreClass}">🎯 Dễ chốt: ${res.score}% (${esc(res.level)})</span>
            <strong class="rcai-lead-name">${esc(res.salonLabel)}</strong>
          </div>
          <button type="button" class="rcai-btn-cancel-mini" data-rcai-act="close-dock" title="Đóng">✕</button>
        </div>

        ${routeInfoHtml}

        <ul class="rcai-bullets-list">${bulletsHtml}</ul>
        <div class="rcai-reason-line">💡 ${esc(res.reason)}</div>
        ${res.nextAction ? `<div class="rcai-next-line">👉 <strong>Bước tiếp:</strong> ${esc(res.nextAction)}</div>` : ""}
        ${keyHintHtml}

        <div class="rcai-dock-foot">
          <span class="rcai-engine-tag">${esc(res.engineLabel)}</span>
          <button type="button" class="rcai-btn-open-card" data-rcai-act="open-lead-drawer" data-lead-id="${esc(res.leadId)}">📝 Xem Hồ sơ &amp; Nghe lại</button>
        </div>
      </div>
    `;
  }

  function hideFloatingDock() {
    const dock = document.getElementById("rcAiRecorderDock");
    if (dock) dock.hidden = true;
  }

  function updateActiveTimerUI() {
    if (!activeSession) return;
    const sec = Math.floor((Date.now() - activeSession.startMs) / 1000);
    const elTimer = document.getElementById("rcAiLiveTimer");
    if (elTimer) elTimer.textContent = formatDurationMMSS(sec);
    const drTimer = document.getElementById("drawerRcAiTimer");
    if (drTimer) drTimer.textContent = formatDurationMMSS(sec);
  }

  function updateLiveTranscriptPreviewUI() {
    if (!activeSession || !activeSession.getLiveTranscript) return;
    const txt = activeSession.getLiveTranscript();
    const box = document.getElementById("rcAiLiveTranscriptBox");
    if (box && txt) {
      box.textContent = `💬 "${txt.slice(-160)}"`;
    }
  }

  // ==================== KHỐI GHI ÂM RINGCENTRAL & ĐÁNH GIÁ TIỀM NĂNG AI TRONG #callDrawer ====================
  function mountDrawerAiRecorderSection() {
    if (document.getElementById("drawerRcAiSection")) return;
    const drawerBody = document.querySelector("#callDrawer .drawer-body");
    const noteInput = document.getElementById("drawerNoteInput");
    const noteSection = noteInput ? noteInput.closest(".drawer-section") : null;
    if (!drawerBody || !noteSection) return;

    const sec = document.createElement("div");
    sec.id = "drawerRcAiSection";
    sec.className = "drawer-section drawer-rcai-section";
    drawerBody.insertBefore(sec, noteSection);

    sec.addEventListener("click", async (e) => {
      const actEl = e.target.closest("[data-drcai-act]");
      if (!actEl) return;
      const act = actEl.getAttribute("data-drcai-act");
      const leadId = bridge && bridge.getActiveDrawerLeadId ? bridge.getActiveDrawerLeadId() : "";
      const lead = leadId && bridge && bridge.getLeadById ? bridge.getLeadById(leadId) : null;
      if (!lead) return;

      if (act === "call-and-record") {
        // 1. Mở thẳng App RingCentral quay số +1... (hoặc đầu gọi VoIP hiện tại)
        const e164 = `+1${String(lead.phone || "").replace(/\D/g, "").slice(-10)}`;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(e164);
          }
        } catch (_) {}

        // Bắt đầu ghi âm ngay trên trình duyệt trước khi chuyển focus sang cửa sổ RingCentral Desktop
        await startCallRecording(lead.id, { silentIfBlocked: false });

        // Chuyển thẳng qua App RingCentral Desktop (rcapp://r/call?number=+1...)
        const voipCfg = window.SimpleCRMSalesPowerTools && window.SimpleCRMSalesPowerTools.getVoipSettings
          ? window.SimpleCRMSalesPowerTools.getVoipSettings()
          : { provider: "ringcentral_app" };
        if (voipCfg.provider === "ringcentral_web") {
          window.open("https://app.ringcentral.com/", "SimpleCRMRingCentralWeb", "noopener");
        } else if (voipCfg.provider === "ringcentral_app" || voipCfg.provider === "tel_default") {
          // Ưu tiên mở thẳng App RingCentral Desktop theo đúng yêu cầu
          window.location.href = `rcapp://r/call?number=${encodeURIComponent(e164)}`;
        } else if (window.SimpleCRMSalesPowerTools && window.SimpleCRMSalesPowerTools.buildVoipCallHref) {
          window.location.href = window.SimpleCRMSalesPowerTools.buildVoipCallHref(lead.phone);
        }
      } else if (act === "stop-analyze") {
        await stopAndAnalyzeActiveCall();
      } else if (act === "connect-sys") {
        await connectSystemAudioForShift();
      } else if (act === "disconnect-sys") {
        disconnectSystemAudio();
      } else if (act === "upload-file") {
        const fInput = document.getElementById("rcAiHiddenFileInput");
        if (fInput) {
          fInput.setAttribute("data-target-lead", lead.id);
          fInput.click();
        }
      } else if (act === "apply-ai-stage") {
        const st = actEl.getAttribute("data-stage") || "";
        if (st && bridge && bridge.requestStageChange) {
          await bridge.requestStageChange(lead.id, st);
        }
      }
    });

    sec.addEventListener("change", (e) => {
      if (e.target && e.target.id === "chkDrawerAutoRecOnCall") {
        setAutoRecordPref(Boolean(e.target.checked));
      } else if (e.target && e.target.id === "chkDrawerAiAutoRoute") {
        setAutoRoutePref(Boolean(e.target.checked));
      }
    });
  }

  function renderDrawerAiRecorderSection(lead) {
    mountDrawerAiRecorderSection();
    const sec = document.getElementById("drawerRcAiSection");
    if (!sec) return;
    if (!lead) {
      sec.hidden = true;
      return;
    }
    sec.hidden = false;

    const isRecThis = Boolean(activeSession && activeSession.leadId === lead.id);
    const twoWay = hasLiveSystemAudio();
    const autoRec = getAutoRecordPref();
    const autoRoute = getAutoRoutePref();

    let aiEvalCardHtml = "";
    if (typeof lead.aiClosingScore === "number") {
      const sc = lead.aiClosingScore;
      const scClass = sc >= 75 ? "is-high" : (sc >= 45 ? "is-mid" : "is-low");
      const bullets = Array.isArray(lead.aiSummaryBullets)
        ? lead.aiSummaryBullets.map((b) => `<li>${esc(b)}</li>`).join("")
        : "";
      const recStage = lead.aiRecommendedStage || "";
      const showApplyBtn = recStage && recStage !== lead.status && lead.status !== "won";
      const latestRec = Array.isArray(lead.callRecordings) && lead.callRecordings.length > 0 ? lead.callRecordings[0] : null;

      aiEvalCardHtml = `
        <div class="rcai-eval-box">
          <div class="rcai-eval-head">
            <span class="rcai-score-pill ${scClass}">🎯 Khả năng chốt: ${sc}% (${esc(lead.aiClosingLevel || "")})</span>
            ${showApplyBtn
              ? `<button type="button" class="rcai-btn-apply-stage" data-drcai-act="apply-ai-stage" data-stage="${esc(recStage)}">Chuyển sang ${esc(STAGE_LABELS[recStage] || recStage)} →</button>`
              : ""}
          </div>
          ${bullets ? `<ul class="rcai-bullets-list">${bullets}</ul>` : ""}
          ${lead.aiClosingReason ? `<div class="rcai-reason-line">💡 ${esc(lead.aiClosingReason)}</div>` : ""}
          ${lead.aiNextAction ? `<div class="rcai-next-line">👉 <strong>Đề xuất:</strong> ${esc(lead.aiNextAction)}</div>` : ""}
          ${latestRec && latestRec.url ? `<audio controls preload="none" class="rcai-inline-audio" src="${esc(latestRec.url)}"></audio>` : ""}
        </div>
      `;
    }

    const sysBtnHtml = twoWay
      ? `<button type="button" class="rcai-sys-btn is-connected" data-drcai-act="disconnect-sys" title="Đang giữ kết nối thu âm 2 chiều cho cả ca. Bấm nếu muốn ngắt.">🟢 Đã nối 2 chiều (Mic + Tiếng khách RingCentral)</button>`
      : `<button type="button" class="rcai-sys-btn" data-drcai-act="connect-sys" title="Bấm 1 lần đầu ca để thu rõ cả giọng Chủ tiệm Nail phát ra từ App RingCentral">🔊 Bấm nối Tiếng Khách (1 lần đầu ca)</button>`;

    const mainBtnHtml = isRecThis
      ? `<button type="button" class="rcai-main-call-btn is-recording" data-drcai-act="stop-analyze">
           ⏹️ Đang ghi (<span id="drawerRcAiTimer">00:00</span>) — Bấm Cúp máy &amp; AI Phân Tích
         </button>`
      : `<button type="button" class="rcai-main-call-btn" data-drcai-act="call-and-record" ${isAnalyzing ? "disabled" : ""}>
           🟠🎙️ Gọi RingCentral &amp; Ghi Âm AI Tự Note
         </button>`;

    sec.innerHTML = `
      <div class="drawer-rcai-head">
        <span class="drawer-rcai-title">🎙️ Ghi Âm RingCentral &amp; AI Đánh Giá Tiềm Năng</span>
        ${sysBtnHtml}
      </div>

      <div class="drawer-rcai-actions">
        ${mainBtnHtml}
        <button type="button" class="rcai-upload-btn" data-drcai-act="upload-file" ${isAnalyzing ? "disabled" : ""} title="Tải file ghi âm (.mp3, .m4a, .wav, .webm) có sẵn lên để AI tóm tắt ý chính & chấm điểm tiềm năng">
          📤 Tải file ghi âm
        </button>
      </div>

      <div class="drawer-rcai-toggles">
        <label class="rcai-toggle-lbl">
          <input type="checkbox" id="chkDrawerAutoRecOnCall" ${autoRec ? "checked" : ""} />
          <span>Tự bật Ghi âm khi bấm nút 📞 Gọi</span>
        </label>
        <label class="rcai-toggle-lbl">
          <input type="checkbox" id="chkDrawerAiAutoRoute" ${autoRoute ? "checked" : ""} />
          <span>AI tự chuyển Tab mức độ tiềm năng</span>
        </label>
      </div>

      ${aiEvalCardHtml}
    `;
  }

  function refreshAllRecorderUI() {
    if (activeSession) {
      showFloatingDock();
    }
    const activeDrawerId = bridge && bridge.getActiveDrawerLeadId ? bridge.getActiveDrawerLeadId() : "";
    if (activeDrawerId && bridge && bridge.getLeadById) {
      renderDrawerAiRecorderSection(bridge.getLeadById(activeDrawerId));
    }
  }

  // Khi Sale bấm nút "📞 Gọi" bất kỳ trên bảng hoặc trong Drawer -> Nếu bật Auto-Record thì kích hoạt thanh Ghi âm AI luôn!
  function notifyOutboundCallTriggered(lead) {
    if (!lead || !getAutoRecordPref()) return;
    startCallRecording(lead.id, { silentIfBlocked: true });
  }

  function renderLeadScoreBadgeHtml(lead) {
    if (!lead || typeof lead.aiClosingScore !== "number") return "";
    const sc = Math.round(lead.aiClosingScore);
    const cls = sc >= 75 ? "is-high" : (sc >= 45 ? "is-mid" : "is-low");
    const tip = [
      `Khả năng chốt AI đánh giá: ${sc}% (${lead.aiClosingLevel || ""})`,
      lead.aiClosingReason || ""
    ].filter(Boolean).join(" — ");
    return `<span class="ai-closing-badge ${cls}" title="${esc(tip)}">🎯 Dễ chốt ${sc}%</span>`;
  }

  function init(appBridge) {
    bridge = appBridge || {};
    ensureDockMounted();
    detectBackendEndpoints();
  }

  window.SimpleCRMRingCentralAIRecorder = {
    init,
    startCallRecording,
    stopAndAnalyzeActiveCall,
    cancelActiveRecording,
    connectSystemAudioForShift,
    processAudioBlobForLead,
    handleUploadedAudioFile,
    notifyOutboundCallTriggered,
    renderDrawerAiRecorderSection,
    renderLeadScoreBadgeHtml
  };
})();
