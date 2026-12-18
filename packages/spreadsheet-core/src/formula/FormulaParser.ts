import { parseCellRef, getColName } from '../utils/cellUtils';

function splitTopLevelArgs(input: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let inQuotes = false;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '"') {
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
  return typeof v === 'string' && /^#(DIV\/0!|VALUE!|NAME\?|REF!|N\/A|NUM!|NULL!|ERROR!)$/.test(v);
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
  const critStr = String(criteriaRaw ?? '').trim();
  const opMatch = critStr.match(/^(>=|<=|<>|>|<|=)(.*)$/);
  if (opMatch) {
    const [, op, rhs] = opMatch;
    const rhsTrim = rhs.trim();
    const rhsNum = Number(rhsTrim);
    const lhsNum = Number(val);
    const cmpNum = !isNaN(rhsNum) && rhsTrim !== '' && val !== '' && val !== null && !isNaN(lhsNum);
    const a: any = cmpNum ? lhsNum : String(val ?? '').toLowerCase();
    const b: any = cmpNum ? rhsNum : rhsTrim.toLowerCase();
    if (op === '>') return a > b;
    if (op === '<') return a < b;
    if (op === '>=') return a >= b;
    if (op === '<=') return a <= b;
    if (op === '<>') return a !== b;
    return a === b;
  }
  if (critStr.includes('*') || critStr.includes('?')) {
    const escaped = critStr.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
    return new RegExp(`^${escaped}$`, 'i').test(String(val ?? ''));
  }
  const nCrit = Number(critStr);
  if (!isNaN(nCrit) && critStr !== '' && val !== '' && val !== null && !isNaN(Number(val))) {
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
      return this.evalExpression(expr, getCellValue);
    } catch {
      return '#VALUE!';
    }
  }

  private collectArgRawValues(args: string[], getCellValue: (ref: string) => any): any[] {
    const out: any[] = [];
    for (const arg of args) {
      if (!arg) continue;
      if (!arg.includes('(') && arg.includes(':')) {
        const rangeCells = expandRangeRefs(arg);
        if (rangeCells) {
          for (const rc of rangeCells) out.push(getCellValue(rc.ref));
          continue;
        }
      }
      out.push(this.evalExpression(arg, getCellValue));
    }
    return out;
  }

  private collectNumericValues(args: string[], getCellValue: (ref: string) => any): number[] {
    const nums: number[] = [];
    for (const v of this.collectArgRawValues(args, getCellValue)) {
      if (typeof v === 'number' && !isNaN(v)) nums.push(v);
      else if (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v))) nums.push(Number(v));
    }
    return nums;
  }

  private evalFunction(nameUpper: string, args: string[], getCellValue: (ref: string) => any): any {
    const ev = (i: number) => (i < args.length ? this.evalExpression(args[i], getCellValue) : undefined);

    switch (nameUpper) {
      case 'SUM': {
        const raw = this.collectArgRawValues(args, getCellValue);
        const err = raw.find(isExcelError);
        if (err) return err;
        return this.collectNumericValues(args, getCellValue).reduce((a, b) => a + b, 0);
      }
      case 'AVERAGE': {
        const raw = this.collectArgRawValues(args, getCellValue);
        const err = raw.find(isExcelError);
        if (err) return err;
        const vals = this.collectNumericValues(args, getCellValue);
        return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : '#DIV/0!';
      }
      case 'COUNT':
        return this.collectNumericValues(args, getCellValue).length;
      case 'COUNTA':
        return this.collectArgRawValues(args, getCellValue).filter(v => v !== null && v !== undefined && v !== '').length;
      case 'COUNTBLANK':
        return this.collectArgRawValues(args, getCellValue).filter(v => v === null || v === undefined || v === '').length;
      case 'MAX': {
        const raw = this.collectArgRawValues(args, getCellValue);
        const err = raw.find(isExcelError);
        if (err) return err;
        const vals = this.collectNumericValues(args, getCellValue);
        return vals.length ? Math.max(...vals) : 0;
      }
      case 'MIN': {
        const raw = this.collectArgRawValues(args, getCellValue);
        const err = raw.find(isExcelError);
        if (err) return err;
        const vals = this.collectNumericValues(args, getCellValue);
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
        for (let i = 0; i + 1 < args.length; i += 2) {
          if (Boolean(ev(i))) return ev(i + 1);
        }
        return '#N/A';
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
        return this.collectArgRawValues(args, getCellValue).every(Boolean);
      case 'OR':
        return this.collectArgRawValues(args, getCellValue).some(Boolean);
      case 'NOT':
        return !Boolean(ev(0));
      case 'ISBLANK': {
        const raw = args[0]?.trim() || '';
        const v = (raw && !raw.includes('(') && !raw.includes(':')) ? getCellValue(raw) : ev(0);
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
      case 'CONCATENATE':
        return this.collectArgRawValues(args, getCellValue).map(v => (v == null ? '' : String(v))).join('');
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
        if (args.length < 2) return 0;
        const base = expandRangeRefs(args[0] || '');
        if (!base) return 0;
        let matched = 0;
        for (let i = 0; i < base.length; i++) {
          let ok = true;
          for (let p = 0; p + 1 < args.length; p += 2) {
            const rCells = expandRangeRefs(args[p] || '');
            const crit = ev(p + 1);
            if (!rCells || !rCells[i] || !matchCriteria(getCellValue(rCells[i].ref), crit)) { ok = false; break; }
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
        if (args.length < 3) return 0;
        const sumCells = expandRangeRefs(args[0] || '');
        if (!sumCells) return 0;
        let sum = 0;
        for (let i = 0; i < sumCells.length; i++) {
          let ok = true;
          for (let p = 1; p + 1 < args.length; p += 2) {
            const rCells = expandRangeRefs(args[p] || '');
            const crit = ev(p + 1);
            if (!rCells || !rCells[i] || !matchCriteria(getCellValue(rCells[i].ref), crit)) { ok = false; break; }
          }
          if (ok) sum += toNum(getCellValue(sumCells[i].ref));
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
        if (args.length < 3) return '#DIV/0!';
        const avgCells = expandRangeRefs(args[0] || '');
        if (!avgCells) return '#DIV/0!';
        let sum = 0, cnt = 0;
        for (let i = 0; i < avgCells.length; i++) {
          let ok = true;
          for (let p = 1; p + 1 < args.length; p += 2) {
            const rCells = expandRangeRefs(args[p] || '');
            const crit = ev(p + 1);
            if (!rCells || !rCells[i] || !matchCriteria(getCellValue(rCells[i].ref), crit)) { ok = false; break; }
          }
          if (ok) {
            const v = getCellValue(avgCells[i].ref);
            if (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v)))) {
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
        const rangeCells = expandRangeRefs(args[0] || '');
        if (!rangeCells || rangeCells.length === 0) return '#REF!';
        const rNum = Math.max(1, Math.trunc(toNum(ev(1))));
        const cNum = args.length > 2 ? Math.max(1, Math.trunc(toNum(ev(2)))) : 1;
        const minR = Math.min(...rangeCells.map(c => c.row));
        const minC = Math.min(...rangeCells.map(c => c.col));
        const found = rangeCells.find(c => c.row === minR + rNum - 1 && c.col === minC + cNum - 1);
        return found ? (getCellValue(found.ref) ?? '') : '#REF!';
      }
      case 'XLOOKUP': {
        const lookup = ev(0);
        const lookupArr = expandRangeRefs(args[1] || '');
        const returnArr = expandRangeRefs(args[2] || '');
        if (!lookupArr || !returnArr) return args.length > 3 ? ev(3) : '#N/A';
        for (let i = 0; i < lookupArr.length; i++) {
          const v = getCellValue(lookupArr[i].ref);
          if (String(v ?? '').toLowerCase() === String(lookup ?? '').toLowerCase()) {
            return returnArr[i] ? (getCellValue(returnArr[i].ref) ?? '') : '#N/A';
          }
        }
        return args.length > 3 ? ev(3) : '#N/A';
      }
      default:
        return '#NAME?';
    }
  }

  private evalExpression(raw: string, getCellValue: (ref: string) => any): any {
    const tokens = this.tokenize(raw.trim());
    let pos = 0;

    const peek = () => tokens[pos];
    const next = () => tokens[pos++];

    const parseComparison = (): any => {
      let left = parseConcat();
      while (peek() && peek()!.type === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(peek()!.val)) {
        const op = next()!.val;
        const right = parseConcat();
        if (isExcelError(left)) return left;
        if (isExcelError(right)) return right;
        const lNum = typeof left === 'number' ? left : Number(left);
        const rNum = typeof right === 'number' ? right : Number(right);
        const bothNum = left !== '' && right !== '' && !isNaN(lNum) && !isNaN(rNum);
        const a: any = bothNum ? lNum : String(left ?? '').toLowerCase();
        const b: any = bothNum ? rNum : String(right ?? '').toLowerCase();
        if (op === '=') left = a === b;
        else if (op === '<>') left = a !== b;
        else if (op === '<') left = a < b;
        else if (op === '>') left = a > b;
        else if (op === '<=') left = a <= b;
        else if (op === '>=') left = a >= b;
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
        val = this.evalFunction(tok.val.toUpperCase(), args, getCellValue);
      } else if (tok.type === 'ref') {
        next();
        const v = getCellValue(tok.val);
        val = (v === null || v === undefined) ? 0 : v;
      } else if (tok.type === 'paren') {
        next();
        val = this.evalExpression(tok.val, getCellValue);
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
        while (j < expr.length && /[A-Za-z0-9_$]/.test(expr[j])) j++;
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
