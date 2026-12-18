import React, { forwardRef } from 'react';

export const HorizontalRuler = forwardRef<HTMLDivElement, {
  zoom: number;
  pageWidth: number;
  marginLeft: number;
  marginRight: number;
  onMarginChange?: (side: 'left' | 'right', px: number) => void;
}>(({ zoom, pageWidth, marginLeft, marginRight, onMarginChange }, ref) => {
  const scaledWidth = pageWidth * zoom;
  const scaledMarginLeft = marginLeft * zoom;
  const scaledMarginRight = marginRight * zoom;
  const scaledPrintableWidth = (pageWidth - marginLeft - marginRight) * zoom;

  const startMarginDrag = (side: 'left' | 'right', e: React.MouseEvent) => {
    if (!onMarginChange) return;
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const initVal = side === 'left' ? marginLeft : marginRight;
    const onMove = (me: MouseEvent) => {
      const dx = (me.clientX - startX) / Math.max(0.25, zoom);
      const next = side === 'left'
        ? Math.max(16, Math.min(pageWidth - marginRight - 120, Math.round(initVal + dx)))
        : Math.max(16, Math.min(pageWidth - marginLeft - 120, Math.round(initVal - dx)));
      onMarginChange(side, next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div 
      ref={ref}
      style={{
        height: 14,
        background: '#f3f4f6',
        borderBottom: '1px solid #d1d5db',
        overflow: 'hidden',
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        flex: 1,
        userSelect: 'none',
      }}
    >
      <div style={{
        position: 'relative',
        width: scaledWidth,
        height: '100%',
        flexShrink: 0,
      }}>
        {/* Left Margin */}
        <div style={{ position: 'absolute', left: 0, width: scaledMarginLeft, height: '100%', background: '#e5e7eb' }} />
        
        {/* Printable Area */}
        <div style={{ position: 'absolute', left: scaledMarginLeft, width: scaledPrintableWidth, height: '100%', background: '#ffffff' }} />
        
        {/* Right Margin */}
        <div style={{ position: 'absolute', left: scaledWidth - scaledMarginRight, width: scaledMarginRight, height: '100%', background: '#e5e7eb' }} />

        {/* Draggable Left/Right Margin Handles */}
        {onMarginChange && (
          <>
            <div
              title="Kéo để chỉnh lề trái"
              onMouseDown={(e) => startMarginDrag('left', e)}
              style={{ position: 'absolute', left: scaledMarginLeft - 3, top: 0, width: 6, height: '100%', cursor: 'ew-resize', zIndex: 10 }}
            >
              <div style={{ width: 2, height: '100%', margin: '0 auto', background: '#2563eb', opacity: 0.5 }} />
            </div>
            <div
              title="Kéo để chỉnh lề phải"
              onMouseDown={(e) => startMarginDrag('right', e)}
              style={{ position: 'absolute', left: scaledWidth - scaledMarginRight - 3, top: 0, width: 6, height: '100%', cursor: 'ew-resize', zIndex: 10 }}
            >
              <div style={{ width: 2, height: '100%', margin: '0 auto', background: '#2563eb', opacity: 0.5 }} />
            </div>
          </>
        )}

        {/* Ruler ticks: Render a repeating background pattern or SVG */}
        <div style={{
          position: 'absolute',
          left: 0, right: 0, top: 0, bottom: 0,
          backgroundImage: `repeating-linear-gradient(to right, transparent, transparent ${12 * zoom - 1}px, #9ca3af ${12 * zoom - 1}px, #9ca3af ${12 * zoom}px)`,
          pointerEvents: 'none'
        }} />
        <div style={{
          position: 'absolute',
          left: 0, right: 0, top: 0, bottom: 0,
          backgroundImage: `repeating-linear-gradient(to right, transparent, transparent ${96 * zoom - 1}px, #6b7280 ${96 * zoom - 1}px, #6b7280 ${96 * zoom}px)`,
          pointerEvents: 'none'
        }} />
      </div>
    </div>
  );
});

HorizontalRuler.displayName = 'HorizontalRuler';
