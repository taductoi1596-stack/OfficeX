import React, { useEffect, useRef, useState } from 'react';
import { Bot, Send, Sparkles, X } from 'lucide-react';
import { PlatformBridge } from '../bridge/PlatformBridge';

interface AiBottomSheetProps {
  open: boolean;
  appId: 'word' | 'excel' | 'powerpoint' | 'ai';
  contextText?: string;
  onClose: () => void;
  onRequireLicense: () => void;
}

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
  isError?: boolean;
  isWelcome?: boolean;
}

const WELCOME_MSG: ChatMsg = {
  role: 'assistant',
  content: 'Xin chào! Tôi là Talos AI. Bạn cần soạn thảo, tóm tắt, dịch thuật hay phân tích dữ liệu gì?',
  isWelcome: true,
};

const QUICK_PROMPTS = [
  'Tóm tắt nội dung ngắn gọn',
  'Viết lại văn phong chuyên nghiệp hơn',
  'Dịch sang tiếng Anh chuẩn',
  'Gợi ý 3 ý tưởng cải thiện',
];

export default function AiBottomSheet({
  open,
  appId,
  contextText,
  onClose,
  onRequireLicense,
}: AiBottomSheetProps) {
  const [messages, setMessages] = useState<ChatMsg[]>([WELCOME_MSG]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const reqGenRef = useRef(0);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      reqGenRef.current += 1;
      setLoading(false);
    }
  }, [open]);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages, loading]);

  if (!open) return null;

  const send = async (text: string) => {
    const clean = text.trim();
    if (!clean || loading) return;

    const gen = ++reqGenRef.current;
    const fullUserMsg = contextText
      ? `${clean}\n\n---\nNgữ cảnh hiện tại:\n${contextText.slice(0, 1500)}`
      : clean;

    const historyForApi = messages
      .filter((m) => !m.isError && !m.isWelcome)
      .slice(-6)
      .map(({ role, content }) => ({ role, content }));

    setMessages((prev) => [...prev, { role: 'user', content: clean }]);
    setInput('');
    setLoading(true);

    try {
      const res = await PlatformBridge.ai.chat(appId, [
        { role: 'system', content: 'Bạn là trợ lý văn phòng Talos AI. Trả lời rõ ràng, ngắn gọn bằng tiếng Việt.' },
        ...historyForApi,
        { role: 'user', content: fullUserMsg },
      ]);
      if (gen !== reqGenRef.current) return;
      setMessages((prev) => [...prev, { role: 'assistant', content: res.reply || '(Không có phản hồi)' }]);
    } catch (err: any) {
      if (gen !== reqGenRef.current) return;
      if (String(err?.message || '').includes('LICENSE_REQUIRED') || err?.status === 403) {
        onClose();
        onRequireLicense();
        return;
      }
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: `Không thể kết nối AI server: ${err?.message || 'Thử lại sau.'}`, isError: true },
      ]);
    } finally {
      if (gen === reqGenRef.current) setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/60 backdrop-blur-sm">
      <div className="bg-[#111827] border-t border-slate-700/80 rounded-t-3xl h-[82vh] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src="./icons/ai.png" alt="Talos AI" className="w-8 h-8 rounded-xl" />
            <div>
              <div className="text-sm font-bold text-white flex items-center gap-1.5">
                Talos AI <Sparkles className="w-3.5 h-3.5 text-purple-400" />
              </div>
              <div className="text-[11px] text-slate-400">Trợ lý AI qua server HTTPS bảo mật</div>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-full bg-slate-800 text-slate-300">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick prompts */}
        <div className="px-3 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar border-b border-slate-800/70">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              onClick={() => send(q)}
              className="px-3 py-1.5 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-200 text-xs whitespace-nowrap shrink-0"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-blue-600 text-white rounded-br-sm'
                    : m.isError
                      ? 'bg-red-500/15 text-red-200 rounded-bl-sm border border-red-500/30'
                      : 'bg-slate-800 text-slate-100 rounded-bl-sm border border-slate-700/60'
                }`}
              >
                {m.role === 'assistant' && (
                  <div className={`flex items-center gap-1 text-[10px] mb-1 font-semibold ${m.isError ? 'text-red-300' : 'text-purple-300'}`}>
                    <Bot className="w-3 h-3" /> Talos AI
                  </div>
                )}
                {m.content}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="bg-slate-800 border border-slate-700/60 text-slate-300 text-xs rounded-2xl px-3.5 py-2.5 animate-pulse">
                Đang suy nghĩ...
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div className="safe-bottom px-3 py-2.5 border-t border-slate-800 flex items-center gap-2 bg-[#0f172a]">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') send(input);
            }}
            placeholder="Nhập yêu cầu cho Talos AI..."
            className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-purple-500"
          />
          <button
            onClick={() => send(input)}
            disabled={loading || !input.trim()}
            className="p-2.5 rounded-xl bg-purple-600 text-white disabled:opacity-40"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
