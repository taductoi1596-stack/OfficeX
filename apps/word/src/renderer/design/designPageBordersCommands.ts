import { CommandDefinition } from '../CommandDispatcher';
import { DesignEngine } from './DesignEngine';

function cmd(id: string, name: string, handler: (payload?: any) => void): CommandDefinition {
  return { id, name, handler };
}

export class DesignPageBordersCommandRegistry {
  static all(): CommandDefinition[] {
    return [
      cmd('WORD.DESIGN.BORDER', 'Border Gallery', () => DesignEngine.requestDialog('border')),
      cmd('WORD.DESIGN.BORDER_BOX', 'Box', () => DesignEngine.setPageBorder({ style: 'box', width: 2, color: DesignEngine.getActiveTheme().primary })),
      cmd('WORD.DESIGN.BORDER_SHADOW', 'Shadow', () => DesignEngine.setPageBorder({ style: 'shadow', width: 2, color: DesignEngine.getActiveTheme().primary })),
      cmd('WORD.DESIGN.BORDER_3D', '3D', () => DesignEngine.setPageBorder({ style: '3d', width: 4, color: DesignEngine.getActiveTheme().secondary })),
      cmd('WORD.DESIGN.BORDER_CUSTOM', 'Custom Border', (p) => {
        if (p?.style) DesignEngine.setPageBorder(p);
        else DesignEngine.requestDialog('border');
      }),
      cmd('WORD.DESIGN.BORDER_ART', 'Border Art', () => DesignEngine.setPageBorder({ style: 'art', width: 6, color: DesignEngine.getActiveTheme().accent })),
      cmd('WORD.DESIGN.BORDER_REMOVE', 'Remove Border', () => DesignEngine.removePageBorder()),
    ];
  }
}
