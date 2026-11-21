import React, { useState, useRef, useEffect } from "react";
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
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export interface PhotoCaptureDialogProps {
  isOpen: boolean;
  onClose: () => void;
  entityType: "staff" | "student";
  entityId: number;
  entityName: string;
  entityCode?: string;
  currentPhotoUrl?: string | null;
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
  onSuccess,
}: PhotoCaptureDialogProps) {
  // Capture modes: "choose" | "live_camera" | "preview"
  const [mode, setMode] = useState<"choose" | "live_camera" | "preview">("choose");
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Hidden file inputs for direct mobile camera intents
  const mobileCameraInputRef = useRef<HTMLInputElement>(null);
  const mobileRearCameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Video & Canvas for WebRTC
  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  // Reset state on open/close
  useEffect(() => {
    if (isOpen) {
      setMode("choose");
      setCapturedBlob(null);
      setPreviewUrl(null);
      setCameraError(null);
    } else {
      stopCamera();
    }
  }, [isOpen]);

  // Clean up object URLs
  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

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

  // Switch between front/back camera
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

    // Flip horizontally if front-facing user camera for natural mirror view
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
        setMode("preview");
      },
      "image/jpeg",
      0.92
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
    setMode("preview");
    e.target.value = "";
  };

  // Upload to MinIO backend
  const handleConfirmUpload = async () => {
    if (!capturedBlob) return;

    setIsUploading(true);
    const formData = new FormData();
    const fileName = `${entityType}-${entityId}-${Date.now()}.jpg`;
    formData.append("file", capturedBlob, fileName);
    formData.append("entityType", entityType);
    formData.append("id", String(entityId));

    try {
      toast.loading("Optimizing and saving photo to MinIO storage...", { id: "photo-upload" });

      const res = await fetch("/api/id-cards/upload-photo", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to upload photo");
      }

      toast.success("Profile photo saved to MinIO & updated for ID card!", { id: "photo-upload" });
      onSuccess?.(data.photoUrl);
      onClose();
    } catch (err: any) {
      toast.error(err.message || "Upload failed", { id: "photo-upload" });
    } finally {
      setIsUploading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-card text-card-foreground w-full max-w-md rounded-2xl border border-border shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-muted/40">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-foreground leading-tight">
                Profile Photo for ID Card
              </h2>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {entityName} {entityCode ? `(${entityCode})` : ""} · {entityType === "staff" ? "Staff" : "Student"}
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
        <div className="p-5 flex-1 overflow-y-auto space-y-4">
          {cameraError && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-700 dark:text-amber-400 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Camera Access Notice</p>
                <p className="text-[11px] opacity-90 mt-0.5">{cameraError}</p>
              </div>
            </div>
          )}

          {/* MODE 1: CHOOSE CAPTURE METHOD */}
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
                <span className="text-[11px] text-muted-foreground mt-2">
                  ISO Standard 4:5 Portrait Ratio for PVC Cards
                </span>
              </div>

              {/* Action Buttons */}
              <div className="grid grid-cols-1 gap-2.5">
                {/* 1. Direct Native Mobile Camera Button (Trigger capture="user") */}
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
                        Opens device native front camera
                      </div>
                    </div>
                  </div>
                  <Camera className="w-4 h-4 text-primary" />
                </button>

                {/* 2. Live Web Camera (WebRTC) */}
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
                        In-browser camera with face framing guide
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
                        Choose photo from device library or files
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

          {/* MODE 2: LIVE WEBRTC CAMERA VIEWFINDER */}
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

          {/* MODE 3: PREVIEW & CONFIRM */}
          {mode === "preview" && previewUrl && (
            <div className="space-y-4">
              <div className="flex flex-col items-center justify-center">
                <div className="w-40 h-52 rounded-xl overflow-hidden border-2 border-primary shadow-lg bg-black flex items-center justify-center">
                  <img
                    src={previewUrl}
                    alt="Preview"
                    className="w-full h-full object-cover"
                  />
                </div>
                <p className="text-[11px] text-muted-foreground mt-2">
                  Will be automatically auto-cropped and optimized for CR80 PVC ID cards.
                </p>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setCapturedBlob(null);
                    setPreviewUrl(null);
                    setMode("choose");
                  }}
                  disabled={isUploading}
                  className="flex-1 text-xs"
                >
                  <RefreshCw className="w-3.5 h-3.5 mr-1" /> Retake / Change
                </Button>

                <Button
                  size="sm"
                  onClick={handleConfirmUpload}
                  disabled={isUploading}
                  className="flex-2 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-md flex items-center justify-center gap-1.5"
                >
                  {isUploading ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin mr-1" /> Saving to MinIO...
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4 mr-1" /> Save to MinIO Storage
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
