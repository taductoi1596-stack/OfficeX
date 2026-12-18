import React from 'react';
import { RGroup, RBtn } from '../SharedComponents';
import { IconBot, IconSearch, IconUser } from '@officex/icons';
import { CommandDispatcher } from '../CommandDispatcher';

export function HelpRibbon() {
  const showShortcuts = () => {
    alert(
      'Phím tắt Talos Word:\n' +
      '• Ctrl+S: Lưu · Ctrl+P: In · Ctrl+F: Tìm kiếm\n' +
      '• Ctrl+B/I/U: Đậm / Nghiêng / Gạch chân\n' +
      '• Ctrl+Z / Ctrl+Y: Hoàn tác / Làm lại\n' +
      '• Ctrl+L/E/R/J: Căn lề Trái / Giữa / Phải / Đều'
    );
  };

  return (
    <>
      <RGroup label="Help">
        <RBtn icon={IconBot} title="Help" onCmd={showShortcuts} />
        <RBtn icon={IconSearch} title="Training" onCmd={() => CommandDispatcher.dispatch('WORD.AI.CHAT.OPEN')} />
        <RBtn icon={IconUser} title="Feedback" onCmd={() => alert('Cảm ơn bạn đã sử dụng Talos Office! Vui lòng gửi phản hồi qua Cài đặt -> Giới thiệu.')} />
        <RBtn icon={IconBot} title="Support" onCmd={() => CommandDispatcher.dispatch('WORD.AI.CHAT.OPEN')} />
      </RGroup>
      <RGroup label="About">
        <RBtn icon={IconBot} title="About" onCmd={() => alert('Talos Word — Bộ soạn thảo văn phòng thông minh thuộc hệ sinh thái T&L Ecosystem.')} />
      </RGroup>
    </>
  );
}
