import React from 'react';
import { RGroup, RBtn } from '../SharedComponents';
import { IconSend } from '@officex/icons';
import { EditorAPI } from '../editorApi';

export function MailingsRibbon() {
  const insertSnippet = (txt: string) => {
    EditorAPI.getLegacy()?.insertTextAtSelection?.(txt);
  };

  return (
    <>
      <RGroup label="Create">
        <RBtn icon={IconSend} title="Envelopes" onCmd={() => insertSnippet('Người gửi: _______________\nĐịa chỉ: _______________\n\nNgười nhận: {{FullName}}\nĐịa chỉ: {{Address}}\n')} />
        <RBtn icon={IconSend} title="Labels" onCmd={() => insertSnippet('[Nhãn thư: {{FullName}} - {{Company}}]')} />
      </RGroup>
      <RGroup label="Start Mail Merge">
        <RBtn icon={IconSend} title="Start Mail Merge" onCmd={() => insertSnippet('Kính gửi {{FullName}},\n')} />
        <RBtn icon={IconSend} title="Select Recipients" onCmd={() => insertSnippet('{{Email}}')} />
      </RGroup>
    </>
  );
}
