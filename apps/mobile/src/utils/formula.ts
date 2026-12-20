// Safe spreadsheet formula evaluator (no eval/Function)
import type { ExcelNumberFormat } from '../types';

const MAX_RANGE_CELLS = 10000;
export const STRICT_NUM_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?$/i;
const QUOTED_STR_RE = /^"(?:\\.|[^"\\])*"$/;
const RANGE_REF_RE = /^\$?[A-Z]+\$?\d+:\$?[A-Z]+\$?\d+$/i;
const ERROR_RE = /^#(ERR|CYCLE|NAME\?|RANGE!|DIV\/0!|REF!|VALUE!|N\/A|NUM!)/;
const SUPPORTED_FNS = new Set([
  'SUM',
  'AVERAGE',
  'AVG',
  'MIN',
  'MAX',
  'COUNT',
  'COUNTA',
  'COUNTBLANK',
  'MEDIAN',
  'ROUND',
  'ABS',
  'INT',
  'CEIL',
  'FLOOR',
  'POWER',
  'SQRT',
  'PMT',
  'IF',
  'SUMIF',
  'COUNTIF',
  'CONCAT',
  'LEFT',
  'RIGHT',
  'LEN',
  'UPPER',
  'LOWER',
  'TRIM',
]);

export function colIndexToLetter(index: number): string {
  let n = index;
  let out = '';
  while (n >= 0) {
    out = String.fromCharCode((n % 26) + 65) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
}

export function letterToColIndex(letters: string): number {
  let idx = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    idx = idx * 26 + (upper.charCodeAt(i) - 64);
  }
  return idx - 1;
}

function parseStrictNumber(raw: string): number | null {
  const s = raw.trim();
  if (!s || !STRICT_NUM_RE.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function formatNum(num: number): string {
  if (!Number.isFinite(num)) return '#NUM!';
  if (Object.is(num, -0)) return '0';
  if (Number.isInteger(num)) return String(num);
  const absNum = Math.abs(num);
  if (absNum > 0 && absNum < 1e-6) return String(Number(num.toPrecision(12)));
  return String(Number(num.toFixed(10)));
}

function parseCellRef(ref: string): { r: number; c: number } | null {
  const m = ref.trim().toUpperCase().match(/^\$?([A-Z]+)\$?(\d+)$/);
  if (!m) return null;
  return { c: letterToColIndex(m[1]), r: parseInt(m[2], 10) - 1 };
}

function isErrorValue(val: string): boolean {
  return ERROR_RE.test(val.trim());
}

function quoteStr(s: string): string {
  return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function isEscapedQuote(str: string, idx: number): boolean {
  let bs = 0;
  for (let i = idx - 1; i >= 0 && str[i] === '\\'; i--) bs++;
  return bs % 2 === 1;
}

export function isNumericString(raw: string): boolean {
  return STRICT_NUM_RE.test(raw.trim());
}

function isQuotedStr(s: string): boolean {
  return QUOTED_STR_RE.test(s.trim());
}

function unquoteStr(s: string): string {
  const t = s.trim();
  if (!isQuotedStr(t)) return t;
  return t.slice(1, -1).replace(/\\([\\"])/g, '$1');
}

function matchesWildcard(text: string, pattern: string): boolean {
  let ti = 0;
  let pi = 0;
  let starIdx = -1;
  let matchIdx = 0;
  while (ti < text.length) {
    if (pi < pattern.length && (pattern[pi] === '?' || pattern[pi] === text[ti])) {
      ti++;
      pi++;
    } else if (pi < pattern.length && pattern[pi] === '*') {
      starIdx = pi;
      matchIdx = ti;
      pi++;
    } else if (starIdx !== -1) {
      pi = starIdx + 1;
      matchIdx++;
      ti = matchIdx;
    } else {
      return false;
    }
  }
  while (pi < pattern.length && pattern[pi] === '*') pi++;
  return pi === pattern.length;
}

function wrapIfNeeded(val: string): string {
  if (isErrorValue(val)) return val;
  if (parseStrictNumber(val) !== null) return val.trim();
  if (val.trim().toUpperCase() === 'TRUE' || val.trim().toUpperCase() === 'FALSE') return val.trim().toUpperCase();
  return quoteStr(val);
}

function findNextFunctionCall(expr: string): { name: string; start: number; end: number; argsText: string } | null {
  let inQuotes = false;

  for (let idx = 0; idx < expr.length; idx++) {
    const ch = expr[idx];
    if (ch === '"' && !isEscapedQuote(expr, idx)) {
      inQuotes = !inQuotes;
      continue;
    }
    if (inQuotes) continue;

    if (/[A-Za-z]/.test(ch) && (idx === 0 || !/[A-Za-z0-9_]/.test(expr[idx - 1]))) {
      let j = idx;
      while (j < expr.length && /[A-Za-z0-9_]/.test(expr[j])) j++;
      if (expr[j] === '(') {
        const name = expr.slice(idx, j).toUpperCase();
        let depth = 1;
        let k = j + 1;
        let q = false;
        while (k < expr.length && depth > 0) {
          const c = expr[k];
          if (c === '"' && !isEscapedQuote(expr, k)) q = !q;
          else if (!q) {
            if (c === '(') depth++;
            else if (c === ')') depth--;
          }
          k++;
        }
        if (depth === 0) {
          return {
            name,
            start: idx,
            end: k,
            argsText: expr.slice(j + 1, k - 1),
          };
        }
      }
      idx = j - 1;
    }
  }
  return null;
}

function splitTopLevelArgs(argStr: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let inQuotes = false;
  let cur = '';
  for (let i = 0; i < argStr.length; i++) {
    const ch = argStr[i];
    if (ch === '"' && !isEscapedQuote(argStr, i)) {
      inQuotes = !inQuotes;
      cur += ch;
      continue;
    }
    if (!inQuotes) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) {
        out.push(cur.trim());
        cur = '';
        continue;
      }
    }
    cur += ch;
  }
  if (cur.trim() || out.length > 0) out.push(cur.trim());
  return out;
}

interface RangeCoords {
  rMin: number;
  rMax: number;
  cMin: number;
  cMax: number;
}

function parseRangeCoords(rangeStr: string): { coords?: RangeCoords; error?: string } {
  const trimmed = rangeStr.trim();
  const parts = trimmed.split(':');
  if (parts.length !== 2) {
    const ref = parseCellRef(trimmed);
    if (!ref) return { error: '#ERR' };
    return { coords: { rMin: ref.r, rMax: ref.r, cMin: ref.c, cMax: ref.c } };
  }
  const a = parseCellRef(parts[0]);
  const b = parseCellRef(parts[1]);
  if (!a || !b) return { error: '#ERR' };
  const rMin = Math.min(a.r, b.r);
  const rMax = Math.max(a.r, b.r);
  const cMin = Math.min(a.c, b.c);
  const cMax = Math.max(a.c, b.c);
  if ((rMax - rMin + 1) * (cMax - cMin + 1) > MAX_RANGE_CELLS) {
    return { error: '#RANGE!' };
  }
  return { coords: { rMin, rMax, cMin, cMax } };
}

function expandRangeValues(
  rangeStr: string,
  rows: string[][],
  visited: Set<string>,
): { vals: string[]; error?: string } {
  const trimmed = rangeStr.trim();
  if (!trimmed) return { vals: [] };
  if (isErrorValue(trimmed)) return { vals: [], error: trimmed };

  const parts = trimmed.split(':');
  if (parts.length === 2) {
    const parsed = parseRangeCoords(trimmed);
    if (parsed.error || !parsed.coords) return { vals: [], error: parsed.error || '#ERR' };
    const { rMin, rMax, cMin, cMax } = parsed.coords;
    const vals: string[] = [];
    for (let r = rMin; r <= rMax; r++) {
      for (let c = cMin; c <= cMax; c++) {
        const v = evaluateCellValue(rows, r, c, visited);
        if (isErrorValue(v)) return { vals: [], error: v };
        vals.push(v);
      }
    }
    return { vals };
  }

  const ref = parseCellRef(trimmed);
  if (ref) {
    const v = evaluateCellValue(rows, ref.r, ref.c, visited);
    if (isErrorValue(v)) return { vals: [], error: v };
    return { vals: [v] };
  }

  const evaluated = evalFormulaExpr(trimmed, rows, visited);
  if (isErrorValue(evaluated)) return { vals: [], error: evaluated };
  return { vals: [evaluated] };
}

function expandRange(
  rangeStr: string,
  rows: string[][],
  visited: Set<string>,
): { nums: number[]; error?: string } {
  const res = expandRangeValues(rangeStr, rows, visited);
  if (res.error) return { nums: [], error: res.error };
  const nums: number[] = [];
  for (const v of res.vals) {
    const n = parseStrictNumber(v);
    if (n !== null) nums.push(n);
  }
  return { nums };
}

function matchesCriteria(cellVal: string, criteriaRaw: string): boolean {
  const criteria = criteriaRaw.trim();
  const opMatch = criteria.match(/^(>=|<=|<>|!=|>|<|=)(.*)$/);
  if (opMatch) {
    const op = opMatch[1];
    const targetStr = opMatch[2].trim();
    const cellNum = parseStrictNumber(cellVal);
    const targetNum = parseStrictNumber(targetStr);
    if (targetNum !== null && (op === '>' || op === '>=' || op === '<' || op === '<=')) {
      if (cellNum === null) return false;
      if (op === '>') return cellNum > targetNum;
      if (op === '>=') return cellNum >= targetNum;
      if (op === '<') return cellNum < targetNum;
      return cellNum <= targetNum;
    }
    if (cellNum !== null && targetNum !== null) {
      if (op === '=') return cellNum === targetNum;
      return cellNum !== targetNum;
    }
    const a = cellVal.trim().toLowerCase();
    const b = targetStr.toLowerCase();
    const hasWildcard = b.includes('*') || b.includes('?');
    if (op === '=') return hasWildcard ? matchesWildcard(a, b) : a === b;
    if (op === '<>' || op === '!=') return hasWildcard ? !matchesWildcard(a, b) : a !== b;
    if (op === '>') return a > b;
    if (op === '>=') return a >= b;
    if (op === '<') return a < b;
    if (op === '<=') return a <= b;
  }

  const cellNum = parseStrictNumber(cellVal);
  const critNum = parseStrictNumber(criteria);
  if (cellNum !== null && critNum !== null) return cellNum === critNum;
  const a = cellVal.trim().toLowerCase();
  const b = criteria.toLowerCase();
  if (b.includes('*') || b.includes('?')) return matchesWildcard(a, b);
  return a === b;
}

function evalCondition(condRaw: string, rows: string[][], visited: Set<string>): { result: boolean; error?: string } {
  const cond = condRaw.trim();
  // Find top-level comparison operator outside quotes and parens
  let inQuotes = false;
  let depth = 0;
  let foundOp = '';
  let foundIdx = -1;

  for (let i = 0; i < cond.length; i++) {
    const ch = cond[i];
    if (ch === '"' && !isEscapedQuote(cond, i)) {
      inQuotes = !inQuotes;
      continue;
    }
    if (inQuotes) continue;
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (depth === 0) {
      const two = cond.slice(i, i + 2);
      if (two === '>=' || two === '<=' || two === '<>' || two === '!=') {
        foundOp = two;
        foundIdx = i;
        break;
      }
      if (ch === '>' || ch === '<' || ch === '=') {
        foundOp = ch;
        foundIdx = i;
        break;
      }
    }
  }

  if (foundIdx >= 0) {
    const leftVal = evalFormulaExpr(cond.slice(0, foundIdx), rows, visited);
    if (isErrorValue(leftVal)) return { result: false, error: leftVal };
    const rightVal = evalFormulaExpr(cond.slice(foundIdx + foundOp.length), rows, visited);
    if (isErrorValue(rightVal)) return { result: false, error: rightVal };

    const ln = parseStrictNumber(leftVal);
    const rn = parseStrictNumber(rightVal);
    if (rn !== null && (foundOp === '>' || foundOp === '>=' || foundOp === '<' || foundOp === '<=')) {
      if (ln === null) return { result: false };
      switch (foundOp) {
        case '>': return { result: ln > rn };
        case '>=': return { result: ln >= rn };
        case '<': return { result: ln < rn };
        case '<=': return { result: ln <= rn };
      }
    }
    if (ln !== null && rn !== null) {
      switch (foundOp) {
        case '=': return { result: ln === rn };
        case '<>':
        case '!=': return { result: ln !== rn };
      }
    }
    const ls = leftVal.trim().toLowerCase();
    const rs = rightVal.trim().toLowerCase();
    switch (foundOp) {
      case '=': return { result: ls === rs };
      case '<>':
      case '!=': return { result: ls !== rs };
      case '>': return { result: ls > rs };
      case '>=': return { result: ls >= rs };
      case '<': return { result: ls < rs };
      case '<=': return { result: ls <= rs };
    }
  }

  const single = evalFormulaExpr(cond, rows, visited);
  if (isErrorValue(single)) return { result: false, error: single };
  const n = parseStrictNumber(single);
  if (n !== null) return { result: n !== 0 };
  const upper = single.trim().toUpperCase();
  if (upper === 'TRUE') return { result: true };
  if (upper === 'FALSE' || upper === '') return { result: false };
  return { result: true };
}

function evalArithmetic(expr: string): number | string {
  const cleaned = expr.replace(/\s+/g, '');
  if (!cleaned) return 0;

  const tokenRe = /(?:\d+(?:\.\d+)?(?:e[+-]?\d+)?|\+|\-|\*|\/|\(|\))/gi;
  const tokens: string[] = [];
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(cleaned)) !== null) {
    if (m.index !== lastIdx) return '#ERR';
    tokens.push(m[0]);
    lastIdx = tokenRe.lastIndex;
  }
  if (lastIdx !== cleaned.length || tokens.length === 0) return '#ERR';

  let pos = 0;
  let divByZero = false;

  const parseExpr = (): number => {
    let left = parseTerm();
    while (tokens[pos] === '+' || tokens[pos] === '-') {
      const op = tokens[pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parseFactor();
    while (tokens[pos] === '*' || tokens[pos] === '/') {
      const op = tokens[pos++];
      const right = parseFactor();
      if (op === '/') {
        if (right === 0) {
          divByZero = true;
          return NaN;
        }
        left /= right;
      } else {
        left *= right;
      }
    }
    return left;
  };

  const parseFactor = (): number => {
    const tok = tokens[pos];
    if (tok === '-') {
      pos++;
      return -parseFactor();
    }
    if (tok === '+') {
      pos++;
      return parseFactor();
    }
    if (tok === '(') {
      pos++;
      const val = parseExpr();
      if (tokens[pos] !== ')') return NaN;
      pos++;
      return val;
    }
    if (tok === undefined || !STRICT_NUM_RE.test(tok)) return NaN;
    pos++;
    return Number(tok);
  };

  const result = parseExpr();
  if (divByZero) return '#DIV/0!';
  if (pos !== tokens.length || !Number.isFinite(result)) return '#ERR';
  return result;
}

function replaceCellRefs(expr: string, rows: string[][], visited: Set<string>): { expr: string; error?: string } {
  let refErr: string | null = null;
  // Split around quoted literals so text like "A1" stays untouched
  const segments = expr.split(/("(?:\\.|[^"\\])*")/g);
  const replaced = segments
    .map((seg, i) => {
      if (i % 2 === 1) return seg; // inside quotes
      return seg.replace(/(?<![0-9.])\$?[A-Z]+\$?\d+/gi, (tok) => {
        const ref = parseCellRef(tok);
        if (!ref) return '0';
        const val = evaluateCellValue(rows, ref.r, ref.c, visited);
        if (isErrorValue(val)) {
          refErr = val;
          return '0';
        }
        const n = parseStrictNumber(val);
        return n !== null ? String(n) : '0';
      });
    })
    .join('');
  return refErr ? { expr: replaced, error: refErr } : { expr: replaced };
}

function roundHalfAwayFromZero(v: number, digits: number): number {
  const d = Math.max(-10, Math.min(10, Math.trunc(digits)));
  const factor = Math.pow(10, d);
  const sign = v < 0 ? -1 : 1;
  const scaled = Number((Math.abs(v) * factor).toPrecision(15));
  const rounded = (sign * Math.round(scaled)) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function evalNumArg(arg: string, rows: string[][], visited: Set<string>): { num: number; error?: string } {
  const s = evalFormulaExpr(arg, rows, visited);
  if (isErrorValue(s)) return { num: 0, error: s };
  const n = parseStrictNumber(s);
  if (n === null) return { num: 0, error: '#VALUE!' };
  return { num: n };
}

function evalTextArg(arg: string, rows: string[][], visited: Set<string>): { text: string; error?: string } {
  const t = arg.trim();
  if (isQuotedStr(t)) return { text: unquoteStr(t) };
  const ref = parseCellRef(t);
  if (ref) {
    const v = evaluateCellValue(rows, ref.r, ref.c, visited);
    if (isErrorValue(v)) return { text: '', error: v };
    return { text: v };
  }
  const s = evalFormulaExpr(t, rows, visited);
  if (isErrorValue(s)) return { text: '', error: s };
  return { text: s };
}

function evalFormulaExpr(rawExpr: string, rows: string[][], visited: Set<string>, depth = 0): string {
  if (depth > 40) return '#ERR';
  let expr = rawExpr.trim();
  if (!expr) return '';
  if (isErrorValue(expr)) return expr;

  // Fast path: standalone quoted string literal
  if (QUOTED_STR_RE.test(expr)) {
    return unquoteStr(expr);
  }

  // Fast path: single cell ref (preserves string values!)
  const singleRef = parseCellRef(expr);
  if (singleRef) {
    return evaluateCellValue(rows, singleRef.r, singleRef.c, visited);
  }

  // Fast path: boolean literals
  if (expr.toUpperCase() === 'TRUE' || expr.toUpperCase() === 'FALSE') {
    return expr.toUpperCase();
  }

  // Resolve top-level function calls lazily left-to-right (so IF never evaluates unused branches)
  let guard = 0;
  while (guard++ < 40) {
    const call = findNextFunctionCall(expr);
    if (!call) break;
    if (!SUPPORTED_FNS.has(call.name)) {
      return '#NAME?';
    }
    const argParts = splitTopLevelArgs(call.argsText).filter((x, i, arr) => !(arr.length === 1 && x === ''));
    let replaced = '0';

    if (
      call.name === 'SUM' ||
      call.name === 'AVERAGE' ||
      call.name === 'AVG' ||
      call.name === 'MIN' ||
      call.name === 'MAX' ||
      call.name === 'COUNT' ||
      call.name === 'MEDIAN'
    ) {
      const vals: number[] = [];
      for (const p of argParts) {
        const res = expandRange(p, rows, visited);
        if (res.error) return res.error;
        vals.push(...res.nums);
      }
      if (call.name === 'SUM') {
        replaced = formatNum(vals.reduce((s, v) => s + v, 0));
      } else if (call.name === 'AVERAGE' || call.name === 'AVG') {
        replaced = vals.length ? formatNum(vals.reduce((s, v) => s + v, 0) / vals.length) : '0';
      } else if (call.name === 'MIN') {
        replaced = vals.length ? formatNum(Math.min(...vals)) : '0';
      } else if (call.name === 'MAX') {
        replaced = vals.length ? formatNum(Math.max(...vals)) : '0';
      } else if (call.name === 'MEDIAN') {
        if (!vals.length) {
          replaced = '0';
        } else {
          const sorted = [...vals].sort((a, b) => a - b);
          const mid = Math.floor(sorted.length / 2);
          const med = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
          replaced = formatNum(med);
        }
      } else {
        replaced = String(vals.length);
      }
    } else if (call.name === 'COUNTA') {
      let count = 0;
      for (const p of argParts) {
        const res = expandRangeValues(p, rows, visited);
        if (res.error) return res.error;
        for (const v of res.vals) {
          if (v !== '') count++;
        }
      }
      replaced = String(count);
    } else if (call.name === 'COUNTBLANK') {
      let count = 0;
      for (const p of argParts) {
        const res = expandRangeValues(p, rows, visited);
        if (res.error) return res.error;
        for (const v of res.vals) {
          if (v.trim() === '') count++;
        }
      }
      replaced = String(count);
    } else if (call.name === 'COUNTIF') {
      if (argParts.length !== 2) return '#ERR';
      const rangeRes = expandRangeValues(argParts[0], rows, visited);
      if (rangeRes.error) return rangeRes.error;
      const critRes = evalTextArg(argParts[1], rows, visited);
      if (critRes.error) return critRes.error;
      const count = rangeRes.vals.filter((v) => matchesCriteria(v, critRes.text)).length;
      replaced = String(count);
    } else if (call.name === 'SUMIF') {
      if (argParts.length < 2 || argParts.length > 3) return '#ERR';
      const rangeParsed = parseRangeCoords(argParts[0]);
      if (rangeParsed.error || !rangeParsed.coords) return rangeParsed.error || '#ERR';
      const critRes = evalTextArg(argParts[1], rows, visited);
      if (critRes.error) return critRes.error;

      const sumParsed = argParts[2] ? parseRangeCoords(argParts[2]) : rangeParsed;
      if (sumParsed.error || !sumParsed.coords) return sumParsed.error || '#ERR';

      const rc = rangeParsed.coords;
      const sc = sumParsed.coords;
      let total = 0;
      for (let dr = 0; dr <= rc.rMax - rc.rMin; dr++) {
        for (let dc = 0; dc <= rc.cMax - rc.cMin; dc++) {
          const checkVal = evaluateCellValue(rows, rc.rMin + dr, rc.cMin + dc, visited);
          if (isErrorValue(checkVal)) return checkVal;
          if (matchesCriteria(checkVal, critRes.text)) {
            const sumVal = evaluateCellValue(rows, sc.rMin + dr, sc.cMin + dc, visited);
            if (isErrorValue(sumVal)) return sumVal;
            const n = parseStrictNumber(sumVal);
            if (n !== null) total += n;
          }
        }
      }
      replaced = formatNum(total);
    } else if (call.name === 'IF') {
      if (argParts.length < 2 || argParts.length > 3) return '#ERR';
      const cond = evalCondition(argParts[0], rows, visited);
      if (cond.error) return cond.error;
      const branchArg = cond.result ? argParts[1] : argParts[2] ?? 'FALSE';
      const branchVal = evalFormulaExpr(branchArg, rows, visited, depth + 1);
      if (isErrorValue(branchVal)) return branchVal;
      replaced = wrapIfNeeded(branchVal);
    } else if (call.name === 'ROUND') {
      if (argParts.length < 1 || argParts.length > 2) return '#ERR';
      const v = evalNumArg(argParts[0], rows, visited);
      if (v.error) return v.error;
      const d = argParts[1] !== undefined ? evalNumArg(argParts[1], rows, visited) : { num: 0 };
      if (d.error) return d.error;
      const rounded = roundHalfAwayFromZero(v.num, d.num);
      replaced = Number.isFinite(rounded) ? formatNum(rounded) : '0';
    } else if (call.name === 'ABS') {
      if (argParts.length !== 1) return '#ERR';
      const v = evalNumArg(argParts[0], rows, visited);
      if (v.error) return v.error;
      replaced = formatNum(Math.abs(v.num));
    } else if (call.name === 'INT') {
      if (argParts.length !== 1) return '#ERR';
      const v = evalNumArg(argParts[0], rows, visited);
      if (v.error) return v.error;
      replaced = String(Math.floor(v.num));
    } else if (call.name === 'CEIL') {
      if (argParts.length < 1 || argParts.length > 2) return '#ERR';
      const v = evalNumArg(argParts[0], rows, visited);
      if (v.error) return v.error;
      const sig = argParts[1] !== undefined ? evalNumArg(argParts[1], rows, visited) : { num: 1 };
      if (sig.error) return sig.error;
      if (sig.num === 0) return '#DIV/0!';
      replaced = formatNum(Math.ceil(v.num / sig.num) * sig.num);
    } else if (call.name === 'FLOOR') {
      if (argParts.length < 1 || argParts.length > 2) return '#ERR';
      const v = evalNumArg(argParts[0], rows, visited);
      if (v.error) return v.error;
      const sig = argParts[1] !== undefined ? evalNumArg(argParts[1], rows, visited) : { num: 1 };
      if (sig.error) return sig.error;
      if (sig.num === 0) return '#DIV/0!';
      replaced = formatNum(Math.floor(v.num / sig.num) * sig.num);
    } else if (call.name === 'POWER') {
      if (argParts.length !== 2) return '#ERR';
      const base = evalNumArg(argParts[0], rows, visited);
      if (base.error) return base.error;
      const exp = evalNumArg(argParts[1], rows, visited);
      if (exp.error) return exp.error;
      const res = Math.pow(base.num, exp.num);
      if (!Number.isFinite(res)) return '#NUM!';
      replaced = formatNum(res);
    } else if (call.name === 'SQRT') {
      if (argParts.length !== 1) return '#ERR';
      const v = evalNumArg(argParts[0], rows, visited);
      if (v.error) return v.error;
      if (v.num < 0) return '#NUM!';
      replaced = formatNum(Math.sqrt(v.num));
    } else if (call.name === 'PMT') {
      if (argParts.length < 3 || argParts.length > 5) return '#ERR';
      const rate = evalNumArg(argParts[0], rows, visited);
      if (rate.error) return rate.error;
      const nper = evalNumArg(argParts[1], rows, visited);
      if (nper.error) return nper.error;
      const pv = evalNumArg(argParts[2], rows, visited);
      if (pv.error) return pv.error;
      const fv = argParts[3] !== undefined ? evalNumArg(argParts[3], rows, visited) : { num: 0 };
      if (fv.error) return fv.error;
      const type = argParts[4] !== undefined ? evalNumArg(argParts[4], rows, visited) : { num: 0 };
      if (type.error) return type.error;
      if (nper.num === 0) return '#DIV/0!';
      let pmt: number;
      if (rate.num === 0) {
        pmt = -(pv.num + fv.num) / nper.num;
      } else {
        const pvif = Math.pow(1 + rate.num, nper.num);
        pmt = (-rate.num * (pv.num * pvif + fv.num)) / ((1 + rate.num * (type.num ? 1 : 0)) * (pvif - 1));
      }
      if (!Number.isFinite(pmt)) return '#NUM!';
      replaced = formatNum(pmt);
    } else if (call.name === 'CONCAT') {
      const pieces: string[] = [];
      for (const p of argParts) {
        if (RANGE_REF_RE.test(p.trim())) {
          const rng = expandRangeValues(p, rows, visited);
          if (rng.error) return rng.error;
          pieces.push(...rng.vals);
        } else {
          const t = evalTextArg(p, rows, visited);
          if (t.error) return t.error;
          pieces.push(t.text);
        }
      }
      replaced = quoteStr(pieces.join(''));
    } else if (call.name === 'LEFT') {
      if (argParts.length < 1 || argParts.length > 2) return '#ERR';
      const t = evalTextArg(argParts[0], rows, visited);
      if (t.error) return t.error;
      const n = argParts[1] !== undefined ? evalNumArg(argParts[1], rows, visited) : { num: 1 };
      if (n.error) return n.error;
      if (n.num < 0) return '#VALUE!';
      replaced = quoteStr(t.text.slice(0, Math.floor(n.num)));
    } else if (call.name === 'RIGHT') {
      if (argParts.length < 1 || argParts.length > 2) return '#ERR';
      const t = evalTextArg(argParts[0], rows, visited);
      if (t.error) return t.error;
      const n = argParts[1] !== undefined ? evalNumArg(argParts[1], rows, visited) : { num: 1 };
      if (n.error) return n.error;
      if (n.num < 0) return '#VALUE!';
      const count = Math.floor(n.num);
      replaced = quoteStr(count === 0 ? '' : t.text.slice(-count));
    } else if (call.name === 'LEN') {
      if (argParts.length !== 1) return '#ERR';
      const t = evalTextArg(argParts[0], rows, visited);
      if (t.error) return t.error;
      replaced = String(t.text.length);
    } else if (call.name === 'UPPER') {
      if (argParts.length !== 1) return '#ERR';
      const t = evalTextArg(argParts[0], rows, visited);
      if (t.error) return t.error;
      replaced = quoteStr(t.text.toUpperCase());
    } else if (call.name === 'LOWER') {
      if (argParts.length !== 1) return '#ERR';
      const t = evalTextArg(argParts[0], rows, visited);
      if (t.error) return t.error;
      replaced = quoteStr(t.text.toLowerCase());
    } else if (call.name === 'TRIM') {
      if (argParts.length !== 1) return '#ERR';
      const t = evalTextArg(argParts[0], rows, visited);
      if (t.error) return t.error;
      replaced = quoteStr(t.text.trim().replace(/\s+/g, ' '));
    }

    expr = expr.slice(0, call.start) + replaced + expr.slice(call.end);
  }

  // If the entire resolved expression is now a quoted string or error, return it directly
  const trimmedAfter = expr.trim();
  if (isErrorValue(trimmedAfter)) return trimmedAfter;
  if (QUOTED_STR_RE.test(trimmedAfter)) {
    return unquoteStr(trimmedAfter);
  }
  if (trimmedAfter === 'TRUE' || trimmedAfter === 'FALSE') {
    return trimmedAfter;
  }

  // Replace cell refs safely (ignoring scientific notation exponents)
  const sub = replaceCellRefs(expr, rows, visited);
  if (sub.error) return sub.error;

  const num = evalArithmetic(sub.expr);
  if (typeof num === 'string') return num;
  return formatNum(num);
}

export function evaluateCellValue(
  rows: string[][],
  r: number,
  c: number,
  visited = new Set<string>(),
): string {
  const raw = rows[r]?.[c] ?? '';
  if (!raw.startsWith('=')) return raw;
  const key = `${r}:${c}`;
  if (visited.has(key)) return '#CYCLE';
  const nextVisited = new Set(visited);
  nextVisited.add(key);
  try {
    return evalFormulaExpr(raw.slice(1), rows, nextVisited);
  } catch {
    return '#ERR';
  }
}

export function formatCellDisplay(val: string, format?: ExcelNumberFormat): string {
  if (!val || isErrorValue(val)) return val;
  if (STRICT_NUM_RE.test(val.trim())) {
    const num = Number(val);
    if (format === 'vnd') {
      return `${num.toLocaleString('vi-VN', { maximumFractionDigits: 0 })} đ`;
    }
    if (format === 'percent') {
      return `${(num * 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`;
    }
    if (format === 'number') {
      return num.toLocaleString('vi-VN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    }
    if (Math.abs(num) >= 1000) {
      return num.toLocaleString('vi-VN', { maximumFractionDigits: 4 });
    }
    return String(num);
  }
  return val;
}
