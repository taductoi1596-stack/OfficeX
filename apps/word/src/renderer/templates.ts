export interface WordTemplateLine {
  text: string;
  opts?: {
    bold?: boolean;
    italic?: boolean;
    size?: number;
    color?: string;
    style?: string;
  };
}

export function buildWordTemplateDocJson(templateId: string): string | null {
  const today = new Date().toLocaleDateString('vi-VN');
  const WORD_TEMPLATES: Record<string, WordTemplateLine[]> = {
    w_report: [
      { text: 'BÁO CÁO DỰ ÁN', opts: { bold: true, size: 22, color: '#1e3a8a', style: 'Heading1' } },
      { text: `Ngày lập: ${today}  |  Phòng ban: [Tên phòng ban]`, opts: { italic: true, color: '#64748b' } },
      { text: '1. Tóm tắt tổng quan', opts: { bold: true, size: 15, style: 'Heading2' } },
      { text: 'Mô tả ngắn gọn mục tiêu, phạm vi và kết quả nổi bật của dự án.' },
      { text: '2. Tiến độ thực hiện', opts: { bold: true, size: 15, style: 'Heading2' } },
      { text: '• Khảo sát yêu cầu — Nhóm BA — Hoàn thành' },
      { text: '• Thiết kế & Triển khai — Nhóm Dev — Đang thực hiện' },
      { text: '• Kiểm thử & Nghiệm thu — Nhóm QA — Kế hoạch' },
      { text: '3. Rủi ro & Đề xuất', opts: { bold: true, size: 15, style: 'Heading2' } },
      { text: '• Rủi ro chính & phương án xử lý' },
      { text: '• Bước tiếp theo trong tuần tới' },
    ],
    w_resume: [
      { text: 'HỌ VÀ TÊN', opts: { bold: true, size: 22, color: '#0f172a', style: 'Heading1' } },
      { text: 'Email: email@example.com  |  Điện thoại: 09xx xxx xxx  |  TP. Hồ Chí Minh', opts: { color: '#475569' } },
      { text: 'Mục tiêu nghề nghiệp', opts: { bold: true, size: 15, style: 'Heading2' } },
      { text: 'Trình bày ngắn gọn định hướng phát triển và giá trị mang lại cho doanh nghiệp.' },
      { text: 'Kinh nghiệm làm việc', opts: { bold: true, size: 15, style: 'Heading2' } },
      { text: 'Chức danh — Tên công ty (2024 – Hiện tại)', opts: { bold: true } },
      { text: '• Mô tả thành tích nổi bật có số liệu cụ thể.' },
      { text: '• Phối hợp triển khai các dự án trọng điểm.' },
      { text: 'Học vấn', opts: { bold: true, size: 15, style: 'Heading2' } },
      { text: 'Chuyên ngành — Trường Đại học (2020 – 2024)' },
      { text: 'Kỹ năng', opts: { bold: true, size: 15, style: 'Heading2' } },
      { text: '• Kỹ năng chuyên môn, ngoại ngữ & tin học văn phòng' },
    ],
    w_proposal: [
      { text: 'ĐỀ XUẤT KINH DOANH', opts: { bold: true, size: 22, color: '#1e3a8a', style: 'Heading1' } },
      { text: 'Kính gửi: [Tên đối tác / Khách hàng]', opts: { italic: true, color: '#475569' } },
      { text: '1. Bối cảnh & Vấn đề', opts: { bold: true, size: 15, style: 'Heading2' } },
      { text: 'Nêu rõ nhu cầu và thách thức mà khách hàng đang gặp phải.' },
      { text: '2. Giải pháp đề xuất', opts: { bold: true, size: 15, style: 'Heading2' } },
      { text: 'Trình bày phương án, lợi ích chính và điểm khác biệt của giải pháp.' },
      { text: '3. Dự toán ngân sách', opts: { bold: true, size: 15, style: 'Heading2' } },
      { text: '• Gói triển khai — Số lượng: 1 — Đơn giá: —' },
      { text: '• Đào tạo & hỗ trợ — Số lượng: 1 — Đơn giá: —' },
      { text: '4. Lộ trình triển khai', opts: { bold: true, size: 15, style: 'Heading2' } },
      { text: 'Giai đoạn 1 → Giai đoạn 2 → Nghiệm thu & bàn giao.' },
    ],
    w_contract: [
      { text: 'HỢP ĐỒNG CUNG CẤP DỊCH VỤ', opts: { bold: true, size: 20, color: '#0f172a', style: 'Heading1' } },
      { text: `Số: …/2026/HĐDV  |  Ngày ký: ${today}`, opts: { italic: true, color: '#64748b' } },
      { text: 'BÊN A (Bên thuê dịch vụ): [Tên công ty / Cá nhân]', opts: { bold: true } },
      { text: 'Địa chỉ: [Địa chỉ]  |  MST: [Mã số thuế]  |  Đại diện: [Họ tên]' },
      { text: 'BÊN B (Bên cung cấp dịch vụ): [Tên công ty / Cá nhân]', opts: { bold: true } },
      { text: 'Địa chỉ: [Địa chỉ]  |  MST: [Mã số thuế]  |  Đại diện: [Họ tên]' },
      { text: 'Điều 1. Phạm vi công việc', opts: { bold: true, size: 14, style: 'Heading2' } },
      { text: 'Mô tả chi tiết sản phẩm, dịch vụ và tiêu chí nghiệm thu.' },
      { text: 'Điều 2. Giá trị hợp đồng & Thanh toán', opts: { bold: true, size: 14, style: 'Heading2' } },
      { text: '• Tổng giá trị: [Số tiền] VNĐ (đã/chưa gồm VAT).' },
      { text: '• Đợt 1: 50% khi ký hợp đồng  |  Đợt 2: 50% khi nghiệm thu.' },
      { text: 'Điều 3. Bảo mật & Điều khoản chung', opts: { bold: true, size: 14, style: 'Heading2' } },
      { text: 'Hai bên cam kết giữ bí mật thông tin và thực hiện đúng hợp đồng.' },
      { text: 'ĐẠI DIỆN BÊN A                                  ĐẠI DIỆN BÊN B', opts: { bold: true } },
    ],
    w_minutes: [
      { text: 'BIÊN BẢN CUỘC HỌP', opts: { bold: true, size: 20, color: '#1e3a8a', style: 'Heading1' } },
      { text: `Ngày họp: ${today}  |  Thời gian: [09:00 – 10:30]  |  Địa điểm: [Phòng họp / Online]`, opts: { italic: true, color: '#64748b' } },
      { text: '1. Thành phần tham dự', opts: { bold: true, size: 14, style: 'Heading2' } },
      { text: '• Chủ trì: [Họ tên]' },
      { text: '• Thư ký: [Họ tên]' },
      { text: '• Thành viên: [Danh sách]' },
      { text: '2. Nội dung thảo luận', opts: { bold: true, size: 14, style: 'Heading2' } },
      { text: '• Chủ đề 1: [Tóm tắt ý kiến & thống nhất]' },
      { text: '• Chủ đề 2: [Tóm tắt ý kiến & thống nhất]' },
      { text: '3. Đầu việc cần thực hiện (Action Items)', opts: { bold: true, size: 14, style: 'Heading2' } },
      { text: '• [Công việc 1] — Phụ trách: [Tên] — Hạn: [dd/mm/yyyy]' },
      { text: '• [Công việc 2] — Phụ trách: [Tên] — Hạn: [dd/mm/yyyy]' },
    ],
    w_offer: [
      { text: 'THƯ MỜI NHẬN VIỆC (OFFER LETTER)', opts: { bold: true, size: 20, color: '#1e3a8a', style: 'Heading1' } },
      { text: `Ngày: ${today}`, opts: { italic: true, color: '#64748b' } },
      { text: 'Kính gửi Anh/Chị: [Họ và tên ứng viên]', opts: { bold: true } },
      { text: 'Chúng tôi trân trọng mời Anh/Chị gia nhập công ty với các thông tin sau:' },
      { text: '• Vị trí công việc: [Chức danh]' },
      { text: '• Phòng ban: [Tên phòng ban]  |  Báo cáo trực tiếp cho: [Quản lý]' },
      { text: '• Mức lương: [Số tiền] VNĐ/tháng  |  Thời gian thử việc: 2 tháng' },
      { text: '• Ngày bắt đầu dự kiến: [dd/mm/yyyy]' },
      { text: 'Phúc lợi đi kèm', opts: { bold: true, size: 14, style: 'Heading2' } },
      { text: '• Bảo hiểm xã hội, thưởng hiệu quả, nghỉ phép năm và phụ cấp.' },
      { text: 'Vui lòng phản hồi xác nhận trước ngày [dd/mm/yyyy]. Trân trọng!' },
    ],
    w_nda: [
      { text: 'THỎA THUẬN BẢO MẬT THÔNG TIN (NDA)', opts: { bold: true, size: 20, color: '#0f172a', style: 'Heading1' } },
      { text: `Ngày hiệu lực: ${today}`, opts: { italic: true, color: '#64748b' } },
      { text: '1. Định nghĩa Thông tin mật', opts: { bold: true, size: 14, style: 'Heading2' } },
      { text: 'Bao gồm dữ liệu kỹ thuật, tài chính, khách hàng, mã nguồn và chiến lược kinh doanh do các bên chia sẻ.' },
      { text: '2. Nghĩa vụ bảo mật', opts: { bold: true, size: 14, style: 'Heading2' } },
      { text: 'Bên nhận cam kết không tiết lộ, sao chép hoặc sử dụng Thông tin mật ngoài mục đích hợp tác.' },
      { text: '3. Thời hạn hiệu lực', opts: { bold: true, size: 14, style: 'Heading2' } },
      { text: 'Thỏa thuận có hiệu lực trong 24 tháng kể từ ngày ký.' },
      { text: '4. Xử lý vi phạm', opts: { bold: true, size: 14, style: 'Heading2' } },
      { text: 'Bên vi phạm chịu trách nhiệm bồi thường thiệt hại thực tế theo quy định pháp luật.' },
    ],
    w_cover: [
      { text: 'THƯ XIN VIỆC (COVER LETTER)', opts: { bold: true, size: 20, color: '#1e3a8a', style: 'Heading1' } },
      { text: 'Kính gửi: Bộ phận Tuyển dụng — [Tên công ty]', opts: { italic: true, color: '#475569' } },
      { text: 'Tôi viết thư này để ứng tuyển vị trí [Tên vị trí] được đăng tuyển tại [Nguồn].' },
      { text: 'Với kinh nghiệm làm việc trong lĩnh vực [Lĩnh vực], tôi đã đạt được những kết quả nổi bật như:' },
      { text: '• [Thành tích 1 có số liệu đo lường]' },
      { text: '• [Thành tích 2 phù hợp với mô tả công việc]' },
      { text: 'Tôi rất mong có cơ hội trao đổi thêm trong buổi phỏng vấn gần nhất.' },
      { text: 'Trân trọng,' },
      { text: '[Họ và tên]  |  [Số điện thoại]  |  [Email]' },
    ],
    w_lesson: [
      { text: 'GIÁO ÁN / KẾ HOẠCH BÀI GIẢNG', opts: { bold: true, size: 20, color: '#1e3a8a', style: 'Heading1' } },
      { text: `Môn học: [Tên môn]  |  Lớp: [Lớp]  |  Ngày dạy: ${today}`, opts: { italic: true, color: '#64748b' } },
      { text: '1. Mục tiêu bài học', opts: { bold: true, size: 14, style: 'Heading2' } },
      { text: '• Kiến thức, kỹ năng và thái độ học sinh cần đạt được sau bài học.' },
      { text: '2. Chuẩn bị & Học liệu', opts: { bold: true, size: 14, style: 'Heading2' } },
      { text: '• Slide trình chiếu, phiếu bài tập, video minh họa.' },
      { text: '3. Tiến trình dạy học', opts: { bold: true, size: 14, style: 'Heading2' } },
      { text: '• Khởi động (5 phút) → Hình thành kiến thức (20 phút) → Luyện tập (15 phút) → Củng cố (5 phút).' },
      { text: '4. Bài tập về nhà & Đánh giá', opts: { bold: true, size: 14, style: 'Heading2' } },
      { text: '• Giao bài tập và tiêu chí chấm điểm.' },
    ],
    w_thesis: [
      { text: 'ĐỀ CƯƠNG BÁO CÁO KHÓA LUẬN', opts: { bold: true, size: 22, color: '#0f172a', style: 'Heading1' } },
      { text: 'Sinh viên: [Họ tên]  |  MSSV: [Mã SV]  |  GVHD: [Học hàm, họ tên]', opts: { italic: true, color: '#475569' } },
      { text: 'Chương 1. Mở đầu & Đặt vấn đề', opts: { bold: true, size: 15, style: 'Heading2' } },
      { text: 'Lý do chọn đề tài, mục tiêu nghiên cứu, đối tượng & phạm vi.' },
      { text: 'Chương 2. Cơ sở lý thuyết', opts: { bold: true, size: 15, style: 'Heading2' } },
      { text: 'Tổng quan các khái niệm, mô hình và công trình liên quan.' },
      { text: 'Chương 3. Phương pháp & Kết quả thực nghiệm', opts: { bold: true, size: 15, style: 'Heading2' } },
      { text: 'Trình bày quy trình triển khai, số liệu, bảng biểu và phân tích.' },
      { text: 'Chương 4. Kết luận & Hướng phát triển', opts: { bold: true, size: 15, style: 'Heading2' } },
      { text: 'Tài liệu tham khảo (trích dẫn theo chuẩn APA/IEEE).' },
    ],
    w_press: [
      { text: 'THÔNG CÁO BÁO CHÍ', opts: { bold: true, size: 22, color: '#1e3a8a', style: 'Heading1' } },
      { text: `PHÁT HÀNH NGAY  |  ${today}  |  TP. Hồ Chí Minh`, opts: { bold: true, color: '#dc2626' } },
      { text: '[TIÊU ĐỀ CHÍNH: Tên sự kiện / sản phẩm mới nổi bật]', opts: { bold: true, size: 16 } },
      { text: 'Đoạn mở đầu (Sapo): Tóm tắt 5W1H — Ai, làm gì, khi nào, ở đâu và vì sao quan trọng.' },
      { text: 'Chi tiết nội dung', opts: { bold: true, size: 14, style: 'Heading2' } },
      { text: 'Mô tả các điểm nổi bật, tính năng, số liệu và lợi ích dành cho khách hàng.' },
      { text: '“Trích dẫn phát biểu của lãnh đạo hoặc đại diện dự án.”', opts: { italic: true, color: '#334155' } },
      { text: 'Thông tin liên hệ báo chí: [Họ tên] — [Email] — [Số điện thoại]' },
    ],
  };

  const lines = WORD_TEMPLATES[templateId];
  if (!lines) return null;

  const paras = lines.map((l) => ({
    id: `tpl_p_${Math.random().toString(36).slice(2, 9)}`,
    runs: [{
      id: `tpl_r_${Math.random().toString(36).slice(2, 9)}`,
      text: l.text,
      fmt: {
        ...(l.opts?.bold ? { bold: true } : {}),
        ...(l.opts?.italic ? { italic: true } : {}),
        ...(l.opts?.size ? { fontSize: l.opts.size } : {}),
        ...(l.opts?.color ? { color: l.opts.color } : {}),
      },
    }],
    fmt: l.opts?.style ? { styleId: l.opts.style } : {},
  }));

  return JSON.stringify({ paras });
}
