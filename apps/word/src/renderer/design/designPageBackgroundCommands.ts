import { CommandDefinition } from '../CommandDispatcher';
import { DesignEngine } from './DesignEngine';

function cmd(id: string, name: string, handler: (payload?: any) => void): CommandDefinition {
  return { id, name, handler };
}

export class DesignPageBackgroundCommandRegistry {
  static all(): CommandDefinition[] {
    return [
      cmd('WORD.DESIGN.PAGE_BACKGROUND', 'Page Background', () => DesignEngine.requestDialog('pageColor')),
      cmd('WORD.DESIGN.BACKGROUND_IMAGE', 'Background Image', () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.onchange = (e: any) => {
          const file = e.target?.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              DesignEngine.setPageBackground(`url("${reader.result}") center/cover no-repeat`);
            }
          };
          reader.readAsDataURL(file);
        };
        input.click();
      }),
      cmd('WORD.DESIGN.BACKGROUND_TEXTURE', 'Background Texture', () => {
        DesignEngine.setPageBackground('repeating-linear-gradient(45deg, #fafaf9, #fafaf9 12px, #f1f5f9 12px, #f1f5f9 24px)');
      }),
      cmd('WORD.DESIGN.BACKGROUND_PATTERN', 'Background Pattern', () => {
        DesignEngine.setPageBackground('radial-gradient(#cbd5e1 1px, transparent 1px) 0 0 / 16px 16px, #ffffff');
      }),
      cmd('WORD.DESIGN.BACKGROUND_REMOVE', 'Remove Background', () => DesignEngine.removePageBackground()),
    ];
  }
}
