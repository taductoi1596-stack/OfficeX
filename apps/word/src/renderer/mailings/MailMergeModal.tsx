import React, { useMemo, useState } from 'react';
import { EditorAPI } from '../editorApi';
import { FileEngine } from '../file/FileEngine';

const SAMPLE_CSV = `FullName,Address,Email,Company
Nguyen Van An,123 Le Loi Q1 TP.HCM,an.nguyen@example.com,Cong ty ABC
Tran Thi Binh,45 Nguyen Hue Da Nang,binh.tran@example.com,Cong ty XYZ
Le Hoang Minh,78 Tran Hung Dao Ha Noi,minh.le@example.com,Tap doan Minh Phat`;

function parseCsv(raw: string): { headers: string[]; rows: Record<string, string>[] } {
  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (inQuotes) {
      if (ch === '"') {
        if (raw[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\r') {
        if (raw[i + 1] === '\n') i++;
        row.push(field.trim());
        field = '';
        if (row.some(cell => cell.length > 0)) records.push(row);
        row = [];
      } else if (ch === '\n') {
        row.push(field.trim());
        field = '';
        if (row.some(cell => cell.length > 0)) records.push(row);
        row = [];
      } else {
        field += ch;
      }
    }
  }
  row.push(field.trim());
  if (row.some(cell => cell.length > 0)) records.push(row);

  if (records.length < 1) return { headers: [], rows: [] };
  const headers = records[0].filter(Boolean);
  const rows = records.slice(1).map(vals => {
    const rec: Record<string, string> = {};
    headers.forEach((h, i) => { rec[h] = vals[i] ?? ''; });
    return rec;
  });
  return { headers, rows };
}

function applyMerge(template: string, row: Record<string, string>): string {
  const map: Record<string, string> = {};
  Object.keys(row).forEach(k => { map[k.toLowerCase().trim()] = row[k]; });
  return template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_match, key) => {
    const found = map[String(key).toLowerCase().trim()];
    return found !== undefined ? found : `{{${key}}}`;
  });
}

export function MailMergeModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [recordIdx, setRecordIdx] = useState(0);
  const [customTemplate, setCustomTemplate] = useState('');
  const [templateRev, setTemplateRev] = useState(0);

  const { headers, rows } = useMemo(() => parseCsv(csvText), [csvText]);
  const docTemplate = useMemo(() => {
    if (customTemplate.trim()) return customTemplate;
    const t = FileEngine.getFullDocumentText();
    return t && t.includes('{{') ? t : 'Kính gửi {{FullName}},\n\nĐịa chỉ: {{Address}}\nEmail: {{Email}}\nĐơn vị: {{Company}}\n\nTrân trọng!';
  }, [isOpen, customTemplate, templateRev]);

  if (!isOpen) return null;

  const safeIdx = Math.min(Math.max(0, recordIdx), Math.max(0, rows.length - 1));
  const currentRow = rows[safeIdx];
  const previewText = currentRow ? applyMerge(docTemplate, currentRow) : docTemplate;

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
        setRecordIdx(0);
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const insertCurrent = () => {
    EditorAPI.getLegacy()?.insertTextAtSelection?.(previewText + '\n');
    onClose();
  };

  const insertAll = () => {
    if (rows.length === 0) return;
    const merged = rows.map(r => applyMerge(docTemplate, r)).join('\n\n────────────────────────\n\n');
    EditorAPI.getLegacy()?.insertTextAtSelection?.(merged + '\n');
    onClose();
  };

  const replaceDocumentAll = () => {
    if (rows.length === 0) return;
    const merged = rows.map(r => applyMerge(docTemplate, r)).join('\n\n────────────────────────\n\n');
    EditorAPI.getLegacy()?.setContent?.(merged);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-black/50 flex items-center justify-center p-4 no-print">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden font-sans">
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 bg-[#2b579a] text-white">
          <div className="font-semibold text-sm">Trộn thư (Mail Merge)</div>
          <button onClick={onClose} className="hover:bg-white/20 rounded px-2 py-0.5 text-sm">✕</button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 flex flex-col gap-4 text-xs text-slate-800">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="font-semibold text-slate-700">1. Danh sách người nhận (CSV):</label>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => { setCsvText(SAMPLE_CSV); setRecordIdx(0); }}
                  className="px-2 py-1 rounded border border-slate-300 hover:bg-slate-100 text-[11px]"
                >
                  Dùng dữ liệu mẫu
                </button>
                <label className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 border border-slate-300 cursor-pointer text-[11px]">
                  Tải file .CSV
                  <input type="file" accept=".csv,.txt" onChange={handleUpload} className="hidden" />
                </label>
              </div>
            </div>
            <textarea
              value={csvText}
              onChange={(e) => { setCsvText(e.target.value); setRecordIdx(0); }}
              rows={5}
              className="w-full p-2.5 border border-slate-300 rounded font-mono text-[11px] outline-none focus:border-blue-500"
              placeholder="FullName,Address,Email,..."
            />
            {headers.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                <span className="text-[11px] text-slate-500">Chèn trường:</span>
                {headers.map(h => (
                  <button
                    key={h}
                    onClick={() => {
                      EditorAPI.getLegacy()?.insertTextAtSelection?.(`{{${h}}}`);
                      setTemplateRev(r => r + 1);
                    }}
                    className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 text-[10px] font-mono"
                    title={`Chèn {{${h}}} vào tài liệu`}
                  >
                    {`{{${h}}}`}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="font-semibold text-slate-700 block mb-1.5">2. Mẫu trộn (tự lấy nội dung tài liệu nếu có {'{{Field}}'}):</label>
            <textarea
              value={customTemplate}
              onChange={(e) => setCustomTemplate(e.target.value)}
              rows={4}
              placeholder={docTemplate}
              className="w-full p-2.5 border border-slate-300 rounded text-xs outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-semibold text-slate-700">
                3. Xem trước bản ghi {rows.length > 0 ? `${safeIdx + 1} / ${rows.length}` : '(0 bản ghi)'}
              </span>
              <div className="flex gap-1">
                <button
                  disabled={safeIdx <= 0}
                  onClick={() => setRecordIdx(i => Math.max(0, i - 1))}
                  className="px-2 py-0.5 rounded border border-slate-300 disabled:opacity-40 hover:bg-slate-100"
                >
                  ◀ Trước
                </button>
                <button
                  disabled={safeIdx >= rows.length - 1}
                  onClick={() => setRecordIdx(i => Math.min(rows.length - 1, i + 1))}
                  className="px-2 py-0.5 rounded border border-slate-300 disabled:opacity-40 hover:bg-slate-100"
                >
                  Sau ▶
                </button>
              </div>
            </div>
            <pre className="p-3 rounded-lg bg-slate-50 border border-slate-200 whitespace-pre-wrap font-sans text-xs text-slate-800 max-h-40 overflow-y-auto">
              {previewText}
            </pre>
          </div>
        </div>

        <div className="flex items-center justify-between px-5 py-3 border-t border-slate-200 bg-slate-50">
          <span className="text-[11px] text-slate-500">{rows.length} người nhận hợp lệ</span>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-xs">
              Đóng
            </button>
            <button
              onClick={insertCurrent}
              disabled={rows.length === 0}
              className="px-3 py-1.5 rounded bg-slate-700 text-white hover:bg-slate-800 disabled:opacity-40 text-xs font-medium"
            >
              Chèn bản ghi này
            </button>
            <button
              onClick={insertAll}
              disabled={rows.length === 0}
              className="px-3 py-1.5 rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 text-xs font-medium"
            >
              Chèn tất cả ({rows.length})
            </button>
            <button
              onClick={replaceDocumentAll}
              disabled={rows.length === 0}
              className="px-3 py-1.5 rounded bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40 text-xs font-medium"
            >
              Thay thế tài liệu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
