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
  ChevronDown,
  ChevronsUpDown,
  FileSignature,
  Phone,
  CalendarDays,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { Badge } from "@/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import type {
  IdCardTemplate,
  IdCardLayoutConfig,
  IdCardPositionsConfig,
} from "../../../server/db/schema-idcards";

interface CollapsibleSectionProps {
  id: string;
  title: string;
  description?: string;
  icon: React.ReactNode;
  badge?: React.ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  headerAction?: React.ReactNode;
}

function CollapsibleSection({
  title,
  description,
  icon,
  badge,
  isOpen,
  onToggle,
  children,
  headerAction,
}: CollapsibleSectionProps) {
  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs transition-colors">
      <div
        role="button"
        tabIndex={0}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggle();
          }
        }}
        className="w-full flex items-center justify-between p-3.5 hover:bg-muted/40 transition cursor-pointer select-none"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-1.5 rounded-lg bg-primary/10 text-primary shrink-0">
            {icon}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-xs text-foreground truncate">{title}</span>
              {badge}
            </div>
            {description && (
              <p className="text-[11px] text-muted-foreground truncate">{description}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {headerAction && (
            <div onClick={(e) => e.stopPropagation()}>
              {headerAction}
            </div>
          )}
          <div className="p-1 rounded-md text-muted-foreground hover:bg-muted/60 transition">
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-200 ${
                isOpen ? "transform rotate-180" : ""
              }`}
            />
          </div>
        </div>
      </div>

      {isOpen && (
        <div className="p-4 pt-3 border-t border-border/60 space-y-3">
          {children}
        </div>
      )}
    </div>
  );
}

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

  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    basic: true,
    backgrounds: true,
    branding: false,
    frontSecurity: false,
    signature: false,
    hospitalContact: false,
    validity: false,
    backSide: false,
    terms: false,
    coordinates: false,
  });

  const toggleSection = (key: string) => {
    setOpenSections((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const allExpanded = Object.values(openSections).every(Boolean);

  const toggleAllSections = () => {
    const nextState = !allExpanded;
    setOpenSections({
      basic: nextState,
      backgrounds: nextState,
      branding: nextState,
      frontSecurity: nextState,
      signature: nextState,
      hospitalContact: nextState,
      validity: nextState,
      backSide: nextState,
      terms: nextState,
      coordinates: nextState,
    });
  };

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

      {/* Sub-header Controls */}
      <div className="flex items-center justify-between text-xs text-muted-foreground pb-0.5">
        <span className="font-medium text-foreground">Template Sections</span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={toggleAllSections}
          className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
        >
          <ChevronsUpDown className="w-3 h-3 mr-1" />
          {allExpanded ? "Collapse All" : "Expand All"}
        </Button>
      </div>

      <div className="space-y-3">
        {/* Basic Settings */}
        <CollapsibleSection
          id="basic"
          title="Basic Template Settings"
          description="Template name, target entity and card orientation"
          icon={<Layout className="w-4 h-4" />}
          badge={
            <Badge variant="outline" className="text-[10px] uppercase font-mono">
              {orientation}
            </Badge>
          }
          isOpen={!!openSections.basic}
          onToggle={() => toggleSection("basic")}
        >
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
        </CollapsibleSection>

        {/* Header Branding */}
        <CollapsibleSection
          id="branding"
          title="Header Branding & Identity"
          description="Institution title, subtitle tagline and accreditation credentials"
          icon={<Type className="w-4 h-4" />}
          badge={
            config.header.institutionTitle ? (
              <span className="text-[10px] text-muted-foreground truncate max-w-[150px] font-mono">
                {config.header.institutionTitle}
              </span>
            ) : null
          }
          isOpen={!!openSections.branding}
          onToggle={() => toggleSection("branding")}
        >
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
        </CollapsibleSection>

        {/* Interactive Drag & Drop Coordinates */}
        <CollapsibleSection
          id="coordinates"
          title="Canvas Drag & Drop Repositioning"
          description="Fine-tune exact X & Y percentage coordinates for all elements"
          icon={<Move className="w-4 h-4" />}
          badge={
            config.positions ? (
              <Badge variant="outline" className="text-[10px] border-primary/30 text-primary bg-primary/10">
                Customized
              </Badge>
            ) : (
              <Badge variant="outline" className="text-[10px] text-muted-foreground">
                Canonical
              </Badge>
            )
          }
          headerAction={
            onResetPositions ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onResetPositions}
                className="h-6 px-2 text-[10px] text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <RotateCcw className="w-2.5 h-2.5 mr-1" /> Reset Positions
              </Button>
            ) : undefined
          }
          isOpen={!!openSections.coordinates}
          onToggle={() => toggleSection("coordinates")}
        >
          <div className="space-y-3">
            <p className="text-[11px] text-muted-foreground">
              Click and drag text elements directly on the live vector card preview to reposition them. Elements automatically snap to the vertical center line (<span className="font-mono text-primary font-bold">50%</span>). You can also fine-tune percentages below:
            </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          {/* Photo Slot */}
          <div className="bg-card p-2.5 rounded-md border border-border space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-foreground">
              <span>Photo Slot</span>
              <span className="font-mono text-[10px] text-muted-foreground">
                ({config.positions?.photo?.x ?? 50}%, {config.positions?.photo?.y ?? 24}%)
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
                  value={config.positions?.photo?.y ?? 24}
                  onChange={(e) => updatePosition("photo", "y", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
            </div>
            <div className="pt-1.5 border-t border-border/50 space-y-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-muted-foreground">Photo Size Scale</span>
                <span className="font-mono font-semibold text-primary">{config.photo?.scale ?? 100}%</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={70}
                  max={150}
                  step={5}
                  value={config.photo?.scale ?? 100}
                  onChange={(e) =>
                    updateConfig((prev) => ({
                      ...prev,
                      photo: {
                        ...prev.photo,
                        scale: Number(e.target.value),
                      },
                    }))
                  }
                  className="flex-1 accent-primary h-1.5 bg-muted rounded cursor-pointer"
                />
                <Input
                  type="number"
                  min={70}
                  max={150}
                  value={config.photo?.scale ?? 100}
                  onChange={(e) =>
                    updateConfig((prev) => ({
                      ...prev,
                      photo: {
                        ...prev.photo,
                        scale: Math.max(70, Math.min(150, Number(e.target.value) || 100)),
                      },
                    }))
                  }
                  className="w-14 h-6 text-[11px] font-mono text-center"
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

          {/* Hospital Contact No. */}
          <div className="bg-card p-2.5 rounded-md border border-border space-y-1.5 sm:col-span-2">
            <div className="flex items-center justify-between text-xs font-medium text-foreground">
              <span>Hospital Contact No.</span>
              <span className="font-mono text-[10px] text-muted-foreground">
                ({config.positions?.hospitalContact?.x ?? 50}%, {config.positions?.hospitalContact?.y ?? ((config.hospitalContact?.side || "back") === "front" ? 83 : 91)}%)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>
                <label className="text-[10px] text-muted-foreground">X (Center %)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={config.positions?.hospitalContact?.x ?? 50}
                  onChange={(e) => updatePosition("hospitalContact", "x", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground">Y (Top %)</label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={config.positions?.hospitalContact?.y ?? ((config.hospitalContact?.side || "back") === "front" ? 83 : 91)}
                  onChange={(e) => updatePosition("hospitalContact", "y", Number(e.target.value))}
                  className="h-7 text-xs"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </CollapsibleSection>

      {/* Front Credential Verification QR Code */}
      <CollapsibleSection
        id="frontSecurity"
        title="Front Credential Verification QR"
        description="Anti-counterfeit verification QR code, orientation, and margin placement"
        icon={<Shield className="w-4 h-4" />}
        badge={
          config.barcode?.enabled !== false ? (
            <Badge variant="outline" className="text-[9px] border-emerald-500/30 text-emerald-600 bg-emerald-500/10">
              QR Active
            </Badge>
          ) : (
            <Badge variant="outline" className="text-[9px] text-muted-foreground">
              Disabled
            </Badge>
          )
        }
        isOpen={!!openSections.frontSecurity}
        onToggle={() => toggleSection("frontSecurity")}
      >
        <div className="space-y-3">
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
            Renders a tamper-evident credential verification QR code with live web authentication portal link on the card front.
          </p>

          {/* Orientation & Placement Selector */}
          <div className="pl-5 pt-1 space-y-1.5">
            <label className="text-[11px] font-semibold text-foreground block">
              Placement & Orientation
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                className={`p-2.5 rounded-lg border text-left text-xs transition cursor-pointer ${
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
                className={`p-2.5 rounded-lg border text-left text-xs transition cursor-pointer ${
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
      </CollapsibleSection>

      {/* Dedicated Authorized Signature / Signatory Section */}
      <CollapsibleSection
        id="signature"
        title="Authorized Signature & Signatory"
        description="Fine-tune signature size, placement (X/Y), line style, and designation label"
        icon={<FileSignature className="w-4 h-4" />}
        badge={
          config.signature?.enabled !== false ? (
            <Badge variant="outline" className="text-[9px] border-blue-500/30 text-blue-600 bg-blue-500/10">
              Active ({config.signature?.scale ?? 100}%)
            </Badge>
          ) : (
            <Badge variant="outline" className="text-[9px] text-muted-foreground">
              Disabled
            </Badge>
          )
        }
        isOpen={!!openSections.signature}
        onToggle={() => toggleSection("signature")}
      >
        <div className="space-y-4">
          {/* Top row: Enable toggle & Card side selector */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-muted/30 rounded-lg border border-border">
            <label className="flex items-center gap-2 cursor-pointer">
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
              <span className="text-xs font-semibold text-foreground">
                Display Authorized Signature Block
              </span>
            </label>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-[11px] text-muted-foreground">Placement:</span>
              <div className="inline-flex rounded-md border border-border p-0.5 bg-background">
                <button
                  type="button"
                  onClick={() =>
                    updateConfig((prev) => ({
                      ...prev,
                      signature: { ...prev.signature, side: "front" },
                    }))
                  }
                  className={`px-2.5 py-1 text-[11px] rounded font-medium transition cursor-pointer ${
                    (config.signature?.side || "front") === "front"
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Front
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateConfig((prev) => ({
                      ...prev,
                      signature: { ...prev.signature, side: "back" },
                    }))
                  }
                  className={`px-2.5 py-1 text-[11px] rounded font-medium transition cursor-pointer ${
                    config.signature?.side === "back"
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Back
                </button>
              </div>
            </div>
          </div>

          {/* Designation Label */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Signatory Designation / Label</Label>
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
              placeholder="e.g. Authorised Signature / Principal Signature / Medical Director"
              className="h-8 text-xs font-medium"
            />
          </div>

          {/* Signature Graphic Upload & Preview */}
          <div className="p-3 bg-card rounded-lg border border-border space-y-2.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold">Signature Graphic Image</Label>
              {config.signature?.imageUrl && (
                <button
                  type="button"
                  onClick={() =>
                    updateConfig((prev) => ({
                      ...prev,
                      signature: { ...prev.signature, imageUrl: null },
                    }))
                  }
                  className="text-[11px] text-destructive hover:underline cursor-pointer inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" /> Remove Graphic
                </button>
              )}
            </div>

            {config.signature?.imageUrl ? (
              <div className="flex items-center gap-3 p-2 bg-muted/40 rounded border border-border/60">
                <div className="h-12 w-28 bg-white/90 rounded border border-border flex items-center justify-center p-1 overflow-hidden shrink-0">
                  <img
                    src={config.signature.imageUrl}
                    alt="Signature Graphic"
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div className="flex-1 min-w-0 text-[11px]">
                  <p className="font-medium text-foreground truncate">Signature graphic uploaded</p>
                  <label className="text-primary hover:underline cursor-pointer inline-flex items-center gap-1 mt-1 text-[11px]">
                    <Upload className="w-3 h-3" /> Replace Graphic
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleUploadSignatureGraphic}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center p-3 border-2 border-dashed border-border rounded-lg hover:border-primary/50 transition cursor-pointer bg-muted/10">
                <Upload className="w-5 h-5 text-muted-foreground mb-1" />
                <span className="text-xs font-medium text-foreground">Click to upload signature (PNG / JPG)</span>
                <span className="text-[10px] text-muted-foreground mt-0.5">Transparent PNG works best</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUploadSignatureGraphic}
                  className="hidden"
                />
              </label>
            )}
          </div>

          {/* Separate Size & Scale Adjuster */}
          <div className="p-3 bg-card rounded-lg border border-border space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-xs font-semibold">Signature Size / Scale</Label>
                <p className="text-[10px] text-muted-foreground">Adjust size and scale independently from other elements</p>
              </div>
              <div className="flex items-center gap-1">
                <span className="font-mono text-xs font-bold text-primary px-2 py-0.5 bg-primary/10 rounded">
                  {config.signature?.scale ?? 100}%
                </span>
              </div>
            </div>

            {/* Scale Slider & Number Input */}
            <div className="flex items-center gap-3">
              <span className="text-[10px] font-mono text-muted-foreground w-8">50%</span>
              <input
                type="range"
                min={50}
                max={200}
                step={5}
                value={config.signature?.scale ?? 100}
                onChange={(e) =>
                  updateConfig((prev) => ({
                    ...prev,
                    signature: {
                      ...prev.signature,
                      scale: Number(e.target.value),
                    },
                  }))
                }
                className="flex-1 accent-primary h-2 bg-muted rounded cursor-pointer"
              />
              <span className="text-[10px] font-mono text-muted-foreground w-8 text-right">200%</span>
              <Input
                type="number"
                min={50}
                max={200}
                value={config.signature?.scale ?? 100}
                onChange={(e) =>
                  updateConfig((prev) => ({
                    ...prev,
                    signature: {
                      ...prev.signature,
                      scale: Math.max(50, Math.min(200, Number(e.target.value) || 100)),
                    },
                  }))
                }
                className="w-16 h-7 text-xs font-mono text-center"
              />
            </div>

            {/* Quick Presets */}
            <div className="flex items-center gap-1.5 pt-1">
              <span className="text-[10px] text-muted-foreground mr-1">Presets:</span>
              {[
                { label: "Compact", value: 75 },
                { label: "Standard", value: 100 },
                { label: "Large", value: 125 },
                { label: "Extra Large", value: 150 },
              ].map((p) => {
                const isActive = (config.signature?.scale ?? 100) === p.value;
                return (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() =>
                      updateConfig((prev) => ({
                        ...prev,
                        signature: { ...prev.signature, scale: p.value },
                      }))
                    }
                    className={`px-2 py-0.5 text-[10px] rounded border transition cursor-pointer ${
                      isActive
                        ? "bg-primary text-primary-foreground border-primary font-medium"
                        : "border-border text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    {p.label} ({p.value}%)
                  </button>
                );
              })}
            </div>
          </div>

          {/* Separate Position Adjuster (X and Y coordinates) */}
          <div className="p-3 bg-card rounded-lg border border-border space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-xs font-semibold">Signature Coordinates (Placement)</Label>
                <p className="text-[10px] text-muted-foreground">Fine-tune exact horizontal & vertical placement on card</p>
              </div>
              <span className="font-mono text-[11px] text-muted-foreground">
                X: {config.positions?.signature?.x ?? 50}% | Y: {config.positions?.signature?.y ?? 86}%
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              {/* Horizontal X Slider & Input */}
              <div className="space-y-1.5 bg-muted/20 p-2.5 rounded border border-border/50">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-foreground">Horizontal (X Center %)</span>
                  <span className="font-mono text-[10px] text-primary font-semibold">
                    {config.positions?.signature?.x ?? 50}%
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={config.positions?.signature?.x ?? 50}
                    onChange={(e) => updatePosition("signature", "x", Number(e.target.value))}
                    className="flex-1 accent-primary h-1.5 bg-muted rounded cursor-pointer"
                  />
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={config.positions?.signature?.x ?? 50}
                    onChange={(e) => updatePosition("signature", "x", Number(e.target.value))}
                    className="w-14 h-7 text-xs font-mono text-center"
                  />
                </div>
                <div className="flex items-center gap-1 pt-1">
                  {[
                    { label: "Left (25%)", x: 25 },
                    { label: "Center (50%)", x: 50 },
                    { label: "Right (75%)", x: 75 },
                  ].map((preset) => (
                    <button
                      key={preset.x}
                      type="button"
                      onClick={() => updatePosition("signature", "x", preset.x)}
                      className="px-1.5 py-0.5 text-[9.5px] rounded bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Vertical Y Slider & Input */}
              <div className="space-y-1.5 bg-muted/20 p-2.5 rounded border border-border/50">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-foreground">Vertical (Y Top %)</span>
                  <span className="font-mono text-[10px] text-primary font-semibold">
                    {config.positions?.signature?.y ?? 86}%
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={config.positions?.signature?.y ?? 86}
                    onChange={(e) => updatePosition("signature", "y", Number(e.target.value))}
                    className="flex-1 accent-primary h-1.5 bg-muted rounded cursor-pointer"
                  />
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={config.positions?.signature?.y ?? 86}
                    onChange={(e) => updatePosition("signature", "y", Number(e.target.value))}
                    className="w-14 h-7 text-xs font-mono text-center"
                  />
                </div>
                <div className="flex items-center gap-1 pt-1">
                  {[
                    { label: "High (75%)", y: 75 },
                    { label: "Mid (84%)", y: 84 },
                    { label: "Low (88%)", y: 88 },
                    { label: "Bottom (92%)", y: 92 },
                  ].map((preset) => (
                    <button
                      key={preset.y}
                      type="button"
                      onClick={() => updatePosition("signature", "y", preset.y)}
                      className="px-1.5 py-0.5 text-[9.5px] rounded bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Underline / Baseline styling */}
          <div className="flex items-center justify-between p-3 bg-muted/30 rounded-lg border border-border">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.signature?.showLine !== false}
                onChange={(e) =>
                  updateConfig((prev) => ({
                    ...prev,
                    signature: { ...prev.signature, showLine: e.target.checked },
                  }))
                }
                className="rounded border-input text-primary"
              />
              <span className="text-xs font-medium text-foreground">
                Display signature baseline underline
              </span>
            </label>
            <span className="text-[10px] text-muted-foreground">
              Renders decorative line above designation
            </span>
          </div>
        </div>
      </CollapsibleSection>

      {/* Hospital / Institutional Contact Number Section */}
      <CollapsibleSection
        id="hospitalContact"
        title="Hospital Contact No."
        description="Display hospital helpline or contact number on front or back of the card"
        icon={<Phone className="w-4 h-4" />}
        badge={
          config.hospitalContact?.enabled ? (
            <Badge variant="outline" className="text-[9px] border-emerald-500/30 text-emerald-600 bg-emerald-500/10 capitalize">
              Active ({config.hospitalContact?.side || "back"})
            </Badge>
          ) : (
            <Badge variant="outline" className="text-[9px] text-muted-foreground">
              Disabled
            </Badge>
          )
        }
        isOpen={!!openSections.hospitalContact}
        onToggle={() => toggleSection("hospitalContact")}
      >
        <div className="space-y-4">
          {/* Enable & Placement Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-muted/30 rounded-lg border border-border">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={!!config.hospitalContact?.enabled}
                onChange={(e) =>
                  updateConfig((prev) => ({
                    ...prev,
                    hospitalContact: {
                      phone: prev.hospitalContact?.phone ?? "",
                      label: prev.hospitalContact?.label ?? "Hospital Contact",
                      side: prev.hospitalContact?.side ?? "back",
                      enabled: e.target.checked,
                    },
                  }))
                }
                className="rounded border-input text-primary"
              />
              <span className="text-xs font-semibold text-foreground">
                Show Hospital Contact Number
              </span>
            </label>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-[11px] text-muted-foreground">Placement:</span>
              <div className="inline-flex rounded-md border border-border p-0.5 bg-background">
                <button
                  type="button"
                  onClick={() =>
                    updateConfig((prev) => ({
                      ...prev,
                      hospitalContact: {
                        phone: prev.hospitalContact?.phone ?? "",
                        label: prev.hospitalContact?.label ?? "Hospital Contact",
                        enabled: prev.hospitalContact?.enabled ?? true,
                        side: "front",
                      },
                    }))
                  }
                  className={`px-2.5 py-1 text-[11px] rounded font-medium transition cursor-pointer ${
                    (config.hospitalContact?.side || "back") === "front"
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Front
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateConfig((prev) => ({
                      ...prev,
                      hospitalContact: {
                        phone: prev.hospitalContact?.phone ?? "",
                        label: prev.hospitalContact?.label ?? "Hospital Contact",
                        enabled: prev.hospitalContact?.enabled ?? true,
                        side: "back",
                      },
                    }))
                  }
                  className={`px-2.5 py-1 text-[11px] rounded font-medium transition cursor-pointer ${
                    (config.hospitalContact?.side || "back") === "back"
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Back
                </button>
              </div>
            </div>
          </div>

          {/* Label & Phone Inputs */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Contact Label (Optional)</Label>
              <Input
                value={config.hospitalContact?.label ?? "Hospital Contact"}
                onChange={(e) =>
                  updateConfig((prev) => ({
                    ...prev,
                    hospitalContact: {
                      phone: prev.hospitalContact?.phone ?? "",
                      side: prev.hospitalContact?.side ?? "back",
                      enabled: prev.hospitalContact?.enabled ?? true,
                      label: e.target.value,
                    },
                  }))
                }
                placeholder="e.g. Hospital Contact, Helpline"
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Contact Number(s)</Label>
              <Input
                value={config.hospitalContact?.phone || ""}
                onChange={(e) =>
                  updateConfig((prev) => ({
                    ...prev,
                    hospitalContact: {
                      label: prev.hospitalContact?.label ?? "Hospital Contact",
                      side: prev.hospitalContact?.side ?? "back",
                      enabled: prev.hospitalContact?.enabled ?? true,
                      phone: e.target.value,
                    },
                  }))
                }
                placeholder="e.g. 0385-3500803 / +91 98765 43210"
                className="h-8 text-xs font-mono"
              />
            </div>
          </div>

          {/* Placement Coordinates */}
          {config.barcode?.enabled && (config.hospitalContact?.side || "back") === "front" ? (
            <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
              <span>
                Displayed alongside the <strong>Front Verification QR</strong> block. Drag or adjust the Front QR position to move both together.
              </span>
              <span className="font-mono text-[10px] shrink-0">
                QR ({config.positions?.barcode?.x ?? 50}%, {config.positions?.barcode?.y ?? 78}%)
              </span>
            </div>
          ) : (
          <div className="p-3 bg-card rounded-lg border border-border space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-xs font-semibold">Position on Card</Label>
                <p className="text-[10px] text-muted-foreground">Drag on the preview or adjust X/Y coordinates directly</p>
              </div>
              <span className="font-mono text-[11px] text-muted-foreground">
                X: {config.positions?.hospitalContact?.x ?? 50}% | Y: {config.positions?.hospitalContact?.y ?? ((config.hospitalContact?.side || "back") === "front" ? 83 : 91)}%
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5 bg-muted/20 p-2.5 rounded border border-border/50">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-foreground">Horizontal (X Center %)</span>
                  <span className="font-mono text-[10px] text-primary font-semibold">
                    {config.positions?.hospitalContact?.x ?? 50}%
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={config.positions?.hospitalContact?.x ?? 50}
                    onChange={(e) => updatePosition("hospitalContact", "x", Number(e.target.value))}
                    className="flex-1 accent-primary h-1.5 bg-muted rounded cursor-pointer"
                  />
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={config.positions?.hospitalContact?.x ?? 50}
                    onChange={(e) => updatePosition("hospitalContact", "x", Number(e.target.value))}
                    className="w-14 h-7 text-xs font-mono text-center"
                  />
                </div>
              </div>

              <div className="space-y-1.5 bg-muted/20 p-2.5 rounded border border-border/50">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-foreground">Vertical (Y Top %)</span>
                  <span className="font-mono text-[10px] text-primary font-semibold">
                    {config.positions?.hospitalContact?.y ?? ((config.hospitalContact?.side || "back") === "front" ? 83 : 91)}%
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={config.positions?.hospitalContact?.y ?? ((config.hospitalContact?.side || "back") === "front" ? 83 : 91)}
                    onChange={(e) => updatePosition("hospitalContact", "y", Number(e.target.value))}
                    className="flex-1 accent-primary h-1.5 bg-muted rounded cursor-pointer"
                  />
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={config.positions?.hospitalContact?.y ?? ((config.hospitalContact?.side || "back") === "front" ? 83 : 91)}
                    onChange={(e) => updatePosition("hospitalContact", "y", Number(e.target.value))}
                    className="w-14 h-7 text-xs font-mono text-center"
                  />
                </div>
              </div>
            </div>
          </div>
          )}
        </div>
      </CollapsibleSection>

      {/* Card Background Artwork */}
      <CollapsibleSection
        id="backgrounds"
        title="Card Background Artwork"
        description="Pre-designed PNG, JPEG or WebP artwork for front and back"
        icon={<ImageIcon className="w-4 h-4" />}
        badge={
          config.background?.frontImageUrl && config.background?.backImageUrl ? (
            <Badge variant="outline" className="text-[10px] border-emerald-500/30 text-emerald-600 bg-emerald-500/10">
              Front & Back Saved
            </Badge>
          ) : config.background?.frontImageUrl ? (
            <Badge variant="outline" className="text-[10px] border-emerald-500/30 text-emerald-600 bg-emerald-500/10">
              Front Saved
            </Badge>
          ) : null
        }
        isOpen={!!openSections.backgrounds}
        onToggle={() => toggleSection("backgrounds")}
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">
              Saved Background Templates
            </span>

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
            Save custom pre-designed front and back template artwork (PNG, JPEG, WebP). Dynamic details will be overlaid on top.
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
      </CollapsibleSection>

      {/* Back Side: QR Codes, Location & Security */}
      <CollapsibleSection
        id="backSide"
        title="Back Side QR, Location & Social Links"
        description="Verification vs Location QR, maps link, and social channels"
        icon={<Sparkles className="w-4 h-4" />}
        badge={
          <Badge variant="outline" className="text-[10px] font-mono capitalize">
            {config.qrCode?.type === "location" ? "Location QR" : "Verify QR"}
          </Badge>
        }
        isOpen={!!openSections.backSide}
        onToggle={() => toggleSection("backSide")}
      >
        <div className="space-y-3">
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
      </CollapsibleSection>

      {/* Cardholder Terms & Policies */}
      {(() => {
        const isAcon = template.targetType === "student" || config.theme?.cardVariant === "acon-official-student";
        const isTermsActive = config.termsEnabled !== undefined ? config.termsEnabled : (isAcon ? true : false);

        return (
          <CollapsibleSection
            id="terms"
            title="Cardholder Terms & Policies"
            description="Premises instructions, terms of use, and lost card return notice"
            icon={<ShieldCheck className="w-4 h-4" />}
            badge={
              isTermsActive ? (
                <Badge variant="outline" className="text-[10px] border-emerald-500/30 text-emerald-600 bg-emerald-500/10">
                  Enabled
                </Badge>
              ) : (
                <Badge variant="outline" className="text-[10px] text-muted-foreground">
                  Disabled
                </Badge>
              )
            }
            isOpen={!!openSections.terms}
            onToggle={() => toggleSection("terms")}
          >
            <div className="space-y-3">
              {/* Toggle to Enable / Disable Terms & Policies */}
              <div className="flex items-center justify-between p-3 bg-muted/30 rounded-lg border border-border">
                <div>
                  <Label className="text-xs font-semibold text-foreground">
                    Enable Terms & Policies Box
                  </Label>
                  <p className="text-[10px] text-muted-foreground">
                    Display terms of use, card instructions, and return address on the card backside
                  </p>
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isTermsActive}
                    onChange={(e) =>
                      updateConfig((prev) => ({ ...prev, termsEnabled: e.target.checked }))
                    }
                    className="rounded border-input text-primary h-4 w-4"
                  />
                  <span className="text-xs font-semibold text-foreground">
                    {isTermsActive ? "Enabled" : "Disabled"}
                  </span>
                </label>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-medium">Terms & Instructions Text</Label>
                <Textarea
                  value={config.termsText || ""}
                  onChange={(e) =>
                    updateConfig((prev) => ({ ...prev, termsText: e.target.value }))
                  }
                  rows={5}
                  placeholder="1) This identity card is the property of ACME...&#10;2) The card must be visibly worn at all times..."
                  className="text-xs leading-relaxed"
                />
                <span className="text-[10px] text-muted-foreground block">
                  Line breaks and new lines entered here will be rendered accurately on the card back. Starting text with &quot;INSTRUCTIONS :&quot; will automatically render the prefix in bold.
                </span>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-medium">Return Address / If Found Notice</Label>
                <Input
                  value={config.returnAddress || ""}
                  onChange={(e) =>
                    updateConfig((prev) => ({ ...prev, returnAddress: e.target.value }))
                  }
                  placeholder="Hiyang Hiren Leirak, Palace Compound, Imphal East, Manipur"
                  className="h-8 text-xs"
                />
              </div>
            </div>
          </CollapsibleSection>
        );
      })()}

      {/* Backside Validity Range Section */}
      <CollapsibleSection
        id="validity"
        title="Backside Validity Range"
        description="Display issue and expiry date range on the reverse of the ID card"
        icon={<CalendarDays className="w-4 h-4" />}
        badge={
          config.validity?.enabled !== false ? (
            <Badge variant="outline" className="text-[10px] border-emerald-500/30 text-emerald-600 bg-emerald-500/10">
              Enabled
            </Badge>
          ) : (
            <Badge variant="outline" className="text-[10px] text-muted-foreground">
              Disabled
            </Badge>
          )
        }
        isOpen={!!openSections.validity}
        onToggle={() => toggleSection("validity")}
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between p-3 bg-muted/30 rounded-lg border border-border">
            <div>
              <Label className="text-xs font-semibold text-foreground">
                Show Validity Range on Backside
              </Label>
              <p className="text-[10px] text-muted-foreground">
                Prints formatted date range (e.g. DEC-2026 to DEC-2029) in the backside details block
              </p>
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.validity?.enabled !== false}
                onChange={(e) =>
                  updateConfig((prev) => ({
                    ...prev,
                    validity: {
                      ...prev.validity,
                      enabled: e.target.checked,
                    },
                  }))
                }
                className="rounded border-input text-primary h-4 w-4"
              />
              <span className="text-xs font-semibold text-foreground">
                {config.validity?.enabled !== false ? "Enabled" : "Disabled"}
              </span>
            </label>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-medium">Row Label</Label>
            <Input
              value={config.validity?.label ?? "Validity"}
              onChange={(e) =>
                updateConfig((prev) => ({
                  ...prev,
                  validity: {
                    ...prev.validity,
                    enabled: prev.validity?.enabled ?? true,
                    label: e.target.value,
                  },
                }))
              }
              placeholder="Validity"
              className="h-8 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-medium">Default Valid From (YYYY-MM-DD or YYYY-MM)</Label>
              <Input
                value={config.validity?.validFrom || ""}
                onChange={(e) =>
                  updateConfig((prev) => ({
                    ...prev,
                    validity: {
                      ...prev.validity,
                      enabled: prev.validity?.enabled ?? true,
                      validFrom: e.target.value,
                    },
                  }))
                }
                placeholder="e.g. 2026-12-01 or 2026-12"
                className="h-8 text-xs font-mono"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-medium">Default Valid Upto (YYYY-MM-DD or YYYY-MM)</Label>
              <Input
                value={config.validity?.validUntil || ""}
                onChange={(e) =>
                  updateConfig((prev) => ({
                    ...prev,
                    validity: {
                      ...prev.validity,
                      enabled: prev.validity?.enabled ?? true,
                      validUntil: e.target.value,
                    },
                  }))
                }
                placeholder="e.g. 2029-12-31 or 2029-12"
                className="h-8 text-xs font-mono"
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] text-muted-foreground mr-1">Quick Set Range:</span>
            {[1, 2, 3, 4].map((years) => (
              <button
                key={years}
                type="button"
                onClick={() => {
                  const now = new Date();
                  const fromStr = now.toISOString().split("T")[0];
                  const end = new Date(now);
                  end.setFullYear(end.getFullYear() + years);
                  const toStr = end.toISOString().split("T")[0];
                  updateConfig((prev) => ({
                    ...prev,
                    validity: {
                      ...prev.validity,
                      enabled: true,
                      validFrom: fromStr,
                      validUntil: toStr,
                    },
                  }));
                }}
                className="px-2 py-0.5 text-[10px] rounded border border-border text-muted-foreground hover:bg-muted cursor-pointer"
              >
                Today + {years} {years === 1 ? "Yr" : "Yrs"}
              </button>
            ))}
            {(config.validity?.validFrom || config.validity?.validUntil) && (
              <button
                type="button"
                onClick={() =>
                  updateConfig((prev) => ({
                    ...prev,
                    validity: {
                      ...prev.validity,
                      validFrom: "",
                      validUntil: "",
                    },
                  }))
                }
                className="px-2 py-0.5 text-[10px] rounded text-muted-foreground hover:text-foreground underline cursor-pointer ml-auto"
              >
                Clear Default Dates
              </button>
            )}
          </div>
        </div>
      </CollapsibleSection>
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
