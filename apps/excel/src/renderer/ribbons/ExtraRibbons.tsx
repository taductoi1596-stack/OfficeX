import React from 'react';
import { RGroup } from '../SharedComponents';
import {
  Sigma,
  Tag,
  Code2,
  Upload,
  Trash2,
  Columns,
  ListChecks,
  MessageSquarePlus,
  Lock,
  Unlock,
  FileText,
  Grid,
  Maximize2,
  Printer,
  Snowflake,
  Eye,
  ZoomIn,
  RefreshCw,
  Rows,
  Scissors,
} from 'lucide-react';

export interface FormulasRibbonProps {
  showFormulas: boolean;
  namedRangesCount: number;
  onInsertQuickFormula: (fnName: string) => void;
  onOpenNameManager: () => void;
  onToggleShowFormulas: () => void;
}

export function FormulasRibbon({
  showFormulas,
  namedRangesCount,
  onInsertQuickFormula,
  onOpenNameManager,
  onToggleShowFormulas,
}: FormulasRibbonProps) {
  const quickFns = ['SUM', 'AVERAGE', 'COUNT', 'MIN', 'MAX', 'IF', 'VLOOKUP'];
  return (
    <div className="flex h-24 px-2 py-1 items-start gap-1 bg-[#F3F2F1] text-xs overflow-x-auto">
      <RGroup label="Thư viện hàm nhanh">
        <div className="flex items-center gap-1 h-[60px]">
          {quickFns.map((fn) => (
            <button
              key={fn}
              onClick={() => onInsertQuickFormula(fn)}
              className="flex flex-col items-center justify-center px-2 h-[54px] rounded hover:bg-slate-200 min-w-[50px] border border-transparent hover:border-slate-300 transition-colors"
              title={`Chèn hàm ${fn}()`}
            >
              <Sigma size={16} className="text-green-700 mb-0.5" />
              <span className="font-semibold text-[10px] text-slate-800">{fn}</span>
            </button>
          ))}
        </div>
      </RGroup>

      <RGroup label="Tên vùng (Defined Names)">
        <button
          onClick={onOpenNameManager}
          className="flex flex-col items-center justify-center px-3 h-[60px] rounded hover:bg-slate-200 min-w-[82px]"
        >
          <Tag size={22} className="text-blue-600 mb-1" />
          <span className="text-[11px] font-medium">Name Manager</span>
          {namedRangesCount > 0 && (
            <span className="text-[9px] text-blue-700 font-bold">{namedRangesCount} vùng</span>
          )}
        </button>
      </RGroup>

      <RGroup label="Kiểm tra công thức">
        <button
          onClick={onToggleShowFormulas}
          className={`flex flex-col items-center justify-center px-3 h-[60px] rounded min-w-[82px] border transition-colors ${
            showFormulas ? 'bg-green-100 border-green-500 text-green-900' : 'hover:bg-slate-200 border-transparent'
          }`}
        >
          <Code2 size={22} className={showFormulas ? 'text-green-700 mb-1' : 'text-slate-700 mb-1'} />
          <span className="text-[11px] font-medium">{showFormulas ? 'Đang hiện hàm' : 'Hiện công thức'}</span>
        </button>
      </RGroup>
    </div>
  );
}

export interface DataRibbonProps {
  onImportCsv: () => void;
  onRemoveDuplicates: () => void;
  onTextToColumns: () => void;
  onOpenDataValidation: () => void;
  pivotCount?: number;
  onRefreshPivots?: () => void;
}

export function DataRibbon({
  onImportCsv,
  onRemoveDuplicates,
  onTextToColumns,
  onOpenDataValidation,
  pivotCount = 0,
  onRefreshPivots,
}: DataRibbonProps) {
  return (
    <div className="flex h-24 px-2 py-1 items-start gap-1 bg-[#F3F2F1] text-xs overflow-x-auto">
      <RGroup label="Nhập dữ liệu">
        <button
          onClick={onImportCsv}
          className="flex flex-col items-center justify-center px-3 h-[60px] rounded hover:bg-slate-200 min-w-[78px]"
        >
          <Upload size={22} className="text-green-700 mb-1" />
          <span className="text-[11px] font-medium">Import CSV</span>
        </button>
      </RGroup>

      <RGroup label="Công cụ dữ liệu">
        <div className="flex items-center gap-1 h-[60px]">
          <button
            onClick={onRemoveDuplicates}
            className="flex flex-col items-center justify-center px-3 h-[58px] rounded hover:bg-slate-200 min-w-[90px]"
            title="Xóa các dòng trùng lặp trong vùng đang chọn"
          >
            <Trash2 size={20} className="text-red-600 mb-1" />
            <span className="text-[11px] font-medium">Xóa trùng lặp</span>
          </button>

          <button
            onClick={onTextToColumns}
            className="flex flex-col items-center justify-center px-3 h-[58px] rounded hover:bg-slate-200 min-w-[90px]"
            title="Tách văn bản thành nhiều cột"
          >
            <Columns size={20} className="text-blue-600 mb-1" />
            <span className="text-[11px] font-medium">Tách cột</span>
          </button>

          <button
            onClick={onOpenDataValidation}
            className="flex flex-col items-center justify-center px-3 h-[58px] rounded hover:bg-slate-200 min-w-[100px]"
            title="Thiết lập quy tắc kiểm tra dữ liệu (List, Number, Text Length)"
          >
            <ListChecks size={20} className="text-emerald-700 mb-1" />
            <span className="text-[11px] font-medium">Data Validation</span>
          </button>
        </div>
      </RGroup>

      <RGroup label="PivotTable">
        <button
          onClick={onRefreshPivots}
          disabled={!onRefreshPivots || pivotCount === 0}
          className={`flex flex-col items-center justify-center px-3 h-[58px] rounded min-w-[100px] transition-colors ${
            pivotCount > 0 ? 'hover:bg-blue-50 text-blue-800 cursor-pointer' : 'opacity-45 cursor-not-allowed text-slate-500'
          }`}
          title="Đọc lại vùng nguồn và tính toán lại toàn bộ PivotTable trên trang này"
        >
          <RefreshCw size={20} className={pivotCount > 0 ? 'text-blue-600 mb-1' : 'text-slate-400 mb-1'} />
          <span className="text-[11px] font-medium">Làm mới Pivot</span>
          {pivotCount > 0 && (
            <span className="text-[9px] text-blue-700 font-bold">{pivotCount} bảng</span>
          )}
        </button>
      </RGroup>
    </div>
  );
}

export interface ReviewRibbonProps {
  isSheetProtected: boolean;
  activeCellHasNote: boolean;
  onEditCellNote: () => void;
  onDeleteCellNote: () => void;
  onToggleProtectSheet: () => void;
}

export function ReviewRibbon({
  isSheetProtected,
  activeCellHasNote,
  onEditCellNote,
  onDeleteCellNote,
  onToggleProtectSheet,
}: ReviewRibbonProps) {
  return (
    <div className="flex h-24 px-2 py-1 items-start gap-1 bg-[#F3F2F1] text-xs overflow-x-auto">
      <RGroup label="Ghi chú ô (Comments)">
        <div className="flex items-center gap-1 h-[60px]">
          <button
            onClick={onEditCellNote}
            className="flex flex-col items-center justify-center px-3 h-[58px] rounded hover:bg-slate-200 min-w-[92px]"
          >
            <MessageSquarePlus size={20} className="text-amber-600 mb-1" />
            <span className="text-[11px] font-medium">
              {activeCellHasNote ? 'Sửa ghi chú' : 'Thêm ghi chú'}
            </span>
          </button>
          {activeCellHasNote && (
            <button
              onClick={onDeleteCellNote}
              className="flex flex-col items-center justify-center px-3 h-[58px] rounded hover:bg-red-50 text-red-600 min-w-[76px]"
            >
              <Trash2 size={18} className="mb-1" />
              <span className="text-[11px] font-medium">Xóa ghi chú</span>
            </button>
          )}
        </div>
      </RGroup>

      <RGroup label="Bảo vệ (Protect)">
        <button
          onClick={onToggleProtectSheet}
          className={`flex flex-col items-center justify-center px-3 h-[60px] rounded min-w-[96px] border transition-colors ${
            isSheetProtected
              ? 'bg-red-50 border-red-400 text-red-800'
              : 'hover:bg-slate-200 border-transparent text-slate-700'
          }`}
        >
          {isSheetProtected ? (
            <Lock size={22} className="text-red-600 mb-1" />
          ) : (
            <Unlock size={22} className="text-green-700 mb-1" />
          )}
          <span className="text-[11px] font-medium">
            {isSheetProtected ? 'Mở khóa Sheet' : 'Khóa Sheet'}
          </span>
        </button>
      </RGroup>
    </div>
  );
}

export interface PageLayoutRibbonProps {
  orientation: 'portrait' | 'landscape';
  showGridlines: boolean;
  fitToPage: boolean;
  printTitles: boolean;
  printHeader: string;
  printFooter: string;
  showPageBreaks: boolean;
  printAreaLabel: string;
  onToggleOrientation: () => void;
  onToggleGridlines: () => void;
  onToggleFitToPage: () => void;
  onTogglePrintTitles: () => void;
  onChangePrintHeader: (val: string) => void;
  onChangePrintFooter: (val: string) => void;
  onTogglePageBreaks: () => void;
  onSetPrintArea: () => void;
  onClearPrintArea: () => void;
}

export function PageLayoutRibbon({
  orientation,
  showGridlines,
  fitToPage,
  printTitles,
  printHeader,
  printFooter,
  showPageBreaks,
  printAreaLabel,
  onToggleOrientation,
  onToggleGridlines,
  onToggleFitToPage,
  onTogglePrintTitles,
  onChangePrintHeader,
  onChangePrintFooter,
  onTogglePageBreaks,
  onSetPrintArea,
  onClearPrintArea,
}: PageLayoutRibbonProps) {
  return (
    <div className="flex h-24 px-2 py-1 items-start gap-1 bg-[#F3F2F1] text-xs overflow-x-auto">
      <RGroup label="Thiết lập trang">
        <div className="flex items-center gap-1 h-[60px]">
          <button
            onClick={onToggleOrientation}
            className="flex flex-col items-center justify-center px-3 h-[58px] rounded hover:bg-slate-200 min-w-[86px]"
          >
            <FileText
              size={20}
              className={`text-blue-600 mb-1 transition-transform ${orientation === 'landscape' ? 'rotate-90' : ''}`}
            />
            <span className="text-[11px] font-medium">
              {orientation === 'portrait' ? 'Khổ dọc (Portrait)' : 'Khổ ngang (Landscape)'}
            </span>
          </button>

          <button
            onClick={onToggleFitToPage}
            className={`flex flex-col items-center justify-center px-3 h-[58px] rounded min-w-[86px] border ${
              fitToPage ? 'bg-blue-50 border-blue-400 text-blue-800' : 'hover:bg-slate-200 border-transparent'
            }`}
          >
            <Maximize2 size={20} className="text-blue-600 mb-1" />
            <span className="text-[11px] font-medium">Fit to Page</span>
          </button>

          <button
            onClick={onSetPrintArea}
            className="flex flex-col items-center justify-center px-3 h-[58px] rounded hover:bg-slate-200 min-w-[92px]"
            title="Đặt vùng đang chọn làm vùng in"
          >
            <Printer size={20} className="text-green-700 mb-1" />
            <span className="text-[11px] font-medium">Đặt vùng in</span>
            {printAreaLabel && (
              <span className="text-[9px] text-green-700 font-bold">{printAreaLabel}</span>
            )}
          </button>

          <button
            onClick={onTogglePrintTitles}
            className={`flex flex-col items-center justify-center px-3 h-[58px] rounded min-w-[92px] border ${
              printTitles ? 'bg-blue-50 border-blue-400 text-blue-800' : 'hover:bg-slate-200 border-transparent'
            }`}
            title="Lặp dòng tiêu đề 1 trên mỗi trang in (dùng thead)"
          >
            <Rows size={20} className="text-blue-600 mb-1" />
            <span className="text-[11px] font-medium">Lặp dòng 1</span>
          </button>

          <button
            onClick={onTogglePageBreaks}
            className={`flex flex-col items-center justify-center px-3 h-[58px] rounded min-w-[96px] border ${
              showPageBreaks ? 'bg-blue-50 border-blue-500 text-blue-900' : 'hover:bg-slate-200 border-transparent'
            }`}
            title="Hiển thị đường nét đứt xanh mô phỏng ranh giới trang in trên lưới"
          >
            <Scissors size={20} className="text-blue-600 mb-1" />
            <span className="text-[11px] font-medium">Xem ngắt trang</span>
          </button>

          {printAreaLabel && (
            <button
              onClick={onClearPrintArea}
              className="flex flex-col items-center justify-center px-2 h-[58px] rounded hover:bg-slate-200 text-slate-600"
            >
              <span className="text-[10px]">Xóa vùng in</span>
            </button>
          )}
        </div>
      </RGroup>

      <RGroup label="Đầu / Chân trang in">
        <div className="flex flex-col justify-center gap-1 h-[60px] px-1">
          <div className="flex items-center gap-1.5">
            <label className="text-[10px] font-semibold text-slate-600 w-10">Header:</label>
            <input
              type="text"
              value={printHeader}
              onChange={(e) => onChangePrintHeader(e.target.value)}
              placeholder="Tiêu đề đầu trang in..."
              className="w-40 px-1.5 py-0.5 text-[11px] border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-[10px] font-semibold text-slate-600 w-10">Footer:</label>
            <input
              type="text"
              value={printFooter}
              onChange={(e) => onChangePrintFooter(e.target.value)}
              placeholder="Chú thích chân trang in..."
              className="w-40 px-1.5 py-0.5 text-[11px] border border-slate-300 rounded bg-white outline-none focus:border-blue-500"
            />
          </div>
        </div>
      </RGroup>

      <RGroup label="Tùy chọn trang tính">
        <button
          onClick={onToggleGridlines}
          className={`flex flex-col items-center justify-center px-3 h-[60px] rounded min-w-[86px] border ${
            showGridlines ? 'bg-green-50 border-green-400 text-green-800' : 'hover:bg-slate-200 border-transparent'
          }`}
        >
          <Grid size={20} className="text-slate-700 mb-1" />
          <span className="text-[11px] font-medium">
            {showGridlines ? 'Ẩn đường lưới' : 'Hiện đường lưới'}
          </span>
        </button>
      </RGroup>
    </div>
  );
}

export interface ViewRibbonProps {
  freezePanesAt: { row: number; col: number } | null;
  showGridlines: boolean;
  formulaBarVisible: boolean;
  zoom: number;
  onToggleFreezePanes: () => void;
  onToggleGridlines: () => void;
  onToggleFormulaBar: () => void;
  onSetZoom: (z: number) => void;
}

export function ViewRibbon({
  freezePanesAt,
  showGridlines,
  formulaBarVisible,
  zoom,
  onToggleFreezePanes,
  onToggleGridlines,
  onToggleFormulaBar,
  onSetZoom,
}: ViewRibbonProps) {
  return (
    <div className="flex h-24 px-2 py-1 items-start gap-1 bg-[#F3F2F1] text-xs overflow-x-auto">
      <RGroup label="Hiển thị (Show)">
        <div className="flex items-center gap-1 h-[60px]">
          <button
            onClick={onToggleGridlines}
            className={`flex flex-col items-center justify-center px-3 h-[58px] rounded min-w-[82px] border ${
              showGridlines ? 'bg-green-50 border-green-400 text-green-800' : 'hover:bg-slate-200 border-transparent'
            }`}
          >
            <Grid size={20} className="mb-1" />
            <span className="text-[11px] font-medium">Đường lưới</span>
          </button>

          <button
            onClick={onToggleFormulaBar}
            className={`flex flex-col items-center justify-center px-3 h-[58px] rounded min-w-[86px] border ${
              formulaBarVisible ? 'bg-green-50 border-green-400 text-green-800' : 'hover:bg-slate-200 border-transparent'
            }`}
          >
            <Eye size={20} className="mb-1" />
            <span className="text-[11px] font-medium">Thanh công thức</span>
          </button>
        </div>
      </RGroup>

      <RGroup label="Cửa sổ (Window)">
        <button
          onClick={onToggleFreezePanes}
          className={`flex flex-col items-center justify-center px-3 h-[60px] rounded min-w-[96px] border ${
            freezePanesAt ? 'bg-blue-50 border-blue-400 text-blue-800' : 'hover:bg-slate-200 border-transparent'
          }`}
          title="Cố định hàng & cột tại ô đang chọn"
        >
          <Snowflake size={20} className="text-blue-600 mb-1" />
          <span className="text-[11px] font-medium">
            {freezePanesAt ? `Bỏ cố định (${freezePanesAt.row},${freezePanesAt.col})` : 'Freeze Panes'}
          </span>
        </button>
      </RGroup>

      <RGroup label="Thu phóng (Zoom)">
        <div className="flex items-center gap-1 h-[60px]">
          <ZoomIn size={16} className="text-slate-600 mr-1" />
          {[0.75, 1, 1.25, 1.5, 2].map((z) => (
            <button
              key={z}
              onClick={() => onSetZoom(z)}
              className={`px-2 py-1 rounded text-[11px] font-semibold border ${
                Math.abs(zoom - z) < 0.01
                  ? 'bg-green-700 text-white border-green-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              {Math.round(z * 100)}%
            </button>
          ))}
        </div>
      </RGroup>
    </div>
  );
}
