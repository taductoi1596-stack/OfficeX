export interface ExcelTemplateData {
  sheetName: string;
  rows: (string | number)[][];
}

export const EXCEL_TEMPLATES: Record<string, ExcelTemplateData> = {
  e_finance: {
    sheetName: 'BaoCaoTaiChinh',
    rows: [
      ['Hạng mục', 'Tháng 1', 'Tháng 2', 'Tháng 3', 'Tổng cộng'],
      ['Doanh thu bán hàng', 120000000, 145000000, 160000000, '=SUM(B2:D2)'],
      ['Doanh thu dịch vụ', 35000000, 40000000, 50000000, '=SUM(B3:D3)'],
      ['Giá vốn hàng bán', 60000000, 72000000, 78000000, '=SUM(B4:D4)'],
      ['Chi phí vận hành', 28000000, 30000000, 32000000, '=SUM(B5:D5)'],
      ['Lợi nhuận ròng', '=B2+B3-B4-B5', '=C2+C3-C4-C5', '=D2+D3-D4-D5', '=SUM(B6:D6)'],
    ],
  },
  e_budget: {
    sheetName: 'NganSach',
    rows: [
      ['Khoản mục', 'Ngân sách dự kiến', 'Chi thực tế', 'Chênh lệch'],
      ['Nhân sự', 50000000, 48000000, '=B2-C2'],
      ['Marketing', 20000000, 22500000, '=B3-C3'],
      ['Văn phòng & Hạ tầng', 15000000, 14200000, '=B4-C4'],
      ['Dự phòng', 10000000, 3000000, '=B5-C5'],
      ['Tổng cộng', '=SUM(B2:B5)', '=SUM(C2:C5)', '=SUM(D2:D5)'],
    ],
  },
  e_inventory: {
    sheetName: 'KhoHang',
    rows: [
      ['Mã SP', 'Tên sản phẩm', 'Nhóm', 'Số lượng', 'Đơn giá', 'Giá trị tồn'],
      ['SP001', 'Bàn làm việc gỗ', 'Nội thất', 24, 1500000, '=D2*E2'],
      ['SP002', 'Ghế xoay văn phòng', 'Nội thất', 35, 1200000, '=D3*E3'],
      ['SP003', 'Màn hình 27 inch', 'Thiết bị', 12, 4800000, '=D4*E4'],
      ['SP004', 'Bàn phím cơ', 'Phụ kiện', 40, 850000, '=D5*E5'],
      ['Tổng', '', '', '=SUM(D2:D5)', '', '=SUM(F2:F5)'],
    ],
  },
  e_payroll: {
    sheetName: 'BangLuong',
    rows: [
      ['Mã NV', 'Họ và tên', 'Lương cơ bản', 'Ngày công', 'Phụ cấp', 'Khấu trừ', 'Thực lĩnh'],
      ['NV01', 'Nguyễn Văn A', 15000000, 26, 1500000, 1200000, '=ROUND(C2/26*D2,0)+E2-F2'],
      ['NV02', 'Trần Thị B', 18000000, 25, 2000000, 1500000, '=ROUND(C3/26*D3,0)+E3-F3'],
      ['NV03', 'Lê Minh C', 12000000, 26, 1000000, 900000, '=ROUND(C4/26*D4,0)+E4-F4'],
      ['Tổng cộng', '', '=SUM(C2:C4)', '', '=SUM(E2:E4)', '=SUM(F2:F4)', '=SUM(G2:G4)'],
    ],
  },
  e_attendance: {
    sheetName: 'ChamCong',
    rows: [
      ['Mã NV', 'Họ tên', 'Đi làm', 'Nghỉ phép', 'Không phép', 'Tăng ca (giờ)', 'Tổng ngày tính công'],
      ['NV01', 'Nguyễn Văn A', 24, 1, 0, 6, '=C2+D2'],
      ['NV02', 'Trần Thị B', 25, 0, 0, 4, '=C3+D3'],
      ['NV03', 'Lê Minh C', 22, 2, 1, 2, '=C4+D4'],
      ['Tổng', '', '=SUM(C2:C4)', '=SUM(D2:D4)', '=SUM(E2:E4)', '=SUM(F2:F4)', '=SUM(G2:G4)'],
    ],
  },
  e_invoice: {
    sheetName: 'HoaDon',
    rows: [
      ['STT', 'Tên hàng hóa / Dịch vụ', 'SL', 'Đơn giá', 'Thành tiền'],
      [1, 'Thiết kế giao diện ứng dụng', 1, 12000000, '=C2*D2'],
      [2, 'Triển khai & cấu hình hệ thống', 1, 8000000, '=C3*D3'],
      [3, 'Đào tạo hướng dẫn sử dụng', 2, 1500000, '=C4*D4'],
      ['', 'Tạm tính', '', '', '=SUM(E2:E4)'],
      ['', 'Thuế VAT (10%)', '', '', '=E5*0.1'],
      ['', 'TỔNG THANH TOÁN', '', '', '=E5+E6'],
    ],
  },
  e_crm: {
    sheetName: 'CRM',
    rows: [
      ['Khách hàng', 'Nguồn Lead', 'Người phụ trách', 'Trạng thái', 'Giá trị dự kiến'],
      ['Công ty ABC', 'Facebook Ads', 'Minh Anh', 'Đang báo giá', 45000000],
      ['Công ty XYZ', 'Giới thiệu', 'Đức Tới', 'Đã chốt', 120000000],
      ['Cửa hàng An Phát', 'Website', 'Minh Anh', 'Tiềm năng', 28000000],
      ['Tổng giá trị phễu', '', '', '', '=SUM(E2:E4)'],
    ],
  },
  e_kpi: {
    sheetName: 'KPI_Ads',
    rows: [
      ['Kênh quảng cáo', 'Ngân sách', 'Hiển thị', 'Click', 'Chuyển đổi', 'Doanh thu', 'ROAS'],
      ['Google Search', 15000000, 120000, 4800, 180, 72000000, '=ROUND(F2/B2,2)'],
      ['Facebook Ads', 18000000, 260000, 6200, 160, 56000000, '=ROUND(F3/B3,2)'],
      ['TikTok Ads', 10000000, 310000, 5100, 95, 33000000, '=ROUND(F4/B4,2)'],
      ['Tổng cộng', '=SUM(B2:B4)', '=SUM(C2:C4)', '=SUM(D2:D4)', '=SUM(E2:E4)', '=SUM(F2:F4)', '=ROUND(F5/B5,2)'],
    ],
  },
  e_gantt: {
    sheetName: 'TienDoDuAn',
    rows: [
      ['Hạng mục', 'Phụ trách', 'Bắt đầu', 'Kết thúc', '% Hoàn thành', 'Trạng thái'],
      ['Phân tích yêu cầu', 'Nhóm BA', '01/12/2026', '05/12/2026', 100, 'Hoàn thành'],
      ['Thiết kế UI/UX', 'Designer', '06/12/2026', '12/12/2026', 85, 'Đang chạy'],
      ['Lập trình Backend & App', 'Dev Team', '10/12/2026', '25/12/2026', 50, 'Đang chạy'],
      ['Kiểm thử & Go-live', 'QA Team', '26/12/2026', '30/12/2026', 0, 'Chưa bắt đầu'],
      ['Trung bình tiến độ', '', '', '', '=ROUND(AVERAGE(E2:E5),1)', ''],
    ],
  },
  e_expense: {
    sheetName: 'ChiTieuCaNhan',
    rows: [
      ['Danh mục', 'Dự kiến tháng', 'Thực chi', 'Còn lại'],
      ['Ăn uống', 5000000, 4650000, '=B2-C2'],
      ['Nhà ở & Điện nước', 6000000, 5800000, '=B3-C3'],
      ['Đi lại', 1500000, 1200000, '=B4-C4'],
      ['Giải trí & Học tập', 2000000, 1750000, '=B5-C5'],
      ['Tổng cộng', '=SUM(B2:B5)', '=SUM(C2:C5)', '=SUM(D2:D5)'],
    ],
  },
  e_gradebook: {
    sheetName: 'BangDiem',
    rows: [
      ['Mã SV', 'Họ tên', 'Kiểm tra (20%)', 'Giữa kỳ (30%)', 'Cuối kỳ (50%)', 'Điểm TB'],
      ['SV01', 'Phạm Gia Huy', 8.5, 8.0, 9.0, '=ROUND(C2*0.2+D2*0.3+E2*0.5,2)'],
      ['SV02', 'Nguyễn Minh Thư', 9.0, 8.5, 9.5, '=ROUND(C3*0.2+D3*0.3+E3*0.5,2)'],
      ['SV03', 'Trần Quốc Bảo', 7.0, 7.5, 8.0, '=ROUND(C4*0.2+D4*0.3+E4*0.5,2)'],
      ['Trung bình lớp', '', '=ROUND(AVERAGE(C2:C4),2)', '=ROUND(AVERAGE(D2:D4),2)', '=ROUND(AVERAGE(E2:E4),2)', '=ROUND(AVERAGE(F2:F4),2)'],
    ],
  },
};
