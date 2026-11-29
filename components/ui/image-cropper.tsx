'use client';

import * as React from 'react';
import { Minus, Plus, RotateCcw, X } from 'lucide-react';

interface CropData {
  x: number;
  y: number;
  scale: number;
  rotation: number;
}

export type { CropData };

interface ImageCropperProps {
  src: string;
  aspectRatio?: number;
  initialCrop?: CropData;
  onCropChange: (crop: CropData) => void;
  onConfirm: (croppedBlob: Blob, crop: CropData) => void;
  onCancel: () => void;
  maxWidth?: number;
  maxHeight?: number;
}

export function ImageCropper({
  src,
  aspectRatio = 16 / 9,
  initialCrop = { x: 0, y: 0, scale: 1, rotation: 0 },
  onCropChange,
  onConfirm,
  onCancel,
  maxWidth = 800,
  maxHeight = 600,
}: ImageCropperProps) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const imgRef = React.useRef<HTMLImageElement>(null);
  const containerRef = React.useRef<HTMLDivElement>(null);
  
  const [crop, setCrop] = React.useState<CropData>(initialCrop);
  const [isDragging, setIsDragging] = React.useState(false);
  const [dragStart, setDragStart] = React.useState<{ x: number; y: number } | null>(null);
  const [cropStart, setCropStart] = React.useState<CropData | null>(null);
  const [imgLoaded, setImgLoaded] = React.useState(false);
  const [imgNaturalWidth, setImgNaturalWidth] = React.useState(0);
  const [imgNaturalHeight, setImgNaturalHeight] = React.useState(0);
  const [displayWidth, setDisplayWidth] = React.useState(0);

  // Load image and calculate display dimensions
  React.useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = src;
    img.onload = () => {
      setImgNaturalWidth(img.naturalWidth);
      setImgNaturalHeight(img.naturalHeight);
      
      // Calculate display size maintaining aspect ratio within max bounds
      let dw = img.naturalWidth;
      
      if (dw > maxWidth) {
        const scale = maxWidth / dw;
        dw *= scale;
      }
      
      setDisplayWidth(dw);
      setImgLoaded(true);
    };
    imgRef.current = img;
  }, [src, maxWidth, maxHeight]);

  // Notify parent of initial crop on mount
  React.useEffect(() => {
    onCropChange(initialCrop);
  }, [onCropChange, initialCrop]);

// Draw on canvas
  const drawCanvas = React.useCallback(() => {
    if (!canvasRef.current || !imgRef.current || !imgLoaded) return;
    
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Set canvas size to frame size
    const frameWidth = displayWidth;
    const frameHeight = displayWidth / aspectRatio;
    
    canvas.width = frameWidth * 2; // 2x for retina
    canvas.height = frameHeight * 2;
    ctx.scale(2, 2);

    // Clear
    ctx.clearRect(0, 0, frameWidth, frameHeight);

    // Draw frame background
    ctx.fillStyle = '#f3f4f6';
    ctx.fillRect(0, 0, frameWidth, frameHeight);

    // Calculate image transform
    const imgW = imgNaturalWidth;
    const imgH = imgNaturalHeight;
    const imgAspect = imgW / imgH;
    const frameAspect = aspectRatio;

    // Base scale to cover frame
    const baseScale = frameAspect > imgAspect
      ? frameHeight / imgH
      : frameWidth / imgW;

    const scaledW = imgW * baseScale * crop.scale;
    const scaledH = imgH * baseScale * crop.scale;

    // Center position with crop offset
    const centerX = frameWidth / 2;
    const centerY = frameHeight / 2;

    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate((crop.rotation * Math.PI) / 180);
    ctx.translate(-centerX, -centerY);

    const drawX = centerX - scaledW / 2 + crop.x * baseScale * crop.scale;
    const drawY = centerY - scaledH / 2 + crop.y * baseScale * crop.scale;

    ctx.drawImage(imgRef.current, drawX, drawY, scaledW, scaledH);
    ctx.restore();

    // Draw frame border
    ctx.strokeStyle = '#d1d5db';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, frameWidth, frameHeight);

    // Draw corner indicators
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 3;
    const cornerSize = 20;
    // Top-left
    ctx.beginPath();
    ctx.moveTo(2, cornerSize); ctx.lineTo(2, 2); ctx.lineTo(cornerSize, 2);
    ctx.stroke();
    // Top-right
    ctx.beginPath();
    ctx.moveTo(frameWidth - 2, cornerSize); ctx.lineTo(frameWidth - 2, 2); ctx.lineTo(frameWidth - cornerSize, 2);
    ctx.stroke();
    // Bottom-left
    ctx.beginPath();
    ctx.moveTo(2, frameHeight - cornerSize); ctx.lineTo(2, frameHeight - 2); ctx.lineTo(cornerSize, frameHeight - 2);
    ctx.stroke();
    // Bottom-right
    ctx.beginPath();
    ctx.moveTo(frameWidth - 2, frameHeight - cornerSize); ctx.lineTo(frameWidth - 2, frameHeight - 2); ctx.lineTo(frameWidth - cornerSize, frameHeight - 2);
    ctx.stroke();
  }, [displayWidth, aspectRatio, imgNaturalWidth, imgNaturalHeight, crop, imgLoaded]);

  React.useEffect(() => {
    drawCanvas();
  }, [drawCanvas]);

  // Mouse/Touch handlers
  const getPointerPos = (e: React.MouseEvent | React.TouchEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    
    return {
      x: (clientX - rect.left) * 2, // 2x for retina canvas
      y: (clientY - rect.top) * 2,
    };
  };

  const handlePointerDown = (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    setIsDragging(true);
    const pos = getPointerPos(e);
    setDragStart(pos);
    setCropStart({ ...crop });
  };

  const handlePointerMove = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDragging || !dragStart || !cropStart) return;
    e.preventDefault();
    
    const pos = getPointerPos(e);
    const frameWidth = displayWidth;
    const frameHeight = displayWidth / aspectRatio;
    
    const imgAspect = imgNaturalWidth / imgNaturalHeight;
    const frameAspect = aspectRatio;
    const baseScale = frameAspect > imgAspect 
      ? frameHeight / imgNaturalHeight 
      : frameWidth / imgNaturalWidth;
    
    const scaledScale = baseScale * crop.scale;
    
    const dx = (pos.x - dragStart.x) / 2 / scaledScale;
    const dy = (pos.y - dragStart.y) / 2 / scaledScale;
    
    const newCrop = {
      ...cropStart,
      x: cropStart.x + dx,
      y: cropStart.y + dy,
    };
    
    setCrop(newCrop);
    onCropChange(newCrop);
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    setDragStart(null);
    setCropStart(null);
  };

  // Attach non-passive wheel listener for proper preventDefault()
  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    
    const wheelHandler = (e: WheelEvent) => {
      // Only handle zoom if pointer is over the crop frame
      const rect = container.getBoundingClientRect();
      
      const isInsideFrame = 
        e.clientX >= rect.left && 
        e.clientX <= rect.right && 
        e.clientY >= rect.top && 
        e.clientY <= rect.bottom;
      
      if (!isInsideFrame) return;
      
      const zoomIn = e.deltaY < 0;
      const zoomOut = e.deltaY > 0;
      
      const atMinZoom = crop.scale <= 0.5;
      const atMaxZoom = crop.scale >= 5;
      
      if ((atMinZoom && zoomOut) || (atMaxZoom && zoomIn)) {
        return;
      }
      
      e.preventDefault();
      const zoomFactor = zoomOut ? 0.9 : 1.1;
      const newScale = Math.max(0.5, Math.min(5, crop.scale * zoomFactor));
      
      if (newScale !== crop.scale) {
        const newCrop = { ...crop, scale: newScale };
        setCrop(newCrop);
        onCropChange(newCrop);
      }
    };
    
    container.addEventListener('wheel', wheelHandler, { passive: false });
    return () => container.removeEventListener('wheel', wheelHandler);
  }, [crop, onCropChange]);

  const resetCrop = () => {
    const reset = { x: 0, y: 0, scale: 1, rotation: 0 };
    setCrop(reset);
    onCropChange(reset);
  };

  const rotate = () => {
    const newRotation = (crop.rotation + 90) % 360;
    const newCrop = { ...crop, rotation: newRotation };
    setCrop(newCrop);
    onCropChange(newCrop);
  };

  const handleConfirm = async () => {
    if (!canvasRef.current || !imgRef.current || !imgLoaded) return;
    
    const frameWidth = displayWidth;
    const frameHeight = displayWidth / aspectRatio;
    
    // Create export canvas at higher resolution
    const exportCanvas = document.createElement('canvas');
    const exportCtx = exportCanvas.getContext('2d');
    if (!exportCtx) return;
    
    const exportScale = 2; // Export at 2x
    exportCanvas.width = frameWidth * exportScale;
    exportCanvas.height = frameHeight * exportScale;
    
    if (exportCtx) {
      exportCtx.scale(exportScale, exportScale);
      
      // Re-draw for export
      const imgW = imgNaturalWidth;
      const imgH = imgNaturalHeight;
      const imgAspect = imgW / imgH;
      const frameAspect = aspectRatio;
      const baseScale = frameAspect > imgAspect 
        ? frameHeight / imgH 
        : frameWidth / imgW;
      const scaledW = imgW * baseScale * crop.scale;
      const scaledH = imgH * baseScale * crop.scale;
      const centerX = frameWidth / 2;
      const centerY = frameHeight / 2;
      
      exportCtx.fillStyle = '#ffffff';
      exportCtx.fillRect(0, 0, frameWidth, frameHeight);
      
      exportCtx.save();
      exportCtx.translate(centerX, centerY);
      exportCtx.rotate((crop.rotation * Math.PI) / 180);
      exportCtx.translate(-centerX, -centerY);
      
      const drawX = centerX - scaledW / 2 + crop.x * baseScale * crop.scale;
      const drawY = centerY - scaledH / 2 + crop.y * baseScale * crop.scale;
      
      exportCtx.drawImage(imgRef.current, drawX, drawY, scaledW, scaledH);
      exportCtx.restore();
    }
    
    exportCanvas.toBlob((blob) => {
      if (blob) {
        onConfirm(blob, crop);
      } else {
        console.error('[DIAGNOSTIC] toBlob returned null');
        onConfirm(new Blob(), crop); // Resolve with empty blob to avoid hanging
      }
    }, 'image/jpeg', 0.9);
  };

  if (!imgLoaded) {
    return (
      <div className="flex items-center justify-center bg-gray-100 rounded-xl" style={{ width: displayWidth || 400, height: (displayWidth || 400) / aspectRatio }}>
        <div className="animate-pulse text-gray-400">Loading image...</div>
      </div>
    );
  }

  return (
    <div 
      ref={containerRef}
      className="relative"
    >
      <canvas 
        ref={canvasRef} 
        style={{ 
          width: displayWidth, 
          height: displayWidth / aspectRatio,
          borderRadius: '0.75rem',
          boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
          background: '#f3f4f6',
        }}
        onMouseDown={handlePointerDown}
        onMouseMove={handlePointerMove}
        onMouseUp={handlePointerUp}
        onMouseLeave={handlePointerUp}
        onTouchStart={handlePointerDown}
        onTouchMove={handlePointerMove}
        onTouchEnd={handlePointerUp}
        onTouchCancel={handlePointerUp}
      />
      
      {/* Controls overlay */}
      <div className="absolute bottom-0 left-0 right-0 p-3 bg-gradient-to-t from-black/70 to-transparent rounded-b-xl">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={resetCrop}
            className="p-2 text-white/90 hover:text-white bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
            title="Reset crop"
            aria-label="Reset crop"
          >
            <RotateCcw className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={rotate}
            className="p-2 text-white/90 hover:text-white bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
            title="Rotate 90°"
            aria-label="Rotate 90°"
          >
            <RotateCcw className="h-5 w-5 rotate-90" />
          </button>
          <div className="flex items-center gap-2 text-white/80 text-sm px-2">
            <button
              type="button"
              onClick={() => {
                const newScale = Math.max(0.5, crop.scale - 0.1);
                const newCrop = { ...crop, scale: newScale };
                setCrop(newCrop);
                onCropChange(newCrop);
              }}
              className="p-1 text-white/90 hover:text-white bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
              title="Zoom out"
              aria-label="Zoom out"
            >
              <Minus className="h-4 w-4" />
            </button>
            <input
              type="range"
              min="0.5"
              max="5"
              step="0.1"
              value={crop.scale}
              onChange={(e) => {
                const newScale = parseFloat(e.target.value);
                const newCrop = { ...crop, scale: newScale };
                setCrop(newCrop);
                onCropChange(newCrop);
              }}
              className="w-32 accent-blue-500"
              aria-label="Zoom"
            />
            <button
              type="button"
              onClick={() => {
                const newScale = Math.min(5, crop.scale + 0.1);
                const newCrop = { ...crop, scale: newScale };
                setCrop(newCrop);
                onCropChange(newCrop);
              }}
              className="p-1 text-white/90 hover:text-white bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
              title="Zoom in"
              aria-label="Zoom in"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <span className="text-white/70 text-xs px-2">{Math.round(crop.scale * 100)}%</span>
          <button
            type="button"
            onClick={handleConfirm}
            className="ml-auto px-4 py-1.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors"
          >
            Confirm crop
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="p-2 text-white/90 hover:text-white bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
            title="Cancel"
            aria-label="Cancel"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="text-center text-white/60 text-xs mt-2">
          Drag to pan • Scroll to zoom (hover frame) • Reset to center
        </p>
      </div>
    </div>
  );
}