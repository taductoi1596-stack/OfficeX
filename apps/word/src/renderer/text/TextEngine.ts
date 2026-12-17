import type { DocPara, RunFmt } from '../document/DocumentTypes';
import { TextToken, TextLine, TextPara } from './TextTypes';
import { Measurer } from '../layout/Measurer';

export class TextEngine {
  private static _instance: TextEngine;

  public static get(): TextEngine {
    if (!this._instance) {
      this._instance = new TextEngine();
    }
    return this._instance;
  }

  /**
   * Processes a single paragraph, breaking it into words and wrapping it into lines
   * based on the provided width constraints.
   */
  public wrapParagraph(para: DocPara, firstLineAvailW: number, subsequentAvailW: number, lineSpacing: number = 1.0): TextPara {
    const m = Measurer.get();
    const explicitLinePx = para.fmt?.lineSpacingPx;
    const minLineH = (fmt: RunFmt) => {
      const base = m.lineH(fmt, lineSpacing);
      if (!explicitLinePx || explicitLinePx <= 0) return base;
      if (para.fmt?.lineSpacingRule === 'exact') return explicitLinePx;
      return Math.max(base, explicitLinePx);
    };

    // 1. Tokenize runs -> newlines, tabs, spaces, and words
    type RawTok = { text: string; fmt: RunFmt; cs: number; ce: number };
    const rawToks: RawTok[] = [];
    let cp = 0;
    for (const run of para.runs) {
      const parts = run.text.split(/(\r?\n|\t|[ \u00A0]+)/u);
      for (const part of parts) {
        if (!part && !run.fmt.inlineImage) continue;
        const normalized = part === '\r\n' ? '\n' : part;
        let fmt = run.fmt;
        // Clamp oversized inline images inside narrow table cells/pages so they don't clip across columns
        if (fmt.inlineImage && (fmt.imageWidth ?? 100) > Math.max(firstLineAvailW, subsequentAvailW) && Math.max(firstLineAvailW, subsequentAvailW) > 16) {
          const origW = fmt.imageWidth ?? 100;
          const origH = fmt.imageHeight ?? 100;
          const maxW = Math.max(16, Math.min(firstLineAvailW, subsequentAvailW));
          const scale = maxW / origW;
          fmt = { ...fmt, imageWidth: Math.round(maxW), imageHeight: Math.max(8, Math.round(origH * scale)) };
        }
        rawToks.push({ text: normalized, fmt, cs: cp, ce: cp + part.length });
        cp += part.length;
      }
    }

    const defFmt = para.runs[0]?.fmt ?? {};
    const lines: TextLine[] = [];

    if (rawToks.length === 0) {
      const lh = minLineH(defFmt);
      lines.push({ 
        tokens: [], width: 0, height: lh, baseline: m.ascH(defFmt),
        charStart: 0, charEnd: 0 
      });
      return { paraIdx: 0, lines };
    }

    let lToks: TextToken[] = [];
    let lW   = 0;
    let lH   = 0;
    let lAsc = 0;
    let lCS  = 0;
    let isFirstLine = true;
    let firstInLine = true;

    const flush = (charEnd: number, _isLastLine = false) => {
      lines.push({ 
        tokens: lToks, 
        width: lW,
        height: lH || minLineH(defFmt),
        baseline: lAsc || m.ascH(defFmt),
        charStart: lCS, 
        charEnd 
      });
      lToks = []; lW = 0; lH = 0; lAsc = 0;
      isFirstLine = false;
      firstInLine = true;
    };

    const maxLineW = Math.max(firstLineAvailW, subsequentAvailW);

    // Pre-process tokens: break long continuous words character-by-character if they exceed line width
    const processedToks: RawTok[] = [];
    let seenLineBreak = false;
    for (const tok of rawToks) {
      if (tok.text === '\n' || tok.text === '\t') {
        if (tok.text === '\n') seenLineBreak = true;
        processedToks.push(tok);
        continue;
      }
      const isWS = /^[ \u00A0]+$/.test(tok.text);
      if (isWS || !tok.text) {
        processedToks.push(tok);
        continue;
      }

      const w = m.measure(tok.text, tok.fmt);
      const rightBound = !seenLineBreak && processedToks.length === 0 ? firstLineAvailW : Math.max(1, subsequentAvailW || maxLineW);

      if (w > rightBound && rightBound > 4) {
        let curStr = '';
        let startCs = tok.cs;
        for (let i = 0; i < tok.text.length; i++) {
          const char = tok.text[i];
          const testStr = curStr + char;
          if (m.measure(testStr, tok.fmt) > rightBound && curStr.length > 0) {
            processedToks.push({ text: curStr, fmt: tok.fmt, cs: startCs, ce: startCs + curStr.length });
            startCs += curStr.length;
            curStr = char;
          } else {
            curStr = testStr;
          }
        }
        if (curStr.length > 0) {
          processedToks.push({ text: curStr, fmt: tok.fmt, cs: startCs, ce: startCs + curStr.length });
        }
      } else {
        processedToks.push(tok);
      }
    }

    const tabStops = para.fmt?.tabStops;
    const measureFollowingUntilTab = (startIdx: number): number => {
      let total = 0;
      for (let j = startIdx + 1; j < processedToks.length; j++) {
        const nt = processedToks[j];
        if (nt.text === '\n' || nt.text === '\t') break;
        total += m.measure(nt.text, nt.fmt);
      }
      return total;
    };
    const calcTabWidth = (curX: number, avail: number, tokIdx: number): number => {
      if (tabStops && tabStops.length > 0) {
        const stop = tabStops.find(t => t.pos > curX + 2);
        if (stop) {
          const targetRightLimit = Math.min(avail, stop.pos);
          if (stop.align === 'right') {
            const followW = measureFollowingUntilTab(tokIdx);
            return Math.max(6, targetRightLimit - followW - curX);
          }
          if (stop.align === 'center') {
            const followW = measureFollowingUntilTab(tokIdx);
            return Math.max(6, stop.pos - followW / 2 - curX);
          }
          return Math.max(6, targetRightLimit - curX);
        }
      }
      const gridStep = 48;
      const nextStop = Math.ceil((curX + 6) / gridStep) * gridStep;
      return Math.max(12, nextStop - curX);
    };

    for (let ti = 0; ti < processedToks.length; ti++) {
      const tok = processedToks[ti];
      if (tok.text === '\n') {
        flush(tok.cs, false);
        lCS = tok.ce;
        continue;
      }

      const rightBound = isFirstLine ? firstLineAvailW : subsequentAvailW;

      if (tok.text === '\t') {
        const tabW = calcTabWidth(lW, rightBound, ti);
        const lh = minLineH(tok.fmt);
        const asc = m.ascH(tok.fmt);
        if (!firstInLine && lW + tabW > rightBound + 4) {
          flush(tok.cs, false);
          lCS = tok.cs;
        }
        const finalTabW = firstInLine
          ? calcTabWidth(0, isFirstLine ? firstLineAvailW : subsequentAvailW, ti)
          : tabW;
        lToks.push({
          text: '\t', width: finalTabW, fmt: tok.fmt,
          paraIdx: 0, charStart: tok.cs, charEnd: tok.ce
        });
        lW += finalTabW; lH = Math.max(lH, lh); lAsc = Math.max(lAsc, asc); firstInLine = false;
        continue;
      }

      const isWS = /^[ \u00A0]+$/.test(tok.text);
      const w    = m.measure(tok.text, tok.fmt);
      const lh   = minLineH(tok.fmt);
      const asc  = m.ascH(tok.fmt);

      if (firstInLine && isWS) { lCS = tok.ce; continue; }

      if (!firstInLine && lW + w > rightBound && !isWS) {
        flush(tok.cs, false); lCS = tok.cs;
      }
      lToks.push({ 
        text: tok.text, width: w, fmt: tok.fmt,
        paraIdx: 0, charStart: tok.cs, charEnd: tok.ce 
      });
      lW += w; lH = Math.max(lH, lh); lAsc = Math.max(lAsc, asc); firstInLine = false;
    }
    flush(cp, true);

    return { paraIdx: 0, lines };
  }
}
