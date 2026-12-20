import React, { useEffect, useState } from 'react';
import { CommandDispatcher } from '../CommandDispatcher';
import { RGroup } from '../SharedComponents';
import { Dropdown } from '@officex/ui';
import { IconChevronDown } from '@officex/icons';
import { ViewEngine, ViewState } from './ViewEngine';

const IconPrintLayout = (props: any) => <svg width={props.size} height={props.size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="4" width="16" height="16" rx="2" ry="2"/><line x1="4" y1="8" x2="20" y2="8"/><line x1="8" y1="4" x2="8" y2="20"/></svg>;
const IconReadMode = (props: any) => <svg width={props.size} height={props.size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>;
const IconWebLayout = (props: any) => <svg width={props.size} height={props.size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>;
const IconDraftView = (props: any) => <svg width={props.size} height={props.size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>;
const IconZoom = (props: any) => <svg width={props.size} height={props.size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>;
const Icon100 = (props: any) => <svg width={props.size} height={props.size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><path d="M8 9v6M12 9v6M16 9v6"/></svg>;
const IconSplit = (props: any) => <svg width={props.size} height={props.size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="3" y1="12" x2="21" y2="12"/><polyline points="8 8 12 4 16 8"/><polyline points="8 16 12 20 16 16"/></svg>;
const IconDarkMode = (props: any) => <svg width={props.size} height={props.size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>;
const IconAI = (props: any) => <svg width={props.size} height={props.size} viewBox="0 0 24 24" fill="none" stroke="url(#ai-view-grad)" strokeWidth="2"><defs><linearGradient id="ai-view-grad" x1="0" y1="0" x2="24" y2="24"><stop offset="0%" stopColor="#8b5cf6" /><stop offset="100%" stopColor="#3b82f6" /></linearGradient></defs><path d="M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6L12 2Z" fill="url(#ai-view-grad)" opacity="0.2"/><path d="M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6L12 2Z"/></svg>;

function LargeButton({ icon: Icon, label, onClick, active }: any) {
  return (
    <button
      onMouseDown={(e) => { e.preventDefault(); onClick(); }}
      className={`flex flex-col items-center justify-center w-14 rounded transition-colors px-1 ${
        active ? 'bg-blue-100 text-blue-800 border border-blue-300' : 'hover:bg-slate-200 text-slate-700 border border-transparent'
      }`}
      style={{ height: 52 }}
    >
      <Icon size={22} className={`mb-1 ${active ? 'text-blue-700' : 'text-slate-600'}`} />
      <span className="text-[10px] leading-tight text-center">{label}</span>
    </button>
  );
}

function SmallButton({ icon: Icon, label, onClick, active }: any) {
  return (
    <button
      onMouseDown={(e) => { e.preventDefault(); onClick(); }}
      className={`flex items-center gap-1.5 px-2 h-6 rounded transition-colors text-[11px] w-full ${
        active ? 'bg-blue-100 text-blue-800 font-medium' : 'hover:bg-slate-200 text-slate-700'
      }`}
    >
      <Icon size={13} className="shrink-0" />
      <span className="truncate">{label}</span>
    </button>
  );
}

export function ViewRibbon() {
  const [vs, setVs] = useState<ViewState>(() => ViewEngine.getState());
  useEffect(() => ViewEngine.subscribe(setVs), []);

  return (
    <>
      <RGroup label="Document Views">
        <div className="flex gap-1 mr-1 h-full items-center">
          <LargeButton icon={IconPrintLayout} label="Print Layout" active={vs.mode === 'print'} onClick={() => CommandDispatcher.dispatch('WORD.VIEW.PRINT')} />
          <LargeButton icon={IconReadMode} label="Read Mode" active={vs.mode === 'read'} onClick={() => CommandDispatcher.dispatch('WORD.VIEW.READ')} />
          <div className="flex flex-col justify-around" style={{ height: 52 }}>
            <SmallButton icon={IconWebLayout} label="Web Layout" active={vs.mode === 'web'} onClick={() => CommandDispatcher.dispatch('WORD.VIEW.WEB')} />
            <SmallButton icon={IconDraftView} label="Draft View" active={vs.mode === 'draft'} onClick={() => CommandDispatcher.dispatch('WORD.VIEW.DRAFT')} />
          </div>
        </div>
      </RGroup>

      <RGroup label="Show">
        <div className="flex gap-2 mr-1 h-full items-center px-1">
          <div className="flex flex-col justify-around text-[11px] text-slate-700" style={{ height: 52 }}>
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={vs.showRuler}
                onChange={() => CommandDispatcher.dispatch('WORD.VIEW.SHOW.RULER')}
                className="accent-blue-600"
              />
              <span>Ruler</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={vs.showGridlines}
                onChange={() => CommandDispatcher.dispatch('WORD.VIEW.SHOW.GRIDLINES')}
                className="accent-blue-600"
              />
              <span>Gridlines</span>
            </label>
          </div>
          <div className="flex flex-col justify-around text-[11px] text-slate-700" style={{ height: 52 }}>
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={vs.showNavigation}
                onChange={() => CommandDispatcher.dispatch('WORD.VIEW.SHOW.NAVIGATION')}
                className="accent-blue-600"
              />
              <span>Navigation Pane</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={vs.showStatusBar}
                onChange={() => CommandDispatcher.dispatch('WORD.VIEW.SHOW.STATUSBAR')}
                className="accent-blue-600"
              />
              <span>Status Bar</span>
            </label>
          </div>
        </div>
      </RGroup>

      <RGroup label="Zoom">
        <div className="flex gap-1 mr-1 h-full items-center">
          <LargeButton icon={IconZoom} label="Zoom In" onClick={() => CommandDispatcher.dispatch('WORD.VIEW.ZOOM.IN')} />
          <LargeButton icon={Icon100} label="100%" onClick={() => CommandDispatcher.dispatch('WORD.VIEW.ZOOM.100')} />
          <div className="flex flex-col justify-around" style={{ height: 52 }}>
            <SmallButton icon={IconZoom} label="Zoom Out" onClick={() => CommandDispatcher.dispatch('WORD.VIEW.ZOOM.OUT')} />
            <Dropdown
              trigger={
                <button className="flex items-center gap-1.5 px-2 h-6 rounded hover:bg-slate-200 transition-colors text-[11px] text-slate-700 w-full text-left">
                  <IconZoom size={13} className="text-slate-600 shrink-0" /> Fit <IconChevronDown size={10} className="ml-auto" />
                </button>
              }
              items={[
                { id: '1', label: 'Page Width', onClick: () => CommandDispatcher.dispatch('WORD.VIEW.ZOOM.PAGEWIDTH') },
                { id: '2', label: 'Whole Page', onClick: () => CommandDispatcher.dispatch('WORD.VIEW.ZOOM.WHOLEPAGE') },
                { id: '3', label: 'Multiple Pages', onClick: () => CommandDispatcher.dispatch('WORD.VIEW.ZOOM.MULTIPAGE') },
              ]}
            />
          </div>
        </div>
      </RGroup>

      <RGroup label="Window">
        <div className="flex gap-1 mr-1 h-full items-center">
          <LargeButton icon={IconSplit} label={vs.splitWindow ? 'Remove Split' : 'Split'} active={vs.splitWindow} onClick={() => CommandDispatcher.dispatch('WORD.VIEW.WINDOW.SPLIT')} />
        </div>
      </RGroup>

      <RGroup label="Appearance">
        <div className="flex gap-1 mr-1 h-full items-center">
          <LargeButton icon={IconDarkMode} label={vs.darkMode === 'light' ? 'Dark Mode' : 'Light Mode'} active={vs.darkMode !== 'light'} onClick={() => CommandDispatcher.dispatch('WORD.VIEW.DARKMODE')} />
          <div className="flex flex-col justify-around" style={{ height: 52 }}>
            <SmallButton icon={IconDarkMode} label="Dark Page" active={vs.darkMode === 'page'} onClick={() => CommandDispatcher.dispatch('WORD.VIEW.DARKMODE.PAGE')} />
            <SmallButton icon={IconReadMode} label="Light" active={vs.darkMode === 'light'} onClick={() => CommandDispatcher.dispatch('WORD.VIEW.LIGHTMODE')} />
          </div>
        </div>
      </RGroup>

      <RGroup label="AI View">
        <div className="flex gap-1 mr-1 h-full items-center">
          <LargeButton icon={IconAI} label="AI Summary" onClick={() => CommandDispatcher.dispatch('WORD.VIEW.AI.SUMMARIZE')} />
        </div>
      </RGroup>
    </>
  );
}
