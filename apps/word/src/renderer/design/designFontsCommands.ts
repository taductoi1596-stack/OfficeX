import { CommandDefinition } from '../CommandDispatcher';
import { DesignEngine } from './DesignEngine';

function cmd(id: string, name: string, handler: (payload?: any) => void): CommandDefinition {
  return { id, name, handler };
}

export class DesignFontsCommandRegistry {
  static all(): CommandDefinition[] {
    return [
      cmd('WORD.DESIGN.FONTS', 'Theme Fonts', (p) => {
        if (p?.fontSetId) DesignEngine.setFontSet(p.fontSetId);
        else DesignEngine.requestDialog('fonts');
      }),
      cmd('WORD.DESIGN.HEADING_FONT', 'Heading Font', (p) => {
        if (p?.font) DesignEngine.setCustomFonts(p.font, undefined);
        else DesignEngine.requestDialog('fonts');
      }),
      cmd('WORD.DESIGN.BODY_FONT', 'Body Font', (p) => {
        if (p?.font) DesignEngine.setCustomFonts(undefined, p.font);
        else DesignEngine.requestDialog('fonts');
      }),
      cmd('WORD.DESIGN.FONT_PAIR', 'Custom Font Pair', (p) => {
        if (p?.heading || p?.body) DesignEngine.setCustomFonts(p.heading, p.body);
        else DesignEngine.requestDialog('fonts');
      }),
      cmd('WORD.DESIGN.FONT_RESET', 'Reset Fonts', () => DesignEngine.resetFonts()),
    ];
  }
}
