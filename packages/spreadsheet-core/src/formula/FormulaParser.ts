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

function expandRangeRefs(rangeStr: string): { row: number; col: number; ref: string }[] | null {
  const parts = rangeStr.split(':');
  if (parts.length !== 2) return null;
  const start = parseCellRef(parts[0].trim());
  const end = parseCellRef(parts[1].trim());
  if (!start || !end) return null;
  const minR = Math.min(start.row, end.row);
  const maxR = Math.max(start.row, end.row);
  const minC = Math.min(start.col, end.col);
  const maxC = Math.max(start.col, end.col);
  const out: { row: number; col: number; ref: string }[] = [];
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      out.push({ row: r, col: c, ref: `${getColName(c)}${r}` });
    }
  }
  return out;
}

function matchCriteria(val: any, criteriaRaw: any): boolean {
  const critStr = String(criteriaRaw ?? '').trim();
  const opMatch = critStr.match(/^(>=|<=|<>|>|<|=)(.*)$/);
  if (opMatch) {
    const [, op, rhs] = opMatch;
    const rhsNum = Number(rhs.trim());
    const lhsNum = Number(val);
    const cmpNum = !isNaN(rhsNum) && rhs.trim() !== '' && val !== '' && val !== null && !isNaN(lhsNum);
    const a: any = cmpNum ? lhsNum : String(val ?? '').toLowerCase();
    const b: any = cmpNum ? rhsNum : rhs.trim().toLowerCase();
    if (op === '>') return a > b;
    if (op === '<') return a < b;
    if (op === '>=') return a >= b;
    if (op === '<=') return a <= b;
    if (op === '<>') return a !== b;
    return a === b;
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

    const rangeRegex = /\b([A-Z]+[0-9]+):([A-Z]+[0-9]+)\b/gi;
    let rm: RegExpExecArray | null;
    while ((rm = rangeRegex.exec(stripped)) !== null) {
      const cells = expandRangeRefs(`${rm[1]}:${rm[2]}`);
      if (cells) {
        cells.forEach(c => out.add(c.ref));
      }
    }

    const refRegex = /\b([A-Z]+[0-9]+)\b/gi;
    let m: RegExpExecArray | null;
    while ((m = refRegex.exec(stripped)) !== null) {
      out.add(m[1].toUpperCase());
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
      return '#ERROR!';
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
      case 'SUM':
        return this.collectNumericValues(args, getCellValue).reduce((a, b) => a + b, 0);
      case 'AVERAGE': {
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
        const vals = this.collectNumericValues(args, getCellValue);
        return vals.length ? Math.max(...vals) : 0;
      }
      case 'MIN': {
        const vals = this.collectNumericValues(args, getCellValue);
        return vals.length ? Math.min(...vals) : 0;
      }
      case 'ROUND':
        return Number(toNum(ev(0)).toFixed(Math.max(0, Math.min(20, Math.trunc(toNum(ev(1)))))));
      case 'ABS':
        return Math.abs(toNum(ev(0)));
      case 'INT':
        return Math.floor(toNum(ev(0)));
      case 'SQRT': {
        const n = toNum(ev(0));
        return n < 0 ? '#NUM!' : Math.sqrt(n);
      }
      case 'POWER':
        return Math.pow(toNum(ev(0)), toNum(ev(1)));
      case 'MOD': {
        const d = toNum(ev(1));
        return d === 0 ? '#DIV/0!' : toNum(ev(0)) % d;
      }
      case 'IF': {
        const cond = Boolean(ev(0));
        return cond ? (ev(1) ?? true) : (args.length > 2 ? ev(2) : false);
      }
      case 'IFERROR': {
        const v = ev(0);
        if (typeof v === 'string' && v.startsWith('#')) return ev(1) ?? '';
        return v;
      }
      case 'AND':
        return args.every((_, i) => Boolean(ev(i)));
      case 'OR':
        return args.some((_, i) => Boolean(ev(i)));
      case 'NOT':
        return !Boolean(ev(0));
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
      case 'TODAY':
        return new Date().toISOString().slice(0, 10);
      case 'NOW':
        return new Date().toLocaleString();
      case 'COUNTIF': {
        const cells = expandRangeRefs(args[0] || '');
        const crit = ev(1);
        if (!cells) return 0;
        return cells.filter(c => matchCriteria(getCellValue(c.ref), crit)).length;
      }
      case 'SUMIF': {
        const rangeCells = expandRangeRefs(args[0] || '');
        const crit = ev(1);
        const sumCells = args[2] ? expandRangeRefs(args[2]) : rangeCells;
        if (!rangeCells || !sumCells) return 0;
        let sum = 0;
        for (let i = 0; i < rangeCells.length; i++) {
          if (matchCriteria(getCellValue(rangeCells[i].ref), crit)) {
            const targetRef = sumCells[i]?.ref;
            if (targetRef) sum += toNum(getCellValue(targetRef));
          }
        }
        return sum;
      }
      case 'VLOOKUP': {
        const lookup = ev(0);
        const rangeCells = expandRangeRefs(args[1] || '');
        const colIdx = Math.max(1, Math.trunc(toNum(ev(2))));
        if (!rangeCells || rangeCells.length === 0) return '#N/A';
        const rowsMap = new Map<number, { col: number; ref: string }[]>();
        for (const rc of rangeCells) {
          if (!rowsMap.has(rc.row)) rowsMap.set(rc.row, []);
          rowsMap.get(rc.row)!.push({ col: rc.col, ref: rc.ref });
        }
        for (const rowCols of rowsMap.values()) {
          rowCols.sort((a, b) => a.col - b.col);
          const firstVal = getCellValue(rowCols[0].ref);
          if (String(firstVal ?? '').toLowerCase() === String(lookup ?? '').toLowerCase()) {
            const target = rowCols[colIdx - 1];
            return target ? (getCellValue(target.ref) ?? '') : '#REF!';
          }
        }
        return '#N/A';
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
        left = String(left ?? '') + String(right ?? '');
      }
      return left;
    };

    const parseAddSub = (): any => {
      let left = parseMulDiv();
      while (peek() && peek()!.type === 'op' && (peek()!.val === '+' || peek()!.val === '-')) {
        const op = next()!.val;
        const right = parseMulDiv();
        if (typeof left === 'string' && left.startsWith('#')) return left;
        if (typeof right === 'string' && right.startsWith('#')) return right;
        left = op === '+' ? toNum(left) + toNum(right) : toNum(left) - toNum(right);
      }
      return left;
    };

    const parseMulDiv = (): any => {
      let left = parsePower();
      while (peek() && peek()!.type === 'op' && (peek()!.val === '*' || peek()!.val === '/')) {
        const op = next()!.val;
        const right = parsePower();
        if (typeof left === 'string' && left.startsWith('#')) return left;
        if (typeof right === 'string' && right.startsWith('#')) return right;
        if (op === '*') left = toNum(left) * toNum(right);
        else {
          const d = toNum(right);
          left = d === 0 ? '#DIV/0!' : toNum(left) / d;
        }
      }
      return left;
    };

    const parsePower = (): any => {
      let left = parseUnary();
      while (peek() && peek()!.type === 'op' && peek()!.val === '^') {
        next();
        const right = parseUnary();
        left = Math.pow(toNum(left), toNum(right));
      }
      return left;
    };

    const parseUnary = (): any => {
      if (peek() && peek()!.type === 'op' && (peek()!.val === '-' || peek()!.val === '+')) {
        const op = next()!.val;
        const v = parseUnary();
        return op === '-' ? -toNum(v) : toNum(v);
      }
      return parsePrimary();
    };

    const parsePrimary = (): any => {
      const tok = peek();
      if (!tok) return 0;
      if (tok.type === 'num') { next(); return Number(tok.val); }
      if (tok.type === 'str') { next(); return tok.val; }
      if (tok.type === 'bool') { next(); return tok.val === 'TRUE'; }
      if (tok.type === 'func') {
        next();
        const args = splitTopLevelArgs(tok.args || '');
        return this.evalFunction(tok.val.toUpperCase(), args, getCellValue);
      }
      if (tok.type === 'ref') {
        next();
        const v = getCellValue(tok.val.toUpperCase());
        return v === null || v === undefined ? 0 : v;
      }
      if (tok.type === 'paren') {
        next();
        return this.evalExpression(tok.val, getCellValue);
      }
      next();
      return '#NAME?';
    };

    const res = parseComparison();
    if (pos < tokens.length) return '#ERROR!';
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
        while (j < expr.length && expr[j] !== '"') { str += expr[j]; j++; }
        out.push({ type: 'str', val: str });
        i = j + 1;
        continue;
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
      if ('+-*/^=<>&'.includes(ch)) {
        out.push({ type: 'op', val: ch });
        i++;
        continue;
      }
      if (/[0-9.]/.test(ch)) {
        let j = i;
        while (j < expr.length && /[0-9.]/.test(expr[j])) j++;
        out.push({ type: 'num', val: expr.slice(i, j) });
        i = j;
        continue;
      }
      if (/[A-Za-z_$]/.test(ch)) {
        let j = i;
        while (j < expr.length && /[A-Za-z0-9_$]/.test(expr[j])) j++;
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
