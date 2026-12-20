import { CommandDefinition } from '../CommandDispatcher';
import { DrawStore } from './DrawStore';
function cmd(id: string, name: string, handler: (payload?: any) => void): CommandDefinition {
  return { id, name, handler };
}
export class DrawEraserCommandRegistry {
  static all(): CommandDefinition[] {
    return [
      cmd('WORD.DRAW.ERASER', 'Eraser', () => DrawStore.setTool('eraser')),
      cmd('WORD.DRAW.POINT_ERASER', 'Point Eraser', () => DrawStore.setTool('eraser')),
      cmd('WORD.DRAW.STROKE_ERASER', 'Stroke Eraser', () => DrawStore.setTool('eraser')),
      cmd('WORD.DRAW.OBJECT_ERASER', 'Object Eraser', () => DrawStore.setTool('eraser')),
      cmd('WORD.DRAW.CLEAR', 'Clear Ink', () => DrawStore.clear()),
    ];
  }
}