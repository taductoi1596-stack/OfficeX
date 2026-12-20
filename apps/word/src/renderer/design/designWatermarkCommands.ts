import { CommandDefinition } from '../CommandDispatcher';
import { DesignEngine } from './DesignEngine';

function cmd(id: string, name: string, handler: (payload?: any) => void): CommandDefinition {
  return { id, name, handler };
}

export class DesignWatermarkCommandRegistry {
  static all(): CommandDefinition[] {
    return [
      cmd('WORD.DESIGN.WATERMARK', 'Watermark', (p) => {
        if (p?.text) {
          DesignEngine.setWatermark({ enabled: true, text: p.text, imageUrl: undefined });
        } else {
          DesignEngine.setWatermark({ enabled: true, text: 'CONFIDENTIAL', imageUrl: undefined });
        }
      }),
      cmd('WORD.DESIGN.WATERMARK_TEXT', 'Custom Text', (p) => {
        if (p?.text) {
          DesignEngine.setWatermark({ enabled: true, text: p.text, color: p.color, opacity: p.opacity, angle: p.angle, imageUrl: undefined });
        } else {
          DesignEngine.requestDialog('watermark');
        }
      }),
      cmd('WORD.DESIGN.WATERMARK_IMAGE', 'Picture Watermark', (p) => {
        if (p?.imageUrl) {
          DesignEngine.setWatermark({ enabled: true, imageUrl: p.imageUrl });
        } else {
          const input = document.createElement('input');
          input.type = 'file';
          input.accept = 'image/*';
          input.onchange = (e: any) => {
            const file = e.target?.files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result === 'string') {
                DesignEngine.setWatermark({ enabled: true, imageUrl: reader.result });
              }
            };
            reader.readAsDataURL(file);
          };
          input.click();
        }
      }),
      cmd('WORD.DESIGN.WATERMARK_REMOVE', 'Remove Watermark', () => DesignEngine.removeWatermark()),
    ];
  }
}
