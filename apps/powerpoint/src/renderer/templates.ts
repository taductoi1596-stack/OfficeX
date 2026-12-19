import { Presentation } from '@officex/presentation-core';

const makePres = (title: string, slides: Array<{ heading: string; body: string }>) => {
  const p = new Presentation(title);
  slides.forEach((sl, idx) => {
    const s = p.addSlide(idx === 0 ? 'title' : 'titleAndContent');
    if (s.shapes[0]) s.shapes[0].content = sl.heading;
    if (s.shapes[1]) s.shapes[1].content = sl.body;
  });
  return p;
};

export const PPT_TEMPLATES: Record<string, () => Presentation> = {
  p_pitch: () => makePres('Startup Pitch Deck', [
    { heading: 'Tên Startup', body: 'Giải pháp đột phá cho vấn đề thực tế' },
    { heading: 'Vấn đề', body: '• Nỗi đau chính của khách hàng\n• Chi phí hoặc bất tiện hiện tại' },
    { heading: 'Giải pháp', body: '• Sản phẩm của chúng tôi\n• Lợi thế cạnh tranh khác biệt' },
    { heading: 'Thị trường & Mô hình kinh doanh', body: '• Quy mô thị trường (TAM/SAM/SOM)\n• Cách tạo doanh thu' },
    { heading: 'Kêu gọi hợp tác / Gọi vốn', body: '• Nhu cầu vốn & lộ trình sử dụng\n• Liên hệ đội ngũ sáng lập' },
  ]),
  p_marketing: () => makePres('Chiến dịch Marketing', [
    { heading: 'Kế hoạch Chiến dịch Marketing', body: 'Mục tiêu, Kênh truyền thông & KPI' },
    { heading: 'Mục tiêu & Đối tượng', body: '• Chân dung khách hàng mục tiêu\n• Mục tiêu nhận diện & chuyển đổi' },
    { heading: 'Kênh triển khai', body: '• Mạng xã hội & Nội dung\n• Quảng cáo trả phí & PR' },
    { heading: 'KPI & Ngân sách', body: '• Chỉ số đo lường hiệu quả\n• Phân bổ ngân sách theo giai đoạn' },
  ]),
  p_portfolio: () => makePres('Portfolio Cá nhân', [
    { heading: 'Hồ sơ Năng lực & Dự án', body: 'Họ và tên • Vị trí chuyên môn' },
    { heading: 'Giới thiệu bản thân', body: '• Kinh nghiệm cốt lõi\n• Thế mạnh chuyên môn' },
    { heading: 'Dự án nổi bật', body: '• Tên dự án & vai trò\n• Kết quả đạt được' },
    { heading: 'Liên hệ', body: '• Email / Điện thoại\n• LinkedIn / GitHub' },
  ]),
  p_quarterly: () => makePres('Báo cáo quý / năm', [
    { heading: 'Báo cáo Kết quả Quý 4 / 2026', body: 'Tổng kết doanh thu, thành tựu & mục tiêu mới' },
    { heading: 'Tổng quan chỉ số chính', body: '• Doanh thu tăng trưởng: +24% YoY\n• Khách hàng mới: +1.250\n• Tỷ lệ hài lòng: 96%' },
    { heading: 'So sánh tăng trưởng', body: '• Quý 1 → Quý 2 → Quý 3 → Quý 4\n• Các dòng sản phẩm dẫn đầu doanh số' },
    { heading: 'Mục tiêu & Kế hoạch quý tới', body: '• Mở rộng thị trường trọng điểm\n• Tối ưu chi phí vận hành' },
  ]),
  p_launch: () => makePres('Ra mắt sản phẩm mới', [
    { heading: 'Ra mắt Sản phẩm Mới 2026', body: 'Trải nghiệm đột phá dành cho khách hàng' },
    { heading: 'Điểm nhấn sản phẩm', body: '• Tính năng cốt lõi 1\n• Tính năng cốt lõi 2\n• Lợi ích vượt trội so với giải pháp cũ' },
    { heading: 'Bảng giá & Gói dịch vụ', body: '• Gói Cơ bản • Gói Tiêu chuẩn • Gói Doanh nghiệp' },
    { heading: 'Lịch mở bán & Ưu đãi', body: '• Early Bird dành cho 100 khách hàng đầu tiên' },
  ]),
  p_training: () => makePres('Slide đào tạo nội bộ', [
    { heading: 'Chương trình Đào tạo Nội bộ', body: 'Hướng dẫn quy trình & kỹ năng nghiệp vụ' },
    { heading: 'Mục tiêu khóa học', body: '• Nắm vững quy trình làm việc chuẩn\n• Áp dụng thực tế ngay sau buổi học' },
    { heading: 'Nội dung từng bước', body: '• Bước 1: Chuẩn bị\n• Bước 2: Thực hiện\n• Bước 3: Kiểm tra & báo cáo' },
    { heading: 'Tóm tắt & Q&A', body: '• Ghi chú điểm quan trọng\n• Giải đáp thắc mắc' },
  ]),
  p_company: () => makePres('Hồ sơ năng lực công ty', [
    { heading: 'HỒ SƠ NĂNG LỰC CÔNG TY', body: 'Tầm nhìn • Sứ mệnh • Giải pháp' },
    { heading: 'Giới thiệu chung', body: '• Lịch sử hình thành & phát triển\n• Đội ngũ lãnh đạo & nhân sự chủ chốt' },
    { heading: 'Sản phẩm & Dịch vụ cốt lõi', body: '• Giải pháp công nghệ\n• Tư vấn & triển khai trọn gói' },
    { heading: 'Khách hàng & Đối tác tiêu biểu', body: '• Liên hệ hợp tác: email@company.vn' },
  ]),
  p_project: () => makePres('Tổng kết dự án', [
    { heading: 'Tổng kết Dự án [Tên dự án]', body: 'Báo cáo nghiệm thu & bàn giao' },
    { heading: 'Phạm vi & Kết quả đạt được', body: '• Hoàn thành 100% đầu việc trọng tâm\n• Đúng tiến độ và ngân sách duyệt' },
    { heading: 'Bài học kinh nghiệm', body: '• Điểm làm tốt cần duy trì\n• Điểm cần cải thiện cho dự án sau' },
    { heading: 'Bàn giao & Hỗ trợ', body: '• Đầu mối vận hành & lịch bảo trì' },
  ]),
  p_lecture: () => makePres('Thuyết trình môn học', [
    { heading: 'Tên Đề tài Thuyết trình', body: 'Nhóm thực hiện • Lớp • Giảng viên hướng dẫn' },
    { heading: '1. Mở đầu & Đặt vấn đề', body: '• Lý do chọn đề tài\n• Mục tiêu tìm hiểu' },
    { heading: '2. Nội dung nghiên cứu', body: '• Luận điểm chính\n• Ví dụ & số liệu minh họa' },
    { heading: '3. Kết luận & Câu hỏi thảo luận', body: '• Cảm ơn thầy cô và các bạn đã lắng nghe!' },
  ]),
  p_sales: () => makePres('Đề xuất bán hàng (Sales)', [
    { heading: 'Giải pháp Tăng trưởng Doanh nghiệp', body: 'Đề xuất hợp tác dành riêng cho [Khách hàng]' },
    { heading: 'Thách thức hiện tại', body: '• Tốn thời gian thao tác thủ công\n• Chi phí vận hành chưa tối ưu' },
    { heading: 'Case Study thực tế', body: '• Tiết kiệm 40% thời gian sau 30 ngày triển khai' },
    { heading: 'Báo giá & Ưu đãi đặc biệt', body: '• Chiết khấu 15% khi ký kết trong tháng' },
  ]),
  p_event: () => makePres('Kế hoạch sự kiện', [
    { heading: 'Kế hoạch Tổ chức Sự kiện', body: 'Concept • Timeline • Ngân sách' },
    { heading: 'Tổng quan sự kiện', body: '• Thời gian, địa điểm & quy mô khách mời\n• Mục tiêu truyền thông' },
    { heading: 'Timeline chương trình', body: '• 08:30 Đón khách\n• 09:00 Khai mạc\n• 10:00 Tọa đàm & giao lưu' },
    { heading: 'Ngân sách & Nhà tài trợ', body: '• Cơ cấu tài trợ & quyền lợi thương hiệu' },
  ]),
};
