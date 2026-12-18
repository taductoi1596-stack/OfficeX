import { FormulaParser } from '../formula/FormulaParser';
import { DependencyGraph } from './DependencyGraph';
import { Workbook, Worksheet, Cell } from '../model/Workbook';
import { getCellRef } from '../utils/cellUtils';

export class CalculationEngine {
  private parser: FormulaParser;
  private graph: DependencyGraph;
  private workbook: Workbook | null = null;

  constructor(parser: FormulaParser, graph: DependencyGraph) {
    this.parser = parser;
    this.graph = graph;
  }

  public setWorkbook(wb: Workbook | null): void {
    this.workbook = wb;
  }

  // Helper to fetch cell value by string ref (supports optional Sheet2!A1 or 'Sheet 2'!A1)
  public getCellValue = (sheet: Worksheet, ref: string): any => {
    let targetSheet: Worksheet | undefined = sheet;
    let localRef = ref.trim();
    const bangIdx = localRef.indexOf('!');
    if (bangIdx !== -1 && this.workbook) {
      let sheetName = localRef.slice(0, bangIdx).trim();
      if (sheetName.startsWith("'") && sheetName.endsWith("'")) {
        sheetName = sheetName.slice(1, -1).replace(/''/g, "'");
      }
      localRef = localRef.slice(bangIdx + 1).trim();
      targetSheet = this.workbook.sheets.find(
        s => s.name.toLowerCase() === sheetName.toLowerCase()
      );
      if (!targetSheet) return '#REF!';
    }
    const cleanRef = localRef.replace(/\$/g, '');
    const match = cleanRef.match(/^([A-Z]+)(\d+)$/i);
    if (!match) return 0;

    const colStr = match[1].toUpperCase();
    const rowStr = match[2];

    let col = 0;
    for (let i = 0; i < colStr.length; i++) {
      col = col * 26 + (colStr.charCodeAt(i) - 64);
    }
    const row = parseInt(rowStr, 10);

    const cell = targetSheet.getCell(row, col);
    if (cell.value === undefined || cell.value === null || cell.value === '') {
      return null;
    }
    if (typeof cell.value === 'number' || typeof cell.value === 'boolean') {
      return cell.value;
    }
    const str = String(cell.value);
    const trimmed = str.trim();
    if (/^#[A-Z0-9/]+[!?]?$/.test(trimmed)) {
      return trimmed;
    }
    if (/^-?\d+(\.\d+)?$/.test(trimmed) && !/^0\d+$/.test(trimmed)) {
      return Number(trimmed);
    }
    return str;
  };

  public updateCell(sheet: Worksheet, row: number, col: number, input: string): string[] {
    const cell = sheet.getCell(row, col);
    const cellRef = getCellRef(row, col);
    
    // Clear old dependencies where this cell is the consumer
    this.graph.clearDependencies(cellRef);

    if (input.startsWith('=')) {
      cell.formula = input;
      // Extract new dependencies
      const refs = this.parser.extractReferences(input);
      for (const ref of refs) {
        this.graph.addDependency(ref, cellRef);
      }
    } else {
      cell.formula = null;
      cell.value = input;
    }

    // Array to track which cells were updated (for UI re-rendering)
    const updatedCells: string[] = [];

    // Recalculate this cell and its dependents
    this.recalculateNode(sheet, cellRef, updatedCells);

    return updatedCells;
  }

  private recalculateNode(
    sheet: Worksheet,
    ref: string,
    updatedCells: string[],
    visiting = new Set<string>(),
    steps = { count: 0 }
  ) {
    if (steps.count > 5000) return;
    const match = ref.match(/^([A-Z]+)(\d+)$/i);
    if (!match) return;

    let col = 0;
    for (let i = 0; i < match[1].length; i++) {
      col = col * 26 + (match[1].charCodeAt(i) - 64);
    }
    const row = parseInt(match[2], 10);
    const cell = sheet.getCell(row, col);

    if (visiting.has(ref)) {
      if (cell.formula) cell.value = '#REF!';
      return;
    }
    steps.count++;
    visiting.add(ref);
    try {
      // Re-evaluate if it's a formula
      if (cell.formula) {
        cell.value = this.parser.parseAndEvaluate(cell.formula, (depRef) => this.getCellValue(sheet, depRef));
      }

      if (!updatedCells.includes(ref)) updatedCells.push(ref);

      // Recursively recalculate dependents (using backtracking so diamond DAGs converge cleanly)
      const dependents = this.graph.getDependents(ref);
      for (const dep of dependents) {
        this.recalculateNode(sheet, dep, updatedCells, visiting, steps);
      }
    } finally {
      visiting.delete(ref);
    }
  }

  public rebuildAndRecalculate(sheet: Worksheet): void {
    const cellsMap = sheet.getCellsMap();
    const formulaRefs: string[] = [];
    for (const [, cell] of cellsMap.entries()) {
      const a1Ref = getCellRef(cell.row, cell.col);
      this.graph.clearDependencies(a1Ref);
      if (cell.formula && typeof cell.formula === 'string' && cell.formula.startsWith('=')) {
        formulaRefs.push(a1Ref);
        const deps = this.parser.extractReferences(cell.formula);
        for (const dep of deps) {
          this.graph.addDependency(dep, a1Ref);
        }
      }
    }
    const steps = { count: 0 };
    for (const ref of formulaRefs) {
      this.recalculateNode(sheet, ref, [], new Set<string>(), steps);
    }
  }
}
