// Safe spreadsheet formula evaluator (no eval/Function)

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

function parseCellRef(ref: string): { r: number; c: number } | null {
  const m = ref.trim().toUpperCase().match(/^\$?([A-Z]+)\$?(\d+)$/);
  if (!m) return null;
  return { c: letterToColIndex(m[1]), r: parseInt(m[2], 10) - 1 };
}

function expandRange(rangeStr: string, rows: string[][], visited: Set<string>): number[] {
  const parts = rangeStr.split(':');
  if (parts.length !== 2) {
    const ref = parseCellRef(rangeStr);
    if (!ref) {
      const n = parseFloat(rangeStr);
      return Number.isFinite(n) ? [n] : [];
    }
    const v = evaluateCellValue(rows, ref.r, ref.c, visited);
    const n = parseFloat(v);
    return Number.isFinite(n) ? [n] : [];
  }
  const a = parseCellRef(parts[0]);
  const b = parseCellRef(parts[1]);
  if (!a || !b) return [];
  const nums: number[] = [];
  const rMin = Math.min(a.r, b.r);
  const rMax = Math.max(a.r, b.r);
  const cMin = Math.min(a.c, b.c);
  const cMax = Math.max(a.c, b.c);
  for (let r = rMin; r <= rMax; r++) {
    for (let c = cMin; c <= cMax; c++) {
      const v = evaluateCellValue(rows, r, c, visited);
      const n = parseFloat(v);
      if (Number.isFinite(n)) nums.push(n);
    }
  }
  return nums;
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

function evalArithmetic(expr: string): number {
  const tokens = expr.replace(/\s+/g, '').match(/(\d+(?:\.\d+)?|\+|\-|\*|\/|\(|\))/g);
  if (!tokens) return NaN;
  let pos = 0;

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
      left = op === '*' ? left * right : right === 0 ? NaN : left / right;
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
      if (tokens[pos] === ')') pos++;
      return val;
    }
    pos++;
    return parseFloat(tok || 'NaN');
  };

  return parseExpr();
}

function evalFormulaExpr(rawExpr: string, rows: string[][], visited: Set<string>): string {
  let expr = rawExpr.trim();

  // Resolve functions iteratively (innermost first)
  let guard = 0;
  while (guard++ < 30) {
    const fnMatch = expr.match(/([A-Z]+)\(([^()]*)\)/i);
    if (!fnMatch) break;
    const fnName = fnMatch[1].toUpperCase();
    const argParts = splitTopLevelArgs(fnMatch[2]);
    let replaced = '0';

    if (fnName === 'SUM') {
      const vals = argParts.flatMap((p) => expandRange(p, rows, visited));
      replaced = String(vals.reduce((s, v) => s + v, 0));
    } else if (fnName === 'AVERAGE' || fnName === 'AVG') {
      const vals = argParts.flatMap((p) => expandRange(p, rows, visited));
      replaced = vals.length ? String(vals.reduce((s, v) => s + v, 0) / vals.length) : '0';
    } else if (fnName === 'MIN') {
      const vals = argParts.flatMap((p) => expandRange(p, rows, visited));
      replaced = vals.length ? String(Math.min(...vals)) : '0';
    } else if (fnName === 'MAX') {
      const vals = argParts.flatMap((p) => expandRange(p, rows, visited));
      replaced = vals.length ? String(Math.max(...vals)) : '0';
    } else if (fnName === 'COUNT') {
      const vals = argParts.flatMap((p) => expandRange(p, rows, visited));
      replaced = String(vals.length);
    } else if (fnName === 'ROUND') {
      const v = parseFloat(evalFormulaExpr(argParts[0] || '0', rows, visited));
      const d = parseInt(evalFormulaExpr(argParts[1] || '0', rows, visited), 10) || 0;
      const factor = Math.pow(10, d);
      replaced = Number.isFinite(v) ? String(Math.round(v * factor) / factor) : '0';
    } else if (fnName === 'ABS') {
      const v = parseFloat(evalFormulaExpr(argParts[0] || '0', rows, visited));
      replaced = Number.isFinite(v) ? String(Math.abs(v)) : '0';
    } else {
      break;
    }

    expr = expr.slice(0, fnMatch.index!) + replaced + expr.slice(fnMatch.index! + fnMatch[0].length);
  }

  // Replace cell refs with evaluated numbers
  expr = expr.replace(/\$?[A-Z]+\$?\d+/gi, (tok) => {
    const ref = parseCellRef(tok);
    if (!ref) return '0';
    const val = evaluateCellValue(rows, ref.r, ref.c, visited);
    const n = parseFloat(val);
    return Number.isFinite(n) ? String(n) : '0';
  });

  const num = evalArithmetic(expr);
  if (!Number.isFinite(num)) return '#ERR';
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
  if (!val || val.startsWith('#')) return val;
  if (/^-?\d+(\.\d+)?$/.test(val.trim())) {
    const num = Number(val);
    if (Math.abs(num) >= 1000) {
      return num.toLocaleString('vi-VN');
    }
  }
  return val;
}
