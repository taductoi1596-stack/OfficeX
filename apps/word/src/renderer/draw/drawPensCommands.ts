import { CommandDefinition } from '../CommandDispatcher';
import { DrawStore } from './DrawStore';
function cmd(id: string, name: string, handler: (payload?: any) => void): CommandDefinition {
  return { id, name, handler };
}
export class DrawPensCommandRegistry {
  static all(): CommandDefinition[] {
    return [
      cmd('WORD.DRAW.PEN', 'Pen', () => DrawStore.setTool('pen')),
      cmd('WORD.DRAW.BALLPOINT', 'Ballpoint Pen', () => DrawStore.setTool('pen')),
      cmd('WORD.DRAW.PENCIL', 'Pencil', () => DrawStore.setTool('pen')),
      cmd('WORD.DRAW.CALLIGRAPHY', 'Calligraphy Pen', () => DrawStore.setTool('pen')),
      cmd('WORD.DRAW.MARKER', 'Marker', () => DrawStore.setTool('pen')),
      cmd('WORD.DRAW.BRUSH', 'Brush', () => DrawStore.setTool('pen')),
      cmd('WORD.DRAW.CUSTOM', 'Custom Pen', () => DrawStore.setTool('pen')),
      cmd('WORD.DRAW.FAVORITE', 'Favorites', () => DrawStore.setTool('pen')),
      cmd('WORD.DRAW.COLOR', 'Color', (p) => { if (p?.color) DrawStore.setColor(String(p.color)); }),
      cmd('WORD.DRAW.THICKNESS', 'Thickness', (p) => { if (typeof p?.width === 'number') DrawStore.setWidth(p.width); }),
      cmd('WORD.DRAW.OPACITY', 'Opacity', () => {}),
      cmd('WORD.DRAW.PRESSURE', 'Pressure', () => {}),
      cmd('WORD.DRAW.TIP', 'Tip Shape', () => {}),
      cmd('WORD.DRAW.SMOOTHING', 'Smoothing', () => {}),
    ];
  }
}