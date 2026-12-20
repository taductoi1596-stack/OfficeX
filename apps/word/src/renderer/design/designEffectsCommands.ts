import { CommandDefinition } from '../CommandDispatcher';
import { DesignEngine } from './DesignEngine';

function cmd(id: string, name: string, handler: (payload?: any) => void): CommandDefinition {
  return { id, name, handler };
}

export class DesignEffectsCommandRegistry {
  static all(): CommandDefinition[] {
    return [
      cmd('WORD.DESIGN.EFFECT', 'Effects', () => DesignEngine.setEffect('none')),
      cmd('WORD.DESIGN.SHADOW', 'Shadow', () => DesignEngine.setEffect('shadow')),
      cmd('WORD.DESIGN.REFLECTION', 'Reflection', () => DesignEngine.setEffect('reflection')),
      cmd('WORD.DESIGN.GLOW', 'Glow', () => DesignEngine.setEffect('glow')),
      cmd('WORD.DESIGN.SOFT_EDGE', 'Soft Edge', () => DesignEngine.setEffect('soft_edge')),
      cmd('WORD.DESIGN.BEVEL', 'Bevel', () => DesignEngine.setEffect('bevel')),
      cmd('WORD.DESIGN.ROTATION', '3D Rotation', () => DesignEngine.setEffect('rotation')),
    ];
  }
}
