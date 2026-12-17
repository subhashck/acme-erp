import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Camera,
  Upload,
  RefreshCw,
  Check,
  X,
  Smartphone,
  User,
  AlertCircle,
  FlipHorizontal,
  ZoomIn,
  ZoomOut,
  Move,
  RotateCcw,
  Circle,
  Square,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Maximize2,
  Sliders,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";

export interface PhotoCaptureDialogProps {
  isOpen: boolean;
  onClose: () => void;
  entityType: "staff" | "student";
  entityId: number;
  entityName: string;
  entityCode?: string;
  currentPhotoUrl?: string | null;
  institution?: "hospital" | "college";
  onSuccess?: (newPhotoUrl: string) => void;
}

export function PhotoCaptureDialog({
  isOpen,
  onClose,
  entityType,
  entityId,
  entityName,
  entityCode,
  currentPhotoUrl,
  institution,
  onSuccess,
}: PhotoCaptureDialogProps) {
  // Modes: "adjust" | "choose" | "live_camera"
  const [mode, setMode] = useState<"adjust" | "choose" | "live_camera">("choose");
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Zoom & Pan adjustment state
  const [zoom, setZoom] = useState<number>(1.0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [slotShape, setSlotShape] = useState<"circle" | "rounded">(
    entityType === "student" ? "circle" : "rounded"
  );
  const [imageDimensions, setImageDimensions] = useState<{ width: number; height: number } | null>(null);

  // Panning drag tracking
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ startX: number; startY: number; initPanX: number; initPanY: number } | null>(null);
  const viewfinderRef = useRef<HTMLDivElement>(null);

  // Hidden file inputs for direct mobile camera intents
  const mobileCameraInputRef = useRef<HTMLInputElement>(null);
  const mobileRearCameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Video & Canvas for WebRTC
  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  // Viewfinder dimensions
  const VF_SIZE = 260; // 260x260 px box
  const CIRCLE_DIAMETER = 210; // circle slot diameter in px
  const RECT_WIDTH = 180; // rect slot width in px
  const RECT_HEIGHT = 225; // rect slot height in px (4:5 ratio)

  // Load safe blob URL to avoid canvas CORS taint
  const loadSafeImageUrl = useCallback(async (url: string) => {
    if (!url) return;
    try {
      if (url.startsWith("blob:") || url.startsWith("data:")) {
        setPreviewUrl(url);
        return;
      }
      const res = await fetch(url);
      if (res.ok) {
        const blob = await res.blob();
        const objUrl = URL.createObjectURL(blob);
        setPreviewUrl(objUrl);
      } else {
        setPreviewUrl(url);
      }
    } catch {
      setPreviewUrl(url);
    }
  }, []);

  // Reset state when opening/closing dialog
  useEffect(() => {
    if (isOpen) {
      setZoom(1.0);
      setPan({ x: 0, y: 0 });
      setSlotShape(entityType === "student" ? "circle" : "rounded");
      setCameraError(null);

      if (currentPhotoUrl) {
        loadSafeImageUrl(currentPhotoUrl);
        setMode("adjust");
      } else {
        setMode("choose");
        setCapturedBlob(null);
        setPreviewUrl(null);
      }
    } else {
      stopCamera();
    }
  }, [isOpen, currentPhotoUrl, entityType, loadSafeImageUrl]);

  // Clean up object URLs
  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith("blob:") && previewUrl !== currentPhotoUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl, currentPhotoUrl]);

  // Read natural image dimensions whenever previewUrl changes
  useEffect(() => {
    if (!previewUrl) {
      setImageDimensions(null);
      return;
    }
    const img = new Image();
    img.onload = () => {
      setImageDimensions({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.src = previewUrl;
  }, [previewUrl]);

  // Stop video stream
  const stopCamera = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  // Start live WebRTC camera stream
  const startCamera = async (facing: "user" | "environment" = facingMode) => {
    stopCamera();
    setCameraError(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("Live camera streaming is not supported on this device/browser. Please use the mobile camera or file upload option.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facing },
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
        audio: false,
      });

      mediaStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setMode("live_camera");
    } catch (err: any) {
      console.warn("Camera access error:", err);
      const msg = err.name === "NotAllowedError" || err.name === "PermissionDeniedError"
        ? "Camera permission was denied. Please allow camera access in browser settings or use file upload."
        : err.message || "Unable to start camera.";
      setCameraError(msg);
      // Fallback: prompt mobile camera intent
      if (mobileCameraInputRef.current) {
        mobileCameraInputRef.current.click();
      }
    }
  };

  // Switch front/back camera
  const handleToggleFacingMode = () => {
    const nextFacing = facingMode === "user" ? "environment" : "user";
    setFacingMode(nextFacing);
    startCamera(nextFacing);
  };

  // Snap photo from live video canvas
  const handleSnapLivePhoto = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (facingMode === "user") {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          toast.error("Failed to capture image frame");
          return;
        }
        stopCamera();
        setCapturedBlob(blob);
        const url = URL.createObjectURL(blob);
        setPreviewUrl(url);
        setZoom(1.0);
        setPan({ x: 0, y: 0 });
        setMode("adjust");
      },
      "image/jpeg",
      0.95
    );
  };

  // Handle image selected via native camera or file input
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please select a valid image file");
      return;
    }

    setCapturedBlob(file);
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    setZoom(1.0);
    setPan({ x: 0, y: 0 });
    setMode("adjust");
    e.target.value = "";
  };

  // Viewfinder mouse wheel zoom listener
  useEffect(() => {
    const vf = viewfinderRef.current;
    if (!vf) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const zoomDelta = -e.deltaY * 0.0015;
      setZoom((prev) => Math.min(3.5, Math.max(1.0, +(prev + zoomDelta).toFixed(2))));
    };

    vf.addEventListener("wheel", handleWheel, { passive: false });
    return () => vf.removeEventListener("wheel", handleWheel);
  }, [mode]);

  // Pointer Drag handling on viewfinder
  const handlePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initPanX: pan.x,
      initPanY: pan.y,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging || !dragStartRef.current) return;
    const deltaX = e.clientX - dragStartRef.current.startX;
    const deltaY = e.clientY - dragStartRef.current.startY;
    setPan({
      x: Math.round(dragStartRef.current.initPanX + deltaX),
      y: Math.round(dragStartRef.current.initPanY + deltaY),
    });
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (isDragging) {
      setIsDragging(false);
      dragStartRef.current = null;
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
    }
  };

  // Nudge pan position
  const handleNudge = (dx: number, dy: number) => {
    setPan((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
  };

  const handleResetFraming = () => {
    setZoom(1.0);
    setPan({ x: 0, y: 0 });
  };

  // Compute base scaling for display (guarantees image covers aperture at zoom = 1.0)
  const nW = imageDimensions?.width || 600;
  const nH = imageDimensions?.height || 600;
  const apertureW = slotShape === "circle" ? CIRCLE_DIAMETER : RECT_WIDTH;
  const apertureH = slotShape === "circle" ? CIRCLE_DIAMETER : RECT_HEIGHT;
  const baseScale = Math.max(apertureW / nW, apertureH / nH);
  const displayW = nW * baseScale;
  const displayH = nH * baseScale;

  // Render framed canvas and save to MinIO backend
  const handleSaveFramedPhoto = async () => {
    if (!previewUrl) return;

    setIsUploading(true);
    try {
      toast.loading("Rendering high-resolution framed photo...", { id: "photo-framing" });

      // Create an offscreen canvas at high printable resolution (exact 1:1 match with viewfinder slot)
      const exportW = 600;
      const exportH = slotShape === "circle" ? 600 : 750;
      const scaleFactor = exportW / apertureW;

      const canvas = document.createElement("canvas");
      canvas.width = exportW;
      canvas.height = exportH;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Could not initialize 2D render context");

      // Fill canvas background white
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, exportW, exportH);

      // Load image source
      const img = new Image();
      img.crossOrigin = "anonymous";

      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Failed to load source image for canvas rendering"));
        img.src = previewUrl;
      });

      // Canvas center
      const cx = exportW / 2;
      const cy = exportH / 2;

      // Draw transformed image (exact mathematical 1:1 scale and pan mapping)
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.translate(cx + pan.x * scaleFactor, cy + pan.y * scaleFactor);
      const totalScale = baseScale * zoom * scaleFactor;
      ctx.scale(totalScale, totalScale);
      ctx.drawImage(img, -nW / 2, -nH / 2, nW, nH);
      ctx.restore();

      // Convert canvas to Blob
      const renderedBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => {
            if (b) resolve(b);
            else reject(new Error("Failed to export canvas to image blob"));
          },
          "image/jpeg",
          0.95
        );
      });

      // Upload to MinIO backend
      toast.loading("Saving optimized photo to MinIO storage...", { id: "photo-framing" });
      const formData = new FormData();
      const fileName = `${entityType}-${entityId}-${Date.now()}.jpg`;
      formData.append("file", renderedBlob, fileName);
      formData.append("entityType", entityType);
      formData.append("id", String(entityId));
      if (institution) {
        formData.append("institution", institution);
      }

      const res = await fetch("/api/id-cards/upload-photo", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to upload photo");
      }

      toast.success("Profile photo framed and saved for ID card!", { id: "photo-framing" });
      onSuccess?.(data.photoUrl);
      onClose();
    } catch (err: any) {
      toast.error(err.message || "Failed to save photo", { id: "photo-framing" });
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="w-[96vw] max-w-md p-0 gap-0 overflow-hidden rounded-2xl border border-border shadow-2xl z-[99999] bg-card text-card-foreground flex flex-col max-h-[94vh]"
        showCloseButton={false}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between bg-muted/40 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold">
              <Camera className="w-4 h-4" />
            </div>
            <div>
              <DialogTitle className="text-sm font-bold text-foreground leading-tight">
                ID Card Photo Studio
              </DialogTitle>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {entityName} {entityCode ? `(${entityCode})` : ""} ·{" "}
                <span className="capitalize">{entityType}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="text-muted-foreground hover:text-foreground p-1 rounded-lg hover:bg-muted/80 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-5 flex-1 overflow-y-auto space-y-4">
          {cameraError && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-700 dark:text-amber-400 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Camera Access Notice</p>
                <p className="text-[11px] opacity-90 mt-0.5">{cameraError}</p>
              </div>
            </div>
          )}

          {/* ================= MODE 1: CHOOSE PHOTO SOURCE ================= */}
          {mode === "choose" && (
            <div className="space-y-4">
              {/* Current Photo Preview or Placeholder */}
              <div className="flex flex-col items-center justify-center py-2">
                <div className="relative w-28 h-36 rounded-xl border-2 border-dashed border-border overflow-hidden bg-muted/50 flex items-center justify-center shadow-inner group">
                  {currentPhotoUrl ? (
                    <img
                      src={currentPhotoUrl}
                      alt={entityName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-muted-foreground gap-1 p-2 text-center">
                      <User className="w-10 h-10 stroke-[1.5]" />
                      <span className="text-[10px] font-medium">No Photo Linked</span>
                    </div>
                  )}
                </div>

                {currentPhotoUrl && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      loadSafeImageUrl(currentPhotoUrl);
                      setMode("adjust");
                    }}
                    className="mt-2.5 text-xs h-7 px-3 flex items-center gap-1.5"
                  >
                    <Sliders className="w-3.5 h-3.5 text-primary" />
                    Adjust Zoom & Framing of Current Photo
                  </Button>
                )}

                <span className="text-[11px] text-muted-foreground mt-2">
                  Select a photo source below or adjust the existing photo
                </span>
              </div>

              {/* Action Buttons */}
              <div className="grid grid-cols-1 gap-2.5">
                {/* 1. Direct Native Mobile Camera */}
                <button
                  type="button"
                  onClick={() => mobileCameraInputRef.current?.click()}
                  className="w-full p-3.5 rounded-xl border border-primary/30 bg-primary/10 hover:bg-primary/20 text-primary flex items-center justify-between transition cursor-pointer group"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-primary text-primary-foreground flex items-center justify-center shadow-xs">
                      <Smartphone className="w-5 h-5" />
                    </div>
                    <div className="text-left">
                      <div className="text-xs font-bold text-foreground group-hover:text-primary transition">
                        Take Photo (Mobile Camera)
                      </div>
                      <div className="text-[11px] text-muted-foreground mt-0.5">
                        Opens device native camera
                      </div>
                    </div>
                  </div>
                  <Camera className="w-4 h-4 text-primary" />
                </button>

                {/* 2. Live Web Camera */}
                <button
                  type="button"
                  onClick={() => startCamera("user")}
                  className="w-full p-3.5 rounded-xl border border-border bg-card hover:bg-muted/50 text-foreground flex items-center justify-between transition cursor-pointer group"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-secondary text-secondary-foreground flex items-center justify-center shadow-xs">
                      <Camera className="w-5 h-5" />
                    </div>
                    <div className="text-left">
                      <div className="text-xs font-bold text-foreground group-hover:text-primary transition">
                        Live Webcam Viewfinder
                      </div>
                      <div className="text-[11px] text-muted-foreground mt-0.5">
                        In-browser camera with alignment guide
                      </div>
                    </div>
                  </div>
                  <RefreshCw className="w-4 h-4 text-muted-foreground" />
                </button>

                {/* 3. Upload from Gallery / Files */}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full p-3.5 rounded-xl border border-border bg-card hover:bg-muted/50 text-foreground flex items-center justify-between transition cursor-pointer group"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-muted text-foreground flex items-center justify-center shadow-xs">
                      <Upload className="w-5 h-5" />
                    </div>
                    <div className="text-left">
                      <div className="text-xs font-bold text-foreground group-hover:text-primary transition">
                        Upload Image File
                      </div>
                      <div className="text-[11px] text-muted-foreground mt-0.5">
                        Choose photo from device files
                      </div>
                    </div>
                  </div>
                  <Upload className="w-4 h-4 text-muted-foreground" />
                </button>
              </div>

              {/* Hidden Inputs */}
              <input
                ref={mobileCameraInputRef}
                type="file"
                accept="image/*"
                capture="user"
                className="hidden"
                onChange={handleFileChange}
              />
              <input
                ref={mobileRearCameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={handleFileChange}
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileChange}
              />
            </div>
          )}

          {/* ================= MODE 2: LIVE WEBRTC CAMERA ================= */}
          {mode === "live_camera" && (
            <div className="space-y-3">
              <div className="relative w-full aspect-3/4 rounded-2xl overflow-hidden bg-black flex items-center justify-center shadow-md">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${facingMode === "user" ? "-scale-x-100" : ""}`}
                />

                {/* ID Portrait Alignment Overlay */}
                <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center p-4">
                  <div className="w-44 h-56 rounded-full border-2 border-dashed border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] flex items-center justify-center">
                    <span className="text-[10px] font-medium text-white/90 bg-black/50 px-2 py-0.5 rounded-full mt-36">
                      Align Face Here
                    </span>
                  </div>
                </div>

                {/* Switch Camera Button */}
                <button
                  type="button"
                  onClick={handleToggleFacingMode}
                  className="absolute top-3 right-3 p-2 rounded-full bg-black/60 hover:bg-black/80 text-white backdrop-blur-xs transition cursor-pointer"
                  title="Switch Front / Rear Camera"
                >
                  <FlipHorizontal className="w-4 h-4" />
                </button>
              </div>

              {/* Camera Controls */}
              <div className="flex items-center gap-2 pt-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    stopCamera();
                    setMode("choose");
                  }}
                  className="flex-1 text-xs"
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleSnapLivePhoto}
                  className="flex-2 text-xs bg-primary text-primary-foreground font-bold shadow-md flex items-center justify-center gap-1.5"
                >
                  <Camera className="w-4 h-4" /> Snap Photo
                </Button>
              </div>
            </div>
          )}

          {/* ================= MODE 3: INTERACTIVE ZOOM & POSITION ADJUSTER ================= */}
          {mode === "adjust" && previewUrl && (
            <div className="space-y-3.5">
              {/* Slot Shape & Instructions */}
              <div className="flex items-center justify-between gap-2 bg-muted/40 p-2 rounded-xl border border-border">
                <span className="text-[11px] font-semibold text-foreground flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-primary" />
                  Target Slot Shape:
                </span>
                <div className="inline-flex rounded-lg border border-border bg-card p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setSlotShape("circle")}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer flex items-center gap-1 ${
                      slotShape === "circle"
                        ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Circle className="w-3 h-3" />
                    Circle Slot
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlotShape("rounded")}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer flex items-center gap-1 ${
                      slotShape === "rounded"
                        ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Square className="w-3 h-3" />
                    Rectangle Slot
                  </button>
                </div>
              </div>

              {/* Interactive Viewfinder */}
              <div className="flex flex-col items-center justify-center">
                <div
                  ref={viewfinderRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  style={{ width: `${VF_SIZE}px`, height: `${VF_SIZE}px`, touchAction: "none" }}
                  className={`relative rounded-2xl overflow-hidden bg-slate-950 select-none shadow-xl border border-border transition-all ${
                    isDragging ? "cursor-grabbing ring-2 ring-primary" : "cursor-grab"
                  }`}
                >
                  {/* Image being zoomed & panned */}
                  <img
                    src={previewUrl}
                    alt="Framing preview"
                    draggable={false}
                    style={{
                      width: `${displayW}px`,
                      height: `${displayH}px`,
                      maxWidth: "none",
                      maxHeight: "none",
                      position: "absolute",
                      left: "50%",
                      top: "50%",
                      transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px)) scale(${zoom})`,
                      transformOrigin: "center center",
                      pointerEvents: "none",
                    }}
                    className="select-none transition-transform duration-75"
                  />

                  {/* Cutout Mask Overlay (Darks outside slot, clear inside) */}
                  {slotShape === "circle" ? (
                    <svg
                      className="absolute inset-0 w-full h-full pointer-events-none"
                      viewBox={`0 0 ${VF_SIZE} ${VF_SIZE}`}
                    >
                      <defs>
                        <mask id="circle-slot-mask">
                          <rect width={VF_SIZE} height={VF_SIZE} fill="white" />
                          <circle
                            cx={VF_SIZE / 2}
                            cy={VF_SIZE / 2}
                            r={CIRCLE_DIAMETER / 2}
                            fill="black"
                          />
                        </mask>
                      </defs>
                      <rect
                        width={VF_SIZE}
                        height={VF_SIZE}
                        fill={entityType === "student" ? "rgba(37, 52, 104, 0.94)" : "rgba(15, 23, 42, 0.88)"}
                        mask="url(#circle-slot-mask)"
                      />
                      {/* Realistic Solid White Border Ring matching ID Card */}
                      <circle
                        cx={VF_SIZE / 2}
                        cy={VF_SIZE / 2}
                        r={CIRCLE_DIAMETER / 2}
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth="2.5"
                      />
                      {/* Card Contextual Text: Top Institution Title */}
                      <text
                        x={VF_SIZE / 2}
                        y={16}
                        textAnchor="middle"
                        fill="rgba(255, 255, 255, 0.88)"
                        fontSize="8.5"
                        fontWeight="bold"
                        letterSpacing="0.8"
                      >
                        {entityType === "student" ? "ACME COLLEGE OF NURSING" : "ID PHOTO FRAME"}
                      </text>
                      {/* Card Contextual Text: Bottom Entity Name */}
                      <text
                        x={VF_SIZE / 2}
                        y={VF_SIZE - 8}
                        textAnchor="middle"
                        fill="rgba(255, 255, 255, 0.95)"
                        fontSize="10"
                        fontWeight="bold"
                        letterSpacing="0.5"
                      >
                        {entityName.toUpperCase()}
                      </text>
                    </svg>
                  ) : (
                    <svg
                      className="absolute inset-0 w-full h-full pointer-events-none"
                      viewBox={`0 0 ${VF_SIZE} ${VF_SIZE}`}
                    >
                      <defs>
                        <mask id="rect-slot-mask">
                          <rect width={VF_SIZE} height={VF_SIZE} fill="white" />
                          <rect
                            x={(VF_SIZE - RECT_WIDTH) / 2}
                            y={(VF_SIZE - RECT_HEIGHT) / 2}
                            width={RECT_WIDTH}
                            height={RECT_HEIGHT}
                            rx="16"
                            fill="black"
                          />
                        </mask>
                      </defs>
                      <rect
                        width={VF_SIZE}
                        height={VF_SIZE}
                        fill="rgba(15, 23, 42, 0.88)"
                        mask="url(#rect-slot-mask)"
                      />
                      <rect
                        x={(VF_SIZE - RECT_WIDTH) / 2}
                        y={(VF_SIZE - RECT_HEIGHT) / 2}
                        width={RECT_WIDTH}
                        height={RECT_HEIGHT}
                        rx="16"
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth="2.5"
                      />
                      <text
                        x={VF_SIZE / 2}
                        y={VF_SIZE - 7}
                        textAnchor="middle"
                        fill="rgba(255, 255, 255, 0.95)"
                        fontSize="9.5"
                        fontWeight="bold"
                      >
                        {entityName.toUpperCase()}
                      </text>
                    </svg>
                  )}

                  {/* Drag Prompt Pill */}
                  <div className="absolute bottom-2 left-1/2 -translate-x-1/2 pointer-events-none px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-xs text-[10px] text-white/90 flex items-center gap-1 shadow-sm font-medium">
                    <Move className="w-3 h-3" /> Drag to pan · Scroll to zoom
                  </div>
                </div>
              </div>

              {/* Zoom & Positioning Controls */}
              <div className="p-3 bg-muted/30 rounded-xl border border-border space-y-2.5">
                {/* Zoom Slider */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                    <span className="flex items-center gap-1 text-[11px]">
                      <ZoomIn className="w-3.5 h-3.5 text-primary" /> Zoom Scale
                    </span>
                    <span className="font-mono text-[11px] text-primary bg-primary/10 px-1.5 py-0.5 rounded font-bold">
                      {Math.round(zoom * 100)}%
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.max(1.0, +(z - 0.1).toFixed(2)))}
                      className="p-1 rounded-md border border-border hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                      title="Zoom Out"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="range"
                      min="1.0"
                      max="3.0"
                      step="0.05"
                      value={zoom}
                      onChange={(e) => setZoom(parseFloat(e.target.value))}
                      className="flex-1 accent-primary h-1.5 bg-muted rounded-lg cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.min(3.0, +(z + 0.1).toFixed(2)))}
                      className="p-1 rounded-md border border-border hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                      title="Zoom In"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Position Nudges & Center */}
                <div className="flex items-center justify-between pt-1 border-t border-border/60">
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-muted-foreground font-medium mr-1">Pan Nudge:</span>
                    <button
                      type="button"
                      onClick={() => handleNudge(-8, 0)}
                      className="p-1 rounded border border-border hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                      title="Nudge Left"
                    >
                      <ArrowLeft className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNudge(8, 0)}
                      className="p-1 rounded border border-border hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                      title="Nudge Right"
                    >
                      <ArrowRight className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNudge(0, -8)}
                      className="p-1 rounded border border-border hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                      title="Nudge Up"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNudge(0, 8)}
                      className="p-1 rounded border border-border hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                      title="Nudge Down"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setPan({ x: 0, y: 0 })}
                      className="h-6 text-[10px] px-1.5 text-muted-foreground hover:text-foreground"
                      title="Center photo horizontally and vertically"
                    >
                      Center
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleResetFraming}
                      className="h-6 text-[10px] px-1.5 text-muted-foreground hover:text-foreground"
                      title="Reset Zoom and Position"
                    >
                      <RotateCcw className="w-3 h-3 mr-1" /> Reset
                    </Button>
                  </div>
                </div>
              </div>

              {/* Modal Actions */}
              <div className="flex items-center gap-2 pt-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setMode("choose")}
                  disabled={isUploading}
                  className="flex-1 text-xs"
                >
                  <Camera className="w-3.5 h-3.5 mr-1" /> Change Photo
                </Button>

                <Button
                  size="sm"
                  onClick={handleSaveFramedPhoto}
                  disabled={isUploading}
                  className="flex-2 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-md flex items-center justify-center gap-1.5"
                >
                  {isUploading ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin mr-1" /> Saving to MinIO...
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4 mr-1" /> Save & Apply to ID
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
