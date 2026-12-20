/**
 * DrawOverlay.tsx
 *
 * Interactive HTML5 Canvas ink overlay positioned over #pages-container.
 * Passes pointer events through when tool === 'select' so text editing stays unaffected.
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { DrawStore, DrawState, InkPoint, InkStroke } from './DrawStore';

function drawStrokeOnCtx(ctx: CanvasRenderingContext2D, stroke: InkStroke) {
  if (!stroke.points || stroke.points.length === 0) return;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = stroke.width;

  if (stroke.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(0,0,0,1)';
    ctx.fillStyle = 'rgba(0,0,0,1)';
  } else if (stroke.tool === 'highlighter') {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
  }

  if (stroke.points.length === 1) {
    const p = stroke.points[0];
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1, stroke.width / 2), 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
    for (let i = 1; i < stroke.points.length - 1; i++) {
      const midX = (stroke.points[i].x + stroke.points[i + 1].x) / 2;
      const midY = (stroke.points[i].y + stroke.points[i + 1].y) / 2;
      ctx.quadraticCurveTo(stroke.points[i].x, stroke.points[i].y, midX, midY);
    }
    const last = stroke.points[stroke.points.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }
  ctx.restore();
}

export function DrawOverlay() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [drawState, setDrawState] = useState<DrawState>(() => DrawStore.getState());
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const isDrawingRef = useRef(false);

  useEffect(() => DrawStore.subscribe(setDrawState), []);

  // Track parent (#pages-container) unscaled dimensions
  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!parent) return;

    const updateSize = () => {
      const w = parent.offsetWidth;
      const h = parent.offsetHeight;
      setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  const renderAll = useCallback((strokes: InkStroke[], draft: InkStroke | null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(dpr, dpr);
    for (const s of strokes) {
      drawStrokeOnCtx(ctx, s);
    }
    if (draft) {
      drawStrokeOnCtx(ctx, draft);
    }
    ctx.restore();
  }, []);

  // Resize backing store and redraw whenever strokes or size change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.width <= 0 || size.height <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(size.width * dpr);
    const targetH = Math.round(size.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    renderAll(drawState.strokes, activeStrokeRef.current);
  }, [drawState.strokes, size, renderAll]);

  const getLocalPoint = (e: React.PointerEvent<HTMLCanvasElement>): InkPoint => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? size.width / rect.width : 1;
    const scaleY = rect.height > 0 ? size.height / rect.height : 1;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (drawState.tool === 'select') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    const pt = getLocalPoint(e);
    isDrawingRef.current = true;
    const width =
      drawState.tool === 'highlighter'
        ? drawState.highlighterWidth
        : drawState.tool === 'eraser'
          ? drawState.eraserWidth
          : drawState.penWidth;
    activeStrokeRef.current = {
      id: 'draft',
      tool: drawState.tool,
      color: drawState.color,
      width,
      points: [pt],
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    renderAll(drawState.strokes, activeStrokeRef.current);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = getLocalPoint(e);
    const pts = activeStrokeRef.current.points;
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 1.2) return;
    pts.push(pt);
    renderAll(drawState.strokes, activeStrokeRef.current);
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    isDrawingRef.current = false;
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    DrawStore.addStroke({
      tool: finished.tool,
      color: finished.color,
      width: finished.width,
      points: finished.points,
    });
  };

  const isDrawingMode = drawState.tool !== 'select';
  const cursor =
    drawState.tool === 'select'
      ? 'default'
      : drawState.tool === 'eraser'
        ? 'cell'
        : 'crosshair';

  return (
    <canvas
      ref={canvasRef}
      className="no-print"
      data-draw-tool={drawState.tool}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishStroke}
      onPointerCancel={finishStroke}
      onMouseDown={(e) => {
        if (isDrawingMode) e.stopPropagation();
      }}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: size.width > 0 ? size.width : '100%',
        height: size.height > 0 ? size.height : '100%',
        zIndex: 45,
        pointerEvents: isDrawingMode ? 'auto' : 'none',
        touchAction: isDrawingMode ? 'none' : 'auto',
        cursor,
      }}
    />
  );
}
