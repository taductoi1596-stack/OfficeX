import React, { useState, useEffect, useRef } from 'react';
import { X } from 'lucide-react';

export interface FloatingImageData {
  id: string;
  src: string;
  name?: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FloatingImagesLayerProps {
  images: FloatingImageData[];
  zoom: number;
  onUpdateImage: (id: string, updates: Partial<FloatingImageData>) => void;
  onDeleteImage: (id: string) => void;
  onCommit?: () => void;
}

export function FloatingImagesLayer({ images, zoom, onUpdateImage, onDeleteImage, onCommit }: FloatingImagesLayerProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState<string | null>(null);
  const didMutateRef = useRef(false);
  const [startState, setStartState] = useState<{
    mx: number;
    my: number;
    ix: number;
    iy: number;
    iw: number;
    ih: number;
  } | null>(null);

  const blurActiveCellInput = () => {
    const activeEl = document.activeElement as HTMLElement | null;
    if (activeEl?.id?.startsWith('cell-input-')) {
      activeEl.blur();
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && activeId) {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          !target.id?.startsWith('cell-input-') &&
          (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
        ) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        onDeleteImage(activeId);
        setActiveId(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [activeId, onDeleteImage]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!activeId || !startState) return;
      const scale = zoom || 1;
      const dx = (e.clientX - startState.mx) / scale;
      const dy = (e.clientY - startState.my) / scale;

      if (isDragging) {
        didMutateRef.current = true;
        onUpdateImage(activeId, {
          x: Math.max(0, startState.ix + dx),
          y: Math.max(0, startState.iy + dy),
        });
      } else if (isResizing) {
        let newX = startState.ix;
        let newY = startState.iy;
        let newW = startState.iw;
        let newH = startState.ih;
        if (isResizing.includes('e')) newW = Math.max(32, startState.iw + dx);
        if (isResizing.includes('s')) newH = Math.max(32, startState.ih + dy);
        if (isResizing.includes('w')) {
          const proposed = startState.iw - dx;
          if (proposed >= 32) {
            newW = proposed;
            newX = Math.max(0, startState.ix + dx);
          }
        }
        if (isResizing.includes('n')) {
          const proposed = startState.ih - dy;
          if (proposed >= 32) {
            newH = proposed;
            newY = Math.max(0, startState.iy + dy);
          }
        }
        didMutateRef.current = true;
        onUpdateImage(activeId, { x: newX, y: newY, width: newW, height: newH });
      }
    };
    const handleMouseUp = () => {
      if (didMutateRef.current) {
        didMutateRef.current = false;
        onCommit?.();
      }
      setIsDragging(false);
      setIsResizing(null);
      setStartState(null);
    };
    if (isDragging || isResizing) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [activeId, isDragging, isResizing, startState, zoom, onUpdateImage, onCommit]);

  useEffect(() => {
    const deselect = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.floating-excel-image')) {
        setActiveId(null);
      }
    };
    document.addEventListener('mousedown', deselect);
    return () => document.removeEventListener('mousedown', deselect);
  }, []);

  if (!images || images.length === 0) return null;

  return (
    <div style={{ position: 'absolute', top: 0, left: 0, width: 0, height: 0, overflow: 'visible', zIndex: 38 }}>
      {images.map((img) => {
        const isActive = activeId === img.id;
        return (
          <div
            key={img.id}
            className="floating-excel-image"
            style={{
              position: 'absolute',
              left: img.x,
              top: img.y,
              width: img.width,
              height: img.height,
              cursor: isDragging && isActive ? 'grabbing' : 'grab',
              boxShadow: isActive ? '0 0 0 2px #107C41, 0 8px 20px rgba(0,0,0,0.18)' : '0 1px 6px rgba(0,0,0,0.12)',
              borderRadius: 4,
              userSelect: 'none',
              backgroundColor: 'transparent',
            }}
            onMouseDown={(e) => {
              if ((e.target as HTMLElement).closest('.img-handle')) return;
              e.stopPropagation();
              blurActiveCellInput();
              setActiveId(img.id);
              setIsDragging(true);
              setStartState({
                mx: e.clientX,
                my: e.clientY,
                ix: img.x,
                iy: img.y,
                iw: img.width,
                ih: img.height,
              });
            }}
          >
            <img
              src={img.src}
              alt={img.name || 'Inserted image'}
              draggable={false}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                display: 'block',
                borderRadius: 4,
                pointerEvents: 'none',
              }}
            />

            {isActive && (
              <>
                <button
                  className="img-handle"
                  title="Xóa ảnh"
                  style={{
                    position: 'absolute',
                    top: -10,
                    right: -10,
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    border: 'none',
                    background: '#ef4444',
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    zIndex: 12,
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteImage(img.id);
                    setActiveId(null);
                  }}
                >
                  <X size={11} />
                </button>

                {['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((handle) => {
                  const s: React.CSSProperties = {
                    position: 'absolute',
                    width: 9,
                    height: 9,
                    background: '#fff',
                    border: '1.5px solid #107C41',
                    borderRadius: '50%',
                    cursor: `${handle}-resize`,
                    zIndex: 11,
                  };
                  if (handle.includes('n')) s.top = -4;
                  if (handle.includes('s')) s.bottom = -4;
                  if (handle.includes('w')) s.left = -4;
                  if (handle.includes('e')) s.right = -4;
                  if (handle === 'n' || handle === 's') {
                    s.left = '50%';
                    s.transform = 'translateX(-50%)';
                  }
                  if (handle === 'e' || handle === 'w') {
                    s.top = '50%';
                    s.transform = 'translateY(-50%)';
                  }
                  return (
                    <div
                      key={handle}
                      className="img-handle"
                      style={s}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        blurActiveCellInput();
                        setIsResizing(handle);
                        setActiveId(img.id);
                        setStartState({
                          mx: e.clientX,
                          my: e.clientY,
                          ix: img.x,
                          iy: img.y,
                          iw: img.width,
                          ih: img.height,
                        });
                      }}
                    />
                  );
                })}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
