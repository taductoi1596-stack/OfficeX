import { parseCellRef, getColName } from '../utils/cellUtils';

function splitTopLevelArgs(input: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let inQuotes = false;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '"') {
      if (inQuotes && input[i + 1] === '"') {
        i++;
        continue;
      }
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === '(') depth++;
      else if (ch === ')') depth = Math.max(0, depth - 1);
      else if ((ch === ',' || ch === ';') && depth === 0) {
        args.push(input.slice(start, i).trim());
        start = i + 1;
      }
    }
  }
  const tail = input.slice(start).trim();
  if (tail || args.length > 0) args.push(tail);
  return args;
}

function toNum(v: any): number {
  if (typeof v === 'number') return isNaN(v) ? 0 : v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(String(v).trim());
  return isNaN(n) ? 0 : n;
}

function isExcelError(v: any): v is string {
  return typeof v === 'string' && /^#(DIV\/0!|VALUE!|NAME\?|REF!|N\/A|NUM!|NULL!|ERROR!|CALC!|SPILL!)$/.test(v);
}

function isSimpleRangeExpr(arg: string): boolean {
  const s = arg.trim();
  if (!s || s.includes('(') || !s.includes(':')) return false;
  // Exclude comparisons or arithmetic around ranges like A1:A5>10
  return /^(?:'[^']+'|[A-Za-z0-9_]+)?!?\$?[A-Z]+\$?[0-9]+:\$?[A-Z]+\$?[0-9]+$/i.test(s);
}

function flattenAny(v: any): any[] {
  if (Array.isArray(v)) {
    const out: any[] = [];
    for (const item of v) out.push(...flattenAny(item));
    return out;
  }
  return [v];
}

function formatTopLevelResult(val: any): any {
  if (!Array.isArray(val)) return val;
  if (val.length === 0) return '';
  if (Array.isArray(val[0])) {
    const mat = val as any[][];
    if (mat.length === 1 && mat[0].length === 1) return mat[0][0] ?? '';
    return mat
      .map(row => row.map(c => (c === null || c === undefined ? '' : String(c))).join(', '))
      .join('; ');
  }
  if (val.length === 1) return val[0] ?? '';
  return val.map(c => (c === null || c === undefined ? '' : String(c))).join(', ');
}

function compareScalarEq(a: any, b: any): boolean {
  if (a === null || a === undefined) a = '';
  if (b === null || b === undefined) b = '';
  if (typeof a === 'boolean' || typeof b === 'boolean') {
    return typeof a === 'boolean' && typeof b === 'boolean' && a === b;
  }
  const aStr = String(a).trim();
  const bStr = String(b).trim();
  if (aStr !== '' && bStr !== '') {
    const na = Number(aStr);
    const nb = Number(bStr);
    if (!isNaN(na) && !isNaN(nb)) return na === nb;
  }
  return String(a).toLowerCase() === String(b).toLowerCase();
}

function getXlookupType(v: any): 'num' | 'bool' | 'text' | 'empty' | 'error' {
  if (isExcelError(v)) return 'error';
  if (v === null || v === undefined || v === '') return 'empty';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number' && !isNaN(v)) return 'num';
  const s = String(v).trim();
  if (s === '') return 'empty';
  if (!isNaN(Number(s))) return 'num';
  return 'text';
}

function matchWildcardLiteral(val: any, patternRaw: any): boolean {
  if (isExcelError(val) || isExcelError(patternRaw)) return false;
  const pat = String(patternRaw ?? '');
  const target = String(val ?? '');
  let re = '^';
  for (let i = 0; i < pat.length; i++) {
    const ch = pat[i];
    if (ch === '~' && i + 1 < pat.length && (pat[i + 1] === '*' || pat[i + 1] === '?' || pat[i + 1] === '~')) {
      re += pat[i + 1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      i++;
    } else if (ch === '*') {
      re += '.*';
    } else if (ch === '?') {
      re += '.';
    } else {
      re += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  }
  re += '$';
  return new RegExp(re, 'i').test(target);
}

function compareSortVals(a: any, b: any, dir: number): number {
  const aEmpty = a === null || a === undefined || a === '';
  const bEmpty = b === null || b === undefined || b === '';
  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1;
  if (bEmpty) return -1;
  return compareScalarOrd(a, b) * dir;
}

function compareScalarOrd(a: any, b: any): number {
  const aEmpty = a === null || a === undefined || a === '';
  const bEmpty = b === null || b === undefined || b === '';
  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1;
  if (bEmpty) return -1;
  const na = Number(String(a).trim());
  const nb = Number(String(b).trim());
  const aIsNum = typeof a === 'number' || (typeof a === 'string' && a.trim() !== '' && !isNaN(na));
  const bIsNum = typeof b === 'number' || (typeof b === 'string' && b.trim() !== '' && !isNaN(nb));
  if (aIsNum && bIsNum) return na - nb;
  if (aIsNum) return -1;
  if (bIsNum) return 1;
  return String(a).toLowerCase().localeCompare(String(b).toLowerCase());
}

function evalScalarComparison(left: any, op: string, right: any): boolean | string {
  if (isExcelError(left)) return left;
  if (isExcelError(right)) return right;
  const lEmpty = left === null || left === undefined || left === '';
  const rEmpty = right === null || right === undefined || right === '';
  const lIsNum = !lEmpty && typeof left !== 'boolean' && (typeof left === 'number' ? !isNaN(left) : String(left).trim() !== '' && !isNaN(Number(String(left).trim())));
  const rIsNum = !rEmpty && typeof right !== 'boolean' && (typeof right === 'number' ? !isNaN(right) : String(right).trim() !== '' && !isNaN(Number(String(right).trim())));
  let a: any;
  let b: any;
  if ((lIsNum || lEmpty) && (rIsNum || rEmpty) && !(lEmpty && rEmpty)) {
    a = lEmpty ? 0 : Number(left);
    b = rEmpty ? 0 : Number(right);
  } else {
    a = String(left ?? '').toLowerCase();
    b = String(right ?? '').toLowerCase();
  }
  if (op === '=') return a === b;
  if (op === '<>') return a !== b;
  if (op === '<') return a < b;
  if (op === '>') return a > b;
  if (op === '<=') return a <= b;
  if (op === '>=') return a >= b;
  return false;
}

function toBoolValue(v: any): boolean | string {
  if (isExcelError(v)) return v;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return !isNaN(v) && v !== 0;
  if (v === null || v === undefined || v === '') return false;
  const s = String(v).trim().toUpperCase();
  if (s === 'TRUE') return true;
  if (s === 'FALSE') return false;
  const n = Number(s);
  if (!isNaN(n)) return n !== 0;
  return '#VALUE!';
}

function toNumStrict(v: any): number | string {
  if (isExcelError(v)) return v;
  if (typeof v === 'number') return isNaN(v) ? '#NUM!' : v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === null || v === undefined || v === '') return 0;
  const s = String(v).trim();
  if (s === '') return 0;
  const n = Number(s);
  return isNaN(n) ? '#VALUE!' : n;
}

function excelSerialToDate(serial: number): Date {
  // Excel epoch: 1899-12-30 (accounting for 1900 leap-year bug)
  const utcDays = Math.floor(serial) - 25569;
  const ms = utcDays * 86400000 + Math.round((serial - Math.floor(serial)) * 86400000);
  return new Date(ms);
}

function parseExcelDateInput(v: any): Date | null {
  if (v instanceof Date && !isNaN(v.getTime())) return v;
  if (typeof v === 'number' && !isNaN(v)) return excelSerialToDate(v);
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) return excelSerialToDate(Number(s));
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function expandRangeRefs(rangeStr: string): { row: number; col: number; ref: string }[] | null {
  let target = rangeStr.trim();
  let prefix = '';
  const bangIdx = target.indexOf('!');
  if (bangIdx !== -1) {
    prefix = target.slice(0, bangIdx + 1);
    target = target.slice(bangIdx + 1).trim();
  }
  const parts = target.split(':');
  if (parts.length !== 2) return null;
  const start = parseCellRef(parts[0].replace(/\$/g, '').trim());
  const end = parseCellRef(parts[1].replace(/\$/g, '').trim());
  if (!start || !end) return null;
  const minR = Math.min(start.row, end.row);
  const maxR = Math.max(start.row, end.row);
  const minC = Math.min(start.col, end.col);
  const maxC = Math.max(start.col, end.col);
  const out: { row: number; col: number; ref: string }[] = [];
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      out.push({ row: r, col: c, ref: `${prefix}${getColName(c)}${r}` });
    }
  }
  return out;
}

function matchCriteria(val: any, criteriaRaw: any): boolean {
  if (isExcelError(criteriaRaw)) return false;
  const critStr = String(criteriaRaw ?? '').trim();
  const opMatch = critStr.match(/^(>=|<=|<>|>|<|=)(.*)$/);
  if (opMatch) {
    const [, op, rhs] = opMatch;
    const rhsTrim = rhs.trim();
    if (rhsTrim === '') {
      const valEmpty = val === null || val === undefined || val === '';
      if (op === '=') return valEmpty;
      if (op === '<>') return !valEmpty;
      return false;
    }
    if (isExcelError(val)) return op === '<>' ? val !== rhsTrim : val === rhsTrim;
    const valEmpty = val === null || val === undefined || String(val).trim() === '';
    const rhsNum = Number(rhsTrim);
    const lhsNum = Number(val);
    const cmpNum = !isNaN(rhsNum) && !valEmpty && !isNaN(lhsNum);
    if (op === '<>' && rhsTrim.includes('*') || op === '<>' && rhsTrim.includes('?')) {
      const escaped = rhsTrim.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
      return !new RegExp(`^${escaped}$`, 'i').test(String(val ?? ''));
    }
    if (op === '=' && (rhsTrim.includes('*') || rhsTrim.includes('?'))) {
      const escaped = rhsTrim.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
      return new RegExp(`^${escaped}$`, 'i').test(String(val ?? ''));
    }
    if (!cmpNum && (op === '>' || op === '<' || op === '>=' || op === '<=')) {
      if (valEmpty || !isNaN(rhsNum)) return false;
    }
    const a: any = cmpNum ? lhsNum : String(val ?? '').toLowerCase();
    const b: any = cmpNum ? rhsNum : rhsTrim.toLowerCase();
    if (op === '>') return a > b;
    if (op === '<') return a < b;
    if (op === '>=') return a >= b;
    if (op === '<=') return a <= b;
    if (op === '<>') return a !== b;
    return a === b;
  }
  if (critStr === '') {
    return val === null || val === undefined || val === '';
  }
  if (critStr.includes('*') || critStr.includes('?')) {
    const escaped = critStr.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
    return new RegExp(`^${escaped}$`, 'i').test(String(val ?? ''));
  }
  const nCrit = Number(critStr);
  if (!isNaN(nCrit) && val !== '' && val !== null && val !== undefined && !isNaN(Number(val))) {
    return Number(val) === nCrit;
  }
  return String(val ?? '').toLowerCase() === critStr.toLowerCase();
}

export class FormulaParser {
  public extractReferences(formula: string): string[] {
    if (!formula || !formula.startsWith('=')) return [];
    const stripped = formula.replace(/"[^"]*"/g, '');
    const out = new Set<string>();

    const rangeRegex = /(?:^|[^A-Z0-9_$])(\$?[A-Z]+\$?[0-9]+):(\$?[A-Z]+\$?[0-9]+)(?![A-Z0-9_])/gi;
    let rm: RegExpExecArray | null;
    while ((rm = rangeRegex.exec(stripped)) !== null) {
      const a = rm[1].replace(/\$/g, '');
      const b = rm[2].replace(/\$/g, '');
      const cells = expandRangeRefs(`${a}:${b}`);
      if (cells) {
        cells.forEach(c => out.add(c.ref));
      }
    }

    const refRegex = /(?:^|[^A-Z0-9_$])(\$?[A-Z]+\$?[0-9]+)(?![A-Z0-9_(])/gi;
    let m: RegExpExecArray | null;
    while ((m = refRegex.exec(stripped)) !== null) {
      out.add(m[1].replace(/\$/g, '').toUpperCase());
    }
    return Array.from(out);
  }

  public parseAndEvaluate(formula: string, getCellValue: (ref: string) => any): any {
    if (typeof formula !== 'string') return formula;
    if (!formula.startsWith('=')) {
      const trimmed = formula.trim();
      if (trimmed !== '' && /^-?\d+(\.\d+)?$/.test(trimmed) && !/^0\d+/.test(trimmed)) {
        return Number(trimmed);
      }
      return formula;
    }

    const expr = formula.slice(1).trim();
    if (!expr) return '';
    try {
      const res = this.evalExpression(expr, getCellValue, new Map());
      return formatTopLevelResult(res);
    } catch {
      return '#VALUE!';
    }
  }

  private rangeToMatrix(rangeStr: string, getCellValue: (ref: string) => any): any[][] | null {
    const cells = expandRangeRefs(rangeStr);
    if (!cells || cells.length === 0) return null;
    const minR = Math.min(...cells.map(c => c.row));
    const maxR = Math.max(...cells.map(c => c.row));
    const minC = Math.min(...cells.map(c => c.col));
    const maxC = Math.max(...cells.map(c => c.col));
    const mat: any[][] = [];
    for (let r = minR; r <= maxR; r++) {
      const row: any[] = [];
      for (let c = minC; c <= maxC; c++) {
        const match = cells.find(x => x.row === r && x.col === c);
        row.push(match ? getCellValue(match.ref) : null);
      }
      mat.push(row);
    }
    return mat;
  }

  private evalToMatrix(arg: string, getCellValue: (ref: string) => any, scope: Map<string, any>): any[][] | null {
    const trimmed = (arg || '').trim();
    if (!trimmed) return null;
    if (isSimpleRangeExpr(trimmed)) {
      return this.rangeToMatrix(trimmed, getCellValue);
    }
    const val = this.evalExpression(trimmed, getCellValue, scope);
    if (isExcelError(val)) return [[val]];
    if (Array.isArray(val)) {
      if (val.length === 0) return [];
      if (Array.isArray(val[0])) return val as any[][];
      return (val as any[]).map(x => [x]);
    }
    return [[val]];
  }

  private evalFilterInclude(arg: string, getCellValue: (ref: string) => any, scope: Map<string, any>): any[] | string {
    const trimmed = (arg || '').trim();
    if (!trimmed) return '#VALUE!';

    // Support top-level range comparison expressions such as B1:B10>10, A1:A5="Hanoi", A1:A5<>""
    let depth = 0;
    let inQ = false;
    let opIdx = -1;
    let opStr = '';
    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (ch === '"') {
        if (inQ && trimmed[i + 1] === '"') { i++; continue; }
        inQ = !inQ;
      } else if (!inQ) {
        if (ch === '(') depth++;
        else if (ch === ')') depth = Math.max(0, depth - 1);
        else if (depth === 0) {
          const two = trimmed.slice(i, i + 2);
          if (two === '>=' || two === '<=' || two === '<>') {
            opIdx = i; opStr = two; break;
          }
          if (ch === '=' || ch === '>' || ch === '<') {
            opIdx = i; opStr = ch; break;
          }
        }
      }
    }

    if (opIdx > 0) {
      const lhsExpr = trimmed.slice(0, opIdx).trim();
      const rhsExpr = trimmed.slice(opIdx + opStr.length).trim();
      const lhsMat = this.evalToMatrix(lhsExpr, getCellValue, scope);
      const rhsMat = this.evalToMatrix(rhsExpr, getCellValue, scope);
      if (lhsMat && lhsMat.length > 0) {
        const lhsFlat = flattenAny(lhsMat);
        const rhsFlat = rhsMat ? flattenAny(rhsMat) : [this.evalExpression(rhsExpr, getCellValue, scope)];
        if (rhsFlat.length === 1) {
          const res: any[] = [];
          for (const lv of lhsFlat) {
            const cmp = evalScalarComparison(lv, opStr, rhsFlat[0]);
            if (typeof cmp === 'string') return cmp;
            res.push(cmp);
          }
          return res;
        }
        if (rhsFlat.length === lhsFlat.length) {
          const res: any[] = [];
          for (let i = 0; i < lhsFlat.length; i++) {
            const cmp = evalScalarComparison(lhsFlat[i], opStr, rhsFlat[i]);
            if (typeof cmp === 'string') return cmp;
            res.push(cmp);
          }
          return res;
        }
        return '#VALUE!';
      }
    }

    const mat = this.evalToMatrix(trimmed, getCellValue, scope);
    if (!mat) return '#VALUE!';
    return flattenAny(mat);
  }

  private collectArgRawValues(args: string[], getCellValue: (ref: string) => any, scope: Map<string, any> = new Map()): any[] {
    const out: any[] = [];
    for (const arg of args) {
      if (!arg) continue;
      if (isSimpleRangeExpr(arg)) {
        const rangeCells = expandRangeRefs(arg);
        if (rangeCells) {
          for (const rc of rangeCells) out.push(getCellValue(rc.ref));
          continue;
        }
      }
      const val = this.evalExpression(arg, getCellValue, scope);
      if (Array.isArray(val)) out.push(...flattenAny(val));
      else out.push(val);
    }
    return out;
  }

  private collectNumericValues(args: string[], getCellValue: (ref: string) => any, scope: Map<string, any> = new Map()): number[] {
    const nums: number[] = [];
    for (const v of this.collectArgRawValues(args, getCellValue, scope)) {
      if (typeof v === 'number' && !isNaN(v)) nums.push(v);
      else if (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v))) nums.push(Number(v));
    }
    return nums;
  }

  private evalFunction(nameUpper: string, args: string[], getCellValue: (ref: string) => any, scope: Map<string, any> = new Map()): any {
    const ev = (i: number) => (i < args.length ? this.evalExpression(args[i], getCellValue, scope) : undefined);

    switch (nameUpper) {
      case 'SUM': {
        const raw = this.collectArgRawValues(args, getCellValue, scope);
        const err = raw.find(isExcelError);
        if (err) return err;
        return this.collectNumericValues(args, getCellValue, scope).reduce((a, b) => a + b, 0);
      }
      case 'AVERAGE': {
        const raw = this.collectArgRawValues(args, getCellValue, scope);
        const err = raw.find(isExcelError);
        if (err) return err;
        const vals = this.collectNumericValues(args, getCellValue, scope);
        return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : '#DIV/0!';
      }
      case 'COUNT':
        return this.collectNumericValues(args, getCellValue, scope).length;
      case 'COUNTA':
        return this.collectArgRawValues(args, getCellValue, scope).filter(v => v !== null && v !== undefined && v !== '').length;
      case 'COUNTBLANK':
        return this.collectArgRawValues(args, getCellValue, scope).filter(v => v === null || v === undefined || v === '').length;
      case 'MAX': {
        const raw = this.collectArgRawValues(args, getCellValue, scope);
        const err = raw.find(isExcelError);
        if (err) return err;
        const vals = this.collectNumericValues(args, getCellValue, scope);
        return vals.length ? Math.max(...vals) : 0;
      }
      case 'MIN': {
        const raw = this.collectArgRawValues(args, getCellValue, scope);
        const err = raw.find(isExcelError);
        if (err) return err;
        const vals = this.collectNumericValues(args, getCellValue, scope);
        return vals.length ? Math.min(...vals) : 0;
      }
      case 'ROUND': {
        const n = toNumStrict(ev(0));
        if (typeof n === 'string') return n;
        const d = Math.trunc(toNum(ev(1)));
        const factor = Math.pow(10, d);
        const sign = n < 0 ? -1 : 1;
        return (sign * Math.round((Math.abs(n) + 1e-12) * factor)) / factor;
      }
      case 'ROUNDUP': {
        const n = toNumStrict(ev(0));
        if (typeof n === 'string') return n;
        const d = Math.trunc(toNum(ev(1)));
        const factor = Math.pow(10, d);
        return (n >= 0 ? Math.ceil(n * factor) : Math.floor(n * factor)) / factor;
      }
      case 'ROUNDDOWN':
      case 'TRUNC': {
        const n = toNumStrict(ev(0));
        if (typeof n === 'string') return n;
        const d = args.length > 1 ? Math.trunc(toNum(ev(1))) : 0;
        const factor = Math.pow(10, d);
        return Math.trunc(n * factor) / factor;
      }
      case 'CEILING': {
        const n = toNum(ev(0));
        const sig = args.length > 1 ? toNum(ev(1)) : 1;
        return sig === 0 ? 0 : Math.ceil(n / sig) * sig;
      }
      case 'FLOOR': {
        const n = toNum(ev(0));
        const sig = args.length > 1 ? toNum(ev(1)) : 1;
        return sig === 0 ? '#DIV/0!' : Math.floor(n / sig) * sig;
      }
      case 'SIGN': {
        const n = toNum(ev(0));
        return n > 0 ? 1 : n < 0 ? -1 : 0;
      }
      case 'ABS':
        return Math.abs(toNum(ev(0)));
      case 'INT':
        return Math.floor(toNum(ev(0)));
      case 'SQRT': {
        const n = toNum(ev(0));
        return n < 0 ? '#NUM!' : Math.sqrt(n);
      }
      case 'LN': {
        const n = toNum(ev(0));
        return n <= 0 ? '#NUM!' : Math.log(n);
      }
      case 'LOG10': {
        const n = toNum(ev(0));
        return n <= 0 ? '#NUM!' : Math.log10(n);
      }
      case 'LOG': {
        const n = toNum(ev(0));
        const base = args.length > 1 ? toNum(ev(1)) : 10;
        return (n <= 0 || base <= 0 || base === 1) ? '#NUM!' : Math.log(n) / Math.log(base);
      }
      case 'EXP':
        return Math.exp(toNum(ev(0)));
      case 'PI':
        return Math.PI;
      case 'POWER':
        return Math.pow(toNum(ev(0)), toNum(ev(1)));
      case 'MOD': {
        const d = toNum(ev(1));
        return d === 0 ? '#DIV/0!' : toNum(ev(0)) % d;
      }
      case 'IF': {
        const c = ev(0);
        if (isExcelError(c)) return c;
        const cond = Boolean(c);
        return cond ? (ev(1) ?? true) : (args.length > 2 ? ev(2) : false);
      }
      case 'IFS': {
        if (args.length < 2 || args.length % 2 !== 0) return '#VALUE!';
        for (let i = 0; i + 1 < args.length; i += 2) {
          const cond = toBoolValue(ev(i));
          if (typeof cond === 'string') return cond;
          if (cond) return ev(i + 1);
        }
        return '#N/A';
      }
      case 'SWITCH': {
        if (args.length < 3) return '#VALUE!';
        const exprVal = ev(0);
        if (isExcelError(exprVal)) return exprVal;
        let i = 1;
        for (; i + 1 < args.length; i += 2) {
          const caseVal = ev(i);
          if (isExcelError(caseVal)) return caseVal;
          if (compareScalarEq(exprVal, caseVal)) {
            return ev(i + 1);
          }
        }
        return i < args.length ? ev(i) : '#N/A';
      }
      case 'LET': {
        if (args.length < 3 || args.length % 2 === 0) return '#VALUE!';
        const localScope = new Map(scope);
        for (let i = 0; i + 1 < args.length; i += 2) {
          const varName = (args[i] || '').trim().toUpperCase();
          if (!/^[A-Z_][A-Z0-9_.]*$/.test(varName) || /^[A-Z]+[0-9]+$/.test(varName)) {
            return '#NAME?';
          }
          const valArg = (args[i + 1] || '').trim();
          let boundVal: any;
          if (isSimpleRangeExpr(valArg)) {
            boundVal = this.rangeToMatrix(valArg, getCellValue) ?? '#REF!';
          } else {
            boundVal = this.evalExpression(valArg, getCellValue, localScope);
          }
          localScope.set(varName, boundVal);
        }
        const finalExpr = (args[args.length - 1] || '').trim();
        if (isSimpleRangeExpr(finalExpr)) {
          return this.rangeToMatrix(finalExpr, getCellValue) ?? '#REF!';
        }
        return this.evalExpression(finalExpr, getCellValue, localScope);
      }
      case 'IFERROR': {
        const v = ev(0);
        if (isExcelError(v)) return ev(1) ?? '';
        return v;
      }
      case 'IFNA': {
        const v = ev(0);
        if (v === '#N/A') return ev(1) ?? '';
        return v;
      }
      case 'AND':
        return this.collectArgRawValues(args, getCellValue, scope).every(Boolean);
      case 'OR':
        return this.collectArgRawValues(args, getCellValue, scope).some(Boolean);
      case 'NOT':
        return !Boolean(ev(0));
      case 'ISBLANK': {
        const raw = args[0]?.trim() || '';
        const v = (raw && !raw.includes('(') && !raw.includes(':') && !scope.has(raw.toUpperCase())) ? getCellValue(raw) : ev(0);
        return v === null || v === undefined || v === '';
      }
      case 'ISNUMBER': {
        const v = ev(0);
        return typeof v === 'number' && !isNaN(v);
      }
      case 'ISTEXT': {
        const v = ev(0);
        return typeof v === 'string' && !isExcelError(v);
      }
      case 'ISERROR':
        return isExcelError(ev(0));
      case 'ISNA':
        return ev(0) === '#N/A';
      case 'CONCAT':
      case 'CONCATENATE': {
        const raw = this.collectArgRawValues(args, getCellValue, scope);
        const err = raw.find(isExcelError);
        if (err) return err;
        return raw.map(v => (v == null ? '' : String(v))).join('');
      }
      case 'TEXTJOIN': {
        if (args.length < 3) return '#VALUE!';
        const delim = ev(0);
        if (isExcelError(delim)) return delim;
        const ignoreEmptyRaw = toBoolValue(ev(1));
        if (typeof ignoreEmptyRaw === 'string') return ignoreEmptyRaw;
        const rawItems: any[] = [];
        for (const arg of args.slice(2)) {
          const trimmedArg = (arg || '').trim();
          if (!trimmedArg) continue;
          if (isSimpleRangeExpr(trimmedArg)) {
            const rangeCells = expandRangeRefs(trimmedArg);
            if (rangeCells) {
              for (const rc of rangeCells) rawItems.push(getCellValue(rc.ref));
              continue;
            }
          }
          if (/^(?:'[^']+'|[A-Za-z0-9_]+)?!?\$?[A-Z]+\$?[0-9]+$/i.test(trimmedArg)) {
            rawItems.push(getCellValue(trimmedArg));
            continue;
          }
          const val = this.evalExpression(trimmedArg, getCellValue, scope);
          if (Array.isArray(val)) rawItems.push(...flattenAny(val));
          else rawItems.push(val);
        }
        const err = rawItems.find(isExcelError);
        if (err) return err;
        const parts = rawItems
          .filter(v => !ignoreEmptyRaw || (v !== null && v !== undefined && String(v) !== ''))
          .map(v => (v === null || v === undefined ? '' : String(v)));
        return parts.join(String(delim ?? ''));
      }
      case 'LEN':
        return String(ev(0) ?? '').length;
      case 'LOWER':
        return String(ev(0) ?? '').toLowerCase();
      case 'UPPER':
        return String(ev(0) ?? '').toUpperCase();
      case 'TRIM':
        return String(ev(0) ?? '').trim().replace(/\s+/g, ' ');
      case 'LEFT':
        return String(ev(0) ?? '').slice(0, Math.max(0, Math.trunc(toNum(args.length > 1 ? ev(1) : 1))));
      case 'RIGHT': {
        const s = String(ev(0) ?? '');
        const n = Math.max(0, Math.trunc(toNum(args.length > 1 ? ev(1) : 1)));
        return n === 0 ? '' : s.slice(-n);
      }
      case 'MID': {
        const s = String(ev(0) ?? '');
        const start = Math.max(1, Math.trunc(toNum(ev(1))));
        const count = Math.max(0, Math.trunc(toNum(ev(2))));
        return s.slice(start - 1, start - 1 + count);
      }
      case 'FIND': {
        const needle = String(ev(0) ?? '');
        const hay = String(ev(1) ?? '');
        const start = args.length > 2 ? Math.max(1, Math.trunc(toNum(ev(2)))) : 1;
        const idx = hay.indexOf(needle, start - 1);
        return idx === -1 ? '#VALUE!' : idx + 1;
      }
      case 'SEARCH': {
        const needle = String(ev(0) ?? '').toLowerCase();
        const hay = String(ev(1) ?? '').toLowerCase();
        const start = args.length > 2 ? Math.max(1, Math.trunc(toNum(ev(2)))) : 1;
        const idx = hay.indexOf(needle, start - 1);
        return idx === -1 ? '#VALUE!' : idx + 1;
      }
      case 'SUBSTITUTE': {
        const str = String(ev(0) ?? '');
        const oldS = String(ev(1) ?? '');
        const newS = String(ev(2) ?? '');
        if (!oldS) return str;
        if (args.length > 3) {
          const nth = Math.trunc(toNum(ev(3)));
          let count = 0;
          return str.split(oldS).reduce((acc, part, idx) => idx === 0 ? part : (++count === nth ? acc + newS + part : acc + oldS + part), '');
        }
        return str.split(oldS).join(newS);
      }
      case 'REPLACE': {
        const str = String(ev(0) ?? '');
        const start = Math.max(1, Math.trunc(toNum(ev(1)))) - 1;
        const count = Math.max(0, Math.trunc(toNum(ev(2))));
        const rep = String(ev(3) ?? '');
        return str.slice(0, start) + rep + str.slice(start + count);
      }
      case 'PROPER':
        return String(ev(0) ?? '').replace(/\w\S*/g, w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
      case 'REPT':
        return String(ev(0) ?? '').repeat(Math.max(0, Math.trunc(toNum(ev(1)))));
      case 'VALUE': {
        const n = toNumStrict(ev(0));
        return typeof n === 'number' ? n : '#VALUE!';
      }
      case 'TEXT': {
        const val = ev(0);
        const fmt = String(ev(1) ?? '').toLowerCase();
        if (fmt.includes('%')) return `${(toNum(val) * 100).toFixed(fmt.includes('.') ? fmt.split('.')[1].replace(/[^0#]/g, '').length : 0)}%`;
        const d = parseExcelDateInput(val);
        if (d && (fmt.includes('yyyy') || fmt.includes('dd') || fmt.includes('mm'))) {
          const yyyy = String(d.getUTCFullYear());
          const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
          const dd = String(d.getUTCDate()).padStart(2, '0');
          return fmt.replace(/yyyy/g, yyyy).replace(/mm/g, mm).replace(/dd/g, dd);
        }
        const n = toNum(val);
        const dec = fmt.includes('.') ? fmt.split('.')[1].replace(/[^0#]/g, '').length : 0;
        return fmt.includes(',') ? n.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : n.toFixed(dec);
      }
      case 'TODAY': {
        const now = new Date();
        const utc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
        return Math.floor(utc / 86400000) + 25569;
      }
      case 'NOW': {
        const now = new Date();
        const localMs = Date.UTC(
          now.getFullYear(),
          now.getMonth(),
          now.getDate(),
          now.getHours(),
          now.getMinutes(),
          now.getSeconds()
        );
        return localMs / 86400000 + 25569;
      }
      case 'DATE': {
        const y = Math.trunc(toNum(ev(0)));
        const m = Math.trunc(toNum(ev(1))) - 1;
        const d = Math.trunc(toNum(ev(2)));
        const dt = new Date(Date.UTC(y, m, d));
        return Math.floor(dt.getTime() / 86400000) + 25569;
      }
      case 'YEAR': {
        const d = parseExcelDateInput(ev(0));
        return d ? d.getUTCFullYear() : '#VALUE!';
      }
      case 'MONTH': {
        const d = parseExcelDateInput(ev(0));
        return d ? d.getUTCMonth() + 1 : '#VALUE!';
      }
      case 'DAY': {
        const d = parseExcelDateInput(ev(0));
        return d ? d.getUTCDate() : '#VALUE!';
      }
      case 'HOUR': {
        const d = parseExcelDateInput(ev(0));
        return d ? d.getUTCHours() : '#VALUE!';
      }
      case 'MINUTE': {
        const d = parseExcelDateInput(ev(0));
        return d ? d.getUTCMinutes() : '#VALUE!';
      }
      case 'SECOND': {
        const d = parseExcelDateInput(ev(0));
        return d ? d.getUTCSeconds() : '#VALUE!';
      }
      case 'ROW': {
        const m = (args[0] || '').trim().match(/([0-9]+)/);
        return m ? parseInt(m[1], 10) : 1;
      }
      case 'COLUMN': {
        const m = (args[0] || '').trim().replace(/\$/g, '').match(/^([A-Z]+)/i);
        if (!m) return 1;
        let col = 0;
        for (let k = 0; k < m[1].length; k++) col = col * 26 + (m[1].toUpperCase().charCodeAt(k) - 64);
        return col;
      }
      case 'COUNTIF': {
        const cells = expandRangeRefs(args[0] || '');
        const crit = ev(1);
        if (!cells) return 0;
        return cells.filter(c => matchCriteria(getCellValue(c.ref), crit)).length;
      }
      case 'COUNTIFS': {
        if (args.length < 2 || args.length % 2 !== 0) return '#VALUE!';
        const base = expandRangeRefs(args[0] || '');
        if (!base) return '#VALUE!';
        const pairs: Array<{ cells: { row: number; col: number; ref: string }[]; crit: any }> = [];
        for (let p = 0; p + 1 < args.length; p += 2) {
          const rCells = expandRangeRefs(args[p] || '');
          if (!rCells || rCells.length !== base.length) return '#VALUE!';
          const crit = ev(p + 1);
          if (isExcelError(crit)) return crit;
          pairs.push({ cells: rCells, crit });
        }
        let matched = 0;
        for (let i = 0; i < base.length; i++) {
          let ok = true;
          for (const pair of pairs) {
            if (!matchCriteria(getCellValue(pair.cells[i].ref), pair.crit)) { ok = false; break; }
          }
          if (ok) matched++;
        }
        return matched;
      }
      case 'SUMIF': {
        const rangeCells = expandRangeRefs(args[0] || '');
        const crit = ev(1);
        if (!rangeCells) return 0;
        let sumCells = rangeCells;
        if (args[2]) {
          const rawSumArg = args[2].trim();
          const parsedSum = expandRangeRefs(rawSumArg);
          if (parsedSum) sumCells = parsedSum;
          else {
            const bang = rawSumArg.indexOf('!');
            const pref = bang !== -1 ? rawSumArg.slice(0, bang + 1) : '';
            const single = parseCellRef((bang !== -1 ? rawSumArg.slice(bang + 1) : rawSumArg).replace(/\$/g, ''));
            if (single && rangeCells.length > 0) {
              const r0 = rangeCells[0].row, c0 = rangeCells[0].col;
              sumCells = rangeCells.map(rc => ({ row: single.row + (rc.row - r0), col: single.col + (rc.col - c0), ref: `${pref}${getColName(single.col + (rc.col - c0))}${single.row + (rc.row - r0)}` }));
            }
          }
        }
        let sum = 0;
        for (let i = 0; i < rangeCells.length; i++) {
          if (matchCriteria(getCellValue(rangeCells[i].ref), crit)) {
            const targetRef = sumCells[i]?.ref;
            if (targetRef) sum += toNum(getCellValue(targetRef));
          }
        }
        return sum;
      }
      case 'SUMIFS': {
        if (args.length < 3 || args.length % 2 === 0) return '#VALUE!';
        const sumCells = expandRangeRefs(args[0] || '');
        if (!sumCells) return '#VALUE!';
        const pairs: Array<{ cells: { row: number; col: number; ref: string }[]; crit: any }> = [];
        for (let p = 1; p + 1 < args.length; p += 2) {
          const rCells = expandRangeRefs(args[p] || '');
          if (!rCells || rCells.length !== sumCells.length) return '#VALUE!';
          const crit = ev(p + 1);
          if (isExcelError(crit)) return crit;
          pairs.push({ cells: rCells, crit });
        }
        let sum = 0;
        for (let i = 0; i < sumCells.length; i++) {
          let ok = true;
          for (const pair of pairs) {
            if (!matchCriteria(getCellValue(pair.cells[i].ref), pair.crit)) { ok = false; break; }
          }
          if (ok) {
            const val = getCellValue(sumCells[i].ref);
            if (isExcelError(val)) return val;
            sum += toNum(val);
          }
        }
        return sum;
      }
      case 'AVERAGEIF': {
        const rangeCells = expandRangeRefs(args[0] || '');
        const crit = ev(1);
        const avgCells = args[2] ? (expandRangeRefs(args[2]) || rangeCells) : rangeCells;
        if (!rangeCells || !avgCells) return '#DIV/0!';
        let sum = 0, cnt = 0;
        for (let i = 0; i < rangeCells.length; i++) {
          if (matchCriteria(getCellValue(rangeCells[i].ref), crit) && avgCells[i]) {
            const v = getCellValue(avgCells[i].ref);
            if (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v)))) {
              sum += Number(v); cnt++;
            }
          }
        }
        return cnt ? sum / cnt : '#DIV/0!';
      }
      case 'AVERAGEIFS': {
        if (args.length < 3 || args.length % 2 === 0) return '#VALUE!';
        const avgCells = expandRangeRefs(args[0] || '');
        if (!avgCells) return '#VALUE!';
        const pairs: Array<{ cells: { row: number; col: number; ref: string }[]; crit: any }> = [];
        for (let p = 1; p + 1 < args.length; p += 2) {
          const rCells = expandRangeRefs(args[p] || '');
          if (!rCells || rCells.length !== avgCells.length) return '#VALUE!';
          const crit = ev(p + 1);
          if (isExcelError(crit)) return crit;
          pairs.push({ cells: rCells, crit });
        }
        let sum = 0, cnt = 0;
        for (let i = 0; i < avgCells.length; i++) {
          let ok = true;
          for (const pair of pairs) {
            if (!matchCriteria(getCellValue(pair.cells[i].ref), pair.crit)) { ok = false; break; }
          }
          if (ok) {
            const v = getCellValue(avgCells[i].ref);
            if (isExcelError(v)) return v;
            if (typeof v === 'number' && !isNaN(v)) {
              sum += v; cnt++;
            } else if (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v))) {
              sum += Number(v); cnt++;
            }
          }
        }
        return cnt ? sum / cnt : '#DIV/0!';
      }
      case 'VLOOKUP': {
        const lookup = ev(0);
        const rangeCells = expandRangeRefs(args[1] || '');
        const colIdx = Math.max(1, Math.trunc(toNum(ev(2))));
        const approx = args.length > 3 ? Boolean(ev(3)) : true;
        if (!rangeCells || rangeCells.length === 0) return '#N/A';
        const rowsMap = new Map<number, { col: number; ref: string }[]>();
        for (const rc of rangeCells) {
          if (!rowsMap.has(rc.row)) rowsMap.set(rc.row, []);
          rowsMap.get(rc.row)!.push({ col: rc.col, ref: rc.ref });
        }
        const sortedRows = Array.from(rowsMap.entries()).sort((a, b) => a[0] - b[0]).map(e => e[1].sort((a, b) => a.col - b.col));
        let lastMatch: { col: number; ref: string }[] | null = null;
        for (const rowCols of sortedRows) {
          const firstVal = getCellValue(rowCols[0].ref);
          if (String(firstVal ?? '').toLowerCase() === String(lookup ?? '').toLowerCase()) {
            const target = rowCols[colIdx - 1];
            return target ? (getCellValue(target.ref) ?? '') : '#REF!';
          }
          if (approx && typeof lookup === 'number' && typeof firstVal === 'number' && firstVal <= lookup) {
            lastMatch = rowCols;
          }
        }
        if (approx && lastMatch) {
          const target = lastMatch[colIdx - 1];
          return target ? (getCellValue(target.ref) ?? '') : '#REF!';
        }
        return '#N/A';
      }
      case 'HLOOKUP': {
        const lookup = ev(0);
        const rangeCells = expandRangeRefs(args[1] || '');
        const rowIdx = Math.max(1, Math.trunc(toNum(ev(2))));
        if (!rangeCells || rangeCells.length === 0) return '#N/A';
        const colsMap = new Map<number, { row: number; ref: string }[]>();
        for (const rc of rangeCells) {
          if (!colsMap.has(rc.col)) colsMap.set(rc.col, []);
          colsMap.get(rc.col)!.push({ row: rc.row, ref: rc.ref });
        }
        for (const colRows of colsMap.values()) {
          colRows.sort((a, b) => a.row - b.row);
          const firstVal = getCellValue(colRows[0].ref);
          if (String(firstVal ?? '').toLowerCase() === String(lookup ?? '').toLowerCase()) {
            const target = colRows[rowIdx - 1];
            return target ? (getCellValue(target.ref) ?? '') : '#REF!';
          }
        }
        return '#N/A';
      }
      case 'MATCH': {
        const lookup = ev(0);
        const rangeCells = expandRangeRefs(args[1] || '');
        const matchType = args.length > 2 ? Math.trunc(toNum(ev(2))) : 1;
        if (!rangeCells || rangeCells.length === 0) return '#N/A';

        const cmpVals = (a: any, b: any): number => {
          const na = Number(a);
          const nb = Number(b);
          if (a !== '' && a !== null && b !== '' && b !== null && !isNaN(na) && !isNaN(nb)) {
            return na - nb;
          }
          return String(a ?? '').toLowerCase().localeCompare(String(b ?? '').toLowerCase());
        };

        if (matchType === 0) {
          for (let i = 0; i < rangeCells.length; i++) {
            const v = getCellValue(rangeCells[i].ref);
            if (typeof lookup === 'string' && (lookup.includes('*') || lookup.includes('?'))) {
              if (matchCriteria(v, lookup)) return i + 1;
            } else if (cmpVals(v, lookup) === 0) {
              return i + 1;
            }
          }
          return '#N/A';
        }

        if (matchType > 0) {
          let best = -1;
          for (let i = 0; i < rangeCells.length; i++) {
            const v = getCellValue(rangeCells[i].ref);
            if (v === '' || v === null || v === undefined) continue;
            if (cmpVals(v, lookup) <= 0) best = i + 1;
            else break;
          }
          return best > 0 ? best : '#N/A';
        }

        let bestDesc = -1;
        for (let i = 0; i < rangeCells.length; i++) {
          const v = getCellValue(rangeCells[i].ref);
          if (v === '' || v === null || v === undefined) continue;
          if (cmpVals(v, lookup) >= 0) bestDesc = i + 1;
          else break;
        }
        return bestDesc > 0 ? bestDesc : '#N/A';
      }
      case 'INDEX': {
        const mat = this.evalToMatrix(args[0] || '', getCellValue, scope);
        if (!mat || mat.length === 0) return '#REF!';
        const rNum = Math.max(1, Math.trunc(toNum(ev(1))));
        const cNum = args.length > 2 ? Math.max(1, Math.trunc(toNum(ev(2)))) : 1;
        // Support 1D horizontal/vertical indexing nicely when cNum omitted
        if (args.length <= 2 && mat.length === 1 && mat[0].length > 1) {
          const val = mat[0][rNum - 1];
          return val !== undefined ? (val ?? '') : '#REF!';
        }
        const rowArr = mat[rNum - 1];
        if (!rowArr || cNum - 1 < 0 || cNum - 1 >= rowArr.length) return '#REF!';
        return rowArr[cNum - 1] ?? '';
      }
      case 'ROWS': {
        const mat = this.evalToMatrix(args[0] || '', getCellValue, scope);
        return mat ? mat.length : '#VALUE!';
      }
      case 'COLUMNS': {
        const mat = this.evalToMatrix(args[0] || '', getCellValue, scope);
        return mat && mat.length > 0 ? mat[0].length : '#VALUE!';
      }
      case 'XLOOKUP': {
        if (args.length < 3) return '#VALUE!';
        const lookup = ev(0);
        if (isExcelError(lookup)) return lookup;
        const lookupMat = this.evalToMatrix(args[1] || '', getCellValue, scope);
        const returnMat = this.evalToMatrix(args[2] || '', getCellValue, scope);
        const ifNotFound = args.length > 3 && args[3].trim() !== '' ? undefined : '#N/A';
        const getNotFound = () => (args.length > 3 && args[3].trim() !== '' ? ev(3) : '#N/A');
        let matchMode = 0;
        if (args.length > 4 && args[4].trim() !== '') {
          const mmRaw = ev(4);
          if (isExcelError(mmRaw)) return mmRaw;
          const mmNum = toNumStrict(mmRaw);
          if (typeof mmNum === 'string') return mmNum;
          matchMode = Math.trunc(mmNum);
          if (matchMode !== -1 && matchMode !== 0 && matchMode !== 1 && matchMode !== 2) return '#VALUE!';
        }
        let searchMode = 1;
        if (args.length > 5 && args[5].trim() !== '') {
          const smRaw = ev(5);
          if (isExcelError(smRaw)) return smRaw;
          const smNum = toNumStrict(smRaw);
          if (typeof smNum === 'string') return smNum;
          searchMode = Math.trunc(smNum);
          if (searchMode !== 1 && searchMode !== -1 && searchMode !== 2 && searchMode !== -2) return '#VALUE!';
        }
        if (!lookupMat || !returnMat || lookupMat.length === 0 || returnMat.length === 0) {
          return ifNotFound !== undefined ? ifNotFound : getNotFound();
        }
        const isHorizontal = lookupMat.length === 1 && lookupMat[0].length > 1;
        const lookupVals = isHorizontal ? lookupMat[0] : lookupMat.map(r => r[0]);
        const returnCount = isHorizontal ? (returnMat[0]?.length || 0) : returnMat.length;
        if (lookupVals.length === 0 || lookupVals.length !== returnCount) return '#VALUE!';
        const getRetItem = (idx: number) => {
          if (isHorizontal) {
            return returnMat.length === 1 ? (returnMat[0][idx] ?? '') : returnMat.map(r => [r[idx] ?? '']);
          }
          return returnMat[idx].length === 1 ? (returnMat[idx][0] ?? '') : [returnMat[idx]];
        };
        const indices: number[] = [];
        if (searchMode === -1 || searchMode === -2) {
          for (let i = lookupVals.length - 1; i >= 0; i--) indices.push(i);
        } else {
          for (let i = 0; i < lookupVals.length; i++) indices.push(i);
        }
        // Exact match or literal wildcard match first
        for (const i of indices) {
          const v = lookupVals[i];
          if (matchMode === 2) {
            if (matchWildcardLiteral(v, lookup)) return getRetItem(i);
          } else if (compareScalarEq(v, lookup)) {
            return getRetItem(i);
          }
        }
        const lookupType = getXlookupType(lookup);
        if (matchMode === -1 && (lookupType === 'num' || lookupType === 'bool' || lookupType === 'text')) {
          // Exact or next smaller (same type only; honor searchMode for duplicate best matches)
          let bestIdx = -1;
          for (const i of indices) {
            const v = lookupVals[i];
            if (getXlookupType(v) !== lookupType) continue;
            if (compareScalarOrd(v, lookup) < 0) {
              if (bestIdx === -1 || compareScalarOrd(v, lookupVals[bestIdx]) > 0) bestIdx = i;
            }
          }
          if (bestIdx !== -1) return getRetItem(bestIdx);
        } else if (matchMode === 1 && (lookupType === 'num' || lookupType === 'bool' || lookupType === 'text')) {
          // Exact or next larger (same type only; honor searchMode for duplicate best matches)
          let bestIdx = -1;
          for (const i of indices) {
            const v = lookupVals[i];
            if (getXlookupType(v) !== lookupType) continue;
            if (compareScalarOrd(v, lookup) > 0) {
              if (bestIdx === -1 || compareScalarOrd(v, lookupVals[bestIdx]) < 0) bestIdx = i;
            }
          }
          if (bestIdx !== -1) return getRetItem(bestIdx);
        }
        return getNotFound();
      }
      case 'FILTER': {
        if (args.length < 2) return '#VALUE!';
        const mat = this.evalToMatrix(args[0] || '', getCellValue, scope);
        if (!mat || mat.length === 0) return args.length > 2 ? ev(2) : '#CALC!';
        const inc = this.evalFilterInclude(args[1] || '', getCellValue, scope);
        if (typeof inc === 'string') return inc;
        if (inc.length === mat.length) {
          const rows: any[][] = [];
          for (let idx = 0; idx < mat.length; idx++) {
            const b = toBoolValue(inc[idx]);
            if (typeof b === 'string') return b;
            if (b === true) rows.push(mat[idx]);
          }
          if (rows.length === 0) return args.length > 2 ? ev(2) : '#CALC!';
          return rows;
        }
        if (mat.length === 1 && inc.length === mat[0].length) {
          const cols: any[] = [];
          for (let idx = 0; idx < mat[0].length; idx++) {
            const b = toBoolValue(inc[idx]);
            if (typeof b === 'string') return b;
            if (b === true) cols.push(mat[0][idx]);
          }
          if (cols.length === 0) return args.length > 2 ? ev(2) : '#CALC!';
          return [cols];
        }
        return '#VALUE!';
      }
      case 'UNIQUE': {
        if (args.length < 1) return '#VALUE!';
        const mat = this.evalToMatrix(args[0] || '', getCellValue, scope);
        if (!mat || mat.length === 0) return '#CALC!';
        let byCol = false;
        if (args.length > 1 && args[1].trim() !== '') {
          const bc = toBoolValue(ev(1));
          if (typeof bc === 'string') return bc;
          byCol = bc;
        }
        let exactlyOnce = false;
        if (args.length > 2 && args[2].trim() !== '') {
          const eo = toBoolValue(ev(2));
          if (typeof eo === 'string') return eo;
          exactlyOnce = eo;
        }
        if (byCol) {
          const colCount = mat[0]?.length || 0;
          const counts = new Map<string, number>();
          const keys: string[] = [];
          for (let c = 0; c < colCount; c++) {
            const colVals = mat.map(r => r[c]);
            const key = JSON.stringify(colVals.map(v => (typeof v === 'string' ? v.toLowerCase() : (v ?? ''))));
            keys.push(key);
            counts.set(key, (counts.get(key) || 0) + 1);
          }
          const seen = new Set<string>();
          const keptCols: number[] = [];
          for (let c = 0; c < colCount; c++) {
            const k = keys[c];
            if (seen.has(k)) continue;
            if (exactlyOnce && (counts.get(k) || 0) !== 1) continue;
            seen.add(k);
            keptCols.push(c);
          }
          if (keptCols.length === 0) return '#CALC!';
          return mat.map(r => keptCols.map(c => r[c]));
        }
        const counts = new Map<string, number>();
        const rowKeys = mat.map(r => {
          const k = JSON.stringify(r.map(v => (typeof v === 'string' ? v.toLowerCase() : (v ?? ''))));
          counts.set(k, (counts.get(k) || 0) + 1);
          return k;
        });
        const seen = new Set<string>();
        const outRows: any[][] = [];
        for (let i = 0; i < mat.length; i++) {
          const k = rowKeys[i];
          if (seen.has(k)) continue;
          if (exactlyOnce && (counts.get(k) || 0) !== 1) continue;
          seen.add(k);
          outRows.push(mat[i]);
        }
        return outRows.length > 0 ? outRows : '#CALC!';
      }
      case 'SORT': {
        if (args.length < 1) return '#VALUE!';
        const mat = this.evalToMatrix(args[0] || '', getCellValue, scope);
        if (!mat || mat.length === 0) return '#CALC!';
        let sortIndex = 1;
        if (args.length > 1 && args[1].trim() !== '') {
          const siRaw = ev(1);
          if (isExcelError(siRaw)) return siRaw;
          const siNum = toNumStrict(siRaw);
          if (typeof siNum === 'string') return siNum;
          sortIndex = Math.trunc(siNum);
        }
        let sortOrder = 1;
        if (args.length > 2 && args[2].trim() !== '') {
          const soRaw = ev(2);
          if (isExcelError(soRaw)) return soRaw;
          const soNum = toNumStrict(soRaw);
          if (typeof soNum === 'string') return soNum;
          sortOrder = Math.trunc(soNum);
          if (sortOrder !== 1 && sortOrder !== -1) return '#VALUE!';
        }
        let byCol = false;
        if (args.length > 3 && args[3].trim() !== '') {
          const bcRaw = toBoolValue(ev(3));
          if (typeof bcRaw === 'string') return bcRaw;
          byCol = bcRaw;
        }
        const dir = sortOrder;
        if (byCol) {
          const colCount = mat[0]?.length || 0;
          if (sortIndex < 1 || sortIndex > mat.length) return '#VALUE!';
          const colIndices = Array.from({ length: colCount }, (_, i) => i);
          colIndices.sort((a, b) => compareSortVals(mat[sortIndex - 1][a], mat[sortIndex - 1][b], dir));
          return mat.map(r => colIndices.map(ci => r[ci]));
        }
        const colCount = mat[0]?.length || 0;
        if (sortIndex < 1 || sortIndex > colCount) return '#VALUE!';
        const sorted = [...mat].sort((a, b) => compareSortVals(a[sortIndex - 1], b[sortIndex - 1], dir));
        return sorted;
      }
      default:
        return '#NAME?';
    }
  }

  private evalExpression(raw: string, getCellValue: (ref: string) => any, scope: Map<string, any> = new Map()): any {
    const tokens = this.tokenize(raw.trim());
    let pos = 0;

    const peek = () => tokens[pos];
    const next = () => tokens[pos++];

    const parseComparison = (): any => {
      let left = parseConcat();
      while (peek() && peek()!.type === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(peek()!.val)) {
        const op = next()!.val;
        const right = parseConcat();
        left = evalScalarComparison(left, op, right);
      }
      return left;
    };

    const parseConcat = (): any => {
      let left = parseAddSub();
      while (peek() && peek()!.type === 'op' && peek()!.val === '&') {
        next();
        const right = parseAddSub();
        if (isExcelError(left)) return left;
        if (isExcelError(right)) return right;
        left = String(left ?? '') + String(right ?? '');
      }
      return left;
    };

    const parseAddSub = (): any => {
      let left = parseMulDiv();
      while (peek() && peek()!.type === 'op' && (peek()!.val === '+' || peek()!.val === '-')) {
        const op = next()!.val;
        const right = parseMulDiv();
        if (isExcelError(left)) return left;
        if (isExcelError(right)) return right;
        const lNum = toNumStrict(left);
        const rNum = toNumStrict(right);
        if (typeof lNum === 'string') return lNum;
        if (typeof rNum === 'string') return rNum;
        left = op === '+' ? lNum + rNum : lNum - rNum;
      }
      return left;
    };

    const parseMulDiv = (): any => {
      let left = parsePower();
      while (peek() && peek()!.type === 'op' && (peek()!.val === '*' || peek()!.val === '/')) {
        const op = next()!.val;
        const right = parsePower();
        if (isExcelError(left)) return left;
        if (isExcelError(right)) return right;
        const lNum = toNumStrict(left);
        const rNum = toNumStrict(right);
        if (typeof lNum === 'string') return lNum;
        if (typeof rNum === 'string') return rNum;
        if (op === '*') left = lNum * rNum;
        else left = rNum === 0 ? '#DIV/0!' : lNum / rNum;
      }
      return left;
    };

    const parsePower = (): any => {
      let left = parseUnary();
      while (peek() && peek()!.type === 'op' && peek()!.val === '^') {
        next();
        const right = parseUnary();
        if (isExcelError(left)) return left;
        if (isExcelError(right)) return right;
        const lNum = toNumStrict(left);
        const rNum = toNumStrict(right);
        if (typeof lNum === 'string') return lNum;
        if (typeof rNum === 'string') return rNum;
        left = Math.pow(lNum, rNum);
      }
      return left;
    };

    const parseUnary = (): any => {
      if (peek() && peek()!.type === 'op' && (peek()!.val === '-' || peek()!.val === '+')) {
        const op = next()!.val;
        const v = parseUnary();
        if (isExcelError(v)) return v;
        const n = toNumStrict(v);
        if (typeof n === 'string') return n;
        return op === '-' ? -n : n;
      }
      return parsePrimary();
    };

    const parsePrimary = (): any => {
      const tok = peek();
      if (!tok) return 0;
      let val: any;
      if (tok.type === 'num') { next(); val = Number(tok.val); }
      else if (tok.type === 'str') { next(); val = tok.val; }
      else if (tok.type === 'bool') { next(); val = tok.val === 'TRUE'; }
      else if (tok.type === 'func') {
        next();
        const args = splitTopLevelArgs(tok.args || '');
        val = this.evalFunction(tok.val.toUpperCase(), args, getCellValue, scope);
      } else if (tok.type === 'ref') {
        next();
        const v = getCellValue(tok.val);
        val = (v === null || v === undefined) ? 0 : v;
      } else if (tok.type === 'ident') {
        next();
        if (scope.has(tok.val)) {
          val = scope.get(tok.val);
        } else {
          return '#NAME?';
        }
      } else if (tok.type === 'paren') {
        next();
        val = this.evalExpression(tok.val, getCellValue, scope);
      } else {
        next();
        return '#NAME?';
      }
      while (peek() && peek()!.type === 'op' && peek()!.val === '%') {
        next();
        if (isExcelError(val)) return val;
        const n = toNumStrict(val);
        if (typeof n === 'string') return n;
        val = n / 100;
      }
      return val;
    };

    const res = parseComparison();
    if (pos < tokens.length) return '#VALUE!';
    return res;
  }

  private tokenize(expr: string): Array<{ type: string; val: string; args?: string }> {
    const out: Array<{ type: string; val: string; args?: string }> = [];
    let i = 0;
    while (i < expr.length) {
      const ch = expr[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (ch === '"') {
        let j = i + 1;
        let str = '';
        while (j < expr.length) {
          if (expr[j] === '"') {
            if (expr[j + 1] === '"') { str += '"'; j += 2; continue; }
            break;
          }
          str += expr[j];
          j++;
        }
        out.push({ type: 'str', val: str });
        i = j + 1;
        continue;
      }
      if (ch === "'") {
        // Quoted sheet reference: 'John''s Sheet'!A1
        let j = i + 1;
        while (j < expr.length) {
          if (expr[j] === "'") {
            if (expr[j + 1] === "'") {
              j += 2;
              continue;
            }
            break;
          }
          j++;
        }
        if (j < expr.length && expr[j + 1] === '!') {
          let k = j + 2;
          while (k < expr.length && /[A-Za-z0-9_$]/.test(expr[k])) k++;
          const fullRef = expr.slice(i, k);
          out.push({ type: 'ref', val: fullRef });
          i = k;
          continue;
        }
      }
      if (ch === '(') {
        let depth = 1;
        let j = i + 1;
        let inQ = false;
        while (j < expr.length && depth > 0) {
          if (expr[j] === '"') inQ = !inQ;
          else if (!inQ) {
            if (expr[j] === '(') depth++;
            else if (expr[j] === ')') depth--;
          }
          j++;
        }
        out.push({ type: 'paren', val: expr.slice(i + 1, j - 1) });
        i = j;
        continue;
      }
      const two = expr.slice(i, i + 2);
      if (two === '<=' || two === '>=' || two === '<>') {
        out.push({ type: 'op', val: two });
        i += 2;
        continue;
      }
      if ('+-*/^=<>&%'.includes(ch)) {
        out.push({ type: 'op', val: ch });
        i++;
        continue;
      }
      if (/[0-9.]/.test(ch)) {
        let j = i;
        while (j < expr.length && /[0-9.]/.test(expr[j])) j++;
        if (j < expr.length && (expr[j] === 'e' || expr[j] === 'E')) {
          let k = j + 1;
          if (k < expr.length && (expr[k] === '+' || expr[k] === '-')) k++;
          if (k < expr.length && /[0-9]/.test(expr[k])) {
            while (k < expr.length && /[0-9]/.test(expr[k])) k++;
            j = k;
          }
        }
        out.push({ type: 'num', val: expr.slice(i, j) });
        i = j;
        continue;
      }
      if (/[A-Za-z_$]/.test(ch)) {
        let j = i;
        while (j < expr.length && /[A-Za-z0-9_.$]/.test(expr[j])) j++;
        if (expr[j] === '!') {
          let k = j + 1;
          while (k < expr.length && /[A-Za-z0-9_$]/.test(expr[k])) k++;
          out.push({ type: 'ref', val: expr.slice(i, k) });
          i = k;
          continue;
        }
        const word = expr.slice(i, j).replace(/\$/g, '');
        if (expr[j] === '(') {
          let depth = 1;
          let k = j + 1;
          let inQ = false;
          while (k < expr.length && depth > 0) {
            if (expr[k] === '"') inQ = !inQ;
            else if (!inQ) {
              if (expr[k] === '(') depth++;
              else if (expr[k] === ')') depth--;
            }
            k++;
          }
          out.push({ type: 'func', val: word, args: expr.slice(j + 1, k - 1) });
          i = k;
          continue;
        }
        const upper = word.toUpperCase();
        if (upper === 'TRUE' || upper === 'FALSE') {
          out.push({ type: 'bool', val: upper });
        } else if (/^[A-Z]+[0-9]+$/.test(upper)) {
          out.push({ type: 'ref', val: upper });
        } else {
          out.push({ type: 'ident', val: upper });
        }
        i = j;
        continue;
      }
      out.push({ type: 'unknown', val: ch });
      i++;
    }
    return out;
  }
}
