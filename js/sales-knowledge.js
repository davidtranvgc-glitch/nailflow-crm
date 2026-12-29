// ==========================================================================
// Simple CRM — Kho Tri Thức Kỹ Năng Sale Chuyên Sâu (Sales Knowledge Base & RAG)
// Nguồn tài liệu đã nạp đầy đủ:
//   1. "Way of the Wolf" — Jordan Belfort (13 Chương: Straight Line Selling,
//      Three 10s, First 4 Seconds, 10 Core Tonalities, State Management,
//      NLP/Olfactory Anchoring, 4 Buying Archetypes, 10 Rules of Prospecting,
//      World-Class Scripts, Art & Science of Looping)
//   2. "Straight Line Persuasion™ — Action Book" — Jordan Belfort (10 Modules +
//      Full Sample Opening/Closing/Rebuttal Scripts, Trigger Words, Offsetting
//      Language Patterns, Action Threshold & Buying Scale, "A Lot" Sales Funnel,
//      Customers for Life, Ethical Guidelines)
// Đã chuyển hóa thực chiến 100% sang kịch bản Cold Call Chủ Tiệm Nail Mỹ!
// ==========================================================================
(function () {
  "use strict";

  const LS_CUSTOM_DOCS = "simplecrm_ai_custom_kb_v1";

  const CORE_PLAYBOOKS = [
    {
      id: "sl_core_3tenets",
      icon: "📏",
      title: "Hệ Thống Đường Thẳng & 3 Nguyên Tắc Cốt Lõi (Straight Line & 3 Tenets)",
      source: "Way of the Wolf (Ch. 1–2) & Action Book (Module 1 & 6)",
      keywords: ["duong thang", "straight line", "3 nguyen tac", "tenets", "pluto", "kiem soat", "control", "dao duc", "ethics", "rapport"],
      summary: "Mọi cuộc gọi bán hàng hoàn hảo là một Đường Thẳng từ Mở lời (Open) tới Chốt đơn (Close). Hai biên giới hạn của đường thẳng là Xây dựng Thiện cảm (Rapport) và Thu thập Thông tin (Gather Intelligence).",
      principles: [
        "1️⃣ Tạo Thiện Cảm Tức Thì (Instant Rapport — Ý thức & Tiềm thức): Sai lầm lớn nhất của lính mới là tán gẫu chuyện đời tư lan man. Chủ tiệm Nail chỉ nể và muốn làm việc khi nhận ra bạn là Chuyên gia thực thụ có thể giúp tiệm họ đông khách hơn.",
        "2️⃣ Thu Thập Thông Tin Chiến Lược (Gather Intelligence): Nghe gấp đôi nói! Đặt câu hỏi đúng thứ tự để tìm ra 'Nỗi đau thật' (vắng khách ngày thường, tụt hạng Google Maps, review xấu) và khả năng chi trả.",
        "3️⃣ Kiểm Soát Cuộc Gọi Trên Đường Thẳng (Control the Sale — Đừng bay lên Sao Diêm Vương / Pluto): Khi chủ tiệm nói lan man, tuyệt đối KHÔNG ngắt lời thô lỗ. Hãy lắng nghe tôn trọng hết câu rồi dùng câu chuyển lịch sự: 'Dạ hay quá chị... Nhân tiện cho em hỏi nhanh về Google Maps của tiệm mình hiện tại...'",
        "⚖️ 2 Quy Tắc Đạo Đức Tối Thượng (Ethical Guidelines): (1) Không bao giờ ép khách làm điều họ không nên làm; (2) Không bao giờ ép khách mua gói họ không thực sự cần hoặc không đủ khả năng chi trả. Chính trực (Integrity) là công cụ thuyết phục mạnh nhất."
      ],
      nailScript: `💡 Áp dụng giữ Đường Thẳng khi chủ tiệm Nail nói chuyện lan man:\n"Dạ nghe chị kể khu đó mùa này vậy là em hiểu liền, bên Houston tụi em mấy tiệm cũng y chang vậy luôn! Nhân tiện chị cho em hỏi thăm xíu: hiện tại khách Mỹ trắng mới tìm tới tiệm mình chủ yếu qua Google Maps hay khách quen giới thiệu là chính chị ha?"`,
      promptAsk: "Hướng dẫn chi tiết cách giữ khách hàng trên Đường Thẳng (Straight Line) và tránh bay ra sao Diêm Vương cho tiệm Nail này"
    },
    {
      id: "sl_first_4_seconds",
      icon: "⚡",
      title: "Quy Tắc 4 Giây Đầu Tiên (The First Four Seconds — 3 Ấn Tượng Sống Còn)",
      source: "Way of the Wolf (Ch. 3) & Action Book (Module 2 — Key 5 & Module 3)",
      keywords: ["4 giay", "four seconds", "mo loi", "an tuong dau", "first impression", "sharp", "enthusiastic", "expert", "authority", "bat may"],
      summary: "Qua điện thoại, chủ tiệm vẽ bức tranh về bạn chỉ trong 4 giây đầu tiên (gặp mặt trực tiếp là 1/24 giây). Nếu tạo ấn tượng xấu ban đầu, cần tới 8 lần tương tác tích cực mới gỡ lại được!",
      principles: [
        "1️⃣ Sắc bén như dao cạo (Sharp as a tack): Nhanh nhẹn, gãy gọn, đi thẳng vào giá trị, chứng tỏ bạn cực kỳ tôn trọng thời gian vàng bạc của chủ tiệm.",
        "2️⃣ Nhiệt huyết nén đầy nội lực (Enthusiastic as hell / Bottled Enthusiasm): Năng lượng tươi sáng phát ra từ giọng nói báo hiệu cho tiềm thức khách rằng: 'Tôi đang mang tới một cơ hội cực tốt cho tiệm của bạn!'",
        "3️⃣ Chuyên gia & Vị thế đáng nể (An Expert & Authority Figure): Con người có bản năng tôn trọng và lắng nghe chuyên gia giúp họ lấy lại quyền kiểm soát (take control) công việc kinh doanh.",
        "🎯 Mở lời chuẩn Action Book (trang 52 & 177): Chào tên riêng với nhịp bật năng lượng ('Pop'), lên giọng nhẹ ở tên công ty & bang để tạo đồng thuận ngầm (micro-agreement), hạ nhẹ giọng bí ẩn ở lý do gọi ('The reason for the call today is...') và xin đúng 60 giây ('You got a minute?')."
      ],
      nailScript: `📞 Kịch bản Mở Lời 4 Giây Chuẩn Straight Line cho Tiệm Nail Mỹ:\n"Hi [Tên Chủ Tiệm]! Em là [Tên Sale] gọi từ Simple Marketing US ở Houston, Texas đây ạ! Hôm nay tiệm mình đông khách không anh/chị? [Chờ 1 nhịp]\nTuyệt quá! Lý do hôm nay em gọi nhanh cho mình là bên em vừa rà soát top Google Maps các tiệm Nail khu vực [Bang/Thành phố], thấy tiệm mình có tiềm năng lên Top 3 hút khách Mỹ walk-in rất lớn — nếu anh/chị có đúng 60 giây thôi, em chia sẻ nhanh ý tưởng này cho mình nghe thử nhé, được không ạ?"`,
      promptAsk: "Viết kịch bản mở lời 4 giây đầu tiên chuẩn Jordan Belfort (Sắc bén - Nhiệt huyết - Chuyên gia) cho khách hàng này"
    },
    {
      id: "sl_three_tens_threshold",
      icon: "🔟",
      title: "Ba Điểm 10 Tuyệt Đối (Three 10s) & Cân Đong Ngưỡng Hành Động (Action Threshold)",
      source: "Way of the Wolf (Ch. 1–2) & Action Book (Module 2 Keys 2–3, Module 6 & Module 8)",
      keywords: ["ba diem 10", "three tens", "three 10", "certainty", "do chac chan", "action threshold", "nguong hanh dong", "pain threshold", "buying scale", "niem tin", "10/10"],
      summary: "Mọi giao dịch đều giống nhau: khách chỉ rút thẻ thanh toán khi độ chắc chắn (Certainty) đạt tiệm cận 10/10 ở cả Logic lẫn Cảm xúc (Future Pacing) trên 3 trụ cột, đồng thời cán cân Tích cực thắng Tiêu cực.",
      principles: [
        "🎯 Điểm 10 #1 — Yêu Sản Phẩm (Love Your Product): Khách phải thấy rõ gói Google Reviews ($149/$279) hoặc Marketing + Ello POS ($397/$749) là giải pháp tốt nhất để kéo khách mới & giữ chân khách cũ.",
        "🎯 Điểm 10 #2 — Tin & Quý Người Bán (Trust & Connect with You): Khách phải cảm nhận 'You care' — bạn hiểu nỗi vất vả của nghề Nail và đứng về phía họ.",
        "🎯 Điểm 10 #3 — Tin Tưởng Công Ty (Trust Your Company — Simple Marketing US): Uy tín rõ ràng, cam kết No Contract (không trói hợp đồng), No Hidden Fees, bảo hành review Lifetime Non-Drop.",
        "⚖️ Hạ Ngưỡng Hành Động (Lower Action Threshold) & Nâng Ngưỡng Đau (Raise Pain Threshold): 90% chủ tiệm từng bị công ty marketing cũ thu tiền tháng mà không ra khách ('vết thương mua hàng — buying wounds'). Dùng bảo hành + No Contract + Future Pacing (vẽ bức tranh cuối tuần tiệm kín lịch hẹn) để gỡ bỏ nỗi sợ bị lừa!"
      ],
      nailScript: `🔍 Câu hỏi đo lường Điểm 10 & Future Pacing:\n"Trên thang điểm từ 1 tới 10, nếu tiệm mình có thêm 50–100 đánh giá 5 sao thật bảo hành vĩnh viễn để vượt mặt mấy tiệm đối thủ quanh khu mình mà chỉ tốn khoản đầu tư nhỏ $149 một lần, không hợp đồng tháng, anh/chị thấy hướng đi này xứng đáng mấy điểm ạ?"`,
      promptAsk: "Chẩn đoán Ba Điểm 10 (Sản phẩm - Sale - Công ty) và cách hạ Ngưỡng Hành Động (Action Threshold) cho chủ tiệm Nail này"
    },
    {
      id: "sl_prospecting_10rules",
      icon: "⛏️",
      title: "4 Nhóm Khách Mua & 10 Quy Tắc Đãi Vàng (Prospecting & Qualifying Questions)",
      source: "Way of the Wolf (Ch. 9–10 — 'Sell Me This Pen!') & Action Book (Module 2 & Module 7)",
      keywords: ["sang loc", "prospecting", "qualifying", "sell me this pen", "ban cay but", "4 nhom khach", "archetypes", "lookie-loos", "buyers in heat", "10 quy tac", "dat cau hoi", "powder dry", "transition"],
      summary: "Bài học 'Hãy bán cho tôi cây bút này': Tuyệt đối không chào hàng mù quáng trước khi hỏi nhu cầu! Hãy làm người Đãi Vàng (Sifter), giữ thuốc súng khô (Keep Your Powder Dry) và đi từ câu hỏi lớn đến câu hỏi sâu.",
      principles: [
        "👥 4 Nhóm Khách Trong 100 SĐT: (I) Buyers in Heat (15–20%: đang cần gấp, chốt ngay) • (II) Buyers in Power (30%: có nhu cầu nhưng chưa vội → khuếch đại nỗi đau mất khách để chốt) • (III) Lookie-loos (30%: hỏi dạo thờ ơ) • (IV) Mistakes (20%: không bao giờ mua → lọc sang Lưu trữ nhanh, đừng tốn sức biến quặng sắt thành vàng!).",
        "📋 Trình tự 7 Câu hỏi Sàng lọc Chuẩn Module 7 (Big Picture → Specific): (1) Xin phép hỏi kèm lý do ('Để không làm mất thời gian của chị...') → (2) Hiện tiệm đang hút khách mới bằng cách nào, chị thích/không thích điểm gì? → (3) Điểm đau đầu nhất (biggest headache) của tiệm vào ngày thường Thứ 2–Thứ 4 là gì? → (4) Mục tiêu doanh thu/lượng thợ 3–6 tháng tới? → (5) Đã từng thử chạy Marketing/Review bên nào chưa? (hỏi nhẹ giọng 'Casual').",
        "🧨 Giữ Thuốc Súng Khô (Keep Your Powder Dry): Không tung hết mọi ưu đãi ngay từ đầu để dành 'đạn hạng nặng' cho vòng lặp chốt đơn; không bình luận kiểu 'Ồ tuyệt quá' khi khách đang kể nỗi đau vắng khách — hãy đồng cảm ('Em rất hiểu cảm giác đó, đó chính xác là lý do em gọi cho chị hôm nay!').",
        "🌉 Câu Chuyển Tiếp Quyền Lực (The Transition — trang 122): Ngay khi xác định khách có nhu cầu & khả năng, dùng đúng câu neo: 'Dạ, dựa trên tất cả những gì anh/chị vừa chia sẻ với em, thì chương trình này thực sự sinh ra là hoàn toàn phù hợp (perfect fit) với tiệm mình luôn!'"
      ],
      nailScript: `🎯 Bộ 4 Câu Hỏi Sàng Lọc Chủ Tiệm Nail Chuẩn Straight Line:\n1. (Xin phép): "Cho em hỏi nhanh 2 câu ngắn gọn để xem gói bên em có thực sự hợp với tiệm mình không, đỡ mất thời gian của chị nha?"\n2. (Big Picture): "Hiện tại lượng khách walk-in đầu tuần (Thứ 2 đến Thứ 4) của tiệm mình đã kín ghế thợ chưa, hay chủ yếu chỉ đông cuối tuần thôi chị?"\n3. (Khai thác nỗi đau): "Trước giờ tiệm mình đã từng làm Website hay đẩy Google Reviews với bên nào chưa, và điều gì làm chị nhức đầu nhất khi làm mấy dịch vụ đó ạ?"\n4. (Transition): "Em hiểu rồi! Dựa trên tất cả những gì chị vừa chia sẻ thì gói Tăng Trưởng Google Maps Không Hợp Đồng bên em đúng là mảnh ghép hoàn hảo cho tiệm mình luôn!"`,
      promptAsk: "Soạn bộ câu hỏi sàng lọc (Qualifying Questions) và câu Chuyển tiếp (Transition) chuẩn Straight Line cho tiệm Nail này"
    },
    {
      id: "sl_tonality_10",
      icon: "🎙️",
      title: "10 Ngữ Điệu Thôi Miên Qua Điện Thoại (91% Sức Mạnh Giao Tiếp Cold Call)",
      source: "Way of the Wolf (Ch. 4, 7, 8) & Action Book (Module 3 & Module 8–9)",
      keywords: ["ngu dieu", "tonality", "giong noi", "91%", "90%", "whisper", "thi tham", "scarcity", "khan hiem", "reasonable man", "i care", "body language", "ngon ngu co the"],
      summary: "Khi gọi Cold Call không gặp mặt, Từ ngữ chỉ chiếm 9% — Ngữ điệu giọng nói (Tonality) chiếm tới 91% tác động lên tiềm thức và độc thoại nội tâm của khách hàng!",
      principles: [
        "1. 'I Care' (Tôi thực sự quan tâm) & 2. 'I Feel Your Pain' (Đồng cảm nỗi đau): Hạ nhịp ấm áp khi chủ tiệm than vắng khách hoặc thiếu thợ.",
        "3. Câu khẳng định lên giọng cuối câu như câu hỏi (Declaratives as Questions): Tạo chuỗi 'Micro-agreements' khiến khách gật đầu liên tục ngay từ giây đầu.",
        "4. Bí ẩn & Tò mò (Mystery & Intrigue) + 5. Khan hiếm / Thì thầm quyền lực (Scarcity / Power Whisper): Hạ nhỏ âm lượng ở 'Lý do em gọi hôm nay là...' khiến chủ tiệm phải chăm chú lắng nghe.",
        "6. Chắc chắn tuyệt đối (Absolute Certainty) & 7. Chân thành thuần khiết (Utter Sincerity): Truyền niềm tin sắt đá về cam kết bảo hành Lifetime Non-Drop.",
        "8. Người hợp tình hợp lý (The Reasonable Man) & 9. Sự hiển nhiên ngầm định (Implied Obviousness): Dùng ở câu chốt 'Nghe hợp lý đúng không chị? (Sound fair enough?)' với thái độ nhẹ nhàng như không có gì to tát.",
        "10. Quy tắc Vàng khi Xin Đơn (Closing Tonality — trang 135 & 159): Đừng bao giờ chốt đơn bằng giọng gằn cao áp lực! Khi bước vào câu chốt cuối, hãy hạ sang giọng Điềm tĩnh - Hợp lý - Thư thái (Calmness & Disarming), đứng hoặc ngồi thẳng lưng và mỉm cười khi nói để giọng vang sáng tự nhiên!"
      ],
      nailScript: `🎙️ Bản Đồ Đạo Diễn Ngữ Điệu Trong 1 Cuộc Gọi:\n• [Giây 1–4 | Giọng tươi sáng, bật năng lượng]: "Hi chị Hương! Em là Leon bên Simple Marketing US ở Texas đây ạ↗!"\n• [Giây 5–15 | Hạ giọng trầm bí ẩn + khan hiếm]: "Lý do hôm nay em gọi riêng cho mình... là bên em chỉ nhận tối đa 2 tiệm Nail trong cùng 1 zip code để đẩy lên Top Google Maps thôi..."\n• [Khi khách than vắng khách | Giọng trầm đồng cảm]: "Dạ em hiểu cảm giác đó lắm, thợ ngồi không ngày đầu tuần là sốt ruột nhất..."\n• [Khi báo giá & Chốt | Giọng nhẹ nhàng, hợp tình hợp lý — Disarming]: "Khoản đầu tư thử nghiệm chỉ có $149 thôi chị, không hợp đồng ràng buộc gì cả. Quá hợp lý để tiệm mình thử một lần đúng không chị?"`,
      promptAsk: "Hướng dẫn cách nhấn nhá 10 Ngữ điệu (Tonality) trong kịch bản gọi cho khách hàng này"
    },
    {
      id: "sl_looping_rebuttals",
      icon: "🔄",
      title: "Nghệ Thuật 3 Vòng Lặp Chốt Đơn & Đánh Lệch Từ Chối (Looping, Deflection & Big Guns)",
      source: "Way of the Wolf (Ch. 12) & Action Book (Module 6, 8, 9, 10 & Sample Rebuttals tr. 179–181)",
      keywords: ["looping", "vong lap", "deflection", "danh lech", "de suy nghi", "think about it", "hoi chong", "hoi vo", "partner", "tu choi", "rebuttal", "big guns", "te nhat", "worst that can happen", "start off small"],
      summary: "'Cuộc bán hàng chỉ THỰC SỰ BẮT ĐẦU khi khách nói lời từ chối đầu tiên!' 90% câu 'Để chị suy nghĩ' hay 'Để hỏi ông xã' chỉ là màn khói (stall/smoke screen) vì chưa đủ Ba Điểm 10.",
      principles: [
        "🛡️ Bước 1 — Đánh Lệch Hướng (Art of Deflection — Mẫu câu 5 từ bất hủ): Tuyệt đối KHÔNG cãi lý trực diện và KHÔNG nói 'Tạm gác chuyện tiền bạc sang một bên' (khách sẽ thấy giống mánh sale rẻ tiền!). Hãy dùng giọng điềm tĩnh, tò mò hỏi: 'Em nghe rõ ý anh/chị nói rồi, nhưng cho em hỏi thật một câu nhé: Bản thân ý tưởng [kéo khách Mỹ từ Google Maps] này anh/chị thấy có hợp lý không? Mình có thích ý tưởng này không?' ('I hear what you're saying, but let me ask you a question: Does the idea make sense to you?')",
        "🔄 Vòng Lặp #1 (Loop 1 — Bán lại Điểm 10 Sản Phẩm): Khi khách đáp 'Ý tưởng thì hay đó', lập tức nối: 'Chính xác! Và cái hay nhất của chương trình này là... (The true beauty of the program is...)' → Nêu 2–3 lợi ích đắt giá còn giữ lại + Future Pacing.",
        "🔄 Vòng Lặp #2 (Loop 2 — Bán Điểm 10 Bản Thân & Công Ty bằng Ẩn Dụ): 'Cho em hỏi thật: nếu 2 năm qua em đã phụ trách Marketing giúp tiệm mình khách ra vô nườm nượp mỗi tuần rồi, chắc hôm nay anh/chị không cần phải suy nghĩ vì $149 đúng không? Lý do duy nhất là mình chưa làm việc với em lần nào nên chưa tin tưởng 100% thôi! Đừng hiểu lầm sự nhiệt tình của em là đang ép mình nha — em không giàu lên từ 1 đơn $149 này đâu, cái em cần là làm thật tốt cho tiệm mình để anh/chị còn giới thiệu bạn bè nghề Nail cho em!'",
        "💣 Vòng Lặp #3 — Đòn Hạng Nặng (Loop 3 — Big Guns: 'Điều Tệ Nhất Có Thể Xảy Ra?' & 'Bắt Đầu Nhỏ'): 'Giả sử trường hợp xấu nhất đi — em nói sai hết, gói $149 này không mang lại khách nhiều như kỳ vọng, thì $149 có làm tiệm mình nghèo đi được không anh/chị? Chắc chắn không! Nhưng đổi lại, chỉ cần hiệu quả bằng MỘT NỬA các tiệm Nail khác bên em đã làm thôi, thì điều tiếc duy nhất là em đã không gọi cho mình sớm hơn 6 tháng trước! Mình bắt đầu nhỏ (Start off small) với gói $149 ngay hôm nay nhé — hợp lý không ạ?' → IM LẶNG CHỜ KHÁCH ĐÁP (Ai nói trước người đó thua!)."
      ],
      nailScript: `🔄 Kịch bản Vòng Lặp Xử Lý "Để chị suy nghĩ / Hỏi lại ông xã" (Chuẩn trang 143 & 179 Action Book):\n• [Deflection]: "Dạ em nghe rõ ý chị nói rồi! Nhưng trước khi chị bàn với anh nhà, cho em hỏi thật một câu thôi: bản thân ý tưởng phủ 50 review 5 sao thật bảo hành vĩnh viễn để kéo khách Mỹ khu mình về tiệm — chị thấy có hợp lý với tiệm mình lúc này không ạ?"\n• [Khách: "Thì cũng hợp lý..." -> Loop 2 & 3]: "Chính xác luôn chị! Và thực ra em xin chia sẻ thật lòng — đừng hiểu lầm sự nhiệt huyết của em là hối thúc chị nha — nhưng nếu 2 năm qua em đã giúp tiệm mình tăng vài chục khách Mỹ mỗi tháng rồi thì hôm nay chị đâu cần đắn đo khoản đầu tư chỉ có $149 đúng không? Tệ nhất đi nữa thì $149 cũng chỉ bằng 2 bộ móng, không hề ảnh hưởng tài chính tiệm mình, lại không ràng buộc hợp đồng nào cả. Nhưng khi khách mới nhìn thấy tiệm lên 4.9 sao đông kín ghế, chắc chắn ông xã chị còn khen chị quyết định quá nhạy bén! Mình bắt đầu nhỏ từ gói $149 này trước nhé, hợp lý không chị?"`,
      promptAsk: "Viết kịch bản 3 Vòng Lặp (Looping + Deflection + Điều tệ nhất có thể xảy ra) để chốt khách đang nói 'Để suy nghĩ thêm / Hỏi chồng'"
    },
    {
      id: "sl_closing_words",
      icon: "🗝️",
      title: "5 Từ Kích Hoạt (Trigger Words) & 7 Mẫu Câu Xóa Bỏ Rào Cản Trước Khi Chốt",
      source: "Straight Line Persuasion™ Action Book (Module 9 — trang 151–160)",
      keywords: ["trigger words", "tu kich hoat", "offsetting", "virtually", "only", "because", "cash outlay", "investment", "mau cau chot", "power words", "minimizer", "justifier", "reframer"],
      summary: "Những từ đệm tưởng chừng rất nhỏ nhưng tháo gỡ hoàn toàn sự phòng vệ vô thức về giá cả, công sức triển khai và nỗi sợ bị bỏ rơi sau khi thanh toán.",
      principles: [
        "🔑 5 Từ Kích Hoạt Quyền Lực (5 Trigger Words — trang 153):",
        "  1. 'Hầu như toàn bộ' (Virtually): Đáng tin hơn 100% tuyệt đối ('Hầu như toàn bộ các tiệm Nail bên em triển khai đều tăng lượng gọi chỉ đường trong 30 ngày đầu').",
        "  2. 'Chỉ có' (Only — Minimizer): Luôn đặt trước con số tiền ('Khoản đầu tư chỉ có $149' nhẹ hơn hẳn 'Giá là $149').",
        "  3. 'Bởi vì' (Because — Justifier): Hợp thức hóa mọi câu hỏi hoặc đề nghị.",
        "  4. 'Khoản đầu tư nhỏ' (Cash outlay / Investment — Reframer): Không bao giờ dùng từ 'Tốn tiền / Chi phí (Cost)', hãy gọi là 'Khoản đầu tư sinh lời'.",
        "  5. 'Em rất sẵn lòng' (I would be glad to): Tạo thiện cảm chuyên nghiệp khi kiểm tra thông tin giúp khách.",
        "🛡️ 7 Mẫu Câu Triệt Tiêu Nỗi Sợ (7 Offsetting Patterns — trang 154): (1) 'Đồng hành cầm tay chỉ việc từng bước' • (2) 'Chỉ dẫn cặn kẽ cực dễ hiểu' • (3) 'Lợi ích cực lớn mà rủi ro gần như bằng 0 (Huge upside, little downside)' • (4) 'Bắt đầu cực kỳ đơn giản, chỉ mất 2 phút (Incredibly easy to get started)' • (5) 'Hướng dẫn chi tiết cho lễ tân/quản lý' • (6) 'Mối quan hệ đồng hành lâu dài' • (7) 'Hệ thống từng bước đã kiểm chứng (Paint-by-numbers)'."
      ],
      nailScript: `🗝️ Đoạn Chốt Đơn Kết Hợp Đủ 5 Trigger Words + Offsetting Patterns:\n"Bắt đầu cực kỳ đơn giản luôn anh/chị — bên em sẽ lo trọn gói từng bước một, mình không phải đụng tay vào kỹ thuật gì phức tạp hết. Hầu như toàn bộ các tiệm Nail đi gói này bên em đều rất ưng ý bởi vì lợi ích thu về lâu dài quá lớn mà rủi ro gần như bằng không. Khoản đầu tư ban đầu chỉ có $149 thôi ạ. Nếu kết quả chỉ cần tốt bằng một nửa các tiệm bên em đang chăm sóc thôi thì anh/chị cũng đã thấy quá xứng đáng rồi — nghe hợp lý đúng không anh/chị?"`,
      promptAsk: "Viết đoạn chốt đơn sử dụng 5 Từ Kích Hoạt (Trigger Words) và 7 Mẫu Câu Triệt Tiêu Rủi Ro của Jordan Belfort cho tiệm Nail này"
    },
    {
      id: "sl_inner_game_funnel",
      icon: "🧠",
      title: "Quản Trị Tâm Lý Đỉnh Cao (State Management, Neo NLP), Phễu 'A Lot' & Khách Hàng Trọn Đời",
      source: "Way of the Wolf (Ch. 5–6) & Action Book (Module 2 Key 4, Module 4–5, Module 8 & Module 10)",
      keywords: ["state management", "tam ly", "cam xuc", "nlp", "anchoring", "neo cam xuc", "olfactory", "mui huong", "act as if", "so hai", "fear", "goals", "vision", "a lot", "sales funnel", "customers for life", "khach hang tron doi", "dong luc", "motivation"],
      summary: "Người đầu tiên bạn phải bán hàng thành công mỗi sáng chính là CHÍNH MÌNH! Làm chủ trạng thái tâm lý 4C, tính ngược con số Phễu Cold Call và xây dựng tệp khách hàng giới thiệu trọn đời.",
      principles: [
        "🔥 4 Trạng Thái Tâm Lý Quyết Định Thành Bại (4C): Certainty (Chắc chắn) • Clarity (Rõ ràng) • Confidence (Tự tin) • Courage (Dũng cảm). Áp dụng 'Act As If' + chỉnh sinh lý học (ngồi thẳng, vai mở, mỉm cười trước khi bấm gọi).",
        "⚓ Kỹ Thuật Neo Trạng Thái Đỉnh Cao (NLP & Olfactory Anchoring — trang 136): Ngay khoảnh khắc vừa cúp máy chốt thành công 1 đơn Closed Won (đang ở đỉnh cảm xúc chiến thắng!), hãy nắm chặt tay nói 'Yes!' trong 10 giây (hoặc gắn với 1 mùi hương tinh dầu/cà phê đặc trưng trên bàn làm việc). Chỉ kích hoạt chiếc neo này trước những pha chốt đơn quan trọng!",
        "📊 Công Thức Phễu 'A Lot' Tính Ngược Mục Tiêu (Sales Funnel — trang 37–39): Mục tiêu Thu nhập ($) → Số đơn cần chốt/tuần (Sales) → Số bài tư vấn sâu (Presentations) → Số cuộc hẹn/kết nối chủ tiệm (Connects) → Số cuộc bấm gọi mỗi ngày (Dials — yếu tố duy nhất bạn kiểm soát 100%!). Xóa bỏ từ 'Should' (Đáng lẽ) và biến mọi 'Problem' thành 'Challenge'!",
        "💎 5 Bí Quyết Tạo Khách Hàng Trọn Đời & Xin Giới Thiệu (Customers for Life — trang 169): (1) Không bao giờ né điện thoại khách khi có trục trặc, xử lý ngay khách sẽ càng nể • (2) Trung thực tuyệt đối • (3) Ghi nhớ gia đình/con cái/sở thích của chủ tiệm vào CRM • (4) Chúc mừng/tặng ưu đãi đúng dịp • (5) Gửi thư/email cảm ơn cá nhân hóa."
      ],
      nailScript: `🚀 Quy Trình 30 Giây Bơm Năng Lượng Trước Ca Gọi Cold Call Cho Leon & Sully:\n1. Mở mục tiêu cuộc gọi hôm nay trên Dashboard Simple CRM (kiểm soát 100% số Dials).\n2. Ngồi thẳng lưng, hít sâu, mỉm cười, kích hoạt neo chiến thắng của đơn Closed Won gần nhất.\n3. Nhắc thần chú Straight Line: "Tôi là người đãi vàng chuyên nghiệp. Mỗi cuộc gọi là cơ hội giúp một chủ tiệm Nail người Việt tại Mỹ đông khách và tự chủ hơn!"`,
      promptAsk: "Tính toán phễu cuộc gọi 'A Lot' (Dials -> Connects -> Hot -> Closed Won) từ dữ liệu CRM hiện tại và hướng dẫn kỹ thuật Neo Tâm Lý Đỉnh Cao (NLP Anchoring)"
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

  let kbApiUrl = "";

  async function detectAndSyncServerKB() {
    const candidates = [];
    if (window.location.protocol !== "file:") {
      candidates.push("/api/ai-knowledge");
      candidates.push("api.php?action=ai_knowledge");
    }
    const savedRelay = (localStorage.getItem("simplecrm_mail_relay_url") || "").trim().replace(/\/+$/, "");
    const defRelay = ((window.SIMPLECRM_MAIL_DEFAULT && window.SIMPLECRM_MAIL_DEFAULT.relayUrl) || "").trim().replace(/\/+$/, "");
    for (const r of [savedRelay, defRelay]) {
      if (r && /^https?:\/\//i.test(r)) {
        candidates.push(`${r}/api/ai-knowledge`);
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

  function addCustomDoc(doc) {
    const list = getCustomDocs();
    const item = {
      id: doc.id || "kb_custom_" + Date.now(),
      icon: doc.icon || "📄",
      title: (doc.title || "Tài liệu kỹ năng bổ sung").trim(),
      source: doc.source || "Tài liệu nội bộ đội Sale",
      summary: (doc.summary || doc.content || "").trim().slice(0, 220),
      content: (doc.content || "").trim(),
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
      icon: c.icon || "📄",
      title: c.title,
      source: c.source,
      keywords: removeTones(c.title + " " + c.content).split(/\s+/).filter((w) => w.length > 3).slice(0, 25),
      summary: c.summary,
      principles: c.content.split(/\n+/).filter(Boolean).slice(0, 8),
      nailScript: "",
      promptAsk: `Áp dụng tài liệu "${c.title}" để tư vấn kịch bản chốt khách hàng này`,
      isCustom: true,
      rawContent: c.content
    }));
    return [...custom, ...CORE_PLAYBOOKS];
  }

  // Tìm kiếm ngữ nghĩa RAG trên toàn bộ Kho Tri Thức (2 sách Jordan Belfort + Tài liệu bổ sung)
  function searchRelevantPlaybooks(query, topK) {
    const qNorm = removeTones(query || "");
    const qTokens = qNorm.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
    const all = getAllPlaybooks();

    const scored = all.map((pb) => {
      let score = 0;
      const hay = removeTones([pb.title, pb.summary, (pb.principles || []).join(" "), pb.nailScript || "", pb.rawContent || ""].join(" "));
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
    const topMatches = searchRelevantPlaybooks(userQuery, 3);
    const detailBlocks = topMatches.map((pb) => [
      `### [${pb.title}] (${pb.source})`,
      `- Tóm tắt: ${pb.summary}`,
      ...(pb.principles || []).map((p) => `  • ${p}`),
      pb.nailScript ? `- Mẫu thoại thực chiến ngành Nail:\n${pb.nailScript}` : ""
    ].filter(Boolean).join("\n")).join("\n\n");

    return [
      `KHO DỮ LIỆU KỸ NĂNG SALE ĐÃ NẠP ("Way of the Wolf" & "Straight Line Persuasion™ Action Book" — Jordan Belfort):`,
      `- Luôn áp dụng triết lý Bán Hàng Đường Thẳng (Straight Line System) có đạo đức (Ethical Persuasion):`,
      `  • 4 Giây Đầu Tiên: Sắc bén (Sharp as a tack) + Nhiệt huyết (Bottled Enthusiasm) + Vị thế Chuyên gia (Authority).`,
      `  • Ba Điểm 10 (Three 10s): Đưa độ chắc chắn (Certainty) lên 10/10 ở cả Sản phẩm, Người Sale (You care) và Công ty (Simple Marketing US), kết hợp Logic chặt chẽ + Cảm xúc (Future Pacing), hạ Ngưỡng Hành Động (Action Threshold).`,
      `  • Đãi vàng (Sifter, not Alchemist): Xin phép trước khi hỏi, hỏi từ Tổng quát -> Cụ thể, giữ thuốc súng khô (Keep Powder Dry), kết bằng Câu Chuyển Tiếp ("Dựa trên những gì anh/chị vừa chia sẻ, chương trình này hoàn toàn phù hợp 100% với tiệm mình").`,
      `  • 91% Ngữ điệu (Tonality) & 5 Trigger Words ("Hầu như toàn bộ / Virtually", "Chỉ có / Only", "Bởi vì / Because", "Khoản đầu tư / Cash outlay", "Em rất sẵn lòng / I'd be glad to") + 7 Mẫu câu xóa nỗi sợ (Offsetting Patterns).`,
      `  • Nghệ thuật 3 Vòng Lặp (Looping): Khi khách nói "Để suy nghĩ / Hỏi chồng / Giá cao", dùng Đánh lệch hướng (Deflection: "Em nghe rõ ý chị nói rồi, nhưng bản thân ý tưởng này chị thấy có hợp lý không?"), rồi chạy Loop 1 (Sản phẩm), Loop 2 (Bản thân & Công ty + Ẩn dụ), Loop 3 (Big Guns: "Điều tệ nhất có thể xảy ra là gì? $149 có làm tiệm mình nghèo đi không?" + "Bắt đầu nhỏ / Start off small" + Giọng điềm tĩnh hợp lý "Sound fair enough?").`,
      ``,
      `CHI TIẾT HỌC PHẦN LIÊN QUAN TRỰC TIẾP ĐẾN CÂU HỎI HIỆN TẠI:`,
      detailBlocks
    ].join("\n");
  }

  window.SimpleCRMSalesKB = {
    getCorePlaybooks: () => CORE_PLAYBOOKS,
    getAllPlaybooks,
    getCustomDocs,
    addCustomDoc,
    deleteCustomDoc,
    searchRelevantPlaybooks,
    buildCompactKnowledgePrompt,
    syncWithServer: detectAndSyncServerKB
  };
})();
