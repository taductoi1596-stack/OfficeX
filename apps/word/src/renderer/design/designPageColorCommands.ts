import { CommandDefinition } from '../CommandDispatcher';
import { DesignEngine } from './DesignEngine';

function cmd(id: string, name: string, handler: (payload?: any) => void): CommandDefinition {
  return { id, name, handler };
}

export class DesignPageColorCommandRegistry {
  static all(): CommandDefinition[] {
    return [
      cmd('WORD.DESIGN.PAGE_COLOR', 'Page Color', (p) => {
        if (p?.color) DesignEngine.setPageColor(p.color);
        else DesignEngine.requestDialog('pageColor');
      }),
      cmd('WORD.DESIGN.PAGE_GRADIENT', 'Gradient', () => {
        const theme = DesignEngine.getActiveTheme();
        DesignEngine.setPageBackground(`linear-gradient(135deg, ${theme.surface} 0%, #dbeafe 100%)`);
      }),
      cmd('WORD.DESIGN.PAGE_TEXTURE', 'Texture', () => {
        DesignEngine.setPageBackground('repeating-linear-gradient(45deg, #fafaf9, #fafaf9 10px, #f5f5f4 10px, #f5f5f4 20px)');
      }),
      cmd('WORD.DESIGN.PAGE_PATTERN', 'Pattern', () => {
        DesignEngine.setPageBackground('radial-gradient(#cbd5e1 1px, transparent 1px) 0 0 / 16px 16px, #ffffff');
      }),
      cmd('WORD.DESIGN.PAGE_FILL', 'Fill Effects', () => DesignEngine.requestDialog('pageColor')),
      cmd('WORD.DESIGN.PAGE_CLEAR', 'No Color', () => DesignEngine.removePageBackground()),
    ];
  }
}
