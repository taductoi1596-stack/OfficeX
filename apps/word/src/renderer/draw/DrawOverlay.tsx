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
    // Draft preview for hit-test eraser (removed on pointer-up, never accumulated)
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = '#ef4444';
    ctx.fillStyle = '#ef4444';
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

export function DrawOverlay({
  pageIdx = 0,
  pageWidth,
  pageHeight,
}: {
  pageIdx?: number;
  pageWidth?: number;
  pageHeight?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [drawState, setDrawState] = useState<DrawState>(() => DrawStore.getState());
  const [measuredSize, setMeasuredSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const isDrawingRef = useRef(false);

  const size = {
    width: typeof pageWidth === 'number' && pageWidth > 0 ? pageWidth : measuredSize.width,
    height: typeof pageHeight === 'number' && pageHeight > 0 ? pageHeight : measuredSize.height,
  };

  useEffect(() => DrawStore.subscribe(setDrawState), []);

  // Track parent dimensions when explicit page dimensions are not provided
  useEffect(() => {
    if (typeof pageWidth === 'number' && pageWidth > 0 && typeof pageHeight === 'number' && pageHeight > 0) {
      return;
    }
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!parent) return;

    const updateSize = () => {
      const w = parent.offsetWidth;
      const h = parent.offsetHeight;
      setMeasuredSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [pageWidth, pageHeight]);

  const pageStrokes = drawState.strokes.filter((s) => (s.pageIdx ?? 0) === pageIdx);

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
      if (s.tool === 'eraser') continue; // Legacy eraser entries ignored in hit-test mode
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
    renderAll(pageStrokes, activeStrokeRef.current);
  }, [drawState.strokes, pageIdx, size.width, size.height, renderAll]);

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
      pageIdx,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    renderAll(pageStrokes, activeStrokeRef.current);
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
    renderAll(pageStrokes, activeStrokeRef.current);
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
    if (finished.tool === 'eraser') {
      DrawStore.eraseAtPoints(pageIdx, finished.points, finished.width);
      renderAll(DrawStore.getState().strokes.filter((s) => (s.pageIdx ?? 0) === pageIdx), null);
      return;
    }
    DrawStore.addStroke({
      tool: finished.tool,
      color: finished.color,
      width: finished.width,
      points: finished.points,
      pageIdx,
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
      data-page-idx={pageIdx}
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
