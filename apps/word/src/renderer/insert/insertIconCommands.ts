import { CommandDefinition } from '../CommandDispatcher';
function cmd(id: string, name: string, handler: (payload?: any) => void): CommandDefinition {
  return { id, name, handler };
}
export class InsertIconCommandRegistry {
  static all(): CommandDefinition[] {
    return [

      // --- Canonical Spec IDs (do not clobber symbol commands) ---
      cmd('WORD.INSERT.ICON', 'Office Icons', () => {}),
      cmd('WORD.INSERT.STICKER', 'Sticker', () => {}),

      
    ];
  }
}