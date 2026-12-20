import { CommandDefinition } from '../CommandDispatcher';
import { DesignEngine } from './DesignEngine';
import { ViewEngine } from '../view/ViewEngine';

function cmd(id: string, name: string, handler: (payload?: any) => void): CommandDefinition {
  return { id, name, handler };
}

export class DesignThemesCommandRegistry {
  static all(): CommandDefinition[] {
    return [
      cmd('WORD.DESIGN.THEME', 'Themes Gallery', (p) => {
        if (p?.themeId) DesignEngine.setTheme(p.themeId);
        else DesignEngine.requestDialog('theme');
      }),
      cmd('WORD.DESIGN.THEME_BROWSE', 'Browse Themes', () => DesignEngine.loadThemeFromStorage()),
      cmd('WORD.DESIGN.THEME_SAVE', 'Save Current Theme', () => DesignEngine.saveThemeToStorage()),
      cmd('WORD.DESIGN.THEME_RESET', 'Reset Theme', () => DesignEngine.resetAll()),
      cmd('WORD.DESIGN.THEME_OFFICE', 'Office Theme', () => DesignEngine.setTheme('office')),
      cmd('WORD.DESIGN.THEME_DARK', 'Dark Theme', () => { DesignEngine.setTheme('slate'); ViewEngine.DarkMode('dark'); }),
      cmd('WORD.DESIGN.THEME_LIGHT', 'Light Theme', () => { DesignEngine.setTheme('office'); ViewEngine.DarkMode('light'); }),
      cmd('WORD.DESIGN.THEME_CORPORATE', 'Corporate Theme', () => DesignEngine.setTheme('corporate')),
      cmd('WORD.DESIGN.THEME_ACADEMIC', 'Academic Theme', () => DesignEngine.setTheme('academic')),
      cmd('WORD.DESIGN.THEME_BUSINESS', 'Business Theme', () => DesignEngine.setTheme('emerald')),
    ];
  }
}
