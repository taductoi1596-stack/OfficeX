import React, { useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@officex/ui';

export type PivotAgg = 'sum' | 'count' | 'avg';

export interface PivotTableConfig {
  range: string;
  locationType: 'new' | 'existing';
  location: string;
  rowColIndex: number;
  colColIndex: number | null;
  valueColIndex: number;
  agg: PivotAgg;
}

interface PivotTableDialogProps {
  onClose: () => void;
  defaultRange?: string;
  defaultLocation?: string;
  headers?: string[];
  onCreate?: (cfg: PivotTableConfig) => boolean | void;
}

export function PivotTableDialog({
  onClose,
  defaultRange = '',
  defaultLocation = 'F1',
  headers = [],
  onCreate,
}: PivotTableDialogProps) {
  const [range, setRange] = useState(defaultRange);
  const [locationType, setLocationType] = useState<'new' | 'existing'>('new');
  const [location, setLocation] = useState(defaultLocation);
  const [rowColIndex, setRowColIndex] = useState(0);
  const [colColIndex, setColColIndex] = useState<number | null>(null);
  const [valueColIndex, setValueColIndex] = useState(headers.length > 1 ? 1 : 0);
  const [agg, setAgg] = useState<PivotAgg>('sum');

  return (
    <div className="fixed inset-0 bg-black/20 z-50 flex items-center justify-center">
      <div className="bg-white border border-slate-300 shadow-xl w-[410px] flex flex-col text-sm text-[#333]">
        {/* Header */}
        <div className="flex justify-between items-center px-4 py-3 border-b border-slate-200">
          <h2 className="text-[15px] font-medium">Tạo PivotTable</h2>
          <button onClick={onClose} className="p-1 hover:bg-slate-100 rounded text-slate-500">
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="px-4 py-3 flex flex-col gap-3.5">
          <div>
            <div className="mb-1.5 font-medium text-[12px] text-slate-600">Chọn dữ liệu bạn muốn phân tích</div>
            <div className="flex items-center gap-2 pl-2">
              <label className="min-w-[85px] text-right text-[12px]">Bảng/Dải ô:</label>
              <input
                type="text"
                value={range}
                onChange={(e) => setRange(e.target.value)}
                placeholder="VD: A1:C20"
                className="flex-1 border border-slate-400 focus:border-[#0078d4] outline-none px-2 py-1 text-[13px] rounded-sm"
              />
            </div>
          </div>

          {headers.length > 0 && (
            <div className="grid grid-cols-1 gap-2 pl-2 border-t border-slate-100 pt-2.5">
              <div className="flex items-center gap-2">
                <label className="min-w-[85px] text-right text-[12px]">Cột nhóm:</label>
                <select
                  value={rowColIndex}
                  onChange={(e) => setRowColIndex(Number(e.target.value))}
                  className="flex-1 border border-slate-400 outline-none px-2 py-1 text-[12px] bg-white rounded-sm"
                >
                  {headers.map((h, i) => (
                    <option key={i} value={i}>{h || `Cột ${i + 1}`}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <label className="min-w-[85px] text-right text-[12px]">Cột ngang:</label>
                <select
                  value={colColIndex === null ? '' : String(colColIndex)}
                  onChange={(e) => setColColIndex(e.target.value === '' ? null : Number(e.target.value))}
                  className="flex-1 border border-slate-400 outline-none px-2 py-1 text-[12px] bg-white rounded-sm"
                >
                  <option value="">(Không tách cột)</option>
                  {headers.map((h, i) => (
                    <option key={i} value={i}>{h || `Cột ${i + 1}`}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <label className="min-w-[85px] text-right text-[12px]">Cột giá trị:</label>
                <select
                  value={valueColIndex}
                  onChange={(e) => setValueColIndex(Number(e.target.value))}
                  className="flex-1 border border-slate-400 outline-none px-2 py-1 text-[12px] bg-white rounded-sm"
                >
                  {headers.map((h, i) => (
                    <option key={i} value={i}>{h || `Cột ${i + 1}`}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <label className="min-w-[85px] text-right text-[12px]">Hàm tính:</label>
                <select
                  value={agg}
                  onChange={(e) => setAgg(e.target.value as PivotAgg)}
                  className="flex-1 border border-slate-400 outline-none px-2 py-1 text-[12px] bg-white rounded-sm"
                >
                  <option value="sum">Tổng (Sum)</option>
                  <option value="count">Đếm (Count)</option>
                  <option value="avg">Trung bình (Average)</option>
                </select>
              </div>
            </div>
          )}

          <div className="border-t border-slate-100 pt-2.5">
            <div className="mb-1.5 font-medium text-[12px] text-slate-600">Chọn nơi đặt báo cáo PivotTable</div>
            <div className="flex flex-col gap-1.5 pl-2 text-[12px]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="pivotLocation"
                  checked={locationType === 'new'}
                  onChange={() => setLocationType('new')}
                  className="w-3.5 h-3.5 accent-[#0078d4]"
                />
                Trang tính Mới
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="pivotLocation"
                  checked={locationType === 'existing'}
                  onChange={() => setLocationType('existing')}
                  className="w-3.5 h-3.5 accent-[#0078d4]"
                />
                Trang tính Hiện có
              </label>
              <div className="flex items-center gap-2 pl-4 mt-0.5">
                <label className="min-w-[65px] text-right">Ô đích:</label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  disabled={locationType === 'new'}
                  className={`flex-1 border border-slate-400 outline-none px-2 py-1 text-[12px] rounded-sm ${locationType === 'new' ? 'bg-slate-100 text-slate-400' : 'bg-white'}`}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 flex justify-end gap-2 border-t border-slate-200 bg-slate-50">
          <Button
            className="bg-[#0078d4] hover:bg-[#106ebe] text-white border border-[#0078d4] font-normal rounded-sm px-6 h-7 text-[13px]"
            onClick={() => {
              const res = onCreate?.({ range, locationType, location, rowColIndex, colColIndex, valueColIndex, agg });
              if (res !== false) onClose();
            }}
          >
            OK
          </Button>
          <Button
            className="bg-white hover:bg-[#f0f0f0] text-[#333] border border-slate-300 font-normal rounded-sm px-4 h-7 text-[13px]"
            onClick={onClose}
          >
            Hủy bỏ
          </Button>
        </div>
      </div>
    </div>
  );
}
