import { CommandDefinition } from '../CommandDispatcher';
import { DesignEngine } from './DesignEngine';
import { ReviewEngine } from '../review/ReviewEngine';
import { EditorAPI } from '../editorApi';

function cmd(id: string, name: string, handler: (payload?: any) => void): CommandDefinition {
  return { id, name, handler };
}

export class DesignAICommandRegistry {
  static all(): CommandDefinition[] {
    return [
      cmd('WORD.AI.DESIGN_THEME', 'Suggest Theme', () => {
        DesignEngine.setTheme('corporate');
        DesignEngine.setFontSet('modern');
      }),
      cmd('WORD.AI.DESIGN_FORMAT', 'Improve Formatting', () => {
        DesignEngine.setSpacing('open');
        DesignEngine.setStyleSet('modern');
      }),
      cmd('WORD.AI.DESIGN_MODERN', 'Modernize Document', () => {
        DesignEngine.setTheme('violet');
        DesignEngine.setFontSet('modern');
        DesignEngine.setPageBorder({ style: 'none' });
      }),
      cmd('WORD.AI.DESIGN_CORPORATE', 'Corporate Style', () => {
        DesignEngine.setTheme('corporate');
        DesignEngine.setFontSet('default');
        DesignEngine.setPageBorder({ style: 'box', width: 2, color: '#0f2c59' });
      }),
      cmd('WORD.AI.DESIGN_ACADEMIC', 'Academic Style', () => {
        DesignEngine.setTheme('academic');
        DesignEngine.setFontSet('classic');
        DesignEngine.setSpacing('relaxed');
      }),
      cmd('WORD.AI.DESIGN_ACCESSIBILITY', 'Accessibility Check', () => {
        ReviewEngine.Accessibility('run');
      }),
      cmd('WORD.AI.DESIGN_COVER', 'Generate Cover', () => {
        EditorAPI.getLegacy()?.insertCoverPage?.('modern');
      }),
    ];
  }
}
