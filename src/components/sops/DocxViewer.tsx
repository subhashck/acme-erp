import * as React from "react";
import { renderAsync } from "docx-preview";
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Maximize2,
  Minimize2,
  Download,
  Printer,
  FileText,
  AlertCircle,
  Loader2,
} from "lucide-react";

interface DocxViewerProps {
  sopId: number;
  fileName?: string;
  sopTitle: string;
}

export function DocxViewer({ sopId, fileName, sopTitle }: DocxViewerProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const wrapperRef = React.useRef<HTMLDivElement>(null);

  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [zoom, setZoom] = React.useState(100);
  const [isFullscreen, setIsFullscreen] = React.useState(false);

  React.useEffect(() => {
    let isCancelled = false;
    setIsLoading(true);
    setError(null);

    async function loadAndRender() {
      try {
        const res = await fetch(`/api/sops/${sopId}/file`);
        if (!res.ok) {
          throw new Error(`Failed to load document (${res.status} ${res.statusText})`);
        }

        const blob = await res.blob();
        if (isCancelled) return;

        if (containerRef.current) {
          containerRef.current.innerHTML = "";
          await renderAsync(blob, containerRef.current, undefined, {
            className: "docx-preview-content",
            inWrapper: false,
            ignoreWidth: false,
            ignoreHeight: false,
            ignoreFonts: false,
            breakPages: true,
            experimental: true,
            useBase64URL: true,
          });
        }
        if (!isCancelled) setIsLoading(false);
      } catch (err: any) {
        if (!isCancelled) {
          console.error("DOCX rendering error:", err);
          setError(err.message || "Failed to render Word document");
          setIsLoading(false);
        }
      }
    }

    loadAndRender();

    return () => {
      isCancelled = true;
    };
  }, [sopId]);

  const handleZoomIn = () => setZoom((prev) => Math.min(prev + 15, 175));
  const handleZoomOut = () => setZoom((prev) => Math.max(prev - 15, 60));
  const handleResetZoom = () => setZoom(100);

  const toggleFullscreen = () => {
    if (!wrapperRef.current) return;
    if (!document.fullscreenElement) {
      wrapperRef.current.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  React.useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  return (
    <div
      ref={wrapperRef}
      className={`flex flex-col rounded-xl border bg-card shadow-xs overflow-hidden ${
        isFullscreen ? "fixed inset-0 z-50 rounded-none bg-background p-4" : ""
      }`}
    >
      {/* Viewer Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2">
          <FileText className="size-4 text-primary" />
          <span className="font-semibold text-foreground truncate max-w-xs sm:max-w-md">
            {sopTitle}
          </span>
          <span className="rounded bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-bold text-primary">
            Word DOCX
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Zoom Controls */}
          <div className="flex items-center rounded-lg border bg-background px-1 py-0.5 shadow-2xs">
            <button
              type="button"
              onClick={handleZoomOut}
              className="p-1 text-muted-foreground hover:text-foreground transition rounded"
              title="Zoom Out"
            >
              <ZoomOut className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={handleResetZoom}
              className="px-1.5 text-[11px] font-mono font-medium text-foreground hover:text-primary transition"
              title="Reset Zoom"
            >
              {zoom}%
            </button>
            <button
              type="button"
              onClick={handleZoomIn}
              className="p-1 text-muted-foreground hover:text-foreground transition rounded"
              title="Zoom In"
            >
              <ZoomIn className="size-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleResetZoom}
            className="rounded-lg border bg-background p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition"
            title="Reset to 100%"
          >
            <RotateCcw className="size-3.5" />
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="rounded-lg border bg-background p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition"
            title={isFullscreen ? "Exit Fullscreen" : "Fullscreen Viewer"}
          >
            {isFullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </button>

          <a
            href={`/api/sops/${sopId}/download`}
            download
            className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/20 transition"
            title="Download Original File"
          >
            <Download className="size-3.5" />
            <span>Download</span>
          </a>
        </div>
      </div>

      {/* Viewer Canvas Area */}
      <div className="relative min-h-[600px] max-h-[820px] overflow-auto bg-slate-100 dark:bg-slate-900/60 p-4 sm:p-8 flex justify-center scrollbar-thin">
        {isLoading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-background/80 backdrop-blur-xs z-10">
            <Loader2 className="size-8 animate-spin text-primary mb-3" />
            <p className="text-xs sm:text-sm font-semibold text-foreground">
              Rendering Native Word Document...
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Preserving original layout, tables, fonts, headers, and signatories
            </p>
          </div>
        )}

        {error && (
          <div className="m-auto flex flex-col items-center justify-center p-8 text-center max-w-md rounded-xl border bg-card shadow-xs">
            <div className="p-3 rounded-full bg-destructive/10 text-destructive mb-3">
              <AlertCircle className="size-6" />
            </div>
            <h4 className="text-sm font-semibold text-foreground">Document Rendering Issue</h4>
            <p className="text-xs text-muted-foreground mt-1 mb-4">{error}</p>
            <a
              href={`/api/sops/${sopId}/download`}
              download
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
            >
              <Download className="size-3.5" />
              <span>Download File Instead</span>
            </a>
          </div>
        )}

        {/* The rendered docx container with scaling */}
        <div
          style={{
            transform: `scale(${zoom / 100})`,
            transformOrigin: "top center",
            transition: "transform 0.15s ease",
          }}
          className="w-full flex flex-col items-center"
        >
          <div
            ref={containerRef}
            className="docx-viewer-output bg-white text-black shadow-lg rounded-sm max-w-[900px] w-full min-h-[800px] p-6 sm:p-10"
          />
        </div>
      </div>

      <style>{`
        .docx-viewer-output {
          font-family: Calibri, 'Segoe UI', Arial, sans-serif;
          line-height: 1.5;
        }
        .docx-viewer-output table {
          border-collapse: collapse !important;
          width: 100% !important;
          margin: 14px 0 !important;
        }
        .docx-viewer-output table td, .docx-viewer-output table th {
          border: 1px solid #cbd5e1 !important;
          padding: 8px 12px !important;
          vertical-align: top !important;
        }
        .docx-viewer-output table th {
          background-color: #f8fafc !important;
          font-weight: 600 !important;
        }
        .docx-viewer-output .docx-wrapper {
          background: transparent !important;
          padding: 0 !important;
        }
        .docx-viewer-output section.docx {
          margin-bottom: 28px !important;
          box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1) !important;
        }
      `}</style>
    </div>
  );
}
