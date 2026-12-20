import React, { useEffect, useState } from 'react';
import { RGroup } from '../SharedComponents';
import { DrawStore, DrawState, DrawTool } from './DrawStore';

const SWATCH_COLORS = [
  '#0f172a',
  '#1d4ed8',
  '#dc2626',
  '#16a34a',
  '#facc15',
  '#f97316',
  '#9333ea',
];

const IconPointer = () => (
  <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z" />
    <path d="M13 13l6 6" />
  </svg>
);
const IconPen = () => (
  <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M12 19l7-7 3 3-7 7-3-3z" />
    <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
    <path d="M2 2l7.586 7.586" />
    <circle cx="11" cy="11" r="2" />
  </svg>
);
const IconHighlighter = () => (
  <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12l5.66-5.66 8.94 8.94z" />
    <path d="M12.93 19.07L16 22h4.5l-4.5-4.5" />
    <path d="M18.83 5.17l-3.53 3.54" />
  </svg>
);
const IconEraser = () => (
  <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M20 20H7L3 16C2 15 2 13 3 12L13 2L22 11L20 13" />
    <path d="M17.5 15.5L10 8" />
  </svg>
);
const IconUndo = () => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M3 7v6h6" />
    <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
  </svg>
);
const IconTrash = () => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6l-1 14H6L5 6" />
    <path d="M10 11v6M14 11v6" />
  </svg>
);

function ToolBtn({
  active,
  onClick,
  icon,
  label,
  title,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  title?: string;
}) {
  return (
    <button
      title={title || label}
      onMouseDown={(e) => {
        e.preventDefault();
        onClick();
      }}
      className={`flex flex-col items-center justify-center w-14 h-[52px] rounded px-1 border transition-colors ${
        active
          ? 'bg-blue-100 text-blue-800 border-blue-400 font-semibold'
          : 'border-transparent text-slate-700 hover:bg-slate-200'
      }`}
    >
      <span className="mb-1">{icon}</span>
      <span className="text-[10px] leading-tight">{label}</span>
    </button>
  );
}

export function DrawRibbon() {
  const [ds, setDs] = useState<DrawState>(() => DrawStore.getState());
  useEffect(() => DrawStore.subscribe(setDs), []);

  const activeWidth =
    ds.tool === 'highlighter'
      ? ds.highlighterWidth
      : ds.tool === 'eraser'
        ? ds.eraserWidth
        : ds.penWidth;

  const setTool = (tool: DrawTool) => DrawStore.setTool(tool);

  const modeHint =
    ds.tool === 'select'
      ? 'Chọn / Chỉnh sửa văn bản'
      : ds.tool === 'pen'
        ? 'Đang vẽ — Bút'
        : ds.tool === 'highlighter'
          ? 'Đang vẽ — Bút dạ quang'
          : 'Đang tẩy nét vẽ';

  return (
    <>
      <RGroup label="Tools">
        <div className="flex gap-1 items-center">
          <ToolBtn
            active={ds.tool === 'select'}
            onClick={() => setTool('select')}
            icon={<IconPointer />}
            label="Select"
            title="Chế độ chọn văn bản (tắt vẽ)"
          />
          <ToolBtn
            active={ds.tool === 'pen'}
            onClick={() => setTool('pen')}
            icon={<IconPen />}
            label="Pen"
            title="Bút vẽ"
          />
          <ToolBtn
            active={ds.tool === 'highlighter'}
            onClick={() => setTool('highlighter')}
            icon={<IconHighlighter />}
            label="Highlight"
            title="Bút dạ quang bán trong suốt"
          />
          <ToolBtn
            active={ds.tool === 'eraser'}
            onClick={() => setTool('eraser')}
            icon={<IconEraser />}
            label="Eraser"
            title="Tẩy nét vẽ"
          />
        </div>
      </RGroup>

      <RGroup label="Color">
        <div className="flex items-center gap-1.5 h-[52px] px-1">
          <div className="flex items-center gap-1">
            {SWATCH_COLORS.map((hex) => (
              <button
                key={hex}
                title={hex}
                onMouseDown={(e) => {
                  e.preventDefault();
                  DrawStore.setColor(hex);
                  if (ds.tool === 'select' || ds.tool === 'eraser') {
                    DrawStore.setTool('pen');
                  }
                }}
                className={`w-5 h-5 rounded-full border transition-transform ${
                  ds.color.toLowerCase() === hex.toLowerCase()
                    ? 'scale-110 ring-2 ring-blue-500 border-white'
                    : 'border-slate-300 hover:scale-105'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
          <label
            className="flex flex-col items-center cursor-pointer ml-1"
            title="Chọn màu tùy chỉnh"
          >
            <input
              type="color"
              value={ds.color}
              onChange={(e) => {
                DrawStore.setColor(e.target.value);
                if (ds.tool === 'select' || ds.tool === 'eraser') {
                  DrawStore.setTool('pen');
                }
              }}
              className="w-6 h-6 p-0 border-0 rounded cursor-pointer bg-transparent"
            />
            <span className="text-[9px] text-slate-500">More</span>
          </label>
        </div>
      </RGroup>

      <RGroup label="Stroke Width">
        <div className="flex flex-col justify-center gap-1 h-[52px] px-2 min-w-[140px]">
          <div className="flex items-center justify-between text-[10px] text-slate-600">
            <span>Độ dày</span>
            <span className="font-semibold text-slate-800">{activeWidth}px</span>
          </div>
          <input
            type="range"
            min={ds.tool === 'highlighter' ? 8 : ds.tool === 'eraser' ? 8 : 1}
            max={ds.tool === 'highlighter' ? 40 : ds.tool === 'eraser' ? 56 : 16}
            value={activeWidth}
            onChange={(e) => DrawStore.setWidth(Number(e.target.value))}
            className="w-full accent-blue-600 cursor-pointer h-1.5"
          />
          <div className="flex gap-1">
            {(ds.tool === 'highlighter' ? [12, 18, 28] : [2, 4, 8]).map((w) => (
              <button
                key={w}
                onMouseDown={(e) => {
                  e.preventDefault();
                  DrawStore.setWidth(w);
                }}
                className={`flex-1 text-[9px] py-0.5 rounded border ${
                  activeWidth === w
                    ? 'bg-blue-100 border-blue-400 text-blue-800 font-semibold'
                    : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {w}px
              </button>
            ))}
          </div>
        </div>
      </RGroup>

      <RGroup label="Ink Actions">
        <div className="flex gap-1 items-center">
          <button
            disabled={ds.strokes.length === 0}
            onMouseDown={(e) => {
              e.preventDefault();
              DrawStore.undo();
            }}
            className="flex flex-col items-center justify-center w-14 h-[52px] rounded border border-transparent hover:bg-slate-200 disabled:opacity-40 text-slate-700"
            title="Hoàn tác nét vẽ cuối"
          >
            <IconUndo />
            <span className="text-[10px] mt-1">Undo</span>
          </button>
          <button
            disabled={ds.strokes.length === 0}
            onMouseDown={(e) => {
              e.preventDefault();
              DrawStore.clear();
            }}
            className="flex flex-col items-center justify-center w-14 h-[52px] rounded border border-transparent hover:bg-red-100 disabled:opacity-40 text-red-700"
            title="Xóa toàn bộ nét vẽ"
          >
            <IconTrash />
            <span className="text-[10px] mt-1">Clear</span>
          </button>
        </div>
      </RGroup>

      <div className="flex flex-col justify-center h-[52px] px-3 ml-1 text-[10px] text-slate-500">
        <span className="font-semibold text-slate-700">{modeHint}</span>
        <span>{ds.strokes.length} nét vẽ đã lưu tự động</span>
      </div>
    </>
  );
}
