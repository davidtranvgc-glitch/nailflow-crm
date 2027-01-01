// ==========================================================================
// Simple CRM — Kho Tài Liệu & Kỹ Năng Sale Thực Chiến (AI Training & RAG Engine)
// Hỗ trợ:
//   1. Bộ kỹ năng chốt sale thực chiến tiệm Nail Mỹ (chuyển hóa tự nhiên, đời thường,
//      vào thẳng vấn đề từ kỹ thuật thuyết phục đỉnh cao, không học thuật sách vở)
//   2. Cổng nạp tài liệu huấn luyện AI đa định dạng:
//      - File PDF (.pdf) — trích xuất toàn văn đa trang qua PDF.js + hỗ trợ PDF scan
//      - File Word (.docx, .doc, .rtf) — trích xuất qua Mammoth.js & bộ lọc văn bản
//      - File Ảnh (.png, .jpg, .jpeg, .webp, .bmp + dán Ctrl+V) — đọc chữ bằng
//        Gemini AI Ultra Vision (ưu tiên) hoặc OCR Tiếng Việt/Anh (Tesseract.js)
//      - File Excel / CSV / TXT / Markdown
//   3. Tìm kiếm phân đoạn thông minh (Chunked RAG) để AI trả lời sát từng đoạn tài liệu
// ==========================================================================
(function () {
  "use strict";

  const LS_CUSTOM_DOCS = "simplecrm_ai_custom_kb_v1";
  const loadedScripts = new Map();
  let kbApiUrl = "";

  // Bộ kỹ năng cốt lõi — viết theo văn phong thực chiến, đời thường, nói thẳng vào việc
  const CORE_PLAYBOOKS = [
    {
      id: "sl_first_4_seconds",
      icon: "📞",
      title: "Mở lời 10 giây đầu — Tự nhiên, không bị cúp máy",
      source: "Kỹ năng mở lời thực chiến Tiệm Nail Mỹ",
      keywords: ["mo loi", "10 giay", "4 giay", "bat dau goi", "chao hang", "cold call", "bat may", "cup may"],
      summary: "Chủ tiệm Nail rất bận. 4–10 giây đầu đừng đọc kịch bản như tổng đài — hãy chào như người quen trong nghề, nói gọn lý do gọi và xin đúng 1 phút.",
      principles: [
        "Giọng mở đầu tươi tỉnh, dứt khoát, gọi thẳng tên chủ tiệm (nếu biết) để tạo cảm giác thân quen.",
        "Hạ nhẹ giọng khi nói lý do gọi ('Em vừa xem Google Maps khu mình...') để chủ tiệm tò mò lắng nghe.",
        "Luôn tôn trọng thời gian của khách: hỏi xem khách có đang vướng tay làm khách không và chỉ xin 45–60 giây."
      ],
      nailScript: `"Hi chị [Tên]! Em là [Tên Sale] gọi từ bên Simple Marketing US ở Houston, Texas nè chị. Hôm nay tiệm mình đông khách không chị?\n[Chờ khách đáp 1 nhịp]\nDạ, em gọi nhanh cho chị vì tụi em vừa xem qua Google Maps mấy tiệm Nail khu mình, thấy tiệm chị có vị trí rất đẹp để đẩy lên Top 3 đón khách Mỹ trắng quanh đó. Chị có tiện nghe khoảng 1 phút em chia sẻ nhanh hướng này cho tiệm mình không?"`,
      promptAsk: "Cho mình câu mở lời tự nhiên 10 giây đầu để gọi cho tiệm Nail này không bị cúp máy"
    },
    {
      id: "sl_looping_rebuttals",
      icon: "🔄",
      title: "Khách bảo 'Để chị suy nghĩ thêm' / 'Để hỏi ông xã'",
      source: "Kỹ năng gỡ chần chừ & chốt nhẹ nhàng",
      keywords: ["de suy nghi", "suy nghi them", "hoi chong", "hoi ong xa", "hoi vo", "ban voi", "chan chu", "luong lu", "vong lap", "looping"],
      summary: "Khi khách nói 'Để suy nghĩ / Hỏi chồng', thật ra khách sợ mất tiền vô ích chứ chưa hẳn không muốn làm. Đừng ép, hãy hỏi xem họ có ưng ý tưởng không rồi gỡ rủi ro bằng gói nhỏ $149.",
      principles: [
        "Bước 1 — Đồng tình rồi hỏi thật 1 câu: Không cãi lý, chỉ hỏi nhẹ xem bản thân cái hướng kéo khách Mỹ từ Google Maps họ thấy có hợp lý không.",
        "Bước 2 — Xóa cảm giác bị chèo kéo: Nói thật lòng rằng 1 gói $149 không làm mình giàu lên, cái mình cần là làm hiệu quả để anh/chị còn giới thiệu bạn bè nghề Nail.",
        "Bước 3 — Đặt lên bàn cân rủi ro bằng 0: $149 chỉ bằng 2 bộ móng bột, không hợp đồng ràng buộc tháng. Nói xong câu gợi ý thử gói nhỏ thì im lặng chờ khách quyết."
      ],
      nailScript: `1. Hỏi xem khách có ưng hướng làm không:\n"Dạ vâng chị cứ bàn thêm với anh nhà cho thoải mái. Mà trước đó cho em hỏi thật một câu thôi: riêng cái hướng phủ thêm 50 đánh giá 5 sao thật có bảo hành vĩnh viễn để kéo khách Mỹ về tiệm — bản thân chị thấy có hợp với tiệm mình lúc này không?"\n\n2. Khi khách bảo 'Thì cũng hợp lý' — Gỡ tâm lý sợ bị ép:\n"Dạ đó, quan trọng nhất là chỗ đó thôi chị! Chị đừng nghĩ em nhiệt tình là đang hối chị nha — thật sự một gói $149 bên em không lời lãi bao nhiêu đâu, cái em cần là làm cho tiệm mình có khách mới thật để mai mốt chị còn giới thiệu bạn bè làm Nail cho em nữa."\n\n3. Chốt nhẹ bằng gói thử $149 (giọng trầm nhẹ, nói xong dừng lại nghe):\n"Mình cứ tính trường hợp xấu nhất đi chị: $149 chỉ bằng đúng 2 bộ móng bột, lại không ký hợp đồng tháng nào hết nên đâu có rủi ro gì cho tiệm. Nhưng chỉ cần nó kéo thêm vài khách Mỹ quen mỗi tuần là chị lời gấp mấy lần rồi. Hay mình cứ thử trước gói nhỏ $149 này luôn hôm nay cho gọn chị ha?"`,
      promptAsk: "Khách này đang bảo để suy nghĩ thêm / hỏi ý chồng, cho mình lời thoại tự nhiên để chốt nhẹ gói $149"
    },
    {
      id: "sl_prospecting_questions",
      icon: "❓",
      title: "Hỏi dò nhu cầu khéo léo (Đừng báo giá khi chưa biết nỗi đau)",
      source: "Kỹ năng khai thác thông tin & bắt cầu báo giá",
      keywords: ["hoi do", "nhu cau", "dat cau hoi", "khai thac", "sang loc", "vang khach", "dau tuan", "bat cau"],
      summary: "Đừng vừa bắt máy đã xổ một tràng bảng giá. Hỏi đúng 2 câu ngắn về lượng khách đầu tuần và trải nghiệm làm marketing cũ để khách tự nói ra cái họ đang thiếu.",
      principles: [
        "Xin phép ngắn gọn trước khi hỏi để chủ tiệm vui vẻ chia sẻ ('Cho em hỏi nhanh 2 câu để xem có hợp với tiệm mình không nha...').",
        "Xoáy vào ngày thường (Thứ 2 đến Thứ 4) — vì cuối tuần tiệm nào cũng đông, đầu tuần ghế trống thợ ngồi không mới là nỗi sốt ruột thật sự của chủ tiệm.",
        "Hỏi xem trước giờ tiệm có từng bị bên quảng cáo nào thu tiền tháng mà không hiệu quả không để lát nữa nhấn mạnh ưu thế 'Không hợp đồng' của mình."
      ],
      nailScript: `• Xin phép hỏi:\n"Cho em hỏi nhanh chị 2 câu nhỏ thôi để xem gói bên em có hợp với tình hình tiệm mình không, đỡ mất thời gian của chị nha?"\n\n• Câu 1 (Lượng khách đầu tuần):\n"Hiện tại mấy ngày đầu tuần từ Thứ 2 tới Thứ 4 lượng khách walk-in của tiệm mình đã kín ghế thợ chưa, hay chủ yếu chỉ đông cuối tuần thôi chị?"\n\n• Câu 2 (Kinh nghiệm cũ):\n"Trước giờ tiệm mình có từng làm Website hay đẩy Google Reviews với bên nào chưa, có điểm nào làm chị chưa ưng không?"\n\n• Câu bắt cầu sang gói dịch vụ:\n"Em hiểu rồi! Nghe chị chia sẻ vậy thì gói đẩy 50 đánh giá 5 sao thật bên em — làm một lần $149, không hợp đồng tháng — đúng là khớp y chang cái tiệm mình đang cần luôn."`,
      promptAsk: "Cho mình 2-3 câu hỏi dò nhu cầu tự nhiên cho tiệm Nail này trước khi báo giá"
    },
    {
      id: "sl_objections_nail",
      icon: "🛡️",
      title: "Xử lý nhanh: Đang bận làm khách • Đang dùng bên khác • Chê đắt",
      source: "Kỹ năng gỡ từ chối thường gặp ngành Nail",
      keywords: ["ban lam khach", "dang ban", "ben khac", "dang dung", "che dat", "gia cao", "gap tho", "le tan", "tu choi"],
      summary: "Cách đáp gọn trong 15 giây cho 4 tình huống gặp mỗi ngày: khách đang giũa móng, tiệm đã có bên chạy quảng cáo, khách ngại tốn tiền, hoặc gặp lễ tân trực máy.",
      principles: [
        "Khách đang làm khách: Tuyệt đối không nài nỉ nói tiếp! Mừng cho tiệm đông khách, xin nhắn SMS trước và chốt giờ gọi lại vào sáng đầu tuần.",
        "Đang chạy bên khác: Khen tiệm đầu tư bài bản, rồi tách gói $149 ra như một phần bổ trợ độc lập (tăng review Google Maps bảo hành không tụt, không đụng chạm bên cũ).",
        "Chê giá cao: Đồng cảm chuyện nhiều bên thu $300–$500/tháng không ra khách, rồi kéo về gói thử nghiệm nhỏ $149 làm 1 lần duy nhất."
      ],
      nailScript: `• Khi chủ tiệm bảo "Chị đang làm khách bận lắm":\n"Dạ khách đông là mừng quá rồi chị! Vậy em không làm phiền chị lúc này đâu — để em nhắn tin bảng giá gọn qua số này cho chị xem trước, rồi sáng Thứ 2 tầm 9h30 vắng khách hơn em gọi lại trao đổi 2 phút nha chị!"\n\n• Khi khách bảo "Tiệm đang chạy bên công ty khác rồi":\n"Dạ tiệm mình đầu tư bài bản quá! Thật ra mấy anh chị chủ làm với em cũng đang có bên chạy Web/Facebook sẵn hết rồi, nhưng vẫn lấy thêm gói lẻ 50 Google Reviews 5 sao thật ($149 một lần, không hợp đồng tháng) để kéo điểm sao vượt mấy tiệm sát vách. Chị thử gói nhỏ này để so hiệu quả thực tế xem sao nhé?"`,
      promptAsk: "Khách bảo đang bận làm khách hoặc đang chạy bên công ty khác rồi thì trả lời sao cho khéo?"
    },
    {
      id: "sl_trust_certainty",
      icon: "🤝",
      title: "Gỡ tâm lý sợ bị lừa hợp đồng & tạo niềm tin chắc chắn",
      source: "Kỹ năng xây dựng lòng tin với chủ tiệm Việt tại Mỹ",
      keywords: ["niem tin", "so lua", "hop dong", "no contract", "bao hanh", "tut review", "uy tin", "ba diem 10", "diem 10"],
      summary: "Rất nhiều chủ tiệm Nail ở Mỹ từng mất oan hàng ngàn đô vì ký hợp đồng marketing 6–12 tháng không hủy được. Muốn chốt nhanh, phải gỡ sạch nỗi sợ này ngay từ đầu.",
      principles: [
        "Cho khách thấy 3 sự an tâm rõ ràng: Giải pháp ra tiền thật • Người sale hiểu nghề Nail và thật lòng • Công ty Simple Marketing US ở Houston rõ ràng, minh bạch.",
        "Nhấn mạnh 3 cam kết gỡ rào cản: Không hợp đồng ràng buộc (No Contract) • Không phí ẩn/phí hủy • Review thật bảo hành vĩnh viễn không tụt (tụt bù miễn phí).",
        "Gửi Invoice PDF và Email trực tiếp từ hộp thư công ty info@simplemarketingus.com kèm hotline Mỹ 713-972-6667 để khách yên tâm tuyệt đối."
      ],
      nailScript: `"Em nói thật là nhiều anh chị chủ tiệm trước khi qua bên em cũng ngán mấy công ty bắt ký hợp đồng $300–$400 mỗi tháng lắm, hủy còn bị phạt tiền. Bởi vậy bên Simple Marketing US tụi em làm thẳng thắn luôn: không hợp đồng trói buộc, không phí ẩn, đánh giá 5 sao lên tự nhiên và bảo hành vĩnh viễn không tụt cho tiệm. Chị cứ thử gói nhỏ $149 trước, thấy khách Mỹ gọi chỉ đường đông hơn rõ rệt thì lúc đó chị em mình mới tính chuyện đi lâu dài!"`,
      promptAsk: "Khách từng bị công ty marketing cũ làm mất tiền nên còn nghi ngờ, nói sao để khách yên tâm chốt?"
    },
    {
      id: "sl_voice_tonality",
      icon: "🎙️",
      title: "Cách nhấn giọng qua điện thoại để khách quý & dễ gật đầu",
      source: "Kỹ năng giọng nói & từ ngữ dễ lọt tai",
      keywords: ["giong noi", "ngu dieu", "nhan giong", "tonality", "cach noi", "tu nhien", "tu ngu"],
      summary: "Gọi điện thoại khách không thấy mặt mình nên 90% cảm tình nằm ở tông giọng. Đừng nói đều đều một màu và đừng lên gân ở câu chốt tiền.",
      principles: [
        "Mỉm cười nhẹ khi chào câu đầu — người nghe đầu dây bên kia cảm nhận được ngay độ thiện cảm.",
        "Khi khách than vắng khách hoặc thiếu thợ, hãy chậm nhịp lại, hạ giọng trầm ấm để đồng cảm thật sự.",
        "Thay từ 'tốn chi phí / giá tiền' bằng 'khoản đầu tư nhỏ chỉ có $149'; khi hỏi chốt cuối câu, nói nhẹ nhàng bình thản như hai người bạn bàn chuyện làm ăn."
      ],
      nailScript: `• Lúc chào đầu (tươi tỉnh, nhanh gọn): "Hi anh Phúc! Em Leon bên Simple Marketing US ở Texas gọi thăm anh nè!"\n• Lúc khách kể khó khăn (chậm lại, đồng cảm): "Dạ em hiểu mà, ngày thường mưa lạnh hay đầu tuần mà thợ ngồi không là mình làm chủ xót ruột nhất..."\n• Lúc báo giá & chốt (nhẹ tênh, thoải mái): "Làm cái này đơn giản lắm anh, tụi em lo hết từ A tới Z, anh không phải đụng tay vô kỹ thuật gì đâu. Khoản đầu tư thử ban đầu chỉ có $149 thôi — anh em mình làm gói nhỏ này trước cho tiệm luôn tuần này anh ha?"`,
      promptAsk: "Chỉ giúp mình cách nhấn giọng và dùng từ tự nhiên khi báo giá chốt khách này"
    },
    {
      id: "sl_keep_focus",
      icon: "🧭",
      title: "Cách lái khéo khi chủ tiệm nói chuyện lan man",
      source: "Kỹ năng làm chủ nhịp cuộc gọi tinh tế",
      keywords: ["lan man", "lac de", "noi nhieu", "keo lai", "dieu huong", "duong thang"],
      summary: "Nhiều cô chú chủ tiệm thân thiện hay kể chuyện thời tiết, thợ thuyền, gia đình. Tuyệt đối đừng cắt ngang — hãy hưởng ứng 1 câu thật tình rồi bắc cầu mượt về chuyện khách của tiệm.",
      principles: [
        "Lắng nghe trọn câu của khách để giữ thiện cảm (ghi nhanh chi tiết gia đình/con cái vào ô Ghi chú CRM để lần sau hỏi thăm khách cực quý!).",
        "Dùng cụm từ 'Dạ đúng rồi... Nhân tiện đang nói chuyện đó...' để quay lại đúng mạch tư vấn Google Maps một cách tự nhiên."
      ],
      nailScript: `"Dạ nghe chị kể khu trên đó mùa này vậy là em hiểu liền, mấy anh chị chủ tiệm quen của em cũng bảo y chang! À nhân tiện đang nói chuyện khách khứa mùa này, hiện khách Mỹ mới tìm tới tiệm chị chủ yếu là tự chạy ngang thấy hay tìm trên Google Maps là chính chị ha?"`,
      promptAsk: "Chủ tiệm này thân thiện nhưng hay nói chuyện lan man, chỉ mình câu bắc cầu khéo về lại việc chốt gói"
    },
    {
      id: "sl_daily_momentum",
      icon: "🚀",
      title: "Tính mục tiêu cuộc gọi trong ngày & chăm khách cũ xin giới thiệu",
      source: "Kỹ năng giữ nhịp năng lượng & nhân đôi đơn từ khách cũ",
      keywords: ["muc tieu", "bao nhieu cuoc", "pheu", "cham khach cu", "gioi thieu", "referral", "upsell", "pos", "tam ly", "nang luong"],
      summary: "Đừng để tâm lý trồi sụt vì vài cuộc từ chối. Cứ bám sát số cuộc bấm gọi trong ngày và chăm thật kỹ những chủ tiệm đã mua gói $149 để xin lời giới thiệu bạn bè nghề Nail.",
      principles: [
        "Trong 100 số gọi đi luôn có khoảng 15–20% người đang cần thật sự — việc của mình là lọc nhanh qua những số không cần để tìm đúng người đang cần.",
        "Chủ tiệm Nail người Việt ở Mỹ chơi theo hội bạn bè/gia đình rất đông (một người quen 5–10 chủ tiệm khác). Chăm tốt 1 đơn $149 sẽ đẻ ra cả chuỗi đơn giới thiệu và nâng cấp gói 6–12 tháng + máy Ello POS!"
      ],
      nailScript: `Mẫu hỏi thăm khách đã chốt & xin giới thiệu tự nhiên:\n"Chị Hương ơi, tuần rồi dàn đánh giá 5 sao mới lên chị thấy lượng khách gọi hỏi đường bên Google Maps tăng khá hơn chưa chị? Bên em vẫn theo dõi bảo hành đều cho tiệm mình nha. À chị có anh chị bạn bè nào mở tiệm Nail ở khu khác cũng muốn kéo thêm khách Mỹ đầu tuần thì giới thiệu giúp thằng em với nha, em tặng thêm ưu đãi riêng cảm ơn chị liền!"`,
      promptAsk: "Tính giúp mình hôm nay cần gọi khoảng bao nhiêu cuộc và gợi ý câu hỏi thăm khách cũ để xin giới thiệu"
    }
  ];

  function removeTones(str) {
    if (!str) return "";
    return String(str)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase();
  }

  function loadScriptOnce(src) {
    if (loadedScripts.has(src)) return loadedScripts.get(src);
    const p = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve(true);
      s.onerror = () => {
        loadedScripts.delete(src);
        reject(new Error("Không thể tải thư viện xử lý file: " + src));
      };
      document.head.appendChild(s);
    });
    loadedScripts.set(src, p);
    return p;
  }

  // ==================== BỘ ĐỌC FILE ĐA ĐỊNH DẠNG (PDF, WORD, ẢNH, EXCEL, TXT) ====================

  function fileToArrayBuffer(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error("Lỗi đọc file từ thiết bị"));
      r.readAsArrayBuffer(file);
    });
  }

  function fileToText(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ""));
      r.onerror = () => reject(new Error("Lỗi đọc văn bản"));
      r.readAsText(file, "UTF-8");
    });
  }

  function resizeImageFile(file, maxDim, quality) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        let w = img.naturalWidth || img.width || 800;
        let h = img.naturalHeight || img.height || 600;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, w);
        canvas.height = Math.max(1, h);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", quality || 0.84);
        resolve({
          dataUrl,
          base64: dataUrl.split(",")[1] || "",
          mimeType: "image/jpeg",
          width: canvas.width,
          height: canvas.height
        });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Không thể đọc định dạng ảnh này"));
      };
      img.src = url;
    });
  }

  async function runBrowserOcrOnDataUrl(dataUrl, onProgress) {
    if (onProgress) onProgress("🔍 Đang tải bộ nhận diện chữ Tiếng Việt & Anh (OCR)...");
    await loadScriptOnce("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js");
    if (!window.Tesseract) throw new Error("Không khởi tạo được bộ OCR trình duyệt");

    const res = await window.Tesseract.recognize(dataUrl, "vie+eng", {
      logger: (m) => {
        if (m && m.status === "recognizing text" && typeof m.progress === "number" && onProgress) {
          onProgress(`🖼️ Đang quét chữ trong ảnh: ${Math.round(m.progress * 100)}%...`);
        }
      }
    });
    return (res && res.data && res.data.text ? res.data.text : "").trim();
  }

  async function extractPdfFile(file, onProgress, geminiExtractFn) {
    if (onProgress) onProgress("📄 Đang khởi tạo bộ đọc PDF...");
    await loadScriptOnce("js/vendor/pdf.min.js");
    const pdfjsLib = window.pdfjsLib || window["pdfjs-dist/build/pdf"];
    if (!pdfjsLib) throw new Error("Không nạp được thư viện đọc PDF");
    pdfjsLib.GlobalWorkerOptions.workerSrc = "js/vendor/pdf.worker.min.js";

    const buf = await fileToArrayBuffer(file);
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
    const numPages = pdf.numPages || 0;
    const maxPages = Math.min(numPages, 150);
    const pageTexts = [];

    for (let p = 1; p <= maxPages; p++) {
      if (p === 1 || p % 4 === 0 || p === maxPages) {
        if (onProgress) onProgress(`📄 Đang trích xuất PDF: trang ${p}/${numPages}...`);
      }
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      const lines = [];
      let lastY = null;
      let curLine = [];
      for (const item of tc.items || []) {
        const str = item.str || "";
        if (!str) continue;
        const y = item.transform ? Math.round(item.transform[5]) : 0;
        if (lastY !== null && Math.abs(y - lastY) > 4) {
          if (curLine.length) lines.push(curLine.join(" ").replace(/\s+/g, " ").trim());
          curLine = [str];
        } else {
          curLine.push(str);
        }
        lastY = y;
      }
      if (curLine.length) lines.push(curLine.join(" ").replace(/\s+/g, " ").trim());
      const joined = lines.filter(Boolean).join("\n").trim();
      if (joined) pageTexts.push(joined);
    }

    let fullText = pageTexts.join("\n\n").trim();

    // Nếu PDF là file scan ảnh (không có lớp chữ vector)
    if (fullText.length < 40 && numPages > 0) {
      if (typeof geminiExtractFn === "function" && file.size <= 14 * 1024 * 1024) {
        if (onProgress) onProgress("✨ PDF dạng ảnh scan — Đang dùng Gemini AI đọc nội dung...");
        const bytes = new Uint8Array(await fileToArrayBuffer(file));
        let bin = "";
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
        }
        const gemTxt = await geminiExtractFn({
          mimeType: "application/pdf",
          base64: btoa(bin),
          fileName: file.name
        });
        if (gemTxt && gemTxt.trim().length > 15) {
          return { text: gemTxt.trim(), fileType: "pdf", pageCount: numPages };
        }
      }

      // Fallback render trang đầu ra Canvas và quét OCR
      const scanPages = Math.min(numPages, 4);
      const ocrParts = [];
      for (let p = 1; p <= scanPages; p++) {
        if (onProgress) onProgress(`🖼️ Đang quét chữ trang PDF scan (${p}/${scanPages})...`);
        const page = await pdf.getPage(p);
        const vp = page.getViewport({ scale: 1.7 });
        const canvas = document.createElement("canvas");
        canvas.width = vp.width;
        canvas.height = vp.height;
        await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
        const pageDataUrl = canvas.toDataURL("image/jpeg", 0.85);
        if (typeof geminiExtractFn === "function") {
          const gPage = await geminiExtractFn({
            mimeType: "image/jpeg",
            base64: pageDataUrl.split(",")[1] || "",
            fileName: `${file.name} (trang ${p})`
          });
          if (gPage) {
            ocrParts.push(gPage.trim());
            continue;
          }
        }
        const tPage = await runBrowserOcrOnDataUrl(pageDataUrl, onProgress);
        if (tPage) ocrParts.push(tPage);
      }
      fullText = ocrParts.join("\n\n").trim();
    }

    return { text: fullText, fileType: "pdf", pageCount: numPages };
  }

  function extractLegacyDocOrRtf(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const utf8 = new TextDecoder("utf-8", { fatal: false }).decode(bytes);

    // Trường hợp file Word lưu dạng HTML / XML
    if (/<html|<w:document|<pkg:package/i.test(utf8)) {
      const div = document.createElement("div");
      div.innerHTML = utf8.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<script[\s\S]*?<\/script>/gi, " ");
      return (div.textContent || div.innerText || "").replace(/\s+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    }

    // Trường hợp RTF
    if (utf8.trimStart().startsWith("{\\rtf")) {
      return utf8
        .replace(/\\par[d]?/g, "\n")
        .replace(/\\'[0-9a-fA-F]{2}/g, " ")
        .replace(/\\[a-zA-Z]+-?\d*\s?/g, "")
        .replace(/[{}]/g, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    }

    // Trường hợp OLE2 Binary .doc: trích cả chuỗi UTF-16LE (tiếng Việt có dấu) và chuỗi ASCII dài
    const utf16 = new TextDecoder("utf-16le", { fatal: false }).decode(bytes);
    const u16Blocks = (utf16.match(/[\u0020-\u007E\u00A0-\u024F\u1E00-\u1EFF\r\n\t]{14,}/g) || [])
      .map((s) => s.trim())
      .filter((s) => /[a-zA-ZÀ-ỹ]{4,}/.test(s) && !/^(Root Entry|WordDocument|SummaryInformation|Microsoft Word|Normal\.dot)/i.test(s));

    if (u16Blocks.join("\n").length > 80) {
      return u16Blocks.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    }

    const asciiBlocks = (utf8.match(/[\x20-\x7E\r\n\t]{16,}/g) || [])
      .map((s) => s.trim())
      .filter((s) => /[a-zA-Z]{4,}/.test(s) && !/(Microsoft|Normal\.dot|MSWordDoc|Times New Roman|Calibri)/i.test(s));
    return asciiBlocks.join("\n").trim();
  }

  function parseDocxXmlToText(xmlText) {
    if (!xmlText) return "";
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(xmlText, "application/xml");
      const pNodes = Array.from(doc.getElementsByTagNameNS("*", "p"));
      if (pNodes.length > 0) {
        const lines = pNodes.map((p) => {
          const runs = [];
          const walk = (node) => {
            if (!node) return;
            const ln = node.localName || "";
            if (ln === "t" && node.textContent) runs.push(node.textContent);
            else if (ln === "tab") runs.push("\t");
            else if (ln === "br" || ln === "cr") runs.push("\n");
            else if (node.childNodes) {
              for (let i = 0; i < node.childNodes.length; i++) walk(node.childNodes[i]);
            }
          };
          walk(p);
          return runs.join("").trim();
        }).filter(Boolean);
        if (lines.length > 0) return lines.join("\n");
      }
    } catch (e) {}

    // Regex fallback trên XML thô
    const pBlocks = xmlText.split(/<\/w:p>/i);
    const out = [];
    for (const blk of pBlocks) {
      const tMatches = blk.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/gi) || [];
      if (tMatches.length > 0) {
        const line = tMatches
          .map((m) => m.replace(/<[^>]+>/g, ""))
          .join("")
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'")
          .trim();
        if (line) out.push(line);
      }
    }
    return out.join("\n").trim();
  }

  async function extractDocxViaNativeZip(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(arrayBuffer);
    let eocd = -1;
    const minOff = Math.max(0, bytes.length - 65558);
    for (let i = bytes.length - 22; i >= minOff; i--) {
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) return "";

    const cdCount = view.getUint16(eocd + 10, true);
    let ptr = view.getUint32(eocd + 16, true);
    const dec = new TextDecoder("utf-8");

    for (let idx = 0; idx < cdCount && ptr + 46 <= bytes.length; idx++) {
      if (view.getUint32(ptr, true) !== 0x02014b50) break;
      const method = view.getUint16(ptr + 10, true);
      const compSize = view.getUint32(ptr + 20, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localOff = view.getUint32(ptr + 42, true);
      const entryName = dec.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen)).replace(/\\/g, "/").toLowerCase();
      ptr += 46 + nameLen + extraLen + commentLen;

      if (entryName === "word/document.xml" && localOff + 30 <= bytes.length) {
        const lfNameLen = view.getUint16(localOff + 26, true);
        const lfExtraLen = view.getUint16(localOff + 28, true);
        const dataStart = localOff + 30 + lfNameLen + lfExtraLen;
        const compBytes = bytes.subarray(dataStart, dataStart + compSize);
        let xmlText = "";
        if (method === 0) {
          xmlText = dec.decode(compBytes);
        } else if (method === 8 && typeof DecompressionStream !== "undefined") {
          const ds = new DecompressionStream("deflate-raw");
          const stream = new Blob([compBytes]).stream().pipeThrough(ds);
          xmlText = await new Response(stream).text();
        }
        return parseDocxXmlToText(xmlText);
      }
    }
    return "";
  }

  async function extractWordFile(file, onProgress) {
    const nameLow = (file.name || "").toLowerCase();
    const buf = await fileToArrayBuffer(file);

    // Kiểm tra chữ ký ZIP (PK\x03\x04) của .docx chuẩn
    const sig = new Uint8Array(buf.slice(0, 4));
    const isZipDocx = sig[0] === 0x50 && sig[1] === 0x4b;

    if (isZipDocx || nameLow.endsWith(".docx")) {
      if (onProgress) onProgress("📝 Đang đọc tài liệu Word (.docx)...");
      try {
        await loadScriptOnce("js/vendor/mammoth.browser.min.js");
        if (window.mammoth) {
          const result = await window.mammoth.extractRawText({ arrayBuffer: buf });
          const clean = (result && result.value ? result.value : "").replace(/\n{3,}/g, "\n\n").trim();
          if (clean) return { text: clean, fileType: "word" };
        }
      } catch (e) {}

      // Bộ giải nén ZIP + đọc XML gốc word/document.xml trực tiếp (hỗ trợ cả đường dẫn '/' lẫn '\')
      try {
        const nativeXmlTxt = await extractDocxViaNativeZip(buf);
        if (nativeXmlTxt) return { text: nativeXmlTxt, fileType: "word" };
      } catch (e) {}

      if (isZipDocx) {
        throw new Error("Không tìm thấy nội dung văn bản trong file .docx này");
      }
    }

    if (onProgress) onProgress("📝 Đang trích xuất văn bản từ file Word...");
    const fallbackTxt = extractLegacyDocOrRtf(buf);
    return { text: fallbackTxt, fileType: "word" };
  }

  async function extractImageFile(file, onProgress, geminiExtractFn) {
    if (onProgress) onProgress("🖼️ Đang xử lý hình ảnh...");
    const big = await resizeImageFile(file, 1360, 0.86);
    const thumb = await resizeImageFile(file, 300, 0.76);

    // 1. Ưu tiên dùng Gemini AI Ultra / Pro Vision nếu đã kết nối
    if (typeof geminiExtractFn === "function") {
      try {
        if (onProgress) onProgress("💎 Đang dùng Gemini AI đọc toàn bộ chữ & nội dung trong ảnh...");
        const gemText = await geminiExtractFn({
          mimeType: big.mimeType,
          base64: big.base64,
          fileName: file.name || "anh-tai-lieu.jpg"
        });
        if (gemText && gemText.trim().length > 5) {
          return {
            text: gemText.trim(),
            fileType: "image",
            thumbDataUrl: thumb.dataUrl
          };
        }
      } catch (e) {}
    }

    // 2. Fallback quét OCR trực tiếp trên trình duyệt (Hỗ trợ Tiếng Việt + Tiếng Anh, không cần Key)
    try {
      const ocrText = await runBrowserOcrOnDataUrl(big.dataUrl, onProgress);
      return {
        text: ocrText || `[Ảnh tài liệu đã đính kèm: ${file.name || "Hình ảnh"}] — Bạn có thể gõ bổ sung ghi chú ý chính của bức ảnh này vào ô bên dưới.`,
        fileType: "image",
        thumbDataUrl: thumb.dataUrl
      };
    } catch (err) {
      return {
        text: `[Ảnh tài liệu: ${file.name || "Hình ảnh"}] — Hãy nhập thêm mô tả ngắn hoặc kết nối Gemini AI để tự động đọc chữ trong ảnh.`,
        fileType: "image",
        thumbDataUrl: thumb.dataUrl
      };
    }
  }

  async function extractExcelFile(file, onProgress) {
    if (onProgress) onProgress("📊 Đang nạp bộ đọc bảng Excel...");
    if (!window.XLSX && window.SimpleCRMLazyLoader) {
      await window.SimpleCRMLazyLoader.ensureXlsxLoaded();
    }
    const buf = await fileToArrayBuffer(file);
    if (window.XLSX) {
      const wb = window.XLSX.read(buf, { type: "array" });
      const lines = [];
      for (const sName of wb.SheetNames) {
        const csv = window.XLSX.utils.sheet_to_csv(wb.Sheets[sName]);
        if (csv && csv.trim()) lines.push(`[Sheet: ${sName}]\n${csv.trim()}`);
      }
      return { text: lines.join("\n\n"), fileType: "excel" };
    }
    return { text: "", fileType: "excel" };
  }

  async function extractTrainingFile(file, opts) {
    const o = opts || {};
    const onProgress = o.onProgress || null;
    const geminiExtractFn = o.geminiExtractFn || null;
    const name = (file && file.name ? file.name : "").toLowerCase();
    const mime = (file && file.type ? file.type : "").toLowerCase();

    if (mime === "application/pdf" || name.endsWith(".pdf")) {
      return extractPdfFile(file, onProgress, geminiExtractFn);
    }
    if (
      name.endsWith(".docx") ||
      name.endsWith(".doc") ||
      name.endsWith(".rtf") ||
      mime.includes("officedocument.wordprocessingml") ||
      mime === "application/msword" ||
      mime === "application/rtf"
    ) {
      return extractWordFile(file, onProgress);
    }
    if (mime.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp)$/i.test(name)) {
      return extractImageFile(file, onProgress, geminiExtractFn);
    }
    if (/\.(xlsx|xls)$/i.test(name) || mime.includes("spreadsheetml") || mime.includes("ms-excel")) {
      return extractExcelFile(file, onProgress);
    }
    const txt = await fileToText(file);
    return { text: txt.trim(), fileType: "text" };
  }

  // ==================== LƯU TRỮ & ĐỒNG BỘ TÀI LIỆU TRAINING ====================

  function getCustomDocs() {
    try {
      const raw = localStorage.getItem(LS_CUSTOM_DOCS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {}
    return [];
  }

  function saveCustomDocs(docs) {
    const clean = Array.isArray(docs) ? docs : [];
    try {
      localStorage.setItem(LS_CUSTOM_DOCS, JSON.stringify(clean));
    } catch (e) {}
    return clean;
  }

  async function detectAndSyncServerKB() {
    const candidates = [];
    const dbBase = (window.NailCRMDB && typeof window.NailCRMDB.getServerBaseUrl === "function")
      ? (window.NailCRMDB.getServerBaseUrl() || "").trim().replace(/\/+$/, "")
      : "";
    if (dbBase && /^https?:\/\//i.test(dbBase)) {
      candidates.push(`${dbBase}/api/ai-knowledge`);
    }
    if (window.location.protocol !== "file:" && !(window.location.hostname || "").endsWith("github.io")) {
      candidates.push("/api/ai-knowledge");
      candidates.push("api.php?action=ai_knowledge");
    }
    const savedRelay = (localStorage.getItem("simplecrm_mail_relay_url") || "").trim().replace(/\/+$/, "");
    const defRelay = ((window.SIMPLECRM_MAIL_DEFAULT && window.SIMPLECRM_MAIL_DEFAULT.relayUrl) || "").trim().replace(/\/+$/, "");
    for (const r of [savedRelay, defRelay]) {
      if (r && /^https?:\/\//i.test(r)) {
        const u = `${r}/api/ai-knowledge`;
        if (!candidates.includes(u)) candidates.push(u);
      }
    }

    for (const url of candidates) {
      try {
        const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
        const t = ctrl ? setTimeout(() => ctrl.abort(), 4000) : null;
        const res = await fetch(url, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined });
        if (t) clearTimeout(t);
        if (res.ok && (res.headers.get("content-type") || "").includes("application/json")) {
          const data = await res.json();
          if (data && data.ok && Array.isArray(data.docs)) {
            kbApiUrl = url;
            const local = getCustomDocs();
            const map = new Map();
            for (const d of data.docs) if (d && d.id) map.set(d.id, d);
            for (const d of local) if (d && d.id && !map.has(d.id)) map.set(d.id, d);
            saveCustomDocs(Array.from(map.values()));
            return true;
          }
        }
      } catch (e) {}
    }
    return false;
  }

  async function pushCustomDocToServer(action, payload) {
    if (!kbApiUrl) return;
    try {
      await fetch(kbApiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...payload })
      });
    } catch (e) {}
  }

  function iconForDocType(fileType) {
    if (fileType === "pdf") return "📕";
    if (fileType === "word") return "📘";
    if (fileType === "image") return "🖼️";
    if (fileType === "excel") return "📊";
    return "📄";
  }

  function labelForDocType(fileType, fileName) {
    const base = fileName ? ` • ${fileName}` : "";
    if (fileType === "pdf") return `Tài liệu PDF đã nạp${base}`;
    if (fileType === "word") return `Tài liệu Word đã nạp${base}`;
    if (fileType === "image") return `Ảnh tài liệu huấn luyện${base}`;
    if (fileType === "excel") return `Bảng dữ liệu Excel${base}`;
    return `Tài liệu nội bộ đội Sale${base}`;
  }

  function addCustomDoc(doc) {
    const list = getCustomDocs();
    const cleanContent = (doc.content || "").trim().slice(0, 120000);
    const fType = doc.fileType || "text";
    const item = {
      id: doc.id || "kb_custom_" + Date.now(),
      icon: doc.icon || iconForDocType(fType),
      fileType: fType,
      fileName: doc.fileName || "",
      thumbDataUrl: doc.thumbDataUrl || "",
      title: (doc.title || "Tài liệu kỹ năng bổ sung").trim(),
      source: doc.source || labelForDocType(fType, doc.fileName),
      summary: (doc.summary || cleanContent.replace(/\s+/g, " ")).trim().slice(0, 220),
      content: cleanContent,
      createdAt: doc.createdAt || new Date().toISOString()
    };
    list.unshift(item);
    saveCustomDocs(list);
    pushCustomDocToServer("upsert", { doc: item });
    return item;
  }

  function deleteCustomDoc(docId) {
    const list = getCustomDocs().filter((d) => d.id !== docId);
    saveCustomDocs(list);
    pushCustomDocToServer("delete", { id: docId });
    return list;
  }

  function getAllPlaybooks() {
    const custom = getCustomDocs().map((c) => ({
      id: c.id,
      icon: c.icon || iconForDocType(c.fileType),
      fileType: c.fileType || "text",
      fileName: c.fileName || "",
      thumbDataUrl: c.thumbDataUrl || "",
      title: c.title,
      source: c.source,
      keywords: removeTones(c.title + " " + c.content.slice(0, 4000)).split(/\s+/).filter((w) => w.length > 3).slice(0, 40),
      summary: c.summary,
      principles: c.content.split(/\n+/).map((x) => x.trim()).filter(Boolean).slice(0, 10),
      nailScript: "",
      promptAsk: `Áp dụng nội dung từ tài liệu "${c.title}" cho khách hàng này`,
      isCustom: true,
      rawContent: c.content
    }));
    return [...custom, ...CORE_PLAYBOOKS];
  }

  // Tách tài liệu dài (PDF/Word hàng chục trang) thành các đoạn ~850 ký tự để tìm đúng đoạn liên quan nhất
  function splitIntoChunks(text, chunkSize) {
    const maxLen = chunkSize || 850;
    const paras = String(text || "").split(/\n{2,}|\r?\n/).map((p) => p.trim()).filter(Boolean);
    const chunks = [];
    let cur = "";
    for (const p of paras) {
      if ((cur + "\n" + p).length > maxLen && cur.length > 120) {
        chunks.push(cur.trim());
        cur = p;
      } else {
        cur = cur ? cur + "\n" + p : p;
      }
    }
    if (cur.trim()) chunks.push(cur.trim());
    return chunks;
  }

  function searchCustomDocChunks(query, topK) {
    const qNorm = removeTones(query || "");
    const stopWords = new Set(["cho", "cua", "nay", "voi", "nhu", "the", "nao", "sao", "giup", "minh", "khach", "tiem", "nail", "khi", "thi", "cung", "trong", "mot", "cac"]);
    const qTokens = qNorm.split(/[^a-z0-9]+/).filter((t) => t.length >= 3 && !stopWords.has(t));
    if (qTokens.length === 0) return [];

    const customDocs = getCustomDocs();
    const hits = [];

    for (const doc of customDocs) {
      const titleNorm = removeTones(doc.title);
      const titleHit = titleNorm && qNorm.includes(titleNorm) ? 14 : 0;
      const chunks = splitIntoChunks(doc.content, 850);
      for (const ch of chunks) {
        const chNorm = removeTones(ch);
        let score = titleHit;
        let matchedTokens = 0;
        for (const tok of qTokens) {
          if (chNorm.includes(tok)) {
            score += 3;
            matchedTokens++;
          } else if (titleNorm.includes(tok)) {
            score += 2;
            matchedTokens++;
          }
        }
        if (score >= 6 && (matchedTokens >= 2 || titleHit > 0 || qTokens.length === 1)) {
          hits.push({ doc, chunk: ch, score });
        }
      }
    }

    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, topK || 3);
  }

  function searchRelevantPlaybooks(query, topK) {
    const qNorm = removeTones(query || "");
    const qTokens = qNorm.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
    const all = getAllPlaybooks();

    const scored = all.map((pb) => {
      let score = 0;
      const hay = removeTones([pb.title, pb.summary, (pb.principles || []).join(" "), pb.nailScript || "", (pb.rawContent || "").slice(0, 6000)].join(" "));
      for (const kw of pb.keywords || []) {
        const kwNorm = removeTones(kw);
        if (kwNorm && qNorm.includes(kwNorm)) score += 6;
      }
      for (const tok of qTokens) {
        if (hay.includes(tok)) score += 1.5;
      }
      return { pb, score };
    });

    scored.sort((a, b) => b.score - a.score);
    const matched = scored.filter((s) => s.score > 0).slice(0, topK || 3).map((s) => s.pb);
    return matched.length > 0 ? matched : CORE_PLAYBOOKS.slice(0, 2);
  }

  function buildCompactKnowledgePrompt(userQuery) {
    const customDocs = getCustomDocs();
    let customKnowledgeBlock = "";

    if (customDocs.length > 0) {
      const totalChars = customDocs.reduce((acc, d) => acc + ((d.content || "").length), 0);
      if (totalChars <= 36000) {
        // Nạp trọn vẹn toàn bộ kiến thức tài liệu người dùng đã tải lên để Gemini nắm bức tranh đầy đủ và tự suy luận
        customKnowledgeBlock = [
          `KIẾN THỨC TÀI LIỆU ĐỘI SALE ĐÃ NẠP VÀO HỆ THỐNG (Đọc hiểu dữ kiện, giá gói, quy trình, chính sách từ đây để SUY LUẬN theo ngữ cảnh — TUYỆT ĐỐI KHÔNG chép nguyên văn):`,
          ...customDocs.map((d) => `=== Tài liệu: ${d.title} ===\n${d.content}`)
        ].join("\n\n");
      } else {
        // Với bộ tài liệu cực lớn (>36.000 ký tự), nạp tóm tắt tất cả tài liệu + 6 phân đoạn liên quan nhất
        const topChunks = searchCustomDocChunks(userQuery, 6);
        const docOverviews = customDocs.map((d) => `- "${d.title}": ${(d.summary || "").slice(0, 200)}`).join("\n");
        const chunkText = topChunks.map((h) => `[Trích từ "${h.doc.title}"]\n${h.chunk}`).join("\n\n");
        customKnowledgeBlock = [
          `DANH MỤC TÀI LIỆU ĐÃ NẠP:\n${docOverviews}`,
          chunkText ? `DỮ KIỆN CHI TIẾT LIÊN QUAN ĐẾN CÂU HỎI (Dùng làm chất liệu để suy luận, KHÔNG copy nguyên văn):\n${chunkText}` : ""
        ].filter(Boolean).join("\n\n");
      }
    }

    const topCore = searchRelevantPlaybooks(userQuery, 2).filter((p) => !p.isCustom);
    const corePrinciplesBlock = topCore.map((pb) => [
      `• Tình huống tham khảo (${pb.title}): ${pb.summary}`,
      ...(pb.principles || []).slice(0, 3).map((pr) => `  - ${pr}`)
    ].join("\n")).join("\n");

    return [
      customKnowledgeBlock,
      `TƯ DUY BÁN HÀNG & THUYẾT PHỤC NỀN TẢNG CHO TIỆM NAIL MỸ (Kết hợp linh hoạt vào lập luận của bạn):`,
      `- Chủ tiệm Nail người Việt ở Mỹ thực tế, bận rộn và nhiều người từng mất tiền oan vì hợp đồng marketing tháng không hiệu quả. Luôn giải tỏa nỗi lo rủi ro trước (không cần đưa mật khẩu Gmail, rải đều tự nhiên an toàn cho Maps, có bảo hành bù trọn đời, Invoice công ty Mỹ rõ ràng, cho thử gói nhỏ vừa túi tiền trước).`,
      `- Trước khi ép chốt, luôn chạm đúng cái lợi sát sườn của tiệm (đè review 1 sao đối thủ phá xuống dưới, kéo điểm sao trung bình lên 4.7–4.9 để khách Mỹ tìm 'nail salon near me' yên tâm ghé, lấp ghế trống đầu tuần Thứ 2–Thứ 4).`,
      corePrinciplesBlock ? `GÓC NHÌN BỔ TRỢ THEO TÌNH HUỐNG:\n${corePrinciplesBlock}` : ""
    ].filter(Boolean).join("\n\n");
  }

  window.SimpleCRMSalesKB = {
    getCorePlaybooks: () => CORE_PLAYBOOKS,
    getAllPlaybooks,
    getCustomDocs,
    addCustomDoc,
    deleteCustomDoc,
    extractTrainingFile,
    searchCustomDocChunks,
    searchRelevantPlaybooks,
    buildCompactKnowledgePrompt,
    syncWithServer: detectAndSyncServerKB
  };
})();
