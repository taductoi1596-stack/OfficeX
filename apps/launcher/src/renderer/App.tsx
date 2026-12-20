import React, { useState, useEffect, useRef } from 'react';
import { Button, Card } from '@officex/ui';
import { 
  IconWord, IconExcel, IconPowerpoint, IconSettings, IconFileText, 
  IconPlus, IconFolderOpen, IconBot, IconLauncher, IconTalosAI 
} from '@officex/icons';
import { 
  Search, Sparkles, Clock, Folder, HardDrive, FileSpreadsheet, 
  Presentation, FileText, ArrowRight, Upload, Star, ChevronRight,
  ExternalLink, Layers, Download, CheckCircle2, Trash2, Monitor,
  Package, ShieldCheck, AppWindow, RefreshCw, FolderDown, Laptop,
  User, Lock, Mail, Key, LogOut, Crown, Timer, AlertTriangle,
  Calendar, Zap, CreditCard, ShieldAlert, Check, X,
  UserCheck, UserX, UserMinus, Users, PlusCircle, Ban,
  Award, Printer, Copy, FileCheck, QrCode, Globe, Save, Cpu, ChevronLeft
} from 'lucide-react';
import '@officex/theme/dist/index.css';

const getIPC = () => (window as any).ipc || (window as any).electronAPI;

const launchApp = async (
  appId: string,
  filePath?: string,
  template?: string,
  onBlocked?: (reason: 'auth' | 'purchase') => void,
) => {
  const ipc = getIPC();
  if (ipc) {
    const payload = (filePath || template) ? { appId, ...(filePath ? { filePath } : {}), ...(template ? { template } : {}) } : appId;
    try {
      const res = typeof ipc.launchApp === 'function'
        ? await ipc.launchApp(payload)
        : await ipc.invoke('launch-app', payload);
      if (res && res.success === false) {
        if (res.requirePurchase) {
          onBlocked?.('purchase');
          window.dispatchEvent(new CustomEvent('talos:require-purchase'));
        } else if (res.requireAuth) {
          onBlocked?.('auth');
          window.dispatchEvent(new CustomEvent('talos:require-auth'));
        }
      }
    } catch (err) {
      console.warn(`Launch ${appId} error:`, err);
    }
  } else {
    console.warn(`Cannot launch ${appId}, IPC not available.`);
  }
};

const openSettings = () => {
  const ipc = getIPC();
  if (ipc) {
    if (typeof ipc.openSettings === 'function') {
      ipc.openSettings();
    } else {
      ipc.invoke('open-settings');
    }
  } else {
    console.warn('Cannot open settings, IPC not available.');
  }
};

type NavTab = 'home' | 'apps' | 'new' | 'open';

// ─── Templates Definition (36 Templates — Paginated Gallery) ──────────────────
interface TemplateItem {
  id: string;
  title: string;
  app: 'word' | 'excel' | 'powerpoint';
  category: string;
  topic: string;
  desc: string;
  badge?: string;
  sections: string[];
  color: string;
  icon: any;
}

const TEMPLATE_TOPICS = ['Tất cả', 'Cơ bản', 'Kinh doanh', 'Tài chính', 'Nhân sự', 'Marketing', 'Học tập', 'Pháp lý'] as const;

const TEMPLATES: TemplateItem[] = [
  // Word Templates (12)
  { id: 'w_blank', title: 'Tài liệu trống', app: 'word', category: 'word', topic: 'Cơ bản', desc: 'Bắt đầu với một trang tài liệu trắng chuẩn khổ A4.', sections: ['Trang trắng A4', 'Lề chuẩn 2.54cm'], color: 'bg-blue-500/20 text-blue-400 border-blue-500/30', icon: IconWord },
  { id: 'w_report', title: 'Báo cáo dự án', app: 'word', category: 'word', topic: 'Kinh doanh', desc: 'Cấu trúc mục lục, tóm tắt điều hành, tiến độ & bảng đề xuất.', badge: 'Phổ biến', sections: ['Tóm tắt tổng quan', 'Tiến độ hạng mục', 'Rủi ro & đề xuất'], color: 'bg-blue-500/20 text-blue-400 border-blue-500/30', icon: IconWord },
  { id: 'w_resume', title: 'Sơ yếu lý lịch (CV)', app: 'word', category: 'word', topic: 'Nhân sự', desc: 'Bố cục hiện đại, rõ ràng giúp nổi bật kinh nghiệm & kỹ năng.', badge: 'Mới', sections: ['Thông tin liên hệ', 'Kinh nghiệm làm việc', 'Học vấn & Kỹ năng'], color: 'bg-blue-500/20 text-blue-400 border-blue-500/30', icon: IconWord },
  { id: 'w_proposal', title: 'Đề xuất kinh doanh', app: 'word', category: 'word', topic: 'Kinh doanh', desc: 'Trình bày giải pháp, dự toán ngân sách và lộ trình triển khai.', sections: ['Bối cảnh & vấn đề', 'Giải pháp đề xuất', 'Dự toán & lộ trình'], color: 'bg-blue-500/20 text-blue-400 border-blue-500/30', icon: IconWord },
  { id: 'w_contract', title: 'Hợp đồng dịch vụ', app: 'word', category: 'word', topic: 'Pháp lý', desc: 'Mẫu hợp đồng song phương với điều khoản thanh toán & bảo mật.', badge: 'Hot', sections: ['Thông tin Bên A / Bên B', 'Phạm vi & Giá trị', 'Điều khoản chung'], color: 'bg-blue-500/20 text-blue-400 border-blue-500/30', icon: IconWord },
  { id: 'w_minutes', title: 'Biên bản cuộc họp', app: 'word', category: 'word', topic: 'Kinh doanh', desc: 'Ghi nhận nội dung thảo luận, kết luận & danh sách đầu việc.', sections: ['Thời gian & thành phần', 'Nội dung chính', 'Action items & deadline'], color: 'bg-blue-500/20 text-blue-400 border-blue-500/30', icon: IconWord },
  { id: 'w_offer', title: 'Thư mời nhận việc', app: 'word', category: 'word', topic: 'Nhân sự', desc: 'Thư Offer chuyên nghiệp kèm mức lương, phúc lợi và ngày bắt đầu.', sections: ['Chức danh & phòng ban', 'Chế độ lương thưởng', 'Phúc lợi đi kèm'], color: 'bg-blue-500/20 text-blue-400 border-blue-500/30', icon: IconWord },
  { id: 'w_nda', title: 'Thỏa thuận bảo mật (NDA)', app: 'word', category: 'word', topic: 'Pháp lý', desc: 'Cam kết bảo mật thông tin kinh doanh và dữ liệu dự án.', sections: ['Định nghĩa thông tin mật', 'Nghĩa vụ bảo mật', 'Thời hạn & xử lý vi phạm'], color: 'bg-blue-500/20 text-blue-400 border-blue-500/30', icon: IconWord },
  { id: 'w_cover', title: 'Thư xin việc (Cover Letter)', app: 'word', category: 'word', topic: 'Nhân sự', desc: 'Mẫu thư ứng tuyển súc tích, gây ấn tượng với nhà tuyển dụng.', badge: 'Mới', sections: ['Lời chào & vị trí', 'Thành tích nổi bật', 'Lời kết & liên hệ'], color: 'bg-blue-500/20 text-blue-400 border-blue-500/30', icon: IconWord },
  { id: 'w_lesson', title: 'Giáo án / Bài giảng', app: 'word', category: 'word', topic: 'Học tập', desc: 'Khung bài dạy theo mục tiêu, hoạt động lớp & bài tập về nhà.', sections: ['Mục tiêu bài học', 'Tiến trình dạy học', 'Bài tập & đánh giá'], color: 'bg-blue-500/20 text-blue-400 border-blue-500/30', icon: IconWord },
  { id: 'w_thesis', title: 'Báo cáo khóa luận', app: 'word', category: 'word', topic: 'Học tập', desc: 'Đề cương chuẩn chương mục, tài liệu tham khảo & bảng biểu.', sections: ['Mở đầu & Đặt vấn đề', 'Cơ sở lý thuyết', 'Kết quả & tài liệu TK'], color: 'bg-blue-500/20 text-blue-400 border-blue-500/30', icon: IconWord },
  { id: 'w_press', title: 'Thông cáo báo chí', app: 'word', category: 'word', topic: 'Marketing', desc: 'Mẫu phát hành tin tức sự kiện, ra mắt sản phẩm chuẩn PR.', sections: ['Tiêu đề & Sapo', 'Chi tiết & trích dẫn', 'Liên hệ báo chí'], color: 'bg-blue-500/20 text-blue-400 border-blue-500/30', icon: IconWord },

  // Excel Templates (12)
  { id: 'e_blank', title: 'Sổ làm việc trống', app: 'excel', category: 'excel', topic: 'Cơ bản', desc: 'Bảng tính trắng sẵn sàng nhập dữ liệu và công thức.', sections: ['Trang tính trống Sheet1'], color: 'bg-green-500/20 text-green-400 border-green-500/30', icon: IconExcel },
  { id: 'e_finance', title: 'Báo cáo tài chính', app: 'excel', category: 'excel', topic: 'Tài chính', desc: 'Theo dõi doanh thu, giá vốn, chi phí vận hành & lợi nhuận ròng.', badge: 'Hot', sections: ['Doanh thu 3 tháng', 'Chi phí & giá vốn', 'Công thức SUM / lợi nhuận'], color: 'bg-green-500/20 text-green-400 border-green-500/30', icon: IconExcel },
  { id: 'e_budget', title: 'Quản lý ngân sách', app: 'excel', category: 'excel', topic: 'Tài chính', desc: 'So sánh dự kiến vs thực tế, tự động tính chênh lệch từng khoản.', badge: 'Phổ biến', sections: ['Ngân sách dự kiến', 'Chi thực tế', 'Chênh lệch tự động'], color: 'bg-green-500/20 text-green-400 border-green-500/30', icon: IconExcel },
  { id: 'e_inventory', title: 'Quản lý kho hàng', app: 'excel', category: 'excel', topic: 'Kinh doanh', desc: 'Kiểm kê tồn kho, đơn giá nhập và tự tính tổng giá trị kho.', sections: ['Mã SP & nhóm hàng', 'Số lượng & đơn giá', 'Tổng giá trị tồn'], color: 'bg-green-500/20 text-green-400 border-green-500/30', icon: IconExcel },
  { id: 'e_payroll', title: 'Bảng tính lương tháng', app: 'excel', category: 'excel', topic: 'Nhân sự', desc: 'Lương cơ bản, phụ cấp, ngày công, khấu trừ & thực lĩnh tự động.', badge: 'Mới', sections: ['Danh sách nhân viên', 'Ngày công & phụ cấp', 'Công thức thực lĩnh'], color: 'bg-green-500/20 text-green-400 border-green-500/30', icon: IconExcel },
  { id: 'e_attendance', title: 'Bảng chấm công', app: 'excel', category: 'excel', topic: 'Nhân sự', desc: 'Theo dõi ngày đi làm, nghỉ phép, không phép và tăng ca.', sections: ['Số ngày công & phép', 'Giờ tăng ca', 'Tổng tính công tự động'], color: 'bg-green-500/20 text-green-400 border-green-500/30', icon: IconExcel },
  { id: 'e_invoice', title: 'Hóa đơn bán hàng', app: 'excel', category: 'excel', topic: 'Tài chính', desc: 'Mẫu báo giá & hóa đơn tự tính thành tiền, thuế VAT 10%.', badge: 'Phổ biến', sections: ['Bảng hàng hóa / dịch vụ', 'Tạm tính & VAT 10%', 'Tổng thanh toán'], color: 'bg-green-500/20 text-green-400 border-green-500/30', icon: IconExcel },
  { id: 'e_crm', title: 'Theo dõi khách hàng (CRM)', app: 'excel', category: 'excel', topic: 'Kinh doanh', desc: 'Quản lý phễu bán hàng, nguồn lead, giá trị đơn & trạng thái.', sections: ['Nguồn Lead & phụ trách', 'Trạng thái chăm sóc', 'Tổng giá trị phễu'], color: 'bg-green-500/20 text-green-400 border-green-500/30', icon: IconExcel },
  { id: 'e_kpi', title: 'Theo dõi KPI & Ads', app: 'excel', category: 'excel', topic: 'Marketing', desc: 'Đo lường ngân sách, hiển thị, click, chuyển đổi & ROAS theo kênh.', badge: 'Hot', sections: ['Google / FB / TikTok Ads', 'Chuyển đổi & doanh thu', 'ROAS tự động'], color: 'bg-green-500/20 text-green-400 border-green-500/30', icon: IconExcel },
  { id: 'e_gantt', title: 'Tiến độ dự án (Gantt)', app: 'excel', category: 'excel', topic: 'Kinh doanh', desc: 'Quản lý mốc thời gian, người phụ trách và % hoàn thành.', sections: ['Đầu việc & phụ trách', 'Ngày bắt đầu / kết thúc', 'Trung bình % tiến độ'], color: 'bg-green-500/20 text-green-400 border-green-500/30', icon: IconExcel },
  { id: 'e_expense', title: 'Chi tiêu cá nhân', app: 'excel', category: 'excel', topic: 'Tài chính', desc: 'Sổ thu chi theo danh mục ăn uống, nhà ở, đi lại & tiết kiệm.', sections: ['Dự kiến tháng', 'Thực chi từng mục', 'Số tiền còn lại'], color: 'bg-green-500/20 text-green-400 border-green-500/30', icon: IconExcel },
  { id: 'e_gradebook', title: 'Bảng điểm lớp học', app: 'excel', category: 'excel', topic: 'Học tập', desc: 'Tổng hợp điểm kiểm tra, giữa kỳ, cuối kỳ và tự tính trung bình.', sections: ['Cột điểm hệ số 20/30/50%', 'Điểm trung bình tự động', 'Trung bình lớp'], color: 'bg-green-500/20 text-green-400 border-green-500/30', icon: IconExcel },

  // PowerPoint Templates (12)
  { id: 'p_blank', title: 'Bản trình bày trống', app: 'powerpoint', category: 'powerpoint', topic: 'Cơ bản', desc: 'Bắt đầu với slide tiêu đề trắng tỷ lệ 16:9.', sections: ['1 slide tiêu đề trắng'], color: 'bg-orange-500/20 text-orange-400 border-orange-500/30', icon: IconPowerpoint },
  { id: 'p_pitch', title: 'Startup Pitch Deck', app: 'powerpoint', category: 'powerpoint', topic: 'Kinh doanh', desc: 'Bộ slide gọi vốn nhà đầu tư: Vấn đề, Giải pháp, Thị trường.', badge: 'AI Ready', sections: ['Vấn đề & Giải pháp', 'Thị trường & Mô hình', 'Kêu gọi vốn'], color: 'bg-orange-500/20 text-orange-400 border-orange-500/30', icon: IconPowerpoint },
  { id: 'p_marketing', title: 'Chiến dịch Marketing', app: 'powerpoint', category: 'powerpoint', topic: 'Marketing', desc: 'Trình bày chân dung khách hàng, kênh truyền thông & KPI.', badge: 'Phổ biến', sections: ['Mục tiêu & đối tượng', 'Kênh triển khai', 'KPI & ngân sách'], color: 'bg-orange-500/20 text-orange-400 border-orange-500/30', icon: IconPowerpoint },
  { id: 'p_portfolio', title: 'Portfolio cá nhân', app: 'powerpoint', category: 'powerpoint', topic: 'Nhân sự', desc: 'Giới thiệu bản thân, dự án nổi bật và thông tin liên hệ.', sections: ['Giới thiệu bản thân', 'Dự án tiêu biểu', 'Thông tin liên hệ'], color: 'bg-orange-500/20 text-orange-400 border-orange-500/30', icon: IconPowerpoint },
  { id: 'p_quarterly', title: 'Báo cáo quý / năm', app: 'powerpoint', category: 'powerpoint', topic: 'Tài chính', desc: 'Tổng kết doanh thu, thành tựu nổi bật và mục tiêu quý tới.', badge: 'Hot', sections: ['Tổng quan chỉ số', 'So sánh tăng trưởng', 'Kế hoạch quý tới'], color: 'bg-orange-500/20 text-orange-400 border-orange-500/30', icon: IconPowerpoint },
  { id: 'p_launch', title: 'Ra mắt sản phẩm mới', app: 'powerpoint', category: 'powerpoint', topic: 'Marketing', desc: 'Giới thiệu tính năng nổi bật, bảng giá và lịch mở bán.', badge: 'Mới', sections: ['Điểm nhấn sản phẩm', 'Bảng giá & gói', 'Lịch mở bán & ưu đãi'], color: 'bg-orange-500/20 text-orange-400 border-orange-500/30', icon: IconPowerpoint },
  { id: 'p_training', title: 'Slide đào tạo nội bộ', app: 'powerpoint', category: 'powerpoint', topic: 'Học tập', desc: 'Mẫu bài huấn luyện nhân sự mới, quy trình và câu hỏi Q&A.', sections: ['Mục tiêu khóa học', 'Quy trình từng bước', 'Tóm tắt & Q&A'], color: 'bg-orange-500/20 text-orange-400 border-orange-500/30', icon: IconPowerpoint },
  { id: 'p_company', title: 'Hồ sơ năng lực công ty', app: 'powerpoint', category: 'powerpoint', topic: 'Kinh doanh', desc: 'Company Profile chuyên nghiệp giới thiệu tầm nhìn & đối tác.', badge: 'Phổ biến', sections: ['Tầm nhìn & sứ mệnh', 'Sản phẩm & dịch vụ', 'Khách hàng tiêu biểu'], color: 'bg-orange-500/20 text-orange-400 border-orange-500/30', icon: IconPowerpoint },
  { id: 'p_project', title: 'Tổng kết dự án', app: 'powerpoint', category: 'powerpoint', topic: 'Kinh doanh', desc: 'Báo cáo kết quả đạt được, bài học kinh nghiệm & bàn giao.', sections: ['Phạm vi & kết quả', 'Bài học kinh nghiệm', 'Bàn giao & hỗ trợ'], color: 'bg-orange-500/20 text-orange-400 border-orange-500/30', icon: IconPowerpoint },
  { id: 'p_lecture', title: 'Thuyết trình môn học', app: 'powerpoint', category: 'powerpoint', topic: 'Học tập', desc: 'Bố cục rõ ràng cho bài thuyết trình nhóm / bảo vệ.', sections: ['Đặt vấn đề', 'Nội dung nghiên cứu', 'Kết luận & Q&A'], color: 'bg-orange-500/20 text-orange-400 border-orange-500/30', icon: IconPowerpoint },
  { id: 'p_sales', title: 'Đề xuất bán hàng (Sales)', app: 'powerpoint', category: 'powerpoint', topic: 'Kinh doanh', desc: 'Slide thuyết phục khách hàng B2B kèm case study & báo giá.', sections: ['Thách thức khách hàng', 'Case study thực tế', 'Báo giá & ưu đãi'], color: 'bg-orange-500/20 text-orange-400 border-orange-500/30', icon: IconPowerpoint },
  { id: 'p_event', title: 'Kế hoạch sự kiện', app: 'powerpoint', category: 'powerpoint', topic: 'Marketing', desc: 'Timeline chương trình, ngân sách tài trợ và danh sách diễn giả.', sections: ['Tổng quan sự kiện', 'Timeline chương trình', 'Ngân sách & tài trợ'], color: 'bg-orange-500/20 text-orange-400 border-orange-500/30', icon: IconPowerpoint },
];

interface RecentDocumentItem {
  id: string;
  title: string;
  filePath: string;
  app: 'word' | 'excel' | 'powerpoint';
  sizeBytes?: number;
  size: string;
  openedAt: number;
  exists?: boolean;
}

function formatRelativeTime(timestamp: number): string {
  if (!timestamp || !Number.isFinite(timestamp)) return 'Gần đây';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Vừa xong';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ trước`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay === 1) return 'Hôm qua';
  if (diffDay < 7) return `${diffDay} ngày trước`;
  return new Date(timestamp).toLocaleDateString('vi-VN');
}

const ALLOWED_DROP_EXTENSIONS = new Set([
  'docx', 'doc', 'xlsx', 'xls', 'csv', 'pptx', 'ppt', 'pdf', 'txt', 'md', 'rtf',
]);

function detectDroppedFileApp(ext: string): 'word' | 'excel' | 'powerpoint' {
  if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') return 'excel';
  if (ext === 'pptx' || ext === 'ppt') return 'powerpoint';
  return 'word';
}

function hexToRgbTuple(hex: string): string {
  const clean = String(hex || '').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return '59, 130, 246';
  const n = parseInt(full, 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

function applyLauncherPreferences(prefs: any): void {
  if (!prefs || typeof prefs !== 'object') return;
  const root = document.documentElement;
  const theme = prefs.theme || 'dark';
  const isDark = theme === 'dark' || (theme === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  root.classList.toggle('dark', Boolean(isDark));
  root.classList.toggle('officex-light', !isDark);

  const accent = typeof prefs.accent === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(prefs.accent.trim())
    ? prefs.accent.trim()
    : '#3b82f6';
  const accentRgb = hexToRgbTuple(accent);
  root.style.setProperty('--officex-accent', accent);
  root.style.setProperty('--officex-accent-rgb', accentRgb);

  const fontSize = prefs.fontSize === 'small' ? '14px' : prefs.fontSize === 'large' ? '18px' : '16px';
  root.style.fontSize = fontSize;
  root.classList.toggle('officex-compact', Boolean(prefs.compact));
  root.classList.toggle('officex-no-anim', prefs.animations === false);

  let styleEl = document.getElementById('officex-launcher-prefs') as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'officex-launcher-prefs';
    document.head.appendChild(styleEl);
  }
  const isCustomAccent = accent.toLowerCase() !== '#3b82f6';
  styleEl.textContent = `
    html.officex-no-anim *, html.officex-no-anim *::before, html.officex-no-anim *::after {
      animation-duration: 0.001ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.001ms !important;
      scroll-behavior: auto !important;
    }
    html.officex-compact .launcher-main-pane { padding: 1.25rem !important; }
    html.officex-compact nav button { padding-top: 0.45rem !important; padding-bottom: 0.45rem !important; }
    html.officex-light body { background-color: #f1f5f9 !important; color: #0f172a !important; }
    html.officex-light .launcher-root { filter: invert(0.92) hue-rotate(180deg); }
    html.officex-light .launcher-root img, html.officex-light .launcher-root svg { filter: invert(1) hue-rotate(180deg); }
    ${isCustomAccent ? `
      .bg-blue-600 { background-color: ${accent} !important; }
      .hover\\:bg-blue-500:hover { background-color: ${accent} !important; filter: brightness(1.08); }
      .text-blue-400 { color: ${accent} !important; }
      .border-blue-500\\/30, .border-blue-500\\/60, .border-blue-400 { border-color: rgba(${accentRgb}, 0.6) !important; }
      .bg-blue-600\\/20, .bg-blue-500\\/10 { background-color: rgba(${accentRgb}, 0.16) !important; }
    ` : ''}
  `;
}

interface AppMetadata {
  id: string;
  name: string;
  title: string;
  ext: string;
  desc: string;
  color: string;
  badgeBg: string;
  badgeBorder: string;
  textColor: string;
  icon: any;
  size: string;
  fileExts: string;
}

const APPS_LIST: AppMetadata[] = [
  {
    id: 'word',
    name: 'Word',
    title: 'Talos Word',
    ext: '.DOCX',
    desc: 'Soạn thảo văn bản, báo cáo và đề án chuyên nghiệp',
    color: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
    badgeBg: 'bg-blue-500/10',
    badgeBorder: 'border-blue-500/20',
    textColor: 'text-blue-400',
    icon: IconWord,
    size: '135 MB',
    fileExts: '.docx, .doc, .dotx',
  },
  {
    id: 'excel',
    name: 'Excel',
    title: 'Talos Excel',
    ext: '.XLSX',
    desc: 'Bảng tính, công thức tự động và biểu đồ dữ liệu',
    color: 'bg-green-500/20 text-green-400 border-green-500/30',
    badgeBg: 'bg-green-500/10',
    badgeBorder: 'border-green-500/20',
    textColor: 'text-green-400',
    icon: IconExcel,
    size: '148 MB',
    fileExts: '.xlsx, .xls, .csv',
  },
  {
    id: 'powerpoint',
    name: 'PowerPoint',
    title: 'Talos PowerPoint',
    ext: '.PPTX',
    desc: 'Thiết kế slide trình chiếu, hiệu ứng và AI Generator',
    color: 'bg-orange-500/20 text-orange-400 border-orange-500/30',
    badgeBg: 'bg-orange-500/10',
    badgeBorder: 'border-orange-500/20',
    textColor: 'text-orange-400',
    icon: IconPowerpoint,
    size: '142 MB',
    fileExts: '.pptx, .ppt, .potx',
  },
  {
    id: 'ai',
    name: 'AI Assistant',
    title: 'Talos AI',
    ext: 'AI BOT',
    desc: 'Trợ lý sáng tạo, phân tích tài liệu và viết nội dung',
    color: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
    badgeBg: 'bg-purple-500/10',
    badgeBorder: 'border-purple-500/20',
    textColor: 'text-purple-400',
    icon: IconTalosAI,
    size: '98 MB',
    fileExts: 'Tích hợp Copilot',
  },
];

// Available Subscription Plans
const SUBSCRIPTION_PLANS = [
  {
    id: 'trial_3d',
    name: 'Dùng thử 3 Ngày',
    durationDays: 3,
    price: '0 VNĐ',
    badge: 'MIỄN PHÍ',
    badgeColor: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
    desc: 'Trải nghiệm trọn bộ 4 ứng dụng (Word, Excel, PPT, AI), tự động gỡ sạch sau 3 ngày.',
    features: ['Đầy đủ tính năng cao cấp', 'Cài đặt trực tiếp vào Windows PC', 'Tự động gỡ sạch khi hết hạn'],
  },
  {
    id: '1m',
    name: 'Gói 1 Tháng',
    durationDays: 30,
    price: '99.000 VNĐ',
    period: '/ tháng',
    badge: 'CÁ NHÂN',
    badgeColor: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
    desc: 'Phù hợp làm việc ngắn hạn, làm dự án hoặc thử nghiệm tính năng đầy đủ.',
    features: ['Mở khóa 30 ngày sử dụng', 'AI Assistant không giới hạn', 'Hỗ trợ kỹ thuật 24/7'],
  },
  {
    id: '3m',
    name: 'Gói 3 Tháng',
    durationDays: 90,
    price: '269.000 VNĐ',
    period: '/ 3 tháng',
    badge: 'PHỔ BIẾN',
    badgeColor: 'bg-indigo-500/20 text-indigo-400 border-indigo-500/30',
    desc: 'Lựa chọn tiêu chuẩn, tiết kiệm 10% chi phí so với mua từng tháng.',
    features: ['Tiết kiệm 10% chi phí', 'Sao lưu & Khôi phục thông minh', 'Kích hoạt trên 2 máy tính'],
  },
  {
    id: '6m',
    name: 'Gói 6 Tháng',
    durationDays: 180,
    price: '499.000 VNĐ',
    period: '/ 6 tháng',
    badge: 'TIẾT KIỆM',
    badgeColor: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
    desc: 'Dành cho văn phòng và nhóm làm việc, tiết kiệm 15% chi phí.',
    features: ['Tiết kiệm 15% chi phí', 'Bộ nhớ đệm AI mở rộng', 'Kích hoạt trên 3 máy tính'],
  },
  {
    id: '1y',
    name: 'Gói 1 Năm VIP',
    durationDays: 365,
    price: '899.000 VNĐ',
    period: '/ năm',
    badge: 'TỐI ƯU NHẤT',
    badgeColor: 'bg-gradient-to-r from-amber-500/30 to-yellow-500/30 text-yellow-300 border-yellow-500/40',
    isBestValue: true,
    desc: 'Trọn gói 365 ngày VIP không giới hạn, chỉ ~74.000 VNĐ / tháng.',
    features: ['Tiết kiệm tối đa 25%', 'Toàn bộ tính năng cao cấp nhất', 'Bảo hành bản quyền 365 ngày', 'Không giới hạn thiết bị'],
  },
];

export const App = () => {
  const [activeTab, setActiveTab] = useState<'home' | 'apps' | 'new' | 'open' | 'admin'>('home');
  const [newFilter, setNewFilter] = useState<'all' | 'word' | 'excel' | 'powerpoint'>('all');
  const [tplTopic, setTplTopic] = useState<string>('Tất cả');
  const [tplSearch, setTplSearch] = useState<string>('');
  const [tplPage, setTplPage] = useState<number>(1);
  const [tplPageSize, setTplPageSize] = useState<number>(8);
  const [previewTemplate, setPreviewTemplate] = useState<TemplateItem | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  
  // App installation state
  const [appStatus, setAppStatus] = useState<Record<string, any>>({});
  const [loadingApp, setLoadingApp] = useState<string | null>(null);
  const [toast, setToast] = useState<{ title: string; desc: string; type: 'success' | 'info' | 'error' } | null>(null);

  // User Auth & Subscription state
  const [licenseStatus, setLicenseStatus] = useState<any>(null);
  const [showAuthModal, setShowAuthModal] = useState<boolean>(false);
  const [showCertificateModal, setShowCertificateModal] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<boolean>(false);
  const [authTab, setAuthTab] = useState<'register' | 'login' | 'upgrade' | 'forgot'>('register');
  const [authSuccess, setAuthSuccess] = useState<string | null>(null);
  const [forgotStep, setForgotStep] = useState<'request' | 'verify'>('request');
  const [forgotForm, setForgotForm] = useState({ email: '', code: '', newPassword: '', confirmPassword: '' });
  const [authForm, setAuthForm] = useState({
    fullName: '',
    email: '',
    password: '',
    planId: 'trial_3d' as 'trial_3d' | '1m' | '3m' | '6m' | '1y',
  });
  const [loginForm, setLoginForm] = useState(() => {
    try {
      const raw = localStorage.getItem('talos.saved_credentials');
      if (raw) {
        const parsed = JSON.parse(raw);
        const legacyDecoded = parsed?.p ? decodeURIComponent(escape(atob(parsed.p))) : '';
        return {
          email: typeof parsed?.email === 'string' ? parsed.email : '',
          password: legacyDecoded,
        };
      }
    } catch {}
    return { email: '', password: '' };
  });
  const [rememberPassword, setRememberPassword] = useState<boolean>(() => {
    try { return Boolean(localStorage.getItem('talos.saved_credentials')); } catch { return false; }
  });
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Admin Management state
  const [adminUsers, setAdminUsers] = useState<any[]>([]);
  const [adminLoading, setAdminLoading] = useState<boolean>(false);
  const [adminFilter, setAdminFilter] = useState<'all' | 'pending' | 'unlicensed' | 'approved' | 'blocked'>('all');
  const [adminSubTab, setAdminSubTab] = useState<'users' | 'payments' | 'ai'>('users');
  const [paymentRequests, setPaymentRequests] = useState<any[]>([]);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [activePaymentOrder, setActivePaymentOrder] = useState<any | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [aiConfig, setAiConfig] = useState<{
    publicOllamaUrl: string;
    fallbackOllamaUrl: string;
    accessToken: string;
    models: { word: string; excel: string; ai: string; powerpoint: string };
    temperatures: { word: number; excel: number; ai: number; powerpoint: number };
    availableModels: string[];
  }>({
    publicOllamaUrl: '',
    fallbackOllamaUrl: 'http://127.0.0.1:11434',
    accessToken: '',
    models: { word: 'Qwen3:8b', excel: 'Qwen3:8b', ai: 'Gemma4:12b', powerpoint: 'qwen3.5:9b' },
    temperatures: { word: 0.2, excel: 0.3, ai: 0.7, powerpoint: 0.5 },
    availableModels: ['Qwen3:8b', 'qwen3.5:9b', 'Gemma4:12b'],
  });
  const [aiTesting, setAiTesting] = useState(false);
  const [aiChatTesting, setAiChatTesting] = useState(false);
  const [aiSaving, setAiSaving] = useState(false);
  const aiConfigInitializedRef = useRef<boolean>(false);
  const aiConfigDirtyRef = useRef<boolean>(false);

  const updateAiConfig = (
    updater:
      | typeof aiConfig
      | ((prev: typeof aiConfig) => typeof aiConfig)
  ) => {
    aiConfigDirtyRef.current = true;
    setAiConfig(updater);
  };
  const [aiTestResult, setAiTestResult] = useState<{
    tested: boolean;
    reachable: boolean;
    externalReachable: boolean;
    isPrivateHost?: boolean;
    latencyMs?: number;
    models?: string[];
    statusLabel?: string;
    message?: string;
  } | null>(null);
  const [aiChatTestResult, setAiChatTestResult] = useState<{
    externalReachable: boolean;
    message: string;
  } | null>(null);
  const [recentDocs, setRecentDocs] = useState<RecentDocumentItem[]>([]);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const dragDepthRef = useRef(0);
  const [cloudDocs, setCloudDocs] = useState<any[]>([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudNeedsAuth, setCloudNeedsAuth] = useState(false);
  const [showCloudSignIn, setShowCloudSignIn] = useState(false);
  const [cloudEmail, setCloudEmail] = useState('');
  const [cloudPassword, setCloudPassword] = useState('');
  const [cloudAuthLoading, setCloudAuthLoading] = useState(false);
  const [cloudAuthError, setCloudAuthError] = useState<string | null>(null);
  const [openingCloudDocId, setOpeningCloudDocId] = useState<string | null>(null);
  const [launcherTheme, setLauncherTheme] = useState<string>('dark');

  const fetchAdminUsers = async () => {
    const ipc = getIPC();
    if (ipc) {
      setAdminLoading(true);
      try {
        const users = await ipc.invoke('license:admin:getUsers');
        if (Array.isArray(users)) {
          setAdminUsers(users);
        }
      } catch (err) {
        console.warn('Could not fetch admin users:', err);
      } finally {
        setAdminLoading(false);
      }
    }
  };

  const handleApproveUser = async (userId: string, planId?: string) => {
    const ipc = getIPC();
    if (!ipc) return;
    try {
      const res = await ipc.invoke('license:admin:approveUser', { userId, planId });
      if (res && res.success) {
        showToast('Phê duyệt thành công', res.message, 'success');
        await fetchAdminUsers();
        await fetchLicense();
      } else {
        showToast('Lỗi duyệt', res?.message || 'Không thể phê duyệt', 'error');
      }
    } catch (err: any) {
      showToast('Lỗi', err?.message || String(err), 'error');
    }
  };

  const handleRejectUser = async (userId: string) => {
    const ipc = getIPC();
    if (!ipc) return;
    try {
      const res = await ipc.invoke('license:admin:rejectUser', { userId });
      if (res && res.success) {
        showToast('Đã từ chối', res.message, 'info');
        await fetchAdminUsers();
      } else {
        showToast('Lỗi', res?.message || 'Từ chối tài khoản thất bại.', 'error');
      }
    } catch (err: any) {
      showToast('Lỗi', err?.message || String(err), 'error');
    }
  };

  const handleBlockUser = async (userId: string) => {
    const ipc = getIPC();
    if (!ipc) return;
    try {
      const res = await ipc.invoke('license:admin:blockUser', { userId });
      if (res && res.success) {
        showToast('Đã khóa tài khoản', res.message, 'info');
        await fetchAdminUsers();
      } else {
        showToast('Lỗi', res?.message || 'Khóa tài khoản thất bại.', 'error');
      }
    } catch (err: any) {
      showToast('Lỗi', err?.message || String(err), 'error');
    }
  };

  const handleDeleteUser = async (userId: string) => {
    const ipc = getIPC();
    if (!ipc) return;
    try {
      const res = await ipc.invoke('license:admin:deleteUser', { userId });
      if (res && res.success) {
        showToast('Đã xóa', res.message, 'info');
        await fetchAdminUsers();
      } else {
        showToast('Lỗi', res?.message || 'Xóa tài khoản thất bại.', 'error');
      }
    } catch (err: any) {
      showToast('Lỗi', err?.message || String(err), 'error');
    }
  };

  const handleExtendUser = async (userId: string, days: number) => {
    const ipc = getIPC();
    if (!ipc) return;
    try {
      const res = await ipc.invoke('license:admin:extendUser', { userId, days });
      if (res && res.success) {
        showToast('Gia hạn thành công', res.message, 'success');
        await fetchAdminUsers();
      } else {
        showToast('Lỗi', res?.message || 'Gia hạn tài khoản thất bại.', 'error');
      }
    } catch (err: any) {
      showToast('Lỗi', err?.message || String(err), 'error');
    }
  };

  const fetchAiConfig = async (force = false) => {
    if (!force && aiConfigDirtyRef.current) return;
    const api = (window as any).electronAPI;
    const ipc = getIPC();
    try {
      const cfg = api?.ai?.getConfig
        ? await api.ai.getConfig()
        : ipc?.invoke
        ? await ipc.invoke('ai:getConfig')
        : null;
      if (cfg && typeof cfg === 'object') {
        if (!force && aiConfigDirtyRef.current) return;
        aiConfigInitializedRef.current = true;
        if (force) aiConfigDirtyRef.current = false;
        setAiConfig({
          publicOllamaUrl: cfg.publicOllamaUrl || '',
          fallbackOllamaUrl: cfg.fallbackOllamaUrl || 'http://127.0.0.1:11434',
          accessToken: cfg.accessToken || '',
          models: cfg.models || { word: 'Qwen3:8b', excel: 'Qwen3:8b', ai: 'Gemma4:12b', powerpoint: 'qwen3.5:9b' },
          temperatures: cfg.temperatures || { word: 0.2, excel: 0.3, ai: 0.7, powerpoint: 0.5 },
          availableModels: Array.isArray(cfg.availableModels) && cfg.availableModels.length > 0
            ? cfg.availableModels
            : ['Qwen3:8b', 'qwen3.5:9b', 'Gemma4:12b'],
        });
      }
    } catch (err) {
      console.warn('Could not load AI config:', err);
    }
  };

  const handleTestExternalAi = async (overrideUrl?: string) => {
    const api = (window as any).electronAPI;
    const ipc = getIPC();
    const urlToTest = typeof overrideUrl === 'string' ? overrideUrl : aiConfig.publicOllamaUrl;
    setAiTesting(true);
    setAiChatTestResult(null);
    try {
      const res = api?.ai?.testExternal
        ? await api.ai.testExternal({ url: urlToTest, token: aiConfig.accessToken })
        : ipc?.invoke
        ? await ipc.invoke('ai:testExternal', { url: urlToTest, token: aiConfig.accessToken })
        : null;
      if (res) {
        setAiTestResult({ tested: true, ...res });
        if (Array.isArray(res.models) && res.models.length > 0) {
          setAiConfig((prev) => ({
            ...prev,
            availableModels: Array.from(new Set([...res.models, ...prev.availableModels])),
          }));
        }
        showToast(
          res.externalReachable ? 'AI ra ngoài mạng OK!' : 'Không ra ngoài mạng được',
          res.message || '',
          res.externalReachable ? 'success' : 'error'
        );
      }
    } catch (err: any) {
      setAiTestResult({
        tested: true,
        reachable: false,
        externalReachable: false,
        statusLabel: 'Không ra ngoài được',
        message: err?.message || 'Lỗi kiểm tra kết nối',
      });
    } finally {
      setAiTesting(false);
    }
  };

  const handleTestModelChatAi = async () => {
    const api = (window as any).electronAPI;
    const ipc = getIPC();
    setAiChatTesting(true);
    try {
      const res = api?.ai?.testModel
        ? await api.ai.testModel({
            url: aiConfig.publicOllamaUrl,
            token: aiConfig.accessToken,
            model: aiConfig.models.word,
          })
        : ipc?.invoke
        ? await ipc.invoke('ai:testModel', {
            url: aiConfig.publicOllamaUrl,
            token: aiConfig.accessToken,
            model: aiConfig.models.word,
          })
        : null;
      if (res) {
        setAiChatTestResult({
          externalReachable: Boolean(res.externalReachable),
          message: res.message || '',
        });
        showToast(
          res.externalReachable ? 'AI phản hồi từ ngoài OK!' : 'AI chưa chạy ra ngoài được',
          res.message || '',
          res.externalReachable ? 'success' : 'error'
        );
      }
    } catch (err: any) {
      setAiChatTestResult({
        externalReachable: false,
        message: err?.message || 'Không gửi được prompt test',
      });
    } finally {
      setAiChatTesting(false);
    }
  };

  const handleSaveAiConfig = async () => {
    const api = (window as any).electronAPI;
    const ipc = getIPC();
    setAiSaving(true);
    try {
      const res = api?.ai?.saveConfig
        ? await api.ai.saveConfig(aiConfig)
        : ipc?.invoke
        ? await ipc.invoke('ai:saveConfig', aiConfig)
        : null;
      if (res?.success) {
        aiConfigDirtyRef.current = false;
        aiConfigInitializedRef.current = true;
        showToast('Đã lưu cấu hình AI!', res.message || 'Đã đồng bộ cho toàn bộ ứng dụng.', 'success');
      } else {
        showToast('Không thể lưu cấu hình AI', res?.message || 'Có lỗi xảy ra', 'error');
      }
    } catch (err: any) {
      showToast('Lỗi lưu cấu hình AI', err?.message || String(err), 'error');
    } finally {
      setAiSaving(false);
    }
  };

  // Fetch installation status from Windows Registry / Electron IPC
  const fetchStatus = async () => {
    const ipc = getIPC();
    if (ipc) {
      try {
        const res = await ipc.invoke('app-manager:getStatus');
        if (res && typeof res === 'object') {
          setAppStatus(res);
        }
      } catch (err) {
        console.warn('Could not fetch app status:', err);
      }
    }
  };

  // Fetch license & subscription status
  const fetchLicense = async () => {
    const ipc = getIPC();
    if (ipc) {
      try {
        const res = await ipc.invoke('license:getStatus');
        if (res) {
          setLicenseStatus(res);
          if (res.isAdmin) {
            fetchAdminUsers();
            void fetchPaymentRequests();
            if (!aiConfigInitializedRef.current) {
              aiConfigInitializedRef.current = true;
              void fetchAiConfig();
            }
          }
          // If expired, trigger auto-uninstall check
          if (res.isExpired && res.isLoggedIn && !res.isAdmin) {
            ipc.invoke('license:checkAndEnforce');
          }
        }
      } catch (err) {
        console.warn('Could not fetch license status:', err);
      }
    }
  };

  const fetchRecentDocs = async () => {
    const api = (window as any).electronAPI;
    const ipc = getIPC();
    try {
      const list = api?.recentDocuments?.list
        ? await api.recentDocuments.list()
        : ipc?.invoke
        ? await ipc.invoke('recent-documents:list')
        : null;
      if (Array.isArray(list)) {
        setRecentDocs(list);
      }
    } catch (err) {
      console.warn('Could not fetch recent documents:', err);
    }
  };

  const handleRemoveRecentDoc = async (filePath: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const api = (window as any).electronAPI;
    const ipc = getIPC();
    try {
      const next = api?.recentDocuments?.remove
        ? await api.recentDocuments.remove(filePath)
        : ipc?.invoke
        ? await ipc.invoke('recent-documents:remove', { filePath })
        : null;
      if (Array.isArray(next)) setRecentDocs(next);
      else setRecentDocs((prev) => prev.filter((d) => d.filePath !== filePath));
    } catch {}
  };

  const handleClearRecentDocs = async () => {
    const api = (window as any).electronAPI;
    const ipc = getIPC();
    try {
      if (api?.recentDocuments?.clear) await api.recentDocuments.clear();
      else if (ipc?.invoke) await ipc.invoke('recent-documents:clear');
      setRecentDocs([]);
    } catch {}
  };

  useEffect(() => {
    const prefApi = (window as any).electronAPI?.preferences;
    let active = true;
    if (typeof prefApi?.get === 'function') {
      prefApi.get()
        .then((prefs: any) => {
          if (active && prefs) {
            setLauncherTheme(prefs.theme || 'dark');
            applyLauncherPreferences(prefs);
          }
        })
        .catch(() => {});
    }
    const unsubPrefs = typeof prefApi?.onChange === 'function'
      ? prefApi.onChange((prefs: any) => {
          if (active && prefs) {
            setLauncherTheme(prefs.theme || 'dark');
            applyLauncherPreferences(prefs);
          }
        })
      : undefined;
    return () => {
      active = false;
      if (typeof unsubPrefs === 'function') unsubPrefs();
    };
  }, []);

  useEffect(() => {
    if (launcherTheme !== 'system' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => applyLauncherPreferences({ theme: 'system' });
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    mq.addListener?.(handleChange);
    return () => mq.removeListener?.(handleChange);
  }, [launcherTheme]);

  const fetchCloudDocs = async () => {
    const api = (window as any).electronAPI?.api?.documents;
    const ipc = getIPC();
    setCloudLoading(true);
    setCloudError(null);
    setCloudNeedsAuth(false);
    try {
      const res = typeof api?.list === 'function'
        ? await api.list()
        : ipc?.invoke
        ? await ipc.invoke('api:documents:list')
        : null;
      if (!res) {
        setCloudDocs([]);
        setCloudError('Chưa kết nối được dịch vụ Cloud Documents.');
        return;
      }
      if (res.success === false) {
        const msg = String(res.message || '');
        const isUnauth =
          res.statusCode === 401 ||
          /401|unauthorized|jwt|token|unauth|đăng nhập/i.test(msg);
        setCloudDocs([]);
        if (isUnauth) {
          setCloudNeedsAuth(true);
          setCloudError('Đồng bộ đám mây yêu cầu đăng nhập vào Cloud API.');
        } else {
          setCloudError(msg || 'Không thể tải danh sách tài liệu đám mây.');
        }
        return;
      }
      const list = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.items)
        ? res.data.items
        : Array.isArray(res.data?.data)
        ? res.data.data
        : Array.isArray(res)
        ? res
        : [];
      setCloudDocs(list);
      setShowCloudSignIn(false);
      setCloudAuthError(null);
    } catch (err: any) {
      setCloudDocs([]);
      setCloudError(err?.message || 'Không thể tải danh sách tài liệu đám mây.');
    } finally {
      setCloudLoading(false);
    }
  };

  const handleCloudSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = cloudEmail.trim();
    if (!email || !cloudPassword) {
      setCloudAuthError('Vui lòng nhập đầy đủ email và mật khẩu Cloud API.');
      return;
    }
    const authApi = (window as any).electronAPI?.api?.auth;
    const ipc = getIPC();
    setCloudAuthLoading(true);
    setCloudAuthError(null);
    try {
      const res = typeof authApi?.login === 'function'
        ? await authApi.login(email, cloudPassword)
        : ipc?.invoke
        ? await ipc.invoke('api:auth:login', { email, password: cloudPassword })
        : null;
      if (!res?.success) {
        setCloudAuthError(res?.message || 'Đăng nhập Cloud API thất bại.');
        return;
      }
      setCloudPassword('');
      setShowCloudSignIn(false);
      setCloudNeedsAuth(false);
      showToast('Đã kết nối Cloud API', 'Đang đồng bộ danh sách tài liệu đám mây...', 'success');
      await fetchCloudDocs();
    } catch (err: any) {
      setCloudAuthError(err?.message || 'Không thể kết nối Cloud API.');
    } finally {
      setCloudAuthLoading(false);
    }
  };

  const handleOpenCloudDoc = async (doc: any) => {
    const docId = String(doc?.id || doc?._id || '');
    if (!docId) {
      showToast('Không thể mở tài liệu', 'Thiếu mã tài liệu Cloud.', 'error');
      return;
    }
    const docsApi = (window as any).electronAPI?.api?.documents;
    const ipc = getIPC();
    setOpeningCloudDocId(docId);
    try {
      const res = typeof docsApi?.get === 'function'
        ? await docsApi.get(docId)
        : ipc?.invoke
        ? await ipc.invoke('api:documents:get', docId)
        : null;
      if (!res || res.success === false) {
        const msg = String(res?.message || 'Không thể tải nội dung tài liệu từ Cloud.');
        if (res?.statusCode === 401 || /401|unauthorized|token|jwt/i.test(msg)) {
          setCloudNeedsAuth(true);
          setShowCloudSignIn(true);
        }
        showToast('Mở tài liệu thất bại', msg, 'error');
        return;
      }
      const detail = res.data && typeof res.data === 'object' ? res.data : doc;
      const typeRaw = String(detail.type || detail.app || doc.type || doc.app || 'word').toLowerCase();
      const appId = typeRaw.includes('sheet') || typeRaw.includes('excel')
        ? 'excel'
        : typeRaw.includes('slide') || typeRaw.includes('ppt') || typeRaw.includes('powerpoint')
        ? 'powerpoint'
        : 'word';
      const titleRaw = String(detail.title || detail.name || doc.title || 'cloud-document');
      const safeBase = titleRaw.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/\.[^.]+$/, '').slice(0, 60) || 'cloud-document';
      const ext = typeof detail.content === 'string' && appId === 'word'
        ? '.txt'
        : appId === 'excel' && typeof detail.content === 'string'
        ? '.csv'
        : '.json';
      const fileContent = typeof detail.content === 'string'
        ? detail.content
        : JSON.stringify(detail.content ?? detail, null, 2);

      const folders = ipc?.invoke ? await ipc.invoke('app:getUserFolders').catch(() => null) : null;
      const baseDir = folders?.temp || folders?.officex || folders?.downloads;
      if (!baseDir || !ipc?.invoke) {
        showToast('Không thể lưu tệp tạm', 'Không truy cập được thư mục tạm của hệ thống.', 'error');
        return;
      }
      const sep = String(baseDir).includes('\\') ? '\\' : '/';
      const tmpPath = `${String(baseDir).replace(/[\\/]+$/, '')}${sep}officex-cloud${sep}${safeBase}-${docId.slice(0, 8)}${ext}`;
      const ok = await ipc.invoke('fs:writeFile', { path: tmpPath, content: fileContent });
      if (!ok) {
        showToast('Lưu tệp tạm thất bại', 'Không thể ghi nội dung tài liệu đám mây vào ổ đĩa.', 'error');
        return;
      }
      handleLaunchApp(appId, tmpPath);
    } catch (err: any) {
      showToast('Lỗi mở tài liệu Cloud', err?.message || String(err), 'error');
    } finally {
      setOpeningCloudDocId(null);
    }
  };

  const handleDeleteCloudDoc = async (docId: string) => {
    const api = (window as any).electronAPI?.api?.documents;
    const ipc = getIPC();
    try {
      const res = typeof api?.delete === 'function'
        ? await api.delete(docId)
        : ipc?.invoke
        ? await ipc.invoke('api:documents:delete', docId)
        : null;
      if (res && res.success) {
        setCloudDocs((prev) => prev.filter((d) => String(d.id || d._id) !== String(docId)));
        showToast('Đã xóa tài liệu đám mây', 'Tài liệu đã được gỡ khỏi Cloud.', 'info');
      } else {
        showToast('Không thể xóa', res?.message || 'Vui lòng thử lại sau.', 'error');
      }
    } catch (err: any) {
      showToast('Lỗi xóa tài liệu', err?.message || String(err), 'error');
    }
  };

  const handleFileDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setIsDraggingFile(true);
  };

  const handleFileDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    if (!isDraggingFile) setIsDraggingFile(true);
  };

  const handleFileDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDraggingFile(false);
  };

  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDraggingFile(false);

    const files = e.dataTransfer?.files;
    if (!files || files.length === 0) return;

    const droppedFile = files[0];
    const filePath = (window as any).electronAPI?.getPathForFile?.(droppedFile)
      || (typeof (droppedFile as any).path === 'string' ? (droppedFile as any).path : '')
      || '';
    const displayName = droppedFile.name || filePath;
    const ext = (displayName.split('.').pop() || '').toLowerCase();

    if (!ext || !ALLOWED_DROP_EXTENSIONS.has(ext)) {
      showToast(
        'Định dạng tệp chưa hỗ trợ',
        `Chỉ hỗ trợ: .docx, .doc, .xlsx, .xls, .csv, .pptx, .ppt, .pdf, .txt, .md, .rtf`,
        'error',
      );
      return;
    }

    if (!filePath) {
      showToast(
        'Không đọc được đường dẫn tệp',
        'Vui lòng bấm "Duyệt thư mục máy tính" để chọn tệp.',
        'error',
      );
      return;
    }

    const targetApp = detectDroppedFileApp(ext);
    handleLaunchApp(targetApp, filePath);
  };

  useEffect(() => {
    fetchStatus();
    fetchLicense();
    void fetchRecentDocs();
    // Check initial auth condition & decrypt DPAPI saved credentials
    const params = new URLSearchParams(window.location.search);
    const isExplicitRequire = params.get('requireAuth') === 'true';
    const isRequirePurchase = params.get('requirePurchase') === 'true';
    const ipc = getIPC();
    if (ipc) {
      try {
        const rawCred = localStorage.getItem('talos.saved_credentials');
        if (rawCred) {
          const parsed = JSON.parse(rawCred);
          if (parsed?.enc) {
            ipc.invoke('auth:decryptSecret', { value: parsed.enc }).then((dec: any) => {
              if (dec?.decrypted && typeof dec.value === 'string') {
                setLoginForm({ email: parsed.email || '', password: dec.value });
              }
            }).catch(() => {});
          }
        }
      } catch {}
      const openAuthForStatus = (res: any, explicitRequire: boolean, forcePurchase = false) => {
        if (!res) return;
        if (!res.isLoggedIn) {
          setAuthTab('login');
          setShowAuthModal(true);
        } else if (forcePurchase || (res.requiresPurchase || !res.canAccessApps) && !res.isAdmin) {
          setActivePaymentOrder(null);
          setAuthTab('upgrade');
          setShowAuthModal(true);
        } else if (explicitRequire && !res.isLoggedIn) {
          setAuthTab('login');
          setShowAuthModal(true);
        }
      };
      ipc.invoke('license:getStatus').then((res: any) => {
        if (isRequirePurchase) {
          openAuthForStatus(res, true, true);
        } else if (isExplicitRequire || !res?.isLoggedIn) {
          openAuthForStatus(res, isExplicitRequire, false);
        }
      });
      const unsubRequireAuth = (window as any).electronAPI?.onRequireAuth?.(() => {
        ipc.invoke('license:getStatus').then((res: any) => openAuthForStatus(res, true, false));
      });
      const unsubRequirePurchase = (window as any).electronAPI?.onRequirePurchase?.(() => {
        ipc.invoke('license:getStatus').then((res: any) => openAuthForStatus(res, true, true));
      });
      const onLaunchBlockedAuth = () => {
        ipc.invoke('license:getStatus').then((res: any) => openAuthForStatus(res, true, false));
      };
      const onLaunchBlockedPurchase = () => {
        ipc.invoke('license:getStatus').then((res: any) => openAuthForStatus(res, true, true));
      };
      window.addEventListener('talos:require-auth', onLaunchBlockedAuth);
      window.addEventListener('talos:require-purchase', onLaunchBlockedPurchase);
      (window as any).__talosUnsubRequireAuth = () => {
        unsubRequireAuth?.();
        window.removeEventListener('talos:require-auth', onLaunchBlockedAuth);
      };
      (window as any).__talosUnsubRequirePurchase = () => {
        unsubRequirePurchase?.();
        window.removeEventListener('talos:require-purchase', onLaunchBlockedPurchase);
      };
    }
    // Sync license periodically (every 60s) + reactive events instead of 1s heavy polling
    const liveTimer = setInterval(fetchLicense, 60000);
    // App status update every 30s
    const statusTimer = setInterval(fetchStatus, 30000);
    const unsubLicenseChanged = (window as any).electronAPI?.license?.onChanged?.(() => {
      void fetchLicense();
    });
    const unsubRecentChanged = (window as any).electronAPI?.recentDocuments?.onChanged?.(() => {
      void fetchRecentDocs();
    });
    const unsubUpdateAvail = (window as any).electronAPI?.onUpdateAvailable?.((info: any) => {
      if (info?.hasUpdate && info?.latestVersion) {
        showToast(
          `Có bản cập nhật mới v${info.latestVersion}`,
          'Mở Cài đặt Talos Office → Giới thiệu & Cập nhật để nâng cấp 1-click.',
          'info'
        );
      }
    });
    const onFocusRefresh = () => { void fetchRecentDocs(); };
    window.addEventListener('focus', onFocusRefresh);
    return () => {
      clearInterval(liveTimer);
      clearInterval(statusTimer);
      window.removeEventListener('focus', onFocusRefresh);
      if (typeof unsubLicenseChanged === 'function') unsubLicenseChanged();
      if (typeof unsubRecentChanged === 'function') unsubRecentChanged();
      if (typeof unsubUpdateAvail === 'function') unsubUpdateAvail();
      if (typeof (window as any).__talosUnsubRequireAuth === 'function') {
        (window as any).__talosUnsubRequireAuth();
        delete (window as any).__talosUnsubRequireAuth;
      }
      if (typeof (window as any).__talosUnsubRequirePurchase === 'function') {
        (window as any).__talosUnsubRequirePurchase();
        delete (window as any).__talosUnsubRequirePurchase;
      }
    };
  }, []);

  const showToast = (title: string, desc: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToast({ title, desc, type });
    setTimeout(() => setToast(null), 6000);
  };

  const handleLaunchApp = (appId: string, filePath?: string, template?: string) => {
    if (!licenseStatus?.isLoggedIn) {
      showToast('Yêu cầu Đăng nhập', 'Vui lòng đăng nhập tài khoản (hoặc Google) để sử dụng ứng dụng!', 'error');
      setAuthTab('login');
      setShowAuthModal(true);
      return;
    }
    if (!licenseStatus?.canAccessApps && !licenseStatus?.isAdmin) {
      setActivePaymentOrder(null);
      setAuthError(null);
      setAuthSuccess(null);
      setAuthTab('upgrade');
      setShowAuthModal(true);
      showToast(
        'Yêu cầu Mua Bản Quyền',
        'Tài khoản chưa có bản quyền hoạt động. Vui lòng chọn gói bản quyền bên dưới để mở khóa ứng dụng!',
        'info',
      );
      return;
    }
    launchApp(appId, filePath, template);
  };

  const openNativeFileDialog = async () => {
    const ipc = getIPC();
    if (!ipc) {
      alert('IPC không khả dụng.');
      return;
    }
    try {
      const res = await ipc.invoke('dialog:showOpenDialog', {
        title: 'Mở tệp tài liệu Talos Office',
        properties: ['openFile'],
        filters: [
          { name: 'Tất cả tài liệu Talos Office', extensions: ['docx', 'doc', 'xlsx', 'xls', 'csv', 'pptx', 'ppt', 'oxdoc', 'txt', 'json'] },
          { name: 'Tài liệu Word (*.docx, *.doc)', extensions: ['docx', 'doc'] },
          { name: 'Bảng tính Excel (*.xlsx, *.xls)', extensions: ['xlsx', 'xls', 'csv'] },
          { name: 'Bài thuyết trình PowerPoint (*.pptx, *.ppt)', extensions: ['pptx', 'ppt'] },
          { name: 'Tất cả tệp (*.*)', extensions: ['*'] }
        ]
      });
      if (res && !res.canceled && res.filePaths && res.filePaths.length > 0) {
        const filePath = res.filePaths[0];
        const ext = filePath.split('.').pop()?.toLowerCase();
        let app = 'word';
        if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') app = 'excel';
        else if (ext === 'pptx' || ext === 'ppt') app = 'powerpoint';
        handleLaunchApp(app, filePath);
      }
    } catch (err) {
      console.error('Lỗi khi mở File Dialog:', err);
    }
  };

  const handleInstallApp = async (appId: string, e?: React.MouseEvent, opts?: { batch?: boolean }): Promise<boolean> => {
    if (e) e.stopPropagation();

    const ipc = getIPC();
    if (!ipc) {
      alert('Không tìm thấy kết nối nền tảng Electron.');
      return false;
    }

    let status = licenseStatus;
    if (!status) {
      try {
        status = await ipc.invoke('license:getStatus');
        if (status) setLicenseStatus(status);
      } catch {}
    }

    // Check login & license before installing
    if (status && !status.isLoggedIn) {
      showToast('Yêu cầu Đăng nhập', 'Vui lòng đăng nhập hoặc tiếp tục với Google trước khi cài đặt ứng dụng!', 'error');
      setAuthTab('login');
      setShowAuthModal(true);
      return false;
    }

    if (status && !status.canAccessApps && !status.isAdmin) {
      showToast('Yêu cầu Mua Bản Quyền', 'Tài khoản chưa có bản quyền hoạt động. Vui lòng chọn gói để cài đặt và sử dụng ứng dụng!', 'info');
      setActivePaymentOrder(null);
      setAuthTab('upgrade');
      setShowAuthModal(true);
      return false;
    }

    // Optimistic UI update
    setAppStatus(prev => ({
      ...prev,
      [appId]: {
        ...(prev[appId] || {}),
        id: appId,
        isInstalled: true,
        inControlPanel: true,
        desktopShortcutExists: true,
      }
    }));

    let succeeded = false;
    if (!opts?.batch) setLoadingApp(appId);
    try {
      const res = await ipc.invoke('app-manager:install', appId);
      if (res && res.success) {
        succeeded = true;
        showToast('Cài đặt thành công!', res.message || `Đã cài đặt ${appId} vào Windows & Control Panel`, 'success');
      } else {
        showToast('Cài đặt thất bại', res?.message || 'Có lỗi xảy ra', 'error');
      }
    } catch (err: any) {
      showToast('Lỗi cài đặt', err?.message || String(err), 'error');
    } finally {
      if (!opts?.batch) setLoadingApp(null);
      await fetchStatus();
    }
    return succeeded;
  };

  const handleUninstallApp = async (appId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();

    // Optimistic UI update immediately
    setAppStatus(prev => ({
      ...prev,
      [appId]: {
        ...(prev[appId] || {}),
        id: appId,
        isInstalled: false,
        inControlPanel: false,
        desktopShortcutExists: false,
      }
    }));

    setLoadingApp(appId);
    const ipc = getIPC();
    if (!ipc) {
      setLoadingApp(null);
      return;
    }
    try {
      const res = await ipc.invoke('app-manager:uninstall', appId);
      if (res && res.success) {
        showToast('Gỡ cài đặt hoàn tất', res.message || `Đã gỡ cài đặt ${appId}`, 'info');
      } else {
        showToast('Lỗi khi gỡ', res?.message || 'Không thể gỡ cài đặt', 'error');
      }
    } catch (err: any) {
      showToast('Lỗi khi gỡ cài đặt', err?.message || String(err), 'error');
    } finally {
      setLoadingApp(null);
      await fetchStatus();
    }
  };

  const handleDownloadInstaller = async (appId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const ipc = getIPC();
    if (!ipc) return;
    try {
      const res = await ipc.invoke('app-manager:downloadInstaller', appId);
      if (res && res.success) {
        showToast('Đã tạo bộ cài đặt standalone', `Tệp cài đặt độc lập (.exe/.cmd) đã được lưu vào thư mục downloads/`, 'success');
      }
    } catch (err: any) {
      showToast('Lỗi tải bộ cài', err?.message || String(err), 'error');
    }
  };

  const handleOpenControlPanel = async () => {
    const ipc = getIPC();
    if (ipc) {
      await ipc.invoke('app-manager:openControlPanel');
      showToast('Đã mở Windows Control Panel', 'Kiểm tra các ứng dụng Talos Office trong danh sách Programs and Features', 'info');
    }
  };

  const handleInstallAll = async () => {
    if (!licenseStatus?.isLoggedIn) {
      showToast('Yêu cầu Đăng nhập', 'Vui lòng đăng nhập hoặc tiếp tục với Google trước khi cài đặt ứng dụng!', 'error');
      setAuthTab('login');
      setShowAuthModal(true);
      return;
    }
    if (!licenseStatus?.canAccessApps && !licenseStatus?.isAdmin) {
      showToast('Yêu cầu Mua Bản Quyền', 'Tài khoản chưa có bản quyền hoạt động. Vui lòng chọn gói để cài đặt ứng dụng!', 'info');
      setActivePaymentOrder(null);
      setAuthTab('upgrade');
      setShowAuthModal(true);
      return;
    }
    setLoadingApp('all');
    let okCount = 0;
    try {
      for (const app of APPS_LIST) {
        if (await handleInstallApp(app.id, undefined, { batch: true })) okCount++;
      }
    } finally {
      setLoadingApp(null);
    }
    if (okCount === APPS_LIST.length) {
      showToast('Hoàn tất cài đặt toàn bộ Suite!', 'Tất cả ứng dụng đã được đăng ký vào Windows Control Panel & Desktop', 'success');
    } else if (okCount > 0) {
      showToast('Cài đặt hoàn tất một phần', `Đã cài ${okCount}/${APPS_LIST.length} ứng dụng.`, 'info');
    } else {
      showToast('Cài đặt thất bại', 'Không thể cài đặt ứng dụng nào.', 'error');
    }
  };

  // Auth & Subscription Submit Handlers
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!authForm.fullName || !authForm.email) {
      setAuthError('Vui lòng nhập đầy đủ Họ tên và Email!');
      return;
    }
    setAuthLoading(true);
    const ipc = getIPC();
    if (!ipc) {
      setAuthLoading(false);
      setAuthError('Không thể kết nối tiến trình hệ thống.');
      return;
    }
    try {
      const res = await ipc.invoke('license:register', authForm);
      if (res && res.success) {
        if (res.pendingApproval) {
          showToast('Đăng ký thành công - Chờ Admin duyệt', res.message, 'info');
          setAuthTab('login');
          setAuthSuccess(res.message);
        } else {
          showToast('Đăng ký thành công!', res.message, 'success');
          await fetchLicense();
          setShowAuthModal(false);
          setShowCertificateModal(true);
        }
      } else {
        setAuthError(res?.message || 'Đăng ký thất bại.');
      }
    } catch (err: any) {
      setAuthError(err?.message || String(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);
    const email = forgotForm.email.trim();
    if (!email) {
      setAuthError('Vui lòng nhập Email tài khoản!');
      return;
    }
    const ipc = getIPC();
    if (!ipc) {
      setAuthError('Không thể kết nối tiến trình hệ thống.');
      return;
    }
    setAuthLoading(true);
    try {
      if (forgotStep === 'request') {
        const res = await ipc.invoke('license:requestPasswordReset', { email });
        if (res && res.success) {
          setForgotStep('verify');
          setAuthSuccess(res.message || 'Mã xác nhận 6 số đã được tạo (hiệu lực 15 phút).');
        } else {
          setAuthError(res?.message || 'Chưa hỗ trợ đặt lại mật khẩu trên phiên bản này — vui lòng liên hệ Admin.');
        }
      } else {
        if (!/^\d{6}$/.test(forgotForm.code.trim())) {
          setAuthError('Vui lòng nhập mã xác nhận gồm 6 chữ số.');
          return;
        }
        if (forgotForm.newPassword.length < 6) {
          setAuthError('Mật khẩu mới phải có ít nhất 6 ký tự.');
          return;
        }
        if (forgotForm.newPassword !== forgotForm.confirmPassword) {
          setAuthError('Mật khẩu xác nhận không khớp.');
          return;
        }
        const res = await ipc.invoke('license:resetPassword', {
          email,
          code: forgotForm.code.trim(),
          newPassword: forgotForm.newPassword,
        });
        if (res && res.success) {
          setLoginForm({ email, password: forgotForm.newPassword });
          setForgotForm({ email: '', code: '', newPassword: '', confirmPassword: '' });
          setForgotStep('request');
          setAuthTab('login');
          setAuthSuccess(res.message || 'Đặt lại mật khẩu thành công! Bạn có thể đăng nhập ngay.');
        } else {
          setAuthError(res?.message || 'Mã xác nhận không đúng hoặc đã hết hạn.');
        }
      }
    } catch (err: any) {
      setAuthError(err?.message || String(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!loginForm.email) {
      setAuthError('Vui lòng nhập Email!');
      return;
    }
    setAuthLoading(true);
    const ipc = getIPC();
    if (!ipc) {
      setAuthLoading(false);
      setAuthError('Không thể kết nối tiến trình hệ thống.');
      return;
    }
    try {
      const res = await ipc.invoke('license:login', { email: loginForm.email, password: loginForm.password });
      if (res && res.success) {
        try {
          if (rememberPassword) {
            const encRes = await ipc.invoke('auth:encryptSecret', { secret: loginForm.password }).catch(() => null);
            if (encRes?.encrypted && encRes.value) {
              localStorage.setItem('talos.saved_credentials', JSON.stringify({
                email: loginForm.email.trim().toLowerCase(),
                enc: encRes.value,
              }));
            } else {
              // Never store plaintext/base64 passwords when OS encryption fails
              localStorage.setItem('talos.saved_credentials', JSON.stringify({
                email: loginForm.email.trim().toLowerCase(),
              }));
            }
          } else {
            localStorage.removeItem('talos.saved_credentials');
          }
        } catch {}
        showToast('Đăng nhập thành công!', res.message, 'success');
        await fetchLicense();
        setShowAuthModal(false);
      } else {
        setAuthError(res?.message || 'Đăng nhập thất bại.');
      }
    } catch (err: any) {
      setAuthError(err?.message || String(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthError(null);
    setAuthSuccess(null);
    const ipc = getIPC();
    if (!ipc) {
      setAuthError('Không thể kết nối tiến trình hệ thống.');
      return;
    }
    setGoogleLoading(true);
    try {
      const res = await ipc.invoke('license:loginWithGoogle');
      if (res && res.success) {
        showToast(
          'Đăng nhập Google thành công!',
          res.requiresPurchase
            ? 'Tài khoản chưa có bản quyền — bấm vào bất kỳ ứng dụng nào để xem bảng giá.'
            : res.message,
          res.requiresPurchase ? 'info' : 'success',
        );
        await fetchLicense();
        setShowAuthModal(false);
      } else {
        setAuthError(res?.message || 'Đăng nhập Google thất bại.');
      }
    } catch (err: any) {
      setAuthError(err?.message || String(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  const fetchPaymentRequests = async () => {
    const ipc = getIPC();
    if (!ipc) return;
    setPaymentsLoading(true);
    try {
      const list = await ipc.invoke('license:admin:getPaymentRequests');
      if (Array.isArray(list)) setPaymentRequests(list);
    } catch (err) {
      console.error('fetchPaymentRequests error:', err);
    } finally {
      setPaymentsLoading(false);
    }
  };

  const handleApprovePayment = async (requestId: string) => {
    const ipc = getIPC();
    if (!ipc) return;
    const res = await ipc.invoke('license:admin:approvePaymentRequest', { requestId });
    if (res?.success) {
      showToast('Đã duyệt thanh toán!', res.message, 'success');
      await fetchPaymentRequests();
      await fetchAdminUsers();
      await fetchLicense();
    } else {
      showToast('Duyệt thất bại', res?.message || 'Có lỗi xảy ra', 'error');
    }
  };

  const handleRejectPayment = async (requestId: string) => {
    const ipc = getIPC();
    if (!ipc) return;
    const res = await ipc.invoke('license:admin:rejectPaymentRequest', { requestId });
    if (res?.success) {
      showToast('Đã từ chối đơn', res.message, 'info');
      await fetchPaymentRequests();
    } else {
      showToast('Từ chối thất bại', res?.message || 'Có lỗi xảy ra', 'error');
    }
  };

  const handleConfirmPaymentSent = async () => {
    if (!activePaymentOrder?.id) return;
    const ipc = getIPC();
    if (!ipc) return;
    setAuthLoading(true);
    setAuthError(null);
    setAuthSuccess(null);
    try {
      const res = await ipc.invoke('license:confirmPaymentSent', { requestId: activePaymentOrder.id });
      if (res?.success) {
        setActivePaymentOrder(res.request || { ...activePaymentOrder, status: 'awaiting_approval' });
        setAuthSuccess(res.message);
        showToast('Đã gửi yêu cầu duyệt!', res.message, 'success');
      } else {
        setAuthError(res?.message || 'Không thể gửi xác nhận thanh toán.');
      }
    } catch (err: any) {
      setAuthError(err?.message || String(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    const ipc = getIPC();
    try {
      if (ipc?.copyToClipboard) await ipc.copyToClipboard(text);
      else if (ipc) await ipc.invoke('copy-clipboard', text);
      else await navigator.clipboard.writeText(text);
      showToast('Đã sao chép', `${label}: ${text}`, 'info');
    } catch {}
  };

  const handleUpgradeSubmit = async (planId: string) => {
    setAuthLoading(true);
    setAuthError(null);
    setAuthSuccess(null);
    const ipc = getIPC();
    if (!ipc) {
      setAuthLoading(false);
      setAuthError('Không thể kết nối tiến trình hệ thống.');
      return;
    }
    try {
      if (licenseStatus?.isAdmin) {
        const res = await ipc.invoke('license:upgrade', { planId });
        if (res && res.success) {
          showToast('Gia hạn thành công!', res.message, 'success');
          await fetchLicense();
          setShowAuthModal(false);
        } else {
          setAuthError(res?.message || 'Gia hạn thất bại.');
        }
        return;
      }
      const res = await ipc.invoke('license:createPaymentRequest', { planId });
      if (res && res.success && res.request) {
        setActivePaymentOrder(res.request);
        setAuthSuccess(res.message);
      } else {
        setAuthError(res?.message || 'Không thể tạo mã QR thanh toán.');
      }
    } catch (err: any) {
      setAuthError(err?.message || String(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleReinstallApp = async (appId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const ipc = getIPC();
    if (!ipc) return;

    // Verify license allows install
    let status = licenseStatus;
    if (!status) {
      try { status = await ipc.invoke('license:getStatus'); } catch {}
    }
    if (status && status.isExpired && !status.isAdmin) {
      showToast('Bản quyền đã hết hạn', 'Vui lòng gia hạn gói dịch vụ để cài đặt lại ứng dụng trên PC.', 'error');
      setAuthTab('upgrade');
      setShowAuthModal(true);
      return;
    }

    setLoadingApp(appId);
    // Optimistic UI
    setAppStatus(prev => ({
      ...prev,
      [appId]: { ...(prev[appId] || {}), id: appId, isInstalled: true, inControlPanel: true, desktopShortcutExists: true },
    }));
    try {
      const res = await ipc.invoke('app-manager:reinstall', appId);
      if (res && res.success) {
        showToast('Cài đặt lại thành công!', res.message || `Đã cài đặt lại ${appId.toUpperCase()} vào Windows & Control Panel`, 'success');
      } else {
        showToast('Cài lại thất bại', res?.message || 'Có lỗi xảy ra', 'error');
      }
    } catch (err: any) {
      showToast('Lỗi cài lại', err?.message || String(err), 'error');
    } finally {
      setLoadingApp(null);
      await fetchStatus();
    }
  };

  const handleLogout = async () => {
    const ipc = getIPC();
    if (ipc) {
      await ipc.invoke('license:logout');
      setActiveTab('home');
      setAdminUsers([]);
      aiConfigInitializedRef.current = false;
      aiConfigDirtyRef.current = false;
      setAiConfig({
        publicOllamaUrl: '',
        fallbackOllamaUrl: 'http://127.0.0.1:11434',
        accessToken: '',
        models: { word: 'Qwen3:8b', excel: 'Qwen3:8b', ai: 'Gemma4:12b', powerpoint: 'qwen3.5:9b' },
        temperatures: { word: 0.2, excel: 0.3, ai: 0.7, powerpoint: 0.5 },
        availableModels: ['Qwen3:8b', 'qwen3.5:9b', 'Gemma4:12b'],
      });
      setAiTestResult(null);
      setAiChatTestResult(null);
      setPaymentRequests([]);
      setActivePaymentOrder(null);
      showToast('Đã đăng xuất', 'Tài khoản đã được đăng xuất khỏi máy.', 'info');
      await fetchLicense();
    }
  };

  // Time-based greeting
  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Chào buổi sáng';
    if (hour < 18) return 'Chào buổi chiều';
    return 'Chào buổi tối';
  };

  const filteredTemplates = TEMPLATES.filter(t => {
    const matchApp = newFilter === 'all' || t.category === newFilter;
    const matchTopic = tplTopic === 'Tất cả' || t.topic === tplTopic;
    const q = (tplSearch || searchQuery).trim().toLowerCase();
    const matchSearch = !q || t.title.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q) || t.topic.toLowerCase().includes(q);
    return matchApp && matchTopic && matchSearch;
  });
  const tplTotalPages = Math.max(1, Math.ceil(filteredTemplates.length / tplPageSize));
  const safeTplPage = Math.min(tplPage, tplTotalPages);
  const tplStartIdx = (safeTplPage - 1) * tplPageSize;
  const pagedTemplates = filteredTemplates.slice(tplStartIdx, tplStartIdx + tplPageSize);

  const renderTemplateMiniPreview = (tpl: TemplateItem) => {
    const color = tpl.app === 'word' ? '#3b82f6' : tpl.app === 'excel' ? '#10b981' : '#f97316';
    const soft = tpl.app === 'word' ? 'rgba(59,130,246,0.14)' : tpl.app === 'excel' ? 'rgba(16,185,129,0.14)' : 'rgba(249,115,22,0.14)';
    const badgeLabel = tpl.app === 'word' ? 'W' : tpl.app === 'excel' ? 'X' : 'P';
    return (
      <div className="w-full h-24 rounded-xl p-2.5 flex items-center justify-center relative overflow-hidden" style={{ background: soft }}>
        {tpl.app === 'word' && (
          <div className="w-20 h-20 bg-white rounded-md shadow-sm border border-black/10 p-2 flex flex-col gap-1">
            <div className="h-1.5 w-11 rounded-full" style={{ background: color }} />
            <div className="h-1 w-14 rounded-full bg-slate-200" />
            <div className="h-1 w-12 rounded-full bg-slate-200" />
            <div className="h-4 w-full rounded bg-slate-100 border border-slate-200 mt-0.5" />
            <div className="h-1 w-10 rounded-full bg-slate-200" />
          </div>
        )}
        {tpl.app === 'excel' && (
          <div className="w-28 h-16 rounded-md shadow-sm border border-black/10 overflow-hidden grid grid-cols-4 grid-rows-4 gap-px bg-slate-200">
            <div style={{ background: color }} className="opacity-85" />
            <div style={{ background: color }} className="opacity-85" />
            <div style={{ background: color }} className="opacity-85" />
            <div style={{ background: color }} className="opacity-85" />
            <div className="bg-white" /><div className="bg-emerald-50" /><div className="bg-white" /><div className="bg-emerald-50" />
            <div className="bg-white" /><div className="bg-white" /><div className="bg-emerald-50" /><div className="bg-white" />
            <div className="bg-slate-50" /><div className="bg-slate-50" /><div className="bg-slate-50" /><div style={{ background: color }} className="opacity-35" />
          </div>
        )}
        {tpl.app === 'powerpoint' && (
          <div className="w-28 h-16 bg-white rounded-md shadow-sm border border-black/10 p-2 flex flex-col justify-between">
            <div className="flex items-center gap-1.5">
              <div className="w-6 h-6 rounded" style={{ background: color, opacity: 0.85 }} />
              <div className="flex-1 space-y-1">
                <div className="h-1.5 w-14 rounded-full" style={{ background: color, opacity: 0.7 }} />
                <div className="h-1 w-10 rounded-full bg-slate-200" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1">
              <div className="h-2.5 rounded bg-orange-100" />
              <div className="h-2.5 rounded bg-orange-100" />
              <div className="h-2.5 rounded bg-orange-200" />
            </div>
          </div>
        )}
        {tpl.badge && (
          <span className="absolute top-2 right-2 text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/95 shadow-sm" style={{ color }}>
            {tpl.badge}
          </span>
        )}
        <span className="absolute bottom-2 left-2 text-[10px] font-bold px-1.5 py-0.5 rounded text-white" style={{ background: color }}>
          {badgeLabel}
        </span>
      </div>
    );
  };

  const filteredRecent = recentDocs.filter(d =>
    d.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
    d.filePath.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const installedCount = Object.values(appStatus).filter((s: any) => s?.id !== 'suite' && (s?.isInstalled || s?.inControlPanel)).length;

  return (
    <div className="launcher-root flex h-screen bg-[#0f172a] text-slate-100 overflow-hidden font-sans select-none relative">
      {/* ── Sidebar ──────────────────────────────────────────────────────── */}
      <div className="w-64 bg-[#1e293b]/80 border-r border-slate-700/60 flex flex-col pt-6 pb-4 px-4 shadow-xl backdrop-blur-lg z-10">
        {/* Brand Logo */}
        <div className="flex items-center gap-3 px-3 mb-6">
          <IconLauncher size={42} className="drop-shadow-[0_2px_10px_rgba(56,189,248,0.35)]" />
          <div>
            <h1 className="text-lg font-extrabold bg-clip-text text-transparent bg-gradient-to-r from-cyan-400 via-sky-300 to-emerald-400">
              Talos Office
            </h1>
            <span className="text-[10px] text-cyan-300/80 font-semibold tracking-wider uppercase">T&amp;L Ecosystem</span>
          </div>
        </div>

        {/* User License & Subscription Status Card in Sidebar */}
        <div className="mb-5 p-3 rounded-2xl bg-gradient-to-b from-slate-800/90 to-slate-900/90 border border-slate-700/80 shadow-md">
          {licenseStatus?.isLoggedIn ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {licenseStatus.user?.avatarUrl ? (
                    <img
                      src={licenseStatus.user.avatarUrl}
                      alt={licenseStatus.user.fullName}
                      className="w-7 h-7 rounded-full object-cover border border-blue-400/50 shadow-sm"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-blue-500 to-indigo-500 flex items-center justify-center text-xs font-bold text-white shadow-sm">
                      {licenseStatus.user?.fullName?.charAt(0)?.toUpperCase() || 'U'}
                    </div>
                  )}
                  <div className="overflow-hidden">
                    <div className="text-xs font-bold text-white truncate max-w-[100px]" title={licenseStatus.user?.fullName}>
                      {licenseStatus.user?.fullName}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate max-w-[100px]" title={licenseStatus.user?.email}>
                      {licenseStatus.user?.email}
                    </div>
                  </div>
                </div>
                <button
                  onClick={handleLogout}
                  className="p-1 rounded-md text-slate-400 hover:text-red-400 hover:bg-slate-800 transition-colors"
                  title="Đăng xuất"
                >
                  <LogOut size={13} />
                </button>
              </div>

              {/* Plan Badge & Expiry Countdown */}
              <div className="pt-2 border-t border-slate-700/50 space-y-1.5">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Crown size={11} className="text-yellow-400" />
                    <span>Gói hiện tại:</span>
                  </span>
                  <span className={`font-bold px-1.5 py-0.5 rounded ${
                    licenseStatus.isExpired 
                      ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                      : licenseStatus.isTrial
                      ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                      : 'bg-gradient-to-r from-amber-500/20 to-yellow-500/20 text-yellow-300 border border-yellow-500/30'
                  }`}>
                    {licenseStatus.user?.planName}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Timer size={11} className={licenseStatus.isExpired ? 'text-red-400' : 'text-emerald-400'} />
                    <span>Thời hạn:</span>
                  </span>
                  <span className={`font-semibold ${
                    licenseStatus.isExpired 
                      ? 'text-red-400' 
                      : licenseStatus.timeRemaining?.days <= 1 
                      ? 'text-amber-400 animate-pulse' 
                      : 'text-emerald-400'
                  }`}>
                    {licenseStatus.timeRemaining?.formatted}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5 mt-1">
                  <button
                    onClick={() => setShowCertificateModal(true)}
                    className="py-1 px-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-[10px] font-bold flex items-center justify-center gap-1 transition-all"
                    title="Xem Giấy Chứng Nhận Bản Quyền của Tác giả Tạ Đức Tới"
                  >
                    <Award size={11} className="text-yellow-400" />
                    <span>Giấy Phép</span>
                  </button>

                  <button
                    onClick={() => { setActivePaymentOrder(null); setAuthError(null); setAuthSuccess(null); setAuthTab('upgrade'); setShowAuthModal(true); }}
                    className="py-1 px-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white text-[10px] font-bold flex items-center justify-center gap-1 transition-all shadow-sm"
                  >
                    <Zap size={11} />
                    <span>{!licenseStatus.canAccessApps ? 'Mua gói' : licenseStatus.isExpired ? 'Gia hạn' : 'Nâng cấp'}</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2 text-center py-1">
              <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-amber-400">
                <Sparkles size={14} />
                <span>Dùng thử 3 Ngày Miễn Phí</span>
              </div>
              <p className="text-[10px] text-slate-400 leading-tight">
                Đăng ký ngay để mở khóa toàn bộ tính năng và tự gỡ khi hết hạn.
              </p>
              <button
                onClick={() => { setAuthTab('register'); setShowAuthModal(true); }}
                className="w-full py-1.5 px-2 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-bold transition-all shadow-md shadow-blue-500/20 flex items-center justify-center gap-1"
              >
                <User size={13} />
                <span>Đăng ký / Đăng nhập</span>
              </button>
            </div>
          )}
        </div>
        
        {/* Navigation Menu */}
        <nav className="flex-1 space-y-1.5">
          <button
            onClick={() => setActiveTab('home')}
            className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl font-medium text-sm transition-all ${
              activeTab === 'home' 
                ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30 shadow-sm' 
                : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
            }`}
          >
            <IconFileText size={18} className={activeTab === 'home' ? 'text-blue-400' : 'text-slate-400'} />
            <span>Trang chủ</span>
          </button>

          <button
            onClick={() => setActiveTab('apps')}
            className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl font-medium text-sm transition-all ${
              activeTab === 'apps' 
                ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30 shadow-sm' 
                : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
            }`}
          >
            <div className="flex items-center gap-3">
              <Laptop size={18} className={activeTab === 'apps' ? 'text-blue-400' : 'text-slate-400'} />
              <span>Cài đặt App PC</span>
            </div>
            {installedCount > 0 && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 font-bold border border-blue-500/30">
                {installedCount} đã cài
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('new')}
            className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl font-medium text-sm transition-all ${
              activeTab === 'new' 
                ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30 shadow-sm' 
                : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
            }`}
          >
            <IconPlus size={18} className={activeTab === 'new' ? 'text-blue-400' : 'text-slate-400'} />
            <span>Tạo mới</span>
          </button>

          <button
            onClick={() => { setActiveTab('open'); void fetchCloudDocs(); }}
            className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl font-medium text-sm transition-all ${
              activeTab === 'open' 
                ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30 shadow-sm' 
                : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
            }`}
          >
            <IconFolderOpen size={18} className={activeTab === 'open' ? 'text-blue-400' : 'text-slate-400'} />
            <span>Mở tệp</span>
          </button>

          {/* Admin Management Navigation Button */}
          {licenseStatus?.isAdmin && (
            <button
              onClick={() => { setActiveTab('admin'); void fetchAdminUsers(); void fetchPaymentRequests(); }}
              className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl font-medium text-sm transition-all ${
                activeTab === 'admin' 
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30 shadow-sm' 
                  : 'text-amber-400 hover:bg-amber-500/10'
              }`}
            >
              <div className="flex items-center gap-3">
                <ShieldCheck size={18} className="text-amber-400" />
                <span className="font-bold">Quản trị & Duyệt</span>
              </div>
              {(() => {
                const pendingUsersCount = adminUsers.filter((u: any) => u.status === 'pending').length;
                const pendingPaymentsCount = paymentRequests.filter((p: any) => p.status === 'awaiting_approval').length;
                const totalPending = pendingUsersCount + pendingPaymentsCount;
                return totalPending > 0 ? (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500 text-white font-extrabold animate-pulse">
                    {totalPending} chờ
                  </span>
                ) : null;
              })()}
            </button>
          )}
        </nav>

        {/* Windows Control Panel Quick Action */}
        <div className="mb-2 p-2.5 rounded-xl bg-slate-800/40 border border-slate-700/50 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <ShieldCheck size={13} className="text-emerald-400" />
              <span>Windows Control Panel</span>
            </span>
          </div>
          <button
            onClick={handleOpenControlPanel}
            className="w-full py-1.5 px-2 rounded-lg bg-slate-700/60 hover:bg-slate-700 text-slate-200 hover:text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-all border border-slate-600/40 shadow-sm"
          >
            <Monitor size={12} />
            <span>Mở Control Panel (Programs)</span>
          </button>
        </div>

        {/* Settings button */}
        <button
          onClick={openSettings}
          className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl font-medium text-xs text-slate-400 hover:text-white hover:bg-slate-800/60 transition-all border border-transparent hover:border-slate-700/50"
        >
          <IconSettings size={16} />
          <span>Cài đặt Talos Office</span>
        </button>
      </div>

      {/* ── Main Content Area ────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col bg-gradient-to-br from-[#0f172a] via-[#131d35] to-[#0b1120] overflow-y-auto">
        {/* Top Header */}
        <div className="min-h-[56px] py-2 border-b border-slate-800/80 flex items-center justify-between gap-4 px-6 backdrop-blur-md sticky top-0 z-20 bg-[#0f172a]/70">
          <div className="flex items-center gap-3 flex-1 min-w-[160px] max-w-xs">
            <div className="relative w-full">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Tìm kiếm mẫu, tài liệu..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700/60 text-slate-200 placeholder-slate-400 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/50 transition-all"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Header License Pill */}
            {licenseStatus?.isLoggedIn ? (
              <>
                <button
                  onClick={() => setShowCertificateModal(true)}
                  className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-amber-500/15 to-yellow-500/15 hover:from-amber-500/25 hover:to-yellow-500/25 border border-yellow-500/40 text-yellow-300 text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm shadow-amber-500/10 whitespace-nowrap shrink-0"
                  title="Xem Giấy Chứng Nhận Bản Quyền - Tác giả Tạ Đức Tới"
                >
                  <Award size={14} className="text-yellow-400 shrink-0" />
                  <span>Giấy Phép: TẠ ĐỨC TỚI</span>
                </button>

                <div 
                  onClick={() => { setActivePaymentOrder(null); setAuthError(null); setAuthSuccess(null); setAuthTab('upgrade'); setShowAuthModal(true); }}
                  className="cursor-pointer px-3 py-1.5 rounded-full bg-slate-800/90 hover:bg-slate-700 border border-slate-700 flex items-center gap-1.5 text-xs transition-all whitespace-nowrap shrink-0"
                  title={`${licenseStatus.user?.planName || ''} • ${licenseStatus.timeRemaining?.formatted || ''}`}
                >
                  <Crown size={13} className={`shrink-0 ${licenseStatus.isExpired ? 'text-red-400' : 'text-yellow-400'}`} />
                  <span className="font-semibold text-slate-200 hidden xl:inline">{licenseStatus.user?.planName}</span>
                  <span className="text-slate-500 hidden xl:inline">•</span>
                  <span className={`font-mono text-[11px] font-bold ${
                    licenseStatus.isExpired ? 'text-red-400' : 'text-emerald-400'
                  }`}>
                    {licenseStatus.timeRemaining?.formatted}
                  </span>
                </div>
              </>
            ) : (
              <button
                onClick={() => { setAuthTab('register'); setShowAuthModal(true); }}
                className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-xs font-bold hover:from-emerald-500 hover:to-teal-500 transition-all shadow-md shadow-emerald-500/20 flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Sparkles size={13} className="shrink-0" />
                <span>Đăng ký Dùng thử 3 Ngày</span>
              </button>
            )}

            <button 
              onClick={handleOpenControlPanel}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold transition-all border border-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Monitor size={13} className="text-blue-400 shrink-0" />
              <span>Control Panel</span>
            </button>

            <button 
              onClick={() => handleLaunchApp('ai')}
              className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 text-white text-xs font-semibold hover:from-purple-500 hover:to-indigo-500 transition-all shadow-md shadow-purple-500/20 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Sparkles size={13} className="shrink-0" />
              <span>Copilot AI</span>
            </button>
          </div>
        </div>

        {/* Pending Approval Warning Banner */}
        {licenseStatus?.isLoggedIn && licenseStatus?.isPendingApproval && (
          <div className="bg-amber-500/15 border-b border-amber-500/30 px-8 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3 text-xs text-amber-200">
              <Clock size={20} className="text-amber-400 flex-shrink-0 animate-spin" />
              <div>
                <div className="font-bold text-sm text-amber-300">Tài khoản đang CHỜ QUẢN TRỊ VIÊN PHÊ DUYỆT</div>
                <div className="text-xs text-amber-200/80 mt-0.5">
                  Tài khoản ({licenseStatus.user?.email}) đã đăng ký thành công. Vui lòng liên hệ quản trị viên để được duyệt trước khi mở và sử dụng các ứng dụng.
                </div>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-xs font-semibold border border-amber-500/40"
            >
              Đổi tài khoản khác
            </button>
          </div>
        )}

        {/* Expired Warning Banner if applicable */}
        {licenseStatus?.isExpired && licenseStatus?.isLoggedIn && !licenseStatus?.isPendingApproval && (
          <div className="bg-red-500/15 border-b border-red-500/30 px-8 py-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2.5 text-xs text-red-200">
              <ShieldAlert size={16} className="text-red-400 flex-shrink-0" />
              <span>
                <strong>Bản quyền đã hết hạn:</strong> Các ứng dụng PC đã được tự động gỡ cài đặt. Vui lòng gia hạn gói để tiếp tục sử dụng Talos Office!
              </span>
            </div>
            <button
              onClick={() => { setActivePaymentOrder(null); setAuthError(null); setAuthSuccess(null); setAuthTab('upgrade'); setShowAuthModal(true); }}
              className="px-3 py-1 rounded-md bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition-all shadow-sm flex items-center gap-1"
            >
              <Zap size={12} />
              <span>Gia hạn ngay</span>
            </button>
          </div>
        )}

        {/* ── TAB 1: HOME ────────────────────────────────────────────────── */}
        {activeTab === 'home' && (
          <div className="p-8 max-w-6xl w-full mx-auto space-y-10">
            {licenseStatus?.isLoggedIn && !licenseStatus?.canAccessApps && !licenseStatus?.isAdmin && (
              <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-yellow-500/15 border border-amber-500/40 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    <Crown size={20} />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-amber-200">
                      Tài khoản của bạn chưa có bản quyền hoạt động
                    </div>
                    <div className="text-xs text-slate-300">
                      Chọn gói bản quyền (chỉ từ 99.000 VNĐ) để mở khóa Word, Excel, PowerPoint &amp; AI.
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => { setActivePaymentOrder(null); setAuthError(null); setAuthSuccess(null); setAuthTab('upgrade'); setShowAuthModal(true); }}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 text-xs font-extrabold shadow-md flex items-center gap-1.5"
                >
                  <Zap size={14} />
                  <span>Xem bảng giá &amp; Mua gói</span>
                </button>
              </div>
            )}
            {/* Hero Welcome */}
            <div className="flex items-end justify-between">
              <div>
                <h2 className="text-3xl font-bold tracking-tight text-white">
                  {getGreeting()}, <span className="text-blue-400 font-extrabold">{licenseStatus?.user?.fullName || 'Talos Office'}</span>
                </h2>
                <p className="text-slate-400 text-sm mt-1">Cài đặt từng ứng dụng độc lập vào PC để sử dụng như phần mềm máy tính</p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveTab('apps')}
                  className="px-3.5 py-2 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 text-xs font-semibold border border-blue-500/30 transition-all flex items-center gap-2"
                >
                  <Package size={14} />
                  <span>Quản lý Ứng dụng & Control Panel</span>
                </button>
              </div>
            </div>

            {/* App Launch & Download Cards */}
            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                  <span>Ứng dụng Độc lập (Standalone Apps)</span>
                </h3>
                <span className="text-xs text-slate-500">Bấm "Cài vào PC" để hiện trong Control Panel & Màn hình Desktop</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {APPS_LIST.map((app) => {
                  const Icon = app.icon;
                  const isInstalled = appStatus[app.id]?.isInstalled || appStatus[app.id]?.inControlPanel;
                  const isLoading = loadingApp === app.id || loadingApp === 'all';

                  return (
                    <div 
                      key={app.id}
                      className="group relative p-5 rounded-2xl bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 hover:border-slate-500 transition-all duration-200 shadow-lg flex flex-col justify-between"
                    >
                      <div>
                        {/* Header icon & badge */}
                        <div className="flex items-center justify-between mb-4">
                          <div className={`p-3 rounded-xl ${app.color} border group-hover:scale-105 transition-transform`}>
                            <Icon size={32} />
                          </div>
                          <div className="flex flex-col items-end gap-1">
                            <span className={`text-[11px] font-semibold ${app.textColor}/90 ${app.badgeBg} px-2.5 py-0.5 rounded-full border ${app.badgeBorder}`}>
                              {app.ext}
                            </span>
                            {isInstalled ? (
                              <span className="text-[10px] text-emerald-400 font-semibold flex items-center gap-1">
                                <CheckCircle2 size={11} /> Đã cài PC
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-400">Chưa cài vào máy</span>
                            )}
                          </div>
                        </div>

                        {/* App info */}
                        <h4 className="font-bold text-base text-white group-hover:text-blue-400 transition-colors">
                          {app.title}
                        </h4>
                        <p className="text-slate-400 text-xs mt-1 leading-relaxed">
                          {app.desc}
                        </p>
                      </div>

                      {/* Action Buttons */}
                      <div className="pt-4 mt-4 border-t border-slate-700/50 space-y-2">
                        {/* Open Button */}
                        <button
                          onClick={() => handleLaunchApp(app.id)}
                          className="w-full py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all shadow-md shadow-blue-600/20 flex items-center justify-center gap-1.5"
                        >
                          <span>Mở ứng dụng</span>
                          <ArrowRight size={13} />
                        </button>

                        {/* Install / Download to PC Button */}
                        <div className="flex items-center gap-2">
                          {isInstalled ? (
                            <button
                              onClick={(e) => handleUninstallApp(app.id, e)}
                              disabled={isLoading}
                              className="flex-1 py-1.5 px-2.5 rounded-lg bg-slate-700/50 hover:bg-red-500/20 text-slate-300 hover:text-red-400 text-[11px] font-medium transition-all border border-slate-600/40 hover:border-red-500/30 flex items-center justify-center gap-1"
                              title="Gỡ cài đặt khỏi Windows & Control Panel"
                            >
                              <Trash2 size={12} />
                              <span>Gỡ cài đặt</span>
                            </button>
                          ) : licenseStatus?.isLoggedIn && !licenseStatus?.isExpired && !licenseStatus?.isPendingApproval ? (
                            // License valid, app not installed → show reinstall if was previously uninstalled, or fresh install
                            <button
                              onClick={(e) => handleInstallApp(app.id, e)}
                              disabled={isLoading}
                              className="flex-1 py-1.5 px-2.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 text-[11px] font-semibold transition-all border border-emerald-500/30 flex items-center justify-center gap-1"
                            >
                              {isLoading ? (
                                <RefreshCw size={12} className="animate-spin" />
                              ) : (
                                <Download size={12} />
                              )}
                              <span>Cài đặt vào PC</span>
                            </button>
                          ) : licenseStatus?.isLoggedIn && licenseStatus?.isExpired && !licenseStatus?.isAdmin ? (
                            // Expired — show upgrade prompt inline
                            <button
                              onClick={() => { setActivePaymentOrder(null); setAuthError(null); setAuthSuccess(null); setAuthTab('upgrade'); setShowAuthModal(true); }}
                              className="flex-1 py-1.5 px-2.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-400 text-[11px] font-semibold transition-all border border-red-500/30 flex items-center justify-center gap-1"
                            >
                              <Zap size={12} />
                              <span>Gia hạn để cài lại</span>
                            </button>
                          ) : (
                            <button
                              onClick={(e) => handleInstallApp(app.id, e)}
                              disabled={isLoading}
                              className="flex-1 py-1.5 px-2.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 text-[11px] font-semibold transition-all border border-emerald-500/30 flex items-center justify-center gap-1"
                            >
                              {isLoading ? (
                                <RefreshCw size={12} className="animate-spin" />
                              ) : (
                                <Download size={12} />
                              )}
                              <span>Cài đặt vào PC</span>
                            </button>
                          )}

                          <button
                            onClick={(e) => handleDownloadInstaller(app.id, e)}
                            className="p-1.5 rounded-lg bg-slate-700/50 hover:bg-slate-700 text-slate-300 hover:text-white text-[11px] transition-all border border-slate-600/40"
                            title="Tải bộ cài đặt độc lập (.exe/.cmd) về máy"
                          >
                            <FolderDown size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Recent Files Table */}
            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                  <Clock size={16} />
                  <span>Tài liệu gần đây</span>
                </h3>
                <div className="flex items-center gap-3">
                  {recentDocs.length > 0 && (
                    <button
                      onClick={() => void handleClearRecentDocs()}
                      className="text-xs font-medium text-slate-400 hover:text-red-400 transition-colors"
                    >
                      Xóa lịch sử
                    </button>
                  )}
                  <button 
                    onClick={openNativeFileDialog}
                    className="text-xs font-semibold text-blue-400 hover:text-blue-300 flex items-center gap-1 transition-colors"
                  >
                    <span>Mở từ máy tính</span>
                    <ExternalLink size={12} />
                  </button>
                </div>
              </div>

              <div className="bg-slate-800/40 rounded-2xl border border-slate-700/60 overflow-hidden divide-y divide-slate-700/40">
                {filteredRecent.length === 0 ? (
                  <div className="p-8 text-center space-y-2">
                    <p className="text-sm text-slate-300 font-medium">
                      {searchQuery ? 'Không tìm thấy tài liệu phù hợp' : 'Chưa có tài liệu nào được mở gần đây'}
                    </p>
                    <p className="text-xs text-slate-500">
                      Khi bạn mở file từ Windows Explorer hoặc bấm "Mở từ máy tính", tài liệu sẽ tự động hiện tại đây.
                    </p>
                  </div>
                ) : (
                  filteredRecent.map(doc => (
                    <div 
                      key={doc.id}
                      onClick={() => handleLaunchApp(doc.app, doc.filePath)}
                      title={doc.filePath}
                      className="p-4 flex items-center justify-between hover:bg-slate-800/80 transition-colors cursor-pointer group gap-4"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="p-2 rounded-lg bg-slate-800 border border-slate-700 shrink-0">
                          {doc.app === 'word' && <IconWord size={20} />}
                          {doc.app === 'excel' && <IconExcel size={20} />}
                          {doc.app === 'powerpoint' && <IconPowerpoint size={20} />}
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-slate-200 group-hover:text-blue-400 transition-colors truncate">
                            {doc.title}
                          </div>
                          <div className="text-xs text-slate-400 mt-0.5 flex items-center gap-2 truncate">
                            <span>{formatRelativeTime(doc.openedAt)}</span>
                            <span>•</span>
                            <span>{doc.size}</span>
                            <span className="hidden sm:inline text-slate-500 truncate max-w-[320px]">• {doc.filePath}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={(e) => void handleRemoveRecentDoc(doc.filePath, e)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-slate-700/70 opacity-0 group-hover:opacity-100 transition-all"
                          title="Xóa khỏi danh sách gần đây"
                        >
                          <Trash2 size={14} />
                        </button>
                        <ArrowRight size={16} className="text-slate-500 group-hover:text-slate-300 transition-all opacity-0 group-hover:opacity-100 group-hover:translate-x-1" />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── TAB 2: APPS MANAGER ────────────────────────────────────────── */}
        {activeTab === 'apps' && (
          <div className="p-8 max-w-6xl w-full mx-auto space-y-8">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-bold text-white flex items-center gap-3">
                  <Laptop size={28} className="text-blue-400" />
                  <span>Quản lý Ứng dụng Máy tính & Control Panel</span>
                </h2>
                <p className="text-slate-400 text-sm mt-1">
                  Cài đặt, quản lý và gỡ cài đặt các ứng dụng Talos Office như một phần mềm Windows chuẩn mực.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={handleInstallAll}
                  disabled={loadingApp !== null}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-bold transition-all shadow-lg shadow-blue-500/20 flex items-center gap-2"
                >
                  <Download size={15} />
                  <span>Cài đặt tất cả ({APPS_LIST.length} ứng dụng)</span>
                </button>
              </div>
            </div>

            {/* Apps Detailed Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {APPS_LIST.map((app) => {
                const Icon = app.icon;
                const status = appStatus[app.id];
                const isInstalled = status?.isInstalled || status?.inControlPanel;
                const isLoading = loadingApp === app.id || loadingApp === 'all';

                return (
                  <div 
                    key={app.id}
                    className="p-6 rounded-2xl bg-slate-800/50 border border-slate-700/60 hover:border-slate-600 transition-all flex flex-col justify-between space-y-6"
                  >
                    <div className="flex items-start gap-4">
                      <div className={`p-3.5 rounded-2xl ${app.color} border`}>
                        <Icon size={36} />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <h3 className="font-bold text-lg text-white">{app.title}</h3>
                          <span className={`text-[11px] font-semibold ${app.textColor} ${app.badgeBg} px-2.5 py-0.5 rounded-full border ${app.badgeBorder}`}>
                            {app.ext}
                          </span>
                        </div>
                        <p className="text-slate-400 text-xs mt-1 leading-relaxed">{app.desc}</p>
                        
                        <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-slate-400">
                          <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700/80">
                            Dung lượng: {app.size}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700/80">
                            Định dạng: {app.fileExts}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-700/40 flex items-center justify-between text-xs">
                      <div className="space-y-0.5">
                        <div className="text-slate-300 font-medium">Trạng thái tích hợp Windows:</div>
                        <div className="flex items-center gap-3 text-[11px]">
                          <span className={status?.inControlPanel ? 'text-emerald-400 font-semibold' : 'text-slate-500'}>
                            • Control Panel: {status?.inControlPanel ? 'Đã đăng ký' : 'Chưa'}
                          </span>
                          <span className={status?.desktopShortcutExists ? 'text-emerald-400 font-semibold' : 'text-slate-500'}>
                            • Desktop Shortcut: {status?.desktopShortcutExists ? 'Có' : 'Không'}
                          </span>
                        </div>
                      </div>

                      {isInstalled ? (
                        <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30 text-[11px] flex items-center gap-1">
                          <CheckCircle2 size={12} /> Đã cài đặt
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full bg-slate-700/40 text-slate-400 font-medium border border-slate-700 text-[11px]">
                          Chưa cài đặt
                        </span>
                      )}
                    </div>

                    {/* Action buttons */}
                    <div className="flex items-center gap-3 pt-2">
                      <button
                        onClick={() => handleLaunchApp(app.id)}
                        className="flex-1 py-2 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all shadow-md shadow-blue-600/20 flex items-center justify-center gap-2"
                      >
                        <span>Mở ứng dụng</span>
                        <ArrowRight size={14} />
                      </button>

                      {isInstalled ? (
                        <button
                          onClick={(e) => handleUninstallApp(app.id, e)}
                          disabled={isLoading}
                          className="py-2 px-4 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-semibold transition-all border border-red-500/30 flex items-center gap-1.5"
                        >
                          <Trash2 size={13} />
                          <span>Gỡ cài đặt</span>
                        </button>
                      ) : licenseStatus?.isLoggedIn && !licenseStatus?.isExpired && !licenseStatus?.isPendingApproval ? (
                        // Valid license, not installed → Install or Reinstall
                        <button
                          onClick={(e) => handleInstallApp(app.id, e)}
                          disabled={isLoading}
                          className="py-2 px-4 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 text-xs font-bold transition-all border border-emerald-500/30 flex items-center gap-1.5"
                        >
                          {isLoading ? <RefreshCw size={13} className="animate-spin" /> : <Download size={13} />}
                          <span>Cài đặt vào PC</span>
                        </button>
                      ) : licenseStatus?.isLoggedIn && licenseStatus?.isExpired && !licenseStatus?.isAdmin ? (
                        // Expired → prompt to renew first
                        <button
                          onClick={() => { setActivePaymentOrder(null); setAuthError(null); setAuthSuccess(null); setAuthTab('upgrade'); setShowAuthModal(true); }}
                          className="py-2 px-4 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-400 text-xs font-bold transition-all border border-red-500/30 flex items-center gap-1.5"
                        >
                          <Zap size={13} />
                          <span>Gia hạn để cài lại</span>
                        </button>
                      ) : (
                        <button
                          onClick={(e) => handleInstallApp(app.id, e)}
                          disabled={isLoading}
                          className="py-2 px-4 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 text-xs font-bold transition-all border border-emerald-500/30 flex items-center gap-1.5"
                        >
                          {isLoading ? <RefreshCw size={13} className="animate-spin" /> : <Download size={13} />}
                          <span>Cài đặt vào PC</span>
                        </button>
                      )}

                      <button
                        onClick={(e) => handleDownloadInstaller(app.id, e)}
                        className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs transition-all border border-slate-700"
                        title="Tạo bộ cài đặt standalone (.exe/.cmd)"
                      >
                        <FolderDown size={16} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── TAB 3: NEW TEMPLATES (36 Mẫu + Lọc + Phân Trang) ────────────── */}
        {activeTab === 'new' && (
          <div className="p-8 max-w-6xl w-full mx-auto space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold text-white">Tạo tài liệu mới</h2>
                <p className="text-slate-400 text-sm mt-1">
                  Chọn từ {TEMPLATES.length} mẫu tài liệu Việt hóa được thiết kế sẵn hoặc bắt đầu với trang trắng.
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={tplSearch}
                  onChange={(e) => { setTplSearch(e.target.value); setTplPage(1); }}
                  placeholder="Tìm mẫu (CV, hợp đồng, KPI...)"
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* App Filter Pills + Page Size */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div className="flex gap-2 flex-wrap">
                {(['all', 'word', 'excel', 'powerpoint'] as const).map(tab => {
                  const count = tab === 'all' ? TEMPLATES.length : TEMPLATES.filter(t => t.app === tab).length;
                  return (
                    <button
                      key={tab}
                      onClick={() => { setNewFilter(tab); setTplPage(1); }}
                      className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
                        newFilter === tab
                          ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                          : 'bg-slate-800/80 text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      {tab === 'all' && `Tất cả mẫu (${count})`}
                      {tab === 'word' && `Tài liệu Word (${count})`}
                      {tab === 'excel' && `Bảng tính Excel (${count})`}
                      {tab === 'powerpoint' && `Bài thuyết trình PPT (${count})`}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span>Mỗi trang:</span>
                <select
                  value={tplPageSize}
                  onChange={(e) => { setTplPageSize(Number(e.target.value)); setTplPage(1); }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value={8}>8 mẫu</option>
                  <option value={12}>12 mẫu</option>
                  <option value={16}>16 mẫu</option>
                </select>
              </div>
            </div>

            {/* Topic Chips */}
            <div className="flex flex-wrap gap-2">
              {TEMPLATE_TOPICS.map(topic => (
                <button
                  key={topic}
                  onClick={() => { setTplTopic(topic); setTplPage(1); }}
                  className={`px-3 py-1 rounded-full text-xs font-medium border transition-all ${
                    tplTopic === topic
                      ? 'bg-blue-500/20 text-blue-300 border-blue-500/50'
                      : 'bg-transparent text-slate-400 border-slate-700/80 hover:text-slate-200 hover:border-slate-500'
                  }`}
                >
                  {topic}
                </button>
              ))}
            </div>

            {/* Templates Grid */}
            {pagedTemplates.length === 0 ? (
              <div className="p-12 rounded-2xl border border-dashed border-slate-700 bg-slate-800/30 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-200">Không tìm thấy mẫu phù hợp</p>
                <p className="text-xs text-slate-400">Thử từ khóa khác hoặc bấm xóa bộ lọc.</p>
                <button
                  onClick={() => { setNewFilter('all'); setTplTopic('Tất cả'); setTplSearch(''); setTplPage(1); }}
                  className="mt-2 px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
                >
                  Xóa bộ lọc
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {pagedTemplates.map(template => {
                  const appColor = template.app === 'word' ? 'text-blue-400' : template.app === 'excel' ? 'text-emerald-400' : 'text-orange-400';
                  const appShort = template.app === 'word' ? 'Word' : template.app === 'excel' ? 'Excel' : 'PPT';
                  return (
                    <div
                      key={template.id}
                      onClick={() => setPreviewTemplate(template)}
                      className="p-3.5 rounded-2xl bg-slate-800/55 hover:bg-slate-800 border border-slate-700/60 hover:border-blue-500/60 transition-all cursor-pointer group flex flex-col gap-3 shadow-lg"
                    >
                      {renderTemplateMiniPreview(template)}
                      <div className="flex-1 flex flex-col gap-1.5 min-w-0">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-slate-400 font-medium">{template.topic}</span>
                          <span className={`font-bold ${appColor}`}>{appShort}</span>
                        </div>
                        <h4 className="font-bold text-sm text-slate-100 group-hover:text-blue-400 transition-colors leading-snug">
                          {template.title}
                        </h4>
                        <p className="text-slate-400 text-xs leading-relaxed">
                          {template.desc}
                        </p>
                      </div>

                      <div className="flex items-center justify-between text-xs font-semibold text-blue-400 group-hover:text-blue-300 pt-2 border-t border-slate-700/40">
                        <span>Xem &amp; sử dụng</span>
                        <ArrowRight size={13} className="transition-transform group-hover:translate-x-1" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Pagination Footer */}
            {filteredTemplates.length > 0 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-slate-800">
                <div className="text-xs text-slate-400">
                  Hiển thị <strong className="text-slate-200">{tplStartIdx + 1}–{Math.min(filteredTemplates.length, tplStartIdx + pagedTemplates.length)}</strong> trong tổng <strong className="text-slate-200">{filteredTemplates.length}</strong> mẫu (Trang {safeTplPage}/{tplTotalPages})
                </div>
                <div className="flex items-center gap-1.5 flex-wrap justify-center">
                  <button
                    disabled={safeTplPage <= 1}
                    onClick={() => setTplPage(p => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1"
                  >
                    <ChevronLeft size={13} />
                    <span>Trước</span>
                  </button>
                  {Array.from({ length: tplTotalPages }, (_, i) => i + 1).map(p => (
                    <button
                      key={p}
                      onClick={() => setTplPage(p)}
                      className={`w-8 h-8 rounded-lg text-xs font-bold border transition-all ${
                        p === safeTplPage
                          ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                          : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                  <button
                    disabled={safeTplPage >= tplTotalPages}
                    onClick={() => setTplPage(p => Math.min(tplTotalPages, p + 1))}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1"
                  >
                    <span>Sau</span>
                    <ChevronRight size={13} />
                  </button>
                </div>
              </div>
            )}

            {/* Quick Preview Modal */}
            {previewTemplate && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
                onClick={() => setPreviewTemplate(null)}
              >
                <div
                  className="w-full max-w-lg rounded-2xl bg-[#1e293b] border border-slate-700 shadow-2xl overflow-hidden"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="p-5 bg-slate-900/60 border-b border-slate-700/80">
                    {renderTemplateMiniPreview(previewTemplate)}
                  </div>
                  <div className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30">
                            {previewTemplate.app === 'word' ? 'Tài liệu Word' : previewTemplate.app === 'excel' ? 'Bảng tính Excel' : 'Bài thuyết trình PPT'}
                          </span>
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full border border-slate-600 text-slate-300">
                            {previewTemplate.topic}
                          </span>
                        </div>
                        <h3 className="text-lg font-bold text-white">{previewTemplate.title}</h3>
                      </div>
                      <button
                        onClick={() => setPreviewTemplate(null)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                      >
                        <X size={16} />
                      </button>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{previewTemplate.desc}</p>
                    <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-700/70 space-y-1 text-xs">
                      <div className="font-semibold text-slate-200 mb-1">Nội dung có sẵn trong mẫu:</div>
                      {previewTemplate.sections.map((s, idx) => (
                        <div key={idx} className="text-slate-400">• {s}</div>
                      ))}
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-2">
                      <button
                        onClick={() => setPreviewTemplate(null)}
                        className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-600 text-slate-300 hover:bg-slate-800"
                      >
                        Đóng
                      </button>
                      <button
                        onClick={() => {
                          const tpl = previewTemplate;
                          setPreviewTemplate(null);
                          handleLaunchApp(tpl.app, undefined, tpl.id.endsWith('_blank') ? undefined : tpl.id);
                        }}
                        className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5 shadow-md"
                      >
                        <span>Sử dụng mẫu này</span>
                        <ArrowRight size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── TAB 4: OPEN FILE ───────────────────────────────────────────── */}
        {activeTab === 'open' && (
          <div className="launcher-main-pane p-8 max-w-4xl w-full mx-auto space-y-8">
            <div>
              <h2 className="text-2xl font-bold text-white">Mở tệp từ thiết bị</h2>
              <p className="text-slate-400 text-sm mt-1">Duyệt qua các ổ đĩa trên máy tính hoặc kéo thả tệp vào đây để chỉnh sửa.</p>
            </div>

            {/* Big Drop/Browse Zone */}
            <div
              onClick={openNativeFileDialog}
              onDragEnter={handleFileDragEnter}
              onDragOver={handleFileDragOver}
              onDragLeave={handleFileDragLeave}
              onDrop={handleFileDrop}
              className={`p-12 rounded-3xl border-2 border-dashed transition-all text-center cursor-pointer group flex flex-col items-center justify-center space-y-4 ${
                isDraggingFile
                  ? 'border-blue-400 bg-blue-500/15 ring-2 ring-blue-500/40 scale-[1.01] shadow-xl shadow-blue-500/20'
                  : 'border-slate-700/80 hover:border-blue-500/60 bg-slate-800/30 hover:bg-slate-800/50'
              }`}
            >
              <div className={`p-4 rounded-2xl text-blue-400 transition-transform border border-blue-500/20 shadow-lg shadow-blue-500/10 ${
                isDraggingFile ? 'bg-blue-500/25 scale-110' : 'bg-blue-500/10 group-hover:scale-110'
              }`}>
                <Upload size={36} />
              </div>
              <div>
                <h3 className={`text-base font-bold transition-colors ${isDraggingFile ? 'text-blue-300' : 'text-white group-hover:text-blue-400'}`}>
                  {isDraggingFile ? 'Thả tệp vào đây để mở ngay' : 'Kéo thả hoặc bấm để chọn tệp tài liệu từ máy tính'}
                </h3>
                <p className="text-slate-400 text-xs mt-1">
                  Hỗ trợ: .docx, .doc, .xlsx, .xls, .csv, .pptx, .ppt, .pdf, .txt, .md, .rtf
                </p>
              </div>
              <button
                type="button"
                className="px-5 py-2 rounded-xl bg-blue-600 group-hover:bg-blue-500 text-white text-xs font-bold transition-all shadow-md"
              >
                Duyệt thư mục máy tính
              </button>
            </div>

            {/* Cloud Documents Section */}
            <div className="p-6 rounded-2xl bg-slate-800/40 border border-slate-700/60 space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-400 border border-cyan-500/30">
                    <Globe size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Tài liệu đám mây (Cloud Documents)</h3>
                    <p className="text-[11px] text-slate-400">Đồng bộ từ Talos Office Cloud API</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void fetchCloudDocs()}
                  disabled={cloudLoading}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 flex items-center gap-1.5 transition-all disabled:opacity-60"
                >
                  <RefreshCw size={13} className={cloudLoading ? 'animate-spin' : ''} />
                  <span>Làm mới</span>
                </button>
              </div>

              {cloudLoading ? (
                <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-400">
                  <RefreshCw size={14} className="animate-spin text-cyan-400" />
                  <span>Đang tải tài liệu đám mây...</span>
                </div>
              ) : cloudError ? (
                <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-700/60 space-y-3">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="text-xs text-slate-300 flex items-center gap-2">
                      <AlertTriangle size={14} className="text-amber-400 shrink-0" />
                      <span>{cloudError}</span>
                    </div>
                    {cloudNeedsAuth && (
                      <button
                        type="button"
                        onClick={() => { setShowCloudSignIn((v) => !v); setCloudAuthError(null); }}
                        className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition-all"
                      >
                        {showCloudSignIn ? 'Ẩn đăng nhập' : 'Đăng nhập Cloud API'}
                      </button>
                    )}
                  </div>
                  {cloudNeedsAuth && showCloudSignIn && (
                    <form onSubmit={handleCloudSignIn} className="pt-2 border-t border-slate-800 space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="email"
                          value={cloudEmail}
                          onChange={(e) => setCloudEmail(e.target.value)}
                          placeholder="Email Cloud API"
                          className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                        />
                        <input
                          type="password"
                          value={cloudPassword}
                          onChange={(e) => setCloudPassword(e.target.value)}
                          placeholder="Mật khẩu"
                          className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                        />
                      </div>
                      {cloudAuthError && (
                        <div className="text-[11px] text-red-400">{cloudAuthError}</div>
                      )}
                      <button
                        type="submit"
                        disabled={cloudAuthLoading}
                        className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-60 transition-all"
                      >
                        {cloudAuthLoading ? 'Đang kết nối...' : 'Kết nối & Đồng bộ'}
                      </button>
                    </form>
                  )}
                </div>
              ) : cloudDocs.length === 0 ? (
                <div className="p-6 rounded-xl bg-slate-900/40 border border-dashed border-slate-700/60 text-center text-xs text-slate-400">
                  Chưa có tài liệu nào trên Cloud Documents.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {cloudDocs.map((doc: any, idx: number) => {
                    const docId = String(doc.id || doc._id || idx);
                    const title = doc.title || doc.name || 'Tài liệu không tên';
                    const typeRaw = String(doc.type || doc.app || 'word').toLowerCase();
                    const appId = typeRaw.includes('sheet') || typeRaw.includes('excel')
                      ? 'excel'
                      : typeRaw.includes('slide') || typeRaw.includes('ppt') || typeRaw.includes('powerpoint')
                      ? 'powerpoint'
                      : 'word';
                    const updated = doc.updatedAt || doc.createdAt;
                    return (
                      <div
                        key={docId}
                        className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-700/60 hover:border-cyan-500/40 flex items-center justify-between gap-3 transition-all"
                      >
                        <div className="min-w-0 flex items-center gap-3">
                          <div className="p-2 rounded-lg bg-blue-500/15 text-blue-400 shrink-0">
                            {appId === 'excel' ? <FileSpreadsheet size={16} /> : appId === 'powerpoint' ? <Presentation size={16} /> : <FileText size={16} />}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">{title}</div>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {updated ? formatRelativeTime(new Date(updated).getTime()) : appId.toUpperCase()}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={openingCloudDocId === docId}
                            onClick={() => void handleOpenCloudDoc(doc)}
                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold transition-all disabled:opacity-60"
                          >
                            {openingCloudDocId === docId ? 'Đang tải...' : 'Mở'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteCloudDoc(docId)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-800 transition-all"
                            title="Xóa tài liệu đám mây"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── TAB 5: ADMIN MANAGEMENT & APPROVALS ────────────────────────── */}
        {activeTab === 'admin' && licenseStatus?.isAdmin && (
          <div className="p-8 max-w-6xl w-full mx-auto space-y-6">
            <div className="flex items-center justify-between flex-wrap gap-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                    <ShieldCheck size={24} />
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold text-white">Quản Trị Hệ Thống &amp; Model AI</h2>
                    <p className="text-slate-400 text-xs mt-0.5">Duyệt tài khoản người dùng và cấu hình Domain Ollama dùng cho cả máy ngoài mạng.</p>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {adminSubTab === 'users' ? (
                  <button
                    onClick={fetchAdminUsers}
                    disabled={adminLoading}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 flex items-center gap-2 transition-all shadow-sm"
                  >
                    <RefreshCw size={14} className={adminLoading ? 'animate-spin' : ''} />
                    <span>Làm mới danh sách</span>
                  </button>
                ) : (
                  <button
                    onClick={() => void handleTestExternalAi()}
                    disabled={aiTesting}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 flex items-center gap-2 transition-all shadow-sm"
                  >
                    <RefreshCw size={14} className={aiTesting ? 'animate-spin text-cyan-400' : 'text-cyan-400'} />
                    <span>Test ra ngoài &amp; Quét Model</span>
                  </button>
                )}
              </div>
            </div>

            {/* Admin Sub-tabs: Users vs AI Model Config */}
            <div className="inline-flex bg-slate-800/80 border border-slate-700/70 p-1 rounded-2xl gap-1">
              <button
                onClick={() => setAdminSubTab('users')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                  adminSubTab === 'users'
                    ? 'bg-amber-500 text-slate-950 shadow-md'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Users size={14} />
                <span>Người dùng &amp; Phê duyệt ({adminUsers.length})</span>
              </button>
              <button
                onClick={() => {
                  setAdminSubTab('payments');
                  void fetchPaymentRequests();
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                  adminSubTab === 'payments'
                    ? 'bg-emerald-500 text-slate-950 shadow-md'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <QrCode size={14} />
                <span>Đơn thanh toán ({paymentRequests.filter((p) => p.status === 'awaiting_approval').length})</span>
              </button>
              <button
                onClick={() => {
                  setAdminSubTab('ai');
                  if (!aiConfigDirtyRef.current) {
                    void fetchAiConfig();
                  }
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                  adminSubTab === 'ai'
                    ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Globe size={14} />
                <span>Cấu hình Model AI (Ngoài Mạng)</span>
              </button>
            </div>

            {adminSubTab === 'ai' && (
              <div className="space-y-5">
                {/* Sample 1 Card 1: Public Ollama Domain & External Reachability Test */}
                <div className={`p-6 rounded-2xl bg-slate-800/55 border backdrop-blur-md space-y-4 transition-all ${
                  aiTestResult
                    ? aiTestResult.externalReachable
                      ? 'border-emerald-500/45 shadow-lg shadow-emerald-500/10'
                      : 'border-red-500/50 shadow-lg shadow-red-500/10'
                    : 'border-slate-700/70'
                }`}>
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div className="flex items-center gap-2.5">
                      <Globe size={18} className="text-cyan-400" />
                      <h3 className="text-sm font-bold text-white">Domain AI Công Khai (Ngoài Mạng)</h3>
                    </div>

                    {aiTestResult ? (
                      aiTestResult.externalReachable ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-500/15 text-emerald-300 border border-emerald-500/45">
                          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                          <span>{aiTestResult.statusLabel || 'Ra ngoài mạng OK'}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-red-500/15 text-red-300 border border-red-500/45">
                          <span className="w-2 h-2 rounded-full bg-red-400" />
                          <span>{aiTestResult.statusLabel || 'Không ra ngoài được'}</span>
                        </span>
                      )
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-700/60 text-slate-300 border border-slate-600">
                        Chưa kiểm tra ra ngoài
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                    <div className="md:col-span-5">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                        Public AI Domain (Ollama hoặc OpenAI /v1)
                      </label>
                      <input
                        type="text"
                        placeholder="https://downloadtainguyen.com/v1"
                        value={aiConfig.publicOllamaUrl}
                        onChange={(e) => updateAiConfig((prev) => ({ ...prev, publicOllamaUrl: e.target.value }))}
                        className={`w-full px-3.5 py-2.5 rounded-xl bg-slate-950/90 border text-xs text-white placeholder-slate-500 select-text focus:outline-none focus:ring-2 ${
                          aiTestResult && !aiTestResult.externalReachable
                            ? 'border-red-500/60 focus:ring-red-500/40'
                            : 'border-slate-700 focus:ring-cyan-500/40'
                        }`}
                      />
                    </div>

                    <div className="md:col-span-4">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                        Access Token / API Key (talos_... · Bearer)
                      </label>
                      <input
                        type="password"
                        placeholder="Dán API Key (vd: talos_...) nếu dùng /v1"
                        value={aiConfig.accessToken}
                        onChange={(e) => updateAiConfig((prev) => ({ ...prev, accessToken: e.target.value }))}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/90 border border-slate-700 text-xs text-white placeholder-slate-500 select-text focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                      />
                    </div>

                    <div className="md:col-span-3 flex gap-2">
                      <button
                        onClick={() => void handleTestExternalAi()}
                        disabled={aiTesting}
                        className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-bold transition-all shadow-md flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Search size={13} className={aiTesting ? 'animate-spin' : ''} />
                        <span>{aiTesting ? 'Đang test...' : 'Quét Model'}</span>
                      </button>
                      <button
                        onClick={() => void handleTestModelChatAi()}
                        disabled={aiChatTesting}
                        className="py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold transition-all flex items-center justify-center gap-1 whitespace-nowrap"
                        title="Gửi thử prompt thật tới AI qua Domain công khai"
                      >
                        <Zap size={13} className={aiChatTesting ? 'animate-spin text-amber-400' : 'text-amber-400'} />
                        <span>{aiChatTesting ? 'Đang gửi...' : 'Test AI'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Secondary Fallback Localhost URL + Quick model chips */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                        URL Dự phòng nội bộ (khi máy server bật Local)
                      </label>
                      <input
                        type="text"
                        value={aiConfig.fallbackOllamaUrl}
                        onChange={(e) => updateAiConfig((prev) => ({ ...prev, fallbackOllamaUrl: e.target.value }))}
                        className="w-full px-3 py-1.5 rounded-lg bg-slate-900/80 border border-slate-700/70 text-[11px] text-slate-300 select-text focus:outline-none focus:ring-1 focus:ring-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                        Áp dụng nhanh 1 model cho cả 4 app
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {aiConfig.availableModels.slice(0, 6).map((m) => (
                          <button
                            key={m}
                            onClick={() => updateAiConfig((prev) => ({
                              ...prev,
                              models: { word: m, excel: m, ai: m, powerpoint: m },
                            }))}
                            className="px-2.5 py-1 rounded-full bg-slate-900 hover:bg-cyan-500/20 border border-slate-700 hover:border-cyan-500/40 text-[10px] font-semibold text-slate-300 hover:text-cyan-300 transition-all"
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Green/Red Reachability Banner */}
                  {aiTestResult && (
                    <div className={`px-4 py-2.5 rounded-xl text-xs font-medium border flex items-center gap-2 ${
                      aiTestResult.externalReachable
                        ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-200'
                        : 'bg-red-500/12 border-red-500/35 text-red-200'
                    }`}>
                      {aiTestResult.externalReachable ? <CheckCircle2 size={15} className="text-emerald-400 shrink-0" /> : <ShieldAlert size={15} className="text-red-400 shrink-0" />}
                      <span>{aiTestResult.message}</span>
                    </div>
                  )}

                  {aiChatTestResult && (
                    <div className={`px-4 py-2.5 rounded-xl text-xs font-medium border flex items-center gap-2 ${
                      aiChatTestResult.externalReachable
                        ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-200'
                        : 'bg-red-500/12 border-red-500/35 text-red-200'
                    }`}>
                      <Zap size={14} className={aiChatTestResult.externalReachable ? 'text-emerald-400 shrink-0' : 'text-red-400 shrink-0'} />
                      <span>{aiChatTestResult.message}</span>
                    </div>
                  )}
                </div>

                {/* Sample 1 Card 2: 2x2 Grid with Official Talos Logos */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {([
                    { id: 'word', name: 'Talos Word', IconComp: IconWord },
                    { id: 'excel', name: 'Talos Excel', IconComp: IconExcel },
                    { id: 'ai', name: 'Talos AI (Copilot)', IconComp: IconTalosAI },
                    { id: 'powerpoint', name: 'Talos PowerPoint', IconComp: IconPowerpoint },
                  ] as const).map(({ id, name, IconComp }) => {
                    const currentModel = aiConfig.models[id];
                    const modelExistsOnRemote = !aiTestResult
                      ? null
                      : aiTestResult.externalReachable && (aiTestResult.models || []).some((m) => m.toLowerCase() === currentModel.toLowerCase());
                    const statusGreen = modelExistsOnRemote === true;
                    const modelOptions = Array.from(new Set([currentModel, ...aiConfig.availableModels].filter(Boolean)));

                    return (
                      <div key={id} className="p-4 rounded-2xl bg-slate-900/80 border border-slate-700/70 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <IconComp size={30} className="shrink-0" />
                            <div>
                              <div className="text-sm font-bold text-white">{name}</div>
                              <div className="text-[10px] text-slate-400">Temperature: {aiConfig.temperatures[id]}</div>
                            </div>
                          </div>
                          {aiTestResult && (
                            <span
                              className={`w-2.5 h-2.5 rounded-full ${
                                statusGreen
                                  ? 'bg-emerald-400 shadow-[0_0_8px_#10b981]'
                                  : 'bg-red-500 shadow-[0_0_8px_#ef4444]'
                              }`}
                              title={
                                !aiTestResult.externalReachable
                                  ? 'Domain chưa ra ngoài mạng được'
                                  : statusGreen
                                  ? `Model ${currentModel} sẵn sàng trên server`
                                  : `Model ${currentModel} chưa có trên server`
                              }
                            />
                          )}
                        </div>

                        <div className="grid grid-cols-12 gap-2">
                          <div className="col-span-9">
                            <select
                              value={currentModel}
                              onChange={(e) => updateAiConfig((prev) => ({
                                ...prev,
                                models: { ...prev.models, [id]: e.target.value },
                              }))}
                              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                            >
                              {modelOptions.map((m) => (
                                <option key={m} value={m}>{m}</option>
                              ))}
                            </select>
                          </div>
                          <div className="col-span-3">
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              max="1"
                              value={aiConfig.temperatures[id]}
                              onChange={(e) => updateAiConfig((prev) => ({
                                ...prev,
                                temperatures: { ...prev.temperatures, [id]: Number(e.target.value) },
                              }))}
                              className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-center text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                              title="Temperature (0.0 - 1.0)"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Save Footer */}
                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs text-slate-400">
                    Đồng bộ qua MongoDB cho mọi máy ngoài mạng (gọi qua Main Process không lỗi CORS).
                  </span>
                  <button
                    onClick={() => void handleSaveAiConfig()}
                    disabled={aiSaving}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-xs font-extrabold transition-all shadow-lg shadow-amber-500/20 flex items-center gap-2"
                  >
                    <Save size={15} />
                    <span>{aiSaving ? 'Đang lưu...' : 'Lưu cấu hình'}</span>
                  </button>
                </div>
              </div>
            )}

            {adminSubTab === 'payments' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-white">Danh sách đơn thanh toán VietQR (VPBank 0869041596)</h3>
                    <p className="text-xs text-slate-400">Đối chiếu nội dung chuyển khoản (mã TLxxxxxx) rồi bấm Duyệt để kích hoạt bản quyền ngay.</p>
                  </div>
                  <button
                    onClick={() => void fetchPaymentRequests()}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700 flex items-center gap-1.5"
                  >
                    <RefreshCw size={13} className={paymentsLoading ? 'animate-spin' : ''} />
                    <span>Làm mới</span>
                  </button>
                </div>
                <div className="bg-slate-800/50 rounded-2xl border border-slate-700/60 overflow-hidden">
                  {paymentRequests.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400">Chưa có yêu cầu thanh toán nào.</div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-900/60 text-slate-400 uppercase text-[10px]">
                          <tr>
                            <th className="px-4 py-3">Mã đơn</th>
                            <th className="px-4 py-3">Tài khoản</th>
                            <th className="px-4 py-3">Gói</th>
                            <th className="px-4 py-3">Số tiền</th>
                            <th className="px-4 py-3">Trạng thái</th>
                            <th className="px-4 py-3 text-right">Thao tác</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-700/40">
                          {paymentRequests.map((req: any) => (
                            <tr key={req.id} className="hover:bg-slate-800/60">
                              <td className="px-4 py-3 font-mono font-bold text-blue-300">{req.transferContent}</td>
                              <td className="px-4 py-3">
                                <div className="font-semibold text-white">{req.fullName}</div>
                                <div className="text-[11px] text-slate-400">{req.email}</div>
                              </td>
                              <td className="px-4 py-3 text-slate-200">{req.planName}</td>
                              <td className="px-4 py-3 font-bold text-emerald-400">{Number(req.amountVnd || 0).toLocaleString('vi-VN')}đ</td>
                              <td className="px-4 py-3">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  req.status === 'approved'
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                    : req.status === 'awaiting_approval'
                                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/30 animate-pulse'
                                      : req.status === 'approving'
                                        ? 'bg-blue-500/20 text-blue-300 border-blue-500/30 animate-pulse'
                                        : req.status === 'rejected'
                                          ? 'bg-red-500/20 text-red-300 border-red-500/30'
                                          : 'bg-slate-700/50 text-slate-300 border-slate-600'
                                }`}>
                                  {req.status === 'approved' ? 'Đã duyệt' : req.status === 'awaiting_approval' ? 'Chờ duyệt CK' : req.status === 'approving' ? 'Đang xử lý...' : req.status === 'rejected' ? 'Đã từ chối' : 'Chưa báo CK'}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right space-x-2">
                                {req.status !== 'approved' && req.status !== 'rejected' && req.status !== 'approving' && (
                                  <>
                                    <button
                                      onClick={() => void handleApprovePayment(req.id)}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                                    >
                                      Duyệt kích hoạt
                                    </button>
                                    <button
                                      onClick={() => void handleRejectPayment(req.id)}
                                      className="px-2.5 py-1 rounded-lg bg-red-600/80 hover:bg-red-500 text-white font-bold"
                                    >
                                      Từ chối
                                    </button>
                                  </>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {adminSubTab === 'users' && (
              <>
            {/* Admin Stats Overview */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div className="p-4 rounded-2xl bg-slate-800/50 border border-slate-700/60 flex items-center gap-3.5">
                <div className="p-3 rounded-xl bg-blue-500/20 text-blue-400 border border-blue-500/30">
                  <Users size={20} />
                </div>
                <div>
                  <div className="text-xs text-slate-400 font-medium">Tổng người dùng</div>
                  <div className="text-xl font-extrabold text-white">{adminUsers.length}</div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-3.5">
                <div className="p-3 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  <Clock size={20} />
                </div>
                <div>
                  <div className="text-xs text-amber-300 font-medium">Chờ duyệt</div>
                  <div className="text-xl font-extrabold text-amber-400">
                    {adminUsers.filter((u: any) => u.status === 'pending').length}
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-3.5">
                <div className="p-3 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  <UserCheck size={20} />
                </div>
                <div>
                  <div className="text-xs text-emerald-300 font-medium">Đã phê duyệt</div>
                  <div className="text-xl font-extrabold text-emerald-400">
                    {adminUsers.filter((u: any) => u.status === 'approved').length}
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center gap-3.5">
                <div className="p-3 rounded-xl bg-red-500/20 text-red-400 border border-red-500/30">
                  <Ban size={20} />
                </div>
                <div>
                  <div className="text-xs text-red-300 font-medium">Đã khóa / Từ chối</div>
                  <div className="text-xl font-extrabold text-red-400">
                    {adminUsers.filter((u: any) => u.status === 'blocked' || u.status === 'rejected').length}
                  </div>
                </div>
              </div>
            </div>

            {/* Filter Tabs */}
            <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
              {(['all', 'pending', 'unlicensed', 'approved', 'blocked'] as const).map(tab => (
                <button
                  key={tab}
                  onClick={() => setAdminFilter(tab)}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
                    adminFilter === tab
                      ? 'bg-amber-600 text-white shadow-md shadow-amber-500/20'
                      : 'bg-slate-800/80 text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  {tab === 'all' && `Tất cả (${adminUsers.length})`}
                  {tab === 'pending' && `Chờ duyệt (${adminUsers.filter((u: any) => u.status === 'pending').length})`}
                  {tab === 'unlicensed' && `Chưa mua gói (${adminUsers.filter((u: any) => u.status === 'unlicensed').length})`}
                  {tab === 'approved' && `Đã duyệt (${adminUsers.filter((u: any) => u.status === 'approved').length})`}
                  {tab === 'blocked' && `Bị khóa / Từ chối (${adminUsers.filter((u: any) => u.status === 'blocked' || u.status === 'rejected').length})`}
                </button>
              ))}
            </div>

            {/* Users Table */}
            <div className="bg-slate-800/40 rounded-2xl border border-slate-700/60 overflow-hidden shadow-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-800/90 text-slate-400 uppercase font-semibold text-[10px] tracking-wider border-b border-slate-700">
                  <tr>
                    <th className="py-3.5 px-4">Tài khoản & Email</th>
                    <th className="py-3.5 px-4">Vai trò</th>
                    <th className="py-3.5 px-4">Gói đăng ký</th>
                    <th className="py-3.5 px-4">Trạng thái</th>
                    <th className="py-3.5 px-4">Thời hạn còn lại</th>
                    <th className="py-3.5 px-4 text-right">Hành động của Admin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-700/50">
                  {adminUsers
                    .filter((u: any) => {
                      if (adminFilter === 'pending') return u.status === 'pending';
                      if (adminFilter === 'unlicensed') return u.status === 'unlicensed';
                      if (adminFilter === 'approved') return u.status === 'approved';
                      if (adminFilter === 'blocked') return u.status === 'blocked' || u.status === 'rejected';
                      return true;
                    })
                    .map((u: any) => {
                      const isPending = u.status === 'pending';
                      const isUnlicensed = u.status === 'unlicensed';
                      const isApproved = u.status === 'approved';
                      const isBlocked = u.status === 'blocked';
                      const isRejected = u.status === 'rejected';
                      const isAdmin = u.role === 'admin';

                      const plan = u.planId === 'none'
                        ? { name: 'Chưa chọn gói' }
                        : SUBSCRIPTION_PLANS.find((p) => p.id === u.planId) || { name: u.planId || 'Chưa chọn gói' };
                      const remainingMs = isApproved ? Math.max(0, (u.expiresAt || 0) - Date.now()) : 0;
                      const remainingDays = Math.floor(remainingMs / (1000 * 60 * 60 * 24));

                      return (
                        <tr key={u.id} className="hover:bg-slate-800/60 transition-colors">
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-slate-100 flex items-center gap-2">
                              <span>{u.fullName}</span>
                              {isAdmin && (
                                <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-extrabold text-[9px] border border-amber-500/30">
                                  ADMIN
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">{u.email}</div>
                            {u.registeredIp && (
                              <div className="text-[10px] text-slate-500 font-mono">IP: {u.registeredIp}</div>
                            )}
                          </td>

                          <td className="py-3.5 px-4">
                            <span className="font-semibold text-slate-300 uppercase text-[10px]">
                              {u.role}
                            </span>
                          </td>

                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-slate-200">{plan.name}</div>
                            <div className="text-[10px] text-slate-400">
                              Đăng ký: {new Date(u.registeredAt).toLocaleDateString('vi-VN')}
                            </div>
                          </td>

                          <td className="py-3.5 px-4">
                            {isPending && (
                              <span className="px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30 text-[10px] flex items-center gap-1 w-fit">
                                <Clock size={11} className="animate-spin" /> Chờ duyệt
                              </span>
                            )}
                            {isUnlicensed && (
                              <span className="px-2.5 py-1 rounded-full bg-blue-500/20 text-blue-300 font-bold border border-blue-500/30 text-[10px] flex items-center gap-1 w-fit">
                                <Sparkles size={11} /> Chưa mua gói
                              </span>
                            )}
                            {isApproved && (
                              <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30 text-[10px] flex items-center gap-1 w-fit">
                                <CheckCircle2 size={11} /> Đã phê duyệt
                              </span>
                            )}
                            {isBlocked && (
                              <span className="px-2.5 py-1 rounded-full bg-red-500/20 text-red-300 font-bold border border-red-500/30 text-[10px] flex items-center gap-1 w-fit">
                                <Ban size={11} /> Đã khóa
                              </span>
                            )}
                            {isRejected && (
                              <span className="px-2.5 py-1 rounded-full bg-slate-700 text-slate-400 font-bold text-[10px] flex items-center gap-1 w-fit">
                                <X size={11} /> Từ chối
                              </span>
                            )}
                          </td>

                          <td className="py-3.5 px-4">
                            {isAdmin ? (
                              <span className="font-mono text-amber-400 font-bold">Vô hạn (Admin VIP)</span>
                            ) : isApproved ? (
                              <span className="font-mono text-emerald-400 font-bold">
                                {remainingDays > 0 ? `${remainingDays} ngày còn lại` : 'Đã hết hạn'}
                              </span>
                            ) : (
                              <span className="text-slate-500 italic">Chưa kích hoạt</span>
                            )}
                          </td>

                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {/* If Pending or Unlicensed: Show Approve & Reject buttons */}
                              {(isPending || isUnlicensed) && (
                                <>
                                  <button
                                    onClick={() => handleApproveUser(u.id)}
                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] shadow-sm flex items-center gap-1 transition-all"
                                    title="Phê duyệt kích hoạt tài khoản ngay"
                                  >
                                    <Check size={12} />
                                    <span>Duyệt</span>
                                  </button>
                                  <button
                                    onClick={() => handleRejectUser(u.id)}
                                    className="px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-red-500/20 text-slate-300 hover:text-red-400 font-medium text-[11px] border border-slate-600 transition-all"
                                    title="Từ chối yêu cầu đăng ký"
                                  >
                                    <X size={12} />
                                    <span>Từ chối</span>
                                  </button>
                                </>
                              )}

                              {/* If Approved: Show extend buttons */}
                              {isApproved && !isAdmin && (
                                <>
                                  <button
                                    onClick={() => handleExtendUser(u.id, 30)}
                                    className="px-2 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600 text-blue-300 hover:text-white font-semibold text-[10px] border border-blue-500/30 transition-all"
                                    title="Gia hạn thêm 30 ngày sử dụng"
                                  >
                                    +30 Ngày
                                  </button>
                                  <button
                                    onClick={() => handleExtendUser(u.id, 365)}
                                    className="px-2 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white font-semibold text-[10px] border border-indigo-500/30 transition-all"
                                    title="Gia hạn thêm 1 năm sử dụng"
                                  >
                                    +1 Năm
                                  </button>
                                  <button
                                    onClick={() => handleBlockUser(u.id)}
                                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-500/20 text-slate-400 hover:text-red-400 border border-slate-700 transition-all"
                                    title="Khóa tài khoản"
                                  >
                                    <Ban size={12} />
                                  </button>
                                </>
                              )}

                              {/* If Blocked: Allow Unblocking */}
                              {isBlocked && (
                                <button
                                  onClick={() => handleApproveUser(u.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white font-semibold text-[11px] border border-emerald-500/30 transition-all"
                                  title="Mở khóa tài khoản"
                                >
                                  Mở khóa
                                </button>
                              )}

                              {/* Delete button (except admin) */}
                              {!isAdmin && (
                                <button
                                  onClick={() => handleDeleteUser(u.id)}
                                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-500/20 text-slate-400 hover:text-red-400 border border-slate-700 transition-all"
                                  title="Xóa tài khoản vĩnh viễn"
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>

              {adminUsers.length === 0 && (
                <div className="p-8 text-center text-slate-400 text-xs">
                  Chưa có người dùng nào đăng ký.
                </div>
              )}
            </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* ── AUTH & SUBSCRIPTION MODAL ─────────────────────────────────────── */}
      {showAuthModal && (() => {
        const isLoggedInModal = Boolean(licenseStatus?.isLoggedIn);
        const activeModalTab: 'register' | 'login' | 'upgrade' | 'forgot' = isLoggedInModal ? 'upgrade' : authTab;
        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-2xl bg-gradient-to-b from-[#1e293b] to-[#0f172a] border border-slate-700 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="p-6 border-b border-slate-700/80 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-500/20">
                  <Crown size={22} />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white">
                    {activeModalTab === 'register' && 'Đăng ký & Chọn gói Bản quyền'}
                    {activeModalTab === 'login' && 'Đăng nhập Tài khoản'}
                    {activeModalTab === 'upgrade' && (isLoggedInModal && !licenseStatus?.canAccessApps ? 'Mua Bản Quyền Talos Office' : 'Nâng cấp & Gia hạn Bản quyền')}
                    {activeModalTab === 'forgot' && 'Đặt lại Mật khẩu'}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {isLoggedInModal
                      ? `Tài khoản đang đăng nhập: ${licenseStatus?.user?.email || ''}`
                      : 'Trải nghiệm Talos Office đầy đủ trên PC với các gói thời hạn linh hoạt'}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setShowAuthModal(false)}
                className="p-2 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {/* Tab selector (hidden once signed in — only show Pricing & Buy License) */}
            {!isLoggedInModal ? (
            <div className="flex border-b border-slate-800 px-6 pt-2 bg-slate-900/40">
              <button
                onClick={() => { setAuthTab('register'); setForgotStep('request'); setAuthError(null); setAuthSuccess(null); }}
                className={`px-4 py-2.5 font-bold text-xs border-b-2 transition-all ${
                  activeModalTab === 'register'
                    ? 'border-blue-500 text-blue-400'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                Đăng ký mới (Chọn gói)
              </button>

              <button
                onClick={() => { setAuthTab('login'); setForgotStep('request'); setAuthError(null); setAuthSuccess(null); }}
                className={`px-4 py-2.5 font-bold text-xs border-b-2 transition-all ${
                  activeModalTab === 'login'
                    ? 'border-blue-500 text-blue-400'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                Đăng nhập
              </button>

              <button
                onClick={() => { setAuthTab('upgrade'); setForgotStep('request'); setAuthError(null); setAuthSuccess(null); }}
                className={`px-4 py-2.5 font-bold text-xs border-b-2 transition-all ${
                  activeModalTab === 'upgrade'
                    ? 'border-blue-500 text-blue-400'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                Gói Bản quyền & Gia hạn
              </button>
            </div>
            ) : (
            <div className="flex items-center justify-between px-6 py-2.5 bg-slate-900/50 border-b border-slate-800 text-xs">
              <div className="flex items-center gap-2 text-slate-300">
                {licenseStatus?.user?.avatarUrl ? (
                  <img src={licenseStatus.user.avatarUrl} alt="" className="w-5 h-5 rounded-full object-cover" />
                ) : (
                  <User size={14} className="text-blue-400" />
                )}
                <span className="font-semibold text-white">{licenseStatus?.user?.fullName}</span>
                <span className="text-slate-400">({licenseStatus?.user?.email})</span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  setShowAuthModal(false);
                  await handleLogout();
                  setAuthTab('login');
                  setShowAuthModal(true);
                }}
                className="text-[11px] font-semibold text-slate-400 hover:text-red-400 transition-colors"
              >
                Đổi tài khoản
              </button>
            </div>
            )}

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              {authError && (
                <div className="p-3 rounded-xl bg-red-500/20 border border-red-500/40 text-red-300 text-xs flex items-center gap-2">
                  <AlertTriangle size={15} className="flex-shrink-0" />
                  <span>{authError}</span>
                </div>
              )}

              {authSuccess && (
                <div className="p-3 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
                  <Check size={15} className="flex-shrink-0" />
                  <span>{authSuccess}</span>
                </div>
              )}

              {/* ── TAB: REGISTER ── */}
              {activeModalTab === 'register' && (
                <form onSubmit={handleRegisterSubmit} className="space-y-5">
                  <button
                    type="button"
                    onClick={() => void handleGoogleLogin()}
                    disabled={googleLoading || authLoading}
                    className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold transition-all shadow-md flex items-center justify-center gap-2.5 disabled:opacity-60"
                  >
                    {googleLoading ? (
                      <RefreshCw size={15} className="animate-spin text-blue-600" />
                    ) : (
                      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                        <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z"/>
                        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.88-3c-1.07.72-2.44 1.15-4.05 1.15-3.12 0-5.76-2.11-6.7-4.94H1.29v3.1A12 12 0 0 0 12 24z"/>
                        <path fill="#FBBC05" d="M5.3 14.31A7.2 7.2 0 0 1 4.92 12c0-.8.14-1.58.38-2.31v-3.1H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.41l4.01-3.1z"/>
                        <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.59l4.01 3.1C6.24 6.86 8.88 4.75 12 4.75z"/>
                      </svg>
                    )}
                    <span>{googleLoading ? 'Đang mở trình duyệt Google...' : 'Tiếp tục nhanh với Google'}</span>
                  </button>
                  <div className="relative flex items-center justify-center">
                    <div className="w-full border-t border-slate-700/80" />
                    <span className="absolute bg-[#0f172a] px-3 text-[10px] uppercase tracking-wider text-slate-400">hoặc đăng ký bằng email</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                        <User size={13} className="text-blue-400" />
                        <span>Họ và tên</span>
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Ví dụ: Nguyễn Văn A"
                        value={authForm.fullName}
                        onChange={(e) => setAuthForm({ ...authForm, fullName: e.target.value })}
                        className="w-full px-3.5 py-2 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                        <Mail size={13} className="text-blue-400" />
                        <span>Địa chỉ Email</span>
                      </label>
                      <input
                        type="email"
                        required
                        placeholder="email@example.com"
                        value={authForm.email}
                        onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                        className="w-full px-3.5 py-2 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                      <Key size={13} className="text-blue-400" />
                      <span>Mật khẩu</span>
                    </label>
                    <input
                      type="password"
                      placeholder="••••••••"
                      value={authForm.password}
                      onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  {/* Plan Selection Cards */}
                  <div className="space-y-2 pt-2">
                    <label className="text-xs font-bold text-slate-200 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <Crown size={14} className="text-yellow-400" />
                        <span>Chọn gói thời hạn bản quyền:</span>
                      </span>
                      <span className="text-[11px] text-slate-400 font-normal">
                        Hết hạn sẽ tự động gỡ sạch khỏi PC
                      </span>
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {SUBSCRIPTION_PLANS.map((plan) => {
                        const isTrial = plan.id === 'trial_3d';
                        const isTrialClaimed = isTrial && licenseStatus?.deviceInfo?.isTrialClaimedOnDevice;
                        const isSelected = authForm.planId === plan.id;
                        return (
                          <div
                            key={plan.id}
                            onClick={() => {
                              if (isTrialClaimed) {
                                showToast('Đã hết lượt dùng thử', 'Máy tính này đã từng dùng gói dùng thử 3 ngày. Vui lòng chọn gói bản quyền.', 'info');
                                return;
                              }
                              setAuthForm({ ...authForm, planId: plan.id as any });
                            }}
                            className={`p-3.5 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between ${
                              isSelected
                                ? 'bg-blue-600/15 border-blue-500 shadow-md shadow-blue-500/10'
                                : isTrialClaimed
                                ? 'bg-slate-900/60 border-slate-800 opacity-75'
                                : 'bg-slate-800/40 border-slate-700/70 hover:border-slate-600'
                            }`}
                          >
                            <div className="space-y-1">
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-xs text-white">{plan.name}</span>
                                {isTrialClaimed ? (
                                  <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 border border-red-500/30">
                                    ĐÃ DÙNG TRÊN MÁY NÀY
                                  </span>
                                ) : (
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${plan.badgeColor}`}>
                                    {plan.badge}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-baseline gap-1">
                                <span className="text-base font-extrabold text-blue-400">{plan.price}</span>
                                {plan.period && <span className="text-[10px] text-slate-400">{plan.period}</span>}
                              </div>
                              <p className="text-[10px] text-slate-400 leading-tight pt-1">{plan.desc}</p>
                            </div>

                            <div className="mt-2 pt-2 border-t border-slate-700/40 flex items-center justify-between text-[10px]">
                              <span className="text-slate-400 font-mono">
                                {isTrial ? '1 lần duy nhất / máy tính' : `Thời lượng: ${plan.durationDays} ngày`}
                              </span>
                              <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                                isSelected ? 'bg-blue-500 border-blue-400 text-white' : 'border-slate-600'
                              }`}>
                                {isSelected && <Check size={10} />}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Auto-uninstall Notice */}
                  <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/60 text-[11px] text-slate-400 flex items-start gap-2">
                    <ShieldAlert size={15} className="text-amber-400 flex-shrink-0 mt-0.5" />
                    <span>
                      <strong>Cơ chế tự động:</strong> Khi hết thời hạn gói (ví dụ sau 3 ngày dùng thử), các ứng dụng Talos Office đã cài vào PC sẽ tự động được gỡ bỏ an toàn khỏi Desktop & Control Panel. Bạn có thể gia hạn bất kỳ lúc nào để kích hoạt lại!
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-bold transition-all shadow-lg shadow-blue-500/20 flex items-center justify-center gap-2"
                  >
                    {authLoading ? <RefreshCw size={14} className="animate-spin" /> : <Sparkles size={14} />}
                    <span>Hoàn tất Đăng ký & Bắt đầu sử dụng</span>
                  </button>
                </form>
              )}

              {/* ── TAB: LOGIN ── */}
              {activeModalTab === 'login' && (
                <form onSubmit={handleLoginSubmit} className="space-y-4 max-w-md mx-auto py-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                      <Mail size={13} className="text-blue-400" />
                      <span>Email tài khoản</span>
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="email@example.com"
                      value={loginForm.email}
                      onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                        <Key size={13} className="text-blue-400" />
                        <span>Mật khẩu</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setForgotForm({ email: loginForm.email, code: '', newPassword: '', confirmPassword: '' });
                          setForgotStep('request');
                          setAuthError(null);
                          setAuthSuccess(null);
                          setAuthTab('forgot');
                        }}
                        className="text-[11px] font-semibold text-blue-400 hover:text-blue-300 hover:underline"
                      >
                        Quên mật khẩu?
                      </button>
                    </div>
                    <input
                      type="password"
                      placeholder="••••••••"
                      value={loginForm.password}
                      onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberPassword}
                      onChange={(e) => setRememberPassword(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-slate-600 bg-slate-800 text-blue-500 focus:ring-blue-500"
                    />
                    <span>Ghi nhớ mật khẩu</span>
                  </label>

                  <p className="text-[11px] text-slate-400 text-center">
                    Chưa có tài khoản? Chuyển sang tab <strong>Đăng ký</strong> để yêu cầu tài khoản dùng thử 3 ngày.
                  </p>

                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all shadow-md shadow-blue-500/20 flex items-center justify-center gap-2"
                  >
                    {authLoading ? <RefreshCw size={14} className="animate-spin" /> : <User size={14} />}
                    <span>Đăng nhập vào Talos Office</span>
                  </button>

                  <div className="relative flex items-center justify-center py-1">
                    <div className="w-full border-t border-slate-700/80" />
                    <span className="absolute bg-[#0f172a] px-3 text-[10px] uppercase tracking-wider text-slate-400">hoặc</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleGoogleLogin()}
                    disabled={googleLoading || authLoading}
                    className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold transition-all shadow-md flex items-center justify-center gap-2.5 disabled:opacity-60"
                  >
                    {googleLoading ? (
                      <RefreshCw size={15} className="animate-spin text-blue-600" />
                    ) : (
                      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                        <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z"/>
                        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.88-3c-1.07.72-2.44 1.15-4.05 1.15-3.12 0-5.76-2.11-6.7-4.94H1.29v3.1A12 12 0 0 0 12 24z"/>
                        <path fill="#FBBC05" d="M5.3 14.31A7.2 7.2 0 0 1 4.92 12c0-.8.14-1.58.38-2.31v-3.1H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.41l4.01-3.1z"/>
                        <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.59l4.01 3.1C6.24 6.86 8.88 4.75 12 4.75z"/>
                      </svg>
                    )}
                    <span>{googleLoading ? 'Đang mở trình duyệt Google...' : 'Tiếp tục với Google'}</span>
                  </button>
                </form>
              )}

              {/* ── TAB: FORGOT PASSWORD (2-Step Reset Code) ── */}
              {activeModalTab === 'forgot' && (
                <form onSubmit={handleForgotSubmit} className="space-y-4 max-w-md mx-auto py-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                      <Mail size={13} className="text-blue-400" />
                      <span>Email tài khoản</span>
                    </label>
                    <input
                      type="email"
                      required
                      disabled={forgotStep === 'verify'}
                      placeholder="email@example.com"
                      value={forgotForm.email}
                      onChange={(e) => setForgotForm({ ...forgotForm, email: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
                    />
                  </div>

                  {forgotStep === 'verify' && (
                    <>
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-slate-300">Mã xác nhận (6 chữ số)</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          required
                          placeholder="123456"
                          value={forgotForm.code}
                          onChange={(e) => setForgotForm({ ...forgotForm, code: e.target.value.replace(/\D/g, '').slice(0, 6) })}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-sm text-white text-center tracking-[0.35em] font-mono placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        <p className="text-[11px] text-slate-400">
                          Mã 6 số đã được gửi tới email của bạn (hiệu lực 15 phút). Kiểm tra cả mục Thư rác (Spam).
                        </p>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-slate-300">Mật khẩu mới</label>
                        <input
                          type="password"
                          required
                          placeholder="Tối thiểu 6 ký tự"
                          value={forgotForm.newPassword}
                          onChange={(e) => setForgotForm({ ...forgotForm, newPassword: e.target.value })}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-slate-300">Xác nhận mật khẩu mới</label>
                        <input
                          type="password"
                          required
                          placeholder="Nhập lại mật khẩu mới"
                          value={forgotForm.confirmPassword}
                          onChange={(e) => setForgotForm({ ...forgotForm, confirmPassword: e.target.value })}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    </>
                  )}

                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all shadow-md shadow-blue-500/20 flex items-center justify-center gap-2"
                  >
                    {authLoading ? <RefreshCw size={14} className="animate-spin" /> : <Key size={14} />}
                    <span>{forgotStep === 'request' ? 'Gửi mã xác nhận đặt lại' : 'Đặt lại mật khẩu'}</span>
                  </button>

                  <div className="flex items-center justify-center gap-4 text-[11px] text-slate-400">
                    {forgotStep === 'verify' && (
                      <button
                        type="button"
                        onClick={() => { setForgotStep('request'); setForgotForm({ ...forgotForm, code: '' }); setAuthError(null); setAuthSuccess(null); }}
                        className="hover:text-slate-200 hover:underline"
                      >
                        Gửi lại mã khác
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => { setAuthTab('login'); setForgotStep('request'); setAuthError(null); setAuthSuccess(null); }}
                      className="text-blue-400 font-semibold hover:underline"
                    >
                      Quay lại Đăng nhập
                    </button>
                  </div>
                </form>
              )}

              {/* ── TAB: UPGRADE & BUY LICENSE (VietQR VPBank) ── */}
              {activeModalTab === 'upgrade' && (
                <div className="space-y-4">
                  {activePaymentOrder ? (
                    <div className="max-w-lg mx-auto p-5 rounded-2xl bg-slate-800/70 border border-emerald-500/40 space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <h4 className="text-sm font-bold text-white flex items-center gap-2">
                            <QrCode size={16} className="text-emerald-400" />
                            <span>Thanh toán VietQR — {activePaymentOrder.planName}</span>
                          </h4>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Quét mã bằng ứng dụng ngân hàng để tự động điền số tiền &amp; nội dung chuyển khoản.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => { setActivePaymentOrder(null); setAuthSuccess(null); setAuthError(null); }}
                          className="text-[11px] text-blue-400 hover:underline font-semibold"
                        >
                          Đổi gói
                        </button>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-4 items-center">
                        <div className="bg-white p-2 rounded-2xl shadow-lg flex-shrink-0">
                          <img
                            src={activePaymentOrder.qrUrl}
                            alt={`VietQR ${activePaymentOrder.transferContent}`}
                            className="w-44 h-44 object-contain"
                          />
                        </div>
                        <div className="flex-1 w-full space-y-2 text-xs">
                          <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-700/70 flex items-center justify-between">
                            <span className="text-slate-400">Ngân hàng</span>
                            <span className="font-bold text-white">{activePaymentOrder.bankName}</span>
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-700/70 flex items-center justify-between gap-2">
                            <span className="text-slate-400">Số tài khoản</span>
                            <button type="button" onClick={() => void handleCopyText(activePaymentOrder.accountNumber, 'STK')} className="font-mono font-bold text-cyan-300 hover:underline flex items-center gap-1">
                              <span>{activePaymentOrder.accountNumber}</span>
                              <Copy size={11} />
                            </button>
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-700/70 flex items-center justify-between">
                            <span className="text-slate-400">Chủ tài khoản</span>
                            <span className="font-bold text-white">{activePaymentOrder.accountName}</span>
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-700/70 flex items-center justify-between gap-2">
                            <span className="text-slate-400">Số tiền</span>
                            <button type="button" onClick={() => void handleCopyText(String(activePaymentOrder.amountVnd), 'Số tiền')} className="font-bold text-emerald-400 hover:underline flex items-center gap-1">
                              <span>{Number(activePaymentOrder.amountVnd || 0).toLocaleString('vi-VN')} VNĐ</span>
                              <Copy size={11} />
                            </button>
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-900/70 border border-amber-500/40 flex items-center justify-between gap-2">
                            <span className="text-slate-400">Nội dung CK</span>
                            <button type="button" onClick={() => void handleCopyText(activePaymentOrder.transferContent, 'Nội dung CK')} className="font-mono font-extrabold text-amber-300 hover:underline flex items-center gap-1">
                              <span>{activePaymentOrder.transferContent}</span>
                              <Copy size={11} />
                            </button>
                          </div>
                        </div>
                      </div>

                      {activePaymentOrder.status === 'awaiting_approval' || activePaymentOrder.status === 'approving' ? (
                        <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs text-center font-semibold">
                          ✓ {activePaymentOrder.status === 'approving'
                            ? `Đơn ${activePaymentOrder.transferContent} đang được Admin xử lý kích hoạt...`
                            : <>Đã gửi yêu cầu xác nhận đơn <strong>{activePaymentOrder.transferContent}</strong> tới Admin. Vui lòng chờ Admin đối chiếu và kích hoạt!</>}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleConfirmPaymentSent()}
                          disabled={authLoading}
                          className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-md"
                        >
                          {authLoading ? <RefreshCw size={14} className="animate-spin" /> : <Check size={14} />}
                          <span>Tôi đã thanh toán — Gửi Admin duyệt</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="text-center space-y-1">
                        <h4 className="text-sm font-bold text-white flex items-center justify-center gap-1.5">
                          <Crown size={16} className="text-yellow-400" />
                          <span>
                            {licenseStatus?.isLoggedIn && !licenseStatus?.canAccessApps
                              ? 'Tài khoản chưa có bản quyền — Chọn gói để mở khóa'
                              : 'Chọn gói bản quyền & Gia hạn'}
                          </span>
                        </h4>
                        <p className="text-xs text-slate-400">
                          Quét mã VietQR VPBank (<strong>0869041596 — TA DUC TOI</strong>) sau khi chọn gói để kích hoạt Word, Excel, PowerPoint &amp; AI.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        {SUBSCRIPTION_PLANS.filter((p) => p.id !== 'trial_3d').map((plan) => (
                          <div
                            key={plan.id}
                            className={`p-4 rounded-2xl border transition-all flex flex-col justify-between space-y-3 ${
                              plan.isBestValue
                                ? 'bg-gradient-to-br from-yellow-500/10 via-slate-800 to-amber-500/10 border-yellow-500/50 shadow-lg'
                                : 'bg-slate-800/60 border-slate-700 hover:border-slate-500'
                            }`}
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-sm text-white">{plan.name}</span>
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${plan.badgeColor}`}>
                                  {plan.badge}
                                </span>
                              </div>
                              <div className="flex items-baseline gap-1">
                                <span className="text-lg font-extrabold text-blue-400">{plan.price}</span>
                                {plan.period && <span className="text-xs text-slate-400">{plan.period}</span>}
                              </div>
                              <p className="text-xs text-slate-400 leading-relaxed">{plan.desc}</p>
                              <ul className="text-[11px] text-slate-300 space-y-1 pt-1">
                                {plan.features.map((f, i) => (
                                  <li key={i} className="flex items-center gap-1.5">
                                    <Check size={11} className="text-emerald-400 flex-shrink-0" />
                                    <span>{f}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>

                            <button
                              onClick={() => handleUpgradeSubmit(plan.id)}
                              disabled={authLoading}
                              className={`w-full py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                                plan.isBestValue
                                  ? 'bg-gradient-to-r from-yellow-500 to-amber-500 hover:from-yellow-400 hover:to-amber-400 text-slate-950 shadow-md shadow-yellow-500/20'
                                  : 'bg-blue-600 hover:bg-blue-500 text-white shadow-sm'
                              }`}
                            >
                              <QrCode size={13} />
                              <span>Mua {plan.name}</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
        );
      })()}

      {/* ── OFFICIAL SOFTWARE LICENSE CERTIFICATE MODAL (TẠ ĐỨC TỚI) ───────── */}
      {showCertificateModal && licenseStatus?.isLoggedIn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-lg animate-in fade-in zoom-in-95 duration-200 overflow-y-auto">
          <div className="relative w-full max-w-3xl my-6 p-2 rounded-3xl bg-gradient-to-br from-amber-400 via-yellow-500 to-amber-600 shadow-[0_0_50px_rgba(234,179,8,0.35)]">
            <div className="relative bg-[#090d1a] border-2 border-yellow-500/50 rounded-[22px] p-6 md:p-8 text-slate-100 overflow-hidden shadow-inner">
              
              {/* Background Watermark */}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none opacity-[0.03]">
                <div className="text-8xl font-black rotate-[-25deg] text-yellow-400 text-center tracking-widest leading-tight">
                  TẠ ĐỨC TỚI<br />OFFICIAL LICENSE
                </div>
              </div>

              {/* Close Button */}
              <button
                onClick={() => setShowCertificateModal(false)}
                className="absolute top-4 right-4 p-2 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors z-20"
                title="Đóng"
              >
                <X size={20} />
              </button>

              {/* Certificate Header */}
              <div className="text-center relative z-10 space-y-1 border-b border-yellow-500/30 pb-5">
                <div className="text-[11px] font-bold tracking-[0.2em] text-yellow-400 uppercase">
                  CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
                </div>
                <div className="text-[10px] text-slate-400 tracking-wider">
                  Độc lập - Tự do - Hạnh phúc
                </div>
                <div className="text-xs text-yellow-500/80 tracking-widest my-1 font-serif">
                  ✦ ✦ ✦
                </div>
                <h2 className="text-xl md:text-2xl font-extrabold uppercase bg-clip-text text-transparent bg-gradient-to-r from-yellow-300 via-amber-200 to-yellow-400 tracking-wider font-serif pt-1">
                  GIẤY CHỨNG NHẬN BẢN QUYỀN PHẦN MỀM
                </h2>
                <div className="text-xs text-slate-300 font-medium">
                  OFFICIAL SOFTWARE LICENSE & DIGITAL OWNERSHIP CERTIFICATE
                </div>
                <div className="inline-block mt-2 px-3 py-1 rounded-full bg-yellow-500/10 border border-yellow-500/30 text-yellow-300 text-xs font-semibold">
                  Hệ sinh thái phần mềm: <strong className="text-white">TALOS OFFICE (Word • Excel • PowerPoint • AI)</strong>
                </div>
              </div>

              {/* Certificate Body Details */}
              <div className="py-6 relative z-10 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                  {/* Licensor (Tác quyền) */}
                  <div className="p-3.5 rounded-xl bg-slate-900/80 border border-yellow-500/30 space-y-1">
                    <div className="text-[10px] font-bold text-yellow-400 uppercase tracking-wider flex items-center gap-1.5">
                      <ShieldCheck size={13} className="text-yellow-400" />
                      <span>Đơn vị cấp quyền & Bản quyền tác giả:</span>
                    </div>
                    <div className="text-sm font-extrabold text-white">
                      TẠ ĐỨC TỚI
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Tác giả & Kiến trúc sư trưởng hệ thống phần mềm
                    </div>
                  </div>

                  {/* Licensee (Chủ sở hữu) */}
                  <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-700/80 space-y-1">
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <User size={13} className="text-blue-400" />
                      <span>Chủ sở hữu giấy phép (Licensee):</span>
                    </div>
                    <div className="text-sm font-bold text-white">
                      {licenseStatus?.user?.fullName || 'Khách hàng'}
                    </div>
                    <div className="text-[11px] text-slate-300 font-mono truncate" title={licenseStatus?.user?.email}>
                      {licenseStatus?.user?.email}
                    </div>
                  </div>

                  {/* License Key */}
                  <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-700/80 space-y-1 md:col-span-2">
                    <div className="flex items-center justify-between">
                      <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                        <Key size={13} className="text-amber-400" />
                        <span>Mã bản quyền số (License Serial Key):</span>
                      </div>
                      <button
                        onClick={() => {
                          if (licenseStatus?.user?.licenseKey) {
                            navigator.clipboard?.writeText(licenseStatus.user.licenseKey)
                              .then(() => {
                                setCopiedKey(true);
                                setTimeout(() => setCopiedKey(false), 2000);
                              })
                              .catch(() => {
                                getIPC()?.invoke?.('copy-clipboard', licenseStatus.user.licenseKey)?.catch?.(() => {});
                                setCopiedKey(true);
                                setTimeout(() => setCopiedKey(false), 2000);
                              });
                          }
                        }}
                        className="text-[10px] px-2 py-0.5 rounded bg-yellow-500/20 hover:bg-yellow-500/30 text-yellow-300 font-semibold flex items-center gap-1 transition-all"
                      >
                        {copiedKey ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                        <span>{copiedKey ? 'Đã sao chép!' : 'Sao chép mã'}</span>
                      </button>
                    </div>
                    <div className="text-sm md:text-base font-mono font-bold text-yellow-300 tracking-wider bg-slate-950/80 p-2 rounded-lg border border-yellow-500/20 select-all">
                      {licenseStatus?.user?.licenseKey || 'WPS-2026-TDT-OFFICIAL'}
                    </div>
                  </div>

                  {/* Registered & Expiry Dates */}
                  <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-700/80 space-y-1">
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Calendar size={13} className="text-emerald-400" />
                      <span>Ngày đăng ký kích hoạt:</span>
                    </div>
                    <div className="text-xs font-bold text-emerald-400">
                      {licenseStatus?.user?.registeredAtFormatted || 'Vừa kích hoạt'}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Gói: <strong className="text-slate-200">{licenseStatus?.user?.planName}</strong>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-700/80 space-y-1">
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Timer size={13} className="text-red-400" />
                      <span>Ngày hết hạn bản quyền:</span>
                    </div>
                    <div className={`text-xs font-bold ${licenseStatus?.isAdmin ? 'text-yellow-400' : 'text-amber-400'}`}>
                      {licenseStatus?.user?.expiresAtFormatted || 'Theo quy định gói'}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Tình trạng: <strong className="text-emerald-400">Hợp lệ & Đang hoạt động</strong>
                    </div>
                  </div>

                  {/* Hardware ID & Verification */}
                  <div className="p-3 rounded-xl bg-slate-900/50 border border-slate-800 space-y-0.5 md:col-span-2 text-[11px]">
                    <div className="text-slate-400 flex items-center justify-between">
                      <span>Mã phần cứng máy tính (Hardware Fingerprint):</span>
                      <span className="font-mono text-slate-300 font-bold">{licenseStatus?.deviceInfo?.deviceId}</span>
                    </div>
                  </div>
                </div>

                {/* Seal & Signatures */}
                <div className="pt-4 border-t border-yellow-500/20 flex items-center justify-between">
                  {/* Gold Official Stamp */}
                  <div className="flex items-center gap-3">
                    <div className="w-16 h-16 rounded-full border-2 border-yellow-400/80 flex flex-col items-center justify-center p-1 text-center bg-yellow-500/10 shadow-[0_0_15px_rgba(234,179,8,0.2)]">
                      <Award size={18} className="text-yellow-400" />
                      <span className="text-[7px] font-black text-yellow-300 uppercase leading-none mt-0.5">BẢN QUYỀN</span>
                      <span className="text-[6px] font-bold text-yellow-200/90 tracking-tighter">TẠ ĐỨC TỚI</span>
                    </div>
                    <div>
                      <div className="text-xs font-bold text-yellow-300">CHỨNG THỰC BẢN QUYỀN SỐ</div>
                      <div className="text-[10px] text-slate-400">Được bảo hộ & cấp quyền sử dụng hợp pháp trên Windows</div>
                    </div>
                  </div>

                  {/* Digital Signature */}
                  <div className="text-center space-y-0.5">
                    <div className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">
                      Tác quyền & Cấp phép
                    </div>
                    <div className="text-base font-serif italic font-bold text-yellow-300 tracking-wider py-0.5 select-none">
                      Tạ Đức Tới
                    </div>
                    <div className="text-[10px] font-bold text-white uppercase tracking-wider">
                      TẠ ĐỨC TỚI
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-4 border-t border-slate-800 flex items-center justify-between gap-3">
                <button
                  onClick={() => window.print()}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-all border border-slate-700"
                >
                  <Printer size={14} className="text-blue-400" />
                  <span>In / Lưu Giấy Phép (PDF)</span>
                </button>

                <button
                  onClick={() => setShowCertificateModal(false)}
                  className="px-6 py-2 rounded-xl bg-gradient-to-r from-yellow-500 to-amber-500 hover:from-yellow-400 hover:to-amber-400 text-slate-950 font-extrabold text-xs shadow-lg shadow-yellow-500/20 transition-all flex items-center gap-1.5"
                >
                  <Check size={14} />
                  <span>Xác nhận & Bắt đầu sử dụng</span>
                </button>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* ── Notification Toast ────────────────────────────────────────────── */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 animate-in slide-in-from-bottom-5 duration-300 max-w-sm">
          <div className={`p-4 rounded-2xl shadow-2xl border flex items-start gap-3 backdrop-blur-xl ${
            toast.type === 'success' 
              ? 'bg-emerald-950/90 border-emerald-500/50 text-emerald-100 shadow-emerald-900/30' 
              : toast.type === 'error'
              ? 'bg-red-950/90 border-red-500/50 text-red-100 shadow-red-900/30'
              : 'bg-slate-900/90 border-blue-500/50 text-slate-100 shadow-blue-900/30'
          }`}>
            <div className="mt-0.5">
              {toast.type === 'success' && <CheckCircle2 size={18} className="text-emerald-400" />}
              {toast.type === 'error' && <Trash2 size={18} className="text-red-400" />}
              {toast.type === 'info' && <Package size={18} className="text-blue-400" />}
            </div>
            <div className="flex-1">
              <h4 className="font-bold text-xs">{toast.title}</h4>
              <p className="text-xs opacity-80 mt-0.5 leading-relaxed">{toast.desc}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
