import React, { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Calendar as CalendarIcon,
  CreditCard,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Check,
  RefreshCw,
  Eye,
  SlidersHorizontal,
  Download,
  ExternalLink,
  Camera,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/ui/label";
import { Badge } from "@/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { MonthPicker } from "@/components/ui/month-picker";
import { toast } from "sonner";
import { IdCardPreview } from "./IdCardPreview";
import { CardSideView } from "./CardSideView";
import { PhotoCaptureDialog } from "./PhotoCaptureDialog";
import type { CardRenderData } from "../../lib/id-card-pdf";
import {
  captureElementToPng,
  ensureElementImagesLoaded,
  downloadZipBlob,
  sanitizeCardholderName,
  createCardZipPackage,
} from "../../lib/id-card-png";
import type { IdCardTemplate } from "../../../server/db/schema-idcards";

interface BatchPrintDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityType: "staff" | "student";
  selectedCards: CardRenderData[];
  onSuccess?: () => void;
}

export function BatchPrintDialog({
  open,
  onOpenChange,
  entityType,
  selectedCards,
  onSuccess,
}: BatchPrintDialogProps) {
  const queryClient = useQueryClient();
  const [selectedTemplateId, setSelectedTemplateId] = useState<number | null>(null);
  const [validFrom, setValidFrom] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const [validUntil, setValidUntil] = useState<string>("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState<{ current: number; total: number } | null>(null);
  const [activePreviewIndex, setActivePreviewIndex] = useState(0);
  const [mobileTab, setMobileTab] = useState<"settings" | "preview">("settings");
  const [stagedCards, setStagedCards] = useState<CardRenderData[]>(selectedCards);
  const [captureCard, setCaptureCard] = useState<CardRenderData | null>(null);
  const [photoAdjustCard, setPhotoAdjustCard] = useState<CardRenderData | null>(null);

  useEffect(() => {
    setStagedCards(selectedCards);
  }, [selectedCards, open]);

  // Fetch templates for this entity type
  const { data: templates = [] } = useQuery<IdCardTemplate[]>({
    queryKey: ["id-card-templates", entityType],
    queryFn: async () => {
      const res = await fetch(`/api/id-cards/templates?targetType=${entityType}`);
      if (!res.ok) throw new Error("Failed to load templates");
      return res.json();
    },
    enabled: open,
  });

  const activeTemplate =
    templates.find((t) => t.id === selectedTemplateId) ||
    templates.find((t) => t.isDefault) ||
    templates[0];

  const currentPreviewCard = stagedCards[activePreviewIndex] || stagedCards[0] || selectedCards[0];
  const isLandscape = activeTemplate?.orientation === "landscape";

  // Helper to quickly set validity date presets in YYYY-MM
  const handleSetPresetYear = (years: number) => {
    const base = validFrom ? new Date(`${validFrom}-01T00:00:00`) : new Date();
    const d = isNaN(base.getTime()) ? new Date() : base;
    if (!validFrom) {
      setValidFrom(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
    }
    d.setFullYear(d.getFullYear() + years);
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    setValidUntil(`${d.getFullYear()}-${mm}`);
  };

  // Generate Front & Back PNGs packaged into a ZIP named after staff/student
  const handleGenerateZip = async () => {
    if (!activeTemplate) {
      toast.error("Please select a template");
      return;
    }
    if (selectedCards.length === 0) {
      toast.error("No cards selected");
      return;
    }

    try {
      setIsGenerating(true);
      toast.loading("Issuing credentials and registering card issuance...", { id: "zip-gen" });

      // 1. Issue cards in backend to get serials and QR tokens
      const ids = selectedCards
        .map((c) => c.entityId || (c.code ? parseInt(c.code.replace(/\D/g, ""), 10) : 0))
        .filter((n) => n > 0);

      const issueRes = await fetch("/api/id-cards/issue-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entityType,
          templateId: activeTemplate.id,
          issueDate: validFrom || undefined,
          validUntil: validUntil || undefined,
          ids,
        }),
      });

      let verifiedCards: CardRenderData[] = stagedCards.length > 0 ? [...stagedCards] : [...selectedCards];

      if (issueRes.ok) {
        const result = await issueRes.json();
        if (result.data && Array.isArray(result.data)) {
          // Map backend serial numbers and QR tokens back onto render list
          verifiedCards = verifiedCards.map((sc, idx) => {
            const issued = result.data[idx];
            if (issued) {
              return {
                ...sc,
                cardSerialNo: issued.cardSerialNo,
                qrVerifyToken: issued.qrVerifyToken,
                issueDate: issued.issueDate,
                validUntil: issued.validUntil || sc.validUntil,
              };
            }
            return sc;
          });
        }
      }

      const filesToZip: { filename: string; blob: Blob }[] = [];

      // 2. Iterate each card and capture high-res Front and Back PNGs
      for (let idx = 0; idx < verifiedCards.length; idx++) {
        const card = verifiedCards[idx];
        setGenerationProgress({ current: idx + 1, total: verifiedCards.length });
        toast.loading(
          `Generating ID card ${idx + 1} of ${verifiedCards.length}: ${card.name}...`,
          { id: "zip-gen" }
        );

        // Update staged capture card
        setCaptureCard({
          ...card,
          issueDate: validFrom || card.issueDate,
          validUntil: validUntil || card.validUntil,
        });

        // Allow DOM to repaint with new card data
        await new Promise((resolve) => setTimeout(resolve, 150));

        // Locate front and back elements inside staging container
        const frontContainer = document.getElementById("batch-capture-front");
        const backContainer = document.getElementById("batch-capture-back");

        const frontEl = (frontContainer?.firstElementChild as HTMLElement) || frontContainer;
        const backEl = (backContainer?.firstElementChild as HTMLElement) || backContainer;

        if (!frontEl || !backEl) {
          throw new Error("ID card staging elements not found for export");
        }

        await Promise.all([
          ensureElementImagesLoaded(frontEl),
          ensureElementImagesLoaded(backEl),
        ]);

        // Capture both sides at 4x scale (300+ DPI equivalent)
        const [frontBlob, backBlob] = await Promise.all([
          captureElementToPng(frontEl, 4),
          captureElementToPng(backEl, 4),
        ]);

        const cleanName = sanitizeCardholderName(card.name);
        const codeSuffix = card.code ? `_${card.code.replace(/[^a-zA-Z0-9_-]/g, "_")}` : "";

        if (verifiedCards.length === 1) {
          filesToZip.push({ filename: `${cleanName}_Front.png`, blob: frontBlob });
          filesToZip.push({ filename: `${cleanName}_Back.png`, blob: backBlob });
        } else {
          filesToZip.push({
            filename: `${cleanName}${codeSuffix}_Front.png`,
            blob: frontBlob,
          });
          filesToZip.push({
            filename: `${cleanName}${codeSuffix}_Back.png`,
            blob: backBlob,
          });
        }
      }

      // 3. Compress into ZIP archive
      toast.loading("Compressing Front and Back images into ZIP archive...", { id: "zip-gen" });
      const zipBlob = await createCardZipPackage(filesToZip);

      // Determine ZIP filename
      let zipFilename: string;
      if (verifiedCards.length === 1) {
        const cleanName = sanitizeCardholderName(verifiedCards[0].name);
        zipFilename = `${cleanName}_ID_Card.zip`;
      } else {
        const prefix = entityType === "student" ? "ACON_Students" : "Staff";
        zipFilename = `${prefix}_ID_Cards_${verifiedCards.length}.zip`;
      }

      // 4. Trigger ZIP download
      downloadZipBlob(zipBlob, zipFilename);
      toast.success(`Generated ID Card ZIP (${zipFilename})`, { id: "zip-gen" });

      queryClient.invalidateQueries({ queryKey: ["id-card-issuances"] });
      onSuccess?.();
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err.message || "Failed to generate ID card ZIP", { id: "zip-gen" });
    } finally {
      setIsGenerating(false);
      setCaptureCard(null);
      setGenerationProgress(null);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="w-[96vw] max-w-[calc(100vw-1rem)] sm:max-w-3xl md:max-w-4xl lg:max-w-5xl h-[92vh] sm:h-auto sm:max-h-[90vh] flex flex-col p-0 gap-0 overflow-hidden bg-card text-card-foreground border border-border shadow-2xl rounded-2xl">
        {/* Fixed Header */}
        <DialogHeader className="p-4 sm:px-6 sm:py-3.5 border-b border-border shrink-0 flex flex-row items-center justify-between gap-3 bg-muted/20">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <CreditCard className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-sm sm:text-base md:text-lg font-bold text-foreground truncate flex items-center gap-2">
                <span>Generate ID Cards</span>
                <Badge variant="secondary" className="text-[11px] px-2 py-0.5 rounded-full font-semibold">
                  {selectedCards.length} {selectedCards.length === 1 ? "Card" : "Cards"}
                </Badge>
              </DialogTitle>
              <p className="text-[11px] sm:text-xs text-muted-foreground truncate hidden xs:block">
                Configure validity, preview cards, and export high-resolution Front & Back print PNGs in a ZIP archive
              </p>
            </div>
          </div>

          {/* Quick Mobile Tab Switcher */}
          <div className="flex md:hidden items-center shrink-0">
            <div className="inline-flex rounded-lg border border-border bg-muted p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setMobileTab("settings")}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer text-xs flex items-center gap-1 ${
                  mobileTab === "settings"
                    ? "bg-card text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <SlidersHorizontal className="w-3 h-3" /> Settings
              </button>
              <button
                type="button"
                onClick={() => setMobileTab("preview")}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer text-xs flex items-center gap-1 ${
                  mobileTab === "preview"
                    ? "bg-card text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Eye className="w-3 h-3" /> Preview
              </button>
            </div>
          </div>
        </DialogHeader>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto min-h-0 p-4 sm:p-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-6 items-start">
            {/* Left Controls Column (Visible on Desktop OR when mobileTab === 'settings') */}
            <div
              className={`md:col-span-6 space-y-4 text-xs ${
                mobileTab === "settings" ? "block" : "hidden md:block"
              }`}
            >
              {/* Template Selector */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-foreground">Choose Card Template</Label>
                  <span className="text-[11px] text-muted-foreground">
                    {templates.length} available
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {templates.map((t) => {
                    const isSelected = activeTemplate?.id === t.id;
                    const primary = t.layoutConfig?.theme?.primaryColor || "#0284c7";
                    return (
                      <div
                        key={t.id}
                        onClick={() => setSelectedTemplateId(t.id)}
                        className={`p-2.5 sm:p-3 rounded-lg border cursor-pointer transition flex items-center justify-between gap-2.5 text-left ${
                          isSelected
                            ? "border-primary bg-primary/5 dark:bg-primary/10 shadow-xs ring-1 ring-primary/30"
                            : "border-border hover:border-muted-foreground/30 bg-card hover:bg-muted/30"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="font-semibold text-xs text-foreground truncate">
                              {t.name}
                            </p>
                            {isSelected && (
                              <Check className="w-3.5 h-3.5 text-primary shrink-0" />
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 text-[10.5px] text-muted-foreground">
                            <span className="capitalize">{t.orientation}</span>
                            <span>·</span>
                            <span className="capitalize">{t.targetType}</span>
                            {t.isDefault && (
                              <Badge variant="secondary" className="text-[9px] px-1 py-0 ml-auto leading-none">
                                Default
                              </Badge>
                            )}
                          </div>
                        </div>

                        <div
                          className="w-4 h-4 rounded-full border border-black/10 dark:border-white/20 shrink-0 shadow-2xs"
                          style={{ backgroundColor: primary }}
                          title={`Primary theme: ${primary}`}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Validity Date Range */}
              <div className="space-y-2 p-3 bg-muted/20 rounded-xl border border-border">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <CalendarIcon className="w-3.5 h-3.5 text-primary" /> Validity Range (Backside)
                  </Label>
                  {(validFrom || validUntil) && (
                    <button
                      type="button"
                      onClick={() => {
                        setValidFrom("");
                        setValidUntil("");
                      }}
                      className="text-[10px] text-muted-foreground hover:text-foreground underline cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <span className="text-[10px] font-medium text-muted-foreground">Valid From</span>
                    <MonthPicker
                      value={validFrom}
                      onChange={(val) => setValidFrom(val)}
                      placeholder="Start month/year..."
                      clearable={true}
                      className="w-full h-8 text-xs bg-background"
                      minYear={new Date().getFullYear() - 5}
                      maxYear={new Date().getFullYear() + 5}
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] font-medium text-muted-foreground">Valid Upto</span>
                    <MonthPicker
                      value={validUntil}
                      onChange={(val) => setValidUntil(val)}
                      placeholder="Expiry month/year..."
                      clearable={true}
                      className="w-full h-8 text-xs bg-background"
                      minYear={new Date().getFullYear() - 2}
                      maxYear={new Date().getFullYear() + 10}
                    />
                  </div>
                </div>

                {/* Quick Presets */}
                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                  <span className="text-[10px] text-muted-foreground mr-1">Presets:</span>
                  {[
                    { label: "+1 Year", years: 1 },
                    { label: "+2 Years", years: 2 },
                    { label: "+3 Years", years: 3 },
                    { label: "+4 Years", years: 4 },
                  ].map((preset) => (
                    <Button
                      key={preset.label}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleSetPresetYear(preset.years)}
                      className="h-6 px-2 text-[10px] bg-background hover:bg-muted"
                    >
                      {preset.label}
                    </Button>
                  ))}
                </div>
                <p className="text-[10.5px] text-muted-foreground">
                  Valid until dates will be imprinted on the card reverse and checked upon QR code scan.
                </p>
              </div>

              {/* Card Batch & Security Summary */}
              <div className="p-3 bg-muted/40 rounded-xl border border-border space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-xs text-foreground flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Export Specifications
                  </span>
                  <Badge variant="outline" className="text-[10px] border-border">
                    CR80 High-Res PNG
                  </Badge>
                </div>
                <ul className="text-[11px] text-muted-foreground space-y-1 list-disc list-inside">
                  <li>300+ DPI equivalent high-precision PNG rendering (scale: 4x).</li>
                  <li>Generates both Front and Back images matching exact designed card layout.</li>
                  <li>Bundled inside a single ZIP archive named after the cardholder.</li>
                  <li>Tamper-evident anti-counterfeit QR code with live web verification link.</li>
                  {selectedCards.length > 1 && (
                    <li className="text-primary font-medium">
                      Batch queue: {selectedCards.length} cards will be packaged together.
                    </li>
                  )}
                </ul>

                {/* Live Web Verification Link */}
                <div className="pt-2 mt-2 border-t border-border flex items-center justify-between text-[11px]">
                  <span className="text-muted-foreground font-medium flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Live Web Verification Link:
                  </span>
                  <a
                    href={`/verify/id/${currentPreviewCard?.qrVerifyToken || "sample"}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary hover:underline font-mono text-[10px] flex items-center gap-1 bg-background px-2 py-0.5 rounded border border-border"
                  >
                    /verify/id/{currentPreviewCard?.qrVerifyToken?.slice(0, 10) || "verified"}...
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {/* Mobile button to switch to preview */}
              <div className="block md:hidden pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setMobileTab("preview")}
                  className="w-full text-xs flex items-center justify-center gap-1.5 h-9"
                >
                  <Eye className="w-3.5 h-3.5 text-primary" />
                  View Interactive Card Preview
                  {selectedCards.length > 1 && ` (1 of ${selectedCards.length})`}
                </Button>
              </div>
            </div>

            {/* Right Live Preview Column (Visible on Desktop OR when mobileTab === 'preview') */}
            <div
              className={`md:col-span-6 flex flex-col items-center justify-center p-3 sm:p-5 bg-muted/20 dark:bg-muted/10 rounded-xl border border-dashed border-border min-h-[380px] sm:min-h-[420px] ${
                mobileTab === "preview" ? "block" : "hidden md:flex"
              }`}
            >
              {/* Batch Carousel Navigator (if > 1 card selected) */}
              {selectedCards.length > 1 && (
                <div className="w-full max-w-sm flex items-center justify-between mb-3 px-3 py-1.5 rounded-lg bg-card border border-border shadow-xs text-xs">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0 cursor-pointer text-muted-foreground hover:text-foreground"
                    disabled={activePreviewIndex === 0}
                    onClick={() => setActivePreviewIndex((p) => Math.max(0, p - 1))}
                    title="Previous Card"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </Button>

                  <div className="text-center min-w-0 px-2">
                    <p className="font-semibold text-xs text-foreground truncate">
                      {currentPreviewCard?.name || "Cardholder"}
                    </p>
                    <p className="text-[10px] text-muted-foreground truncate">
                      {currentPreviewCard?.code} · {activePreviewIndex + 1} of {selectedCards.length}
                    </p>
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0 cursor-pointer text-muted-foreground hover:text-foreground"
                    disabled={activePreviewIndex >= selectedCards.length - 1}
                    onClick={() =>
                      setActivePreviewIndex((p) => Math.min(selectedCards.length - 1, p + 1))
                    }
                    title="Next Card"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
              )}

              {/* Vector Preview Canvas */}
              {activeTemplate && currentPreviewCard ? (
                <div id="batch-preview-card-container" className="w-full flex flex-col items-center">
                  <IdCardPreview
                    card={{
                      ...currentPreviewCard,
                      issueDate: validFrom || currentPreviewCard.issueDate,
                      validUntil: validUntil || currentPreviewCard.validUntil,
                    }}
                    config={activeTemplate.layoutConfig}
                    orientation={activeTemplate.orientation as "portrait" | "landscape"}
                  />
                  <div className="flex items-center gap-2 mt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPhotoAdjustCard(currentPreviewCard)}
                      className="text-xs h-7.5 px-3 flex items-center gap-1.5 border-border bg-card hover:bg-muted/60"
                      title="Adjust photo zoom, pan, and framing for this ID"
                    >
                      <Camera className="w-3.5 h-3.5 text-primary" />
                      <span>Adjust Photo Zoom & Position</span>
                    </Button>
                  </div>
                  <p className="text-[10.5px] text-muted-foreground text-center mt-2 max-w-xs">
                    Flip to verify front and back artwork. Click Generate to download Front and Back PNGs in a ZIP.
                  </p>
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  Select cards to preview
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Fixed Footer */}
        <DialogFooter className="p-3 sm:px-6 sm:py-3.5 border-t border-border shrink-0 bg-muted/20 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isGenerating}
            className="w-full sm:w-auto text-xs h-9"
          >
            Cancel
          </Button>

          <Button
            type="button"
            onClick={handleGenerateZip}
            disabled={isGenerating || selectedCards.length === 0}
            className="w-full sm:w-auto text-xs h-9 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-xs flex items-center justify-center gap-1.5"
          >
            {isGenerating ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 mr-1 animate-spin" />
                {generationProgress
                  ? `Generating (${generationProgress.current}/${generationProgress.total})...`
                  : "Generating ZIP..."}
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5 mr-1" />
                {selectedCards.length > 1
                  ? `Generate ${selectedCards.length} ID Cards (ZIP)`
                  : "Generate ID Card (ZIP)"}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* Offscreen Staging Elements for Ultra-High-Resolution Print Capture */}
    {open && activeTemplate && (
      <div
        aria-hidden="true"
        style={{
          position: "fixed",
          left: 0,
          top: 0,
          width: isLandscape ? "360px" : "230px",
          height: isLandscape ? "228px" : "365px",
          overflow: "hidden",
          pointerEvents: "none",
          opacity: 1,
          zIndex: -99999,
        }}
      >
        <div
          id="batch-capture-front"
          style={{
            width: isLandscape ? "360px" : "230px",
            height: isLandscape ? "228px" : "365px",
            overflow: "hidden",
          }}
        >
          <CardSideView
            card={{
              ...(captureCard || currentPreviewCard || selectedCards[0]),
              issueDate: validFrom || (captureCard || currentPreviewCard || selectedCards[0])?.issueDate,
              validUntil: validUntil || (captureCard || currentPreviewCard || selectedCards[0])?.validUntil,
            }}
            config={activeTemplate.layoutConfig}
            orientation={(activeTemplate.orientation as "portrait" | "landscape") || "portrait"}
            side="front"
            forPrint={true}
          />
        </div>
        <div
          id="batch-capture-back"
          style={{
            width: isLandscape ? "360px" : "230px",
            height: isLandscape ? "228px" : "365px",
            overflow: "hidden",
          }}
        >
          <CardSideView
            card={{
              ...(captureCard || currentPreviewCard || selectedCards[0]),
              issueDate: validFrom || (captureCard || currentPreviewCard || selectedCards[0])?.issueDate,
              validUntil: validUntil || (captureCard || currentPreviewCard || selectedCards[0])?.validUntil,
            }}
            config={activeTemplate.layoutConfig}
            orientation={(activeTemplate.orientation as "portrait" | "landscape") || "portrait"}
            side="back"
            forPrint={true}
          />
        </div>
      </div>
    )}

    {photoAdjustCard && (
      <PhotoCaptureDialog
        isOpen={!!photoAdjustCard}
        onClose={() => setPhotoAdjustCard(null)}
        entityType={photoAdjustCard.entityType === "student" ? "student" : "staff"}
        entityId={photoAdjustCard.id || 0}
        entityName={photoAdjustCard.name}
        entityCode={photoAdjustCard.code}
        currentPhotoUrl={photoAdjustCard.photoUrl}
        onSuccess={(newPhotoUrl) => {
          photoAdjustCard.photoUrl = newPhotoUrl;
          setStagedCards((prev) =>
            prev.map((c) =>
              c.code === photoAdjustCard.code ? { ...c, photoUrl: newPhotoUrl } : c
            )
          );
          queryClient.invalidateQueries({ queryKey: ["id-card-entities"] });
          setPhotoAdjustCard(null);
        }}
      />
    )}
  </>
  );
}