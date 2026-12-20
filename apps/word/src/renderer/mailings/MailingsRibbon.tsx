import React, { useState } from 'react';
import { RGroup, RBtn } from '../SharedComponents';
import { IconSend } from '@officex/icons';
import { EditorAPI } from '../editorApi';
import { MailMergeModal } from './MailMergeModal';

export function MailingsRibbon() {
  const [showMergeModal, setShowMergeModal] = useState(false);

  const insertSnippet = (txt: string) => {
    EditorAPI.getLegacy()?.insertTextAtSelection?.(txt);
  };

  return (
    <>
      <RGroup label="Create">
        <RBtn
          icon={IconSend}
          title="Envelopes"
          onCmd={() => insertSnippet('Người gửi: _______________\nĐịa chỉ: _______________\n\nNgười nhận: {{FullName}}\nĐịa chỉ: {{Address}}\n')}
        />
        <RBtn
          icon={IconSend}
          title="Labels"
          onCmd={() => insertSnippet('[Nhãn thư: {{FullName}} — {{Company}} | {{Address}}]')}
        />
      </RGroup>
      <RGroup label="Mail Merge">
        <RBtn icon={IconSend} title="Start Merge" onCmd={() => setShowMergeModal(true)} />
        <RBtn icon={IconSend} title="Recipients" onCmd={() => setShowMergeModal(true)} />
      </RGroup>
      <RGroup label="Insert Merge Field">
        <div className="flex items-center gap-1 h-[52px] px-1">
          {['FullName', 'Address', 'Email', 'Company'].map(field => (
            <button
              key={field}
              onMouseDown={(e) => { e.preventDefault(); insertSnippet(`{{${field}}}`); }}
              className="px-2 py-1 text-[10px] rounded bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 font-mono"
            >
              {`{{${field}}}`}
            </button>
          ))}
        </div>
      </RGroup>
      <MailMergeModal isOpen={showMergeModal} onClose={() => setShowMergeModal(false)} />
    </>
  );
}
