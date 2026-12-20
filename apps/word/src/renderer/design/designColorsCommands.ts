import { CommandDefinition } from '../CommandDispatcher';
import { DesignEngine } from './DesignEngine';

function cmd(id: string, name: string, handler: (payload?: any) => void): CommandDefinition {
  return { id, name, handler };
}

export class DesignColorsCommandRegistry {
  static all(): CommandDefinition[] {
    return [
      cmd('WORD.DESIGN.COLORS', 'Theme Colors', (p) => {
        if (p?.themeId) DesignEngine.setTheme(p.themeId);
        else DesignEngine.requestDialog('colors');
      }),
      cmd('WORD.DESIGN.ACCENT_COLORS', 'Accent Colors', (p) => {
        if (p?.color) DesignEngine.setAccentColor(p.color);
        else DesignEngine.requestDialog('colors');
      }),
      cmd('WORD.DESIGN.CUSTOM_COLORS', 'Custom Colors', (p) => {
        if (p?.color) DesignEngine.setAccentColor(p.color);
        else DesignEngine.requestDialog('colors');
      }),
      cmd('WORD.DESIGN.RESET_COLORS', 'Reset Colors', () => DesignEngine.resetColors()),
    ];
  }
}
