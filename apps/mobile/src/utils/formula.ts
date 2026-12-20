// Safe spreadsheet formula evaluator (no eval/Function)

const MAX_RANGE_CELLS = 10000;
const STRICT_NUM_RE = /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i;
const SUPPORTED_FNS = new Set(['SUM', 'AVERAGE', 'AVG', 'MIN', 'MAX', 'COUNT', 'ROUND', 'ABS']);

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

function parseCellRef(ref: string): { r: number; c: number } | null {
  const m = ref.trim().toUpperCase().match(/^\$?([A-Z]+)\$?(\d+)$/);
  if (!m) return null;
  return { c: letterToColIndex(m[1]), r: parseInt(m[2], 10) - 1 };
}

function isErrorValue(val: string): boolean {
  return /^#(ERR|CYCLE|NAME\?|RANGE!|DIV\/0!)/.test(val);
}

function expandRange(
  rangeStr: string,
  rows: string[][],
  visited: Set<string>,
): { nums: number[]; error?: string } {
  const parts = rangeStr.split(':');
  if (parts.length !== 2) {
    const ref = parseCellRef(rangeStr);
    if (!ref) {
      const n = parseStrictNumber(rangeStr);
      return { nums: n !== null ? [n] : [] };
    }
    const v = evaluateCellValue(rows, ref.r, ref.c, visited);
    if (isErrorValue(v)) return { nums: [], error: v };
    const n = parseStrictNumber(v);
    return { nums: n !== null ? [n] : [] };
  }

  const a = parseCellRef(parts[0]);
  const b = parseCellRef(parts[1]);
  if (!a || !b) return { nums: [], error: '#ERR' };

  const rMin = Math.min(a.r, b.r);
  const rMax = Math.max(a.r, b.r);
  const cMin = Math.min(a.c, b.c);
  const cMax = Math.max(a.c, b.c);
  const cellCount = (rMax - rMin + 1) * (cMax - cMin + 1);
  if (cellCount > MAX_RANGE_CELLS) {
    return { nums: [], error: '#RANGE!' };
  }

  const nums: number[] = [];
  for (let r = rMin; r <= rMax; r++) {
    for (let c = cMin; c <= cMax; c++) {
      const v = evaluateCellValue(rows, r, c, visited);
      if (isErrorValue(v)) return { nums: [], error: v };
      const n = parseStrictNumber(v);
      if (n !== null) nums.push(n);
    }
  }
  return { nums };
}

function splitTopLevelArgs(argStr: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of argStr) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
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

function evalFormulaExpr(rawExpr: string, rows: string[][], visited: Set<string>): string {
  let expr = rawExpr.trim();
  if (!expr) return '';

  // Resolve functions iteratively (innermost first)
  let guard = 0;
  while (guard++ < 30) {
    const fnMatch = expr.match(/([A-Z][A-Z0-9_]*)\(([^()]*)\)/i);
    if (!fnMatch) break;
    const fnName = fnMatch[1].toUpperCase();
    if (!SUPPORTED_FNS.has(fnName)) {
      return '#NAME?';
    }
    const argParts = splitTopLevelArgs(fnMatch[2]);
    let replaced = '0';

    if (fnName === 'SUM' || fnName === 'AVERAGE' || fnName === 'AVG' || fnName === 'MIN' || fnName === 'MAX' || fnName === 'COUNT') {
      const vals: number[] = [];
      for (const p of argParts) {
        const res = expandRange(p, rows, visited);
        if (res.error) return res.error;
        vals.push(...res.nums);
      }
      if (fnName === 'SUM') {
        replaced = String(vals.reduce((s, v) => s + v, 0));
      } else if (fnName === 'AVERAGE' || fnName === 'AVG') {
        replaced = vals.length ? String(vals.reduce((s, v) => s + v, 0) / vals.length) : '0';
      } else if (fnName === 'MIN') {
        replaced = vals.length ? String(Math.min(...vals)) : '0';
      } else if (fnName === 'MAX') {
        replaced = vals.length ? String(Math.max(...vals)) : '0';
      } else {
        replaced = String(vals.length);
      }
    } else if (fnName === 'ROUND') {
      const vStr = evalFormulaExpr(argParts[0] || '0', rows, visited);
      if (isErrorValue(vStr)) return vStr;
      const dStr = evalFormulaExpr(argParts[1] || '0', rows, visited);
      if (isErrorValue(dStr)) return dStr;
      const v = parseStrictNumber(vStr);
      const dRaw = parseStrictNumber(dStr);
      if (v === null || dRaw === null) return '#ERR';
      const d = Math.max(-10, Math.min(10, Math.trunc(dRaw)));
      const factor = Math.pow(10, d);
      const rounded = Math.round((v + Number.EPSILON) * factor) / factor;
      replaced = Number.isFinite(rounded) ? String(rounded) : '0';
    } else if (fnName === 'ABS') {
      const vStr = evalFormulaExpr(argParts[0] || '0', rows, visited);
      if (isErrorValue(vStr)) return vStr;
      const v = parseStrictNumber(vStr);
      if (v === null) return '#ERR';
      replaced = String(Math.abs(v));
    }

    expr = expr.slice(0, fnMatch.index!) + replaced + expr.slice(fnMatch.index! + fnMatch[0].length);
  }

  // Replace cell refs with evaluated numbers; propagate errors immediately
  let refErr: string | null = null;
  expr = expr.replace(/\$?[A-Z]+\$?\d+/gi, (tok) => {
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
  if (refErr) return refErr;

  const num = evalArithmetic(expr);
  if (typeof num === 'string') return num;
  return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(4)));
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

export function formatCellDisplay(val: string): string {
  if (!val || isErrorValue(val)) return val;
  if (STRICT_NUM_RE.test(val.trim())) {
    const num = Number(val);
    if (Math.abs(num) >= 1000) {
      return num.toLocaleString('vi-VN');
    }
    return String(num);
  }
  return val;
}
