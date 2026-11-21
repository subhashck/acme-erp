import React, { useState, useEffect } from "react";
import {
  Save,
  Copy,
  Layout,
  Type,
  Shield,
  Sparkles,
  Image as ImageIcon,
  Upload,
  Trash2,
  Check,
  Move,
  RotateCcw,
  ShieldCheck,
  ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import type {
  IdCardTemplate,
  IdCardLayoutConfig,
  IdCardPositionsConfig,
} from "../../../server/db/schema-idcards";

interface TemplateEditorProps {
  template: IdCardTemplate;
  config?: IdCardLayoutConfig;
  onConfigChange?: (updated: IdCardLayoutConfig) => void;
  onSave: (updated: Partial<IdCardTemplate>) => Promise<void>;
  onClone?: (templateId: number) => Promise<void>;
  onResetPositions?: () => void;
  readOnly?: boolean;
}

export function TemplateEditor({
  template,
  config: propConfig,
  onConfigChange,
  onSave,
  onClone,
  onResetPositions,
  readOnly = false,
}: TemplateEditorProps) {
  const [name, setName] = useState(template.name);
  const [orientation, setOrientation] = useState<"portrait" | "landscape">(
    (template.orientation as "portrait" | "landscape") || "portrait"
  );
  const [isDefault, setIsDefault] = useState(template.isDefault);
  const [config, setConfig] = useState<IdCardLayoutConfig>(propConfig || template.layoutConfig);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingBg, setIsUploadingBg] = useState<"front" | "back" | null>(null);
  const [isUploadingQr, setIsUploadingQr] = useState(false);

  useEffect(() => {
    setName(template.name);
    setOrientation((template.orientation as "portrait" | "landscape") || "portrait");
    setIsDefault(template.isDefault);
  }, [template.id]);

  useEffect(() => {
    if (propConfig) {
      setConfig(propConfig);
    }
  }, [propConfig]);

  const updateConfig = (updater: (prev: IdCardLayoutConfig) => IdCardLayoutConfig) => {
    setConfig((prev) => {
      const next = updater(prev);
      onConfigChange?.(next);
      return next;
    });
  };

  const handleUploadBackground = async (side: "front" | "back", e: React.ChangeEvent<HTMLInputElement>) => {
    if (readOnly) return;
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsUploadingBg(side);
      const formData = new FormData();
      formData.append("file", file);
      formData.append("side", side);

      const res = await fetch(`/api/id-cards/templates/${template.id}/upload-background`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to upload background template");

      updateConfig((prev) => ({
        ...prev,
        background: {
          ...prev.background,
          useCustomBackground: true,
          ...(side === "front" ? { frontImageUrl: data.imageUrl } : { backImageUrl: data.imageUrl }),
        },
      }));

      toast.success(`${side === "front" ? "Front" : "Back"} background template uploaded and saved!`);
    } catch (err: any) {
      toast.error(err.message || "Failed to upload background");
    } finally {
      setIsUploadingBg(null);
    }
  };

  const handleUploadQrCode = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (readOnly) return;
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsUploadingQr(true);
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`/api/id-cards/templates/${template.id}/upload-qr-code`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to upload QR code image");

      updateConfig((prev) => ({
        ...prev,
        qrCode: {
          ...prev.qrCode,
          imageUrl: data.imageUrl,
        },
      }));

      toast.success("College Location QR code uploaded and saved!");
    } catch (err: any) {
      toast.error(err.message || "Failed to upload QR code");
    } finally {
      setIsUploadingQr(false);
    }
  };

  const handleUploadSignatureGraphic = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      if (dataUrl) {
        updateConfig((prev) => ({
          ...prev,
          signature: {
            ...prev.signature,
            enabled: true,
            imageUrl: dataUrl,
          },
        }));
        toast.success("Signature graphic uploaded");
      }
    };
    reader.readAsDataURL(file);
  };

  const updateHeader = (updates: Partial<IdCardLayoutConfig["header"]>) => {
    updateConfig((prev) => ({
      ...prev,
      header: { ...prev.header, ...updates },
    }));
  };

  const updatePosition = (
    elementKey: keyof IdCardPositionsConfig,
    axis: "x" | "y",
    val: number
  ) => {
    updateConfig((prev) => ({
      ...prev,
      positions: {
        ...prev.positions,
        [elementKey]: {
          x: axis === "x" ? val : (prev.positions?.[elementKey]?.x ?? 50),
          y: axis === "y" ? val : (prev.positions?.[elementKey]?.y ?? 50),
        },
      },
    }));
  };

  const handleSave = async () => {
    if (readOnly) {
      toast.error("Restricted: Hospital Staff ID templates can only be edited by HR and Admin.");
      return;
    }
    try {
      setIsSaving(true);
      await onSave({
        name,
        orientation,
        isDefault,
        layoutConfig: config,
      });
      toast.success("Template saved successfully");
    } catch (err: any) {
      toast.error(err.message || "Failed to save template");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 text-sm">
      {readOnly && (
        <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs flex items-center gap-2">
          <Shield className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            <strong>Read-Only Mode:</strong> Hospital Staff ID templates cannot be modified by College staff. Template edits are restricted to HR and Admin.
          </span>
        </div>
      )}

      {/* Action Header */}
      <div className="flex items-center justify-between border-b border-border pb-4">
        <div>
          <h3 className="text-base font-semibold text-foreground">
            Edit Template: {name}
          </h3>
          <p className="text-xs text-muted-foreground">
            Target: <span className="capitalize font-medium text-foreground">{template.targetType}</span> · ID: #{template.id}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {onClone && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => onClone(template.id)}
              disabled={readOnly}
              className="text-xs"
            >
              <Copy className="w-3.5 h-3.5 mr-1" /> Duplicate
            </Button>
          )}
          <Button
            size="sm"
            onClick={handleSave}
            disabled={isSaving || readOnly}
            className="text-xs bg-primary hover:bg-primary/90 text-primary-foreground disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5 mr-1" /> {isSaving ? "Saving..." : "Save Template"}
          </Button>
        </div>
      </div>

      {/* Basic Settings */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label className="text-xs">Template Name</Label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Standard Nursing Student ID"
            className="h-8 text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Card Orientation</Label>
          <div className="flex flex-col gap-2">
            <Button
              type="button"
              variant={orientation === "portrait" ? "default" : "outline"}
              size="sm"
              className="h-8 w-full text-xs justify-center"
              onClick={() => setOrientation("portrait")}
            >
              Portrait (Lanyard Badge)
            </Button>
            <Button
              type="button"
              variant={orientation === "landscape" ? "default" : "outline"}
              size="sm"
              className="h-8 w-full text-xs justify-center"
              onClick={() => setOrientation("landscape")}
            >
              Landscape (Pocket Clip)
            </Button>
          </div>
        </div>
      </div>

      {/* Header Branding */}
      <div className="space-y-3 rounded-lg border border-border p-4 bg-card">
        <div className="flex items-center gap-2 font-medium text-xs text-foreground">
          <Type className="w-4 h-4 text-primary" /> Header Branding & Identity
        </div>

        <div className="space-y-2">
          <div className="space-y-1">
            <Label className="text-xs">Institution Title</Label>
            <Input
              value={config.header.institutionTitle}
              onChange={(e) => updateHeader({ institutionTitle: e.target.value })}
              className="h-8 text-xs font-semibold"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Subtitle / Department Tagline</Label>
              <Input
                value={config.header.institutionSubtitle || ""}
                onChange={(e) => updateHeader({ institutionSubtitle: e.target.value })}
                placeholder="e.g. Excellence in Healthcare"
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Affiliation / Accreditation Note</Label>
              <Input
                value={config.header.affiliationText || ""}
                onChange={(e) => updateHeader({ affiliationText: e.target.value })}
                placeholder="e.g. NABH Accredited / INC Recognized"
                className="h-8 text-xs"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Drag & Drop Coordinates */}
      <div className="space-y-3 rounded-lg border border-primary/20 bg-primary/5 dark:bg-primary/10 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-xs text-foreground">
            <Move className="w-4 h-4 text-primary" /> Canvas Drag & Drop Repositioning
          </div>
          {onResetPositions && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onResetPositions}
              className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <RotateCcw className="w-3 h-3 mr-1" /> Reset Positions
            </Button>
          )}
        </div>

        <p className="text-[11px] text-muted-foreground">
          Click and drag elements directly on the live vector card preview to reposition them. Elements automatically snap to the vertical center line (<span className="font-mono text-primary font-bold">50%</span>). You can also fine-tune percentages below:
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          {/* Photo Slot */}
          <div className="bg-card p-2.5 rounded-md border border-border space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-foreground">
              <span>Photo Slot</span>
              <span className="font-mono text-[10px] text-muted-foreground">
                ({config.positions?.photo?.x ?? 50}%, {config.positions?.photo?.y ?? 28}%)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>
                <label className="text-[10px] text-muted-foreground">X (Left %)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={config.positions?.photo?.x ?? 50}
                  onChange={(e) => updatePosition("photo", "x", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground">Y (Top %)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={config.positions?.photo?.y ?? 28}
                  onChange={(e) => updatePosition("photo", "y", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Full Name */}
          <div className="bg-card p-2.5 rounded-md border border-border space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-foreground">
              <span>Full Name</span>
              <span className="font-mono text-[10px] text-muted-foreground">
                ({config.positions?.name?.x ?? 50}%, {config.positions?.name?.y ?? 56}%)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>
                <label className="text-[10px] text-muted-foreground">X (Left %)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={config.positions?.name?.x ?? 50}
                  onChange={(e) => updatePosition("name", "x", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground">Y (Top %)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={config.positions?.name?.y ?? 56}
                  onChange={(e) => updatePosition("name", "y", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Front Details Block */}
          <div className="bg-card p-2.5 rounded-md border border-border space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-foreground">
              <span>Front Details Block</span>
              <span className="font-mono text-[10px] text-muted-foreground">
                ({config.positions?.details?.x ?? 6}%, {config.positions?.details?.y ?? 63}%)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>
                <label className="text-[10px] text-muted-foreground">X (Left %)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={config.positions?.details?.x ?? 6}
                  onChange={(e) => updatePosition("details", "x", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground">Y (Top %)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={config.positions?.details?.y ?? 63}
                  onChange={(e) => updatePosition("details", "y", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Front Barcode / Verification QR */}
          <div className="bg-card p-2.5 rounded-md border border-border space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-foreground">
              <span>Front Barcode / QR</span>
              <span className="font-mono text-[10px] text-muted-foreground">
                ({config.positions?.barcode?.x ?? (config.barcode?.orientation === "horizontal" ? 50 : 5.5)}%, {config.positions?.barcode?.y ?? (config.barcode?.orientation === "horizontal" ? 76.5 : 78)}%)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>
                <label className="text-[10px] text-muted-foreground">X (Left %)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={config.positions?.barcode?.x ?? (config.barcode?.orientation === "horizontal" ? 50 : 5.5)}
                  onChange={(e) => updatePosition("barcode", "x", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground">Y (Top %)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={config.positions?.barcode?.y ?? (config.barcode?.orientation === "horizontal" ? 76.5 : 78)}
                  onChange={(e) => updatePosition("barcode", "y", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Back Family Info */}
          <div className="bg-card p-2.5 rounded-md border border-border space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-foreground">
              <span>Back Family Info</span>
              <span className="font-mono text-[10px] text-muted-foreground">
                ({config.positions?.backDetails?.x ?? 6}%, {config.positions?.backDetails?.y ?? 7.2}%)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>
                <label className="text-[10px] text-muted-foreground">X (Left %)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={config.positions?.backDetails?.x ?? 6}
                  onChange={(e) => updatePosition("backDetails", "x", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground">Y (Top %)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={config.positions?.backDetails?.y ?? 7.2}
                  onChange={(e) => updatePosition("backDetails", "y", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Back QR Code & Location */}
          <div className="bg-card p-2.5 rounded-md border border-border space-y-1.5 sm:col-span-2">
            <div className="flex items-center justify-between text-xs font-medium text-foreground">
              <span>Back QR Code & Location</span>
              <span className="font-mono text-[10px] text-muted-foreground">
                ({config.positions?.qrCode?.x ?? 50}%, {config.positions?.qrCode?.y ?? 31}%)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>
                <label className="text-[10px] text-muted-foreground">X (Center %)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={config.positions?.qrCode?.x ?? 50}
                  onChange={(e) => updatePosition("qrCode", "x", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground">Y (Top %)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={config.positions?.qrCode?.y ?? 31}
                  onChange={(e) => updatePosition("qrCode", "y", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Back Social Media Handles */}
          <div className="bg-card p-2.5 rounded-md border border-border space-y-1.5 sm:col-span-2">
            <div className="flex items-center justify-between text-xs font-medium text-foreground">
              <span>Back Social Media Handles</span>
              <span className="font-mono text-[10px] text-muted-foreground">
                ({config.positions?.socialLinks?.x ?? 50}%, {config.positions?.socialLinks?.y ?? 53.5}%)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>
                <label className="text-[10px] text-muted-foreground">X (Center %)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={config.positions?.socialLinks?.x ?? 50}
                  onChange={(e) => updatePosition("socialLinks", "x", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground">Y (Top %)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={config.positions?.socialLinks?.y ?? 53.5}
                  onChange={(e) => updatePosition("socialLinks", "y", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Back Terms & Instructions */}
          <div className="bg-card p-2.5 rounded-md border border-border space-y-1.5 sm:col-span-2">
            <div className="flex items-center justify-between text-xs font-medium text-foreground">
              <span>Back Terms & Instructions</span>
              <span className="font-mono text-[10px] text-muted-foreground">
                ({config.positions?.terms?.x ?? 50}%, {config.positions?.terms?.y ?? 64.5}%)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>
                <label className="text-[10px] text-muted-foreground">X (Center %)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={config.positions?.terms?.x ?? 50}
                  onChange={(e) => updatePosition("terms", "x", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground">Y (Top %)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={config.positions?.terms?.y ?? 64.5}
                  onChange={(e) => updatePosition("terms", "y", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Authorized Signatory / Signature */}
          <div className="bg-card p-2.5 rounded-md border border-border space-y-1.5 sm:col-span-2">
            <div className="flex items-center justify-between text-xs font-medium text-foreground">
              <span>Authorized Signatory Designation</span>
              <span className="font-mono text-[10px] text-muted-foreground">
                ({config.positions?.signature?.x ?? 50}%, {config.positions?.signature?.y ?? 86}%)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>
                <label className="text-[10px] text-muted-foreground">X (Center %)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={config.positions?.signature?.x ?? 50}
                  onChange={(e) => updatePosition("signature", "x", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground">Y (Top %)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={config.positions?.signature?.y ?? 86}
                  onChange={(e) => updatePosition("signature", "y", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Machine-Readable Codes & Signatures */}
      <div className="space-y-3 rounded-lg border border-border p-4 bg-card">
        <div className="flex items-center gap-2 font-medium text-xs text-foreground">
          <Shield className="w-4 h-4 text-primary" /> QR Codes, Signatures & Security
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2.5">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.barcode?.enabled !== false}
                onChange={(e) =>
                  updateConfig((prev) => ({
                    ...prev,
                    barcode: { ...prev.barcode, enabled: e.target.checked, type: "qr" },
                  }))
                }
                className="rounded border-input text-primary"
              />
              <span className="text-xs font-semibold text-foreground">Show Front Verification QR Code</span>
            </label>
            <p className="text-[11px] text-muted-foreground pl-5">
              Renders tamper-evident credential verification QR code with live web authentication on the front.
            </p>

            {/* Orientation & Placement Selector */}
            <div className="pl-5 pt-2">
              <label className="text-[11px] font-semibold text-foreground block mb-1">
                Placement & Orientation
              </label>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() =>
                    updateConfig((prev) => ({
                      ...prev,
                      barcode: { ...prev.barcode, orientation: "vertical", type: "qr" },
                      positions: {
                        ...prev.positions,
                        barcode: { x: 5.5, y: 78 },
                        details: prev.positions?.details ?? { x: 13, y: 63 },
                      },
                    }))
                  }
                  className={`p-2 rounded-lg border text-left text-xs transition cursor-pointer ${
                    (config.barcode?.orientation ?? "vertical") === "vertical"
                      ? "border-primary bg-primary/10 text-primary font-medium"
                      : "border-border text-muted-foreground hover:bg-muted/50"
                  }`}
                >
                  <div className="font-semibold text-foreground text-[11px]">
                    Vertical (Left Margin)
                  </div>
                  <div className="text-[9.5px] text-muted-foreground mt-0.5">Flipped along left side</div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateConfig((prev) => ({
                      ...prev,
                      barcode: { ...prev.barcode, orientation: "horizontal", type: "qr" },
                      positions: {
                        ...prev.positions,
                        barcode: { x: 50, y: 76.5 },
                        details: prev.positions?.details ?? { x: 6, y: 63 },
                      },
                    }))
                  }
                  className={`p-2 rounded-lg border text-left text-xs transition cursor-pointer ${
                    config.barcode?.orientation === "horizontal"
                      ? "border-primary bg-primary/10 text-primary font-medium"
                      : "border-border text-muted-foreground hover:bg-muted/50"
                  }`}
                >
                  <div className="font-semibold text-foreground text-[11px]">
                    Horizontal (Bottom Center)
                  </div>
                  <div className="text-[9.5px] text-muted-foreground mt-0.5">Centered below details</div>
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs">Authorized Signatory Designation</Label>
              <label className="flex items-center gap-1.5 cursor-pointer text-[11px]">
                <input
                  type="checkbox"
                  checked={config.signature?.enabled !== false}
                  onChange={(e) =>
                    updateConfig((prev) => ({
                      ...prev,
                      signature: { ...prev.signature, enabled: e.target.checked },
                    }))
                  }
                  className="rounded border-input text-primary"
                />
                <span className="text-muted-foreground">Visible</span>
              </label>
            </div>
            <Input
              value={config.signature?.label || ""}
              onChange={(e) =>
                updateConfig((prev) => ({
                  ...prev,
                  signature: {
                    ...prev.signature,
                    enabled: true,
                    label: e.target.value,
                  },
                }))
              }
              placeholder="e.g. Principal Signature / Medical Director"
              className="h-8 text-xs font-medium"
            />
            <div className="flex items-center justify-between text-[11px] pt-1">
              <label className="text-primary hover:underline cursor-pointer inline-flex items-center gap-1">
                <Upload className="w-3 h-3" />
                <span>{config.signature?.imageUrl ? "Replace Signature Graphic" : "Upload Signature Graphic (PNG/JPG)"}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUploadSignatureGraphic}
                  className="hidden"
                />
              </label>
              {config.signature?.imageUrl && (
                <button
                  type="button"
                  onClick={() =>
                    updateConfig((prev) => ({
                      ...prev,
                      signature: { ...prev.signature, imageUrl: null },
                    }))
                  }
                  className="text-destructive hover:underline cursor-pointer"
                >
                  Remove Graphic
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Custom Background Templates */}
        <div className="space-y-3 pt-3 border-t border-border">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <ImageIcon className="w-4 h-4 text-primary" />
              <Label className="text-xs font-semibold text-foreground">
                Card Background Artwork Templates
              </Label>
            </div>

            <label className="flex items-center gap-1.5 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={config.background?.useCustomBackground ?? false}
                onChange={(e) =>
                  updateConfig((prev) => ({
                    ...prev,
                    background: {
                      ...prev.background,
                      useCustomBackground: e.target.checked,
                    },
                  }))
                }
                className="rounded border-input text-primary"
              />
              <span className="text-[11px] font-medium text-foreground">Enable Saved Background</span>
            </label>
          </div>

          <p className="text-[11px] text-muted-foreground">
            Save custom pre-designed front and back template artwork (PNG, JPEG, WebP). Dynamic details will be overlaid on top. You can also drag and drop images directly onto the card preview!
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {/* Front Background */}
            <div className="p-3 rounded-lg border border-border bg-card space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-xs text-foreground">Front Side Background</span>
                {config.background?.frontImageUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      updateConfig((prev) => ({
                        ...prev,
                        background: { ...prev.background, frontImageUrl: null },
                      }))
                    }
                    className="text-[10px] text-destructive hover:underline flex items-center gap-0.5 cursor-pointer"
                  >
                    <Trash2 className="w-2.5 h-2.5" /> Remove
                  </button>
                )}
              </div>

              {config.background?.frontImageUrl ? (
                <div className="relative rounded border border-border overflow-hidden h-24 bg-muted flex items-center justify-center">
                  <img
                    src={config.background.frontImageUrl}
                    alt="Front template"
                    className="w-full h-full object-contain"
                  />
                  <div className="absolute top-1 right-1 bg-black/60 text-white text-[9px] px-1.5 py-0.5 rounded font-medium">
                    Saved
                  </div>
                </div>
              ) : (
                <div className="h-24 rounded border border-dashed border-border bg-muted/30 flex flex-col items-center justify-center text-muted-foreground text-[11px] p-2 text-center">
                  <ImageIcon className="w-5 h-5 mb-1 text-muted-foreground/60" />
                  <span>No front artwork saved</span>
                </div>
              )}

              <label className="block">
                <span className="inline-flex items-center justify-center gap-1.5 w-full h-7 rounded border border-border bg-background hover:bg-muted text-xs font-medium cursor-pointer transition text-foreground">
                  <Upload className="w-3 h-3 text-primary" />
                  {isUploadingBg === "front" ? "Uploading..." : "Upload Front Template"}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={isUploadingBg !== null}
                  onChange={(e) => handleUploadBackground("front", e)}
                  className="hidden"
                />
              </label>
            </div>

            {/* Back Background */}
            <div className="p-3 rounded-lg border border-border bg-card space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-xs text-foreground">Back Side Background</span>
                {config.background?.backImageUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      updateConfig((prev) => ({
                        ...prev,
                        background: { ...prev.background, backImageUrl: null },
                      }))
                    }
                    className="text-[10px] text-destructive hover:underline flex items-center gap-0.5 cursor-pointer"
                  >
                    <Trash2 className="w-2.5 h-2.5" /> Remove
                  </button>
                )}
              </div>

              {config.background?.backImageUrl ? (
                <div className="relative rounded border border-border overflow-hidden h-24 bg-muted flex items-center justify-center">
                  <img
                    src={config.background.backImageUrl}
                    alt="Back template"
                    className="w-full h-full object-contain"
                  />
                  <div className="absolute top-1 right-1 bg-black/60 text-white text-[9px] px-1.5 py-0.5 rounded font-medium">
                    Saved
                  </div>
                </div>
              ) : (
                <div className="h-24 rounded border border-dashed border-border bg-muted/30 flex flex-col items-center justify-center text-muted-foreground text-[11px] p-2 text-center">
                  <ImageIcon className="w-5 h-5 mb-1 text-muted-foreground/60" />
                  <span>No back artwork saved</span>
                </div>
              )}

              <label className="block">
                <span className="inline-flex items-center justify-center gap-1.5 w-full h-7 rounded border border-border bg-background hover:bg-muted text-xs font-medium cursor-pointer transition text-foreground">
                  <Upload className="w-3 h-3 text-primary" />
                  {isUploadingBg === "back" ? "Uploading..." : "Upload Back Template"}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={isUploadingBg !== null}
                  onChange={(e) => handleUploadBackground("back", e)}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Back Side: QR Codes, Location & Security */}
        <div className="space-y-3 pt-3 border-t border-border">
          <div className="flex items-center gap-2 font-medium text-xs text-foreground">
            <Sparkles className="w-4 h-4 text-primary" /> Back Side: QR Codes, Location & Security
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* QR Mode Selector */}
            <div className="space-y-2 md:col-span-2 rounded-lg border border-border p-3 bg-card">
              <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                QR Code Content & Anti-Counterfeit Security
              </Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    updateConfig((prev) => ({
                      ...prev,
                      qrCode: {
                        ...prev.qrCode,
                        type: "verify",
                        label: prev.qrCode?.label === "College Location" ? "Scan to Verify Credential" : prev.qrCode?.label,
                      },
                    }))
                  }
                  className={`p-2.5 rounded-lg border text-left transition flex items-start gap-2.5 ${
                    (config.qrCode?.type ?? "verify") === "verify"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-muted-foreground hover:bg-muted/50"
                  }`}
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-foreground">
                      Tamper-Evident Anti-Counterfeit Verification
                    </div>
                    <div className="text-[10px] text-muted-foreground font-normal mt-0.5 leading-relaxed">
                      Encodes live <code className="font-mono text-primary">/verify/id/:token</code> public portal link. Scan via camera to verify credential authenticity.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateConfig((prev) => ({
                      ...prev,
                      qrCode: {
                        ...prev.qrCode,
                        type: "location",
                        label: prev.qrCode?.label === "Scan to Verify Credential" ? "College Location" : prev.qrCode?.label,
                      },
                    }))
                  }
                  className={`p-2.5 rounded-lg border text-left transition flex items-start gap-2.5 ${
                    config.qrCode?.type === "location"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-muted-foreground hover:bg-muted/50"
                  }`}
                >
                  <Sparkles className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-foreground">
                      College Location & Directions
                    </div>
                    <div className="text-[10px] text-muted-foreground font-normal mt-0.5 leading-relaxed">
                      Encodes Google Maps location or custom uploaded QR image, plus anti-counterfeit security badge.
                    </div>
                  </div>
                </button>
              </div>

              {/* Live Web Verification Link Bar */}
              <div className="p-2 bg-muted/40 rounded border border-border flex items-center justify-between text-[11px] mt-2">
                <span className="text-muted-foreground flex items-center gap-1.5 font-medium">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  Live Verification Web Link:
                </span>
                <a
                  href="/verify/id/acon-sample-credential-verify"
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary hover:underline font-mono text-[10.5px] flex items-center gap-1 bg-background px-2 py-0.5 rounded border border-border"
                >
                  /verify/id/acon-sample-credential-verify
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
            {/* College Location QR Code */}
            <div className="space-y-2 rounded-lg border border-border p-3 bg-muted/20">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-xs text-foreground">College Location QR Code</span>
                {config.qrCode?.imageUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 text-[10px] text-destructive hover:bg-destructive/10 px-1.5"
                    onClick={() =>
                      updateConfig((prev) => ({
                        ...prev,
                        qrCode: { ...prev.qrCode, imageUrl: null },
                      }))
                    }
                  >
                    <Trash2 className="w-3 h-3 mr-1" /> Remove Custom QR
                  </Button>
                )}
              </div>

              {config.qrCode?.imageUrl ? (
                <div className="flex items-center gap-3 p-2 bg-background rounded border border-border">
                  <div className="w-14 h-14 bg-white rounded border border-border p-1 flex items-center justify-center shrink-0">
                    <img
                      src={config.qrCode.imageUrl}
                      alt="College Location QR"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="text-[11px] text-muted-foreground leading-tight space-y-0.5">
                    <div className="font-medium text-foreground">Custom QR Code Active</div>
                    <div className="text-[10px]">Saved to cloud media storage</div>
                  </div>
                </div>
              ) : (
                <div className="p-2.5 rounded border border-dashed border-border bg-background/50 text-[11px] text-muted-foreground space-y-1">
                  <div className="font-medium text-foreground">Auto-Generated Location QR</div>
                  <div>Generates QR dynamically from the location URL below, or upload a custom image.</div>
                </div>
              )}

              <label className="block w-full">
                <span className="inline-flex items-center justify-center gap-1.5 w-full h-7 rounded border border-border bg-background hover:bg-muted text-xs font-medium cursor-pointer transition text-foreground">
                  <Upload className="w-3.5 h-3.5 text-primary" />
                  {isUploadingQr ? "Uploading..." : "Upload Location QR Image"}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={isUploadingQr}
                  onChange={handleUploadQrCode}
                  className="hidden"
                />
              </label>

              <div className="space-y-1 pt-1">
                <Label className="text-[11px]">Location Label</Label>
                <Input
                  value={config.qrCode?.label ?? "College Location"}
                  onChange={(e) =>
                    updateConfig((prev) => ({
                      ...prev,
                      qrCode: { ...prev.qrCode, label: e.target.value },
                    }))
                  }
                  placeholder="College Location"
                  className="h-7 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[11px]">Location / Maps URL (Fallback)</Label>
                <Input
                  value={config.qrCode?.locationUrl ?? ""}
                  onChange={(e) =>
                    updateConfig((prev) => ({
                      ...prev,
                      qrCode: { ...prev.qrCode, locationUrl: e.target.value },
                    }))
                  }
                  placeholder="https://maps.google.com/?q=Acme+College+of+Nursing+Imphal"
                  className="h-7 text-xs"
                />
              </div>
            </div>

            {/* Social Media Handles */}
            <div className="space-y-2 rounded-lg border border-border p-3 bg-muted/20">
              <span className="font-semibold text-xs text-foreground">Social Media Handles</span>
              <p className="text-[10px] text-muted-foreground">
                Displayed on the card back under the College Location QR code.
              </p>

              <div className="space-y-2 pt-1">
                <div className="space-y-1">
                  <Label className="text-[11px] flex items-center gap-1.5">
                    <svg className="w-3 h-3 shrink-0" viewBox="0 0 24 24">
                      <circle cx="12" cy="12" r="12" fill="#212f60" />
                      <path d="M15.12 12.37l.43-2.79h-2.67V7.77c0-.77.38-1.51 1.58-1.51h1.22V3.88s-1.11-.19-2.17-.19c-2.21 0-3.66 1.34-3.66 3.77v2.12H7.4v2.79h2.45V19.5c.5.08 1.01.12 1.53.12.52 0 1.03-.04 1.53-.12v-7.13h2.21z" fill="#ffffff" />
                    </svg>
                    Facebook Page / Name
                  </Label>
                  <Input
                    value={config.socialLinks?.facebook ?? ""}
                    onChange={(e) =>
                      updateConfig((prev) => ({
                        ...prev,
                        socialLinks: { ...prev.socialLinks, facebook: e.target.value },
                      }))
                    }
                    placeholder="Acme College of Nursing"
                    className="h-7 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] flex items-center gap-1.5">
                    <svg className="w-3 h-3 shrink-0" viewBox="0 0 24 24">
                      <circle cx="12" cy="12" r="12" fill="#212f60" />
                      <path d="M12 7.2c1.56 0 1.75.01 2.36.03.57.03.88.12 1.09.2.27.11.47.23.67.44.2.2.33.4.44.67.08.21.17.52.2 1.09.03.62.03.8.03 2.37s-.01 1.75-.03 2.36c-.03.57-.12.88-.2 1.09-.11.27-.23.47-.44.67-.2.2-.4.33-.67.44-.21.08-.52.17-1.09.2-.62.03-.8.03-2.37.03s-1.75-.01-2.36-.03c-.57-.03-.88-.12-1.09-.2-.27-.11-.47-.23-.67-.44-.2-.2-.33-.4-.44-.67-.08-.21-.17-.52-.2-1.09-.03-.62-.03-.8-.03-2.37s.01-1.75.03-2.36c.03-.57.12-.88.2-1.09.11-.27.23-.47.44-.67.2-.2.4-.33.67-.44.21-.08.52-.17 1.09-.2.62-.03.8-.03 2.37-.03M12 6c-1.59 0-1.79.01-2.42.04-.62.03-1.05.13-1.42.27-.39.15-.71.35-1.04.68-.32.32-.53.65-.68 1.04-.15.37-.24.8-.27 1.42C6.01 10.08 6 10.28 6 12s.01 1.92.04 2.55c.03.62.13 1.05.27 1.42.15.39.35.71.68 1.04.32.32.65.53 1.04.68.37.15.8.24 1.42.27.63.03.83.04 2.55.04s1.92-.01 2.55-.04c.62-.03 1.05-.13 1.42-.27.39-.15.71-.35 1.04-.68.32-.32.53-.65.68-1.04.15-.37.24-.8.27-1.42.03-.63.04-.83.04-2.55s-.01-1.92-.04-2.55c-.03-.62-.13-1.05-.27-1.42-.15-.39-.35-.71-.68-1.04-.32-.32-.65-.53-1.04-.68-.37-.15-.8-.24-1.42-.27C13.92 6.01 13.72 6 12 6zm0 2.92a3.08 3.08 0 100 6.16 3.08 3.08 0 000-6.16zm0 5.08a2 2 0 110-4 2 2 0 010 4zm3.92-5.32a.72.72 0 100 1.44.72.72 0 000-1.44z" fill="#ffffff" />
                    </svg>
                    Instagram Handle
                  </Label>
                  <Input
                    value={config.socialLinks?.instagram ?? ""}
                    onChange={(e) =>
                      updateConfig((prev) => ({
                        ...prev,
                        socialLinks: { ...prev.socialLinks, instagram: e.target.value },
                      }))
                    }
                    placeholder="acme_college_of_nursing"
                    className="h-7 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] flex items-center gap-1.5">
                    <svg className="w-3 h-3 shrink-0" viewBox="0 0 24 24">
                      <circle cx="12" cy="12" r="12" fill="#212f60" />
                      <path d="M6.5 8.5h11c.28 0 .5.22.5.5v6c0 .28-.22.5-.5.5h-11a.5.5 0 01-.5-.5v-6c0-.28.22-.5.5-.5zm.5 1.2v.33l5 3.12 5-3.12v-.33H7zm10 5.3v-4.32l-4.74 2.96a.5.5 0 01-.52 0L7 10.68v4.32h10z" fill="#ffffff" />
                    </svg>
                    Email Address
                  </Label>
                  <Input
                    value={config.socialLinks?.email ?? ""}
                    onChange={(e) =>
                      updateConfig((prev) => ({
                        ...prev,
                        socialLinks: { ...prev.socialLinks, email: e.target.value },
                      }))
                    }
                    placeholder="acmenursingcollege.info@gmail.com"
                    className="h-7 text-xs"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-3 pt-3 border-t border-border">
          <div className="flex items-center gap-2 font-medium text-xs text-foreground">
            <Shield className="w-4 h-4 text-primary" /> Cardholder Terms & Return Policy (Back of Card)
          </div>

          <div className="space-y-2">
            <div className="space-y-1">
              <Label className="text-xs">Terms & Instructions Text</Label>
              <Textarea
                value={config.termsText || ""}
                onChange={(e) =>
                  updateConfig((prev) => ({ ...prev, termsText: e.target.value }))
                }
                rows={5}
                placeholder="INSTRUCTIONS :&#10;1) This card must be worn to display when in the College premises&#10;2) This card is not transferable..."
                className="text-xs leading-relaxed"
              />
              <span className="text-[10px] text-muted-foreground block">
                Line breaks and new lines entered here will be rendered accurately on the card back. Starting text with &quot;INSTRUCTIONS :&quot; will automatically render the prefix in bold.
              </span>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Return Address / If Found Notice</Label>
              <Input
                value={config.returnAddress || ""}
                onChange={(e) =>
                  updateConfig((prev) => ({ ...prev, returnAddress: e.target.value }))
                }
                placeholder="Hiyang Hiren Leirak, Palace Compound, Imphal East, Manipur"
                className="h-7 text-xs"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Set Default */}
      <div className="flex items-center justify-between border-t border-border pt-4">
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={isDefault}
            onChange={(e) => setIsDefault(e.target.checked)}
            className="rounded border-input text-primary"
          />
          <span className="text-xs font-semibold text-foreground">Make this the default template for {template.targetType}s</span>
        </label>

        <Button size="sm" onClick={handleSave} disabled={isSaving} className="text-xs bg-primary hover:bg-primary/90 text-primary-foreground">
          <Save className="w-3.5 h-3.5 mr-1" /> {isSaving ? "Saving..." : "Save Template Changes"}
        </Button>
      </div>
    </div>
  );
}
