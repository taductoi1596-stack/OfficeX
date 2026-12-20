/**
 * CompareDocsModal.tsx
 *
 * Side-by-side paragraph-level LCS diff comparing the current document
 * with a second loaded file (.txt, .md, .docx, .oxdoc) or pasted text.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileEngine } from '../file/FileEngine';
import { DocxParser } from '../file/DocxParser';
import { isEncryptedEnvelope } from '../utils/cryptoDoc';

type DiffRow = {
  type: 'same' | 'add' | 'remove';
  left?: string;
  right?: string;
  leftNum?: number;
  rightNum?: number;
};

function splitParagraphs(text: string): string[] {
  if (!text) return [];
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
}

/**
 * Paragraph-level Longest Common Subsequence (LCS) diff.
 * Caps exact DP table to keep UI responsive for extremely large documents.
 */
function computeParagraphDiff(oldText: string, newText: string): DiffRow[] {
  const a = splitParagraphs(oldText);
  const b = splitParagraphs(newText);
  const m = a.length;
  const n = b.length;

  if (m === 0 && n === 0) return [];
  if (m === 0) return b.map((line, i) => ({ type: 'add', right: line, rightNum: i + 1 }));
  if (n === 0) return a.map((line, i) => ({ type: 'remove', left: line, leftNum: i + 1 }));

  // Trim shared prefix and suffix to shrink DP table dramatically
  let start = 0;
  while (start < m && start < n && a[start] === b[start]) start++;

  let endA = m;
  let endB = n;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }

  const rows: DiffRow[] = [];
  for (let i = 0; i < start; i++) {
    rows.push({ type: 'same', left: a[i], right: b[i], leftNum: i + 1, rightNum: i + 1 });
  }

  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const mm = midA.length;
  const nn = midB.length;

  if (mm > 0 && nn > 0 && mm * nn <= 350000) {
    // Classic LCS DP table using Uint16Array/Int32Array
    const cols = nn + 1;
    const dp = new Int32Array((mm + 1) * cols);
    for (let i = mm - 1; i >= 0; i--) {
      for (let j = nn - 1; j >= 0; j--) {
        if (midA[i] === midB[j]) {
          dp[i * cols + j] = dp[(i + 1) * cols + (j + 1)] + 1;
        } else {
          const down = dp[(i + 1) * cols + j];
          const right = dp[i * cols + (j + 1)];
          dp[i * cols + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < mm && j < nn) {
      if (midA[i] === midB[j]) {
        rows.push({
          type: 'same',
          left: midA[i],
          right: midB[j],
          leftNum: start + i + 1,
          rightNum: start + j + 1,
        });
        i++;
        j++;
      } else if (dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)]) {
        rows.push({ type: 'remove', left: midA[i], leftNum: start + i + 1 });
        i++;
      } else {
        rows.push({ type: 'add', right: midB[j], rightNum: start + j + 1 });
        j++;
      }
    }
    while (i < mm) {
      rows.push({ type: 'remove', left: midA[i], leftNum: start + i + 1 });
      i++;
    }
    while (j < nn) {
      rows.push({ type: 'add', right: midB[j], rightNum: start + j + 1 });
      j++;
    }
  } else {
    // Fallback linear diff for huge documents
    const maxLen = Math.max(mm, nn);
    for (let k = 0; k < maxLen; k++) {
      if (k < mm && k < nn && midA[k] === midB[k]) {
        rows.push({
          type: 'same',
          left: midA[k],
          right: midB[k],
          leftNum: start + k + 1,
          rightNum: start + k + 1,
        });
      } else {
        if (k < mm) rows.push({ type: 'remove', left: midA[k], leftNum: start + k + 1 });
        if (k < nn) rows.push({ type: 'add', right: midB[k], rightNum: start + k + 1 });
      }
    }
  }

  for (let i = 0; i < m - endA; i++) {
    rows.push({
      type: 'same',
      left: a[endA + i],
      right: b[endB + i],
      leftNum: endA + i + 1,
      rightNum: endB + i + 1,
    });
  }

  return rows;
}

export function CompareDocsModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [originalText, setOriginalText] = useState('');
  const [compareText, setCompareText] = useState('');
  const [compareName, setCompareName] = useState('Văn bản so sánh');
  const [onlyChanges, setOnlyChanges] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setOriginalText(FileEngine.getFullDocumentText() || '');
      setErrorMsg(null);
    }
  }, [isOpen]);

  const diffRows = useMemo(
    () => computeParagraphDiff(originalText, compareText),
    [originalText, compareText]
  );

  const stats = useMemo(() => {
    let added = 0;
    let removed = 0;
    let same = 0;
    for (const r of diffRows) {
      if (r.type === 'add') added++;
      else if (r.type === 'remove') removed++;
      else same++;
    }
    return { added, removed, same, total: diffRows.length };
  }, [diffRows]);

  const visibleRows = onlyChanges ? diffRows.filter((r) => r.type !== 'same') : diffRows;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setLoadingFile(true);
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.docx')) {
        const buf = await file.arrayBuffer();
        const docModel = await DocxParser.parse(buf);
        const extracted = (docModel?.paras || [])
          .map((p: any) => (p.runs || []).map((r: any) => r.text || '').join(''))
          .join('\n');
        setCompareText(extracted);
        setCompareName(file.name);
      } else {
        const raw = await file.text();
        if (isEncryptedEnvelope(raw)) {
          setErrorMsg('Tệp .oxdoc này đã được mã hóa mật khẩu. Vui lòng mở & giải mã trước khi so sánh.');
          return;
        }
        if (raw.trim().startsWith('{') && raw.includes('"paras"')) {
          try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed.paras)) {
              const extracted = parsed.paras
                .map((p: any) => (p.runs || []).map((r: any) => r.text || '').join(''))
                .join('\n');
              setCompareText(extracted);
              setCompareName(file.name);
              return;
            }
          } catch {}
        }
        setCompareText(raw);
        setCompareName(file.name);
      }
    } catch (err: any) {
      setErrorMsg(`Không thể đọc tệp "${file.name}": ${err?.message || 'Lỗi không xác định'}`);
    } finally {
      setLoadingFile(false);
    }
  };

  if (!isOpen) return null;

  const currentDocName = FileEngine.getCurrentFile()?.name || 'Tài liệu hiện tại';

  return (
    <div
      className="fixed inset-0 z-[9999] bg-black/50 flex items-center justify-center p-4 no-print"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl w-full max-w-5xl max-h-[88vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between bg-slate-50 dark:bg-slate-800/80">
          <div>
            <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">
              So sánh 2 tài liệu (Paragraph LCS Diff)
            </h2>
            <p className="text-[11px] text-slate-500">
              So sánh tài liệu hiện tại với tệp .txt / .docx / .oxdoc khác hoặc văn bản dán trực tiếp.
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-red-500 text-lg leading-none px-2 py-1"
            title="Đóng"
          >
            ×
          </button>
        </div>

        {/* Input controls */}
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-700 grid grid-cols-1 md:grid-cols-2 gap-3 bg-white dark:bg-slate-900">
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Bản gốc: {currentDocName}
              </span>
              <button
                onClick={() => setOriginalText(FileEngine.getFullDocumentText() || '')}
                className="text-blue-600 hover:underline text-[10px]"
              >
                Tải lại từ trình soạn thảo
              </button>
            </div>
            <textarea
              value={originalText}
              onChange={(e) => setOriginalText(e.target.value)}
              rows={3}
              placeholder="Nội dung tài liệu hiện tại..."
              className="w-full text-[11px] p-2 border border-slate-300 dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500 resize-none font-mono"
            />
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-700 dark:text-slate-200 truncate max-w-[240px]">
                Bản so sánh: {compareName}
              </span>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,.docx,.oxdoc"
                  className="hidden"
                  onChange={handleFileChange}
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={loadingFile}
                  className="px-2 py-0.5 rounded bg-blue-600 text-white hover:bg-blue-700 text-[10px] font-medium disabled:opacity-50"
                >
                  {loadingFile ? 'Đang đọc...' : '📂 Chọn tệp (.txt/.docx)'}
                </button>
              </div>
            </div>
            <textarea
              value={compareText}
              onChange={(e) => {
                setCompareText(e.target.value);
                if (compareName !== 'Văn bản dán') setCompareName('Văn bản dán');
              }}
              rows={3}
              placeholder="Dán nội dung bản thứ 2 vào đây hoặc nhấn Chọn tệp..."
              className="w-full text-[11px] p-2 border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500 resize-none font-mono"
            />
          </div>
        </div>

        {errorMsg && (
          <div className="mx-5 mt-2 px-3 py-2 rounded border border-red-200 bg-red-50 text-red-700 text-xs">
            {errorMsg}
          </div>
        )}

        {/* Summary bar */}
        <div className="px-5 py-2 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-800/50 text-[11px]">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
              + {stats.added} thêm mới
            </span>
            <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-semibold">
              − {stats.removed} đã xóa
            </span>
            <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-semibold">
              = {stats.same} không đổi
            </span>
          </div>
          <label className="flex items-center gap-1.5 cursor-pointer text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={onlyChanges}
              onChange={(e) => setOnlyChanges(e.target.checked)}
              className="accent-blue-600"
            />
            Chỉ hiện đoạn thay đổi
          </label>
        </div>

        {/* Side-by-side diff view */}
        <div className="flex-1 overflow-y-auto bg-white dark:bg-slate-900">
          {visibleRows.length === 0 ? (
            <div className="text-center text-slate-400 text-xs py-16">
              {compareText === '' && originalText === ''
                ? 'Hãy nhập hoặc chọn tệp để bắt đầu so sánh.'
                : onlyChanges
                  ? 'Không có sự khác biệt nào giữa 2 tài liệu.'
                  : 'Không có nội dung để hiển thị.'}
            </div>
          ) : (
            <div className="w-full text-xs font-mono">
              <div className="grid grid-cols-2 sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[10px] font-sans font-semibold text-slate-600 dark:text-slate-300 uppercase">
                <div className="px-3 py-1.5 border-r border-slate-200 dark:border-slate-700 truncate">
                  Bản gốc — {currentDocName}
                </div>
                <div className="px-3 py-1.5 truncate">
                  Bản so sánh — {compareName}
                </div>
              </div>
              {visibleRows.map((row, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-2 border-b border-slate-100 dark:border-slate-800"
                >
                  {/* Left cell */}
                  <div
                    className={`px-3 py-1.5 border-r border-slate-200 dark:border-slate-700 flex gap-2 whitespace-pre-wrap break-words ${
                      row.type === 'remove'
                        ? 'bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 line-through'
                        : row.type === 'add'
                          ? 'bg-slate-50/60 dark:bg-slate-900/40 text-slate-300'
                          : 'text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <span className="w-7 shrink-0 text-[10px] text-slate-400 select-none text-right no-underline">
                      {row.leftNum ?? ''}
                    </span>
                    <span className="flex-1 min-w-0">
                      {row.type === 'remove' ? (row.left || '␣') : row.type === 'same' ? (row.left || ' ') : ''}
                    </span>
                  </div>

                  {/* Right cell */}
                  <div
                    className={`px-3 py-1.5 flex gap-2 whitespace-pre-wrap break-words ${
                      row.type === 'add'
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                        : row.type === 'remove'
                          ? 'bg-slate-50/60 dark:bg-slate-900/40 text-slate-300'
                          : 'text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <span className="w-7 shrink-0 text-[10px] text-slate-400 select-none text-right">
                      {row.rightNum ?? ''}
                    </span>
                    <span className="flex-1 min-w-0">
                      {row.type === 'add' ? (row.right || '␣') : row.type === 'same' ? (row.right || ' ') : ''}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
