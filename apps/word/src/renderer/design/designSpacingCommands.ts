import { CommandDefinition } from '../CommandDispatcher';
import { DesignEngine } from './DesignEngine';

function cmd(id: string, name: string, handler: (payload?: any) => void): CommandDefinition {
  return { id, name, handler };
}

export class DesignSpacingCommandRegistry {
  static all(): CommandDefinition[] {
    return [
      cmd('WORD.DESIGN.SPACING', 'Paragraph Spacing', () => DesignEngine.setSpacing('normal')),
      cmd('WORD.DESIGN.SPACING_COMPACT', 'Compact', () => DesignEngine.setSpacing('compact')),
      cmd('WORD.DESIGN.SPACING_OPEN', 'Open', () => DesignEngine.setSpacing('open')),
      cmd('WORD.DESIGN.SPACING_RELAXED', 'Relaxed', () => DesignEngine.setSpacing('relaxed')),
      cmd('WORD.DESIGN.SPACING_NONE', 'No Paragraph Space', () => DesignEngine.setSpacing('none')),
      cmd('WORD.DESIGN.SPACING_CUSTOM', 'Custom Spacing', (p) => DesignEngine.setSpacing(p?.spacing || 'open')),
    ];
  }
}
