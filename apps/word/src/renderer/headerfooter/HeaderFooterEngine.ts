import type { DocModel, DocPara, ParaFmt, RunFmt } from '../document/DocumentTypes';
import type { DocSection } from '../section/SectionTypes';
import type { HeaderFooterModel, HeaderFooterType, WatermarkModel } from './HeaderFooterTypes';

export interface HeaderFooterSlots {
  L: string;
  C: string;
  R: string;
}

export class HeaderFooterEngine {
  private static instance: HeaderFooterEngine;

  private constructor() {}

  public static get(): HeaderFooterEngine {
    if (!HeaderFooterEngine.instance) {
      HeaderFooterEngine.instance = new HeaderFooterEngine();
    }
    return HeaderFooterEngine.instance;
  }

  public Initialize() {
    // Initialization hook for any cached structures
  }

  // Generate a blank HeaderFooterModel
  public CreateHeaderFooter(type: HeaderFooterType = 'default'): HeaderFooterModel {
    return {
      id: crypto.randomUUID(),
      type,
      paras: []
    };
  }

  // Get the active header for a specific page number (1-based index)
  public GetActiveHeader(section: DocSection, pageNumber: number): HeaderFooterModel | null {
    if (!section.headers || section.headers.length === 0) return null;
    
    const settings = section.headerFooterSettings;
    if (!settings) return section.headers.find(h => h.type === 'default') || null;

    if (settings.differentFirstPage && pageNumber === 1) {
      const firstPageHeader = section.headers.find(h => h.type === 'first');
      if (firstPageHeader) return firstPageHeader;
    }

    if (settings.differentOddEven) {
      const isEven = pageNumber % 2 === 0;
      const oddEvenHeader = section.headers.find(h => h.type === (isEven ? 'even' : 'default'));
      if (oddEvenHeader) return oddEvenHeader;
    }

    return section.headers.find(h => h.type === 'default') || null;
  }

  // Get the active footer for a specific page number (1-based index)
  public GetActiveFooter(section: DocSection, pageNumber: number): HeaderFooterModel | null {
    if (!section.footers || section.footers.length === 0) return null;
    
    const settings = section.headerFooterSettings;
    if (!settings) return section.footers.find(f => f.type === 'default') || null;

    if (settings.differentFirstPage && pageNumber === 1) {
      const firstPageFooter = section.footers.find(f => f.type === 'first');
      if (firstPageFooter) return firstPageFooter;
    }

    if (settings.differentOddEven) {
      const isEven = pageNumber % 2 === 0;
      const oddEvenFooter = section.footers.find(f => f.type === (isEven ? 'even' : 'default'));
      if (oddEvenFooter) return oddEvenFooter;
    }

    return section.footers.find(f => f.type === 'default') || null;
  }

  // Evaluates fields (like {PAGE}) in a paragraph for layout mapping
  // Note: This is a simplistic 1st-pass field evaluation designed for Render engine display
  public EvaluateFields(paras: DocPara[], pageNumber: number, totalPages: number): DocPara[] {
    return paras.map(p => ({
      ...p,
      runs: p.runs.map(r => {
        let text = r.text;
        if (text.includes('{PAGE}')) {
          text = text.replace(/\{PAGE\}/g, pageNumber.toString());
        }
        if (text.includes('{NUMPAGES}')) {
          text = text.replace(/\{NUMPAGES\}/g, totalPages.toString());
        }
        return { ...r, text };
      })
    }));
  }

  public ClearCache() {
    // Clear any internally memoized mappings
  }

  public GetTargetType(section: DocSection, pageNumber: number): HeaderFooterType {
    const settings = section.headerFooterSettings;
    if (settings?.differentFirstPage && pageNumber === 1) return 'first';
    if (settings?.differentOddEven && pageNumber % 2 === 0) return 'even';
    return 'default';
  }

  /**
   * Extract Left / Center / Right editable text slots from either rich DOCX
   * HeaderFooterModel (preserving {PAGE}/{NUMPAGES} placeholders) or legacy pageSetup fields.
   */
  public ExtractSlots(section: DocSection, pageIdx: number, kind: 'header' | 'footer'): HeaderFooterSlots {
    const pageNum = pageIdx + 1;
    const model = kind === 'header'
      ? this.GetActiveHeader(section, pageNum)
      : this.GetActiveFooter(section, pageNum);

    if (model && model.paras.length > 0) {
      let L = '';
      let C = '';
      let R = '';
      const appendSlot = (cur: string, addition: string) => {
        if (!addition) return cur;
        return cur ? `${cur} ${addition}` : addition;
      };

      for (const p of model.paras) {
        const raw = p.runs.map(r => r.text).join('');
        if (!raw) continue;
        if (raw.includes('\t')) {
          const parts = raw.split('\t');
          if (parts.length >= 3) {
            L = appendSlot(L, parts[0]);
            C = appendSlot(C, parts[1]);
            R = appendSlot(R, parts.slice(2).join(' '));
          } else {
            const firstTabAlign = p.fmt?.tabStops?.[0]?.align;
            if (firstTabAlign === 'center') {
              L = appendSlot(L, parts[0]);
              C = appendSlot(C, parts[1]);
            } else {
              L = appendSlot(L, parts[0]);
              R = appendSlot(R, parts[1]);
            }
          }
        } else if (p.fmt?.align === 'center') {
          C = appendSlot(C, raw);
        } else if (p.fmt?.align === 'right') {
          R = appendSlot(R, raw);
        } else {
          L = appendSlot(L, raw);
        }
      }
      return { L, C, R };
    }

    const ps = section.pageSetup;
    if (kind === 'header') {
      return {
        L: ps.pageHeaders?.[pageIdx]?.L ?? ps.headerL ?? '',
        C: ps.pageHeaders?.[pageIdx]?.C ?? ps.headerC ?? '',
        R: ps.pageHeaders?.[pageIdx]?.R ?? ps.headerR ?? '',
      };
    }
    return {
      L: ps.pageFooters?.[pageIdx]?.L ?? ps.footerL ?? '',
      C: ps.pageFooters?.[pageIdx]?.C ?? ps.footerC ?? '',
      R: ps.pageFooters?.[pageIdx]?.R ?? ps.footerR ?? '',
    };
  }

  /**
   * Persist edited Left / Center / Right header or footer slots back into
   * section.headers / section.footers while preserving font, color, and {PAGE} fields.
   */
  public UpdateSlots(section: DocSection, pageIdx: number, kind: 'header' | 'footer', nextSlots: HeaderFooterSlots): DocSection {
    const targetType = this.GetTargetType(section, pageIdx + 1);
    const list = kind === 'header' ? [...(section.headers || [])] : [...(section.footers || [])];
    const existingIdx = list.findIndex(item => item.type === targetType);
    const templateModel = (existingIdx !== -1 ? list[existingIdx] : list.find(item => item.type === 'default')) || null;

    const templatePara = templateModel?.paras?.find(p => p.runs.some(r => r.text.trim())) || templateModel?.paras?.[0];
    const baseRunFmt: RunFmt = templatePara?.runs?.find(r => r.text.trim())?.fmt
      ?? templatePara?.runs?.[0]?.fmt
      ?? { fontSize: 10, color: '#334155' };
    const baseParaFmt: ParaFmt = templatePara?.fmt
      ? { ...templatePara.fmt, tabStops: undefined }
      : { spaceBefore: 0, spaceAfter: 0 };

    const { L, C, R } = nextSlots;
    const contentW = Math.max(120, section.pageSetup.width - section.pageSetup.marginLeft - section.pageSetup.marginRight);
    const newParas: DocPara[] = [];

    if (L || C || R) {
      const filledCount = (L ? 1 : 0) + (C ? 1 : 0) + (R ? 1 : 0);
      if (filledCount === 1) {
        const align: ParaFmt['align'] = C ? 'center' : R ? 'right' : 'left';
        const text = C || R || L;
        newParas.push({
          id: crypto.randomUUID(),
          runs: [{ id: crypto.randomUUID(), text, fmt: { ...baseRunFmt } }],
          fmt: { ...baseParaFmt, align, tabStops: undefined },
        });
      } else {
        const tabStops = C
          ? [
              { pos: Math.round(contentW / 2), align: 'center' as const },
              { pos: contentW, align: 'right' as const },
            ]
          : [{ pos: contentW, align: 'right' as const }];
        const text = C ? `${L}\t${C}\t${R}` : `${L}\t${R}`;
        newParas.push({
          id: crypto.randomUUID(),
          runs: [{ id: crypto.randomUUID(), text, fmt: { ...baseRunFmt } }],
          fmt: { ...baseParaFmt, align: 'left', tabStops },
        });
      }
    }

    if (existingIdx !== -1) {
      list[existingIdx] = { ...list[existingIdx], paras: newParas };
    } else {
      list.push({ id: crypto.randomUUID(), type: targetType, paras: newParas });
    }

    const ps = { ...section.pageSetup };
    if (kind === 'header') {
      ps.headerL = L;
      ps.headerC = C;
      ps.headerR = R;
      if (ps.pageHeaders?.[pageIdx]) {
        const copy = { ...ps.pageHeaders };
        delete copy[pageIdx];
        ps.pageHeaders = copy;
      }
      return { ...section, pageSetup: ps, headers: list };
    } else {
      ps.footerL = L;
      ps.footerC = C;
      ps.footerR = R;
      if (ps.pageFooters?.[pageIdx]) {
        const copy = { ...ps.pageFooters };
        delete copy[pageIdx];
        ps.pageFooters = copy;
      }
      return { ...section, pageSetup: ps, footers: list };
    }
  }

  public RemoveHeaderFooter(section: DocSection, kind: 'header' | 'footer'): DocSection {
    const ps = { ...section.pageSetup };
    if (kind === 'header') {
      ps.headerL = '';
      ps.headerC = '';
      ps.headerR = '';
      ps.pageHeaders = {};
      return { ...section, pageSetup: ps, headers: [] };
    }
    ps.footerL = '';
    ps.footerC = '';
    ps.footerR = '';
    ps.pageFooters = {};
    return { ...section, pageSetup: ps, footers: [] };
  }
}
