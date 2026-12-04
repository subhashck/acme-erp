import * as React from "react";
import { Download, ExternalLink, Maximize2, Minimize2, FileText } from "lucide-react";

interface PdfViewerProps {
  sopId: number;
  sopTitle: string;
}

export function PdfViewer({ sopId, sopTitle }: PdfViewerProps) {
  const [isFullscreen, setIsFullscreen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  const pdfUrl = `/api/sops/${sopId}/pdf#toolbar=1&navpanes=0`;

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  React.useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  return (
    <div
      ref={containerRef}
      className={`flex flex-col rounded-xl border bg-card shadow-xs overflow-hidden transition-all duration-200 ${
        isFullscreen
          ? "fixed inset-0 z-50 h-screen w-screen rounded-none bg-background p-0 border-none"
          : "h-[calc(100vh-260px)] min-h-[680px]"
      }`}
    >
      {/* Toolbar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3 sm:px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="size-4 text-rose-500 shrink-0" />
          <span className="font-semibold text-foreground truncate max-w-[180px] sm:max-w-md">
            {sopTitle}
          </span>
          <span className="rounded bg-rose-500/10 px-2 py-0.5 font-mono text-[11px] font-bold text-rose-600 dark:text-rose-400 border border-rose-500/20 shrink-0">
            PDF Document
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={toggleFullscreen}
            className="rounded-lg border bg-background p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition"
            title={isFullscreen ? "Exit Fullscreen" : "Fullscreen Viewer"}
          >
            {isFullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </button>

          <a
            href={`/api/sops/${sopId}/pdf`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition"
            title="Open PDF in new tab / device viewer"
          >
            <ExternalLink className="size-3.5" />
            <span className="hidden sm:inline">Open in Tab</span>
            <span className="sm:hidden">Open</span>
          </a>

          <a
            href={`/api/sops/${sopId}/download`}
            download
            className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition shadow-xs"
            title="Download PDF"
          >
            <Download className="size-3.5" />
            <span className="hidden sm:inline">Download PDF</span>
            <span className="sm:hidden">PDF</span>
          </a>
        </div>
      </div>

      {/* Embedded Native PDF Reader — expands to 100% height in fullscreen and page layout */}
      <div className="flex-1 w-full min-h-0 bg-slate-100 dark:bg-slate-900">
        <iframe
          src={pdfUrl}
          title={sopTitle}
          className="w-full h-full border-none block"
        />
      </div>
    </div>
  );
}
