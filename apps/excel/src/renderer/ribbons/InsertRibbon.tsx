import React from 'react';
import { RBtn, RGroup } from '../SharedComponents';
import { Button } from '@officex/ui';
import { Dropdown } from '@officex/ui';
import { 
  Table2, Table, ClipboardList, Image, Shapes, CheckSquare,
  BarChart2, LineChart, ScatterChart, PieChart, BarChart, AreaChart, GitMerge,
  Filter, Link, MessageSquarePlus, Type, ChevronDown, Sparkles, Database,
  ArrowUpCircle, Search, Globe
} from 'lucide-react';
import { CommandDispatcher } from '../CommandDispatcher';
import { ShapesMenu } from './ShapesMenu';

export function InsertRibbon() {
  const [urlModalOpen, setUrlModalOpen] = React.useState(false);
  const [imageUrl, setImageUrl] = React.useState('');
  const [urlError, setUrlError] = React.useState('');

  const handleInsertImagePC = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const src = typeof reader.result === 'string' ? reader.result : '';
        if (src) {
          const probe = new window.Image();
          probe.onload = () => {
            const maxW = 320;
            const ratio = probe.naturalWidth > 0 ? Math.min(1, maxW / probe.naturalWidth) : 1;
            CommandDispatcher.dispatch('EXCEL.INSERT.IMAGE', {
              src,
              name: file.name,
              width: Math.max(80, Math.round((probe.naturalWidth || 260) * ratio)),
              height: Math.max(60, Math.round((probe.naturalHeight || 180) * ratio)),
            });
          };
          probe.onerror = () => {
            CommandDispatcher.dispatch('EXCEL.INSERT.IMAGE', {
              src,
              name: file.name,
              width: 260,
              height: 180,
            });
          };
          probe.src = src;
        }
      };
      reader.readAsDataURL(file);
    };
    input.click();
  };

  const handleInsertImageStock = () => {
    // Provide clean inline SVG stock graphic placeholders
    const svg = encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200" viewBox="0 0 320 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#107C41"/><stop offset="100%" stop-color="#2563EB"/></linearGradient></defs><rect width="320" height="200" rx="12" fill="url(#g)"/><circle cx="245" cy="58" r="24" fill="#FDE047" opacity="0.9"/><path d="M0 165 L95 85 L165 140 L225 98 L320 168 L320 200 L0 200 Z" fill="rgba(255,255,255,0.28)"/><text x="20" y="34" fill="#fff" font-family="Segoe UI, sans-serif" font-size="14" font-weight="bold">OfficeX Graphic</text></svg>`
    );
    CommandDispatcher.dispatch('EXCEL.INSERT.IMAGE', {
      src: `data:image/svg+xml;utf8,${svg}`,
      name: 'Stock Graphic',
      width: 300,
      height: 188,
    });
  };

  const handleInsertImageWeb = () => {
    setImageUrl('');
    setUrlError('');
    setUrlModalOpen(true);
  };

  const submitWebImageUrl = () => {
    const trimmed = imageUrl.trim();
    if (!/^https?:\/\/.+/i.test(trimmed) && !/^data:image\//i.test(trimmed)) {
      setUrlError('Vui lòng nhập URL ảnh hợp lệ (https://... hoặc data:image/...)');
      return;
    }
    CommandDispatcher.dispatch('EXCEL.INSERT.IMAGE', {
      src: trimmed,
      name: 'Web Image',
      width: 300,
      height: 200,
    });
    setUrlModalOpen(false);
    setImageUrl('');
  };

  return (
    <div className="flex h-24 px-2 py-1 items-start gap-1 bg-[#F3F2F1] text-xs">
      
      {/* Bảng */}
      <RGroup label="Bảng">
        <div className="flex gap-1">
          <Dropdown
            trigger={
              <div className="flex flex-col items-center justify-center min-w-[60px] h-[60px] rounded hover:bg-slate-200">
                <button 
                  className="flex-1 w-full flex items-center justify-center p-1 rounded-t hover:bg-slate-300"
                  onClick={(e) => {
                    e.stopPropagation();
                    CommandDispatcher.dispatch('EXCEL.INSERT.PIVOT_TABLE');
                  }}
                >
                  <Table2 size={24} className="text-blue-600" />
                </button>
                <div className="flex items-center gap-1 p-1 text-[11px] leading-none hover:bg-slate-300 rounded-b w-full justify-center">
                  PivotTable <ChevronDown size={10} />
                </div>
              </div>
            }
            items={[
              { 
                id: 'from_table', 
                label: <div className="flex items-center gap-2"><Table2 size={16} className="text-slate-600" /><span>Từ Bảng/Dải ô</span></div>, 
                onClick: () => CommandDispatcher.dispatch('EXCEL.INSERT.PIVOT_TABLE') 
              },
              { 
                id: 'from_external', 
                label: <div className="flex items-center gap-2"><Database size={16} className="text-slate-600" /><span>Từ Dữ liệu bên ngoài</span></div>, 
                onClick: () => {} 
              }
            ]}
          />
          <button 
            className="flex flex-col items-center justify-center p-1 hover:bg-slate-200 rounded min-w-[50px] h-[60px]"
            onClick={() => {
              CommandDispatcher.dispatch('EXCEL.DIALOG.INSERT_TABLE');
            }}
          >
            <Table size={24} className="text-blue-600 mb-1" />
            <span>Bảng</span>
          </button>
        </div>
      </RGroup>


      {/* Hình minh họa */}
      <RGroup label="Hình minh họa">
        <div className="flex gap-1">
          <Dropdown
            trigger={
              <button className="flex flex-col items-center justify-center p-1 hover:bg-slate-200 rounded min-w-[60px] h-[60px]">
                <Image size={24} className="text-slate-600 mb-1" />
                <span className="flex items-center gap-1">Hình ảnh <ChevronDown size={10} /></span>
              </button>
            }
            items={[
              { 
                id: 'header', 
                label: <div className="text-[12px] font-semibold text-[#B95B14] pb-1 mb-1 cursor-default">Chèn Hình ảnh Từ</div>, 
                onClick: (e?: any) => { e?.stopPropagation?.(); } 
              },
              { 
                id: 'from_pc', 
                label: (
                  <div className="flex items-center gap-2">
                    <div className="relative flex-shrink-0 w-4 h-4">
                      <Image size={16} className="text-slate-700" />
                      <ArrowUpCircle size={10} className="absolute -bottom-1 -right-1 bg-white rounded-full text-blue-500" />
                    </div>
                    <span>Thiết bị này...</span>
                  </div>
                ), 
                onClick: handleInsertImagePC 
              },
              { 
                id: 'from_stock', 
                label: (
                  <div className="flex items-center gap-2">
                    <div className="relative flex-shrink-0 w-4 h-4">
                      <Image size={16} className="text-slate-700" />
                      <Search size={10} className="absolute -bottom-1 -right-1 bg-white rounded-full text-blue-500 p-[1px]" />
                    </div>
                    <span>Hình ảnh trong kho ảnh dự trữ...</span>
                  </div>
                ), 
                onClick: handleInsertImageStock 
              },
              { 
                id: 'from_web', 
                label: (
                  <div className="flex items-center gap-2">
                    <div className="relative flex-shrink-0 w-4 h-4">
                      <Image size={16} className="text-slate-700" />
                      <Globe size={10} className="absolute -bottom-1 -right-1 bg-white rounded-full text-blue-500 p-[1px]" />
                    </div>
                    <span>Tìm kiếm trên web...</span>
                  </div>
                ), 
                onClick: handleInsertImageWeb 
              }
            ]}
          />
          <Dropdown
            trigger={
              <button className="flex flex-col items-center justify-center p-1 hover:bg-slate-200 rounded min-w-[50px] h-[60px]">
                <Shapes size={24} className="text-slate-600 mb-1" />
                <span className="flex items-center gap-1">Hình <ChevronDown size={10} /></span>
              </button>
            }
          >
            <ShapesMenu />
          </Dropdown>
        </div>
      </RGroup>

      {/* Hộp kiểm */}
      <RGroup label="Kiểm soát ô">
        <button
          className="flex flex-col items-center justify-center p-1 hover:bg-slate-200 rounded min-w-[60px] h-[60px]"
          onClick={() => CommandDispatcher.dispatch('EXCEL.INSERT.CHECKBOX', {})}
        >
          <CheckSquare size={24} className="text-slate-600 mb-1" />
          <span>Hộp kiểm</span>
        </button>
      </RGroup>

      {/* Biểu đồ */}
      <RGroup label="Biểu đồ">
        <div className="flex flex-col gap-0.5 h-full justify-center">
          <div className="flex gap-0.5">
            <button title="Biểu đồ Cột" className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200"
              onClick={() => CommandDispatcher.dispatch('EXCEL.INSERT.CHART', { type: 'bar' })}>
              <BarChart2 size={16} className="text-blue-600" />
            </button>
            <button title="Biểu đồ Đường" className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200"
              onClick={() => CommandDispatcher.dispatch('EXCEL.INSERT.CHART', { type: 'line' })}>
              <LineChart size={16} className="text-blue-600" />
            </button>
            <button title="Biểu đồ Vùng" className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200"
              onClick={() => CommandDispatcher.dispatch('EXCEL.INSERT.CHART', { type: 'area' })}>
              <AreaChart size={16} className="text-blue-600" />
            </button>
            <button title="Biểu đồ Tròn" className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200"
              onClick={() => CommandDispatcher.dispatch('EXCEL.INSERT.CHART', { type: 'pie' })}>
              <PieChart size={16} className="text-blue-600" />
            </button>
          </div>
          <div className="flex gap-0.5">
            <button title="Biểu đồ Donut" className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200"
              onClick={() => CommandDispatcher.dispatch('EXCEL.INSERT.CHART', { type: 'donut' })}>
              <PieChart size={16} className="text-purple-600" strokeWidth={1} />
            </button>
            <button title="Biểu đồ Phân tán" className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200"
              onClick={() => CommandDispatcher.dispatch('EXCEL.INSERT.CHART', { type: 'scatter' })}>
              <ScatterChart size={16} className="text-blue-600" />
            </button>
            <button title="Biểu đồ Radar" className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200"
              onClick={() => CommandDispatcher.dispatch('EXCEL.INSERT.CHART', { type: 'radar' })}>
              <GitMerge size={16} className="text-blue-600" />
            </button>
            <button title="Biểu đồ Thác nước" className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200"
              onClick={() => CommandDispatcher.dispatch('EXCEL.INSERT.CHART', { type: 'waterfall' })}>
              <BarChart size={16} className="text-blue-600" />
            </button>
          </div>
        </div>
      </RGroup>

      {urlModalOpen && (
        <div
          className="fixed inset-0 z-[9999] bg-black/40 flex items-center justify-center"
          onClick={() => setUrlModalOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl shadow-2xl w-[400px] p-5 flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800">Chèn ảnh từ URL</h3>
              <button
                className="text-slate-400 hover:text-slate-700 text-sm"
                onClick={() => setUrlModalOpen(false)}
              >
                ✕
              </button>
            </div>
            <input
              autoFocus
              type="url"
              value={imageUrl}
              onChange={(e) => {
                setImageUrl(e.target.value);
                setUrlError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitWebImageUrl();
                if (e.key === 'Escape') setUrlModalOpen(false);
              }}
              placeholder="https://example.com/image.png"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs outline-none focus:border-green-600"
            />
            {urlError && <div className="text-[11px] text-red-600">{urlError}</div>}
            <div className="flex justify-end gap-2 mt-1">
              <button
                className="px-3 py-1.5 rounded-lg text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium"
                onClick={() => setUrlModalOpen(false)}
              >
                Hủy
              </button>
              <button
                className="px-3 py-1.5 rounded-lg text-xs bg-green-700 hover:bg-green-800 text-white font-semibold"
                onClick={submitWebImageUrl}
              >
                Chèn ảnh
              </button>
            </div>
          </div>
        </div>
      )}
    
    </div>
  );
}
