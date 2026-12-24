"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Camera,
  Upload,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
  RotateCw,
  RotateCcw,
  Check,
  Loader2,
  Move,
} from "lucide-react";
import { cn, isSafeAvatarSrc } from "@/lib/utils";

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const CROP_VIEWPORT_SIZE = 280;
const OUTPUT_SIZE = 400;

interface AvatarUploaderProps {
  avatarUrl?: string | null;
  displayName: string;
  onSave: (blob: Blob, dataUrl: string) => Promise<void>;
  onRemove?: () => Promise<void>;
  onError?: (message: string) => void;
  disabled?: boolean;
}

interface ImageNaturalSize {
  width: number;
  height: number;
}

function getRotatedBounds(width: number, height: number, rotationDeg: number) {
  const normalized = ((rotationDeg % 360) + 360) % 360;
  if (normalized === 90 || normalized === 270) {
    return { width: height, height: width };
  }
  return { width, height };
}

export default function AvatarUploader({
  avatarUrl,
  displayName,
  onSave,
  onRemove,
  onError,
  disabled = false,
}: AvatarUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    startOffsetX: number;
    startOffsetY: number;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    startOffsetX: 0,
    startOffsetY: 0,
  });

  const [imgLoadFailed, setImgLoadFailed] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  // Cropper Modal State
  const [sourceObjectUrl, setSourceObjectUrl] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<ImageNaturalSize | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [previewThumbUrl, setPreviewThumbUrl] = useState<string | null>(null);

  const safeAvatarUrl = !imgLoadFailed && isSafeAvatarSrc(avatarUrl) ? avatarUrl : null;
  const avatarInitial = (displayName || "U").trim().charAt(0).toUpperCase() || "U";

  useEffect(() => {
    setImgLoadFailed(false);
  }, [avatarUrl]);

  // Cleanup object URL whenever replaced or unmounted
  useEffect(() => {
    return () => {
      if (sourceObjectUrl) {
        URL.revokeObjectURL(sourceObjectUrl);
      }
    };
  }, [sourceObjectUrl]);

  // Compute minimum scale so the rotated image always covers the square crop viewport
  const getBaseScale = useCallback((size: ImageNaturalSize, rot: number) => {
    const rotated = getRotatedBounds(size.width, size.height, rot);
    return Math.max(CROP_VIEWPORT_SIZE / rotated.width, CROP_VIEWPORT_SIZE / rotated.height);
  }, []);

  const clampOffset = useCallback(
    (nextX: number, nextY: number, size: ImageNaturalSize, currentZoom: number, rot: number) => {
      const baseScale = getBaseScale(size, rot);
      const scale = baseScale * currentZoom;
      const rotated = getRotatedBounds(size.width, size.height, rot);
      const drawnW = rotated.width * scale;
      const drawnH = rotated.height * scale;
      const maxX = Math.max(0, (drawnW - CROP_VIEWPORT_SIZE) / 2);
      const maxY = Math.max(0, (drawnH - CROP_VIEWPORT_SIZE) / 2);
      return {
        x: Math.min(maxX, Math.max(-maxX, nextX)),
        y: Math.min(maxY, Math.max(-maxY, nextY)),
      };
    },
    [getBaseScale]
  );

  // Render live cropped thumbnail preview on a tiny canvas
  useEffect(() => {
    if (!sourceObjectUrl || !naturalSize || !imgRef.current) {
      setPreviewThumbUrl(null);
      return;
    }
    const img = imgRef.current;
    if (!img.complete || img.naturalWidth === 0) return;

    const thumbSize = 72;
    const canvas = document.createElement("canvas");
    canvas.width = thumbSize;
    canvas.height = thumbSize;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const ratio = thumbSize / CROP_VIEWPORT_SIZE;
    const baseScale = getBaseScale(naturalSize, rotation);
    const totalScale = baseScale * zoom * ratio;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, thumbSize, thumbSize);
    ctx.save();
    ctx.translate(thumbSize / 2 + offset.x * ratio, thumbSize / 2 + offset.y * ratio);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(totalScale, totalScale);
    ctx.drawImage(img, -naturalSize.width / 2, -naturalSize.height / 2);
    ctx.restore();

    try {
      setPreviewThumbUrl(canvas.toDataURL("image/jpeg", 0.78));
    } catch {
      setPreviewThumbUrl(null);
    }
  }, [sourceObjectUrl, naturalSize, zoom, rotation, offset, getBaseScale]);

  const closeCropper = useCallback(() => {
    if (isProcessing) return;
    setSourceObjectUrl(null);
    setNaturalSize(null);
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
    setPreviewThumbUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, [isProcessing]);

  // Close cropper on Escape key
  useEffect(() => {
    if (!sourceObjectUrl) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeCropper();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [sourceObjectUrl, closeCropper]);

  const openFileForCropping = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      if (!ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) {
        onError?.("Please select a valid JPG, PNG, WebP, or GIF image (SVG is not supported).");
        if (fileInputRef.current) fileInputRef.current.value = "";
        return;
      }
      if (file.size > MAX_FILE_SIZE_BYTES) {
        onError?.("Image must be 5 MB or smaller.");
        if (fileInputRef.current) fileInputRef.current.value = "";
        return;
      }

      const objectUrl = URL.createObjectURL(file);
      const probe = new window.Image();
      probe.onload = () => {
        if (!probe.naturalWidth || !probe.naturalHeight) {
          URL.revokeObjectURL(objectUrl);
          onError?.("Could not read the selected image file.");
          return;
        }
        setConfirmRemove(false);
        setNaturalSize({ width: probe.naturalWidth, height: probe.naturalHeight });
        setZoom(1);
        setRotation(0);
        setOffset({ x: 0, y: 0 });
        setSourceObjectUrl(objectUrl);
      };
      probe.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        onError?.("Could not decode the selected image. Please try another file.");
      };
      probe.src = objectUrl;
    },
    [onError]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    openFileForCropping(e.target.files?.[0]);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (disabled) return;
    openFileForCropping(e.dataTransfer.files?.[0]);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!naturalSize) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startOffsetX: offset.x,
      startOffsetY: offset.y,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId || !naturalSize) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    setOffset(clampOffset(drag.startOffsetX + dx, drag.startOffsetY + dy, naturalSize, zoom, rotation));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current.pointerId === e.pointerId) {
      dragStateRef.current.active = false;
      dragStateRef.current.pointerId = null;
      setIsDragging(false);
    }
  };

  const handleZoomChange = (nextZoom: number) => {
    const clampedZoom = Math.min(3, Math.max(1, Number(nextZoom.toFixed(2))));
    setZoom(clampedZoom);
    if (naturalSize) {
      setOffset((prev) => clampOffset(prev.x, prev.y, naturalSize, clampedZoom, rotation));
    }
  };

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    handleZoomChange(zoom + delta);
  };

  const handleRotate = () => {
    const nextRotation = (rotation + 90) % 360;
    setRotation(nextRotation);
    if (naturalSize) {
      setOffset((prev) => clampOffset(prev.x, prev.y, naturalSize, zoom, nextRotation));
    }
  };

  const handleReset = () => {
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  };

  const handleSaveCropped = async () => {
    if (!imgRef.current || !naturalSize) return;
    setIsProcessing(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas rendering is not supported in this browser.");

      const ratio = OUTPUT_SIZE / CROP_VIEWPORT_SIZE;
      const baseScale = getBaseScale(naturalSize, rotation);
      const totalScale = baseScale * zoom * ratio;

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.save();
      ctx.translate(OUTPUT_SIZE / 2 + offset.x * ratio, OUTPUT_SIZE / 2 + offset.y * ratio);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(totalScale, totalScale);
      ctx.drawImage(imgRef.current, -naturalSize.width / 2, -naturalSize.height / 2);
      ctx.restore();

      const dataUrl = canvas.toDataURL("image/jpeg", 0.86);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (result) => {
            if (result) resolve(result);
            else reject(new Error("Failed to encode cropped image."));
          },
          "image/jpeg",
          0.86
        );
      });

      await onSave(blob, dataUrl);
      setSourceObjectUrl(null);
      setNaturalSize(null);
      setZoom(1);
      setRotation(0);
      setOffset({ x: 0, y: 0 });
      setPreviewThumbUrl(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (err: any) {
      onError?.(err?.message || "Failed to save profile picture.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirmRemove = async () => {
    if (!onRemove) return;
    setIsRemoving(true);
    try {
      await onRemove();
      setConfirmRemove(false);
    } catch (err: any) {
      onError?.(err?.message || "Failed to remove profile picture.");
    } finally {
      setIsRemoving(false);
    }
  };

  const renderedScale = naturalSize ? getBaseScale(naturalSize, rotation) * zoom : 1;

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        onChange={handleFileChange}
        className="hidden"
        id="avatar-file-input"
        aria-label="Upload profile picture"
      />

      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        {/* Interactive Avatar Preview with Dropzone & Camera Overlay */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          onClick={() => {
            if (!disabled) fileInputRef.current?.click();
          }}
          role="button"
          tabIndex={disabled ? -1 : 0}
          onKeyDown={(e) => {
            if (!disabled && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          id="avatar-preview-trigger"
          aria-label="Change profile picture"
          className={cn(
            "relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl shrink-0 overflow-hidden group transition-all select-none",
            disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer",
            isDragOver
              ? "ring-4 ring-amber-500/50 scale-105"
              : "ring-2 ring-slate-200/80 dark:ring-slate-700 hover:ring-amber-500/60 shadow-lg shadow-slate-900/10 dark:shadow-black/30"
          )}
        >
          {safeAvatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={safeAvatarUrl}
              alt={displayName || "Profile avatar"}
              onError={() => setImgLoadFailed(true)}
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="w-full h-full bg-amber-500 text-white flex items-center justify-center font-display font-black text-3xl sm:text-4xl">
              {avatarInitial}
            </div>
          )}

          {/* Hover / Tap Overlay */}
          <div className="absolute inset-0 bg-slate-950/50 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity flex flex-col items-center justify-center text-white gap-1">
            <Camera size={20} />
            <span className="text-[10px] font-bold uppercase tracking-wider">Change</span>
          </div>

          {/* Corner Camera Badge */}
          <div className="absolute bottom-1 right-1 w-6 h-6 rounded-lg bg-slate-900/85 dark:bg-white/95 text-white dark:text-slate-900 flex items-center justify-center shadow-sm group-hover:opacity-0 transition-opacity pointer-events-none">
            <Camera size={12} strokeWidth={2.5} />
          </div>
        </div>

        {/* Upload / Remove Actions */}
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              id="btn-upload-avatar"
              disabled={disabled || isRemoving}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold border border-slate-200/80 dark:border-slate-700 transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer"
            >
              <Upload size={13} />
              {safeAvatarUrl ? "Change Photo" : "Upload Photo"}
            </button>

            {safeAvatarUrl && onRemove && !confirmRemove && (
              <button
                type="button"
                id="btn-remove-avatar"
                disabled={disabled || isRemoving}
                onClick={() => setConfirmRemove(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 text-xs font-bold transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                <Trash2 size={13} />
                Remove
              </button>
            )}

            {safeAvatarUrl && onRemove && confirmRemove && (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  id="btn-confirm-remove-avatar"
                  disabled={isRemoving}
                  onClick={handleConfirmRemove}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-all disabled:opacity-50 cursor-pointer"
                >
                  {isRemoving ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                  Confirm
                </button>
                <button
                  type="button"
                  disabled={isRemoving}
                  onClick={() => setConfirmRemove(false)}
                  className="inline-flex items-center px-2.5 py-1.5 rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-all cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            JPG, PNG, WebP, or GIF up to 5 MB. Drag &amp; drop supported.
          </p>
        </div>
      </div>

      {/* Interactive Crop & Preview Modal */}
      <AnimatePresence>
        {sourceObjectUrl && (
          <motion.div
            key="avatar-cropper-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={closeCropper}
            className="fixed inset-0 z-[120] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Crop profile picture"
          >
            <motion.div
              key="avatar-cropper-dialog"
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              transition={{ type: "spring", damping: 26, stiffness: 360 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
              id="avatar-crop-modal"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Crop Profile Picture
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                    <Move size={11} />
                    Drag to reposition, scroll or slide to zoom
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeCropper}
                  disabled={isProcessing}
                  aria-label="Close crop dialog"
                  className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Crop Viewport */}
              <div className="p-5 flex flex-col items-center gap-5">
                <div
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  onWheel={handleWheelZoom}
                  style={{ width: CROP_VIEWPORT_SIZE, height: CROP_VIEWPORT_SIZE }}
                  className={cn(
                    "relative rounded-2xl overflow-hidden bg-slate-950 select-none touch-none shadow-inner border border-slate-200/30 dark:border-slate-700/60",
                    isDragging ? "cursor-grabbing" : "cursor-grab"
                  )}
                  id="avatar-crop-viewport"
                >
                  {naturalSize && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      ref={imgRef}
                      src={sourceObjectUrl}
                      alt="Crop preview"
                      draggable={false}
                      onLoad={() => {
                        setOffset((prev) => clampOffset(prev.x, prev.y, naturalSize, zoom, rotation));
                      }}
                      style={{
                        width: naturalSize.width,
                        height: naturalSize.height,
                        maxWidth: "none",
                        maxHeight: "none",
                        position: "absolute",
                        left: "50%",
                        top: "50%",
                        transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg) scale(${renderedScale})`,
                        transformOrigin: "center center",
                      }}
                      className="pointer-events-none select-none will-change-transform"
                    />
                  )}

                  {/* Circular Cutout Overlay */}
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        "radial-gradient(circle at center, transparent 49.5%, rgba(2, 6, 23, 0.58) 50%)",
                    }}
                  />

                  {/* Subtle Circular Ring Border */}
                  <div className="absolute inset-0 rounded-full border-2 border-white/85 pointer-events-none shadow-[0_0_0_1px_rgba(0,0,0,0.2)]" />

                  {/* Rule-of-thirds grid while dragging */}
                  {isDragging && (
                    <div className="absolute inset-0 pointer-events-none opacity-45">
                      <div className="absolute top-1/3 inset-x-0 h-px bg-white/70" />
                      <div className="absolute top-2/3 inset-x-0 h-px bg-white/70" />
                      <div className="absolute left-1/3 inset-y-0 w-px bg-white/70" />
                      <div className="absolute left-2/3 inset-y-0 w-px bg-white/70" />
                    </div>
                  )}
                </div>

                {/* Controls Row: Zoom Slider + Rotate + Reset */}
                <div className="w-full space-y-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleZoomChange(zoom - 0.15)}
                      disabled={zoom <= 1}
                      aria-label="Zoom out"
                      className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <ZoomOut size={16} />
                    </button>
                    <input
                      type="range"
                      min={1}
                      max={3}
                      step={0.01}
                      value={zoom}
                      onChange={(e) => handleZoomChange(parseFloat(e.target.value))}
                      aria-label="Zoom level"
                      id="avatar-zoom-slider"
                      className="flex-1 accent-amber-600 cursor-pointer h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => handleZoomChange(zoom + 0.15)}
                      disabled={zoom >= 3}
                      aria-label="Zoom in"
                      className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <ZoomIn size={16} />
                    </button>
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums w-10 text-right">
                      {Math.round(zoom * 100)}%
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleRotate}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold transition-colors cursor-pointer"
                      >
                        <RotateCw size={13} />
                        Rotate 90°
                      </button>
                      <button
                        type="button"
                        onClick={handleReset}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <RotateCcw size={13} />
                        Reset
                      </button>
                    </div>

                    {/* Live Header Avatar Preview */}
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                        Preview
                      </span>
                      <div className="w-9 h-9 rounded-full overflow-hidden ring-2 ring-slate-200 dark:ring-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0">
                        {previewThumbUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={previewThumbUrl}
                            alt="Cropped avatar preview"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full bg-amber-500 text-white flex items-center justify-center text-xs font-black">
                            {avatarInitial}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-end gap-2.5 px-5 py-4 bg-slate-50/80 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={closeCropper}
                  disabled={isProcessing}
                  className="px-4 py-2.5 rounded-xl text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  id="btn-save-cropped-avatar"
                  onClick={handleSaveCropped}
                  disabled={isProcessing}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-bold shadow-lg shadow-amber-600/20 transition-all active:scale-[0.98] cursor-pointer"
                >
                  {isProcessing ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Check size={15} />
                      Save Avatar
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
