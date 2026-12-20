import { CommandDefinition } from '../CommandDispatcher';
import { DesignEngine } from './DesignEngine';

function cmd(id: string, name: string, handler: (payload?: any) => void): CommandDefinition {
  return { id, name, handler };
}

export class DesignStyleSetCommandRegistry {
  static all(): CommandDefinition[] {
    return [
      cmd('WORD.DESIGN.STYLE_SET', 'Style Gallery', () => DesignEngine.setStyleSet('modern')),
      cmd('WORD.DESIGN.STYLE_MODERN', 'Modern', () => { DesignEngine.setStyleSet('modern'); DesignEngine.setFontSet('modern'); }),
      cmd('WORD.DESIGN.STYLE_CLASSIC', 'Classic', () => { DesignEngine.setStyleSet('classic'); DesignEngine.setFontSet('classic'); }),
      cmd('WORD.DESIGN.STYLE_ELEGANT', 'Elegant', () => { DesignEngine.setStyleSet('elegant'); DesignEngine.setFontSet('editorial'); }),
      cmd('WORD.DESIGN.STYLE_PRO', 'Professional', () => { DesignEngine.setStyleSet('pro'); DesignEngine.setTheme('corporate'); }),
      cmd('WORD.DESIGN.STYLE_MINIMAL', 'Minimal', () => { DesignEngine.setStyleSet('minimal'); DesignEngine.setTheme('slate'); }),
      cmd('WORD.DESIGN.STYLE_CUSTOM', 'Custom Style Set', () => DesignEngine.requestDialog('theme')),
      cmd('WORD.DESIGN.STYLE_SAVE', 'Save Style Set', () => DesignEngine.saveThemeToStorage()),
    ];
  }
}
