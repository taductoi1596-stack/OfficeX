import { buildWordTemplateDocJson } from '../../../word/src/renderer/templates';
import { EXCEL_TEMPLATES } from '../../../excel/src/renderer/templates';
import type { ExcelSheetData, SlideItem, TemplateItem } from '../types';

export const TEMPLATES_CATALOG: TemplateItem[] = [
  // Word Templates (12)
  { id: 'w_blank', title: 'Tài liệu trống', app: 'word', topic: 'Cơ bản', desc: 'Bắt đầu với một trang tài liệu trắng chuẩn khổ A4.', sections: ['Trang trắng A4', 'Lề chuẩn 2.54cm'] },
  { id: 'w_report', title: 'Báo cáo dự án', app: 'word', topic: 'Kinh doanh', desc: 'Cấu trúc mục lục, tóm tắt điều hành, tiến độ & bảng đề xuất.', badge: 'Phổ biến', sections: ['Tóm tắt tổng quan', 'Tiến độ hạng mục', 'Rủi ro & đề xuất'] },
  { id: 'w_resume', title: 'Sơ yếu lý lịch (CV)', app: 'word', topic: 'Nhân sự', desc: 'Bố cục hiện đại, rõ ràng giúp nổi bật kinh nghiệm & kỹ năng.', badge: 'Mới', sections: ['Thông tin liên hệ', 'Kinh nghiệm làm việc', 'Học vấn & Kỹ năng'] },
  { id: 'w_proposal', title: 'Đề xuất kinh doanh', app: 'word', topic: 'Kinh doanh', desc: 'Trình bày giải pháp, dự toán ngân sách và lộ trình triển khai.', sections: ['Bối cảnh & vấn đề', 'Giải pháp đề xuất', 'Dự toán & lộ trình'] },
  { id: 'w_contract', title: 'Hợp đồng dịch vụ', app: 'word', topic: 'Pháp lý', desc: 'Mẫu hợp đồng song phương với điều khoản thanh toán & bảo mật.', badge: 'Hot', sections: ['Thông tin Bên A / Bên B', 'Phạm vi & Giá trị', 'Điều khoản chung'] },
  { id: 'w_minutes', title: 'Biên bản cuộc họp', app: 'word', topic: 'Kinh doanh', desc: 'Ghi nhận nội dung thảo luận, kết luận & danh sách đầu việc.', sections: ['Thời gian & thành phần', 'Nội dung chính', 'Action items & deadline'] },
  { id: 'w_offer', title: 'Thư mời nhận việc', app: 'word', topic: 'Nhân sự', desc: 'Thư Offer chuyên nghiệp kèm mức lương, phúc lợi và ngày bắt đầu.', sections: ['Chức danh & phòng ban', 'Chế độ lương thưởng', 'Phúc lợi đi kèm'] },
  { id: 'w_nda', title: 'Thỏa thuận bảo mật (NDA)', app: 'word', topic: 'Pháp lý', desc: 'Cam kết bảo mật thông tin kinh doanh và dữ liệu dự án.', sections: ['Định nghĩa thông tin mật', 'Nghĩa vụ bảo mật', 'Thời hạn & xử lý vi phạm'] },
  { id: 'w_cover', title: 'Thư xin việc (Cover Letter)', app: 'word', topic: 'Nhân sự', desc: 'Mẫu thư ứng tuyển súc tích, gây ấn tượng với nhà tuyển dụng.', badge: 'Mới', sections: ['Lời chào & vị trí', 'Thành tích nổi bật', 'Lời kết & liên hệ'] },
  { id: 'w_lesson', title: 'Giáo án / Bài giảng', app: 'word', topic: 'Học tập', desc: 'Khung bài dạy theo mục tiêu, hoạt động lớp & bài tập về nhà.', sections: ['Mục tiêu bài học', 'Tiến trình dạy học', 'Bài tập & đánh giá'] },
  { id: 'w_thesis', title: 'Báo cáo khóa luận', app: 'word', topic: 'Học tập', desc: 'Đề cương chuẩn chương mục, tài liệu tham khảo & bảng biểu.', sections: ['Mở đầu & Đặt vấn đề', 'Cơ sở lý thuyết', 'Kết quả & tài liệu TK'] },
  { id: 'w_press', title: 'Thông cáo báo chí', app: 'word', topic: 'Marketing', desc: 'Mẫu phát hành tin tức sự kiện, ra mắt sản phẩm chuẩn PR.', sections: ['Tiêu đề & Sapo', 'Chi tiết & trích dẫn', 'Liên hệ báo chí'] },

  // Excel Templates (12)
  { id: 'e_blank', title: 'Sổ làm việc trống', app: 'excel', topic: 'Cơ bản', desc: 'Bảng tính trắng sẵn sàng nhập dữ liệu và công thức.', sections: ['Trang tính trống Sheet1'] },
  { id: 'e_finance', title: 'Báo cáo tài chính', app: 'excel', topic: 'Tài chính', desc: 'Theo dõi doanh thu, giá vốn, chi phí vận hành & lợi nhuận ròng.', badge: 'Hot', sections: ['Doanh thu 3 tháng', 'Chi phí & giá vốn', 'Công thức SUM / lợi nhuận'] },
  { id: 'e_budget', title: 'Quản lý ngân sách', app: 'excel', topic: 'Tài chính', desc: 'So sánh dự kiến vs thực tế, tự động tính chênh lệch từng khoản.', badge: 'Phổ biến', sections: ['Ngân sách dự kiến', 'Chi thực tế', 'Chênh lệch tự động'] },
  { id: 'e_inventory', title: 'Quản lý kho hàng', app: 'excel', topic: 'Kinh doanh', desc: 'Kiểm kê tồn kho, đơn giá nhập và tự tính tổng giá trị kho.', sections: ['Mã SP & nhóm hàng', 'Số lượng & đơn giá', 'Tổng giá trị tồn'] },
  { id: 'e_payroll', title: 'Bảng tính lương tháng', app: 'excel', topic: 'Nhân sự', desc: 'Lương cơ bản, phụ cấp, ngày công, khấu trừ & thực lĩnh tự động.', badge: 'Mới', sections: ['Danh sách nhân viên', 'Ngày công & phụ cấp', 'Công thức thực lĩnh'] },
  { id: 'e_attendance', title: 'Bảng chấm công', app: 'excel', topic: 'Nhân sự', desc: 'Theo dõi ngày đi làm, nghỉ phép, không phép và tăng ca.', sections: ['Số ngày công & phép', 'Giờ tăng ca', 'Tổng tính công tự động'] },
  { id: 'e_invoice', title: 'Hóa đơn bán hàng', app: 'excel', topic: 'Tài chính', desc: 'Mẫu báo giá & hóa đơn tự tính thành tiền, thuế VAT 10%.', badge: 'Phổ biến', sections: ['Bảng hàng hóa / dịch vụ', 'Tạm tính & VAT 10%', 'Tổng thanh toán'] },
  { id: 'e_crm', title: 'Theo dõi khách hàng (CRM)', app: 'excel', topic: 'Kinh doanh', desc: 'Quản lý phễu bán hàng, nguồn lead, giá trị đơn & trạng thái.', sections: ['Nguồn Lead & phụ trách', 'Trạng thái chăm sóc', 'Tổng giá trị phễu'] },
  { id: 'e_kpi', title: 'Theo dõi KPI & Ads', app: 'excel', topic: 'Marketing', desc: 'Đo lường ngân sách, hiển thị, click, chuyển đổi & ROAS theo kênh.', badge: 'Hot', sections: ['Google / FB / TikTok Ads', 'Chuyển đổi & doanh thu', 'ROAS tự động'] },
  { id: 'e_gantt', title: 'Tiến độ dự án (Gantt)', app: 'excel', topic: 'Kinh doanh', desc: 'Quản lý mốc thời gian, người phụ trách và % hoàn thành.', sections: ['Đầu việc & phụ trách', 'Ngày bắt đầu / kết thúc', 'Trung bình % tiến độ'] },
  { id: 'e_expense', title: 'Chi tiêu cá nhân', app: 'excel', topic: 'Tài chính', desc: 'Sổ thu chi theo danh mục ăn uống, nhà ở, đi lại & tiết kiệm.', sections: ['Dự kiến tháng', 'Thực chi từng mục', 'Số tiền còn lại'] },
  { id: 'e_gradebook', title: 'Bảng điểm lớp học', app: 'excel', topic: 'Học tập', desc: 'Tổng hợp điểm kiểm tra, giữa kỳ, cuối kỳ và tự tính trung bình.', sections: ['Cột điểm hệ số 20/30/50%', 'Điểm trung bình tự động', 'Trung bình lớp'] },

  // PowerPoint Templates (12)
  { id: 'p_blank', title: 'Bản trình bày trống', app: 'powerpoint', topic: 'Cơ bản', desc: 'Bắt đầu với slide tiêu đề trắng tỷ lệ 16:9.', sections: ['1 slide tiêu đề trắng'] },
  { id: 'p_pitch', title: 'Startup Pitch Deck', app: 'powerpoint', topic: 'Kinh doanh', desc: 'Bộ slide gọi vốn nhà đầu tư: Vấn đề, Giải pháp, Thị trường.', badge: 'AI Ready', sections: ['Vấn đề & Giải pháp', 'Thị trường & Mô hình', 'Kêu gọi vốn'] },
  { id: 'p_marketing', title: 'Chiến dịch Marketing', app: 'powerpoint', topic: 'Marketing', desc: 'Trình bày chân dung khách hàng, kênh truyền thông & KPI.', badge: 'Phổ biến', sections: ['Mục tiêu & đối tượng', 'Kênh triển khai', 'KPI & ngân sách'] },
  { id: 'p_portfolio', title: 'Portfolio cá nhân', app: 'powerpoint', topic: 'Nhân sự', desc: 'Giới thiệu bản thân, dự án nổi bật và thông tin liên hệ.', sections: ['Giới thiệu bản thân', 'Dự án tiêu biểu', 'Thông tin liên hệ'] },
  { id: 'p_quarterly', title: 'Báo cáo quý / năm', app: 'powerpoint', topic: 'Tài chính', desc: 'Tổng kết doanh thu, thành tựu nổi bật và mục tiêu quý tới.', badge: 'Hot', sections: ['Tổng quan chỉ số', 'So sánh tăng trưởng', 'Kế hoạch quý tới'] },
  { id: 'p_launch', title: 'Ra mắt sản phẩm mới', app: 'powerpoint', topic: 'Marketing', desc: 'Giới thiệu tính năng nổi bật, bảng giá và lịch mở bán.', badge: 'Mới', sections: ['Điểm nhấn sản phẩm', 'Bảng giá & gói', 'Lịch mở bán & ưu đãi'] },
  { id: 'p_training', title: 'Slide đào tạo nội bộ', app: 'powerpoint', topic: 'Học tập', desc: 'Mẫu bài huấn luyện nhân sự mới, quy trình và câu hỏi Q&A.', sections: ['Mục tiêu khóa học', 'Quy trình từng bước', 'Tóm tắt & Q&A'] },
  { id: 'p_company', title: 'Hồ sơ năng lực công ty', app: 'powerpoint', topic: 'Kinh doanh', desc: 'Company Profile chuyên nghiệp giới thiệu tầm nhìn & đối tác.', badge: 'Phổ biến', sections: ['Tầm nhìn & sứ mệnh', 'Sản phẩm & dịch vụ', 'Khách hàng tiêu biểu'] },
  { id: 'p_project', title: 'Tổng kết dự án', app: 'powerpoint', topic: 'Kinh doanh', desc: 'Báo cáo kết quả đạt được, bài học kinh nghiệm & bàn giao.', sections: ['Phạm vi & kết quả', 'Bài học kinh nghiệm', 'Bàn giao & hỗ trợ'] },
  { id: 'p_lecture', title: 'Thuyết trình môn học', app: 'powerpoint', topic: 'Học tập', desc: 'Bố cục rõ ràng cho bài thuyết trình nhóm / bảo vệ.', sections: ['Đặt vấn đề', 'Nội dung nghiên cứu', 'Kết luận & Q&A'] },
  { id: 'p_sales', title: 'Đề xuất bán hàng (Sales)', app: 'powerpoint', topic: 'Kinh doanh', desc: 'Slide thuyết phục khách hàng B2B kèm case study & báo giá.', sections: ['Thách thức khách hàng', 'Case study thực tế', 'Báo giá & ưu đãi'] },
  { id: 'p_event', title: 'Kế hoạch sự kiện', app: 'powerpoint', topic: 'Marketing', desc: 'Timeline chương trình, ngân sách tài trợ và danh sách diễn giả.', sections: ['Tổng quan sự kiện', 'Timeline chương trình', 'Ngân sách & tài trợ'] },
];

export const TEMPLATE_TOPICS = ['Tất cả', 'Cơ bản', 'Kinh doanh', 'Tài chính', 'Nhân sự', 'Pháp lý', 'Marketing', 'Học tập'];

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildWordTemplateHtml(templateId: string): string {
  if (templateId === 'w_blank') {
    return '<p>Bắt đầu nhập nội dung tài liệu tại đây...</p>';
  }
  const raw = buildWordTemplateDocJson(templateId);
  if (!raw) return '<p>Bắt đầu nhập nội dung tài liệu tại đây...</p>';

  try {
    const parsed = JSON.parse(raw) as {
      paras?: Array<{
        runs?: Array<{ text?: string; fmt?: { bold?: boolean; italic?: boolean; fontSize?: number; color?: string } }>;
        fmt?: { style?: string; styleId?: string };
      }>;
    };
    const blocks = (parsed.paras || []).map((p) => {
      const pStyle = p.fmt?.style || p.fmt?.styleId || '';
      const styleTag = pStyle === 'Heading1' ? 'h1' : pStyle === 'Heading2' ? 'h2' : 'p';
      const inner = (p.runs || [])
        .map((r) => {
          const text = escapeHtml(r.text || '').replace(/\n/g, '<br/>');
          const css: string[] = [];
          if (r.fmt?.color) css.push(`color:${r.fmt.color}`);
          if (r.fmt?.fontSize) css.push(`font-size:${r.fmt.fontSize}px`);
          let out = css.length ? `<span style="${css.join(';')}">${text}</span>` : text;
          if (r.fmt?.bold) out = `<strong>${out}</strong>`;
          if (r.fmt?.italic) out = `<em>${out}</em>`;
          return out;
        })
        .join('');
      return `<${styleTag}>${inner}</${styleTag}>`;
    });
    return blocks.join('\n') || '<p></p>';
  } catch {
    return '<p>Bắt đầu nhập nội dung tài liệu tại đây...</p>';
  }
}

export function buildExcelTemplateSheets(templateId: string): ExcelSheetData[] {
  const MIN_ROWS = 20;
  const MIN_COLS = 8;

  const padRows = (rawRows: (string | number)[][]): string[][] => {
    const rowCount = Math.max(MIN_ROWS, rawRows.length + 5);
    const colCount = Math.max(MIN_COLS, ...rawRows.map((r) => r.length), 6);
    const out: string[][] = [];
    for (let r = 0; r < rowCount; r++) {
      const src = rawRows[r] || [];
      const row: string[] = [];
      for (let c = 0; c < colCount; c++) {
        const val = src[c];
        row.push(val === undefined || val === null ? '' : String(val));
      }
      out.push(row);
    }
    return out;
  };

  const tpl = EXCEL_TEMPLATES[templateId];
  if (!tpl) {
    return [{ name: 'Sheet1', rows: padRows([]) }];
  }
  return [{ name: tpl.sheetName, rows: padRows(tpl.rows) }];
}

const SLIDE_PALETTES = [
  { bg: '#0f172a', accent: '#3b82f6' },
  { bg: '#1e1b4b', accent: '#8b5cf6' },
  { bg: '#064e3b', accent: '#10b981' },
  { bg: '#431407', accent: '#f97316' },
  { bg: '#172554', accent: '#38bdf8' },
  { bg: '#1f2937', accent: '#f59e0b' },
];

const PPT_DECK_DEFINITIONS: Record<string, Array<{ title: string; body: string }>> = {
  p_blank: [{ title: 'Tiêu đề bài thuyết trình', body: 'Nhấn để chỉnh sửa phụ đề hoặc nội dung slide' }],
  p_pitch: [
    { title: 'Tên Startup', body: 'Giải pháp đột phá cho vấn đề thực tế' },
    { title: 'Vấn đề', body: '• Nỗi đau chính của khách hàng\n• Chi phí hoặc bất tiện hiện tại' },
    { title: 'Giải pháp', body: '• Sản phẩm của chúng tôi\n• Lợi thế cạnh tranh khác biệt' },
    { title: 'Thị trường & Mô hình kinh doanh', body: '• Quy mô thị trường (TAM/SAM/SOM)\n• Cách tạo doanh thu' },
    { title: 'Kêu gọi hợp tác / Gọi vốn', body: '• Nhu cầu vốn & lộ trình sử dụng\n• Liên hệ đội ngũ sáng lập' },
  ],
  p_marketing: [
    { title: 'Kế hoạch Chiến dịch Marketing', body: 'Mục tiêu, Kênh truyền thông & KPI' },
    { title: 'Mục tiêu & Đối tượng', body: '• Chân dung khách hàng mục tiêu\n• Mục tiêu nhận diện & chuyển đổi' },
    { title: 'Kênh triển khai', body: '• Mạng xã hội & Nội dung\n• Quảng cáo trả phí & PR' },
    { title: 'KPI & Ngân sách', body: '• Chỉ số đo lường hiệu quả\n• Phân bổ ngân sách theo giai đoạn' },
  ],
  p_portfolio: [
    { title: 'Hồ sơ Năng lực & Dự án', body: 'Họ và tên • Vị trí chuyên môn' },
    { title: 'Giới thiệu bản thân', body: '• Kinh nghiệm cốt lõi\n• Thế mạnh chuyên môn' },
    { title: 'Dự án nổi bật', body: '• Tên dự án & vai trò\n• Kết quả đạt được' },
    { title: 'Liên hệ', body: '• Email / Điện thoại\n• LinkedIn / GitHub' },
  ],
  p_quarterly: [
    { title: 'Báo cáo Kết quả Quý 4 / 2026', body: 'Tổng kết doanh thu, thành tựu & mục tiêu mới' },
    { title: 'Tổng quan chỉ số chính', body: '• Doanh thu tăng trưởng: +24% YoY\n• Khách hàng mới: +1.250\n• Tỷ lệ hài lòng: 96%' },
    { title: 'So sánh tăng trưởng', body: '• Quý 1 → Quý 2 → Quý 3 → Quý 4\n• Các dòng sản phẩm dẫn đầu doanh số' },
    { title: 'Mục tiêu & Kế hoạch quý tới', body: '• Mở rộng thị trường trọng điểm\n• Tối ưu chi phí vận hành' },
  ],
  p_launch: [
    { title: 'Ra mắt Sản phẩm Mới 2026', body: 'Trải nghiệm đột phá dành cho khách hàng' },
    { title: 'Điểm nhấn sản phẩm', body: '• Tính năng cốt lõi 1\n• Tính năng cốt lõi 2\n• Lợi ích vượt trội so với giải pháp cũ' },
    { title: 'Bảng giá & Gói dịch vụ', body: '• Gói Cơ bản • Gói Tiêu chuẩn • Gói Doanh nghiệp' },
    { title: 'Lịch mở bán & Ưu đãi', body: '• Early Bird dành cho 100 khách hàng đầu tiên' },
  ],
  p_training: [
    { title: 'Chương trình Đào tạo Nội bộ', body: 'Hướng dẫn quy trình & kỹ năng nghiệp vụ' },
    { title: 'Mục tiêu khóa học', body: '• Nắm vững quy trình làm việc chuẩn\n• Áp dụng thực tế ngay sau buổi học' },
    { title: 'Nội dung từng bước', body: '• Bước 1: Chuẩn bị\n• Bước 2: Thực hiện\n• Bước 3: Kiểm tra & báo cáo' },
    { title: 'Tóm tắt & Q&A', body: '• Ghi chú điểm quan trọng\n• Giải đáp thắc mắc' },
  ],
  p_company: [
    { title: 'HỒ SƠ NĂNG LỰC CÔNG TY', body: 'Tầm nhìn • Sứ mệnh • Giải pháp' },
    { title: 'Giới thiệu chung', body: '• Lịch sử hình thành & phát triển\n• Đội ngũ lãnh đạo & nhân sự chủ chốt' },
    { title: 'Sản phẩm & Dịch vụ cốt lõi', body: '• Giải pháp công nghệ\n• Tư vấn & triển khai trọn gói' },
    { title: 'Khách hàng & Đối tác tiêu biểu', body: '• Liên hệ hợp tác: email@company.vn' },
  ],
  p_project: [
    { title: 'Tổng kết Dự án [Tên dự án]', body: 'Báo cáo nghiệm thu & bàn giao' },
    { title: 'Phạm vi & Kết quả đạt được', body: '• Hoàn thành 100% đầu việc trọng tâm\n• Đúng tiến độ và ngân sách duyệt' },
    { title: 'Bài học kinh nghiệm', body: '• Điểm làm tốt cần duy trì\n• Điểm cần cải thiện cho dự án sau' },
    { title: 'Bàn giao & Hỗ trợ', body: '• Đầu mối vận hành & lịch bảo trì' },
  ],
  p_lecture: [
    { title: 'Tên Đề tài Thuyết trình', body: 'Nhóm thực hiện • Lớp • Giảng viên hướng dẫn' },
    { title: '1. Mở đầu & Đặt vấn đề', body: '• Lý do chọn đề tài\n• Mục tiêu tìm hiểu' },
    { title: '2. Nội dung nghiên cứu', body: '• Luận điểm chính\n• Ví dụ & số liệu minh họa' },
    { title: '3. Kết luận & Câu hỏi thảo luận', body: '• Cảm ơn thầy cô và các bạn đã lắng nghe!' },
  ],
  p_sales: [
    { title: 'Giải pháp Tăng trưởng Doanh nghiệp', body: 'Đề xuất hợp tác dành riêng cho [Khách hàng]' },
    { title: 'Thách thức hiện tại', body: '• Tốn thời gian thao tác thủ công\n• Chi phí vận hành chưa tối ưu' },
    { title: 'Case Study thực tế', body: '• Tiết kiệm 40% thời gian sau 30 ngày triển khai' },
    { title: 'Báo giá & Ưu đãi đặc biệt', body: '• Chiết khấu 15% khi ký kết trong tháng' },
  ],
  p_event: [
    { title: 'Kế hoạch Tổ chức Sự kiện', body: 'Concept • Timeline • Ngân sách' },
    { title: 'Tổng quan sự kiện', body: '• Thời gian, địa điểm & quy mô khách mời\n• Mục tiêu truyền thông' },
    { title: 'Timeline chương trình', body: '• 08:30 Đón khách\n• 09:00 Khai mạc\n• 10:00 Tọa đàm & giao lưu' },
    { title: 'Ngân sách & Nhà tài trợ', body: '• Cơ cấu tài trợ & quyền lợi thương hiệu' },
  ],
};

export function buildPptTemplateSlides(templateId: string): SlideItem[] {
  const defs = PPT_DECK_DEFINITIONS[templateId] || PPT_DECK_DEFINITIONS.p_blank;
  const paletteIdx = Math.max(0, TEMPLATES_CATALOG.findIndex((t) => t.id === templateId)) % SLIDE_PALETTES.length;
  const pal = SLIDE_PALETTES[paletteIdx];
  return defs.map((d, i) => ({
    id: `slide_${templateId}_${i + 1}`,
    title: d.title,
    body: d.body,
    bgColor: i === 0 ? pal.bg : '#0f172a',
    accentColor: pal.accent,
  }));
}
