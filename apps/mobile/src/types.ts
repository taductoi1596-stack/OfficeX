export type AppKind = 'word' | 'excel' | 'powerpoint';

export interface PlanInfo {
  id: '1m' | '3m' | '6m' | '1y';
  name: string;
  durationDays: number;
  amountVnd: number;
  priceFormatted: string;
  badge?: string;
}

export interface BankInfo {
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
}

export interface LicenseUser {
  id: string;
  email: string;
  fullName: string;
  role: 'admin' | 'user';
  status: string;
  planId: string;
  planName: string;
  avatarUrl?: string;
  expiresAt: number;
  expiresAtFormatted: string;
  licenseKey: string;
}

export interface LicenseStatus {
  isLoggedIn: boolean;
  isAdmin: boolean;
  isUnlicensed: boolean;
  isPendingApproval: boolean;
  isExpired: boolean;
  canAccessApps: boolean;
  requiresPurchase: boolean;
  user: LicenseUser;
  timeRemaining: {
    totalMs: number;
    days: number;
    formatted: string;
  };
  plans?: PlanInfo[];
  bank?: BankInfo;
}

export interface PaymentRequest {
  id: string;
  planId: string;
  planName: string;
  amountVnd: number;
  transferContent: string;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  qrUrl: string;
  status: 'pending' | 'awaiting_approval' | 'approved' | 'rejected';
  createdAt?: number;
}

export interface TemplateItem {
  id: string;
  title: string;
  app: AppKind;
  topic: string;
  desc: string;
  badge?: string;
  sections: string[];
}

export interface RecentDocument {
  id: string;
  title: string;
  app: AppKind;
  fileName: string;
  localUri?: string;
  sizeLabel: string;
  updatedAt: number;
  content?: string;
  cloudDocId?: string;
  cloudUpdatedAt?: number;
}

export interface CloudDocumentRecord {
  id: string;
  title: string;
  type: 'WORD' | 'EXCEL' | 'POWERPOINT';
  content?: Record<string, any> | null;
  version?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface MobileVersionInfo {
  version: string;
  minVersion: string;
  releasedAt: string;
  downloadUrl: string;
  notes: string;
}

export interface WordParagraph {
  text: string;
  bold?: boolean;
  italic?: boolean;
  size?: number;
  color?: string;
  style?: 'Heading1' | 'Heading2' | 'Normal';
}

export type ExcelNumberFormat = 'general' | 'vnd' | 'percent' | 'number';

export interface ExcelCellStyle {
  bold?: boolean;
  align?: 'left' | 'center' | 'right';
  bgColor?: string;
  textColor?: string;
  format?: ExcelNumberFormat;
}

export interface ExcelSheetData {
  name: string;
  rows: string[][];
  cellStyles?: Record<string, ExcelCellStyle>;
}

export type SlideLayout = 'title' | 'bullets' | 'two-column' | 'quote';

export interface SlideItem {
  id: string;
  title: string;
  body: string;
  bodyRight?: string;
  layout?: SlideLayout;
  bgColor: string;
  bgGradient?: string;
  accentColor: string;
  imageDataUrl?: string;
}

export interface AppSettings {
  theme: 'dark' | 'light';
  fontSize: 'small' | 'medium' | 'large';
  autoSave: boolean;
  autoSaveIntervalSec: number;
}

export interface ActiveEditorState {
  app: AppKind;
  title: string;
  fileName: string;
  templateId?: string;
  wordHtml?: string;
  excelSheets?: ExcelSheetData[];
  pptSlides?: SlideItem[];
  readOnlyPdfUrl?: string;
  docId?: string;
}
