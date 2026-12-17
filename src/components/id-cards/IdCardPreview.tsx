import React, { useState, useEffect, useRef } from "react";
import QRCode from "qrcode";
import {
  QrCode as QrIcon,
  RotateCw,
  Move,
  Upload,
  RotateCcw,
  Sparkles,
  ImageDown,
  Camera,
  Files,
  Columns2,
  ChevronDown,
  ShieldCheck,
  ExternalLink,
  Phone,
} from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "@/ui/badge";
import type {
  IdCardLayoutConfig,
  IdCardPositionsConfig,
  IdCardElementPosition,
} from "../../../server/db/schema-idcards";
import type { CardRenderData } from "../../lib/id-card-pdf";
import { formatValidityRange } from "../../lib/id-card-pdf";
import { formatDateDdMonYyyy } from "../../utils/format";
import {
  captureElementToPng,
  downloadPngBlob,
  createCompositeSideBySidePng,
  formatCardPngFilename,
} from "../../lib/id-card-png";
import { BarcodeSvg } from "./BarcodeSvg";
import { toast } from "sonner";

interface IdCardPreviewProps {
  card: CardRenderData;
  config: IdCardLayoutConfig;
  orientation: "portrait" | "landscape";
  showFlipButton?: boolean;
  showPngDownload?: boolean;
  isDesignerMode?: boolean;
  onPositionChange?: (elementKey: keyof IdCardPositionsConfig, pos: IdCardElementPosition) => void;
  onResetPositions?: () => void;
}

interface DraggableItemProps {
  id: keyof IdCardPositionsConfig;
  defaultPos: { x: number; y: number };
  currentPos?: { x: number; y: number };
  isDesignerMode: boolean;
  onPositionChange?: (id: keyof IdCardPositionsConfig, pos: IdCardElementPosition) => void;
  label: string;
  isCentered?: boolean;
  className?: string;
  children: React.ReactNode;
  cardRef: React.RefObject<HTMLDivElement | null>;
  onSnapChange?: (isSnapped: boolean) => void;
}

function DraggableItem({
  id,
  defaultPos,
  currentPos,
  isDesignerMode,
  onPositionChange,
  label,
  isCentered = false,
  className = "",
  children,
  cardRef,
  onSnapChange,
}: DraggableItemProps) {
  const [isDragging, setIsDragging] = useState(false);
  const pos = currentPos || defaultPos;
  const dragStartRef = useRef<{ startX: number; startY: number; initX: number; initY: number } | null>(null);

  if (!isDesignerMode) {
    return (
      <div
        style={{
          position: "absolute",
          left: `${pos.x}%`,
          top: `${pos.y}%`,
          transform: isCentered ? "translate(-50%, 0)" : undefined,
        }}
        className={className}
      >
        {children}
      </div>
    );
  }

  const handlePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initX: pos.x,
      initY: pos.y,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging || !dragStartRef.current || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const deltaXPercent = ((e.clientX - dragStartRef.current.startX) / rect.width) * 100;
    const deltaYPercent = ((e.clientY - dragStartRef.current.startY) / rect.height) * 100;

    let newX = Math.round(dragStartRef.current.initX + deltaXPercent);
    let newY = Math.round(dragStartRef.current.initY + deltaYPercent);

    // Bounding limits within card canvas
    newX = Math.max(2, Math.min(95, newX));
    newY = Math.max(2, Math.min(94, newY));

    // Horizontal center snapping
    const isSnapped = isCentered && Math.abs(newX - 50) <= 2.5;
    if (isSnapped) {
      newX = 50;
    }
    onSnapChange?.(isSnapped);

    onPositionChange?.(id, { x: newX, y: newY });
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (isDragging) {
      setIsDragging(false);
      dragStartRef.current = null;
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
      onSnapChange?.(false);
    }
  };

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={{
        position: "absolute",
        left: `${pos.x}%`,
        top: `${pos.y}%`,
        transform: isCentered ? "translate(-50%, 0)" : undefined,
        touchAction: "none",
        cursor: isDragging ? "grabbing" : "grab",
      }}
      className={`group select-none transition-shadow ${
        isDragging
          ? "ring-2 ring-primary ring-offset-2 z-50 shadow-2xl scale-[1.02]"
          : "hover:ring-1.5 hover:ring-primary/80 hover:ring-dashed z-20"
      } ${className}`}
    >
      {/* Real-time coordinate tag pill on drag / hover */}
      <div
        className={`absolute -top-5 left-1/2 -translate-x-1/2 pointer-events-none transition-all duration-150 bg-primary text-primary-foreground text-[8.5px] px-1.5 py-0.5 rounded font-mono shadow-md whitespace-nowrap z-50 flex items-center gap-1 leading-none ${
          isDragging ? "opacity-100 scale-105" : "opacity-0 group-hover:opacity-100"
        }`}
      >
        <Move className="w-2.5 h-2.5 opacity-80" />
        <span>{label}</span>
        <span className="opacity-90 font-bold">
          ({Math.round(pos.x)}%, {Math.round(pos.y)}%)
        </span>
      </div>
      {children}
    </div>
  );
}

export function IdCardPreview({
  card,
  config,
  orientation,
  showFlipButton = true,
  showPngDownload = true,
  isDesignerMode = false,
  onPositionChange,
  onResetPositions,
}: IdCardPreviewProps) {
  const [side, setSide] = useState<"front" | "back">("front");
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [isCenterSnapped, setIsCenterSnapped] = useState(false);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [showPngMenu, setShowPngMenu] = useState(false);
  const cardContainerRef = useRef<HTMLDivElement>(null);

  const isAconStudent =
    card.entityType === "student" || config.theme?.cardVariant === "acon-official-student";

  const isAcmeStaff =
    orientation !== "landscape" &&
    (config.theme?.cardVariant === "acme-official-staff" ||
      (!isAconStudent && Boolean(config.background?.useCustomBackground || config.background?.frontImageUrl)));

  // Forced portrait if it's the ACON student or ACME staff template
  const isLandscape = (isAconStudent || isAcmeStaff) ? false : orientation === "landscape";
  const hasLandscapeCustomFrontBg =
    isLandscape &&
    Boolean(config.background?.frontImageUrl && config.background?.useCustomBackground !== false);
  const hasLandscapeCustomBackBg =
    isLandscape &&
    Boolean(config.background?.backImageUrl && config.background?.useCustomBackground !== false);
  const primaryColor = config.theme.primaryColor || (isAconStudent ? "#2f3e83" : isAcmeStaff ? "#008751" : "#0284c7");
  const secondaryColor = config.theme.secondaryColor || (isAconStudent ? "#b8c8f5" : isAcmeStaff ? "#f39200" : "#0f172a");

  const isTermsActive = config.termsEnabled !== undefined ? config.termsEnabled : (isAconStudent ? true : false);

  const isLocationQr = config.qrCode?.type === "location";
  const isBarcodeVertical =
    config.barcode?.orientation === "vertical" ||
    (isAconStudent && config.barcode?.orientation !== "horizontal");

  // Tamper-evident anti-counterfeit live verification link
  const liveVerifyUrl = typeof window !== "undefined"
    ? `${window.location.origin}/verify/id/${card.qrVerifyToken || "sample"}`
    : `https://acmehospital.com/verify/id/${card.cardSerialNo || "sample"}`;

  const qrTargetUrl = isLocationQr
    ? config.qrCode?.locationUrl || "https://maps.google.com/?q=Acme+College+of+Nursing+Imphal"
    : liveVerifyUrl;

  const [verifyQrDataUrl, setVerifyQrDataUrl] = useState<string>("");

  useEffect(() => {
    QRCode.toDataURL(qrTargetUrl, {
      margin: 1,
      width: 200,
      color: { dark: isAconStudent ? "#253468" : "#000000", light: "#ffffff" },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [qrTargetUrl, isAconStudent, isAcmeStaff]);

  useEffect(() => {
    QRCode.toDataURL(liveVerifyUrl, {
      margin: 0,
      width: 140,
      color: { dark: isAconStudent ? "#ffffff" : "#000000", light: "#00000000" },
    })
      .then(setVerifyQrDataUrl)
      .catch(() => {});
  }, [liveVerifyUrl, isAconStudent, isAcmeStaff]);

  // Card dimensions: 54mm x 85.6mm (aspect ratio approx 1 : 1.585)
  // Scaled for high DPI screen display:
  const cardStyle: React.CSSProperties = isLandscape
    ? { width: "360px", height: "228px" }
    : { width: "230px", height: "365px" };

  // Student batch / validity resolution (e.g. 2024-2028 or NOV-2028)
  const batchValidity = card.validUntil
    ? formatDateDdMonYyyy(card.validUntil)
    : card.academicYear || card.department || "2024-2028";

  const renderDraggableSignature = (opts: {
    defaultY: number;
    imgBaseH: number;
    imgMaxW: number;
    lineBaseW: number;
    fontBase: number;
    defaultLabel: string;
    isWhiteTheme?: boolean;
  }) => {
    const scale = (config.signature?.scale ?? 100) / 100;
    const sigImg = config.signature?.imageUrl || config.signature?.signatureImageUrl;
    return (
      <DraggableItem
        id="signature"
        defaultPos={{ x: 50, y: opts.defaultY }}
        currentPos={config.positions?.signature}
        isDesignerMode={isDesignerMode}
        onPositionChange={onPositionChange}
        label="Signatory"
        isCentered={true}
        cardRef={cardContainerRef}
        onSnapChange={setIsCenterSnapped}
        className="text-center flex flex-col items-center"
      >
        <div className="flex flex-col items-center justify-center pointer-events-none">
          {sigImg ? (
            <img
              src={sigImg}
              alt="Signature"
              style={{
                height: `${Math.round(opts.imgBaseH * scale)}px`,
                maxWidth: `${Math.round(opts.imgMaxW * scale)}px`,
              }}
              className={`object-contain drop-shadow-xs ${
                opts.isWhiteTheme ? "-mb-0.5 filter invert brightness-0" : "-mb-1"
              }`}
            />
          ) : (
            config.signature?.showLine !== false && (
              <div
                style={{ width: `${Math.round(opts.lineBaseW * scale)}px` }}
                className={`mb-0.5 ${
                  opts.isWhiteTheme ? "border-b border-white/80" : "border-b border-black"
                }`}
              />
            )
          )}
          <span
            style={{
              fontSize: `${(opts.fontBase * Math.max(0.75, Math.min(1.4, scale))).toFixed(1)}px`,
            }}
            className={
              opts.isWhiteTheme
                ? "font-serif font-medium text-white tracking-wide leading-none drop-shadow-xs"
                : "font-semibold text-black tracking-wide leading-none"
            }
          >
            {config.signature?.label || opts.defaultLabel}
          </span>
        </div>
      </DraggableItem>
    );
  };

  const renderDraggableHospitalContact = (targetSide: "front" | "back", isWhiteTheme = false) => {
    const phone = (config.hospitalContact?.phone || "").trim();
    if (!config.hospitalContact?.enabled || !phone) return null;
    if ((config.hospitalContact?.side || "back") !== targetSide) return null;

    const label = (config.hospitalContact?.label ?? "Hospital Contact").trim();
    return (
      <DraggableItem
        id="hospitalContact"
        defaultPos={{ x: 50, y: targetSide === "front" ? 83 : 91 }}
        currentPos={config.positions?.hospitalContact}
        isDesignerMode={isDesignerMode}
        onPositionChange={onPositionChange}
        label="Hospital Contact"
        isCentered={true}
        cardRef={cardContainerRef}
        onSnapChange={setIsCenterSnapped}
        className="w-[92%] text-center flex justify-center"
      >
        <div className="inline-flex items-center gap-1 px-1 py-0.5 text-[7.5px] leading-tight select-none text-white drop-shadow-xs">
          <Phone className="w-2.5 h-2.5 shrink-0 text-white" />
          {label && (
            <span className="font-semibold text-white/90">
              {label}:
            </span>
          )}
          <span className="font-mono font-bold tracking-tight">{phone}</span>
        </div>
      </DraggableItem>
    );
  };

  // High-Resolution 300+ DPI PNG Exporter
  const handleExportPng = async (mode: "current" | "both" | "composite") => {
    if (!cardContainerRef.current) return;
    try {
      setIsExportingPng(true);
      setShowPngMenu(false);
      toast.loading("Generating high-resolution 300+ DPI PNG...", { id: "export-png" });

      const originalSide = side;

      if (mode === "current") {
        const blob = await captureElementToPng(cardContainerRef.current, 4);
        const filename = formatCardPngFilename(card, side);
        downloadPngBlob(blob, filename);
        toast.success(`Downloaded ${side === "front" ? "Front" : "Back"} PNG!`, { id: "export-png" });
      } else if (mode === "both") {
        // 1. Capture Front
        setSide("front");
        await new Promise((r) => setTimeout(r, 160));
        if (!cardContainerRef.current) throw new Error("Card element not found");
        const frontBlob = await captureElementToPng(cardContainerRef.current, 4);
        downloadPngBlob(frontBlob, formatCardPngFilename(card, "front"));

        // 2. Capture Back
        setSide("back");
        await new Promise((r) => setTimeout(r, 160));
        if (!cardContainerRef.current) throw new Error("Card element not found");
        const backBlob = await captureElementToPng(cardContainerRef.current, 4);
        downloadPngBlob(backBlob, formatCardPngFilename(card, "back"));

        // Restore original side
        setSide(originalSide);
        toast.success("Downloaded Front & Back PNGs!", { id: "export-png" });
      } else if (mode === "composite") {
        const html2canvas = (await import("html2canvas-pro")).default;

        // 1. Render Front Canvas
        setSide("front");
        await new Promise((r) => setTimeout(r, 160));
        if (!cardContainerRef.current) throw new Error("Card element not found");
        const frontCanvas = await html2canvas(cardContainerRef.current, {
          scale: 4,
          useCORS: true,
          allowTaint: true,
          backgroundColor: null,
          logging: false,
        });

        // 2. Render Back Canvas
        setSide("back");
        await new Promise((r) => setTimeout(r, 160));
        if (!cardContainerRef.current) throw new Error("Card element not found");
        const backCanvas = await html2canvas(cardContainerRef.current, {
          scale: 4,
          useCORS: true,
          allowTaint: true,
          backgroundColor: null,
          logging: false,
        });

        // Restore original side
        setSide(originalSide);

        // 3. Composite into single side-by-side PNG
        const compositeBlob = await createCompositeSideBySidePng(frontCanvas, backCanvas, 40);
        downloadPngBlob(compositeBlob, formatCardPngFilename(card, "composite"));
        toast.success("Downloaded Side-by-Side Composite PNG!", { id: "export-png" });
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to generate PNG", { id: "export-png" });
    } finally {
      setIsExportingPng(false);
    }
  };

  return (
    <div className="flex flex-col items-center gap-3 w-full max-w-full">
      {/* Side Toggle & Drag-and-Drop Mode Toolbar */}
      <div className="flex items-center gap-2 flex-wrap justify-center">
        {showFlipButton && (
          <div className="inline-flex rounded-lg border border-border bg-muted p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setSide("front")}
              className={`px-3 py-1 rounded-md font-medium transition-colors cursor-pointer text-xs ${
                side === "front"
                  ? "bg-card text-foreground shadow-xs font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Front Side
            </button>
            <button
              type="button"
              onClick={() => setSide("back")}
              className={`px-3 py-1 rounded-md font-medium transition-colors cursor-pointer text-xs ${
                side === "back"
                  ? "bg-card text-foreground shadow-xs font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Back Side
            </button>
          </div>
        )}

        {showFlipButton && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            onClick={() => setSide(side === "front" ? "back" : "front")}
          >
            <RotateCw className="w-3.5 h-3.5 mr-1" /> Flip
          </Button>
        )}

        {/* Generate as PNG Button with Options */}
        {showPngDownload && (
          <div className="relative">
            <div className="inline-flex rounded-md shadow-xs">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleExportPng("current")}
                disabled={isExportingPng}
                className="h-7 px-2.5 text-xs text-foreground hover:bg-muted cursor-pointer rounded-r-none border-r-0"
                title={`Download ${side === "front" ? "Front" : "Back"} high-res 300+ DPI PNG`}
              >
                <ImageDown className="w-3.5 h-3.5 mr-1 text-primary" />
                {isExportingPng ? "Generating..." : `Download ${side === "front" ? "Front" : "Back"} PNG`}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowPngMenu((prev) => !prev)}
                disabled={isExportingPng}
                className="h-7 px-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer rounded-l-none"
                title="More PNG export options"
              >
                <ChevronDown className="w-3 h-3" />
              </Button>
            </div>

            {showPngMenu && (
              <div className="absolute right-0 top-full mt-1 w-54 bg-popover text-popover-foreground border border-border rounded-lg shadow-xl z-50 p-1 text-xs space-y-0.5 animate-in fade-in-50 zoom-in-95">
                <button
                  type="button"
                  onClick={() => handleExportPng("current")}
                  className="w-full text-left px-2.5 py-1.5 rounded hover:bg-muted cursor-pointer flex items-center gap-2"
                >
                  <Camera className="w-3.5 h-3.5 text-primary" />
                  <span>Current ({side.toUpperCase()}) PNG (300 DPI)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportPng("both")}
                  className="w-full text-left px-2.5 py-1.5 rounded hover:bg-muted cursor-pointer flex items-center gap-2"
                >
                  <Files className="w-3.5 h-3.5 text-primary" />
                  <span>Both Sides (2 PNG Files)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportPng("composite")}
                  className="w-full text-left px-2.5 py-1.5 rounded hover:bg-muted cursor-pointer flex items-center gap-2"
                >
                  <Columns2 className="w-3.5 h-3.5 text-primary" />
                  <span>Side-by-Side Composite PNG</span>
                </button>
              </div>
            )}
          </div>
        )}

        {isDesignerMode && onResetPositions && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 px-2 text-xs cursor-pointer text-muted-foreground hover:text-foreground"
            onClick={onResetPositions}
            title="Reset dragged elements to canonical coordinates"
          >
            <RotateCcw className="w-3 h-3 mr-1" /> Reset Positions
          </Button>
        )}
      </div>

      {isDesignerMode && (
        <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 bg-muted/50 px-2.5 py-1 rounded-full border border-border">
          <Sparkles className="w-3 h-3 text-primary shrink-0" />
          <span>Click & drag text elements on card to position</span>
        </div>
      )}

      {/* Live Tamper-Evident Anti-Counterfeit Verification Link Widget */}
      <div className="w-full max-w-[320px] bg-emerald-50/90 dark:bg-emerald-950/40 rounded-xl p-2.5 border border-emerald-200 dark:border-emerald-800 text-xs select-none space-y-1 shadow-xs">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5 text-[11px]">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> Tamper-Evident Anti-Counterfeit Verification
          </span>
          <Badge variant="outline" className="text-[9px] bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700 py-0 h-4">
            Live Link
          </Badge>
        </div>
        <div className="text-[10px] text-muted-foreground font-mono truncate bg-white/70 dark:bg-black/30 px-2 py-1 rounded border border-emerald-100 dark:border-emerald-900/50">
          {liveVerifyUrl}
        </div>
        <div className="pt-0.5 flex items-center justify-between text-[10px]">
          <span className="text-muted-foreground font-mono">Token: {card.qrVerifyToken || "sample"}</span>
          <a
            href={`/verify/id/${card.qrVerifyToken || "acon-sample-credential-verify"}`}
            target="_blank"
            rel="noreferrer"
            className="text-primary hover:underline font-medium inline-flex items-center gap-1"
          >
            Open Verification Portal <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Responsive Card Container */}
      <div className="w-full flex items-center justify-center overflow-x-hidden p-1">
        <div
          className={
            isLandscape
              ? "origin-center transform scale-[0.80] sm:scale-100 transition-transform -my-5 sm:my-0"
              : "origin-center transform scale-[0.90] sm:scale-100 transition-transform -my-3.75 sm:my-0"
          }
        >
          <div
            ref={cardContainerRef}
            style={cardStyle}
            className="relative bg-white rounded-xl shadow-md dark:shadow-2xl dark:shadow-black/80 border border-slate-200/90 dark:border-slate-700/80 overflow-hidden select-none flex flex-col justify-between text-slate-900 transition-all duration-300 font-sans shrink-0"
          >
            {/* Center Snapping Vertical Guideline */}
            {isCenterSnapped && (
              <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-0.5 border-l-2 border-dashed border-primary z-40 pointer-events-none opacity-80" />
            )}

            {side === "front" ? (
              // ================= FRONT SIDE =================
              isAconStudent ? (
                /* OFFICIAL ACON STUDENT ID CARD FRONT - USES ONLY BG IMAGE + DRAGGABLE OVERLAYS */
                <div className="relative w-full h-full overflow-hidden select-none">
                  {/* Full Canvas Background Image */}
                  <img
                    src={config.background?.frontImageUrl || "/templates/acon-student-front.jpg"}
                    alt="Student Card Front Background"
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none"
                  />

                  {/* 1. Circular Student Photograph (Static) */}
                  {(() => {
                    const photoY =
                      config.positions?.photo?.y != null && (config.positions.photo.y < 23.8 || config.positions.photo.y === 28)
                        ? 24
                        : (config.positions?.photo?.y ?? 24);
                    const photoX = config.positions?.photo?.x ?? 50;
                    return (
                      <div
                        style={{
                          position: "absolute",
                          left: `${photoX}%`,
                          top: `${photoY}%`,
                          transform: "translate(-50%, 0)",
                        }}
                        className="pointer-events-none select-none z-20"
                      >
                        <div className="w-27.5 h-27.5 rounded-full overflow-hidden flex items-center justify-center">
                          <img
                            src={card.photoUrl || "/templates/generic-avatar.png"}
                            alt={card.name}
                            className="w-full h-full object-cover"
                            style={{
                              transform: card.photoZoom ? `scale(${card.photoZoom})` : undefined,
                              objectPosition: card.photoPosition
                                ? `${card.photoPosition.x}% ${card.photoPosition.y}%`
                                : undefined,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })()}

                  {/* 2. Student Full Name (Draggable) */}
                  <DraggableItem
                    id="name"
                    defaultPos={{ x: 50, y: 56 }}
                    currentPos={config.positions?.name}
                    isDesignerMode={isDesignerMode}
                    onPositionChange={onPositionChange}
                    label="Student Name"
                    isCentered={true}
                    cardRef={cardContainerRef}
                    onSnapChange={setIsCenterSnapped}
                    className="w-full px-2 text-center"
                  >
                    <span className="font-bold text-[12.5px] text-white tracking-wide leading-tight inline-block text-center drop-shadow-xs">
                      {card.name}
                    </span>
                  </DraggableItem>

                  {/* 3. Detail Rows (Draggable) */}
                  <DraggableItem
                    id="details"
                    defaultPos={isBarcodeVertical ? { x: 13, y: 63 } : { x: 6, y: 63 }}
                    currentPos={config.positions?.details}
                    isDesignerMode={isDesignerMode}
                    onPositionChange={onPositionChange}
                    label="Details Block"
                    isCentered={false}
                    cardRef={cardContainerRef}
                    className={isBarcodeVertical ? "w-[82%]" : "w-[88%]"}
                  >
                    <div className="space-y-0.5 text-[8.5px] font-medium text-white drop-shadow-xs">
                      <div className="grid grid-cols-[68px_10px_1fr] items-baseline">
                        <span className="font-semibold text-white/90">Validity</span>
                        <span>:</span>
                        <span className="font-bold">{batchValidity}</span>
                      </div>
                      <div className="grid grid-cols-[68px_10px_1fr] items-baseline">
                        <span className="font-semibold text-white/90">Date of Birth</span>
                        <span>:</span>
                        <span>{formatDateDdMonYyyy(card.dob) || "11-MAR-2006"}</span>
                      </div>
                      <div className="grid grid-cols-[68px_10px_1fr] items-baseline">
                        <span className="font-semibold text-white/90">Blood Group</span>
                        <span>:</span>
                        <span>{card.bloodGroup || "N/A"}</span>
                      </div>
                      <div className="grid grid-cols-[68px_10px_1fr] items-baseline">
                        <span className="font-semibold text-white/90">Parent's No.</span>
                        <span>:</span>
                        <span>{card.emergencyContact || "+91 8076 417 706"}</span>
                      </div>
                    </div>
                  </DraggableItem>

                  {/* 3. Anti-Counterfeit Verification Barcode / QR (Draggable) */}
                  {config.barcode?.enabled !== false && (
                    <DraggableItem
                      id="barcode"
                      defaultPos={isBarcodeVertical ? { x: 5.5, y: 78 } : { x: 50, y: 76.5 }}
                      currentPos={config.positions?.barcode}
                      isDesignerMode={isDesignerMode}
                      onPositionChange={onPositionChange}
                      label={isBarcodeVertical ? "Vertical QR" : "Verification QR"}
                      isCentered={!isBarcodeVertical}
                      cardRef={cardContainerRef}
                      onSnapChange={setIsCenterSnapped}
                      className={isBarcodeVertical ? "select-none" : "text-center flex flex-col items-center"}
                    >
                      {isBarcodeVertical ? (
                        <div className="-rotate-90 origin-top-left flex items-center gap-1.5 whitespace-nowrap select-none">
                          <div className="w-5.5 h-5.5 shrink-0 flex items-center justify-center">
                            {verifyQrDataUrl ? (
                              <img src={verifyQrDataUrl} alt="Verify QR" className="w-full h-full object-contain" />
                            ) : (
                              <QrIcon className="w-4 h-4 text-white" />
                            )}
                          </div>
                          <div className="flex items-center gap-1 leading-none text-white drop-shadow-xs">
                            <span className="text-[5.5px] font-bold uppercase flex items-center gap-0.5 tracking-wider">
                              <ShieldCheck className="w-2 h-2 text-emerald-400 inline shrink-0" />
                              VERIFY
                            </span>
                            <span className="text-[5.5px] font-mono font-bold tracking-wider opacity-90">
                              {card.code || card.cardSerialNo}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 select-none text-white drop-shadow-xs">
                          <div className="w-7 h-7 shrink-0 flex items-center justify-center">
                            {verifyQrDataUrl ? (
                              <img src={verifyQrDataUrl} alt="Verify QR" className="w-full h-full object-contain" />
                            ) : (
                              <QrIcon className="w-4 h-4 text-white" />
                            )}
                          </div>
                          <div className="flex flex-col text-left leading-tight">
                            <span className="text-[6px] font-bold uppercase flex items-center gap-0.5 tracking-wider">
                              <ShieldCheck className="w-2.5 h-2.5 text-emerald-400 inline shrink-0" />
                              VERIFY CREDENTIAL
                            </span>
                            <span className="text-[5.5px] font-mono font-bold tracking-wider opacity-90">
                              {card.code || card.cardSerialNo}
                            </span>
                            <span className="text-[4.5px] text-white/80 font-mono">
                              scan for authenticity
                            </span>
                          </div>
                        </div>
                      )}
                    </DraggableItem>
                  )}

                  {/* 4. Authorized Signatory Designation (Draggable) */}
                  {config.signature?.enabled !== false &&
                    (config.signature?.side || "front") === "front" &&
                    renderDraggableSignature({
                      defaultY: 86,
                      imgBaseH: 24,
                      imgMaxW: 100,
                      lineBaseW: 80,
                      fontBase: 8.5,
                      defaultLabel: "Principal Signature",
                      isWhiteTheme: true,
                    })}

                  {/* 5. Optional Hospital Contact No. (if placed on front) */}
                  {renderDraggableHospitalContact("front", true)}
                </div>
              ) : isAcmeStaff ? (
                /* OFFICIAL ACME STAFF ID CARD FRONT */
                <div className="relative w-full h-full overflow-hidden select-none">
                  {/* Full Canvas Background Image */}
                  <img
                    src={config.background?.frontImageUrl || "/templates/acme-staff-front.jpg"}
                    alt="Staff Card Front Background"
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none"
                  />

                  {/* 1. Staff Photograph (Static) */}
                  {(() => {
                    const photoY = config.positions?.photo?.y ?? 19;
                    const photoX = config.positions?.photo?.x ?? 50;
                    const photoScale = (config.photo?.scale ?? 100) / 100;
                    const photoW = Math.round(96 * photoScale);
                    const photoH = Math.round(116 * photoScale);
                    return (
                      <div
                        style={{
                          position: "absolute",
                          left: `${photoX}%`,
                          top: `${photoY}%`,
                          transform: "translate(-50%, 0)",
                        }}
                        className="pointer-events-none select-none z-20"
                      >
                        <div
                          className="rounded-lg overflow-hidden flex items-center justify-center border-2 border-[#f39200] shadow-xs"
                          style={{
                            width: `${photoW}px`,
                            height: `${photoH}px`,
                            borderColor: config.theme?.secondaryColor || "#f39200",
                          }}
                        >
                          <img
                            src={card.photoUrl || "/templates/generic-avatar.png"}
                            alt={card.name}
                            className="w-full h-full object-cover"
                            style={{
                              transform: card.photoZoom ? `scale(${card.photoZoom})` : undefined,
                              objectPosition: card.photoPosition
                                ? `${card.photoPosition.x}% ${card.photoPosition.y}%`
                                : undefined,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })()}

                  {/* 2. Staff Full Name */}
                  <DraggableItem
                    id="name"
                    defaultPos={{ x: 50, y: 52 }}
                    currentPos={config.positions?.name}
                    isDesignerMode={isDesignerMode}
                    onPositionChange={onPositionChange}
                    label="Full Name"
                    isCentered={true}
                    cardRef={cardContainerRef}
                    onSnapChange={setIsCenterSnapped}
                    className="w-full px-2 text-center"
                  >
                    <span className="font-bold text-[12px] text-[#008751] uppercase tracking-wide leading-tight inline-block text-center drop-shadow-xs">
                      {card.name}
                    </span>
                  </DraggableItem>

                  {/* 3. Designation */}
                  <DraggableItem
                    id="role"
                    defaultPos={{ x: 50, y: 58.5 }}
                    currentPos={config.positions?.role}
                    isDesignerMode={isDesignerMode}
                    onPositionChange={onPositionChange}
                    label="Designation"
                    isCentered={true}
                    cardRef={cardContainerRef}
                    onSnapChange={setIsCenterSnapped}
                    className="w-full px-2 text-center"
                  >
                    <span className="font-bold text-[10px] text-[#0f172a] leading-tight inline-block text-center">
                      {card.role || "Hospital Staff"}
                    </span>
                  </DraggableItem>

                  {/* 4. Emp ID */}
                  <DraggableItem
                    id="code"
                    defaultPos={{ x: 50, y: 65.5 }}
                    currentPos={config.positions?.code}
                    isDesignerMode={isDesignerMode}
                    onPositionChange={onPositionChange}
                    label="Emp ID"
                    isCentered={true}
                    cardRef={cardContainerRef}
                    onSnapChange={setIsCenterSnapped}
                    className="w-full px-2 text-center"
                  >
                    <span className="font-mono font-bold text-[9.5px] text-[#008751] bg-[#008751]/10 px-2 py-0.5 rounded border border-[#008751]/20 inline-block text-center">
                      Emp ID : {card.code}
                    </span>
                  </DraggableItem>

                  {/* Optional QR Code (pure black QR, paired with Front Hospital Contact if enabled) */}
                  {config.barcode?.enabled && (() => {
                    const frontContactPhone =
                      config.hospitalContact?.enabled &&
                      (config.hospitalContact?.side || "back") === "front"
                        ? (config.hospitalContact?.phone || "").trim()
                        : "";
                    const frontContactLabel = (config.hospitalContact?.label ?? "Hospital Contact").trim();
                    return (
                      <DraggableItem
                        id="barcode"
                        defaultPos={{ x: 50, y: 78 }}
                        currentPos={config.positions?.barcode}
                        isDesignerMode={isDesignerMode}
                        onPositionChange={onPositionChange}
                        label={frontContactPhone ? "Verification QR & Contact" : "Verification QR"}
                        isCentered={true}
                        cardRef={cardContainerRef}
                        onSnapChange={setIsCenterSnapped}
                      >
                        <div className="flex items-center justify-center gap-2 select-none">
                          <div className={`${frontContactPhone ? "w-6.5 h-6.5" : "w-6 h-6"} shrink-0 flex items-center justify-center`}>
                            {verifyQrDataUrl ? (
                              <img src={verifyQrDataUrl} alt="Verify QR" className="w-full h-full object-contain" />
                            ) : (
                              <QrIcon className="w-5 h-5 text-black" />
                            )}
                          </div>
                          {frontContactPhone && (
                            <div className="flex flex-col text-left leading-tight border-l border-slate-300 pl-2">
                              {frontContactLabel && (
                                <span className="text-[6.5px] font-semibold text-slate-600 uppercase tracking-wide leading-none mb-0.5 whitespace-nowrap">
                                  {frontContactLabel}
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1 text-[8px] font-mono font-bold text-slate-900 leading-none whitespace-nowrap">
                                <Phone className="w-2.5 h-2.5 text-[#008751] shrink-0" />
                                <span>{frontContactPhone}</span>
                              </span>
                            </div>
                          )}
                        </div>
                      </DraggableItem>
                    );
                  })()}

                  {/* Optional Signature if placed on front */}
                  {config.signature?.enabled &&
                    (config.signature?.side || "front") === "front" &&
                    renderDraggableSignature({
                      defaultY: 88,
                      imgBaseH: 44,
                      imgMaxW: 130,
                      lineBaseW: 112,
                      fontBase: 9.5,
                      defaultLabel: "Authorised Signature",
                    })}

                  {/* Standalone Hospital Contact No. on front only when Front QR is off */}
                  {!config.barcode?.enabled && renderDraggableHospitalContact("front")}
                </div>
              ) : (
                /* STANDARD STAFF / CLINICAL FRONT */
                <div className="relative flex flex-col h-full justify-between">
                  {hasLandscapeCustomFrontBg && config.background?.frontImageUrl && (
                    <img
                      src={config.background.frontImageUrl}
                      alt="Card Front Background"
                      className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
                    />
                  )}

                  {/* Header Banner (hidden when custom landscape artwork provides the header) */}
                  {!hasLandscapeCustomFrontBg && (
                    <div
                      style={{ backgroundColor: primaryColor }}
                      className="px-2.5 py-2 text-white text-center shadow-sm relative z-10"
                    >
                      <div
                        style={{ backgroundColor: secondaryColor }}
                        className="absolute -bottom-1 left-0 right-0 h-1"
                      />
                      <h4 className="text-[10.5px] font-bold tracking-tight leading-tight uppercase">
                        {config.header.institutionTitle || "ACME HEALTHCARE"}
                      </h4>
                      {config.header.institutionSubtitle && (
                        <p className="text-[7.5px] text-white/90 leading-tight truncate">
                          {config.header.institutionSubtitle}
                        </p>
                      )}
                      {config.header.affiliationText && (
                        <p className="text-[6.5px] text-white/80 italic leading-tight truncate">
                          {config.header.affiliationText}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Middle Content */}
                  {isLandscape ? (
                    <div
                      className={`flex items-center gap-3 flex-1 relative z-10 ${
                        hasLandscapeCustomFrontBg ? "px-3.5 pt-15 pb-7" : "p-3"
                      }`}
                    >
                      {(() => {
                        const photoY = config.positions?.photo?.y ?? (hasLandscapeCustomFrontBg ? 32 : 26);
                        const photoX = config.positions?.photo?.x ?? 6;
                        const photoScale = (config.photo?.scale ?? 100) / 100;
                        const photoW = Math.round((hasLandscapeCustomFrontBg ? 68 : 72) * photoScale);
                        const photoH = Math.round((hasLandscapeCustomFrontBg ? 84 : 92) * photoScale);
                        return (
                          <div
                            style={{
                              position: "absolute",
                              left: `${photoX}%`,
                              top: `${photoY}%`,
                            }}
                            className="pointer-events-none select-none z-20"
                          >
                            <div
                              style={{ width: `${photoW}px`, height: `${photoH}px` }}
                              className="rounded-lg border-2 border-slate-200 overflow-hidden bg-slate-100 flex items-center justify-center shrink-0 shadow-xs"
                            >
                              <img
                                src={card.photoUrl || "/templates/generic-avatar.png"}
                                alt={card.name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          </div>
                        );
                      })()}

                      <div
                        style={{
                          paddingLeft: `${Math.round((hasLandscapeCustomFrontBg ? 68 : 72) * ((config.photo?.scale ?? 100) / 100) + 12)}px`,
                        }}
                        className="flex-1 min-w-0 space-y-1 text-[9px]"
                      >
                        <h3 className="font-bold text-xs text-slate-900 truncate leading-tight uppercase">
                          {card.name}
                        </h3>
                        <p className="text-primary font-bold text-[10px] truncate">{card.role || "Staff"}</p>
                        <p className="text-slate-600 truncate">{card.department || "Hospital Staff"}</p>
                        <div className="pt-1 flex items-center gap-2 text-[8px] font-mono">
                          <span className="bg-slate-100 px-1.5 py-0.5 rounded font-semibold text-slate-700">
                            {card.code}
                          </span>
                        </div>
                      </div>

                      {/* QR on Landscape Staff */}
                      {config.barcode?.enabled !== false && (
                        <DraggableItem
                          id="barcode"
                          defaultPos={{ x: 58, y: 72 }}
                          currentPos={config.positions?.barcode}
                          isDesignerMode={isDesignerMode}
                          onPositionChange={onPositionChange}
                          label="Verification QR"
                          cardRef={cardContainerRef}
                        >
                          <div className="flex items-center gap-1 select-none">
                            <div className="w-5.5 h-5.5 shrink-0 flex items-center justify-center">
                              {verifyQrDataUrl ? (
                                <img src={verifyQrDataUrl} alt="Verify QR" className="w-full h-full object-contain" />
                              ) : (
                                <QrIcon className="w-3.5 h-3.5 text-slate-700" />
                              )}
                            </div>
                            <div className="flex flex-col text-left leading-none">
                              <span className="text-[5px] font-bold text-slate-800 flex items-center gap-0.5">
                                <ShieldCheck className="w-1.5 h-1.5 text-emerald-600 inline" /> VERIFIED
                              </span>
                              <span className="text-[4.5px] font-mono text-slate-500">{card.code}</span>
                            </div>
                          </div>
                        </DraggableItem>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center p-3 text-center flex-1 justify-center relative">
                      {(() => {
                        const photoY = config.positions?.photo?.y ?? 24;
                        const photoX = config.positions?.photo?.x ?? 50;
                        const photoScale = (config.photo?.scale ?? 100) / 100;
                        const photoW = Math.round(84 * photoScale);
                        const photoH = Math.round(106 * photoScale);
                        return (
                          <div
                            style={{
                              position: "absolute",
                              left: `${photoX}%`,
                              top: `${photoY}%`,
                              transform: "translate(-50%, 0)",
                            }}
                            className="pointer-events-none select-none z-20"
                          >
                            <div
                              style={{ width: `${photoW}px`, height: `${photoH}px` }}
                              className="rounded-xl border-2 border-slate-200 overflow-hidden bg-slate-100 flex items-center justify-center shadow-xs mb-2"
                            >
                              <img
                                src={card.photoUrl || "/templates/generic-avatar.png"}
                                alt={card.name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          </div>
                        );
                      })()}

                      <div className="mt-28 flex flex-col items-center">
                        <h3 className="font-bold text-[11px] text-slate-900 leading-tight uppercase max-w-47.5 truncate">
                          {card.name}
                        </h3>
                        <p className="text-primary font-bold text-[9px] mt-0.5 truncate max-w-47.5">
                          {card.role || "Hospital Staff"}
                        </p>
                        {card.department && (
                          <p className="text-slate-500 text-[8px] truncate max-w-47.5">
                            {card.department}
                          </p>
                        )}
                        <span className="inline-block mt-1 font-mono text-[8px] bg-slate-100 px-2 py-0.5 rounded text-slate-700 font-semibold border border-slate-200">
                          {card.code}
                        </span>
                      </div>

                      {/* QR on Portrait Staff */}
                      {config.barcode?.enabled !== false && (
                        <DraggableItem
                          id="barcode"
                          defaultPos={{ x: 50, y: 83 }}
                          currentPos={config.positions?.barcode}
                          isDesignerMode={isDesignerMode}
                          onPositionChange={onPositionChange}
                          label="Verification QR"
                          isCentered={true}
                          cardRef={cardContainerRef}
                          onSnapChange={setIsCenterSnapped}
                        >
                          <div className="flex items-center gap-1.5 mt-2 select-none">
                            <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                              {verifyQrDataUrl ? (
                                <img src={verifyQrDataUrl} alt="Verify QR" className="w-full h-full object-contain" />
                              ) : (
                                <QrIcon className="w-4 h-4 text-slate-700" />
                              )}
                            </div>
                            <div className="flex flex-col text-left leading-none">
                              <span className="text-[5.5px] font-bold text-slate-800 flex items-center gap-0.5">
                                <ShieldCheck className="w-2 h-2 text-emerald-600 inline" /> VERIFIED ID
                              </span>
                              <span className="text-[5px] font-mono text-slate-500">{card.code}</span>
                            </div>
                          </div>
                        </DraggableItem>
                      )}
                    </div>
                  )}

                  {/* Bottom Bar */}
                  <div
                    style={{ backgroundColor: primaryColor }}
                    className="h-1.5 w-full shrink-0"
                  />

                  {/* Optional Hospital Contact No. (if placed on front) */}
                  {renderDraggableHospitalContact("front")}
                </div>
              )
            ) : (
              // ================= BACK SIDE =================
              isAconStudent ? (
                /* OFFICIAL ACON STUDENT ID CARD BACK - USES ONLY BG IMAGE + DRAGGABLE OVERLAYS */
                <div className="relative w-full h-full overflow-hidden select-none">
                  {/* Full Canvas Background Image */}
                  <img
                    src={config.background?.backImageUrl || "/templates/acon-student-back.jpg"}
                    alt="Student Card Back Background"
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none"
                  />

                  {/* 1. Top Info Block (Father Name, Mother Name, Address) - Draggable */}
                  <DraggableItem
                    id="backDetails"
                    defaultPos={{ x: 6, y: 7.2 }}
                    currentPos={config.positions?.backDetails}
                    isDesignerMode={isDesignerMode}
                    onPositionChange={onPositionChange}
                    label="Family Info"
                    isCentered={false}
                    cardRef={cardContainerRef}
                    className="w-[88%]"
                  >
                    <div className="space-y-0.5 text-[8.5px] font-semibold text-[#212f60]">
                      <div className="grid grid-cols-[74px_10px_1fr] items-baseline">
                        <span>Father Name</span>
                        <span>:</span>
                        <span className="font-bold">{card.fatherName || "(Late) L. Ibomacha Singh"}</span>
                      </div>
                      <div className="grid grid-cols-[74px_10px_1fr] items-baseline">
                        <span>Mother Name</span>
                        <span>:</span>
                        <span className="font-bold">{card.motherName || "Laikhuram (O) Bimola Devi"}</span>
                      </div>
                      <div className="grid grid-cols-[74px_10px_1fr] items-baseline">
                        <span>Address</span>
                        <span>:</span>
                        <span className="font-medium leading-tight">{card.address || "Kongba Kshetri Leikai, Imphal East."}</span>
                      </div>
                    </div>
                  </DraggableItem>

                  {/* 2. QR Code & Location (Draggable) */}
                  <DraggableItem
                    id="qrCode"
                    defaultPos={{ x: 50, y: 31 }}
                    currentPos={config.positions?.qrCode}
                    isDesignerMode={isDesignerMode}
                    onPositionChange={onPositionChange}
                    label={isLocationQr ? "QR Code & Location" : "Anti-Counterfeit QR"}
                    isCentered={true}
                    cardRef={cardContainerRef}
                    onSnapChange={setIsCenterSnapped}
                  >
                    <div className="flex flex-col items-center">
                      <span className="text-[9.5px] font-bold text-[#212f60] mb-1 tracking-tight select-none">
                        {config.qrCode?.label || (isLocationQr ? "College Location" : "Scan to Verify Credential")}
                      </span>
                      <div className="w-18 h-18 bg-white rounded-lg p-1.5 shadow-sm flex items-center justify-center">
                        {isLocationQr && config.qrCode?.imageUrl ? (
                          <img
                            src={config.qrCode.imageUrl}
                            alt="College Location QR"
                            className="w-full h-full object-contain rounded"
                          />
                        ) : qrDataUrl ? (
                          <img src={qrDataUrl} alt="QR Code" className="w-full h-full object-contain" />
                        ) : (
                          <QrIcon className="w-10 h-10 text-[#212f60]" />
                        )}
                      </div>
                      {!isLocationQr && (
                        <span className="text-[6.5px] font-semibold text-[#212f60]/80 mt-0.5 tracking-tight flex items-center gap-0.5">
                          <ShieldCheck className="w-2.5 h-2.5 text-emerald-600 inline shrink-0" />
                          <span>Tamper-Evident Anti-Counterfeit</span>
                        </span>
                      )}
                    </div>
                  </DraggableItem>

                  {/* 3. Social Media Handles (Draggable) */}
                  <DraggableItem
                    id="socialLinks"
                    defaultPos={{ x: 50, y: 53.5 }}
                    currentPos={config.positions?.socialLinks}
                    isDesignerMode={isDesignerMode}
                    onPositionChange={onPositionChange}
                    label="Social Media"
                    isCentered={true}
                    cardRef={cardContainerRef}
                    onSnapChange={setIsCenterSnapped}
                  >
                    <div className="inline-flex flex-col items-start space-y-1 text-[#212f60]">
                      {/* Facebook */}
                      {(config.socialLinks?.facebook ?? "Acme College of Nursing") && (
                        <div className="flex items-center gap-1.5 text-[8px] font-medium leading-none">
                          <svg className="w-2.5 h-2.5 shrink-0" viewBox="0 0 24 24">
                            <circle cx="12" cy="12" r="12" fill="#212f60" />
                            <path d="M15.12 12.37l.43-2.79h-2.67V7.77c0-.77.38-1.51 1.58-1.51h1.22V3.88s-1.11-.19-2.17-.19c-2.21 0-3.66 1.34-3.66 3.77v2.12H7.4v2.79h2.45V19.5c.5.08 1.01.12 1.53.12.52 0 1.03-.04 1.53-.12v-7.13h2.21z" fill="#ffffff" />
                          </svg>
                          <span>{config.socialLinks?.facebook ?? "Acme College of Nursing"}</span>
                        </div>
                      )}
                      {/* Instagram */}
                      {(config.socialLinks?.instagram ?? "acme_college_of_nursing") && (
                        <div className="flex items-center gap-1.5 text-[8px] font-medium leading-none">
                          <svg className="w-2.5 h-2.5 shrink-0" viewBox="0 0 24 24">
                            <circle cx="12" cy="12" r="12" fill="#212f60" />
                            <path d="M12 7.2c1.56 0 1.75.01 2.36.03.57.03.88.12 1.09.2.27.11.47.23.67.44.2.2.33.4.44.67.08.21.17.52.2 1.09.03.62.03.8.03 2.37s-.01 1.75-.03 2.36c-.03.57-.12.88-.2 1.09-.11.27-.23.47-.44.67-.2.2-.4.33-.67.44-.21.08-.52.17-1.09.2-.62.03-.8.03-2.37.03s-1.75-.01-2.36-.03c-.57-.03-.88-.12-1.09-.2-.27-.11-.47-.23-.67-.44-.2-.2-.33-.4-.44-.67-.08-.21-.17-.52-.2-1.09-.03-.62-.03-.8-.03-2.37s.01-1.75.03-2.36c.03-.57.12-.88.2-1.09.11-.27.23-.47.44-.67.2-.2.4-.33.67-.44.21-.08.52-.17 1.09-.2.62-.03.8-.03 2.37-.03M12 6c-1.59 0-1.79.01-2.42.04-.62.03-1.05.13-1.42.27-.39.15-.71.35-1.04.68-.32.32-.53.65-.68 1.04-.15.37-.24.8-.27 1.42C6.01 10.08 6 10.28 6 12s.01 1.92.04 2.55c.03.62.13 1.05.27 1.42.15.39.35.71.68 1.04.32.32.65.53 1.04.68.37.15.8.24 1.42.27.63.03.83.04 2.55.04s1.92-.01 2.55-.04c.62-.03 1.05-.13 1.42-.27.39-.15.71-.35 1.04-.68.32-.32.53-.65.68-1.04.15-.37.24-.8.27-1.42.03-.63.04-.83.04-2.55s-.01-1.92-.04-2.55c-.03-.62-.13-1.05-.27-1.42-.15-.39-.35-.71-.68-1.04-.32-.32-.65-.53-1.04-.68-.37-.15-.8-.24-1.42-.27C13.92 6.01 13.72 6 12 6zm0 2.92a3.08 3.08 0 100 6.16 3.08 3.08 0 000-6.16zm0 5.08a2 2 0 110-4 2 2 0 010 4zm3.92-5.32a.72.72 0 100 1.44.72.72 0 000-1.44z" fill="#ffffff" />
                          </svg>
                          <span>{config.socialLinks?.instagram ?? "acme_college_of_nursing"}</span>
                        </div>
                      )}
                      {/* Email */}
                      {(config.socialLinks?.email ?? "acmenursingcollege.info@gmail.com") && (
                        <div className="flex items-center gap-1.5 text-[8px] font-medium leading-none">
                          <svg className="w-2.5 h-2.5 shrink-0" viewBox="0 0 24 24">
                            <circle cx="12" cy="12" r="12" fill="#212f60" />
                            <path d="M6.5 8.5h11c.28 0 .5.22.5.5v6c0 .28-.22.5-.5.5h-11a.5.5 0 01-.5-.5v-6c0-.28.22-.5.5-.5zm.5 1.2v.33l5 3.12 5-3.12v-.33H7zm10 5.3v-4.32l-4.74 2.96a.5.5 0 01-.52 0L7 10.68v4.32h10z" fill="#ffffff" />
                          </svg>
                          <span>{config.socialLinks?.email ?? "acmenursingcollege.info@gmail.com"}</span>
                        </div>
                      )}
                    </div>
                  </DraggableItem>

                  {/* 4. Terms & Instructions (Draggable) */}
                  {isTermsActive && (
                    <DraggableItem
                      id="terms"
                      defaultPos={{ x: 50, y: 64.5 }}
                      currentPos={config.positions?.terms}
                      isDesignerMode={isDesignerMode}
                      onPositionChange={onPositionChange}
                      label="Terms & Instructions"
                      isCentered={true}
                      cardRef={cardContainerRef}
                      onSnapChange={setIsCenterSnapped}
                      className="w-[90%]"
                    >
                      <div className="bg-white/95 rounded-xl p-2.5 shadow-sm border border-slate-100/60 text-[#212f60] text-[6.8px] leading-[1.32] select-none text-left whitespace-pre-line space-y-0.5">
                        {(() => {
                          const rawText = (config.termsText ??
                            "INSTRUCTIONS : 1) This card must be worn to display when in the College premises 2) This card is not transferable 3) In case of loss of identity card the holder of this card must intimate the Registrar's office immediately 4) Any one who finds this card is requested to deposit it with the Registrar's office 5) This card must be returned at the time of collection of result at the end of the academic year."
                          ).replace(/\\n/g, "\n");

                          const lines = rawText.split("\n");
                          return lines.map((line, idx) => {
                            const isFirst = idx === 0;
                            if (isFirst && /^INSTRUCTIONS\s*:/i.test(line)) {
                              const match = line.match(/^INSTRUCTIONS\s*:\s*/i);
                              const prefix = match ? match[0] : "INSTRUCTIONS : ";
                              const rest = line.slice(prefix.length);
                              return (
                                <div key={idx} className="leading-snug">
                                  <span className="font-extrabold tracking-tight">{prefix}</span>
                                  <span className="font-normal">{rest}</span>
                                </div>
                              );
                            }
                            return (
                              <div key={idx} className="leading-snug">
                                {line.trim() === "" ? "\u00A0" : line}
                              </div>
                            );
                          });
                        })()}
                        {config.returnAddress && (
                          <div className="text-[6px] font-medium text-[#212f60]/80 mt-1 border-t border-slate-100/80 pt-0.5 whitespace-normal">
                            Return: {config.returnAddress}
                          </div>
                        )}
                      </div>
                    </DraggableItem>
                  )}

                  {/* 5. Optional Signature if placed on back */}
                  {config.signature?.enabled !== false &&
                    config.signature?.side === "back" &&
                    renderDraggableSignature({
                      defaultY: 88,
                      imgBaseH: 24,
                      imgMaxW: 100,
                      lineBaseW: 80,
                      fontBase: 8.5,
                      defaultLabel: "Principal Signature",
                    })}

                  {/* 6. Optional Hospital Contact No. (if placed on back) */}
                  {renderDraggableHospitalContact("back")}
                </div>
              ) : isAcmeStaff ? (
                /* OFFICIAL ACME STAFF ID CARD BACK */
                <div className="relative w-full h-full overflow-hidden select-none">
                  {/* Full Canvas Background Image */}
                  <img
                    src={config.background?.backImageUrl || "/templates/acme-staff-back.jpg"}
                    alt="Staff Card Back Background"
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none"
                  />

                  {/* 1. Staff Details (Draggable) */}
                  <DraggableItem
                    id="backDetails"
                    defaultPos={{ x: 6, y: 13.5 }}
                    currentPos={config.positions?.backDetails}
                    isDesignerMode={isDesignerMode}
                    onPositionChange={onPositionChange}
                    label="Staff Details"
                    isCentered={false}
                    cardRef={cardContainerRef}
                    className="w-[88%]"
                  >
                    {(() => {
                      const isMarried = card.isMarried ?? (/married/i.test(card.maritalStatus || "") || Boolean(card.spouseName));
                      const spouseOrParentLabel = isMarried ? "Spouse Name" : "Parent Details";
                      const spouseOrParentValue = isMarried
                        ? (card.spouseName || "N/A")
                        : (card.parentDetails || card.fatherName || card.motherName || card.emergencyContactName || "N/A");
                      const dobVal = formatDateDdMonYyyy(card.dob || card.dateOfBirth) || card.dob || "N/A";
                      const addressVal = card.address || "N/A";
                      const contactVal = card.contactNo || card.phone || card.emergencyContact || "N/A";
                      const bgVal = card.bloodGroup || "N/A";
                      const validityRangeText = formatValidityRange(card, config);

                      return (
                        <div className="space-y-1 text-[8px] font-semibold text-[#0f172a]">
                          <div className="grid grid-cols-[80px_8px_1fr] items-baseline">
                            <span className="text-slate-600">Date of Birth</span>
                            <span>:</span>
                            <span>{dobVal}</span>
                          </div>
                          <div className="grid grid-cols-[80px_8px_1fr] items-baseline">
                            <span className="text-slate-600">Address</span>
                            <span>:</span>
                            <span className="leading-tight text-[7.5px] line-clamp-3">{addressVal}</span>
                          </div>
                          <div className="grid grid-cols-[80px_8px_1fr] items-baseline">
                            <span className="text-slate-600">Contact No.</span>
                            <span>:</span>
                            <span className="font-mono">{contactVal}</span>
                          </div>
                          <div className="grid grid-cols-[80px_8px_1fr] items-baseline">
                            <span className="text-slate-600">Blood Group</span>
                            <span>:</span>
                            <span className="font-bold text-red-600">{bgVal}</span>
                          </div>
                          <div className="grid grid-cols-[80px_8px_1fr] items-baseline">
                            <span className="text-slate-600">{spouseOrParentLabel}</span>
                            <span>:</span>
                            <span className="leading-tight">{spouseOrParentValue}</span>
                          </div>
                          {validityRangeText && (
                            <div className="grid grid-cols-[80px_8px_1fr] items-baseline">
                              <span className="text-slate-600">{config.validity?.label || "Validity"}</span>
                              <span>:</span>
                              <span className="font-mono text-[7.5px]">{validityRangeText}</span>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </DraggableItem>

                  {/* 2. Terms / Instructions (Draggable) */}
                  {isTermsActive && (
                    <DraggableItem
                      id="terms"
                      defaultPos={{ x: 50, y: 34 }}
                      currentPos={config.positions?.terms}
                      isDesignerMode={isDesignerMode}
                      onPositionChange={onPositionChange}
                      label="Terms & Instructions"
                      isCentered={true}
                      cardRef={cardContainerRef}
                      onSnapChange={setIsCenterSnapped}
                      className="w-[90%]"
                    >
                      <div className="bg-white/95 rounded-lg p-2 shadow-xs border border-slate-200/60 text-[#0f172a] text-[6.8px] leading-[1.32] select-none text-left whitespace-pre-line space-y-0.5">
                        {(() => {
                          const rawText = (config.termsText ??
                            "1) This identity card is the property of ACME Fertility & HealthCare Centre.\n2) The card must be visibly worn at all times while on duty in the hospital.\n3) Loss of this card must be immediately reported to the HR Department.\n4) If found, please return to ACME HR Department, Palace Compound, Imphal East."
                          ).replace(/\\n/g, "\n");
                          const lines = rawText.split("\n");
                          return lines.map((line, idx) => (
                            <div key={idx} className="leading-snug">
                              {line.trim() === "" ? "\u00A0" : line}
                            </div>
                          ));
                        })()}
                        {config.returnAddress && (
                          <div className="text-[6px] font-medium text-slate-500 mt-1 border-t border-slate-100 pt-0.5 whitespace-normal">
                            Return: {config.returnAddress}
                          </div>
                        )}
                      </div>
                    </DraggableItem>
                  )}

                  {/* 3. Optional Signature if placed on back */}
                  {config.signature?.enabled &&
                    config.signature?.side === "back" &&
                    renderDraggableSignature({
                      defaultY: 86,
                      imgBaseH: 44,
                      imgMaxW: 130,
                      lineBaseW: 112,
                      fontBase: 9.5,
                      defaultLabel: "Authorised Signature",
                    })}

                  {/* 4. Optional Hospital Contact No. (if placed on back) */}
                  {renderDraggableHospitalContact("back")}
                </div>
              ) : (
                /* STANDARD STAFF BACK */
                <div
                  className={`relative flex flex-col h-full justify-between ${
                    hasLandscapeCustomBackBg ? "px-4 pt-9 pb-11" : "p-2.5"
                  }`}
                >
                  {hasLandscapeCustomBackBg && config.background?.backImageUrl && (
                    <img
                      src={config.background.backImageUrl}
                      alt="Card Back Background"
                      className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
                    />
                  )}

                  {/* Top Bar (hidden when custom landscape artwork is active) */}
                  {!hasLandscapeCustomBackBg && (
                    <div
                      style={{ backgroundColor: secondaryColor }}
                      className="-mx-2.5 -mt-2.5 h-2 w-[calc(100%+20px)] mb-1.5 relative z-10"
                    />
                  )}

                  {/* Info Grid */}
                  <div className="space-y-0.5 text-[8px] leading-tight relative z-10">
                    {card.bloodGroup && (
                      <div className="flex justify-between border-b border-slate-100 pb-0.5">
                        <span className="font-semibold text-slate-500">Blood Group:</span>
                        <span className="font-bold text-red-600 font-mono">{card.bloodGroup}</span>
                      </div>
                    )}
                    {card.emergencyContact && (
                      <div className="flex justify-between border-b border-slate-100 pb-0.5">
                        <span className="font-semibold text-slate-500">Emergency:</span>
                        <span className="font-mono text-slate-800">{card.emergencyContact}</span>
                      </div>
                    )}
                    {card.address && (
                      <div className="flex justify-between gap-2 border-b border-slate-100 pb-0.5">
                        <span className="font-semibold text-slate-500 shrink-0">Address:</span>
                        <span className="text-slate-800 text-right line-clamp-2 leading-tight">{card.address}</span>
                      </div>
                    )}
                    {(card.issueDate || card.validUntil) && (
                      <div className="flex justify-between gap-2 border-b border-slate-100 pb-0.5">
                        <span className="font-semibold text-slate-500 shrink-0">Validity:</span>
                        <span className="text-slate-800 text-right">
                          {card.issueDate && card.validUntil
                            ? `${formatDateDdMonYyyy(card.issueDate)} to ${formatDateDdMonYyyy(card.validUntil)}`
                            : card.issueDate
                              ? `From ${formatDateDdMonYyyy(card.issueDate)}`
                              : `Upto ${formatDateDdMonYyyy(card.validUntil)}`}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between border-b border-slate-100 pb-0.5">
                      <span className="font-semibold text-slate-500">Serial No:</span>
                      <span className="font-mono text-slate-600">{card.cardSerialNo}</span>
                    </div>
                  </div>

                  {/* Terms & Return Address for Staff */}
                  {(config.termsText || config.returnAddress) && (
                    <div className="my-1 p-1.5 bg-slate-50/90 rounded border border-slate-100 text-[6px] text-slate-600 leading-tight select-none relative z-10">
                      {config.termsText && (
                        <div className="line-clamp-2 text-justify">{config.termsText}</div>
                      )}
                      {config.returnAddress && (
                        <div className="text-[5.5px] text-slate-400 mt-0.5 truncate">
                          Return to: {config.returnAddress}
                        </div>
                      )}
                    </div>
                  )}

                  {/* QR Code & Authorized Signatory Container */}
                  <div className="flex items-end justify-between border-t border-slate-100 pt-1.5 mt-auto relative z-10">
                    <div className="flex flex-col items-center">
                      <div className="w-13 h-13 bg-white p-0.5 rounded border border-slate-200">
                        {qrDataUrl ? (
                          <img src={qrDataUrl} alt="QR Code" className="w-full h-full object-contain" />
                        ) : (
                          <QrIcon className="w-full h-full text-slate-400" />
                        )}
                      </div>
                      <span className="text-[6.5px] text-black font-medium mt-0.5">Scan to verify</span>
                    </div>

                    {/* Authorized Signatory Block */}
                    {config.signature?.enabled !== false &&
                      (config.signature?.side || "back") === "back" && (
                      <div
                        style={{
                          maxWidth: `${Math.round(150 * ((config.signature?.scale ?? 100) / 100))}px`,
                        }}
                        className="text-right flex flex-col items-end pb-0.5"
                      >
                        {(config.signature?.imageUrl || config.signature?.signatureImageUrl) ? (
                          <img
                            src={config.signature.imageUrl || config.signature.signatureImageUrl}
                            alt="Signature"
                            style={{
                              height: `${Math.round(40 * ((config.signature?.scale ?? 100) / 100))}px`,
                              maxWidth: `${Math.round(110 * ((config.signature?.scale ?? 100) / 100))}px`,
                            }}
                            className="object-contain -mb-0.5"
                          />
                        ) : (
                          config.signature?.showLine !== false && (
                            <div
                              style={{
                                width: `${Math.round(112 * ((config.signature?.scale ?? 100) / 100))}px`,
                              }}
                              className="border-b border-black mb-0.5"
                            />
                          )
                        )}
                        <span
                          style={{
                            fontSize: `${(8 * Math.max(0.75, Math.min(1.4, (config.signature?.scale ?? 100) / 100))).toFixed(1)}px`,
                          }}
                          className="font-bold text-black leading-none block"
                        >
                          {config.signature?.label || "Authorized Signatory"}
                        </span>
                        <span className="text-[6.5px] text-black font-medium leading-tight block">
                          Authorized Signatory
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Bottom Bar (hidden when custom landscape artwork is active) */}
                  {!hasLandscapeCustomBackBg && (
                    <div
                      style={{ backgroundColor: primaryColor }}
                      className="-mx-2.5 -mb-2.5 h-1.5 w-[calc(100%+20px)] mt-1.5 relative z-10"
                    />
                  )}

                  {/* Optional Hospital Contact No. (if placed on back) */}
                  {renderDraggableHospitalContact("back")}
                </div>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
