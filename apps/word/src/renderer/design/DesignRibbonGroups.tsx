import React, { useEffect, useState } from 'react';
import { RGroup, RBtn } from '../SharedComponents';
import { CommandDispatcher } from '../CommandDispatcher';
import { DesignEngine, DesignState, THEME_PALETTES, FONT_SETS } from './DesignEngine';

const I = {
  Palette: (p: any) => <svg width={p.size} height={p.size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="13.5" cy="6.5" r=".5"/><circle cx="17.5" cy="10.5" r=".5"/><circle cx="8.5" cy="7.5" r=".5"/><circle cx="6.5" cy="12.5" r=".5"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.992 6.012 17.5 2 12 2z"/></svg>,
  Refresh: (p: any) => <svg width={p.size} height={p.size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>,
  Type: (p: any) => <svg width={p.size} height={p.size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/></svg>,
  Square: (p: any) => <svg width={p.size} height={p.size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/></svg>,
  Image: (p: any) => <svg width={p.size} height={p.size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>,
  Cpu: (p: any) => <svg width={p.size} height={p.size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="4" width="16" height="16" rx="2" ry="2"/><rect x="9" y="9" width="6" height="6"/></svg>,
};

const PAGE_COLOR_SWATCHES = [
  { color: '#ffffff', label: 'White' },
  { color: '#fef9e7', label: 'Cream' },
  { color: '#eff6ff', label: 'Ice Blue' },
  { color: '#f0fdf4', label: 'Mint' },
  { color: '#fdf2f8', label: 'Blush' },
  { color: '#f1f5f9', label: 'Cool Gray' },
  { color: '#1e293b', label: 'Slate Dark' },
];

export function DesignRibbonGroups() {
  const [ds, setDs] = useState<DesignState>(() => DesignEngine.getState());
  const [customWatermark, setCustomWatermark] = useState(ds.watermark.text || 'CONFIDENTIAL');

  useEffect(() => DesignEngine.subscribe(setDs), []);

  return (
    <>
      <RGroup label="Theme Palettes">
        <div className="flex items-center gap-1 h-[54px] px-1">
          {THEME_PALETTES.map(p => {
            const active = ds.themeId === p.id;
            return (
              <button
                key={p.id}
                title={p.name}
                onMouseDown={(e) => { e.preventDefault(); DesignEngine.setTheme(p.id); }}
                className={`flex flex-col items-center px-1.5 py-1 rounded border text-[9px] transition-all ${
                  active ? 'border-blue-600 bg-blue-50 shadow-sm' : 'border-slate-200 bg-white hover:border-blue-300'
                }`}
              >
                <div className="flex gap-0.5 mb-1">
                  {p.swatches.slice(0, 4).map((c, i) => (
                    <span key={i} className="w-2.5 h-3.5 rounded-[1px]" style={{ background: c }} />
                  ))}
                </div>
                <span className="truncate max-w-[52px] text-slate-700 font-medium">{p.name.split(' ')[0]}</span>
              </button>
            );
          })}
        </div>
      </RGroup>

      <RGroup label="Fonts">
        <div className="flex flex-col justify-center gap-1 h-[54px] px-1">
          <select
            value={ds.fontSetId}
            onChange={(e) => DesignEngine.setFontSet(e.target.value)}
            className="h-6 text-[11px] border border-slate-300 rounded px-1.5 bg-white text-slate-800 max-w-[165px]"
          >
            {FONT_SETS.map(fs => (
              <option key={fs.id} value={fs.id}>{fs.name}</option>
            ))}
          </select>
          <select
            value={ds.spacing}
            onChange={(e) => DesignEngine.setSpacing(e.target.value as any)}
            className="h-6 text-[11px] border border-slate-300 rounded px-1.5 bg-white text-slate-800 max-w-[165px]"
          >
            <option value="normal">Spacing: Normal</option>
            <option value="none">Spacing: None</option>
            <option value="compact">Spacing: Compact</option>
            <option value="open">Spacing: Open</option>
            <option value="relaxed">Spacing: Relaxed</option>
          </select>
        </div>
      </RGroup>

      <RGroup label="Watermark">
        <div className="flex items-center gap-1.5 h-[54px] px-1">
          <div className="flex flex-col gap-1">
            <div className="flex gap-1">
              {['CONFIDENTIAL', 'DRAFT', 'SAMPLE'].map(preset => (
                <button
                  key={preset}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    DesignEngine.setWatermark({ enabled: true, text: preset, imageUrl: undefined });
                    setCustomWatermark(preset);
                  }}
                  className={`px-1.5 py-0.5 text-[10px] rounded border ${
                    ds.watermark.enabled && ds.watermark.text === preset
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {preset === 'CONFIDENTIAL' ? 'Confidential' : preset === 'DRAFT' ? 'Draft' : 'Sample'}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <input
                value={customWatermark}
                onChange={(e) => setCustomWatermark(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && customWatermark.trim()) {
                    DesignEngine.setWatermark({ enabled: true, text: customWatermark.trim(), imageUrl: undefined });
                  }
                }}
                placeholder="Custom watermark..."
                className="h-5 w-28 text-[10px] border border-slate-300 rounded px-1.5 bg-white text-slate-800"
              />
              <button
                onMouseDown={(e) => {
                  e.preventDefault();
                  if (customWatermark.trim()) {
                    DesignEngine.setWatermark({ enabled: true, text: customWatermark.trim(), imageUrl: undefined });
                  }
                }}
                className="h-5 px-1.5 text-[10px] bg-blue-600 text-white rounded hover:bg-blue-700"
              >
                Apply
              </button>
              {ds.watermark.enabled && (
                <button
                  onMouseDown={(e) => { e.preventDefault(); DesignEngine.removeWatermark(); }}
                  className="h-5 px-1.5 text-[10px] bg-red-50 text-red-600 border border-red-200 rounded hover:bg-red-100"
                  title="Remove Watermark"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
          <RBtn icon={I.Image} title="Image WM" onCmd={() => CommandDispatcher.dispatch('WORD.DESIGN.WATERMARK_IMAGE')} />
        </div>
      </RGroup>

      <RGroup label="Page Color">
        <div className="flex flex-col justify-center gap-1 h-[54px] px-1">
          <div className="flex items-center gap-1">
            {PAGE_COLOR_SWATCHES.map(sw => (
              <button
                key={sw.color}
                title={sw.label}
                onMouseDown={(e) => { e.preventDefault(); DesignEngine.setPageColor(sw.color); }}
                className={`w-4 h-4 rounded border transition-transform hover:scale-110 ${
                  ds.pageColor === sw.color && !ds.pageBackgroundImage ? 'border-blue-600 ring-1 ring-blue-400' : 'border-slate-300'
                }`}
                style={{ background: sw.color }}
              />
            ))}
            <input
              type="color"
              value={ds.pageColor.startsWith('#') ? ds.pageColor : '#ffffff'}
              onChange={(e) => DesignEngine.setPageColor(e.target.value)}
              title="Custom Page Color"
              className="w-5 h-5 p-0 border-0 cursor-pointer bg-transparent"
            />
          </div>
          <div className="flex items-center gap-1">
            <button
              onMouseDown={(e) => { e.preventDefault(); CommandDispatcher.dispatch('WORD.DESIGN.PAGE_GRADIENT'); }}
              className="px-1.5 py-0.5 text-[9px] rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
            >
              Gradient
            </button>
            <button
              onMouseDown={(e) => { e.preventDefault(); CommandDispatcher.dispatch('WORD.DESIGN.PAGE_PATTERN'); }}
              className="px-1.5 py-0.5 text-[9px] rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
            >
              Pattern
            </button>
            <button
              onMouseDown={(e) => { e.preventDefault(); DesignEngine.removePageBackground(); }}
              className="px-1.5 py-0.5 text-[9px] rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
            >
              No Color
            </button>
          </div>
        </div>
      </RGroup>

      <RGroup label="Page Borders">
        <div className="flex flex-col justify-center gap-1 h-[54px] px-1">
          <div className="flex items-center gap-1">
            <select
              value={ds.pageBorder.style}
              onChange={(e) => DesignEngine.setPageBorder({ style: e.target.value as any })}
              className="h-6 text-[11px] border border-slate-300 rounded px-1 bg-white text-slate-800"
            >
              <option value="none">No Border</option>
              <option value="box">Box</option>
              <option value="shadow">Shadow</option>
              <option value="3d">3D Frame</option>
              <option value="double">Double</option>
              <option value="dashed">Dashed</option>
              <option value="art">Art Frame</option>
            </select>
            <input
              type="color"
              value={ds.pageBorder.color}
              onChange={(e) => DesignEngine.setPageBorder({ color: e.target.value })}
              title="Border Color"
              className="w-5 h-5 p-0 border-0 cursor-pointer bg-transparent"
            />
          </div>
          <div className="flex items-center gap-1">
            <span className="text-[9px] text-slate-500">Width:</span>
            <input
              type="range"
              min={1}
              max={8}
              value={ds.pageBorder.width}
              onChange={(e) => DesignEngine.setPageBorder({ width: Number(e.target.value) })}
              className="w-20 h-1"
            />
            <span className="text-[9px] text-slate-600">{ds.pageBorder.width}px</span>
          </div>
        </div>
      </RGroup>

      <RGroup label="Formatting">
        <RBtn icon={I.Refresh} title="Reset Design" onCmd={() => DesignEngine.resetAll()} />
        <RBtn icon={I.Cpu} title="Corporate" onCmd={() => CommandDispatcher.dispatch('WORD.AI.DESIGN_CORPORATE')} />
        <RBtn icon={I.Type} title="Academic" onCmd={() => CommandDispatcher.dispatch('WORD.AI.DESIGN_ACADEMIC')} />
      </RGroup>
    </>
  );
}
