import { CommandDefinition } from '../CommandDispatcher';
import { DesignEngine } from './DesignEngine';

function cmd(id: string, name: string, handler: (payload?: any) => void): CommandDefinition {
  return { id, name, handler };
}

export class DesignFormatCommandRegistry {
  static all(): CommandDefinition[] {
    return [
      cmd('WORD.DESIGN.FORMAT', 'Format Gallery', () => DesignEngine.requestDialog('theme')),
      cmd('WORD.DESIGN.FORMAT_RESET', 'Reset Formatting', () => DesignEngine.resetAll()),
      cmd('WORD.DESIGN.FORMAT_IMPORT', 'Import Formatting', () => DesignEngine.loadThemeFromStorage()),
      cmd('WORD.DESIGN.FORMAT_EXPORT', 'Export Formatting', () => DesignEngine.saveThemeToStorage()),
    ];
  }
}
