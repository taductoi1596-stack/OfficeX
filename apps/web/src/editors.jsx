import React, { useMemo, useRef, useState } from 'react';

const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'poster', 'xlink:href']);

function isSafeHtmlUrl(rawUrl) {
  const cleaned = String(rawUrl ?? '').replace(/[\u0000-\u0020]+/g, '');
  if (!cleaned) return false;
  if (/^#/.test(cleaned)) return true;
  if (/^\/(?!\/)/.test(cleaned)) return true;
  if (/^mailto:/i.test(cleaned)) return true;
  if (/^https?:\/\//i.test(cleaned)) return true;
  if (/^data:image\/(png|jpeg|gif|webp);base64,/i.test(cleaned)) return true;
  return false;
}

function sanitizeWordHtml(html) {
  if (!html) return '<p></p>';
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  doc
    .querySelectorAll('script,style,iframe,object,embed,svg,math,base,meta,link,form,template,noscript')
    .forEach((el) => el.remove());
  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || name === 'style') {
        el.removeAttribute(attr.name);
        continue;
      }
      if (name === 'srcset') {
        const candidates = String(attr.value || '')
          .split(',')
          .map((part) => part.trim())
          .filter(Boolean);
        const allSafe = candidates.length > 0 && candidates.every((part) => {
          const urlToken = part.split(/\s+/)[0] || '';
          return isSafeHtmlUrl(urlToken);
        });
        if (!allSafe) el.removeAttribute(attr.name);
        continue;
      }
      if (URL_ATTRS.has(name) && !isSafeHtmlUrl(attr.value)) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return doc.body.innerHTML || '<p></p>';
}

function colIndexToName(colIndex) {
  let n = colIndex + 1;
  let name = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

const MAX_FORMULA_DEPTH = 32;

function evalSimpleFormula(raw, grid, visited = new Set(), depth = 0) {
  if (typeof raw !== 'string' || !raw.startsWith('=')) return raw ?? '';
  if (depth > MAX_FORMULA_DEPTH) return '#REF!';
  const expr = raw.slice(1).trim().toUpperCase();
  const toRC = (ref) => {
    const m = /^([A-Z]+)(\d+)$/.exec(ref.trim());
    if (!m) return null;
    let c = 0;
    for (let i = 0; i < m[1].length; i++) c = c * 26 + (m[1].charCodeAt(i) - 64);
    return [parseInt(m[2], 10) - 1, c - 1];
  };
  const rangeNums = (arg) => {
    const parts = arg.split(':');
    const a = toRC(parts[0]);
    const b = parts[1] ? toRC(parts[1]) : a;
    if (!a || !b) return { nums: [], error: null };
    const maxRowIdx = grid.length - 1;
    if (maxRowIdx < 0) return { nums: [], error: null };
    const rMin = Math.max(0, Math.min(a[0], b[0]));
    const rMax = Math.min(maxRowIdx, Math.max(a[0], b[0]));
    const nums = [];
    for (let r = rMin; r <= rMax; r++) {
      const row = grid[r];
      if (!Array.isArray(row) || row.length === 0) continue;
      const cMin = Math.max(0, Math.min(a[1], b[1]));
      const cMax = Math.min(row.length - 1, Math.max(a[1], b[1]));
      for (let c = cMin; c <= cMax; c++) {
        const key = `${r},${c}`;
        if (visited.has(key)) return { nums: [], error: '#REF!' };
        const v = String(row[c] ?? '');
        let resolved = v;
        if (v.startsWith('=')) {
          const nextVisited = new Set(visited);
          nextVisited.add(key);
          resolved = evalSimpleFormula(v, grid, nextVisited, depth + 1);
          if (resolved === '#REF!') return { nums: [], error: '#REF!' };
        }
        const n = Number(resolved);
        if (resolved !== '' && Number.isFinite(n)) nums.push(n);
      }
    }
    return { nums, error: null };
  };
  const fnMatch = /^(SUM|AVG|AVERAGE|MIN|MAX|COUNT)\(([^)]+)\)$/.exec(expr);
  if (fnMatch) {
    const { nums, error } = rangeNums(fnMatch[2]);
    if (error) return error;
    if (fnMatch[1] === 'SUM') return String(nums.reduce((a, b) => a + b, 0));
    if (fnMatch[1] === 'COUNT') return String(nums.length);
    if (nums.length === 0) return '0';
    if (fnMatch[1] === 'MIN') return String(Math.min(...nums));
    if (fnMatch[1] === 'MAX') return String(Math.max(...nums));
    return String(Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100);
  }
  return raw;
}

export function WordWebEditor({ doc, onSave, onShare, onBack, saving }) {
  const editorRef = useRef(null);
  const [title, setTitle] = useState(doc.title || 'Tài liệu Word');
  const initialHtml = useMemo(() => sanitizeWordHtml(doc.content?.html || '<h1>Tiêu đề tài liệu</h1><p>Bắt đầu soạn thảo...</p>'), [doc.id]);

  const cmd = (command, value) => {
    document.execCommand(command, false, value);
    editorRef.current?.focus();
  };

  const handleSave = () => {
    const html = sanitizeWordHtml(editorRef.current?.innerHTML || '');
    onSave(title.trim() || 'Tài liệu Word', { format: 'talos_web_v1', html });
  };

  return (
    <div className="editor-wrap">
      <div className="editor-toolbar">
        <button className="btn btn-sm" onClick={onBack}>← Tài liệu</button>
        <input className="input" style={{ width: 220, padding: '5px 10px' }} value={title} onChange={(e) => setTitle(e.target.value)} />
        <button className="btn btn-sm" onClick={() => cmd('bold')}><b>B</b></button>
        <button className="btn btn-sm" onClick={() => cmd('italic')}><i>I</i></button>
        <button className="btn btn-sm" onClick={() => cmd('underline')}><u>U</u></button>
        <button className="btn btn-sm" onClick={() => cmd('formatBlock', 'h1')}>H1</button>
        <button className="btn btn-sm" onClick={() => cmd('formatBlock', 'h2')}>H2</button>
        <button className="btn btn-sm" onClick={() => cmd('insertUnorderedList')}>• List</button>
        <button className="btn btn-sm" onClick={() => cmd('justifyLeft')}>Trái</button>
        <button className="btn btn-sm" onClick={() => cmd('justifyCenter')}>Giữa</button>
        <button className="btn btn-sm" onClick={() => window.print()}>In / PDF</button>
        <div style={{ flex: 1 }} />
        <button className="btn btn-sm" onClick={onShare}>Chia sẻ</button>
        <button className="btn btn-primary btn-sm" onClick={handleSave} disabled={saving}>
          {saving ? 'Đang lưu...' : 'Lưu Cloud'}
        </button>
      </div>
      <div
        ref={editorRef}
        className="word-page"
        contentEditable
        suppressContentEditableWarning
        dangerouslySetInnerHTML={{ __html: initialHtml }}
      />
    </div>
  );
}

export function ExcelWebEditor({ doc, onSave, onShare, onBack, saving }) {
  const [title, setTitle] = useState(doc.title || 'Bảng tính Excel');
  const [rows, setRows] = useState(() => {
    const src = doc.content?.sheets?.[0]?.rows || doc.content?.rows;
    if (Array.isArray(src) && src.length > 0) return src.map((r) => [...r]);
    return Array.from({ length: 18 }, (_, r) =>
      Array.from({ length: 8 }, (_, c) => (r === 0 ? `Cột ${colIndexToName(c)}` : ''))
    );
  });
  const [focusCell, setFocusCell] = useState(null);

  const setCell = (r, c, val) => {
    setRows((prev) => {
      const next = prev.map((row) => [...row]);
      next[r][c] = val;
      return next;
    });
  };

  const handleSave = () => {
    onSave(title.trim() || 'Bảng tính Excel', {
      format: 'talos_web_v1',
      sheets: [{ name: 'Sheet1', rows }],
    });
  };

  return (
    <div className="editor-wrap">
      <div className="editor-toolbar">
        <button className="btn btn-sm" onClick={onBack}>← Tài liệu</button>
        <input className="input" style={{ width: 220, padding: '5px 10px' }} value={title} onChange={(e) => setTitle(e.target.value)} />
        <button className="btn btn-sm" onClick={() => setRows((p) => [...p, Array(p[0]?.length || 8).fill('')])}>+ Dòng</button>
        <button className="btn btn-sm" onClick={() => setRows((p) => p.map((r) => [...r, '']))}>+ Cột</button>
        <span className="muted">Hỗ trợ: =SUM(A2:A5), =AVG(...), =MIN(...), =MAX(...), =COUNT(...)</span>
        <div style={{ flex: 1 }} />
        <button className="btn btn-sm" onClick={onShare}>Chia sẻ</button>
        <button className="btn btn-primary btn-sm" onClick={handleSave} disabled={saving}>
          {saving ? 'Đang lưu...' : 'Lưu Cloud'}
        </button>
      </div>
      <div className="excel-grid-wrap">
        <table className="excel-table">
          <thead>
            <tr>
              <th style={{ minWidth: 44 }}>#</th>
              {(rows[0] || []).map((_, c) => (
                <th key={c}>{colIndexToName(c)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                <th style={{ minWidth: 44 }}>{r + 1}</th>
                {row.map((val, c) => {
                  const focused = focusCell && focusCell[0] === r && focusCell[1] === c;
                  const display = focused ? val : evalSimpleFormula(val, rows, new Set([`${r},${c}`]), 0);
                  return (
                    <td key={c}>
                      <input
                        value={display}
                        onFocus={() => setFocusCell([r, c])}
                        onBlur={() => setFocusCell(null)}
                        onChange={(e) => setCell(r, c, e.target.value)}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const SLIDE_GRADIENTS = [
  'linear-gradient(135deg, #1e3a8a, #0284c7)',
  'linear-gradient(135deg, #064e3b, #10b981)',
  'linear-gradient(135deg, #4c1d95, #8b5cf6)',
  'linear-gradient(135deg, #0f172a, #334155)',
  'linear-gradient(135deg, #7c2d12, #ea580c)',
];

export function PptWebEditor({ doc, onSave, onShare, onBack, saving }) {
  const [title, setTitle] = useState(doc.title || 'Bài thuyết trình');
  const [slides, setSlides] = useState(() => {
    const src = doc.content?.slides;
    if (Array.isArray(src) && src.length > 0) {
      return src.map((s, idx) => {
        if (typeof s?.title === 'string' || typeof s?.body === 'string') {
          return {
            id: s.id || `s${idx + 1}`,
            title: s.title || '',
            body: s.body || '',
            bg: s.bg || s.background || SLIDE_GRADIENTS[idx % SLIDE_GRADIENTS.length],
          };
        }
        const texts = Array.isArray(s?.shapes)
          ? s.shapes.map((sh) => sh?.content).filter((t) => typeof t === 'string' && t.trim())
          : [];
        return {
          id: s?.id || `s${idx + 1}`,
          title: texts[0] || `Slide ${idx + 1}`,
          body: texts.slice(1).join('\n'),
          bg: s?.bg || s?.background || SLIDE_GRADIENTS[idx % SLIDE_GRADIENTS.length],
        };
      });
    }
    return [{ id: 's1', title: 'Tiêu đề bài thuyết trình', body: '• Nội dung chính 1\n• Nội dung chính 2', bg: SLIDE_GRADIENTS[0] }];
  });
  const [activeIdx, setActiveIdx] = useState(0);
  const [presenting, setPresenting] = useState(false);

  const cur = slides[activeIdx] || slides[0];
  const patchSlide = (patch) => {
    setSlides((prev) => prev.map((s, i) => (i === activeIdx ? { ...s, ...patch } : s)));
  };

  const handleSave = () => {
    onSave(title.trim() || 'Bài thuyết trình', { format: 'talos_web_v1', slides });
  };

  return (
    <div className="editor-wrap">
      <div className="editor-toolbar">
        <button className="btn btn-sm" onClick={onBack}>← Tài liệu</button>
        <input className="input" style={{ width: 220, padding: '5px 10px' }} value={title} onChange={(e) => setTitle(e.target.value)} />
        <button
          className="btn btn-sm"
          onClick={() => {
            const next = [...slides, { id: `s${Date.now()}`, title: `Slide ${slides.length + 1}`, body: '• Nhập nội dung...', bg: SLIDE_GRADIENTS[slides.length % SLIDE_GRADIENTS.length] }];
            setSlides(next);
            setActiveIdx(next.length - 1);
          }}
        >
          + Slide
        </button>
        <button className="btn btn-sm" onClick={() => setPresenting(true)}>▶ Trình chiếu</button>
        <div style={{ flex: 1 }} />
        <button className="btn btn-sm" onClick={onShare}>Chia sẻ</button>
        <button className="btn btn-primary btn-sm" onClick={handleSave} disabled={saving}>
          {saving ? 'Đang lưu...' : 'Lưu Cloud'}
        </button>
      </div>

      <div className="ppt-workspace">
        <div>
          {slides.map((s, i) => (
            <div
              key={s.id || i}
              className={`ppt-slide-thumb ${i === activeIdx ? 'active' : ''}`}
              style={{ background: s.bg || SLIDE_GRADIENTS[0] }}
              onClick={() => setActiveIdx(i)}
            >
              <div style={{ fontSize: 11, opacity: 0.7 }}>Slide {i + 1}</div>
              <div style={{ fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.title}</div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="ppt-stage" style={{ background: cur?.bg || SLIDE_GRADIENTS[0], color: '#fff' }}>
            <input
              value={cur?.title || ''}
              onChange={(e) => patchSlide({ title: e.target.value })}
              style={{ background: 'transparent', border: 0, color: '#fff', fontSize: 34, fontWeight: 800, outline: 'none', marginBottom: 16 }}
            />
            <textarea
              value={cur?.body || ''}
              onChange={(e) => patchSlide({ body: e.target.value })}
              rows={6}
              style={{ background: 'transparent', border: 0, color: '#e2e8f0', fontSize: 20, outline: 'none', resize: 'none', lineHeight: 1.5 }}
            />
          </div>
          <div className="row" style={{ justifyContent: 'center' }}>
            {SLIDE_GRADIENTS.map((g, i) => (
              <button
                key={i}
                onClick={() => patchSlide({ bg: g })}
                style={{ width: 28, height: 28, borderRadius: 8, border: cur?.bg === g ? '2px solid #fff' : '1px solid #475569', background: g, cursor: 'pointer' }}
              />
            ))}
            {slides.length > 1 && (
              <button
                className="btn btn-danger btn-sm"
                onClick={() => {
                  setSlides((p) => p.filter((_, i) => i !== activeIdx));
                  setActiveIdx((i) => Math.max(0, i - 1));
                }}
              >
                Xóa slide
              </button>
            )}
          </div>
        </div>
      </div>

      {presenting && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 80, background: cur?.bg || '#0f172a', color: '#fff', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 64 }}
          onClick={() => setActiveIdx((i) => (i + 1) % slides.length)}
        >
          <h1 style={{ fontSize: 48, margin: '0 0 24px' }}>{cur?.title}</h1>
          <div style={{ fontSize: 26, whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>{cur?.body}</div>
          <button
            className="btn btn-sm"
            style={{ position: 'fixed', top: 18, right: 18 }}
            onClick={(e) => { e.stopPropagation(); setPresenting(false); }}
          >
            Thoát ({activeIdx + 1}/{slides.length})
          </button>
        </div>
      )}
    </div>
  );
}
