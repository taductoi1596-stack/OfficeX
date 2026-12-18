import React from 'react';
import { RGroup, RBtn } from '../SharedComponents';
import { IconFormatPainter, IconBot, IconFileText } from '@officex/icons';
import { CommandDispatcher } from '../CommandDispatcher';
import { FileEngine } from '../file/FileEngine';

export function DeveloperRibbon() {
  const inspectDocXml = () => {
    const html = FileEngine.getDocumentContent?.() || '';
    alert(`Cấu trúc tài liệu hiện tại (${html.length} ký tự).\nSử dụng Xuất DOCX để xem gói OpenXML chuẩn.`);
  };

  return (
    <>
      <RGroup label="Code">
        <RBtn icon={IconFormatPainter} title="Visual Basic / Inspector" onCmd={() => CommandDispatcher.dispatch('WORD.STYLEINSPECTOR.TOGGLE')} />
        <RBtn icon={IconBot} title="Macros / AI Script" onCmd={() => CommandDispatcher.dispatch('WORD.AI.CHAT.OPEN')} />
      </RGroup>
      <RGroup label="Add-ins">
        <RBtn icon={IconFileText} title="Inspect OpenXML" onCmd={inspectDocXml} />
      </RGroup>
    </>
  );
}
