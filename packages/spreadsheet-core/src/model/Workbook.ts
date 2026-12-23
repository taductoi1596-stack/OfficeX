import { v4 as uuidv4 } from 'uuid';

export interface Range {
  start: { row: number, col: number };
  end: { row: number, col: number };
}

export interface TableData {
  id: string;
  name: string;
  range: Range;
  hasHeaders: boolean;
}

export interface ShapeData {
  id: string;
  type: string; // 'rect', 'circle', 'line', 'arrow', 'star', etc.
  x: number;
  y: number;
  width: number;
  height: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  text?: string;
  textColor?: string;
}
export interface ChartData {
  id: string;
  type: 'bar' | 'line' | 'area' | 'pie' | 'donut' | 'scatter' | 'radar' | 'column' | 'bar-horizontal' | 'waterfall' | 'combo';
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  dataRange?: string; // e.g. "A1:C5"
  series?: {
    name: string;
    values: number[];
    color?: string;
  }[];
  labels?: string[];
  showLegend?: boolean;
  showGrid?: boolean;
}


export interface PivotTableDefinition {
  id: string;
  sourceSheet: string;
  sourceRange: string;
  rowField: number;
  colField?: number | null;
  valueField: number;
  agg: 'sum' | 'count' | 'avg';
  targetRow: number;
  targetCol: number;
  lastRowCount?: number;
  lastColCount?: number;
  updatedAt?: string;
}

export class Cell {
  public value: any = null;
  public formula: string | null = null;
  public format: any = {};

  constructor(public row: number, public col: number) {}
}

function colLettersToNum(colStr: string): number {
  let col = 0;
  for (let i = 0; i < colStr.length; i++) {
    col = col * 26 + (colStr.charCodeAt(i) - 64);
  }
  return col;
}

function colNumToLetters(col: number): string {
  let str = '';
  let c = col;
  while (c > 0) {
    const mod = (c - 1) % 26;
    str = String.fromCharCode(65 + mod) + str;
    c = Math.floor((c - 1) / 26);
  }
  return str;
}

function shiftA1Range(rangeStr: string, axis: 'row' | 'col', atIdx: number, delta: number): string {
  const m = /^\s*(\$?)([A-Z]+)(\$?)(\d+)\s*:\s*(\$?)([A-Z]+)(\$?)(\d+)\s*$/i.exec(rangeStr);
  if (!m) return rangeStr;
  let c1 = colLettersToNum(m[2].toUpperCase());
  let r1 = parseInt(m[4], 10);
  let c2 = colLettersToNum(m[6].toUpperCase());
  let r2 = parseInt(m[8], 10);
  if (axis === 'row') {
    if (delta > 0) {
      if (r1 >= atIdx) r1 += delta;
      if (r2 >= atIdx) r2 += delta;
    } else if (delta < 0) {
      if (r1 > atIdx) r1 = Math.max(1, r1 + delta);
      if (r2 >= atIdx) r2 = Math.max(r1, r2 + delta);
    }
  } else {
    if (delta > 0) {
      if (c1 >= atIdx) c1 += delta;
      if (c2 >= atIdx) c2 += delta;
    } else if (delta < 0) {
      if (c1 > atIdx) c1 = Math.max(1, c1 + delta);
      if (c2 >= atIdx) c2 = Math.max(c1, c2 + delta);
    }
  }
  return `${m[1]}${colNumToLetters(c1)}${m[3]}${r1}:${m[5]}${colNumToLetters(c2)}${m[7]}${r2}`;
}

function shiftFormulaRefs(formula: string, axis: 'row' | 'col', atIdx: number, delta: number): string {
  // Preserve quoted string literals and external sheet-qualified references untouched
  const tokenRegex = /("[^"]*")|((?:'[^']+'|[A-Za-z0-9_]+)!\$?[A-Z]+\$?[0-9]+(?::\$?[A-Z]+\$?[0-9]+)?)|((?<![A-Z0-9_])(\$?)([A-Z]+)(\$?)([0-9]+)(?![A-Z0-9_(]))/gi;
  return formula.replace(tokenRegex, (full, strLit, extRef, _refMatch, colPin, colStr, rowPin, rowStr) => {
    if (strLit || extRef) return full;
    let col = colLettersToNum(String(colStr).toUpperCase());
    let row = parseInt(rowStr, 10);
    if (delta < 0 && ((axis === 'row' && row === atIdx) || (axis === 'col' && col === atIdx))) {
      return '#REF!';
    }
    if (axis === 'row' && ((delta > 0 && row >= atRowVal(atIdx)) || (delta < 0 && row > atIdx))) {
      row = Math.max(1, row + delta);
    } else if (axis === 'col' && ((delta > 0 && col >= atIdx) || (delta < 0 && col > atIdx))) {
      col = Math.max(1, col + delta);
    }
    return `${colPin}${colNumToLetters(col)}${rowPin}${row}`;
  });
}
function atRowVal(n: number) { return n; }

export class Worksheet {
  public id: string;
  public name: string;
  public mergedCells: Range[] = [];
  public tables: TableData[] = [];
  public pivotTables: PivotTableDefinition[] = [];
  public shapes: ShapeData[] = [];
  public charts: ChartData[] = [];
  public hiddenRows: Set<number> = new Set();
  private cells: Map<string, Cell> = new Map();

  // Internal function exposed for save/load snapshot purposes
  public getCellsMap() { return this.cells; }
  public setCellsMap(cells: Map<string, Cell>) { this.cells = cells; }

  constructor(name: string) {
    this.id = uuidv4();
    this.name = name;
  }

  public getCell(row: number, col: number): Cell {
    const key = `${row},${col}`;
    if (!this.cells.has(key)) {
      this.cells.set(key, new Cell(row, col));
    }
    return this.cells.get(key)!;
  }

  /** Shift all rows >= atRow down by 1 (insert empty row above atRow) */
  public insertRow(atRow: number) {
    const updated = new Map<string, Cell>();
    this.cells.forEach((cell, key) => {
      if (cell.formula) cell.formula = shiftFormulaRefs(cell.formula, 'row', atRow, 1);
      if (cell.row >= atRow) {
        const newRow = cell.row + 1;
        cell.row = newRow;
        updated.set(`${newRow},${cell.col}`, cell);
      } else {
        updated.set(key, cell);
      }
    });
    this.cells = updated;
    this.mergedCells = this.mergedCells.map(m => ({
      start: { row: m.start.row >= atRow ? m.start.row + 1 : m.start.row, col: m.start.col },
      end: { row: m.end.row >= atRow ? m.end.row + 1 : m.end.row, col: m.end.col },
    }));
    const nextHidden = new Set<number>();
    this.hiddenRows.forEach(r => nextHidden.add(r >= atRow ? r + 1 : r));
    this.hiddenRows = nextHidden;
    this.tables = this.tables.map(t => ({
      ...t,
      range: {
        start: { row: t.range.start.row >= atRow ? t.range.start.row + 1 : t.range.start.row, col: t.range.start.col },
        end: { row: t.range.end.row >= atRow ? t.range.end.row + 1 : t.range.end.row, col: t.range.end.col },
      },
    }));
    this.pivotTables = this.pivotTables.map(p => {
      const sameSheet = p.sourceSheet === this.id || p.sourceSheet === this.name;
      return {
        ...p,
        targetRow: p.targetRow >= atRow ? p.targetRow + 1 : p.targetRow,
        sourceRange: sameSheet ? shiftA1Range(p.sourceRange, 'row', atRow, 1) : p.sourceRange,
      };
    });
  }

  /** Shift all rows > atRow up by 1 (delete row atRow) */
  public deleteRow(atRow: number) {
    const updated = new Map<string, Cell>();
    this.cells.forEach((cell, key) => {
      if (cell.row === atRow) return;
      if (cell.formula) cell.formula = shiftFormulaRefs(cell.formula, 'row', atRow, -1);
      if (cell.row > atRow) {
        const newRow = cell.row - 1;
        cell.row = newRow;
        updated.set(`${newRow},${cell.col}`, cell);
      } else {
        updated.set(key, cell);
      }
    });
    this.cells = updated;
    this.mergedCells = this.mergedCells
      .filter(m => !(m.start.row === atRow && m.end.row === atRow))
      .map(m => ({
        start: { row: m.start.row > atRow ? m.start.row - 1 : m.start.row, col: m.start.col },
        end: { row: m.end.row > atRow ? m.end.row - 1 : Math.min(m.end.row, m.end.row === atRow ? atRow - 1 : m.end.row), col: m.end.col },
      }));
    const nextHidden = new Set<number>();
    this.hiddenRows.forEach(r => { if (r !== atRow) nextHidden.add(r > atRow ? r - 1 : r); });
    this.hiddenRows = nextHidden;
    this.tables = this.tables
      .filter(t => !(t.range.start.row === atRow && t.range.end.row === atRow))
      .map(t => ({
        ...t,
        range: {
          start: { row: t.range.start.row > atRow ? t.range.start.row - 1 : t.range.start.row, col: t.range.start.col },
          end: { row: t.range.end.row > atRow ? t.range.end.row - 1 : (t.range.end.row === atRow ? atRow - 1 : t.range.end.row), col: t.range.end.col },
        },
      }));
    this.pivotTables = this.pivotTables
      .filter(p => !(p.targetRow === atRow && (p.lastRowCount || 1) <= 1))
      .map(p => {
        const sameSheet = p.sourceSheet === this.id || p.sourceSheet === this.name;
        return {
          ...p,
          targetRow: p.targetRow > atRow ? p.targetRow - 1 : p.targetRow,
          sourceRange: sameSheet ? shiftA1Range(p.sourceRange, 'row', atRow, -1) : p.sourceRange,
        };
      });
  }

  /** Shift all cols >= atCol right by 1 (insert empty column before atCol) */
  public insertColumn(atCol: number) {
    const updated = new Map<string, Cell>();
    this.cells.forEach((cell, key) => {
      if (cell.formula) cell.formula = shiftFormulaRefs(cell.formula, 'col', atCol, 1);
      if (cell.col >= atCol) {
        const newCol = cell.col + 1;
        cell.col = newCol;
        updated.set(`${cell.row},${newCol}`, cell);
      } else {
        updated.set(key, cell);
      }
    });
    this.cells = updated;
    this.mergedCells = this.mergedCells.map(m => ({
      start: { row: m.start.row, col: m.start.col >= atCol ? m.start.col + 1 : m.start.col },
      end: { row: m.end.row, col: m.end.col >= atCol ? m.end.col + 1 : m.end.col },
    }));
    this.tables = this.tables.map(t => ({
      ...t,
      range: {
        start: { row: t.range.start.row, col: t.range.start.col >= atCol ? t.range.start.col + 1 : t.range.start.col },
        end: { row: t.range.end.row, col: t.range.end.col >= atCol ? t.range.end.col + 1 : t.range.end.col },
      },
    }));
    this.pivotTables = this.pivotTables.map(p => {
      const sameSheet = p.sourceSheet === this.id || p.sourceSheet === this.name;
      return {
        ...p,
        targetCol: p.targetCol >= atCol ? p.targetCol + 1 : p.targetCol,
        sourceRange: sameSheet ? shiftA1Range(p.sourceRange, 'col', atCol, 1) : p.sourceRange,
      };
    });
  }

  /** Shift all cols > atCol left by 1 (delete column atCol) */
  public deleteColumn(atCol: number) {
    const updated = new Map<string, Cell>();
    this.cells.forEach((cell, key) => {
      if (cell.col === atCol) return;
      if (cell.formula) cell.formula = shiftFormulaRefs(cell.formula, 'col', atCol, -1);
      if (cell.col > atCol) {
        const newCol = cell.col - 1;
        cell.col = newCol;
        updated.set(`${cell.row},${newCol}`, cell);
      } else {
        updated.set(key, cell);
      }
    });
    this.cells = updated;
    this.mergedCells = this.mergedCells
      .filter(m => !(m.start.col === atCol && m.end.col === atCol))
      .map(m => ({
        start: { row: m.start.row, col: m.start.col > atCol ? m.start.col - 1 : m.start.col },
        end: { row: m.end.row, col: m.end.col > atCol ? m.end.col - 1 : (m.end.col === atCol ? atCol - 1 : m.end.col) },
      }));
    this.tables = this.tables
      .filter(t => !(t.range.start.col === atCol && t.range.end.col === atCol))
      .map(t => ({
        ...t,
        range: {
          start: { row: t.range.start.row, col: t.range.start.col > atCol ? t.range.start.col - 1 : t.range.start.col },
          end: { row: t.range.end.row, col: t.range.end.col > atCol ? t.range.end.col - 1 : (t.range.end.col === atCol ? atCol - 1 : t.range.end.col) },
        },
      }));
    this.pivotTables = this.pivotTables
      .filter(p => !(p.targetCol === atCol && (p.lastColCount || 1) <= 1))
      .map(p => {
        const sameSheet = p.sourceSheet === this.id || p.sourceSheet === this.name;
        return {
          ...p,
          targetCol: p.targetCol > atCol ? p.targetCol - 1 : p.targetCol,
          sourceRange: sameSheet ? shiftA1Range(p.sourceRange, 'col', atCol, -1) : p.sourceRange,
        };
      });
  }

  public clone(newName: string): Worksheet {
    const newSheet = new Worksheet(newName);
    newSheet.mergedCells = this.mergedCells ? JSON.parse(JSON.stringify(this.mergedCells)) : [];
    newSheet.tables = this.tables ? JSON.parse(JSON.stringify(this.tables)) : [];
    newSheet.pivotTables = this.pivotTables ? JSON.parse(JSON.stringify(this.pivotTables)) : [];
    newSheet.shapes = this.shapes ? JSON.parse(JSON.stringify(this.shapes)) : [];
    newSheet.charts = this.charts ? JSON.parse(JSON.stringify(this.charts)) : [];
    newSheet.hiddenRows = new Set(this.hiddenRows || []);
    // clone cells
    const newCells = new Map<string, Cell>();
    this.cells.forEach((cell, key) => {
      const clonedCell = new Cell(cell.row, cell.col);
      clonedCell.value = cell.value;
      clonedCell.formula = cell.formula;
      clonedCell.format = cell.format ? JSON.parse(JSON.stringify(cell.format)) : {};
      newCells.set(key, clonedCell);
    });
    newSheet.setCellsMap(newCells);
    return newSheet;
  }
}

export class Workbook {
  public id: string;
  public sheets: Worksheet[] = [];
  public activeSheetId: string | null = null;

  constructor() {
    this.id = uuidv4();
    this.addSheet('Sheet1');
  }

  public addSheet(name: string) {
    const sheet = new Worksheet(name);
    this.sheets.push(sheet);
    if (!this.activeSheetId) {
      this.activeSheetId = sheet.id;
    }
    return sheet;
  }

  public serialize(): string {
    const data = {
      id: this.id,
      activeSheetId: this.activeSheetId,
      sheets: this.sheets.map(sheet => ({
        id: sheet.id,
        name: sheet.name,
        mergedCells: sheet.mergedCells,
        tables: sheet.tables,
        pivotTables: sheet.pivotTables,
        shapes: sheet.shapes,
        charts: sheet.charts,
        hiddenRows: Array.from(sheet.hiddenRows),
        cells: Array.from(sheet.getCellsMap().entries())
      }))
    };
    return JSON.stringify(data);
  }

  public static tryDeserialize(json: string): Workbook | null {
    try {
      return Workbook.deserialize(json);
    } catch (e) {
      console.error('Failed to deserialize workbook', e);
      return null;
    }
  }

  public static deserialize(json: string): Workbook {
    const data = JSON.parse(json);
    if (!data || typeof data !== 'object' || !Array.isArray(data.sheets) || data.sheets.length === 0) {
      throw new Error('Invalid workbook JSON: missing non-empty sheets array');
    }

    const parsedSheets: Worksheet[] = data.sheets.map((sData: any) => {
      if (!sData || typeof sData !== 'object' || typeof sData.name !== 'string') {
        throw new Error('Invalid workbook JSON: malformed sheet entry');
      }
      const sheetName = sData.name.trim() || 'Sheet1';
      const sheet = new Worksheet(sheetName);
      sheet.id = typeof sData.id === 'string' && sData.id.trim() ? sData.id : uuidv4();
      sheet.mergedCells = Array.isArray(sData.mergedCells) ? sData.mergedCells : [];
      sheet.tables = Array.isArray(sData.tables) ? sData.tables : [];
      sheet.pivotTables = Array.isArray(sData.pivotTables) ? sData.pivotTables : [];
      sheet.shapes = Array.isArray(sData.shapes) ? sData.shapes : [];
      sheet.charts = Array.isArray(sData.charts) ? sData.charts : [];
      sheet.hiddenRows = new Set(Array.isArray(sData.hiddenRows) ? sData.hiddenRows : []);

      const cellsMap = new Map<string, Cell>();
      if (sData.cells !== undefined) {
        if (!Array.isArray(sData.cells)) {
          throw new Error('Invalid workbook JSON: sheet.cells must be an array');
        }
        for (const entry of sData.cells) {
          if (!Array.isArray(entry) || entry.length < 2) {
            throw new Error('Invalid workbook JSON: malformed cell entry');
          }
          const [key, cellData] = entry;
          if (
            typeof key !== 'string' ||
            !cellData ||
            typeof cellData !== 'object' ||
            typeof cellData.row !== 'number' ||
            typeof cellData.col !== 'number' ||
            !Number.isFinite(cellData.row) ||
            !Number.isFinite(cellData.col)
          ) {
            throw new Error('Invalid workbook JSON: malformed cell data');
          }
          const cell = new Cell(cellData.row, cellData.col);
          cell.value = cellData.value;
          cell.formula = cellData.formula ?? null;
          cell.format = cellData.format && typeof cellData.format === 'object' ? cellData.format : {};
          cellsMap.set(key, cell);
        }
      }
      sheet.setCellsMap(cellsMap);
      return sheet;
    });

    const wb = new Workbook();
    wb.id = typeof data.id === 'string' && data.id.trim() ? data.id : wb.id;
    wb.sheets = parsedSheets;
    const requestedActive = typeof data.activeSheetId === 'string' ? data.activeSheetId : null;
    wb.activeSheetId = parsedSheets.some(s => s.id === requestedActive)
      ? requestedActive
      : parsedSheets[0].id;
    return wb;
  }
}
